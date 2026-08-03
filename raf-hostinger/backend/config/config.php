<?php
/**
 * RAF System - Database Configuration
 * Edit these values to match your Hostinger MySQL credentials.
 */

return [
    'host'     => getenv('DB_HOST') ?: 'localhost',
    'name'     => getenv('DB_NAME') ?: 'raf_db',
    'user'     => getenv('DB_USER') ?: 'root',
    'pass'     => getenv('DB_PASS') ?: '',
    'charset'  => 'utf8mb4',
    'port'     => (int)(getenv('DB_PORT') ?: 3306),

    // JWT signing secret - CHANGE THIS IN PRODUCTION
    'jwt_secret' => getenv('JWT_SECRET') ?: 'raf-change-this-secret-in-production-2026',
    'jwt_ttl'    => 60 * 60 * 12, // 12 hours

    // Timezone
    'timezone' => 'Asia/Riyadh',
];
