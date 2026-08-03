<?php
/**
 * Tasks & Workflows API
 * GET  /api/tasks/list?scope=my|all
 * GET  /api/tasks/get?id=
 * POST /api/tasks/save     { title, description, priority, due_date, assignees:[user_id,...], actions:[review|approve|execute|notify,...] }
 * POST /api/tasks/act      { task_id, decision: approve|reject|return, note? }  -- current step actor only
 * POST /api/tasks/delete   { id } -- creator or manager
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user = Auth::user();
$pdo  = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');
$isGodOrMgr = Perm::is_god($user) || $user['role_slug'] === 'company_manager';

if ($action === 'list') {
    Perm::require_level($user, 'tasks', 'view');
    $scope = $_GET['scope'] ?? 'my';
    $params = [];
    $where = '';
    if ($scope === 'my' || !$isGodOrMgr) {
        // Show tasks: created by me OR assigned to me on any step
        $where = 'WHERE t.created_by = :uid1
                  OR EXISTS (SELECT 1 FROM task_workflow_steps s WHERE s.task_id = t.id AND s.assignee_user_id = :uid2)';
        $params[':uid1'] = (int)$user['id'];
        $params[':uid2'] = (int)$user['id'];
    }
    $sql = "SELECT t.*, u.full_name AS creator_name,
                   (SELECT COUNT(*) FROM task_workflow_steps s WHERE s.task_id = t.id) AS total_steps,
                   (SELECT s2.assignee_user_id FROM task_workflow_steps s2 WHERE s2.task_id = t.id AND s2.status = 'active' LIMIT 1) AS current_assignee_id,
                   (SELECT u2.full_name FROM task_workflow_steps s3 JOIN users u2 ON u2.id = s3.assignee_user_id
                        WHERE s3.task_id = t.id AND s3.status = 'active' LIMIT 1) AS current_assignee_name
            FROM tasks t
            JOIN users u ON u.id = t.created_by
            $where
            ORDER BY t.id DESC LIMIT 500";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    raf_success($stmt->fetchAll());
}

if ($action === 'get') {
    Perm::require_level($user, 'tasks', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('SELECT t.*, u.full_name AS creator_name FROM tasks t JOIN users u ON u.id = t.created_by WHERE t.id = ?');
    $stmt->execute([$id]);
    $task = $stmt->fetch();
    if (!$task) raf_error('المهمة غير موجودة', 404);

    // Visibility check
    if (!$isGodOrMgr && (int)$task['created_by'] !== (int)$user['id']) {
        $c = $pdo->prepare('SELECT COUNT(*) FROM task_workflow_steps WHERE task_id = ? AND assignee_user_id = ?');
        $c->execute([$id, $user['id']]);
        if ((int)$c->fetchColumn() === 0) raf_error('لا تملك صلاحية على هذه المهمة', 403);
    }

    $st = $pdo->prepare(
        'SELECT s.*, u.full_name AS assignee_name
         FROM task_workflow_steps s JOIN users u ON u.id = s.assignee_user_id
         WHERE s.task_id = ? ORDER BY s.step_order'
    );
    $st->execute([$id]);
    $task['steps'] = $st->fetchAll();

    $lg = $pdo->prepare(
        'SELECT l.*, u.full_name AS user_name FROM task_logs l LEFT JOIN users u ON u.id = l.user_id
         WHERE l.task_id = ? ORDER BY l.id DESC'
    );
    $lg->execute([$id]);
    $task['logs'] = $lg->fetchAll();

    raf_success($task);
}

if ($action === 'save') {
    Perm::require_level($user, 'tasks', 'action');
    raf_require_method('POST');
    $b = raf_input();
    $title = trim($b['title'] ?? '');
    $desc  = trim($b['description'] ?? '');
    $pri   = $b['priority'] ?? 'medium';
    $due   = !empty($b['due_date']) ? $b['due_date'] : null;
    $assignees = $b['assignees'] ?? [];
    $actions   = $b['actions'] ?? [];

    if (!$title) raf_error('العنوان مطلوب');
    if (!is_array($assignees) || count($assignees) === 0) raf_error('يجب تحديد متلقي واحد على الأقل');

    if (!in_array($pri, ['low','medium','high','urgent'], true)) $pri = 'medium';

    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO tasks (title, description, priority, status, current_step, created_by, due_date)
             VALUES (?,?,?, "pending", 1, ?, ?)'
        )->execute([$title,$desc,$pri,(int)$user['id'],$due]);
        $taskId = (int)$pdo->lastInsertId();

        $stepIns = $pdo->prepare(
            'INSERT INTO task_workflow_steps (task_id, step_order, assignee_user_id, action, status)
             VALUES (?,?,?,?,?)'
        );
        foreach ($assignees as $i => $uid) {
            $act = $actions[$i] ?? 'review';
            if (!in_array($act, ['review','approve','execute','notify'], true)) $act = 'review';
            $status = ($i === 0) ? 'active' : 'waiting';
            $stepIns->execute([$taskId, $i + 1, (int)$uid, $act, $status]);
        }
        // mark task in_progress once first step is active
        $pdo->prepare("UPDATE tasks SET status='in_progress' WHERE id = ?")->execute([$taskId]);

        $pdo->prepare('INSERT INTO task_logs (task_id, user_id, action, to_status, note) VALUES (?,?, "create", "in_progress", ?)')
            ->execute([$taskId, (int)$user['id'], "إنشاء مهمة: $title"]);

        $pdo->commit();
        raf_log_activity((int)$user['id'], 'tasks', $taskId, 'create', "إنشاء مهمة: $title");
        raf_success(['id' => $taskId], 'تم إنشاء المهمة');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('تعذّر إنشاء المهمة', 500, $e->getMessage());
    }
}

if ($action === 'act') {
    Perm::require_level($user, 'tasks', 'action');
    raf_require_method('POST');
    $b = raf_input();
    $taskId = (int)($b['task_id'] ?? 0);
    $decision = $b['decision'] ?? '';
    $note = trim($b['note'] ?? '');
    if (!$taskId || !in_array($decision, ['approve','reject','return'], true)) raf_error('طلب غير صالح');

    $t = $pdo->prepare('SELECT * FROM tasks WHERE id = ?');
    $t->execute([$taskId]);
    $task = $t->fetch();
    if (!$task) raf_error('المهمة غير موجودة', 404);
    if (in_array($task['status'], ['completed','approved','rejected'], true)) raf_error('المهمة مغلقة بالفعل', 409);

    $cur = $pdo->prepare("SELECT * FROM task_workflow_steps WHERE task_id = ? AND status = 'active' LIMIT 1");
    $cur->execute([$taskId]);
    $step = $cur->fetch();
    if (!$step) raf_error('لا توجد خطوة نشطة', 409);
    if ((int)$step['assignee_user_id'] !== (int)$user['id'] && !$isGodOrMgr) {
        raf_error('لست المستلم الحالي لهذه المهمة', 403);
    }

    $pdo->beginTransaction();
    try {
        $now = date('Y-m-d H:i:s');
        if ($decision === 'reject') {
            $pdo->prepare('UPDATE task_workflow_steps SET status="rejected", note=?, acted_at=? WHERE id=?')
                ->execute([$note,$now,$step['id']]);
            $pdo->prepare('UPDATE tasks SET status="rejected", completed_at=? WHERE id=?')
                ->execute([$now,$taskId]);
            $pdo->prepare('INSERT INTO task_logs (task_id,user_id,action,to_status,note) VALUES (?,?, "reject","rejected",?)')
                ->execute([$taskId, $user['id'], $note]);
        } elseif ($decision === 'return') {
            $prev = $pdo->prepare('SELECT * FROM task_workflow_steps WHERE task_id = ? AND step_order < ? ORDER BY step_order DESC LIMIT 1');
            $prev->execute([$taskId, $step['step_order']]);
            $prevRow = $prev->fetch();
            $pdo->prepare('UPDATE task_workflow_steps SET status="returned", note=?, acted_at=? WHERE id=?')
                ->execute([$note,$now,$step['id']]);
            if ($prevRow) {
                $pdo->prepare('UPDATE task_workflow_steps SET status="active", acted_at=NULL WHERE id=?')->execute([$prevRow['id']]);
                $pdo->prepare('UPDATE tasks SET status="returned", current_step=? WHERE id=?')->execute([$prevRow['step_order'],$taskId]);
            } else {
                // No previous step; keep task returned but re-open first step
                $pdo->prepare('UPDATE task_workflow_steps SET status="active" WHERE task_id=? AND step_order=1')->execute([$taskId]);
                $pdo->prepare('UPDATE tasks SET status="returned", current_step=1 WHERE id=?')->execute([$taskId]);
            }
            $pdo->prepare('INSERT INTO task_logs (task_id,user_id,action,to_status,note) VALUES (?,?, "return","returned",?)')
                ->execute([$taskId, $user['id'], $note]);
        } else { // approve
            $pdo->prepare('UPDATE task_workflow_steps SET status="completed", note=?, acted_at=? WHERE id=?')
                ->execute([$note,$now,$step['id']]);
            $next = $pdo->prepare('SELECT * FROM task_workflow_steps WHERE task_id = ? AND step_order > ? ORDER BY step_order ASC LIMIT 1');
            $next->execute([$taskId, $step['step_order']]);
            $nextRow = $next->fetch();
            if ($nextRow) {
                $pdo->prepare('UPDATE task_workflow_steps SET status="active" WHERE id=?')->execute([$nextRow['id']]);
                $pdo->prepare('UPDATE tasks SET status="in_progress", current_step=? WHERE id=?')->execute([$nextRow['step_order'],$taskId]);
                $toStatus = 'in_progress';
            } else {
                $pdo->prepare('UPDATE tasks SET status="approved", completed_at=? WHERE id=?')->execute([$now,$taskId]);
                $toStatus = 'approved';
            }
            $pdo->prepare('INSERT INTO task_logs (task_id,user_id,action,to_status,note) VALUES (?,?, "approve",?,?)')
                ->execute([$taskId, $user['id'], $toStatus, $note]);
        }
        $pdo->commit();
        raf_log_activity((int)$user['id'], 'tasks', $taskId, $decision, "قرار على المهمة: $decision");
        raf_success(null, 'تم تنفيذ الإجراء');
    } catch (Throwable $e) {
        $pdo->rollBack();
        raf_error('فشل تنفيذ الإجراء', 500, $e->getMessage());
    }
}

if ($action === 'delete') {
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $t = $pdo->prepare('SELECT created_by FROM tasks WHERE id = ?');
    $t->execute([$id]);
    $row = $t->fetch();
    if (!$row) raf_error('غير موجودة', 404);
    if (!$isGodOrMgr && (int)$row['created_by'] !== (int)$user['id']) raf_error('لا تملك صلاحية الحذف', 403);
    $pdo->prepare('DELETE FROM tasks WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

raf_error('إجراء غير معروف', 404);
