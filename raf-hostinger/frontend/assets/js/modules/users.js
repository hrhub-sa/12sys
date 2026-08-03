import { api, can } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDateTime } from '../utils.js';

export async function renderUsers(root) {
  root.innerHTML = '';
  const canEdit = can('users', 'edit');

  const [users, roles, depts] = await Promise.all([
    api.users.list(),
    api.roles.list(),
    api.departments.list().catch(() => []),
  ]);

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['المستخدمون']),
      h('p', {}, ['إدارة حسابات النظام والأدوار المُسندة']),
    ]),
    canEdit && h('button', { class: 'btn btn-primary', onClick: () => openUserModal(null, roles, depts, root), 'data-testid': 'btn-add-user' }, [
      h('i', { class: 'fa-solid fa-user-plus' }), h('span', {}, ['مستخدم جديد']),
    ]),
  ].filter(Boolean)));

  root.appendChild(h('div', { class: 'table-wrap' }, [
    h('table', { class: 'data' }, [
      h('thead', {}, [h('tr', {}, [
        h('th', {}, ['#']), h('th', {}, ['الاسم']), h('th', {}, ['البريد']),
        h('th', {}, ['الدور']), h('th', {}, ['القسم']), h('th', {}, ['الحالة']),
        h('th', {}, ['آخر دخول']), h('th', {}, ['إجراءات']),
      ])]),
      h('tbody', {}, users.map(u => h('tr', {}, [
        h('td', {}, [String(u.id)]),
        h('td', {}, [h('strong', {}, [u.full_name])]),
        h('td', {}, [u.email]),
        h('td', { html: `<span class="badge" style="background:rgba(143,121,97,.12);color:var(--brand-bronze)">${u.role_name}</span>` }),
        h('td', {}, [u.department_name || '—']),
        h('td', { html: Number(u.is_active) ? '<span class="badge badge-active">نشط</span>' : '<span class="badge badge-terminated">معطّل</span>' }),
        h('td', {}, [u.last_login_at ? fmtDateTime(u.last_login_at) : 'لم يدخل']),
        h('td', {}, [
          h('div', { class: 'row-actions' }, [
            canEdit && h('button', { class: 'btn btn-ghost btn-sm', onClick: () => openUserModal(u, roles, depts, root), 'data-testid': `edit-user-${u.id}` }, [h('i', { class: 'fa-solid fa-pen' })]),
            canEdit && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async () => {
              if (await confirmDialog(`حذف المستخدم ${u.full_name}؟`, { danger: true })) {
                try { await api.users.delete(u.id); toast('تم الحذف', 'success'); renderUsers(root); }
                catch (err) { toast(err.message, 'error'); }
              }
            }, 'data-testid': `del-user-${u.id}` }, [h('i', { class: 'fa-solid fa-trash' })]),
          ].filter(Boolean)),
        ]),
      ]))),
    ]),
  ]));
}

function openUserModal(existing, roles, depts, root) {
  const body = h('form', { id: 'user-form' }, [
    h('div', { class: 'grid-2' }, [
      h('div', { class: 'field' }, [
        h('label', {}, ['الاسم الكامل *']),
        h('input', { name: 'full_name', required: 'required', value: existing?.full_name || '', 'data-testid': 'user-name' }),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['البريد الإلكتروني *']),
        h('input', { type: 'email', name: 'email', required: 'required', value: existing?.email || '', 'data-testid': 'user-email' }),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['الجوال']),
        h('input', { name: 'phone', value: existing?.phone || '' }),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, [`كلمة المرور ${existing ? '(اترك فارغاً لعدم التغيير)' : '*'}`]),
        h('input', { type: 'password', name: 'password', required: existing ? null : 'required', 'data-testid': 'user-password' }),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['الدور *']),
        h('select', { name: 'role_id', required: 'required', 'data-testid': 'user-role' },
          roles.map(r => h('option', { value: r.id, selected: existing?.role_id === r.id ? 'selected' : null }, [r.name_ar]))),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['القسم']),
        h('select', { name: 'department_id' }, [
          h('option', { value: '' }, ['—']),
          ...depts.map(d => h('option', { value: d.id, selected: existing?.department_id === d.id ? 'selected' : null }, [d.name_ar])),
        ]),
      ]),
    ]),
    h('div', { class: 'field' }, [
      h('label', { style: 'display:flex;align-items:center;gap:8px;cursor:pointer' }, [
        h('input', { type: 'checkbox', name: 'is_active', value: '1', checked: (!existing || Number(existing.is_active)) ? 'checked' : null }),
        h('span', {}, ['الحساب مفعّل']),
      ]),
    ]),
  ]);

  const backdrop = openModal(existing ? 'تعديل مستخدم' : 'مستخدم جديد', body, {
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-user', onClick: async () => {
        const form = document.getElementById('user-form');
        const fd = new FormData(form);
        const data = Object.fromEntries(fd.entries());
        data.is_active = form.querySelector('[name=is_active]').checked ? 1 : 0;
        if (existing?.id) data.id = existing.id;
        try {
          await api.users.save(data);
          toast('تم الحفظ', 'success'); backdrop.remove();
          renderUsers(root);
        } catch (err) { toast(err.message, 'error'); }
      }}, ['حفظ']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}
