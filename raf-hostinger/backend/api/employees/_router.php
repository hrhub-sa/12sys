<?php
/**
 * Employees API
 * GET  /api/employees/list?search=&status=&dept=
 * GET  /api/employees/get?id=
 * POST /api/employees/save
 * POST /api/employees/delete
 * GET  /api/employees/expiring
 * POST /api/employees/upload_document (multipart/form-data: employee_id, doc_type, file)
 * GET  /api/employees/documents?employee_id=
 * GET  /api/employees/download_document?id=
 * POST /api/employees/delete_document
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user   = Auth::user();
$pdo    = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

function raf_days_left($date): ?int {
    if (!$date) return null;
    $today = new DateTime('today');
    $end   = DateTime::createFromFormat('Y-m-d', substr($date, 0, 10));
    if (!$end) return null;
    return (int)$today->diff($end)->format('%r%a');
}

function raf_enrich_emp(array $e): array {
    $e['days_id']        = raf_days_left($e['id_expiry'] ?? null);
    $e['days_passport']  = raf_days_left($e['passport_expiry'] ?? null);
    $e['days_insurance'] = raf_days_left($e['insurance_expiry'] ?? null);
    $e['days_contract']  = raf_days_left($e['contract_end'] ?? null);
    $e['days_probation'] = raf_days_left($e['probation_end'] ?? null);
    $e['days_notice']    = raf_days_left($e['notice_end'] ?? null);
    return $e;
}

if ($action === 'list') {
    Perm::require_level($user, 'employees', 'view');
    $search = trim($_GET['search'] ?? '');
    $status = trim($_GET['status'] ?? '');
    $dept   = (int)($_GET['dept'] ?? 0);

    $where = []; $params = [];
    if ($search !== '') {
        $where[] = '(e.full_name LIKE ? OR e.employee_code LIKE ? OR e.national_id LIKE ? OR e.phone LIKE ?)';
        $like = "%$search%"; array_push($params, $like, $like, $like, $like);
    }
    if ($status !== '') { $where[] = 'e.status = ?'; $params[] = $status; }
    if ($dept > 0)      { $where[] = 'e.department_id = ?'; $params[] = $dept; }
    $sql = 'SELECT e.*, d.name_ar AS department_name,
                   (SELECT MAX(id) FROM employee_documents WHERE employee_id = e.id AND doc_type = "id_copy") AS doc_id_copy,
                   (SELECT MAX(id) FROM employee_documents WHERE employee_id = e.id AND doc_type = "passport") AS doc_passport,
                   (SELECT MAX(id) FROM employee_documents WHERE employee_id = e.id AND doc_type = "national_address") AS doc_national_address,
                   (SELECT MAX(id) FROM employee_documents WHERE employee_id = e.id AND doc_type = "contract") AS doc_contract,
                   (SELECT MAX(id) FROM employee_documents WHERE employee_id = e.id AND doc_type = "bank_details") AS doc_bank_details,
                   (SELECT COUNT(*) FROM employee_documents WHERE employee_id = e.id) AS docs_count
            FROM employees e LEFT JOIN departments d ON d.id = e.department_id';
    if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
    $sql .= ' ORDER BY e.id DESC LIMIT 500';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = array_map('raf_enrich_emp', $stmt->fetchAll());
    raf_success($rows);
}

if ($action === 'get') {
    Perm::require_level($user, 'employees', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('SELECT e.*, d.name_ar AS department_name
        FROM employees e LEFT JOIN departments d ON d.id = e.department_id
        WHERE e.id = ? LIMIT 1');
    $stmt->execute([$id]);
    $emp = $stmt->fetch();
    if (!$emp) raf_error('الموظف غير موجود', 404);
    $emp = raf_enrich_emp($emp);

    $ds = $pdo->prepare('SELECT id, doc_type, file_name, mime_type, file_size, created_at FROM employee_documents WHERE employee_id = ? ORDER BY id DESC');
    $ds->execute([$id]);
    $emp['documents'] = $ds->fetchAll();
    raf_success($emp);
}

if ($action === 'save') {
    Perm::require_level($user, 'employees', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);

    $fields = [
        'employee_code','full_name','national_id','passport_no','nationality','phone','email',
        'job_title','hire_date','status','id_expiry','passport_expiry','insurance_expiry',
        'contract_start','contract_end','probation_end','notice_end','bank_name',
        'bank_account','iban','national_address','notes',
    ];
    $data = [];
    foreach ($fields as $f) $data[$f] = trim((string)($b[$f] ?? '')) ?: null;
    $data['department_id'] = !empty($b['department_id']) ? (int)$b['department_id'] : null;
    $data['salary'] = isset($b['salary']) && $b['salary'] !== '' ? (float)$b['salary'] : null;

    if (!$data['full_name'] || !$data['employee_code']) raf_error('الاسم والرقم الوظيفي مطلوبان');
    if (!in_array($data['status'], ['active','on_leave','suspended','terminated'], true)) $data['status'] = 'active';

    if ($id > 0) {
        $set = []; $vals = [];
        foreach ($data as $k => $v) { $set[] = "$k = ?"; $vals[] = $v; }
        $vals[] = $id;
        $sql = 'UPDATE employees SET ' . implode(', ', $set) . ' WHERE id = ?';
        try { $pdo->prepare($sql)->execute($vals); }
        catch (PDOException $e) { raf_error('تعذّر الحفظ (قد يكون الرقم الوظيفي مكرراً)', 409, $e->getMessage()); }
        raf_log_activity((int)$user['id'], 'employees', $id, 'update', "تحديث بيانات {$data['full_name']}");
        raf_success(['id' => $id], 'تم التحديث');
    } else {
        $cols = array_keys($data); $ph = implode(',', array_fill(0, count($cols), '?'));
        $cols[] = 'created_by'; $vals = array_values($data); $vals[] = (int)$user['id'];
        $sql = 'INSERT INTO employees (' . implode(',', $cols) . ') VALUES (' . $ph . ',?)';
        try { $pdo->prepare($sql)->execute($vals); }
        catch (PDOException $e) { raf_error('تعذّر الإنشاء (الرقم الوظيفي قد يكون موجوداً)', 409, $e->getMessage()); }
        $newId = (int)$pdo->lastInsertId();
        raf_log_activity((int)$user['id'], 'employees', $newId, 'create', "إضافة موظف {$data['full_name']}");
        raf_success(['id' => $newId], 'تم الإنشاء');
    }
}

if ($action === 'delete') {
    Perm::require_level($user, 'employees', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $pdo->prepare('DELETE FROM employees WHERE id = ?')->execute([$id]);
    raf_log_activity((int)$user['id'], 'employees', $id, 'delete', 'حذف موظف');
    raf_success(null, 'تم الحذف');
}

if ($action === 'expiring') {
    Perm::require_level($user, 'employees', 'view');
    $days = (int)($_GET['days'] ?? 60);
    $stmt = $pdo->prepare(
        'SELECT e.*, d.name_ar AS department_name
         FROM employees e LEFT JOIN departments d ON d.id = e.department_id
         WHERE (id_expiry IS NOT NULL AND DATEDIFF(id_expiry, CURDATE()) BETWEEN 0 AND ?)
            OR (passport_expiry IS NOT NULL AND DATEDIFF(passport_expiry, CURDATE()) BETWEEN 0 AND ?)
            OR (insurance_expiry IS NOT NULL AND DATEDIFF(insurance_expiry, CURDATE()) BETWEEN 0 AND ?)
            OR (contract_end IS NOT NULL AND DATEDIFF(contract_end, CURDATE()) BETWEEN 0 AND ?)
         ORDER BY e.id DESC'
    );
    $stmt->execute([$days,$days,$days,$days]);
    raf_success(array_map('raf_enrich_emp', $stmt->fetchAll()));
}

if ($action === 'upload_document') {
    Perm::require_level($user, 'employees', 'edit');
    raf_require_method('POST');
    $empId = (int)($_POST['employee_id'] ?? 0);
    $docType = $_POST['doc_type'] ?? '';
    if (!$empId || !$docType) raf_error('بيانات ناقصة');
    if (!in_array($docType, ['id_copy','passport','national_address','contract','bank_details','other'], true))
        raf_error('نوع الملف غير صالح');
    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) raf_error('ملف غير صالح');

    $f = $_FILES['file'];
    if ($f['size'] > 20 * 1024 * 1024) raf_error('الحد الأقصى للحجم 20MB');
    $data = file_get_contents($f['tmp_name']);
    if ($data === false) raf_error('تعذّر قراءة الملف');

    $stmt = $pdo->prepare(
        'INSERT INTO employee_documents (employee_id, doc_type, file_name, mime_type, file_size, file_data, uploaded_by)
         VALUES (?,?,?,?,?,?,?)'
    );
    $stmt->bindValue(1, $empId, PDO::PARAM_INT);
    $stmt->bindValue(2, $docType);
    $stmt->bindValue(3, $f['name']);
    $stmt->bindValue(4, $f['type'] ?: 'application/octet-stream');
    $stmt->bindValue(5, $f['size'], PDO::PARAM_INT);
    $stmt->bindValue(6, $data, PDO::PARAM_LOB);
    $stmt->bindValue(7, (int)$user['id'], PDO::PARAM_INT);
    $stmt->execute();
    raf_success(['id' => $pdo->lastInsertId()], 'تم الرفع');
}

if ($action === 'documents') {
    Perm::require_level($user, 'employees', 'view');
    $empId = (int)($_GET['employee_id'] ?? 0);
    $stmt = $pdo->prepare('SELECT id, doc_type, file_name, mime_type, file_size, created_at FROM employee_documents WHERE employee_id = ? ORDER BY id DESC');
    $stmt->execute([$empId]);
    raf_success($stmt->fetchAll());
}

if ($action === 'download_document') {
    Perm::require_level($user, 'employees', 'view');
    $id = (int)($_GET['id'] ?? 0);
    $stmt = $pdo->prepare('SELECT * FROM employee_documents WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $doc = $stmt->fetch();
    if (!$doc) raf_error('الملف غير موجود', 404);
    header('Content-Type: ' . $doc['mime_type']);
    header('Content-Disposition: inline; filename="' . rawurlencode($doc['file_name']) . '"');
    header('Content-Length: ' . strlen($doc['file_data']));
    echo $doc['file_data'];
    exit;
}

if ($action === 'delete_document') {
    Perm::require_level($user, 'employees', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $id = (int)($b['id'] ?? 0);
    $pdo->prepare('DELETE FROM employee_documents WHERE id = ?')->execute([$id]);
    raf_success(null, 'تم حذف الملف');
}

raf_error('إجراء غير معروف', 404);
