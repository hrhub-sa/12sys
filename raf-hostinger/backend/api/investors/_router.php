<?php
/**
 * Investor Contracts API
 *
 * GET  /api/investors/list?search=
 * GET  /api/investors/get?id=            (includes attachments[])
 * POST /api/investors/save               (multipart: fields + files with doc_type_<n> alongside)
 * POST /api/investors/delete             { id }
 * POST /api/investors/upload_document    (multipart: contract_id, doc_type, file)
 * POST /api/investors/delete_document    { id }
 * GET  /api/investors/download?id=       attachment id
 * GET  /api/investors/map_points         lightweight list of pins with coordinates
 */

require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user   = Auth::user();
$pdo    = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

$UPLOAD_DIR = realpath(__DIR__ . '/../../') . '/uploads/investors';
if (!is_dir($UPLOAD_DIR)) @mkdir($UPLOAD_DIR, 0755, true);

function raf_days_left($date): ?int {
    if (!$date) return null;
    $today = new DateTime('today');
    $end   = DateTime::createFromFormat('Y-m-d', substr($date, 0, 10));
    if (!$end) return null;
    return (int)$today->diff($end)->format('%r%a');
}

function raf_enrich_contract(array $c): array {
    $c['days_to_expiry'] = raf_days_left($c['contract_end_date'] ?? null);
    return $c;
}

// ============================================================ LIST
if ($action === 'list') {
    Perm::require_level($user, 'investors', 'view');
    $search = trim($_GET['search'] ?? '');
    $where = ''; $params = [];
    if ($search !== '') {
        $where = 'WHERE (c.investor_name LIKE ? OR c.national_id LIKE ? OR c.unit_name LIKE ?)';
        $like = "%$search%";
        $params = [$like, $like, $like];
    }
    $sql = "SELECT c.*,
                   (SELECT MAX(id) FROM investor_attachments WHERE contract_id = c.id AND doc_type='ownership_deed') AS doc_ownership_deed,
                   (SELECT MAX(id) FROM investor_attachments WHERE contract_id = c.id AND doc_type='housing_license') AS doc_housing_license,
                   (SELECT MAX(id) FROM investor_attachments WHERE contract_id = c.id AND doc_type='operation_contract') AS doc_operation_contract,
                   (SELECT COUNT(*) FROM investor_attachments WHERE contract_id = c.id) AS docs_count
            FROM investor_contracts c $where
            ORDER BY c.id DESC";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    raf_success(array_map('raf_enrich_contract', $stmt->fetchAll()));
}

