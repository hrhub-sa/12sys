<?php
/**
 * Purchases (Procurement) API — v2
 *
 * NEW BEHAVIOR:
 *   • Workflow assignees come from `purchase_workflow_settings` (admin-managed).
 *   • Requests carry multiple line items (purchase_items) with grand total.
 *   • Attachments can be uploaded at creation and at each step action.
 *
 * Endpoints:
 *   GET  /api/purchases/list?scope=my|all
 *   GET  /api/purchases/kpi
 *   GET  /api/purchases/get?id=            (includes items[], attachments[], comments[], steps[])
 *   POST /api/purchases/create             (multipart: title, description?, items JSON string, files[])
 *   POST /api/purchases/step_action        (multipart: purchase_id, decision, comment?, files[])
 *   POST /api/purchases/delete             { id }
 *   GET  /api/purchases/download?id=       (attachment id)
 *   GET  /api/purchases/settings           (admin/manager: 4 workflow stages + candidate users)
 *   POST /api/purchases/save_settings      admin/manager only { settings: [{step_number, step_name, default_assigned_user_id}] }
 */

require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user   = Auth::user();
$pdo    = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');
$isGodOrMgr = Perm::is_god($user) || $user['role_slug'] === 'company_manager';

$UPLOAD_DIR = realpath(__DIR__ . '/../../') . '/uploads/purchases';
if (!is_dir($UPLOAD_DIR)) @mkdir($UPLOAD_DIR, 0755, true);

/** Visibility filter for non-managers */
function raf_purchase_visibility(int $userId): array {
    return [
        'sql' => 'WHERE p.created_by = :uid1
                  OR EXISTS (SELECT 1 FROM purchase_workflow_steps s WHERE s.purchase_id = p.id AND s.assigned_to_user_id = :uid2)',
        'params' => [':uid1' => $userId, ':uid2' => $userId],
    ];
}

function raf_next_request_code(PDO $pdo): string {
    $year = date('Y');
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM purchase_requests WHERE YEAR(created_at) = ?");
    $stmt->execute([$year]);
    $seq = ((int)$stmt->fetchColumn()) + 1;
    return sprintf('PR-%s-%04d', $year, $seq);
}

