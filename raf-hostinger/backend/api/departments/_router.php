<?php
/**
 * Departments API
 * GET  /api/departments/list
 * POST /api/departments/save   { id?, name_ar, name_en?, manager_user_id? }
 * POST /api/departments/delete { id }
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user = Auth::user();
$pdo = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

if ($action === 'list') {
    Perm::require_level($user, 'departments', 'view');
    $rows = $pdo->query(
        'SELECT d.*, u.full_name AS manager_name,
                (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id) AS employees_count
         FROM departments d LEFT JOIN users u ON u.id = d.manager_user_id
         ORDER BY d.id'
    )->fetchAll();
    raf_success($rows);
}

if ($action === 'save') {
    Perm::require_level($user, 'departments', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $nameAr = trim($b['name_ar'] ?? '');
    $nameEn = trim($b['name_en'] ?? '');
    $mgr = !empty($b['manager_user_id']) ? (int)$b['manager_user_id'] : null;
    if (!$nameAr) raf_error('الاسم مطلوب');
    if ($id > 0) {
        $pdo->prepare('UPDATE departments SET name_ar=?, name_en=?, manager_user_id=? WHERE id=?')
            ->execute([$nameAr,$nameEn,$mgr,$id]);
        raf_success(['id' => $id], 'تم التحديث');
    } else {
        $pdo->prepare('INSERT INTO departments (name_ar,name_en,manager_user_id) VALUES (?,?,?)')
            ->execute([$nameAr,$nameEn,$mgr]);
        raf_success(['id' => $pdo->lastInsertId()], 'تم الإنشاء');
    }
}

if ($action === 'delete') {
    Perm::require_level($user, 'departments', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $pdo->prepare('DELETE FROM departments WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

raf_error('إجراء غير معروف', 404);
