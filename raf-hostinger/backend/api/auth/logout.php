<?php
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
raf_cors();
raf_require_method('POST');
$user = Auth::user();
raf_log_activity((int)$user['id'], 'auth', (int)$user['id'], 'logout', 'خروج');
raf_success(null, 'تم تسجيل الخروج');