/** Save uploaded files (from $_FILES['files']) into uploads/purchases/<pid>/ */
function raf_save_purchase_files(PDO $pdo, int $pid, ?int $stepId, int $userId, string $uploadDir): int {
    if (empty($_FILES['files'])) return 0;
    $files = $_FILES['files'];
    $count = is_array($files['name']) ? count($files['name']) : 0;
    if ($count === 0) return 0;

    $subdir = $uploadDir . '/' . $pid;
    if (!is_dir($subdir)) @mkdir($subdir, 0755, true);

    $ins = $pdo->prepare(
        'INSERT INTO purchase_attachments (purchase_id, step_id, uploaded_by_user_id, file_path, file_name, mime_type, file_size)
         VALUES (?,?,?,?,?,?,?)'
    );
    $saved = 0;
    for ($i = 0; $i < $count; $i++) {
        if (($files['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) continue;
        if ($files['size'][$i] > 20 * 1024 * 1024) continue;
        $orig = $files['name'][$i];
        $safe = bin2hex(random_bytes(6)) . '_' . preg_replace('/[^\w\.\-]/u', '_', $orig);
        $rel  = "$pid/$safe";
        $abs  = $subdir . '/' . $safe;
        if (!move_uploaded_file($files['tmp_name'][$i], $abs)) continue;
        $ins->execute([
            $pid, $stepId, $userId,
            $rel, $orig,
            $files['type'][$i] ?: 'application/octet-stream',
            (int)$files['size'][$i],
        ]);
        $saved++;
    }
    return $saved;
}

// ============================================================ LIST
if ($action === 'list') {
    Perm::require_level($user, 'purchases', 'view');
    $scope = $_GET['scope'] ?? 'my';

    $where = ''; $params = [];
    if ($scope === 'my' || !$isGodOrMgr) {
        $v = raf_purchase_visibility((int)$user['id']);
        $where = $v['sql']; $params = $v['params'];
    }

    $sql = "SELECT p.*,
                   u.full_name AS creator_name,
                   (SELECT COUNT(*) FROM purchase_workflow_steps s WHERE s.purchase_id = p.id) AS total_steps,
                   (SELECT COUNT(*) FROM purchase_items i WHERE i.purchase_id = p.id) AS items_count,
                   (SELECT s.step_name FROM purchase_workflow_steps s WHERE s.purchase_id = p.id AND s.status = 'active' LIMIT 1) AS current_step_name,
                   (SELECT u2.full_name FROM purchase_workflow_steps s JOIN users u2 ON u2.id = s.assigned_to_user_id
                     WHERE s.purchase_id = p.id AND s.status = 'active' LIMIT 1) AS current_assignee_name,
                   (SELECT s.assigned_to_user_id FROM purchase_workflow_steps s WHERE s.purchase_id = p.id AND s.status = 'active' LIMIT 1) AS current_assignee_id
            FROM purchase_requests p
            JOIN users u ON u.id = p.created_by
            $where
            ORDER BY p.id DESC LIMIT 500";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    raf_success($stmt->fetchAll());
}

// ============================================================ KPI
if ($action === 'kpi') {
    Perm::require_level($user, 'purchases', 'view');

    $where = ''; $params = [];
    if (!$isGodOrMgr) {
        $v = raf_purchase_visibility((int)$user['id']);
        $where = $v['sql']; $params = $v['params'];
    }

    $q = function($extra) use ($pdo, $where, $params) {
        $sql = "SELECT COUNT(*) FROM purchase_requests p $where" . ($where ? " AND $extra" : " WHERE $extra");
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return (int)$stmt->fetchColumn();
    };
    $qAll = $pdo->prepare("SELECT COUNT(*) FROM purchase_requests p $where");
    $qAll->execute($params);

    $mine = $pdo->prepare(
        "SELECT COUNT(*) FROM purchase_workflow_steps s
         JOIN purchase_requests p ON p.id = s.purchase_id
         WHERE s.assigned_to_user_id = ? AND s.status = 'active'"
    );
    $mine->execute([$user['id']]);

    raf_success([
        'total'       => (int)$qAll->fetchColumn(),
        'in_progress' => $q("p.status = 'in_progress'"),
        'completed'   => $q("p.status = 'completed'"),
        'rejected'    => $q("p.status = 'rejected'"),
        'my_pending'  => (int)$mine->fetchColumn(),
    ]);
}

// ============================================================ GET
if ($action === 'get') {
    Perm::require_level($user, 'purchases', 'view');
    $id = (int)($_GET['id'] ?? 0);

    $stmt = $pdo->prepare('SELECT p.*, u.full_name AS creator_name FROM purchase_requests p JOIN users u ON u.id = p.created_by WHERE p.id = ?');
    $stmt->execute([$id]);
    $req = $stmt->fetch();
    if (!$req) raf_error('طلب الشراء غير موجود', 404);

    if (!$isGodOrMgr && (int)$req['created_by'] !== (int)$user['id']) {
        $c = $pdo->prepare('SELECT COUNT(*) FROM purchase_workflow_steps WHERE purchase_id = ? AND assigned_to_user_id = ?');
        $c->execute([$id, $user['id']]);
        if ((int)$c->fetchColumn() === 0) raf_error('لا تملك صلاحية عرض هذا الطلب', 403);
    }

    // Steps
    $st = $pdo->prepare('SELECT s.*, u.full_name AS assignee_name
                         FROM purchase_workflow_steps s JOIN users u ON u.id = s.assigned_to_user_id
                         WHERE s.purchase_id = ? ORDER BY s.step_order');
    $st->execute([$id]);
    $req['steps'] = $st->fetchAll();

    // Items
    $it = $pdo->prepare('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id');
    $it->execute([$id]);
    $items = $it->fetchAll();
    $grand = 0.0;
    foreach ($items as $row) $grand += (float)$row['total_price'];
    $req['items'] = $items;
    $req['grand_total'] = round($grand, 2);

    // Comments
    $cm = $pdo->prepare('SELECT c.*, u.full_name AS user_name FROM purchase_comments c
                         JOIN users u ON u.id = c.user_id
                         WHERE c.purchase_id = ? ORDER BY c.id DESC');
    $cm->execute([$id]);
    $req['comments'] = $cm->fetchAll();

    // Attachments (all — including initial-upload ones with step_id NULL)
    $at = $pdo->prepare('SELECT a.id, a.step_id, a.file_name, a.mime_type, a.file_size, a.created_at,
                                u.full_name AS uploader_name,
                                s.step_name
                         FROM purchase_attachments a
                         JOIN users u ON u.id = a.uploaded_by_user_id
                         LEFT JOIN purchase_workflow_steps s ON s.id = a.step_id
                         WHERE a.purchase_id = ? ORDER BY a.id DESC');
    $at->execute([$id]);
    $req['attachments'] = $at->fetchAll();

    raf_success($req);
}

// ============================================================ CREATE
if ($action === 'create') {
    Perm::require_level($user, 'purchases', 'action');
    raf_require_method('POST');

    // Multipart request: use $_POST + $_FILES. Fallback to JSON for programmatic clients.
    $b = raf_input();
    $title = trim($_POST['title'] ?? $b['title'] ?? '');
    $desc  = trim($_POST['description'] ?? $b['description'] ?? '');
    $itemsRaw = $_POST['items'] ?? $b['items'] ?? null;

    if (is_string($itemsRaw)) {
        $items = json_decode($itemsRaw, true) ?: [];
    } elseif (is_array($itemsRaw)) {
        $items = $itemsRaw;
    } else {
        $items = [];
    }

    if (!$title) raf_error('عنوان الطلب مطلوب');

    // Validate items
    $items = array_values(array_filter($items, fn($x) => is_array($x) && !empty(trim((string)($x['item_name'] ?? '')))));
    if (count($items) === 0) raf_error('يجب إضافة بند واحد على الأقل');

    // Load workflow settings (must contain at least one row)
    $settings = $pdo->query('SELECT * FROM purchase_workflow_settings ORDER BY step_number')->fetchAll();
    if (count($settings) === 0) raf_error('لم تُعدّ إعدادات مسار العمل بعد. يرجى التواصل مع المسؤول.', 500);

    // Compute totals
    $grand = 0.0;
    foreach ($items as &$it) {
        $q = (float)($it['quantity'] ?? 0);
        $p = (float)($it['unit_price'] ?? 0);
        $t = round($q * $p, 2);
        $it['_qty']   = $q;
        $it['_price'] = $p;
        $it['_total'] = $t;
        $grand += $t;
    }
    unset($it);
    $grand = round($grand, 2);

    $pdo->beginTransaction();
    try {
        $code = raf_next_request_code($pdo);
        $pdo->prepare(
            'INSERT INTO purchase_requests (request_code, title, description, estimated_cost, created_by, current_step_index, status)
             VALUES (?,?,?,?,?,1,"in_progress")'
        )->execute([$code, $title, $desc, $grand, (int)$user['id']]);
        $pid = (int)$pdo->lastInsertId();

        // Items
        $insItem = $pdo->prepare(
            'INSERT INTO purchase_items (purchase_id, item_name, quantity, unit_price, total_price) VALUES (?,?,?,?,?)'
        );
        foreach ($items as $it) {
            $insItem->execute([
                $pid,
                trim((string)$it['item_name']),
                $it['_qty'],
                $it['_price'],
                $it['_total'],
            ]);
        }

        // Steps from settings
        $insStep = $pdo->prepare(
            'INSERT INTO purchase_workflow_steps (purchase_id, step_order, step_name, assigned_to_user_id, status)
             VALUES (?,?,?,?,?)'
        );
        foreach ($settings as $i => $s) {
            $insStep->execute([
                $pid,
                (int)$s['step_number'],
                $s['step_name'],
                (int)$s['default_assigned_user_id'],
                $i === 0 ? 'active' : 'pending',
            ]);
        }

        // Initial file attachments (step_id = null)
        raf_save_purchase_files($pdo, $pid, null, (int)$user['id'], $UPLOAD_DIR);

        $pdo->commit();
        raf_log_activity((int)$user['id'], 'purchases', $pid, 'create', "طلب مشتريات: $title ($code)");
        raf_success(['id' => $pid, 'request_code' => $code, 'grand_total' => $grand], 'تم إنشاء الطلب');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('تعذّر إنشاء الطلب', 500, $e->getMessage());
    }
}

// ============================================================ STEP ACTION
if ($action === 'step_action') {
    Perm::require_level($user, 'purchases', 'action');
    raf_require_method('POST');

    $pid      = (int)($_POST['purchase_id'] ?? 0);
    $decision = $_POST['decision'] ?? '';
    $comment  = trim($_POST['comment'] ?? '');

    if (!$pid || !in_array($decision, ['approve','reject','return'], true)) raf_error('طلب غير صالح');

    $p = $pdo->prepare('SELECT * FROM purchase_requests WHERE id = ?');
    $p->execute([$pid]);
    $req = $p->fetch();
    if (!$req) raf_error('طلب غير موجود', 404);
    if (in_array($req['status'], ['completed','rejected'], true)) raf_error('الطلب مغلق بالفعل', 409);

    $cur = $pdo->prepare("SELECT * FROM purchase_workflow_steps WHERE purchase_id = ? AND status = 'active' LIMIT 1");
    $cur->execute([$pid]);
    $step = $cur->fetch();
    if (!$step) raf_error('لا توجد مرحلة نشطة', 409);
    if ((int)$step['assigned_to_user_id'] !== (int)$user['id'] && !$isGodOrMgr) {
        raf_error('لست المسؤول عن هذه المرحلة', 403);
    }

    $pdo->beginTransaction();
    try {
        $now = date('Y-m-d H:i:s');
        if ($decision === 'reject') {
            $pdo->prepare('UPDATE purchase_workflow_steps SET status="rejected", acted_at=? WHERE id=?')
                ->execute([$now, $step['id']]);
            $pdo->prepare('UPDATE purchase_requests SET status="rejected", completed_at=? WHERE id=?')
                ->execute([$now, $pid]);
        } elseif ($decision === 'return') {
            $prev = $pdo->prepare('SELECT * FROM purchase_workflow_steps
                                   WHERE purchase_id = ? AND step_order < ?
                                   ORDER BY step_order DESC LIMIT 1');
            $prev->execute([$pid, $step['step_order']]);
            $prevRow = $prev->fetch();

            $pdo->prepare('UPDATE purchase_workflow_steps SET status="returned", acted_at=? WHERE id=?')
                ->execute([$now, $step['id']]);
            if ($prevRow) {
                $pdo->prepare('UPDATE purchase_workflow_steps SET status="active", acted_at=NULL WHERE id=?')
                    ->execute([$prevRow['id']]);
                $pdo->prepare('UPDATE purchase_requests SET status="returned", current_step_index=? WHERE id=?')
                    ->execute([$prevRow['step_order'], $pid]);
            } else {
                $pdo->prepare('UPDATE purchase_workflow_steps SET status="active", acted_at=NULL WHERE id=?')
                    ->execute([$step['id']]);
                $pdo->prepare('UPDATE purchase_requests SET status="returned" WHERE id=?')
                    ->execute([$pid]);
            }
        } else { // approve
            $pdo->prepare('UPDATE purchase_workflow_steps SET status="approved", acted_at=? WHERE id=?')
                ->execute([$now, $step['id']]);
            $next = $pdo->prepare('SELECT * FROM purchase_workflow_steps
                                   WHERE purchase_id = ? AND step_order > ?
                                   ORDER BY step_order ASC LIMIT 1');
            $next->execute([$pid, $step['step_order']]);
            $nextRow = $next->fetch();
            if ($nextRow) {
                $pdo->prepare('UPDATE purchase_workflow_steps SET status="active" WHERE id=?')->execute([$nextRow['id']]);
                $pdo->prepare('UPDATE purchase_requests SET status="in_progress", current_step_index=? WHERE id=?')
                    ->execute([$nextRow['step_order'], $pid]);
            } else {
                $pdo->prepare('UPDATE purchase_requests SET status="completed", completed_at=? WHERE id=?')
                    ->execute([$now, $pid]);
            }
        }

        if ($comment !== '') {
            $pdo->prepare('INSERT INTO purchase_comments (purchase_id, step_id, user_id, comment_text) VALUES (?,?,?,?)')
                ->execute([$pid, $step['id'], (int)$user['id'], $comment]);
        }

        raf_save_purchase_files($pdo, $pid, (int)$step['id'], (int)$user['id'], $UPLOAD_DIR);

        $pdo->commit();
        raf_log_activity((int)$user['id'], 'purchases', $pid, $decision, "قرار على مرحلة {$step['step_name']}: $decision");
        raf_success(null, 'تم تنفيذ الإجراء');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('فشل تنفيذ الإجراء', 500, $e->getMessage());
    }
}

// ============================================================ DELETE
if ($action === 'delete') {
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $p = $pdo->prepare('SELECT created_by FROM purchase_requests WHERE id = ?');
    $p->execute([$id]);
    $row = $p->fetch();
    if (!$row) raf_error('غير موجود', 404);
    if (!$isGodOrMgr && (int)$row['created_by'] !== (int)$user['id']) raf_error('لا تملك صلاحية الحذف', 403);

    $atts = $pdo->prepare('SELECT file_path FROM purchase_attachments WHERE purchase_id = ?');
    $atts->execute([$id]);
    foreach ($atts->fetchAll(PDO::FETCH_COLUMN) as $rel) {
        $abs = $UPLOAD_DIR . '/' . $rel;
        if (is_file($abs)) @unlink($abs);
    }
    @rmdir($UPLOAD_DIR . '/' . $id);

    $pdo->prepare('DELETE FROM purchase_requests WHERE id = ?')->execute([$id]);
    raf_log_activity((int)$user['id'], 'purchases', $id, 'delete', 'حذف طلب مشتريات');
    raf_success(null, 'تم الحذف');
}

// ============================================================ DOWNLOAD
if ($action === 'download') {
    Perm::require_level($user, 'purchases', 'view');
    $aid = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('SELECT a.*, p.created_by AS purchase_creator
                           FROM purchase_attachments a
                           JOIN purchase_requests p ON p.id = a.purchase_id
                           WHERE a.id = ? LIMIT 1');
    $stmt->execute([$aid]);
    $att = $stmt->fetch();
    if (!$att) raf_error('المرفق غير موجود', 404);
    if (!$isGodOrMgr && (int)$att['purchase_creator'] !== (int)$user['id']) {
        $c = $pdo->prepare('SELECT COUNT(*) FROM purchase_workflow_steps WHERE purchase_id = ? AND assigned_to_user_id = ?');
        $c->execute([$att['purchase_id'], $user['id']]);
        if ((int)$c->fetchColumn() === 0) raf_error('صلاحية غير كافية', 403);
    }
    $abs = $UPLOAD_DIR . '/' . $att['file_path'];
    if (!is_file($abs)) raf_error('الملف غير موجود على الخادم', 404);
    header('Content-Type: ' . ($att['mime_type'] ?: 'application/octet-stream'));
    header('Content-Disposition: inline; filename="' . rawurlencode($att['file_name']) . '"');
    header('Content-Length: ' . filesize($abs));
    readfile($abs);
    exit;
}

// ============================================================ SETTINGS (read - ADMIN ONLY)
if ($action === 'settings') {
    // Locked: only users with EDIT_FULL on purchases can view or manage default assignees
    Perm::require_level($user, 'purchases', 'edit');
    $rows = $pdo->query(
        'SELECT s.step_number, s.step_name, s.default_assigned_user_id, u.full_name AS default_assignee_name
         FROM purchase_workflow_settings s
         JOIN users u ON u.id = s.default_assigned_user_id
         ORDER BY s.step_number'
    )->fetchAll();
    raf_success($rows);
}

// ============================================================ SAVE SETTINGS (admin/manager only)
if ($action === 'save_settings') {
    Perm::require_level($user, 'purchases', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $settings = $b['settings'] ?? [];
    if (!is_array($settings) || count($settings) === 0) raf_error('البيانات مطلوبة');

    $upsert = $pdo->prepare(
        'INSERT INTO purchase_workflow_settings (step_number, step_name, default_assigned_user_id)
         VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE step_name = VALUES(step_name), default_assigned_user_id = VALUES(default_assigned_user_id)'
    );
    foreach ($settings as $s) {
        $n = (int)($s['step_number'] ?? 0);
        $name = trim((string)($s['step_name'] ?? ''));
        $uid = (int)($s['default_assigned_user_id'] ?? 0);
        if ($n < 1 || !$name || $uid < 1) continue;
        try { $upsert->execute([$n, $name, $uid]); }
        catch (Throwable $e) { /* skip invalid row */ }
    }
    raf_log_activity((int)$user['id'], 'purchases', null, 'update_settings', 'تحديث إعدادات مسار المشتريات');
    raf_success(null, 'تم حفظ الإعدادات');
}

raf_error('إجراء غير معروف', 404);
