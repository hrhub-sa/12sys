import { api, can, getUser } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDate, fmtDateTime, initials } from '../utils.js';

const STATUS_LABEL = {
  in_progress: 'قيد التنفيذ',
  completed:   'مكتمل',
  rejected:    'مرفوض',
  returned:    'مرتجع للمراجعة',
  draft:       'مسودة',
};
const STEP_STATUS_LABEL = {
  pending:  'في الانتظار',
  active:   'قيد التنفيذ',
  approved: 'تم الاعتماد',
  rejected: 'مرفوض',
  returned: 'مرتجع',
};
const DEFAULT_STEPS = [
  'إنشاء طلب المشتريات',
  'اعتماد المدير',
  'التنفيذ والشراء الميداني',
  'الاستلام والتسليم النهائي',
];

export async function renderPurchases(root) {
  root.innerHTML = '';
  const user = getUser();
  const isMgr = user.role_slug === 'site_creator' || user.role_slug === 'company_manager';

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['المشتريات']),
      h('p', {}, ['إدارة طلبات الشراء بمسار اعتماد متسلسل مع الفواتير والإيصالات']),
    ]),
    can('purchases', 'action') && h('button', {
      class: 'btn btn-primary', onClick: () => openCreateModal(root),
      'data-testid': 'btn-add-purchase',
    }, [
      h('i', { class: 'fa-solid fa-plus' }),
      h('span', {}, ['طلب مشتريات جديد']),
    ]),
  ].filter(Boolean)));

  // KPIs
  const kpiRow = h('div', { class: 'kpi-grid', id: 'purchases-kpis' });
  root.appendChild(kpiRow);
  try {
    const k = await api.purchases.kpi();
    kpiRow.appendChild(kpiCard('إجمالي الطلبات', k.total, 'fa-cart-shopping'));
    kpiRow.appendChild(kpiCard('قيد التنفيذ', k.in_progress, 'fa-hourglass-half', 'accent-amber'));
    kpiRow.appendChild(kpiCard('مكتملة', k.completed, 'fa-circle-check', 'accent-green'));
    kpiRow.appendChild(kpiCard('مرفوضة', k.rejected, 'fa-circle-xmark', 'accent-red'));
    kpiRow.appendChild(kpiCard('بانتظار قراري', k.my_pending, 'fa-user-clock'));
  } catch (e) { /* ignore */ }

  const tabs = h('div', { class: 'tabs' }, [
    h('div', { class: 'tab active', dataset: { scope: 'my' }, onClick: switchTab, 'data-testid': 'tab-my-purchases' }, ['طلباتي']),
    isMgr && h('div', { class: 'tab', dataset: { scope: 'all' }, onClick: switchTab, 'data-testid': 'tab-all-purchases' }, ['كل الطلبات']),
  ].filter(Boolean));
  root.appendChild(tabs);

  const listWrap = h('div', { id: 'purchases-list' });
  root.appendChild(listWrap);
  await loadList('my');

  async function switchTab(ev) {
    tabs.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === ev.currentTarget));
    await loadList(ev.currentTarget.dataset.scope);
  }

  async function loadList(scope) {
    listWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i></div>';
    try {
      const rows = await api.purchases.list(scope);
      if (rows.length === 0) {
        listWrap.innerHTML = '';
        listWrap.appendChild(h('div', { class: 'empty' }, [
          h('i', { class: 'fa-solid fa-cart-shopping icon' }),
          h('h4', {}, ['لا توجد طلبات مشتريات']),
        ]));
        return;
      }
      const cards = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:14px' },
        rows.map(p => cardOf(p, () => loadList(scope)))
      );
      listWrap.innerHTML = '';
      listWrap.appendChild(cards);
    } catch (err) { toast(err.message, 'error'); }
  }
}

function kpiCard(label, value, icon, cls = '') {
  return h('div', { class: 'kpi-card ' + cls, 'data-testid': `kpi-${icon}` }, [
    h('div', { class: 'label' }, [label]),
    h('div', { class: 'value' }, [String(value ?? 0)]),
    h('div', { class: 'icon' }, [h('i', { class: `fa-solid ${icon}` })]),
  ]);
}

