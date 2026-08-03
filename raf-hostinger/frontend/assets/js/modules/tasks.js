import { api, can, getUser } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDate, fmtDateTime, TASK_STATUS_LABEL, PRIORITY_LABEL, ACTION_LABEL } from '../utils.js';

export async function renderTasks(root) {
  root.innerHTML = '';
  const user = getUser();
  const isMgr = user.role_slug === 'site_creator' || user.role_slug === 'company_manager';

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['المهام والمسارات']),
      h('p', {}, ['إنشاء ومتابعة المهام بمسارات اعتماد متسلسلة']),
    ]),
    can('tasks', 'action') && h('button', { class: 'btn btn-primary', onClick: () => openTaskModal(root), 'data-testid': 'btn-add-task' }, [
      h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['مهمة جديدة']),
    ]),
  ].filter(Boolean)));

  const tabs = h('div', { class: 'tabs' }, [
    h('div', { class: 'tab active', dataset: { scope: 'my' }, onClick: switchTab, 'data-testid': 'tab-my-tasks' }, ['مهامي']),
    isMgr && h('div', { class: 'tab', dataset: { scope: 'all' }, onClick: switchTab, 'data-testid': 'tab-all-tasks' }, ['كل المهام']),
  ].filter(Boolean));
  root.appendChild(tabs);

  const listWrap = h('div', { id: 'tasks-list' });
  root.appendChild(listWrap);
  await loadList('my');

  async function switchTab(ev) {
    tabs.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === ev.currentTarget));
    await loadList(ev.currentTarget.dataset.scope);
  }

  async function loadList(scope) {
    listWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i></div>';
    try {
      const rows = await api.tasks.list(scope);
      if (rows.length === 0) {
        listWrap.innerHTML = '';
        listWrap.appendChild(h('div', { class: 'empty' }, [
          h('i', { class: 'fa-solid fa-clipboard-list icon' }),
          h('h4', {}, ['لا توجد مهام']),
        ]));
        return;
      }
      const cards = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:14px' },
        rows.map(t => h('div', { class: 'card', style: 'cursor:pointer;margin:0', onClick: () => openTaskDetails(t.id, () => loadList(scope)), 'data-testid': `task-${t.id}` }, [
          h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:8px' }, [
            h('div', { style: 'flex:1;min-width:0' }, [
              h('div', { style: 'font-weight:600;font-size:15px;margin-bottom:4px' }, [t.title]),
              h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [`أنشأها: ${t.creator_name}`]),
            ]),
            h('span', { class: `badge badge-${t.status}` }, [TASK_STATUS_LABEL[t.status]]),
          ]),
          h('div', { style: 'display:flex;gap:16px;margin-top:12px;font-size:12px' }, [
            h('div', {}, [
              h('span', { class: 'text-muted' }, ['الأولوية: ']),
              h('span', { class: `priority-${t.priority}` }, [PRIORITY_LABEL[t.priority]]),
            ]),
            h('div', {}, [
              h('span', { class: 'text-muted' }, ['الخطوة: ']),
              h('span', { style: 'font-weight:500' }, [`${t.current_step} / ${t.total_steps}`]),
            ]),
          ]),
          t.current_assignee_name ? h('div', { style: 'margin-top:10px;padding:8px 10px;background:rgba(143,121,97,.08);border-radius:8px;font-size:12px' }, [
            h('i', { class: 'fa-solid fa-user-clock', style: 'color:var(--brand-bronze);margin-left:6px' }),
            h('span', {}, [`بانتظار: ${t.current_assignee_name}`]),
          ]) : null,
          t.due_date ? h('div', { style: 'margin-top:8px;font-size:11px;color:var(--neutral-600)' }, [
            h('i', { class: 'fa-solid fa-calendar-days' }),
            h('span', { style: 'margin-right:4px' }, [`تاريخ الاستحقاق: ${fmtDate(t.due_date)}`]),
          ]) : null,
        ].filter(Boolean)))
      );
      listWrap.innerHTML = ''; listWrap.appendChild(cards);
    } catch (err) { toast(err.message, 'error'); }
  }
}

