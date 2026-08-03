<?php
/**
 * Excel/CSV Import for Employees
 * POST /api/import/preview   -> multipart file  -> returns parsed rows
 * POST /api/import/commit    -> JSON body { rows: [...] } inserts to DB
 *
 * Accepts CSV or Excel-XML-style CSV. For .xlsx we require the file to be exported as CSV first,
 * OR fall back to a simple XLSX parser (ZIP + xml). We provide a lightweight XLSX reader.
 */
require_once __DIR__ . '/../../includes/response.php';
require_once __DIR__ . '/../../includes/auth.php';
require_once __DIR__ . '/../../includes/permissions.php';
raf_cors();

$user = Auth::user();
$pdo  = Database::conn();
$action = basename($_SERVER['SCRIPT_NAME'], '.php');

function raf_parse_csv(string $path): array {
    $out = [];
    if (($h = fopen($path, 'r')) !== false) {
        // Strip UTF-8 BOM
        $bom = fread($h, 3);
        if ($bom !== "\xEF\xBB\xBF") rewind($h);
        while (($row = fgetcsv($h, 8192, ',')) !== false) $out[] = $row;
        fclose($h);
    }
    return $out;
}

function raf_parse_xlsx(string $path): array {
    if (!class_exists('ZipArchive')) return [];
    $z = new ZipArchive();
    if ($z->open($path) !== true) return [];
    $sharedStrings = [];
    if (($ssXml = $z->getFromName('xl/sharedStrings.xml')) !== false) {
        $sx = @simplexml_load_string($ssXml);
        if ($sx) foreach ($sx->si as $si) $sharedStrings[] = (string)$si->t;
    }
    $sheetXml = $z->getFromName('xl/worksheets/sheet1.xml');
    $z->close();
    if ($sheetXml === false) return [];
    $sx = @simplexml_load_string($sheetXml);
    if (!$sx) return [];
    $rows = [];
    foreach ($sx->sheetData->row as $row) {
        $r = [];
        foreach ($row->c as $c) {
            $val = (string)$c->v;
            if ((string)$c['t'] === 's') $val = $sharedStrings[(int)$val] ?? '';
            $r[] = $val;
        }
        $rows[] = $r;
    }
    return $rows;
}

$COLUMN_MAP = [
    'employee_code'    => ['الرقم الوظيفي','رقم الموظف','employee_code','code','id'],
    'full_name'        => ['الاسم','الاسم الكامل','name','full_name'],
    'national_id'      => ['رقم الهوية','الهوية','national_id','iqama'],
    'passport_no'      => ['رقم الجواز','الجواز','passport','passport_no'],
    'nationality'      => ['الجنسية','nationality'],
    'phone'            => ['الجوال','الهاتف','phone','mobile'],
    'email'            => ['البريد','email'],
    'job_title'        => ['المسمى الوظيفي','الوظيفة','job_title','title'],
    'department'       => ['القسم','department'],
    'hire_date'        => ['تاريخ التعيين','hire_date'],
    'status'           => ['الحالة','status'],
    'id_expiry'        => ['انتهاء الهوية','id_expiry'],
    'passport_expiry'  => ['انتهاء الجواز','passport_expiry'],
    'insurance_expiry' => ['انتهاء التأمين','insurance_expiry'],
    'contract_end'     => ['انتهاء العقد','contract_end'],
    'salary'           => ['الراتب','salary'],
    'iban'             => ['الآيبان','iban'],
];

function raf_status_norm($v): string {
    $v = trim(mb_strtolower((string)$v));
    if ($v === '' || $v === 'active' || strpos($v, 'رأس') !== false || strpos($v, 'نشط') !== false) return 'active';
    if (strpos($v, 'إجاز') !== false || $v === 'on_leave' || $v === 'leave') return 'on_leave';
    if (strpos($v, 'موقو') !== false || $v === 'suspended') return 'suspended';
    if (strpos($v, 'إنه') !== false || strpos($v, 'انت') !== false || $v === 'terminated') return 'terminated';
    return 'active';
}

