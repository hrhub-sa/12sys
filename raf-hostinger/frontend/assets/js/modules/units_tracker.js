import { api, can, getUser } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDateTime, initials } from '../utils.js';

const STATUS_LABEL = {
  in_progress: 'قيد التنفيذ',
  completed: 'مكتمل',
  on_hold: 'موقوف',
};
const STEP_STATUS_LABEL = {
  pending: 'في الانتظار',
  active: 'قيد التنفيذ',
  completed: 'مكتمل',
};

export async function renderUnitsTracker(root) {
  root.innerHTML = '';
  const canManage = can('units_tracker', 'edit');

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['متابعة تسجيل الوحدات']),
      h('p', {}, ['مسار تسلسلي متعدد المسؤولين لكل مرحلة من مراحل تسجيل الوحدة']),
    ]),
    h('div', { class: 'flex gap-2' }, [
      canManage && h('button', { class: 'btn btn-secondary', onClick: () => openSettingsModal(), 'data-testid': 'btn-unit-settings' }, [
        h('i', { class: 'fa-solid fa-gear' }),
        h('span', {}, ['إعدادات مسار تسجيل الوحدات']),
      ]),
      can('units_tracker', 'action') && h('button', { class: 'btn btn-primary', onClick: () => openCreateModal(), 'data-testid': 'btn-add-unit' }, [
        h('i', { class: 'fa-solid fa-plus' }),
        h('span', {}, ['وحدة جديدة']),
      ]),
    ].filter(Boolean)),
  ]));

  const listWrap = h('div', { id: 'units-list' });
  root.appendChild(listWrap);
  await loadList();

  async function loadList() {
    listWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i></div>';
    try {
      const rows = await api.units.list('all');
      if (rows.length === 0) {
        listWrap.innerHTML = '';
        listWrap.appendChild(h('div', { class: 'empty' }, [
          h('i', { class: 'fa-solid fa-clipboard-check icon' }),
          h('h4', {}, ['لا توجد وحدات قيد التسجيل']),
        ]));
        return;
      }
      const cards = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:14px' },
        rows.map(r => h('div', { class: 'card', style: 'cursor:pointer;margin:0', onClick: () => openDetails(r.id, loadList), 'data-testid': `unit-${r.id}` }, [
          h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:8px' }, [
            h('div', { style: 'flex:1;min-width:0' }, [
              h('div', { style: 'font-size:11px;color:var(--brand-bronze);font-weight:600' }, [r.request_code]),
              h('div', { style: 'font-weight:600;font-size:15px;margin:4px 0' }, [r.unit_name]),
              r.investor_name ? h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [`المستثمر: ${r.investor_name}`]) : null,
            ].filter(Boolean)),
            h('span', { class: `badge badge-${r.status === 'completed' ? 'approved' : 'in_progress'}` }, [STATUS_LABEL[r.status]]),
          ]),
          h('div', { style: 'margin-top:10px;font-size:12px' }, [
            h('span', { class: 'text-muted' }, ['المرحلة: ']),
            h('strong', {}, [`${r.current_step_index} / ${r.total_steps}`]),
            r.current_step_name ? h('span', { style: 'margin-right:8px' }, [`· ${r.current_step_name}`]) : null,
          ].filter(Boolean)),
        ])),
      );
      listWrap.innerHTML = ''; listWrap.appendChild(cards);
    } catch (err) { toast(err.message, 'error'); }
  }
}