function cardOf(p, reload) {
  return h('div', {
    class: 'card', style: 'cursor:pointer;margin:0',
    onClick: () => openDetails(p.id, reload),
    'data-testid': `purchase-${p.id}`,
  }, [
    h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:8px' }, [
      h('div', { style: 'flex:1;min-width:0' }, [
        h('div', { style: 'font-size:11px;color:var(--brand-bronze);font-weight:600;letter-spacing:.5px' }, [p.request_code]),
        h('div', { style: 'font-weight:600;font-size:15px;margin:4px 0' }, [p.title]),
        h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [`أنشأها: ${p.creator_name}`]),
      ]),
      h('span', { class: `badge badge-${p.status === 'completed' ? 'approved' : p.status === 'in_progress' ? 'in_progress' : p.status}` }, [STATUS_LABEL[p.status] || p.status]),
    ]),
    p.estimated_cost && h('div', { style: 'margin-top:10px;font-size:13px' }, [
      h('span', { class: 'text-muted' }, ['التكلفة التقديرية: ']),
      h('strong', {}, [`${Number(p.estimated_cost).toLocaleString('ar-SA')} ر.س`]),
    ]),
    h('div', { style: 'display:flex;gap:16px;margin-top:12px;font-size:12px' }, [
      h('div', {}, [
        h('span', { class: 'text-muted' }, ['المرحلة: ']),
        h('span', { style: 'font-weight:500' }, [`${p.current_step_index} / ${p.total_steps}`]),
      ]),
    ]),
    p.current_assignee_name ? h('div', { style: 'margin-top:10px;padding:8px 10px;background:rgba(143,121,97,.08);border-radius:8px;font-size:12px' }, [
      h('i', { class: 'fa-solid fa-user-clock', style: 'color:var(--brand-bronze);margin-left:6px' }),
      h('span', {}, [`${p.current_step_name} · بانتظار: ${p.current_assignee_name}`]),
    ]) : null,
  ].filter(Boolean));
}

