<?php
/**
 * Dashboard summary counts + recent activities
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();
raf_require_method('GET');

$user = Auth::user();
Perm::require_level($user, 'dashboard', 'view');

$pdo = Database::conn();

$counts = [
    'employees_total'   => (int)$pdo->query('SELECT COUNT(*) FROM employees')->fetchColumn(),
    'employees_active'  => (int)$pdo->query("SELECT COUNT(*) FROM employees WHERE status='active'")->fetchColumn(),
    'employees_leave'   => (int)$pdo->query("SELECT COUNT(*) FROM employees WHERE status='on_leave'")->fetchColumn(),
    'employees_suspended' => (int)$pdo->query("SELECT COUNT(*) FROM employees WHERE status='suspended'")->fetchColumn(),
    'departments'       => (int)$pdo->query('SELECT COUNT(*) FROM departments')->fetchColumn(),
    'tasks_total'       => (int)$pdo->query('SELECT COUNT(*) FROM tasks')->fetchColumn(),
    'tasks_pending'     => (int)$pdo->query("SELECT COUNT(*) FROM tasks WHERE status IN ('pending','in_progress','returned')")->fetchColumn(),
    'tasks_completed'   => (int)$pdo->query("SELECT COUNT(*) FROM tasks WHERE status IN ('completed','approved')")->fetchColumn(),
    'users_total'       => (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
];

// My pending steps
$stmt = $pdo->prepare(
    "SELECT COUNT(*) FROM task_workflow_steps s
     JOIN tasks t ON t.id = s.task_id
     WHERE s.assignee_user_id = ? AND s.status = 'active'"
);
$stmt->execute([$user['id']]);
$counts['my_pending_approvals'] = (int)$stmt->fetchColumn();

// Expiring documents in next 30 days
$expiring = $pdo->query(
    "SELECT id, full_name, employee_code,
        id_expiry, passport_expiry, insurance_expiry, contract_end
     FROM employees
     WHERE (id_expiry IS NOT NULL AND DATEDIFF(id_expiry, CURDATE()) BETWEEN 0 AND 30)
        OR (passport_expiry IS NOT NULL AND DATEDIFF(passport_expiry, CURDATE()) BETWEEN 0 AND 30)
        OR (insurance_expiry IS NOT NULL AND DATEDIFF(insurance_expiry, CURDATE()) BETWEEN 0 AND 30)
        OR (contract_end IS NOT NULL AND DATEDIFF(contract_end, CURDATE()) BETWEEN 0 AND 30)
     ORDER BY LEAST(
        COALESCE(id_expiry,'9999-12-31'),
        COALESCE(passport_expiry,'9999-12-31'),
        COALESCE(insurance_expiry,'9999-12-31'),
        COALESCE(contract_end,'9999-12-31')
     )
     LIMIT 20"
)->fetchAll();

// Recent activities
$activities = $pdo->query(
    "SELECT a.*, u.full_name AS user_name
     FROM activities a LEFT JOIN users u ON u.id = a.user_id
     ORDER BY a.id DESC LIMIT 15"
)->fetchAll();

// Tasks by status for chart
$tasksByStatus = $pdo->query(
    "SELECT status, COUNT(*) AS c FROM tasks GROUP BY status"
)->fetchAll();

// Employees by department
$empByDept = $pdo->query(
    "SELECT COALESCE(d.name_ar,'بدون قسم') AS name, COUNT(e.id) AS c
     FROM employees e LEFT JOIN departments d ON d.id = e.department_id
     GROUP BY e.department_id ORDER BY c DESC LIMIT 10"
)->fetchAll();

raf_success([
    'counts'          => $counts,
    'expiring'        => $expiring,
    'activities'      => $activities,
    'tasks_by_status' => $tasksByStatus,
    'emp_by_dept'     => $empByDept,
]);
