<?php
/**
 * RAF - HTTP Response & CORS Helpers
 */

function raf_cors(): void
{
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, PATCH, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    header('Access-Control-Max-Age: 86400');
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function raf_json($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function raf_success($data = null, string $message = 'تم بنجاح'): void
{
    raf_json(['success' => true, 'message' => $message, 'data' => $data]);
}

function raf_error(string $message, int $status = 400, $extra = null): void
{
    $payload = ['success' => false, 'error' => $message];
    if ($extra !== null) $payload['detail'] = $extra;
    raf_json($payload, $status);
}

function raf_input(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) return $_POST ?: [];
    $j = json_decode($raw, true);
    return is_array($j) ? $j : ($_POST ?: []);
}

function raf_method(): string
{
    return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
}

function raf_require_method(string $method): void
{
    if (raf_method() !== strtoupper($method)) {
        raf_error('طريقة الطلب غير مسموحة', 405);
    }
}
