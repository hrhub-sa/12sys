<?php
/**
 * RAF One-time Install / Reset Script
 * Usage: visit /backend/install.php once in a browser.
 * Creates/updates the default admin user with a proper bcrypt password.
 *
 * DELETE THIS FILE AFTER RUNNING IT IN PRODUCTION.
 */
require_once __DIR__ . '/config/database.php';
header('Content-Type: text/html; charset=utf-8');

try {
    $pdo = Database::conn();

    $adminEmail = 'admin@raf.local';
    $adminPass  = 'Raf@12345';
    $hash = password_hash($adminPass, PASSWORD_BCRYPT);

    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$adminEmail]);
    if ($u = $stmt->fetch()) {
        $upd = $pdo->prepare('UPDATE users SET password_hash = ?, is_active = 1, role_id = 1 WHERE id = ?');
        $upd->execute([$hash, $u['id']]);
        echo "<h2 style='font-family:sans-serif'>✅ تم تحديث كلمة مرور المسؤول</h2>";
    } else {
        $ins = $pdo->prepare(
            "INSERT INTO users (full_name,email,phone,password_hash,role_id,department_id,is_active)
             VALUES ('مدير النظام', ?, '+966500000000', ?, 1, 1, 1)"
        );
        $ins->execute([$adminEmail, $hash]);
        echo "<h2 style='font-family:sans-serif'>✅ تم إنشاء حساب المسؤول</h2>";
    }

    // Reset the sample manager password too
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $stmt->execute(['manager@raf.local']);
    if ($u = $stmt->fetch()) {
        $upd = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
        $upd->execute([password_hash('Manager@12345', PASSWORD_BCRYPT), $u['id']]);
    }

    echo "<div style='font-family:sans-serif;direction:rtl;padding:16px;background:#f8f6f2;border:1px solid #8F7961;border-radius:8px;max-width:520px;margin:24px auto'>";
    echo "<h3 style='color:#8F7961;margin-top:0'>🔐 بيانات الدخول</h3>";
    echo "<p><b>البريد:</b> admin@raf.local<br><b>كلمة المرور:</b> Raf@12345</p>";
    echo "<p><b>مدير الشركة:</b> manager@raf.local / Manager@12345</p>";
    echo "<hr><p style='color:#EF4444'>⚠️ احذف ملف install.php من الخادم بعد الانتهاء لأسباب أمنية.</p>";
    echo "</div>";
} catch (Throwable $e) {
    echo "<h3 style='color:#EF4444'>خطأ:</h3><pre>" . htmlspecialchars($e->getMessage()) . "</pre>";
}