// ---------------------------------------------------------------- CREATE
async function openCreateModal(root) {
  const users = await api.users.lookup();
  const rowsEl = h('div', { id: 'purchase-steps-rows' });

  const buildRow = (name = '', userId = '') => {
    const row = h('div', { class: 'flex gap-2 mb-2', style: 'align-items:flex-end' }, [
      h('div', { class: 'field', style: 'flex:2;margin-bottom:0' }, [
        h('label', {}, ['اسم المرحلة']),
        h('input', { class: 'step-name', value: name, placeholder: 'مثلاً: اعتماد المدير' }),
      ]),
      h('div', { class: 'field', style: 'flex:2;margin-bottom:0' }, [
        h('label', {}, ['المسؤول']),
        h('select', { class: 'step-user' },
          users.map(u => h('option', { value: u.id, selected: String(userId) === String(u.id) ? 'selected' : null }, [u.full_name]))
        ),
      ]),
      h('button', {
        type: 'button', class: 'btn btn-ghost', style: 'color:#ef4444',
        onClick: () => row.remove(),
      }, [h('i', { class: 'fa-solid fa-times' })]),
    ]);
    return row;
  };

  // Prefill with default 4 steps
  DEFAULT_STEPS.forEach((n, i) => rowsEl.appendChild(buildRow(n, users[i % users.length]?.id)));

  const body = h('form', { id: 'purchase-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['عنوان الطلب *']),
      h('input', { name: 'title', required: 'required', placeholder: 'مثلاً: شراء أجهزة كمبيوتر جديدة', 'data-testid': 'purchase-title' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['الوصف / التفاصيل']),
      h('textarea', { name: 'description', rows: 3, placeholder: 'مواصفات الأصناف، الكميات، الغرض من الشراء...' }, ['']),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['التكلفة التقديرية (ر.س)']),
      h('input', { type: 'number', step: '0.01', name: 'estimated_cost' }),
    ]),
    h('div', { class: 'mt-3' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px' }, [
        h('label', { style: 'font-weight:500' }, ['🔀 مراحل الاعتماد (بالترتيب)']),
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-sm',
          onClick: () => rowsEl.appendChild(buildRow('', users[0]?.id)),
          'data-testid': 'btn-add-purchase-step',
        }, [
          h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['مرحلة']),
        ]),
      ]),
      rowsEl,
      h('div', { class: 'text-muted', style: 'font-size:12px' }, [
        'سينتقل الطلب بين المسؤولين بالترتيب. لن ينتقل إلى المرحلة التالية إلا بعد اعتماد المرحلة الحالية.',
      ]),
    ]),
  ]);

  const backdrop = openModal('طلب مشتريات جديد', body, {
    large: true,
    footer: [
      h('button', {
        class: 'btn btn-primary', 'data-testid': 'btn-save-purchase',
        onClick: async () => {
          const form = document.getElementById('purchase-form');
          const fd = new FormData(form);
          const data = Object.fromEntries(fd.entries());
          const nameEls = [...rowsEl.querySelectorAll('.step-name')];
          const userEls = [...rowsEl.querySelectorAll('.step-user')];
          data.steps = nameEls.map((n, i) => ({
            step_name: n.value.trim(),
            assigned_to_user_id: Number(userEls[i].value),
          })).filter(s => s.step_name && s.assigned_to_user_id);

          if (!data.title) return toast('العنوان مطلوب', 'error');
          if (data.steps.length === 0) return toast('أضف مرحلة واحدة على الأقل', 'error');

          try {
            const out = await api.purchases.create(data);
            toast(`تم إنشاء الطلب ${out.request_code}`, 'success');
            backdrop.remove();
            renderPurchases(document.getElementById('route-content'));
          } catch (err) { toast(err.message, 'error'); }
        },
      }, ['إنشاء الطلب']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

// ---------------------------------------------------------------- DETAILS
async function openDetails(id, reload) {
  const p = await api.purchases.get(id);
  const user = getUser();
  const activeStep = p.steps.find(s => s.status === 'active');
  const isMyTurn = activeStep && Number(activeStep.assigned_to_user_id) === Number(user.id);
  const isCreator = Number(p.created_by) === Number(user.id);
  const isMgr = user.role_slug === 'site_creator' || user.role_slug === 'company_manager';

  const body = h('div', {}, [
    // Header
    h('div', { style: 'padding-bottom:14px;border-bottom:1px solid var(--neutral-100);margin-bottom:16px' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:start;gap:12px;flex-wrap:wrap' }, [
        h('div', {}, [
          h('div', { style: 'font-size:11px;color:var(--brand-bronze);font-weight:600;letter-spacing:.5px' }, [p.request_code]),
          h('div', { style: 'font-size:20px;font-weight:600;margin-top:4px' }, [p.title]),
          h('div', { class: 'text-muted', style: 'font-size:13px;margin-top:4px' }, [`أنشأها ${p.creator_name} · ${fmtDateTime(p.created_at)}`]),
        ]),
        h('span', { class: `badge badge-${p.status === 'completed' ? 'approved' : p.status === 'in_progress' ? 'in_progress' : p.status}` }, [STATUS_LABEL[p.status] || p.status]),
      ]),
      p.description ? h('p', { style: 'color:var(--neutral-700);margin-top:12px;white-space:pre-wrap' }, [p.description]) : null,
      p.estimated_cost ? h('div', { class: 'mt-3', style: 'font-size:14px' }, [
        h('span', { class: 'text-muted' }, ['التكلفة التقديرية: ']),
        h('strong', {}, [`${Number(p.estimated_cost).toLocaleString('ar-SA')} ر.س`]),
      ]) : null,
    ].filter(Boolean)),

    // Timeline
    h('h4', { style: 'margin: 0 0 12px' }, ['📍 مراحل الطلب']),
    buildTimeline(p.steps),

    // Action box (if it's my turn)
    isMyTurn && buildActionBox(p, activeStep, () => reload?.(), () => document.querySelector('.modal-backdrop').remove()),

    // Comments
    h('h4', { style: 'margin: 24px 0 12px' }, ['💬 التعليقات']),
    p.comments.length === 0
      ? h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لا توجد تعليقات'])])
      : h('div', {}, p.comments.map(c => h('div', {
          style: 'padding:12px;background:var(--off-white);border-radius:8px;margin-bottom:8px;border-right:3px solid var(--brand-bronze)',
        }, [
          h('div', { style: 'display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px' }, [
            h('div', { style: 'display:flex;align-items:center;gap:8px' }, [
              h('div', { style: 'width:28px;height:28px;border-radius:50%;background:linear-gradient(135deg, var(--brand-gold), var(--brand-bronze));color:white;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600' }, [initials(c.user_name)]),
              h('strong', {}, [c.user_name]),
            ]),
            h('span', { class: 'text-muted', style: 'font-size:11px' }, [fmtDateTime(c.created_at)]),
          ]),
          h('div', { style: 'font-size:14px;white-space:pre-wrap' }, [c.comment_text]),
        ]))),

    // Attachments
    h('h4', { style: 'margin: 24px 0 12px' }, ['📎 المرفقات']),
    p.attachments.length === 0
      ? h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لا توجد مرفقات'])])
      : h('div', {}, p.attachments.map(a => h('div', { class: 'doc-item' }, [
          h('div', { class: 'doc-info' }, [
            h('div', { class: 'doc-icon' }, [h('i', { class: 'fa-solid fa-file-invoice' })]),
            h('div', {}, [
              h('div', { style: 'font-weight:500' }, [a.file_name]),
              h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [
                `${a.uploader_name} · ${(a.file_size / 1024).toFixed(1)} KB · ${fmtDateTime(a.created_at)}`,
              ]),
            ]),
          ]),
          h('a', { class: 'btn btn-secondary btn-sm', href: api.purchases.downloadUrl(a.id), target: '_blank' }, [
            h('i', { class: 'fa-solid fa-download' }),
          ]),
        ]))),
  ].filter(Boolean));

  const footer = [];
  if ((isCreator || isMgr) && !['completed','rejected'].includes(p.status)) {
    footer.push(h('button', {
      class: 'btn btn-danger', 'data-testid': 'btn-del-purchase',
      onClick: async () => {
        if (await confirmDialog(`حذف الطلب ${p.request_code}؟`, { danger: true })) {
          try {
            await api.purchases.delete(p.id);
            toast('تم الحذف', 'success');
            document.querySelector('.modal-backdrop').remove();
            reload?.();
          } catch (err) { toast(err.message, 'error'); }
        }
      },
    }, ['حذف الطلب']));
  }
  footer.push(h('button', { class: 'btn btn-secondary', onClick: () => document.querySelector('.modal-backdrop').remove() }, ['إغلاق']));

  openModal(`طلب مشتريات ${p.request_code}`, body, { large: true, footer });
}

function buildTimeline(steps) {
  return h('div', { class: 'purchase-timeline' },
    steps.map((s, i) => h('div', {
      class: `timeline-step timeline-${s.status}`,
      'data-testid': `timeline-step-${s.step_order}`,
    }, [
      h('div', { class: 'timeline-marker' }, [
        s.status === 'approved' ? h('i', { class: 'fa-solid fa-check' }) :
        s.status === 'rejected' ? h('i', { class: 'fa-solid fa-xmark' }) :
        s.status === 'returned' ? h('i', { class: 'fa-solid fa-rotate-left' }) :
        h('span', {}, [String(s.step_order)]),
      ]),
      h('div', { class: 'timeline-content' }, [
        h('div', { class: 'timeline-title' }, [s.step_name]),
        h('div', { class: 'timeline-meta' }, [
          h('span', {}, [
            h('i', { class: 'fa-solid fa-user', style: 'margin-left:4px' }),
            h('span', {}, [s.assignee_name]),
          ]),
          h('span', { class: `badge badge-${s.status === 'approved' ? 'approved' : s.status === 'active' ? 'in_progress' : s.status === 'pending' ? 'pending' : s.status}` }, [STEP_STATUS_LABEL[s.status]]),
        ]),
        s.acted_at ? h('div', { class: 'timeline-time' }, [fmtDateTime(s.acted_at)]) : null,
      ].filter(Boolean)),
    ]))
  );
}

function buildActionBox(purchase, step, reload, closeModal) {
  const filesInput = h('input', { type: 'file', id: 'purchase-files', multiple: 'multiple', 'data-testid': 'purchase-files-input', style: 'display:none' });
  const filesLabel = h('div', { class: 'text-muted', style: 'font-size:12px;margin-top:4px' }, ['لم يتم اختيار ملفات']);
  filesInput.addEventListener('change', () => {
    const n = filesInput.files.length;
    filesLabel.textContent = n === 0 ? 'لم يتم اختيار ملفات' : `${n} ملف مختار`;
  });

  const submit = async (decision) => {
    const comment = document.getElementById('purchase-comment').value.trim();
    if (decision !== 'approve' && !comment) {
      return toast('يرجى إضافة سبب/تعليق قبل الرفض أو الإرجاع', 'error');
    }
    const fd = new FormData();
    fd.append('purchase_id', purchase.id);
    fd.append('decision', decision);
    fd.append('comment', comment);
    for (const f of filesInput.files) fd.append('files[]', f);
    try {
      await api.purchases.stepAction(fd);
      toast('تم تنفيذ الإجراء', 'success');
      closeModal();
      reload?.();
    } catch (err) { toast(err.message, 'error'); }
  };

  return h('div', {
    class: 'card mt-4',
    style: 'background:rgba(143,121,97,.06);border:1.5px solid var(--brand-bronze);margin:16px 0 0',
  }, [
    h('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:12px' }, [
      h('div', { style: 'width:36px;height:36px;border-radius:50%;background:var(--brand-bronze);color:white;display:flex;align-items:center;justify-content:center' }, [
        h('i', { class: 'fa-solid fa-user-clock' }),
      ]),
      h('div', {}, [
        h('div', { style: 'font-weight:600' }, [`ينتظر قرارك على مرحلة: ${step.step_name}`]),
        h('div', { class: 'text-muted', style: 'font-size:12px' }, ['اختر إجراءً وأضف تعليقاً/مرفقات إن لزم']),
      ]),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['تعليق / ملاحظات']),
      h('textarea', { id: 'purchase-comment', rows: 3, placeholder: 'أضف ملاحظاتك حول القرار...', 'data-testid': 'purchase-comment' }, ['']),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['مرفقات (فواتير / إيصالات / صور)']),
      h('div', { class: 'flex gap-2 items-center' }, [
        h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => filesInput.click() }, [
          h('i', { class: 'fa-solid fa-paperclip' }),
          h('span', {}, ['اختر ملفات']),
        ]),
        filesLabel,
      ]),
      filesInput,
    ]),
    h('div', { class: 'flex gap-2' }, [
      h('button', { class: 'btn btn-primary', onClick: () => submit('approve'), 'data-testid': 'btn-approve-purchase' }, [
        h('i', { class: 'fa-solid fa-check' }), h('span', {}, ['موافقة وتمرير']),
      ]),
      h('button', { class: 'btn btn-secondary', onClick: () => submit('return'), 'data-testid': 'btn-return-purchase' }, [
        h('i', { class: 'fa-solid fa-rotate-left' }), h('span', {}, ['إرجاع للمراجعة']),
      ]),
      h('button', { class: 'btn btn-danger', onClick: () => submit('reject'), 'data-testid': 'btn-reject-purchase' }, [
        h('i', { class: 'fa-solid fa-xmark' }), h('span', {}, ['رفض']),
      ]),
    ]),
  ]);
}
