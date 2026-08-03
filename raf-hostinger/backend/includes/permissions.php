<?php
/**
 * RAF - Permission Enforcement Helper
 * Levels hierarchy: none < view < action < edit
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/response.php';

class Perm
{
    public const RANK = ['none' => 0, 'view' => 1, 'action' => 2, 'edit' => 3];

    public static function level(int $roleId, string $moduleSlug): string
    {
        $pdo = Database::conn();
        $stmt = $pdo->prepare(
            'SELECT p.level FROM permissions p
             JOIN modules m ON m.id = p.module_id
             WHERE p.role_id = ? AND m.slug = ? LIMIT 1'
        );
        $stmt->execute([$roleId, $moduleSlug]);
        $row = $stmt->fetch();
        return $row['level'] ?? 'none';
    }

    /** Site creator bypasses all checks */
    public static function is_god(array $user): bool
    {
        return ($user['role_slug'] ?? '') === 'site_creator';
    }

    /** Enforce min level for the current user on a module; abort with 403 otherwise */
    public static function require_level(array $user, string $moduleSlug, string $minLevel): void
    {
        if (self::is_god($user)) return;
        $have = self::level((int)$user['role_id'], $moduleSlug);
        if ((self::RANK[$have] ?? 0) < (self::RANK[$minLevel] ?? 0)) {
            raf_error('صلاحيات غير كافية للوصول إلى هذه العملية', 403, [
                'module' => $moduleSlug, 'required' => $minLevel, 'have' => $have,
            ]);
        }
    }

    /** Get full permission map for a role - used by frontend to build UI */
    public static function map_for_role(int $roleId): array
    {
        $pdo = Database::conn();
        $stmt = $pdo->prepare(
            'SELECT m.slug, m.name_ar, m.icon, COALESCE(p.level, "none") AS level
             FROM modules m
             LEFT JOIN permissions p ON p.module_id = m.id AND p.role_id = ?
             ORDER BY m.sort_order'
        );
        $stmt->execute([$roleId]);
        return $stmt->fetchAll();
    }
}

/** Small helper to record activity */
function raf_log_activity(?int $userId, string $entity, ?int $entityId, string $action, string $description = ''): void
{
    try {
        $pdo = Database::conn();
        $stmt = $pdo->prepare(
            'INSERT INTO activities (user_id, entity, entity_id, action, description)
             VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([$userId, $entity, $entityId, $action, mb_substr($description, 0, 500)]);
    } catch (Throwable $e) { /* silent */ }
}
