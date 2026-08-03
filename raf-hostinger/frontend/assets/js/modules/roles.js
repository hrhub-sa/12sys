import { api, can } from '../api.js';
import { h, toast, openModal, confirmDialog } from '../utils.js';

const LEVELS = [
  { key: 'none',   label: 'لا يوجد' },
  { key: 'view',   label: 'عرض فقط' },
  { key: 'action', label: 'إجراء فقط' },
  { key: 'edit',   label: 'تحرير كامل' },
];

export async function renderRoles(root) {
  root.innerHTML = '';
  const canEdit = can('roles', 'edit');

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['الأدوار والصلاحيات']),
      h('p', {}, ['إدارة الأدوار الوظيفية ومصفوفة الصلاحيات (4 مستويات لكل وحدة)']),
    ]),
    canEdit && h('button', { class: 'btn btn-primary', onClick: () => openRoleModal(null), 'data-testid': 'btn-add-role' }, [
      h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['دور جديد']),
    ]),
  ].filter(Boolean)));

  const [roles, modules] = await Promise.all([api.roles.list(), api.roles.modules()]);

  // Roles list column + permissions matrix column
  let selectedRoleId = roles[0]?.id;

  const layout = h('div', { style: 'display:grid;grid-template-columns:320px 1fr;gap:20px;align-items:start' }, [
    h('div', { class: 'card' }, [
      h('div', { class: 'card-header' }, [h('h3', {}, ['قائمة الأدوار'])]),
      h('div', { id: 'roles-list' }, roles.map(r => roleCard(r))),
    ]),
    h('div', { class: 'card' }, [
      h('div', { class: 'card-header' }, [
        h('h3', { id: 'perm-title' }, ['الصلاحيات']),
        canEdit && h('button', { class: 'btn btn-primary btn-sm', id: 'btn-save-perms', 'data-testid': 'btn-save-perms', onClick: savePerms }, [
          h('i', { class: 'fa-solid fa-save' }), h('span', {}, ['حفظ الصلاحيات']),
        ]),
      ].filter(Boolean)),
      h('div', { id: 'perm-matrix' }, ['اختر دوراً من القائمة...']),
    ]),
  ]);
  root.appendChild(layout);

  let currentPerms = [];

  function roleCard(r) {
    const isSelected = r.id === selectedRoleId;
    return h('div', {
      style: `padding:12px;border-radius:10px;cursor:pointer;margin-bottom:8px;
              background: ${isSelected ? 'rgba(143,121,97,.1)' : 'var(--off-white)'};
              border: 1.5px solid ${isSelected ? 'var(--brand-bronze)' : 'transparent'}`,
      onClick: () => selectRole(r.id),
      'data-testid': `role-${r.slug}`,
    }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, [
        h('div', {}, [
          h('div', { style: 'font-weight:600' }, [r.name_ar]),
          h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${r.users_count || 0} مستخدم · ${r.is_system ? 'نظامي' : 'مخصص'}`]),
        ]),
        canEdit && !Number(r.is_system) && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async (e) => {
          e.stopPropagation();
          if (await confirmDialog(`حذف الدور "${r.name_ar}"؟`, { danger: true })) {
            try { await api.roles.delete(r.id); toast('تم الحذف', 'success'); renderRoles(root); }
            catch (err) { toast(err.message, 'error'); }
          }
        }}, [h('i', { class: 'fa-solid fa-trash' })]),
      ]),
    ]);
  }

  async function selectRole(id) {
    selectedRoleId = id;
    document.getElementById('roles-list').innerHTML = '';
    roles.forEach(r => document.getElementById('roles-list').appendChild(roleCard(r)));
    const role = roles.find(r => r.id === id);
    document.getElementById('perm-title').textContent = `صلاحيات: ${role.name_ar}`;
    currentPerms = await api.roles.permissions(id);
    renderMatrix();
  }

  function renderMatrix() {
    const isGodRole = roles.find(r => r.id === selectedRoleId)?.slug === 'site_creator';
    const wrap = document.getElementById('perm-matrix');
    wrap.innerHTML = '';
    if (isGodRole) {
      wrap.appendChild(h('div', { class: 'empty', style: 'padding:32px' }, [
        h('i', { class: 'fa-solid fa-crown icon', style: 'color: var(--brand-gold)' }),
        h('h4', {}, ['منشئ الموقع لديه صلاحيات كاملة على كل الوحدات']),
        h('p', {}, ['هذا الدور تجاوزي ولا يمكن تعديل صلاحياته.']),
      ]));
      document.getElementById('btn-save-perms')?.setAttribute('disabled', 'disabled');
      return;
    }
    document.getElementById('btn-save-perms')?.removeAttribute('disabled');

    const table = h('div', { class: 'table-wrap' }, [
      h('table', { class: 'data perm-table' }, [
        h('thead', {}, [h('tr', {}, [
          h('th', {}, ['الوحدة']),
          ...LEVELS.map(l => h('th', { style: 'text-align:center' }, [l.label])),
        ])]),
        h('tbody', {}, modules.map(m => {
          const rec = currentPerms.find(p => p.slug === m.slug);
          const cur = rec?.level || 'none';
          return h('tr', {}, [
            h('td', {}, [
              h('i', { class: `fa-solid ${m.icon || 'fa-cube'}`, style: 'color:var(--brand-bronze);margin-left:6px' }),
              h('strong', {}, [m.name_ar]),
            ]),
            ...LEVELS.map(l => h('td', { style: 'text-align:center' }, [
              h('label', { style: 'cursor:pointer;display:inline-flex;align-items:center;gap:6px' }, [
                h('input', {
                  type: 'radio', name: `perm_${m.slug}`, value: l.key,
                  checked: cur === l.key ? 'checked' : null,
                  disabled: canEdit ? null : 'disabled',
                  'data-testid': `perm-${m.slug}-${l.key}`,
                }),
              ]),
            ])),
          ]);
        })),
      ]),
    ]);
    wrap.appendChild(table);
  }

  async function savePerms() {
    const wrap = document.getElementById('perm-matrix');
    const perms = modules.map(m => {
      const sel = wrap.querySelector(`input[name="perm_${m.slug}"]:checked`);
      return { module_slug: m.slug, level: sel?.value || 'none' };
    });
    try {
      await api.roles.setPermissions(selectedRoleId, perms);
      toast('تم حفظ الصلاحيات', 'success');
    } catch (err) { toast(err.message, 'error'); }
  }

  await selectRole(selectedRoleId);
}

function openRoleModal(existing) {
  const body = h('form', { id: 'role-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['اسم الدور (عربي) *']),
      h('input', { name: 'name_ar', required: 'required', value: existing?.name_ar || '', 'data-testid': 'role-name-ar' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['اسم الدور (إنجليزي)']),
      h('input', { name: 'name_en', value: existing?.name_en || '' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['الوصف']),
      h('textarea', { name: 'description', rows: 3 }, [existing?.description || '']),
    ]),
  ]);
  const backdrop = openModal(existing ? 'تعديل دور' : 'دور جديد', body, {
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-role', onClick: async () => {
        const fd = new FormData(document.getElementById('role-form'));
        const data = Object.fromEntries(fd.entries());
        if (existing?.id) data.id = existing.id;
        try {
          await api.roles.save(data);
          toast('تم الحفظ', 'success');
          backdrop.remove();
          renderRoles(document.getElementById('route-content'));
        } catch (err) { toast(err.message, 'error'); }
      }}, ['حفظ']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}
