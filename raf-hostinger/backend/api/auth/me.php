<?php
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();
raf_require_method('GET');

$user = Auth::user();
$permissions = Perm::map_for_role((int)$user['role_id']);
raf_success(['user' => $user, 'permissions' => $permissions]);