// ============================================================ GET
if ($action === 'get') {
    Perm::require_level($user, 'investors', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('SELECT * FROM investor_contracts WHERE id = ?');
    $stmt->execute([$id]);
    $c = $stmt->fetch();
    if (!$c) raf_error('العقد غير موجود', 404);
    $c = raf_enrich_contract($c);

    $at = $pdo->prepare('SELECT a.id, a.doc_type, a.file_name, a.mime_type, a.file_size, a.uploaded_at,
                                u.full_name AS uploader_name
                         FROM investor_attachments a
                         LEFT JOIN users u ON u.id = a.uploaded_by
                         WHERE a.contract_id = ? ORDER BY a.id DESC');
    $at->execute([$id]);
    $c['attachments'] = $at->fetchAll();
    raf_success($c);
}

// ============================================================ MAP POINTS
if ($action === 'map_points') {
    Perm::require_level($user, 'units_map', 'view');
    $rows = $pdo->query(
        "SELECT id, investor_name, unit_name, latitude, longitude, contract_end_date,
                DATEDIFF(contract_end_date, CURDATE()) AS days_to_expiry
         FROM investor_contracts
         WHERE latitude IS NOT NULL AND longitude IS NOT NULL"
    )->fetchAll();
    raf_success($rows);
}

// ============================================================ SAVE (create/update)
if ($action === 'save') {
    Perm::require_level($user, 'investors', 'edit');
    raf_require_method('POST');

    // Accept both multipart and JSON
    $b = raf_input();
    $get = function($k) use ($b) {
        if (array_key_exists($k, $_POST)) return $_POST[$k];
        return $b[$k] ?? null;
    };

    $id = (int)($get('id') ?? 0);
    $data = [
        'investor_name' => trim((string)$get('investor_name')),
        'national_id'   => trim((string)$get('national_id')),
        'phone'         => trim((string)$get('phone')),
        'unit_name'     => trim((string)$get('unit_name')),
        'unit_details'  => trim((string)$get('unit_details')),
        'latitude'      => ($v = $get('latitude'))     !== null && $v !== '' ? (float)$v : null,
        'longitude'     => ($v = $get('longitude'))    !== null && $v !== '' ? (float)$v : null,
        'contract_start_date' => $get('contract_start_date') ?: null,
        'contract_end_date'   => $get('contract_end_date') ?: null,
    ];
    if (!$data['investor_name'] || !$data['unit_name']) raf_error('اسم المستثمر واسم الوحدة مطلوبان');

    if ($id > 0) {
        $set = []; $vals = [];
        foreach ($data as $k => $v) { $set[] = "$k = ?"; $vals[] = $v; }
        $vals[] = $id;
        $pdo->prepare('UPDATE investor_contracts SET ' . implode(',', $set) . ' WHERE id = ?')->execute($vals);
        $newId = $id;
    } else {
        $cols = array_keys($data); $ph = implode(',', array_fill(0, count($cols), '?'));
        $cols[] = 'created_by'; $vals = array_values($data); $vals[] = (int)$user['id'];
        $pdo->prepare('INSERT INTO investor_contracts (' . implode(',', $cols) . ') VALUES (' . $ph . ',?)')->execute($vals);
        $newId = (int)$pdo->lastInsertId();
    }
    raf_log_activity((int)$user['id'], 'investors', $newId, $id ? 'update' : 'create', "عقد مستثمر: {$data['investor_name']}");
    raf_success(['id' => $newId], 'تم الحفظ');
}

// ============================================================ DELETE
if ($action === 'delete') {
    Perm::require_level($user, 'investors', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    // Clean files
    $atts = $pdo->prepare('SELECT file_path FROM investor_attachments WHERE contract_id = ?');
    $atts->execute([$id]);
    foreach ($atts->fetchAll(PDO::FETCH_COLUMN) as $rel) {
        $abs = $UPLOAD_DIR . '/' . $rel;
        if (is_file($abs)) @unlink($abs);
    }
    @rmdir($UPLOAD_DIR . '/' . $id);
    $pdo->prepare('DELETE FROM investor_contracts WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

// ============================================================ UPLOAD DOC
if ($action === 'upload_document') {
    Perm::require_level($user, 'investors', 'edit');
    raf_require_method('POST');
    $cid = (int)($_POST['contract_id'] ?? 0);
    $type = $_POST['doc_type'] ?? '';
    if (!$cid || !in_array($type, ['ownership_deed','housing_license','operation_contract','other'], true))
        raf_error('بيانات غير صالحة');
    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) raf_error('ملف غير صالح');

    $f = $_FILES['file'];
    if ($f['size'] > 20 * 1024 * 1024) raf_error('الحد الأقصى 20MB');

    $subdir = $UPLOAD_DIR . '/' . $cid;
    if (!is_dir($subdir)) @mkdir($subdir, 0755, true);
    $safe = bin2hex(random_bytes(6)) . '_' . preg_replace('/[^\w\.\-]/u', '_', $f['name']);
    $rel  = "$cid/$safe";
    if (!move_uploaded_file($f['tmp_name'], $subdir . '/' . $safe)) raf_error('تعذّر حفظ الملف', 500);

    $stmt = $pdo->prepare(
        'INSERT INTO investor_attachments (contract_id, doc_type, file_path, file_name, mime_type, file_size, uploaded_by)
         VALUES (?,?,?,?,?,?,?)'
    );
    $stmt->execute([$cid, $type, $rel, $f['name'], $f['type'] ?: 'application/octet-stream', (int)$f['size'], (int)$user['id']]);
    raf_success(['id' => (int)$pdo->lastInsertId()], 'تم رفع الملف');
}

// ============================================================ DELETE DOC
if ($action === 'delete_document') {
    Perm::require_level($user, 'investors', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $s = $pdo->prepare('SELECT file_path FROM investor_attachments WHERE id = ?');
    $s->execute([$id]);
    $row = $s->fetch();
    if ($row) {
        $abs = $UPLOAD_DIR . '/' . $row['file_path'];
        if (is_file($abs)) @unlink($abs);
    }
    $pdo->prepare('DELETE FROM investor_attachments WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم الحذف');
}

// ============================================================ DOWNLOAD
if ($action === 'download') {
    Perm::require_level($user, 'investors', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $s = $pdo->prepare('SELECT * FROM investor_attachments WHERE id = ?');
    $s->execute([$id]);
    $att = $s->fetch();
    if (!$att) raf_error('غير موجود', 404);
    $abs = $UPLOAD_DIR . '/' . $att['file_path'];
    if (!is_file($abs)) raf_error('الملف مفقود', 404);
    header('Content-Type: ' . ($att['mime_type'] ?: 'application/octet-stream'));
    header('Content-Disposition: inline; filename="' . rawurlencode($att['file_name']) . '"');
    header('Content-Length: ' . filesize($abs));
    readfile($abs);
    exit;
}

raf_error('إجراء غير معروف', 404);
