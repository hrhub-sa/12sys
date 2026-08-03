// Toast + small DOM utilities
export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
    else el.setAttribute(k, v);
  }
  (Array.isArray(children) ? children : [children]).forEach(c => {
    if (c === null || c === undefined || c === false) return;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  });
  return el;
}

export function toast(message, type = 'info', ms = 3500) {
  const stack = document.getElementById('toasts');
  const el = h('div', { class: `toast ${type}` , 'data-testid': 'toast' }, [message]);
  stack.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(-10px)'; }, ms - 250);
  setTimeout(() => el.remove(), ms);
}

export function confirmDialog(message, { danger = false } = {}) {
  return new Promise((resolve) => {
    const modals = document.getElementById('modals');
    const backdrop = h('div', { class: 'modal-backdrop' }, [
      h('div', { class: 'modal', style: 'width:420px' }, [
        h('div', { class: 'modal-header' }, [
          h('h3', {}, ['تأكيد العملية']),
          h('button', { class: 'modal-close', onClick: close(false) }, ['×']),
        ]),
        h('div', { class: 'modal-body' }, [message]),
        h('div', { class: 'modal-footer' }, [
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onClick: close(true), 'data-testid': 'confirm-yes' }, ['تأكيد']),
          h('button', { class: 'btn btn-secondary', onClick: close(false), 'data-testid': 'confirm-no' }, ['إلغاء']),
        ]),
      ]),
    ]);
    modals.appendChild(backdrop);
    function close(val) { return () => { backdrop.remove(); resolve(val); }; }
  });
}

export function openModal(title, bodyEl, opts = {}) {
  const modals = document.getElementById('modals');
  const backdrop = h('div', { class: 'modal-backdrop' });
  const modal = h('div', { class: 'modal ' + (opts.large ? 'modal-lg' : '') }, [
    h('div', { class: 'modal-header' }, [
      h('h3', {}, [title]),
      h('button', { class: 'modal-close', onClick: () => backdrop.remove(), 'data-testid': 'modal-close' }, ['×']),
    ]),
    h('div', { class: 'modal-body' }, [bodyEl]),
    opts.footer ? h('div', { class: 'modal-footer' }, opts.footer) : null,
  ].filter(Boolean));
  backdrop.appendChild(modal);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  modals.appendChild(backdrop);
  return backdrop;
}

export function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d.replace ? d.replace(' ', 'T') : d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleDateString('ar-SA', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function fmtDateTime(d) {
  if (!d) return '—';
  const dt = new Date(d.replace ? d.replace(' ', 'T') : d);
  if (isNaN(dt)) return '—';
  return dt.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
}

export function daysBadge(n) {
  if (n === null || n === undefined) return '<span class="text-muted">—</span>';
  if (n < 0) return `<span class="days-badge days-expired">منتهي منذ ${Math.abs(n)} يوم</span>`;
  if (n <= 15) return `<span class="days-badge days-danger">${n} يوم متبقٍ</span>`;
  if (n <= 45) return `<span class="days-badge days-warn">${n} يوم متبقٍ</span>`;
  return `<span class="days-badge days-ok">${n} يوم متبقٍ</span>`;
}

export const STATUS_LABEL = {
  active: 'على رأس العمل',
  on_leave: 'إجازة',
  suspended: 'موقوف',
  terminated: 'تم الإنهاء',
};
export const TASK_STATUS_LABEL = {
  pending: 'قيد الانتظار',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتملة',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
  returned: 'مرتجعة للمراجعة',
};
export const PRIORITY_LABEL = { low: 'منخفضة', medium: 'متوسطة', high: 'عالية', urgent: 'عاجلة' };
export const ACTION_LABEL = { review: 'مراجعة', approve: 'اعتماد', execute: 'تنفيذ', notify: 'إبلاغ' };
export const DOC_TYPE_LABEL = {
  id_copy: 'صورة الهوية',
  passport: 'جواز السفر',
  national_address: 'العنوان الوطني',
  contract: 'العقد',
  bank_details: 'الحساب البنكي',
  other: 'أخرى',
};

export function initials(name) {
  if (!name) return 'م';
  const parts = name.trim().split(/\s+/);
  return parts.slice(0, 2).map(p => p[0]).join('');
}