async function openTaskModal(parentRoot) {
  const usersList = await api.users.lookup();
  const rowsEl = h('div', { id: 'workflow-rows' });
  addRow();

  function addRow() {
    const row = h('div', { class: 'flex gap-2 mb-2', style: 'align-items:flex-end' }, [
      h('div', { class: 'field', style: 'flex:2;margin-bottom:0' }, [
        h('label', {}, ['المستلم']),
        h('select', { class: 'wf-user' }, usersList.map(u => h('option', { value: u.id }, [u.full_name]))),
      ]),
      h('div', { class: 'field', style: 'flex:1;margin-bottom:0' }, [
        h('label', {}, ['الإجراء']),
        h('select', { class: 'wf-action' }, Object.entries(ACTION_LABEL).map(([k,v]) => h('option', { value: k }, [v]))),
      ]),
      h('button', { type: 'button', class: 'btn btn-ghost', style: 'color:#ef4444', onClick: () => row.remove() }, [
        h('i', { class: 'fa-solid fa-times' }),
      ]),
    ]);
    rowsEl.appendChild(row);
  }

  const body = h('form', { id: 'task-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['عنوان المهمة *']),
      h('input', { name: 'title', required: 'required', 'data-testid': 'task-title' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['الوصف']),
      h('textarea', { name: 'description', rows: 3 }, ['']),
    ]),
    h('div', { class: 'grid-2' }, [
      h('div', { class: 'field' }, [
        h('label', {}, ['الأولوية']),
        h('select', { name: 'priority' }, Object.entries(PRIORITY_LABEL).map(([k,v]) =>
          h('option', { value: k, selected: k === 'medium' ? 'selected' : null }, [v]))),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['تاريخ الاستحقاق']),
        h('input', { type: 'datetime-local', name: 'due_date' }),
      ]),
    ]),
    h('div', { class: 'mt-3' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px' }, [
        h('label', { style: 'font-weight:500' }, ['🔀 مسار المهمة (بالترتيب)']),
        h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: addRow, 'data-testid': 'btn-add-step' }, [
          h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['خطوة']),
        ]),
      ]),
      rowsEl,
      h('div', { class: 'text-muted', style: 'font-size:12px' }, ['ستنتقل المهمة بين المستلمين بالترتيب. يعتمد كل شخص أو يرفض أو يعيدها للسابق.']),
    ]),
  ]);

  const backdrop = openModal('إنشاء مهمة جديدة', body, {
    large: true,
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-task', onClick: async () => {
        const form = document.getElementById('task-form');
        const fd = new FormData(form);
        const data = Object.fromEntries(fd.entries());
        const rows = [...rowsEl.querySelectorAll('.wf-user')];
        const actions = [...rowsEl.querySelectorAll('.wf-action')];
        data.assignees = rows.map(r => Number(r.value));
        data.actions = actions.map(a => a.value);
        if (!data.title) return toast('العنوان مطلوب', 'error');
        if (data.assignees.length === 0) return toast('أضف متلقياً واحداً على الأقل', 'error');
        try {
          await api.tasks.save(data);
          toast('تم إنشاء المهمة', 'success');
          backdrop.remove();
          renderTasks(document.getElementById('route-content'));
        } catch (err) { toast(err.message, 'error'); }
      }}, ['إنشاء']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

