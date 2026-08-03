<?php
/**
 * Lookups: users list for dropdowns, activity feed
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
raf_cors();
Auth::user();
$pdo = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

if ($action === 'users_lookup') {
    $rows = $pdo->query('SELECT id, full_name, email FROM users WHERE is_active = 1 ORDER BY full_name')->fetchAll();
    raf_success($rows);
}

if ($action === 'recent') {
    $rows = $pdo->query(
        "SELECT a.*, u.full_name AS user_name FROM activities a
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.id DESC LIMIT 50"
    )->fetchAll();
    raf_success($rows);
}
raf_error('غير موجود', 404);
