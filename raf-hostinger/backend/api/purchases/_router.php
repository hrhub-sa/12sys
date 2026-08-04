<?php
/**
 * Purchases (Procurement) API
 *
 * GET  /api/purchases/list?scope=my|all
 * GET  /api/purchases/get?id=
 * POST /api/purchases/create           JSON: { title, description, estimated_cost?, steps: [{step_name, assigned_to_user_id}, ...] }
 * POST /api/purchases/step_action      multipart: purchase_id, decision(approve|reject|return), comment?, files[] (optional)
 * POST /api/purchases/delete           JSON: { id } — creator or manager
 * GET  /api/purchases/download?id=     attachment id
 */

require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user   = Auth::user();
$pdo    = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');
$isGodOrMgr = Perm::is_god($user) || $user['role_slug'] === 'company_manager';

// Ensure upload directory exists
$UPLOAD_DIR = realpath(__DIR__ . '/../../') . '/uploads/purchases';
if (!is_dir($UPLOAD_DIR)) @mkdir($UPLOAD_DIR, 0755, true);

/** Small helper: attach visibility filter for non-managers */
function raf_purchase_visibility(int $userId): array {
    return [
        'sql' => 'WHERE p.created_by = :uid1
                  OR EXISTS (SELECT 1 FROM purchase_workflow_steps s WHERE s.purchase_id = p.id AND s.assigned_to_user_id = :uid2)',
        'params' => [':uid1' => $userId, ':uid2' => $userId],
    ];
}

/** Generate next request code like PR-2026-0001 */
function raf_next_request_code(PDO $pdo): string {
    $year = date('Y');
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM purchase_requests WHERE YEAR(created_at) = ?");
    $stmt->execute([$year]);
    $seq = ((int)$stmt->fetchColumn()) + 1;
    return sprintf('PR-%s-%04d', $year, $seq);
}

/** ----------------------------------------------------------------- LIST */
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

/** ----------------------------------------------------------------- KPI */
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