async function openTaskDetails(id, reload) {
  const t = await api.tasks.get(id);
  const user = getUser();
  const activeStep = t.steps.find(s => s.status === 'active');
  const isMyTurn = activeStep && Number(activeStep.assignee_user_id) === Number(user.id);
  const isCreator = Number(t.created_by) === Number(user.id);

  const body = h('div', {}, [
    // Header
    h('div', { style: 'padding-bottom:14px;border-bottom:1px solid var(--neutral-100);margin-bottom:14px' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:12px;flex-wrap:wrap' }, [
        h('div', {}, [
          h('div', { style: 'font-size:20px;font-weight:600' }, [t.title]),
          h('div', { class: 'text-muted', style: 'font-size:13px;margin-top:4px' }, [`أنشأها ${t.creator_name} · ${fmtDateTime(t.created_at)}`]),
        ]),
        h('span', { class: `badge badge-${t.status}` }, [TASK_STATUS_LABEL[t.status]]),
      ]),
      t.description ? h('p', { class: 'mt-3', style: 'color:var(--neutral-700)' }, [t.description]) : null,
      h('div', { class: 'flex gap-3 mt-3', style: 'font-size:12px' }, [
        h('span', {}, [h('span', { class: 'text-muted' }, ['الأولوية: ']), h('span', { class: `priority-${t.priority}` }, [PRIORITY_LABEL[t.priority]])]),
        t.due_date && h('span', {}, [h('span', { class: 'text-muted' }, ['الاستحقاق: ']), fmtDate(t.due_date)]),
      ].filter(Boolean)),
    ]),

    // Workflow visualization
    h('h4', { style: 'margin: 0 0 12px' }, ['🔀 المسار']),
    h('div', { class: 'workflow' }, t.steps.map(s => h('div', { class: `workflow-step ${s.status === 'active' ? 'active' : ''} ${s.status === 'completed' ? 'completed' : ''} ${s.status === 'rejected' ? 'rejected' : ''}` }, [
      h('div', { class: 'step-num' }, [String(s.step_order)]),
      h('div', { class: 'assignee' }, [s.assignee_name]),
      h('div', { class: 'action' }, [ACTION_LABEL[s.action] || s.action]),
      s.status !== 'waiting' && h('div', { style: 'font-size:11px;color:var(--neutral-600);margin-top:4px' }, [
        s.status === 'active' ? 'قيد التنفيذ' :
        s.status === 'completed' ? '✓ مكتمل' :
        s.status === 'rejected' ? '✕ مرفوض' :
        s.status === 'returned' ? '↩ مرتجع' : ''
      ]),
      s.note && h('div', { style: 'font-size:11px;color:var(--neutral-700);margin-top:6px;background:white;padding:6px;border-radius:4px' }, [s.note]),
    ].filter(Boolean)))),

    // Actions if my turn
    isMyTurn && h('div', { class: 'card mt-4', style: 'background:rgba(143,121,97,.06);border:1px solid var(--brand-bronze);margin:16px 0 0' }, [
      h('h4', { style: 'margin:0 0 10px' }, ['⏳ ينتظر قرارك']),
      h('div', { class: 'field' }, [
        h('label', {}, ['ملاحظات (اختياري)']),
        h('textarea', { id: 'act-note', rows: 2 }, ['']),
      ]),
      h('div', { class: 'flex gap-2' }, [
        h('button', { class: 'btn btn-primary', onClick: () => actOn('approve'), 'data-testid': 'btn-approve' }, [
          h('i', { class: 'fa-solid fa-check' }), h('span', {}, ['اعتماد وتمرير']),
        ]),
        h('button', { class: 'btn btn-secondary', onClick: () => actOn('return'), 'data-testid': 'btn-return' }, [
          h('i', { class: 'fa-solid fa-rotate-left' }), h('span', {}, ['إرجاع للمراجعة']),
        ]),
        h('button', { class: 'btn btn-danger', onClick: () => actOn('reject'), 'data-testid': 'btn-reject' }, [
          h('i', { class: 'fa-solid fa-xmark' }), h('span', {}, ['رفض']),
        ]),
      ]),
    ]),

    // Logs
    h('h4', { style: 'margin: 24px 0 12px' }, ['📜 سجل الإجراءات']),
    t.logs.length === 0
      ? h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لا يوجد سجل'])])
      : h('div', {}, t.logs.map(l => h('div', { style: 'padding:10px;border-right:2px solid var(--brand-bronze);background:var(--off-white);margin-bottom:8px;border-radius:6px' }, [
          h('div', { style: 'display:flex;justify-content:space-between;font-size:13px' }, [
            h('span', { style: 'font-weight:500' }, [`${l.user_name || 'النظام'} · ${l.action}`]),
            h('span', { class: 'text-muted', style: 'font-size:11px' }, [fmtDateTime(l.created_at)]),
          ]),
          l.note && h('div', { style: 'font-size:12px;margin-top:4px' }, [l.note]),
        ].filter(Boolean)))),
  ].filter(Boolean));

  const backdrop = openModal(`مهمة #${t.id}`, body, {
    large: true,
    footer: isCreator ? [
      h('button', { class: 'btn btn-danger', 'data-testid': 'btn-del-task', onClick: async () => {
        if (await confirmDialog('حذف هذه المهمة؟', { danger: true })) {
          try { await api.tasks.delete(t.id); toast('تم الحذف', 'success'); backdrop.remove(); reload?.(); }
          catch (err) { toast(err.message, 'error'); }
        }
      }}, ['حذف المهمة']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إغلاق']),
    ] : [h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إغلاق'])],
  });

  async function actOn(decision) {
    const note = document.getElementById('act-note')?.value || '';
    try {
      await api.tasks.act({ task_id: t.id, decision, note });
      toast('تم تنفيذ الإجراء', 'success');
      backdrop.remove(); reload?.();
    } catch (err) { toast(err.message, 'error'); }
  }
}
