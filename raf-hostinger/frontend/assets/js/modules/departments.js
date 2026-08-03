import { api, can } from '../api.js';
import { h, toast, openModal, confirmDialog } from '../utils.js';

export async function renderDepartments(root) {
  root.innerHTML = '';
  const canEdit = can('departments', 'edit');
  const [depts, users] = await Promise.all([api.departments.list(), api.users.lookup().catch(() => [])]);

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['الأقسام']),
      h('p', {}, ['تنظيم أقسام الشركة والمديرين المسؤولين']),
    ]),
    canEdit && h('button', { class: 'btn btn-primary', onClick: () => openDeptModal(null, users, root), 'data-testid': 'btn-add-dept' }, [
      h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['قسم جديد']),
    ]),
  ].filter(Boolean)));

  root.appendChild(h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px' },
    depts.map(d => h('div', { class: 'card', style: 'margin:0;position:relative' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:start' }, [
        h('div', {}, [
          h('div', { style: 'font-size:16px;font-weight:600' }, [d.name_ar]),
          d.name_en && h('div', { class: 'text-muted', style: 'font-size:12px' }, [d.name_en]),
        ].filter(Boolean)),
        h('div', { style: 'width:40px;height:40px;border-radius:8px;background:rgba(143,121,97,.12);color:var(--brand-bronze);display:flex;align-items:center;justify-content:center' }, [
          h('i', { class: 'fa-solid fa-building' }),
        ]),
      ]),
      h('div', { class: 'mt-3', style: 'font-size:13px' }, [
        h('div', {}, [
          h('span', { class: 'text-muted' }, ['المدير: ']),
          h('strong', {}, [d.manager_name || '—']),
        ]),
        h('div', { class: 'mt-2' }, [
          h('span', { class: 'text-muted' }, ['الموظفون: ']),
          h('strong', {}, [String(d.employees_count || 0)]),
        ]),
      ]),
      canEdit && h('div', { class: 'flex gap-2 mt-3', style: 'padding-top:12px;border-top:1px solid var(--neutral-100)' }, [
        h('button', { class: 'btn btn-secondary btn-sm', onClick: () => openDeptModal(d, users, root), 'data-testid': `edit-dept-${d.id}` }, [
          h('i', { class: 'fa-solid fa-pen' }), h('span', {}, ['تعديل']),
        ]),
        h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async () => {
          if (await confirmDialog(`حذف القسم "${d.name_ar}"؟`, { danger: true })) {
            try { await api.departments.delete(d.id); toast('تم الحذف', 'success'); renderDepartments(root); }
            catch (err) { toast(err.message, 'error'); }
          }
        }, 'data-testid': `del-dept-${d.id}` }, [h('i', { class: 'fa-solid fa-trash' })]),
      ]),
    ]))
  ));
}

function openDeptModal(existing, users, root) {
  const body = h('form', { id: 'dept-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['اسم القسم (عربي) *']),
      h('input', { name: 'name_ar', required: 'required', value: existing?.name_ar || '', 'data-testid': 'dept-name-ar' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['اسم القسم (إنجليزي)']),
      h('input', { name: 'name_en', value: existing?.name_en || '' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['مدير القسم']),
      h('select', { name: 'manager_user_id' }, [
        h('option', { value: '' }, ['—']),
        ...users.map(u => h('option', { value: u.id, selected: existing?.manager_user_id === u.id ? 'selected' : null }, [u.full_name])),
      ]),
    ]),
  ]);
  const backdrop = openModal(existing ? 'تعديل قسم' : 'قسم جديد', body, {
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-dept', onClick: async () => {
        const fd = new FormData(document.getElementById('dept-form'));
        const data = Object.fromEntries(fd.entries());
        if (existing?.id) data.id = existing.id;
        try {
          await api.departments.save(data);
          toast('تم الحفظ', 'success'); backdrop.remove();
          renderDepartments(root);
        } catch (err) { toast(err.message, 'error'); }
      }}, ['حفظ']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}
