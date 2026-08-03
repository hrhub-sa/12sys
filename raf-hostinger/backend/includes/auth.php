<?php
/**
 * RAF - JWT Auth (HS256, no external dependencies)
 * Compatible with any PHP 7.4+ / 8.x on Hostinger shared hosting.
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/response.php';

class Auth
{
    private static function b64url(string $s): string
    {
        return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
    }

    private static function b64url_decode(string $s): string
    {
        $r = strlen($s) % 4;
        if ($r) $s .= str_repeat('=', 4 - $r);
        return base64_decode(strtr($s, '-_', '+/'));
    }

    public static function issue(array $payload): string
    {
        $cfg = require __DIR__ . '/../config/config.php';
        $header = ['typ' => 'JWT', 'alg' => 'HS256'];
        $payload['iat'] = time();
        $payload['exp'] = time() + $cfg['jwt_ttl'];

        $h = self::b64url(json_encode($header, JSON_UNESCAPED_UNICODE));
        $p = self::b64url(json_encode($payload, JSON_UNESCAPED_UNICODE));
        $sig = hash_hmac('sha256', "$h.$p", $cfg['jwt_secret'], true);
        return "$h.$p." . self::b64url($sig);
    }

    public static function verify(string $token): ?array
    {
        $cfg = require __DIR__ . '/../config/config.php';
        $parts = explode('.', $token);
        if (count($parts) !== 3) return null;
        [$h, $p, $s] = $parts;
        $expected = self::b64url(hash_hmac('sha256', "$h.$p", $cfg['jwt_secret'], true));
        if (!hash_equals($expected, $s)) return null;
        $payload = json_decode(self::b64url_decode($p), true);
        if (!is_array($payload)) return null;
        if (isset($payload['exp']) && $payload['exp'] < time()) return null;
        return $payload;
    }

    /** Read bearer token from Authorization header */
    public static function bearer(): ?string
    {
        $h = null;
        if (isset($_SERVER['HTTP_AUTHORIZATION'])) $h = $_SERVER['HTTP_AUTHORIZATION'];
        elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) $h = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        elseif (function_exists('getallheaders')) {
            $all = getallheaders();
            foreach ($all as $k => $v) if (strcasecmp($k, 'Authorization') === 0) { $h = $v; break; }
        }
        if (!$h) return null;
        if (stripos($h, 'Bearer ') !== 0) return null;
        return trim(substr($h, 7));
    }

    /** Require valid token; returns full user record + role slug */
    public static function user(): array
    {
        $token = self::bearer();
        if (!$token) raf_error('التوثيق مطلوب', 401);
        $payload = self::verify($token);
        if (!$payload || empty($payload['uid'])) raf_error('جلسة غير صالحة أو منتهية', 401);

        $pdo = Database::conn();
        $stmt = $pdo->prepare(
            'SELECT u.*, r.slug AS role_slug, r.name_ar AS role_name, d.name_ar AS department_name
             FROM users u
             JOIN roles r ON r.id = u.role_id
             LEFT JOIN departments d ON d.id = u.department_id
             WHERE u.id = ? AND u.is_active = 1 LIMIT 1'
        );
        $stmt->execute([$payload['uid']]);
        $u = $stmt->fetch();
        if (!$u) raf_error('المستخدم غير موجود أو معطّل', 401);
        unset($u['password_hash']);
        return $u;
    }
}
