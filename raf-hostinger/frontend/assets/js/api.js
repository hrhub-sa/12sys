// RAF API client (fetch wrapper with JWT + toasts)
const BASE = () => (window.RAF_API_BASE || 'backend').replace(/\/$/, '');

export function getToken() { return localStorage.getItem('raf_token'); }
export function setToken(t) { t ? localStorage.setItem('raf_token', t) : localStorage.removeItem('raf_token'); }
export function getUser() { try { return JSON.parse(localStorage.getItem('raf_user') || 'null'); } catch { return null; } }
export function setUser(u) { u ? localStorage.setItem('raf_user', JSON.stringify(u)) : localStorage.removeItem('raf_user'); }
export function getPerms() { try { return JSON.parse(localStorage.getItem('raf_perms') || '[]'); } catch { return []; } }
export function setPerms(p) { p ? localStorage.setItem('raf_perms', JSON.stringify(p)) : localStorage.removeItem('raf_perms'); }

export function permLevel(moduleSlug) {
  const u = getUser();
  if (u && u.role_slug === 'site_creator') return 'edit';
  const p = getPerms().find(x => x.slug === moduleSlug);
  return p ? p.level : 'none';
}
const RANK = { none: 0, view: 1, action: 2, edit: 3 };
export function can(moduleSlug, minLevel) {
  return (RANK[permLevel(moduleSlug)] || 0) >= (RANK[minLevel] || 0);
}

async function request(path, { method = 'GET', body, isForm = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload;
  if (isForm) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE()}/api/${path}`, { method, headers, body: payload });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    if (!res.ok) throw new Error(`خطأ HTTP ${res.status}`);
    return await res.blob();
  }
  const data = await res.json();
  if (!res.ok || !data.success) {
    const err = new Error(data.error || 'حدث خطأ');
    err.status = res.status; err.detail = data.detail;
    if (res.status === 401) { setToken(null); setUser(null); location.hash = '#/login'; }
    throw err;
  }
  return data.data;
}

export const api = {
  login: (email, password) => request('auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('auth/me'),
  logout: () => request('auth/logout', { method: 'POST' }),

  dashboard: () => request('dashboard/summary'),

  users: {
    list: () => request('users/list'),
    save: (data) => request('users/save', { method: 'POST', body: data }),
    delete: (id) => request('users/delete', { method: 'POST', body: { id } }),
    lookup: () => request('activities/users_lookup'),
  },
  roles: {
    list: () => request('roles/list'),
    modules: () => request('roles/modules'),
    permissions: (roleId) => request(`roles/permissions?role_id=${roleId}`),
    save: (data) => request('roles/save', { method: 'POST', body: data }),
    delete: (id) => request('roles/delete', { method: 'POST', body: { id } }),
    setPermissions: (roleId, perms) => request('roles/set_permissions', { method: 'POST', body: { role_id: roleId, permissions: perms } }),
  },
  departments: {
    list: () => request('departments/list'),
    save: (data) => request('departments/save', { method: 'POST', body: data }),
    delete: (id) => request('departments/delete', { method: 'POST', body: { id } }),
  },
  employees: {
    list: (params = {}) => {
      const qs = new URLSearchParams(params).toString();
      return request(`employees/list${qs ? '?' + qs : ''}`);
    },
    get: (id) => request(`employees/get?id=${id}`),
    save: (data) => request('employees/save', { method: 'POST', body: data }),
    delete: (id) => request('employees/delete', { method: 'POST', body: { id } }),
    expiring: (days = 60) => request(`employees/expiring?days=${days}`),
    uploadDoc: (empId, docType, file) => {
      const fd = new FormData();
      fd.append('employee_id', empId); fd.append('doc_type', docType); fd.append('file', file);
      return request('employees/upload_document', { method: 'POST', body: fd, isForm: true });
    },
    docs: (empId) => request(`employees/documents?employee_id=${empId}`),
    deleteDoc: (id) => request('employees/delete_document', { method: 'POST', body: { id } }),
    docUrl: (id) => `${BASE()}/api/employees/download_document.php?id=${id}`,
  },
  tasks: {
    list: (scope = 'my') => request(`tasks/list?scope=${scope}`),
    get: (id) => request(`tasks/get?id=${id}`),
    save: (data) => request('tasks/save', { method: 'POST', body: data }),
    act: (data) => request('tasks/act', { method: 'POST', body: data }),
    delete: (id) => request('tasks/delete', { method: 'POST', body: { id } }),
  },
  purchases: {
    list: (scope = 'my') => request(`purchases/list?scope=${scope}`),
    kpi: () => request('purchases/kpi'),
    get: (id) => request(`purchases/get?id=${id}`),
    create: (formData) => request('purchases/create', { method: 'POST', body: formData, isForm: true }),
    stepAction: (formData) => request('purchases/step_action', { method: 'POST', body: formData, isForm: true }),
    delete: (id) => request('purchases/delete', { method: 'POST', body: { id } }),
    downloadUrl: (id) => `${BASE()}/api/purchases/download.php?id=${id}`,
    settings: () => request('purchases/settings'),
    saveSettings: (settings) => request('purchases/save_settings', { method: 'POST', body: { settings } }),
  },
  investors: {
    list: (search = '') => request(`investors/list${search ? '?search=' + encodeURIComponent(search) : ''}`),
    get: (id) => request(`investors/get?id=${id}`),
    save: (data) => request('investors/save', { method: 'POST', body: data }),
    delete: (id) => request('investors/delete', { method: 'POST', body: { id } }),
    mapPoints: () => request('investors/map_points'),
    uploadDoc: (cid, docType, file) => {
      const fd = new FormData();
      fd.append('contract_id', cid); fd.append('doc_type', docType); fd.append('file', file);
      return request('investors/upload_document', { method: 'POST', body: fd, isForm: true });
    },
    deleteDoc: (id) => request('investors/delete_document', { method: 'POST', body: { id } }),
    downloadUrl: (id) => `${BASE()}/api/investors/download.php?id=${id}`,
  },
  units: {
    list: (scope = 'my') => request(`units/list?scope=${scope}`),
    get: (id) => request(`units/get?id=${id}`),
    create: (data) => request('units/create', { method: 'POST', body: data }),
    stepAction: (formData) => request('units/step_action', { method: 'POST', body: formData, isForm: true }),
    delete: (id) => request('units/delete', { method: 'POST', body: { id } }),
    downloadUrl: (id) => `${BASE()}/api/units/download.php?id=${id}`,
    settings: () => request('units/settings'),
    saveSettings: (settings) => request('units/save_settings', { method: 'POST', body: { settings } }),
  },
  import: {
    preview: (file) => {
      const fd = new FormData(); fd.append('file', file);
      return request('import/preview', { method: 'POST', body: fd, isForm: true });
    },
    commit: (rows) => request('import/commit', { method: 'POST', body: { rows } }),
  },
};