if ($action === 'preview') {
    Perm::require_level($user, 'import', 'edit');
    raf_require_method('POST');
    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) raf_error('ملف غير صالح');

    $f = $_FILES['file'];
    $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    $rows = ($ext === 'xlsx') ? raf_parse_xlsx($f['tmp_name']) : raf_parse_csv($f['tmp_name']);
    if (empty($rows)) raf_error('لم يتم العثور على بيانات في الملف');

    $header = array_map(fn($h) => trim((string)$h), $rows[0]);
    $indexMap = [];
    global $COLUMN_MAP;
    foreach ($COLUMN_MAP as $key => $aliases) {
        foreach ($header as $i => $h) {
            foreach ($aliases as $a) {
                if (mb_strtolower($h) === mb_strtolower($a)) { $indexMap[$key] = $i; break 2; }
            }
        }
    }

    $depts = $pdo->query('SELECT id, name_ar FROM departments')->fetchAll();
    $deptMap = [];
    foreach ($depts as $d) $deptMap[mb_strtolower($d['name_ar'])] = (int)$d['id'];

    $preview = [];
    for ($i = 1; $i < count($rows); $i++) {
        $r = $rows[$i];
        if (!array_filter($r, fn($v) => (string)$v !== '')) continue;
        $rec = [];
        foreach ($indexMap as $k => $idx) $rec[$k] = trim((string)($r[$idx] ?? ''));
        if (!empty($rec['status'])) $rec['status'] = raf_status_norm($rec['status']);
        if (!empty($rec['department'])) {
            $rec['department_id'] = $deptMap[mb_strtolower($rec['department'])] ?? null;
        }
        $rec['_valid'] = !empty($rec['full_name']) && !empty($rec['employee_code']);
        $preview[] = $rec;
    }
    raf_success(['columns' => array_keys($indexMap), 'rows' => $preview, 'total' => count($preview)]);
}

if ($action === 'commit') {
    Perm::require_level($user, 'import', 'edit');
    raf_require_method('POST');
    $b = raf_input();
    $rows = $b['rows'] ?? [];
    if (!is_array($rows) || !count($rows)) raf_error('لا توجد صفوف');

    $inserted = 0; $skipped = 0; $errors = [];
    $stmt = $pdo->prepare(
        'INSERT INTO employees
            (employee_code, full_name, national_id, passport_no, nationality, phone, email,
             job_title, department_id, hire_date, status, id_expiry, passport_expiry,
             insurance_expiry, contract_end, salary, iban, created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), phone = VALUES(phone), job_title = VALUES(job_title)'
    );
    foreach ($rows as $i => $r) {
        if (empty($r['full_name']) || empty($r['employee_code'])) { $skipped++; continue; }
        try {
            $stmt->execute([
                $r['employee_code'] ?? null,
                $r['full_name'] ?? null,
                $r['national_id'] ?? null,
                $r['passport_no'] ?? null,
                $r['nationality'] ?? null,
                $r['phone'] ?? null,
                $r['email'] ?? null,
                $r['job_title'] ?? null,
                !empty($r['department_id']) ? (int)$r['department_id'] : null,
                !empty($r['hire_date']) ? $r['hire_date'] : null,
                !empty($r['status']) ? $r['status'] : 'active',
                !empty($r['id_expiry']) ? $r['id_expiry'] : null,
                !empty($r['passport_expiry']) ? $r['passport_expiry'] : null,
                !empty($r['insurance_expiry']) ? $r['insurance_expiry'] : null,
                !empty($r['contract_end']) ? $r['contract_end'] : null,
                isset($r['salary']) && $r['salary'] !== '' ? (float)$r['salary'] : null,
                $r['iban'] ?? null,
                (int)$user['id'],
            ]);
            $inserted++;
        } catch (Throwable $e) {
            $errors[] = "صف #" . ($i + 1) . ": " . $e->getMessage();
            $skipped++;
        }
    }
    raf_log_activity((int)$user['id'], 'import', null, 'import', "استيراد: $inserted صف");
    raf_success(['inserted' => $inserted, 'skipped' => $skipped, 'errors' => $errors], 'اكتمل الاستيراد');
}

raf_error('إجراء غير معروف', 404);
