<?php
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
require_once __DIR__ . '/../../config/database.php';
raf_cors();
raf_require_method('POST');

$body = raf_input();
$email = trim($body['email'] ?? '');
$pass  = (string)($body['password'] ?? '');

if (!$email || !$pass) raf_error('البريد وكلمة المرور مطلوبان');

$pdo = Database::conn();
$stmt = $pdo->prepare(
    'SELECT u.*, r.slug AS role_slug, r.name_ar AS role_name
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE u.email = ? LIMIT 1'
);
$stmt->execute([$email]);
$user = $stmt->fetch();

if (!$user || !password_verify($pass, $user['password_hash'])) {
    raf_error('بيانات الدخول غير صحيحة', 401);
}
if ((int)$user['is_active'] !== 1) raf_error('الحساب معطّل', 403);

$pdo->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?')->execute([$user['id']]);
raf_log_activity((int)$user['id'], 'auth', (int)$user['id'], 'login', 'تسجيل دخول');

$token = Auth::issue([
    'uid'  => (int)$user['id'],
    'role' => $user['role_slug'],
]);

unset($user['password_hash']);
raf_success(['token' => $token, 'user' => $user], 'تم تسجيل الدخول');