/** ----------------------------------------------------------------- GET */
if ($action === 'get') {
    Perm::require_level($user, 'purchases', 'view');
    $id = (int)($_GET['id'] ?? 0);

    $stmt = $pdo->prepare('SELECT p.*, u.full_name AS creator_name FROM purchase_requests p JOIN users u ON u.id = p.created_by WHERE p.id = ?');
    $stmt->execute([$id]);
    $req = $stmt->fetch();
    if (!$req) raf_error('طلب الشراء غير موجود', 404);

    // Visibility check
    if (!$isGodOrMgr && (int)$req['created_by'] !== (int)$user['id']) {
        $c = $pdo->prepare('SELECT COUNT(*) FROM purchase_workflow_steps WHERE purchase_id = ? AND assigned_to_user_id = ?');
        $c->execute([$id, $user['id']]);
        if ((int)$c->fetchColumn() === 0) raf_error('لا تملك صلاحية عرض هذا الطلب', 403);
    }

    $st = $pdo->prepare('SELECT s.*, u.full_name AS assignee_name
                         FROM purchase_workflow_steps s JOIN users u ON u.id = s.assigned_to_user_id
                         WHERE s.purchase_id = ? ORDER BY s.step_order');
    $st->execute([$id]);
    $req['steps'] = $st->fetchAll();

    $cm = $pdo->prepare('SELECT c.*, u.full_name AS user_name FROM purchase_comments c
                         JOIN users u ON u.id = c.user_id
                         WHERE c.purchase_id = ? ORDER BY c.id DESC');
    $cm->execute([$id]);
    $req['comments'] = $cm->fetchAll();

    $at = $pdo->prepare('SELECT a.id, a.step_id, a.file_name, a.mime_type, a.file_size, a.created_at,
                                u.full_name AS uploader_name
                         FROM purchase_attachments a JOIN users u ON u.id = a.uploaded_by_user_id
                         WHERE a.purchase_id = ? ORDER BY a.id DESC');
    $at->execute([$id]);
    $req['attachments'] = $at->fetchAll();

    raf_success($req);
}

/** ----------------------------------------------------------------- CREATE */
if ($action === 'create') {
    Perm::require_level($user, 'purchases', 'action');
    raf_require_method('POST');
    $b = raf_input();

    $title = trim($b['title'] ?? '');
    $desc  = trim($b['description'] ?? '');
    $cost  = isset($b['estimated_cost']) && $b['estimated_cost'] !== '' ? (float)$b['estimated_cost'] : null;
    $steps = $b['steps'] ?? [];

    if (!$title) raf_error('عنوان الطلب مطلوب');
    if (!is_array($steps) || count($steps) === 0) raf_error('يجب إضافة مرحلة واحدة على الأقل');

    // Validate steps
    foreach ($steps as $i => $s) {
        if (empty($s['step_name']) || empty($s['assigned_to_user_id'])) {
            raf_error('كل مرحلة تحتاج إلى اسم ومسؤول');
        }
    }

    $pdo->beginTransaction();
    try {
        $code = raf_next_request_code($pdo);
        $pdo->prepare(
            'INSERT INTO purchase_requests (request_code, title, description, estimated_cost, created_by, current_step_index, status)
             VALUES (?,?,?,?,?, 1, "in_progress")'
        )->execute([$code, $title, $desc, $cost, (int)$user['id']]);
        $pid = (int)$pdo->lastInsertId();

        $ins = $pdo->prepare(
            'INSERT INTO purchase_workflow_steps (purchase_id, step_order, step_name, assigned_to_user_id, status)
             VALUES (?,?,?,?,?)'
        );
        foreach ($steps as $i => $s) {
            $ins->execute([
                $pid,
                $i + 1,
                trim($s['step_name']),
                (int)$s['assigned_to_user_id'],
                $i === 0 ? 'active' : 'pending',
            ]);
        }

        $pdo->commit();
        raf_log_activity((int)$user['id'], 'purchases', $pid, 'create', "إنشاء طلب مشتريات: $title ($code)");
        raf_success(['id' => $pid, 'request_code' => $code], 'تم إنشاء الطلب');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('تعذّر إنشاء الطلب', 500, $e->getMessage());
    }
}

/** ----------------------------------------------------------------- STEP ACTION */
if ($action === 'step_action') {
    Perm::require_level($user, 'purchases', 'action');
    raf_require_method('POST');

    // Accept both JSON and multipart (files require multipart)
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
                // No previous — re-activate self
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

        // Save comment
        if ($comment !== '') {
            $pdo->prepare('INSERT INTO purchase_comments (purchase_id, step_id, user_id, comment_text) VALUES (?,?,?,?)')
                ->execute([$pid, $step['id'], (int)$user['id'], $comment]);
        }

        // Save attachments
        if (!empty($_FILES['files'])) {
            $files = $_FILES['files'];
            $count = is_array($files['name']) ? count($files['name']) : 0;
            $insAtt = $pdo->prepare(
                'INSERT INTO purchase_attachments (purchase_id, step_id, uploaded_by_user_id, file_path, file_name, mime_type, file_size)
                 VALUES (?,?,?,?,?,?,?)'
            );
            $subdir = $UPLOAD_DIR . '/' . $pid;
            if (!is_dir($subdir)) @mkdir($subdir, 0755, true);

            for ($i = 0; $i < $count; $i++) {
                if (($files['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) continue;
                if ($files['size'][$i] > 20 * 1024 * 1024) continue; // 20MB cap
                $orig = $files['name'][$i];
                $safe = bin2hex(random_bytes(6)) . '_' . preg_replace('/[^\w\.\-]/u', '_', $orig);
                $rel  = "$pid/$safe";
                $abs  = $subdir . '/' . $safe;
                if (!move_uploaded_file($files['tmp_name'][$i], $abs)) continue;
                $insAtt->execute([
                    $pid, $step['id'], (int)$user['id'],
                    $rel, $orig,
                    $files['type'][$i] ?: 'application/octet-stream',
                    (int)$files['size'][$i],
                ]);
            }
        }

        $pdo->commit();
        raf_log_activity((int)$user['id'], 'purchases', $pid, $decision, "قرار على مرحلة {$step['step_name']}: $decision");
        raf_success(null, 'تم تنفيذ الإجراء');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('فشل تنفيذ الإجراء', 500, $e->getMessage());
    }
}

/** ----------------------------------------------------------------- DELETE */
if ($action === 'delete') {
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);

    $p = $pdo->prepare('SELECT created_by FROM purchase_requests WHERE id = ?');
    $p->execute([$id]);
    $row = $p->fetch();
    if (!$row) raf_error('غير موجود', 404);
    if (!$isGodOrMgr && (int)$row['created_by'] !== (int)$user['id']) {
        raf_error('لا تملك صلاحية الحذف', 403);
    }

    // Clean up files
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

/** ----------------------------------------------------------------- DOWNLOAD */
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

    // Visibility check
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

raf_error('إجراء غير معروف', 404);
