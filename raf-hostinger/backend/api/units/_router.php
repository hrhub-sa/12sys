<?php
/**
 * Unit Onboarding Tracker API
 *
 * GET  /api/units/list?scope=my|all
 * GET  /api/units/get?id=            (steps with assignees[], comments[], attachments[])
 * POST /api/units/create             { unit_name, contract_id?, notes? }
 * POST /api/units/step_action        multipart: step_id, action(complete|comment), comment?, files[]
 * POST /api/units/delete             { id }
 * GET  /api/units/download?id=       (attachment id)
 * GET  /api/units/settings           (admin only: EDIT_FULL)
 * POST /api/units/save_settings      (admin only: EDIT_FULL)
 *                                     body: { settings: [{step_number, step_name, users: [uid,...]}] }
 */

require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user   = Auth::user();
$pdo    = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');
$isGodOrMgr = Perm::is_god($user) || $user['role_slug'] === 'company_manager';

$UPLOAD_DIR = realpath(__DIR__ . '/../../') . '/uploads/units';
if (!is_dir($UPLOAD_DIR)) @mkdir($UPLOAD_DIR, 0755, true);

function raf_next_unit_code(PDO $pdo): string {
    $year = date('Y');
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM unit_onboarding_requests WHERE YEAR(created_at) = ?");
    $stmt->execute([$year]);
    return sprintf('UN-%s-%04d', $year, ((int)$stmt->fetchColumn()) + 1);
}

