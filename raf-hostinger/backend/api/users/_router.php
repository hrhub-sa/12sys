<?php
/**
 * Users CRUD - list, create, update, delete
 * GET  /api/users/list
 * POST /api/users/save   (id optional; if given -> update)
 * POST /api/users/delete { id }
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user = Auth::user();
$pdo  = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

if ($action === 'list') {
    Perm::require_level($user, 'users', 'view');
    $rows = $pdo->query(
        'SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.last_login_at, u.created_at,
                r.id AS role_id, r.name_ar AS role_name, r.slug AS role_slug,
                d.id AS department_id, d.name_ar AS department_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN departments d ON d.id = u.department_id
         ORDER BY u.id DESC'
    )->fetchAll();
    raf_success($rows);
}

if ($action === 'save') {
    Perm::require_level($user, 'users', 'edit');
    raf_require_method('POST');
    $b = raf_input();

    $id       = (int)($b['id'] ?? 0);
    $name     = trim($b['full_name'] ?? '');
    $email    = trim($b['email'] ?? '');
    $phone    = trim($b['phone'] ?? '');
    $roleId   = (int)($b['role_id'] ?? 0);
    $deptId   = !empty($b['department_id']) ? (int)$b['department_id'] : null;
    $isActive = (int)($b['is_active'] ?? 1);
    $password = (string)($b['password'] ?? '');

    if (!$name || !$email || !$roleId) raf_error('الاسم والبريد والدور مطلوبة');

    if ($id > 0) {
        if ($password !== '') {
            $stmt = $pdo->prepare('UPDATE users SET full_name=?,email=?,phone=?,role_id=?,department_id=?,is_active=?,password_hash=? WHERE id=?');
            $stmt->execute([$name,$email,$phone,$roleId,$deptId,$isActive,password_hash($password, PASSWORD_BCRYPT),$id]);
        } else {
            $stmt = $pdo->prepare('UPDATE users SET full_name=?,email=?,phone=?,role_id=?,department_id=?,is_active=? WHERE id=?');
            $stmt->execute([$name,$email,$phone,$roleId,$deptId,$isActive,$id]);
        }
        raf_log_activity((int)$user['id'], 'users', $id, 'update', "تحديث مستخدم $name");
        raf_success(['id' => $id], 'تم التحديث');
    } else {
        if ($password === '') raf_error('كلمة المرور مطلوبة');
        $stmt = $pdo->prepare('INSERT INTO users (full_name,email,phone,role_id,department_id,is_active,password_hash) VALUES (?,?,?,?,?,?,?)');
        try {
            $stmt->execute([$name,$email,$phone,$roleId,$deptId,$isActive,password_hash($password, PASSWORD_BCRYPT)]);
        } catch (PDOException $e) {
            raf_error('البريد مستخدم مسبقاً أو خطأ في البيانات', 409, $e->getMessage());
        }
        $newId = (int)$pdo->lastInsertId();
        raf_log_activity((int)$user['id'], 'users', $newId, 'create', "إنشاء مستخدم $name");
        raf_success(['id' => $newId], 'تم الإنشاء');
    }
}

if ($action === 'delete') {
    Perm::require_level($user, 'users', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    if ($id <= 0) raf_error('المعرّف مطلوب');
    if ($id === (int)$user['id']) raf_error('لا يمكنك حذف حسابك');
    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$id]);
    raf_log_activity((int)$user['id'], 'users', $id, 'delete', 'حذف مستخدم');
    raf_success(null, 'تم الحذف');
}

raf_error('إجراء غير معروف', 404);