async function openSettingsModal() {
  const [settings, users] = await Promise.all([api.units.settings(), api.users.lookup()]);

  const rows = h('div', {});
  const buildRow = (s) => {
    const selectedIds = new Set((s.users || []).map(u => u.id));
    const usersList = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
      users.map(u => h('label', {
        style: `cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;
                background:${selectedIds.has(u.id) ? 'var(--brand-bronze)' : 'var(--off-white)'};
                color:${selectedIds.has(u.id) ? 'white' : 'var(--neutral-700)'};
                border:1.5px solid ${selectedIds.has(u.id) ? 'var(--brand-bronze)' : 'var(--neutral-200)'};
                font-size:12px;transition:all .15s`,
      }, [
        h('input', {
          type: 'checkbox', style: 'display:none',
          value: u.id, class: 'user-cb', checked: selectedIds.has(u.id) ? 'checked' : null,
          onChange: (e) => {
            e.target.parentElement.style.background = e.target.checked ? 'var(--brand-bronze)' : 'var(--off-white)';
            e.target.parentElement.style.color = e.target.checked ? 'white' : 'var(--neutral-700)';
            e.target.parentElement.style.borderColor = e.target.checked ? 'var(--brand-bronze)' : 'var(--neutral-200)';
          },
        }),
        h('span', {}, [u.full_name]),
      ])),
    );
    const row = h('div', {
      style: 'padding:12px;background:var(--off-white);border-radius:10px;border-right:3px solid var(--brand-bronze);margin-bottom:10px',
      dataset: { stepNumber: s.step_number },
    }, [
      h('div', { class: 'flex gap-2 items-center', style: 'margin-bottom:8px' }, [
        h('div', { style: 'width:32px;height:32px;border-radius:50%;background:var(--brand-bronze);color:white;display:flex;align-items:center;justify-content:center;font-weight:700' }, [String(s.step_number)]),
        h('input', { class: 'setting-name', value: s.step_name, style: 'flex:1;padding:10px;border:1.5px solid var(--neutral-200);border-radius:8px' }),
      ]),
      h('div', { style: 'font-size:12px;color:var(--neutral-600);margin-bottom:6px' }, ['المسؤولون (يمكن اختيار أكثر من واحد):']),
      usersList,
    ]);
    return row;
  };
  settings.forEach(s => rows.appendChild(buildRow(s)));

  const body = h('div', {}, [
    h('div', { style: 'background:rgba(166,140,109,.12);padding:12px;border-radius:8px;font-size:13px;margin-bottom:16px' }, [
      h('i', { class: 'fa-solid fa-circle-info', style: 'color:var(--brand-gold);margin-left:6px' }),
      h('span', {}, ['يمكن تعيين عدة موظفين لكل مرحلة. سيتم تطبيقها تلقائياً على كل وحدة جديدة.']),
    ]),
    rows,
  ]);

  const backdrop = openModal('إعدادات مسار تسجيل الوحدات', body, {
    large: true,
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-unit-settings', onClick: async () => {
        const payload = [];
        rows.querySelectorAll('[data-step-number]').forEach(rowEl => {
          const stepNumber = Number(rowEl.dataset.stepNumber);
          const stepName = rowEl.querySelector('.setting-name').value.trim();
          const uids = [...rowEl.querySelectorAll('.user-cb:checked')].map(cb => Number(cb.value));
          payload.push({ step_number: stepNumber, step_name: stepName, users: uids });
        });
        try {
          await api.units.saveSettings(payload);
          toast('تم الحفظ', 'success'); backdrop.remove();
        } catch (err) { toast(err.message, 'error'); }
      } }, ['حفظ الإعدادات']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

async function openCreateModal() {
  const contracts = await api.investors.list().catch(() => []);
  const body = h('form', { id: 'unit-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['اسم الوحدة *']),
      h('input', { name: 'unit_name', required: 'required', 'data-testid': 'unit-name' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['ربط بعقد مستثمر (اختياري)']),
      h('select', { name: 'contract_id' }, [
        h('option', { value: '' }, ['—']),
        ...contracts.map(c => h('option', { value: c.id }, [`${c.investor_name} — ${c.unit_name}`])),
      ]),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['ملاحظات']),
      h('textarea', { name: 'notes', rows: 3 }, ['']),
    ]),
  ]);
  const backdrop = openModal('وحدة جديدة قيد التسجيل', body, {
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-unit', onClick: async () => {
        const fd = new FormData(document.getElementById('unit-form'));
        const data = Object.fromEntries(fd.entries());
        if (!data.unit_name) return toast('اسم الوحدة مطلوب', 'error');
        try {
          const out = await api.units.create(data);
          toast(`تم إنشاء ${out.request_code}`, 'success'); backdrop.remove();
          location.reload();
        } catch (err) { toast(err.message, 'error'); }
      } }, ['إنشاء']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

async function openDetails(id, reload) {
  const r = await api.units.get(id);
  const user = getUser();

  const body = h('div', {}, [
    h('div', { style: 'padding-bottom:14px;border-bottom:1px solid var(--neutral-100);margin-bottom:16px' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:12px' }, [
        h('div', {}, [
          h('div', { style: 'font-size:11px;color:var(--brand-bronze);font-weight:600' }, [r.request_code]),
          h('div', { style: 'font-size:20px;font-weight:600;margin-top:4px' }, [r.unit_name]),
          r.investor_name && h('div', { class: 'text-muted', style: 'font-size:13px' }, [`المستثمر: ${r.investor_name}`]),
        ].filter(Boolean)),
        h('span', { class: `badge badge-${r.status === 'completed' ? 'approved' : 'in_progress'}` }, [STATUS_LABEL[r.status]]),
      ]),
      r.notes ? h('p', { style: 'margin-top:10px;color:var(--neutral-700);white-space:pre-wrap' }, [r.notes]) : null,
    ].filter(Boolean)),

    h('h4', { style: 'margin: 0 0 12px' }, ['📍 المراحل']),
    h('div', { class: 'purchase-timeline' },
      r.steps.map(s => stepCard(s, user, r.id, reload)),
    ),
  ]);
  openModal(`وحدة: ${r.request_code}`, body, { large: true });
}