function raf_save_step_files(PDO $pdo, int $stepId, int $userId, string $uploadDir): int {
    if (empty($_FILES['files'])) return 0;
    $files = $_FILES['files'];
    $count = is_array($files['name']) ? count($files['name']) : 0;
    if ($count === 0) return 0;
    $subdir = $uploadDir . '/' . $stepId;
    if (!is_dir($subdir)) @mkdir($subdir, 0755, true);
    $ins = $pdo->prepare(
        'INSERT INTO unit_step_attachments (step_id, uploaded_by, file_path, file_name, mime_type, file_size)
         VALUES (?,?,?,?,?,?)'
    );
    $saved = 0;
    for ($i = 0; $i < $count; $i++) {
        if (($files['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) continue;
        if ($files['size'][$i] > 20 * 1024 * 1024) continue;
        $orig = $files['name'][$i];
        $safe = bin2hex(random_bytes(6)) . '_' . preg_replace('/[^\w\.\-]/u', '_', $orig);
        $rel  = "$stepId/$safe";
        if (!move_uploaded_file($files['tmp_name'][$i], $subdir . '/' . $safe)) continue;
        $ins->execute([$stepId, $userId, $rel, $orig, $files['type'][$i] ?: 'application/octet-stream', (int)$files['size'][$i]]);
        $saved++;
    }
    return $saved;
}

// ============================================================ SETTINGS
if ($action === 'settings') {
    Perm::require_level($user, 'units_tracker', 'edit');
    $rows = $pdo->query(
        'SELECT s.id, s.step_number, s.step_name
         FROM unit_workflow_settings s ORDER BY s.step_number'
    )->fetchAll();
    $usersMap = [];
    $q = $pdo->query('SELECT su.setting_id, u.id, u.full_name FROM unit_workflow_settings_users su JOIN users u ON u.id = su.user_id');
    foreach ($q->fetchAll() as $r) {
        $usersMap[$r['setting_id']][] = ['id' => (int)$r['id'], 'full_name' => $r['full_name']];
    }
    foreach ($rows as &$row) {
        $row['users'] = $usersMap[$row['id']] ?? [];
    }
    raf_success($rows);
}

if ($action === 'save_settings') {
    Perm::require_level($user, 'units_tracker', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $settings = $b['settings'] ?? [];
    if (!is_array($settings) || !count($settings)) raf_error('البيانات مطلوبة');

    $pdo->beginTransaction();
    try {
        $upsert = $pdo->prepare(
            'INSERT INTO unit_workflow_settings (step_number, step_name)
             VALUES (?,?)
             ON DUPLICATE KEY UPDATE step_name = VALUES(step_name)'
        );
        $findId = $pdo->prepare('SELECT id FROM unit_workflow_settings WHERE step_number = ?');
        $clearUsers = $pdo->prepare('DELETE FROM unit_workflow_settings_users WHERE setting_id = ?');
        $addUser = $pdo->prepare('INSERT IGNORE INTO unit_workflow_settings_users (setting_id, user_id) VALUES (?, ?)');

        foreach ($settings as $s) {
            $n = (int)($s['step_number'] ?? 0);
            $name = trim((string)($s['step_name'] ?? ''));
            $users = $s['users'] ?? [];
            if ($n < 1 || !$name) continue;
            $upsert->execute([$n, $name]);
            $findId->execute([$n]);
            $sid = (int)$findId->fetchColumn();
            $clearUsers->execute([$sid]);
            foreach ((array)$users as $uid) {
                if ((int)$uid > 0) $addUser->execute([$sid, (int)$uid]);
            }
        }
        $pdo->commit();
        raf_log_activity((int)$user['id'], 'units_tracker', null, 'update_settings', 'تحديث إعدادات مسار الوحدات');
        raf_success(null, 'تم الحفظ');
    } catch (Throwable $e) { $pdo->rollBack(); raf_error('فشل الحفظ', 500, $e->getMessage()); }
}

// ============================================================ LIST
if ($action === 'list') {
    Perm::require_level($user, 'units_tracker', 'view');
    $scope = $_GET['scope'] ?? 'my';
    $where = ''; $params = [];
    if ($scope === 'my' || !$isGodOrMgr) {
        $where = 'WHERE r.created_by = :uid1
                  OR EXISTS (SELECT 1 FROM unit_workflow_steps s
                             JOIN unit_step_assignees a ON a.step_id = s.id
                             WHERE s.onboarding_id = r.id AND a.user_id = :uid2)';
        $params[':uid1'] = (int)$user['id']; $params[':uid2'] = (int)$user['id'];
    }
    $sql = "SELECT r.*, u.full_name AS creator_name, c.investor_name,
                   (SELECT COUNT(*) FROM unit_workflow_steps s WHERE s.onboarding_id = r.id) AS total_steps,
                   (SELECT s.step_name FROM unit_workflow_steps s WHERE s.onboarding_id = r.id AND s.status = 'active' LIMIT 1) AS current_step_name
            FROM unit_onboarding_requests r
            JOIN users u ON u.id = r.created_by
            LEFT JOIN investor_contracts c ON c.id = r.contract_id
            $where
            ORDER BY r.id DESC LIMIT 500";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    raf_success($stmt->fetchAll());
}

// ============================================================ GET
if ($action === 'get') {
    Perm::require_level($user, 'units_tracker', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare(
        'SELECT r.*, u.full_name AS creator_name, c.investor_name, c.unit_name AS contract_unit_name
         FROM unit_onboarding_requests r
         JOIN users u ON u.id = r.created_by
         LEFT JOIN investor_contracts c ON c.id = r.contract_id
         WHERE r.id = ?'
    );
    $stmt->execute([$id]);
    $req = $stmt->fetch();
    if (!$req) raf_error('غير موجود', 404);

    // Visibility check
    if (!$isGodOrMgr && (int)$req['created_by'] !== (int)$user['id']) {
        $c = $pdo->prepare('SELECT COUNT(*) FROM unit_workflow_steps s
                            JOIN unit_step_assignees a ON a.step_id = s.id
                            WHERE s.onboarding_id = ? AND a.user_id = ?');
        $c->execute([$id, $user['id']]);
        if ((int)$c->fetchColumn() === 0) raf_error('لا تملك صلاحية', 403);
    }

    $st = $pdo->prepare('SELECT * FROM unit_workflow_steps WHERE onboarding_id = ? ORDER BY step_order');
    $st->execute([$id]);
    $steps = $st->fetchAll();

    foreach ($steps as &$s) {
        $a = $pdo->prepare('SELECT u.id, u.full_name FROM unit_step_assignees a
                            JOIN users u ON u.id = a.user_id WHERE a.step_id = ?');
        $a->execute([$s['id']]);
        $s['assignees'] = $a->fetchAll();

        $c = $pdo->prepare('SELECT c.*, u.full_name AS user_name FROM unit_step_comments c
                            JOIN users u ON u.id = c.user_id WHERE c.step_id = ? ORDER BY c.id DESC');
        $c->execute([$s['id']]);
        $s['comments'] = $c->fetchAll();

        $at = $pdo->prepare('SELECT a.id, a.file_name, a.mime_type, a.file_size, a.created_at,
                                    u.full_name AS uploader_name
                             FROM unit_step_attachments a
                             JOIN users u ON u.id = a.uploaded_by
                             WHERE a.step_id = ? ORDER BY a.id DESC');
        $at->execute([$s['id']]);
        $s['attachments'] = $at->fetchAll();
    }
    unset($s);
    $req['steps'] = $steps;
    raf_success($req);
}

// ============================================================ CREATE
if ($action === 'create') {
    Perm::require_level($user, 'units_tracker', 'action');
    raf_require_method('POST');
    $b = raf_input();
    $unitName = trim($b['unit_name'] ?? '');
    $notes = trim($b['notes'] ?? '');
    $cid = !empty($b['contract_id']) ? (int)$b['contract_id'] : null;
    if (!$unitName) raf_error('اسم الوحدة مطلوب');

    // Load settings
    $settings = $pdo->query('SELECT * FROM unit_workflow_settings ORDER BY step_number')->fetchAll();
    if (!count($settings)) raf_error('لم تُهيَّأ إعدادات المسار بعد', 500);

    $pdo->beginTransaction();
    try {
        $code = raf_next_unit_code($pdo);
        $pdo->prepare(
            'INSERT INTO unit_onboarding_requests (request_code, contract_id, unit_name, notes, current_step_index, status, created_by)
             VALUES (?,?,?,?,1,"in_progress",?)'
        )->execute([$code, $cid, $unitName, $notes, (int)$user['id']]);
        $rid = (int)$pdo->lastInsertId();

        $insStep = $pdo->prepare(
            'INSERT INTO unit_workflow_steps (onboarding_id, step_order, step_name, status) VALUES (?,?,?,?)'
        );
        $insAssignee = $pdo->prepare('INSERT INTO unit_step_assignees (step_id, user_id) VALUES (?, ?)');
        $getUsers = $pdo->prepare('SELECT user_id FROM unit_workflow_settings_users WHERE setting_id = ?');

        foreach ($settings as $i => $s) {
            $status = ($i === 0) ? 'active' : 'pending';
            $insStep->execute([$rid, (int)$s['step_number'], $s['step_name'], $status]);
            $stepId = (int)$pdo->lastInsertId();
            $getUsers->execute([$s['id']]);
            foreach ($getUsers->fetchAll(PDO::FETCH_COLUMN) as $uid) {
                $insAssignee->execute([$stepId, (int)$uid]);
            }
        }
        $pdo->commit();
        raf_log_activity((int)$user['id'], 'units_tracker', $rid, 'create', "تسجيل وحدة: $unitName ($code)");
        raf_success(['id' => $rid, 'request_code' => $code], 'تم الإنشاء');
    } catch (Throwable $e) { $pdo->rollBack(); raf_error('فشل الإنشاء', 500, $e->getMessage()); }
}

// ============================================================ STEP ACTION
if ($action === 'step_action') {
    Perm::require_level($user, 'units_tracker', 'action');
    raf_require_method('POST');
    $stepId  = (int)($_POST['step_id'] ?? 0);
    $act     = $_POST['action'] ?? '';
    $comment = trim($_POST['comment'] ?? '');
    if (!$stepId || !in_array($act, ['complete','comment'], true)) raf_error('طلب غير صالح');

    $s = $pdo->prepare('SELECT s.*, r.created_by AS request_creator
                        FROM unit_workflow_steps s
                        JOIN unit_onboarding_requests r ON r.id = s.onboarding_id
                        WHERE s.id = ?');
    $s->execute([$stepId]);
    $step = $s->fetch();
    if (!$step) raf_error('المرحلة غير موجودة', 404);

    // Must be assignee, creator, or manager
    $isAssignee = false;
    $a = $pdo->prepare('SELECT COUNT(*) FROM unit_step_assignees WHERE step_id = ? AND user_id = ?');
    $a->execute([$stepId, $user['id']]);
    if ((int)$a->fetchColumn() > 0) $isAssignee = true;

    if (!$isAssignee && !$isGodOrMgr) {
        raf_error('لست مسنداً إلى هذه المرحلة', 403);
    }

    $pdo->beginTransaction();
    try {
        if ($comment !== '') {
            $pdo->prepare('INSERT INTO unit_step_comments (step_id, user_id, comment_text) VALUES (?,?,?)')
                ->execute([$stepId, (int)$user['id'], $comment]);
        }
        raf_save_step_files($pdo, $stepId, (int)$user['id'], $UPLOAD_DIR);

        if ($act === 'complete') {
            if ($step['status'] !== 'active') raf_error('المرحلة غير نشطة', 409);
            $now = date('Y-m-d H:i:s');
            $pdo->prepare('UPDATE unit_workflow_steps SET status="completed", completed_at=? WHERE id=?')
                ->execute([$now, $stepId]);
            $next = $pdo->prepare('SELECT * FROM unit_workflow_steps
                                   WHERE onboarding_id = ? AND step_order > ?
                                   ORDER BY step_order ASC LIMIT 1');
            $next->execute([$step['onboarding_id'], $step['step_order']]);
            $nextRow = $next->fetch();
            if ($nextRow) {
                $pdo->prepare('UPDATE unit_workflow_steps SET status="active" WHERE id=?')->execute([$nextRow['id']]);
                $pdo->prepare('UPDATE unit_onboarding_requests SET current_step_index=? WHERE id=?')
                    ->execute([$nextRow['step_order'], $step['onboarding_id']]);
            } else {
                $pdo->prepare('UPDATE unit_onboarding_requests SET status="completed", completed_at=? WHERE id=?')
                    ->execute([$now, $step['onboarding_id']]);
            }
        }
        $pdo->commit();
        raf_log_activity((int)$user['id'], 'units_tracker', (int)$step['onboarding_id'], $act, "مرحلة: {$step['step_name']}");
        raf_success(null, 'تم');
    } catch (Throwable $e) { $pdo->rollBack(); raf_error('فشل التنفيذ', 500, $e->getMessage()); }
}

// ============================================================ DELETE
if ($action === 'delete') {
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $r = $pdo->prepare('SELECT created_by FROM unit_onboarding_requests WHERE id = ?');
    $r->execute([$id]);
    $row = $r->fetch();
    if (!$row) raf_error('غير موجود', 404);
    if (!$isGodOrMgr && (int)$row['created_by'] !== (int)$user['id']) raf_error('لا صلاحية', 403);
    // Clean files
    $atts = $pdo->prepare('SELECT a.file_path FROM unit_step_attachments a
                           JOIN unit_workflow_steps s ON s.id = a.step_id
                           WHERE s.onboarding_id = ?');
    $atts->execute([$id]);
    foreach ($atts->fetchAll(PDO::FETCH_COLUMN) as $rel) {
        $abs = $UPLOAD_DIR . '/' . $rel;
        if (is_file($abs)) @unlink($abs);
    }
    $pdo->prepare('DELETE FROM unit_onboarding_requests WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

// ============================================================ DOWNLOAD
if ($action === 'download') {
    Perm::require_level($user, 'units_tracker', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $s = $pdo->prepare('SELECT * FROM unit_step_attachments WHERE id = ?');
    $s->execute([$id]);
    $att = $s->fetch();
    if (!$att) raf_error('غير موجود', 404);
    $abs = $UPLOAD_DIR . '/' . $att['file_path'];
    if (!is_file($abs)) raf_error('الملف مفقود', 404);
    header('Content-Type: ' . ($att['mime_type'] ?: 'application/octet-stream'));
    header('Content-Disposition: inline; filename="' . rawurlencode($att['file_name']) . '"');
    header('Content-Length: ' . filesize($abs));
    readfile($abs);
    exit;
}

raf_error('إجراء غير معروف', 404);
