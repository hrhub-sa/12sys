<?php
/**
 * Roles & Permissions API
 * GET  /api/roles/list           -> roles with permission counts
 * GET  /api/roles/modules        -> all modules
 * GET  /api/roles/permissions?role_id=X
 * POST /api/roles/save           -> {id?, name_ar, name_en?, description?}
 * POST /api/roles/delete         -> {id}
 * POST /api/roles/set_permissions-> {role_id, permissions: [{module_slug, level}]}
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user = Auth::user();
$pdo  = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

if ($action === 'list') {
    Perm::require_level($user, 'roles', 'view');
    $rows = $pdo->query(
        'SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS users_count
         FROM roles r ORDER BY r.is_system DESC, r.id'
    )->fetchAll();
    raf_success($rows);
}

if ($action === 'modules') {
    $rows = $pdo->query('SELECT * FROM modules ORDER BY sort_order')->fetchAll();
    raf_success($rows);
}

if ($action === 'permissions') {
    Perm::require_level($user, 'roles', 'view');
    $roleId = (int)($_GET['role_id'] ?? 0);
    if ($roleId <= 0) raf_error('role_id مطلوب');
    raf_success(Perm::map_for_role($roleId));
}

if ($action === 'save') {
    Perm::require_level($user, 'roles', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id  = (int)($b['id'] ?? 0);
    $nameAr = trim($b['name_ar'] ?? '');
    $nameEn = trim($b['name_en'] ?? '');
    $desc = trim($b['description'] ?? '');
    if (!$nameAr) raf_error('اسم الدور مطلوب');
    $slug = $b['slug'] ?? preg_replace('/[^a-z0-9_]+/','_', strtolower($nameEn ?: 'role_' . time()));

    if ($id > 0) {
        $r = $pdo->prepare('SELECT is_system FROM roles WHERE id = ?');
        $r->execute([$id]);
        $stmt = $pdo->prepare('UPDATE roles SET name_ar=?, name_en=?, description=? WHERE id=?');
        $stmt->execute([$nameAr,$nameEn,$desc,$id]);
        raf_success(['id' => $id], 'تم التحديث');
    } else {
        $stmt = $pdo->prepare('INSERT INTO roles (name_ar,name_en,slug,is_system,description) VALUES (?,?,?,0,?)');
        try {
            $stmt->execute([$nameAr,$nameEn,$slug,$desc]);
        } catch (PDOException $e) { raf_error('تعذّر إنشاء الدور', 409, $e->getMessage()); }
        $newId = (int)$pdo->lastInsertId();
        // Default all modules to 'none'
        $mods = $pdo->query('SELECT id FROM modules')->fetchAll(PDO::FETCH_COLUMN);
        $ins = $pdo->prepare('INSERT INTO permissions (role_id,module_id,level) VALUES (?,?,?)');
        foreach ($mods as $mid) $ins->execute([$newId, $mid, 'none']);
        raf_log_activity((int)$user['id'], 'roles', $newId, 'create', "دور جديد: $nameAr");
        raf_success(['id' => $newId], 'تم إنشاء الدور');
    }
}

if ($action === 'delete') {
    Perm::require_level($user, 'roles', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $r = $pdo->prepare('SELECT is_system FROM roles WHERE id = ?');
    $r->execute([$id]);
    $row = $r->fetch();
    if (!$row) raf_error('الدور غير موجود', 404);
    if ((int)$row['is_system'] === 1) raf_error('لا يمكن حذف دور نظامي', 403);
    // Check users
    $c = $pdo->prepare('SELECT COUNT(*) FROM users WHERE role_id = ?');
    $c->execute([$id]);
    if ((int)$c->fetchColumn() > 0) raf_error('لا يمكن الحذف: يوجد مستخدمون يملكون هذا الدور', 409);
    $pdo->prepare('DELETE FROM roles WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

if ($action === 'set_permissions') {
    Perm::require_level($user, 'roles', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $roleId = (int)($b['role_id'] ?? 0);
    $perms  = $b['permissions'] ?? [];
    if ($roleId <= 0 || !is_array($perms)) raf_error('بيانات غير صالحة');

    $modMap = [];
    foreach ($pdo->query('SELECT id, slug FROM modules')->fetchAll() as $m) $modMap[$m['slug']] = (int)$m['id'];

    $upsert = $pdo->prepare(
        'INSERT INTO permissions (role_id,module_id,level) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE level = VALUES(level)'
    );
    foreach ($perms as $p) {
        $slug = $p['module_slug'] ?? '';
        $lvl  = $p['level'] ?? 'none';
        if (!isset($modMap[$slug]) || !isset(Perm::RANK[$lvl])) continue;
        $upsert->execute([$roleId, $modMap[$slug], $lvl]);
    }
    raf_log_activity((int)$user['id'], 'roles', $roleId, 'update_perms', 'تعديل صلاحيات الدور');
    raf_success(null, 'تم تحديث الصلاحيات');
}

raf_error('إجراء غير معروف', 404);