function stepCard(s, user, requestId, reload) {
  const isAssignee = (s.assignees || []).some(a => Number(a.id) === Number(user.id));
  const canAct = isAssignee || user.role_slug === 'site_creator' || user.role_slug === 'company_manager';

  return h('div', {
    class: `timeline-step timeline-${s.status}`,
    'data-testid': `unit-step-${s.step_order}`,
  }, [
    h('div', { class: 'timeline-marker' }, [
      s.status === 'completed' ? h('i', { class: 'fa-solid fa-check' }) : h('span', {}, [String(s.step_order)]),
    ]),
    h('div', { class: 'timeline-content' }, [
      h('div', { class: 'timeline-title' }, [s.step_name]),
      h('div', { class: 'timeline-meta' }, [
        h('span', { class: `badge badge-${s.status === 'completed' ? 'approved' : s.status === 'active' ? 'in_progress' : 'pending'}` }, [STEP_STATUS_LABEL[s.status]]),
      ]),
      h('div', { class: 'mt-2', style: 'display:flex;flex-wrap:wrap;gap:4px' },
        (s.assignees || []).map(a => h('span', { class: 'assignee-chip' }, [
          h('span', { class: 'dot' }), h('span', {}, [a.full_name]),
        ])),
      ),
      s.completed_at ? h('div', { class: 'timeline-time' }, [`اكتمل: ${fmtDateTime(s.completed_at)}`]) : null,

      // Comments
      s.comments && s.comments.length > 0 ? h('div', { class: 'mt-3' },
        s.comments.map(c => h('div', {
          style: 'padding:8px 10px;background:white;border-radius:6px;margin-bottom:6px;border-right:2px solid var(--brand-gold)',
        }, [
          h('div', { style: 'font-size:12px;font-weight:600' }, [c.user_name]),
          h('div', { style: 'font-size:13px;white-space:pre-wrap' }, [c.comment_text]),
          h('div', { style: 'font-size:10px;color:var(--neutral-600)' }, [fmtDateTime(c.created_at)]),
        ]))
      ) : null,

      // Attachments
      s.attachments && s.attachments.length > 0 ? h('div', { class: 'mt-2' },
        s.attachments.map(a => h('a', {
          href: api.units.downloadUrl(a.id), target: '_blank', class: 'btn btn-ghost btn-sm',
          style: 'margin:2px', 'data-testid': `unit-att-${a.id}`,
        }, [
          h('i', { class: 'fa-solid fa-paperclip' }),
          h('span', {}, [a.file_name]),
        ])),
      ) : null,

      // Action buttons for assignee
      canAct && s.status === 'active' ? h('div', { class: 'mt-3', style: 'padding:12px;background:rgba(143,121,97,.08);border-radius:8px' }, [
        h('textarea', { id: `step-${s.id}-comment`, rows: 2, placeholder: 'تعليق...', style: 'width:100%;padding:8px;border:1px solid var(--neutral-200);border-radius:6px;margin-bottom:8px', 'data-testid': `comment-${s.id}` }, ['']),
        h('input', { type: 'file', id: `step-${s.id}-files`, multiple: 'multiple', 'data-testid': `files-${s.id}`, style: 'margin-bottom:8px' }),
        h('div', { class: 'flex gap-2' }, [
          h('button', { class: 'btn btn-primary btn-sm', 'data-testid': `btn-complete-${s.id}`, onClick: () => stepAction(s.id, 'complete', reload) }, [
            h('i', { class: 'fa-solid fa-check' }), h('span', {}, ['إكمال المرحلة']),
          ]),
          h('button', { class: 'btn btn-secondary btn-sm', 'data-testid': `btn-comment-${s.id}`, onClick: () => stepAction(s.id, 'comment', reload) }, [
            h('i', { class: 'fa-solid fa-comment' }), h('span', {}, ['إضافة تعليق فقط']),
          ]),
        ]),
      ]) : null,
    ].filter(Boolean)),
  ]);
}

async function stepAction(stepId, action, reload) {
  const comment = document.getElementById(`step-${stepId}-comment`).value.trim();
  const fileInput = document.getElementById(`step-${stepId}-files`);
  const fd = new FormData();
  fd.append('step_id', stepId);
  fd.append('action', action);
  fd.append('comment', comment);
  for (const f of fileInput.files) fd.append('files[]', f);
  try {
    await api.units.stepAction(fd);
    toast('تم', 'success');
    document.querySelector('.modal-backdrop').remove();
    reload?.();
  } catch (err) { toast(err.message, 'error'); }
}
