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

function fmtSar(n) {
  return `${Number(n || 0).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
}

export async function renderPurchases(root) {
  root.innerHTML = '';
  const user = getUser();
  const isMgr = user.role_slug === 'site_creator' || user.role_slug === 'company_manager';
  const canManageSettings = can('purchases', 'edit');
  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['المشتريات']),
      h('p', {}, ['طلبات شراء ببنود متعددة، مسار اعتماد متسلسل مُهيّأ مسبقاً، ومرفقات وتعليقات في كل مرحلة']),
    ]),
    h('div', { class: 'flex gap-2' }, [
      canManageSettings && h('button', {
        class: 'btn btn-secondary', onClick: () => openSettingsModal(root),
        'data-testid': 'btn-workflow-settings',
      }, [
        h('i', { class: 'fa-solid fa-gear' }),
        h('span', {}, ['إعدادات مسار العمل']),
      ]),
      can('purchases', 'action') && h('button', {
        class: 'btn btn-primary', onClick: () => openCreateModal(root),
        'data-testid': 'btn-add-purchase',
      }, [
        h('i', { class: 'fa-solid fa-plus' }),
        h('span', {}, ['طلب مشتريات جديد']),
      ]),
    ].filter(Boolean)),
  ]));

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
      listWrap.innerHTML = ''; listWrap.appendChild(cards);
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
  const totalSteps = p.total_steps || 4;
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
    h('div', { style: 'margin-top:10px;font-size:13px;display:flex;gap:14px;flex-wrap:wrap' }, [
      h('div', {}, [
        h('span', { class: 'text-muted' }, ['الإجمالي: ']),
        h('strong', {}, [fmtSar(p.estimated_cost)]),
      ]),
      h('div', {}, [
        h('span', { class: 'text-muted' }, ['البنود: ']),
        h('strong', {}, [String(p.items_count || 0)]),
      ]),
    ]),
    h('div', { style: 'display:flex;gap:16px;margin-top:8px;font-size:12px' }, [
      h('div', {}, [
        h('span', { class: 'text-muted' }, ['المرحلة: ']),
        h('span', { style: 'font-weight:500' }, [`${p.current_step_index} / ${totalSteps}`]),
      ]),
    ]),
    p.current_assignee_name ? h('div', { style: 'margin-top:10px;padding:8px 10px;background:rgba(143,121,97,.08);border-radius:8px;font-size:12px' }, [
      h('i', { class: 'fa-solid fa-user-clock', style: 'color:var(--brand-bronze);margin-left:6px' }),
      h('span', {}, [`${p.current_step_name} · بانتظار: ${p.current_assignee_name}`]),
    ]) : null,
  ].filter(Boolean));
}

// ---------------------------------------------------------------- SETTINGS
async function openSettingsModal(root) {
  const [settings, users] = await Promise.all([
    api.purchases.settings(),
    api.users.lookup(),
  ]);

  const rows = h('div', { id: 'settings-rows' });
  const buildRow = (s) => h('div', {
    class: 'flex gap-2 mb-2',
    style: 'align-items:flex-end;padding:12px;background:var(--off-white);border-radius:10px;border-right:3px solid var(--brand-bronze)',
  }, [
    h('div', { style: 'width:40px;height:40px;border-radius:50%;background:var(--brand-bronze);color:white;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0' }, [String(s.step_number)]),
    h('div', { class: 'field', style: 'flex:2;margin-bottom:0' }, [
      h('label', {}, ['اسم المرحلة']),
      h('input', { class: 'setting-name', value: s.step_name, dataset: { stepNumber: s.step_number } }),
    ]),
    h('div', { class: 'field', style: 'flex:2;margin-bottom:0' }, [
      h('label', {}, ['المسؤول الافتراضي']),
      h('select', { class: 'setting-user' },
        users.map(u => h('option', {
          value: u.id,
          selected: String(u.id) === String(s.default_assigned_user_id) ? 'selected' : null,
        }, [u.full_name])),
      ),
    ]),
  ]);

  settings.forEach(s => rows.appendChild(buildRow(s)));

  const body = h('div', {}, [
    h('div', { style: 'background:rgba(166,140,109,.12);padding:12px;border-radius:8px;font-size:13px;margin-bottom:16px' }, [
      h('i', { class: 'fa-solid fa-circle-info', style: 'color:var(--brand-gold);margin-left:6px' }),
      h('span', {}, ['هذه الإعدادات تُطبَّق تلقائياً على كل طلب مشتريات جديد. لن يستطيع المستخدم تغيير المسؤولين عند الإنشاء.']),
    ]),
    rows,
  ]);

  const backdrop = openModal('إعدادات مسار المشتريات', body, {
    large: true,
    footer: [
      h('button', {
        class: 'btn btn-primary', 'data-testid': 'btn-save-settings',
        onClick: async () => {
          const nameEls = [...rows.querySelectorAll('.setting-name')];
          const userEls = [...rows.querySelectorAll('.setting-user')];
          const payload = nameEls.map((n, i) => ({
            step_number: Number(n.dataset.stepNumber),
            step_name: n.value.trim(),
            default_assigned_user_id: Number(userEls[i].value),
          }));
          try {
            await api.purchases.saveSettings(payload);
            toast('تم حفظ الإعدادات', 'success');
            backdrop.remove();
          } catch (err) { toast(err.message, 'error'); }
        },
      }, ['حفظ الإعدادات']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

// ---------------------------------------------------------------- CREATE
async function openCreateModal(root) {
  // Preview of the workflow that will be applied (only visible if user has EDIT perm)
  const canSeeSettings = can('purchases', 'edit');
  let settings = [];
  if (canSeeSettings) {
    try { settings = await api.purchases.settings(); } catch { settings = []; }
  }

  const itemsWrap = h('div', { id: 'items-rows' });
  const grandEl = h('strong', { id: 'grand-total', style: 'font-size:18px;color:var(--brand-bronze)' }, [fmtSar(0)]);

  const recalc = () => {
    let grand = 0;
    itemsWrap.querySelectorAll('.item-row').forEach(row => {
      const q = Number(row.querySelector('.it-qty').value) || 0;
      const p = Number(row.querySelector('.it-price').value) || 0;
      const t = q * p;
      row.querySelector('.it-total').textContent = fmtSar(t);
      grand += t;
    });
    grandEl.textContent = fmtSar(grand);
  };

  const buildItemRow = () => {
    const row = h('div', {
      class: 'item-row',
      style: 'display:grid;grid-template-columns:3fr 1fr 1fr 1.2fr 40px;gap:8px;align-items:center;margin-bottom:8px',
    }, [
      h('input', { class: 'it-name', placeholder: 'اسم / وصف الصنف', 'data-testid': 'item-name' }),
      h('input', {
        class: 'it-qty', type: 'number', min: '0', step: '0.001', value: '1',
        placeholder: 'الكمية', oninput: recalc,
      }),
      h('input', {
        class: 'it-price', type: 'number', min: '0', step: '0.01', value: '0',
        placeholder: 'سعر الوحدة', oninput: recalc,
      }),
      h('div', {
        class: 'it-total',
        style: 'padding:11px 12px;background:var(--off-white);border-radius:10px;text-align:center;font-weight:600;color:var(--brand-bronze);border:1.5px solid var(--neutral-200)',
      }, [fmtSar(0)]),
      h('button', {
        type: 'button', class: 'btn btn-ghost', style: 'color:#ef4444',
        onClick: () => { row.remove(); recalc(); },
      }, [h('i', { class: 'fa-solid fa-times' })]),
    ]);
    return row;
  };

  // Start with 2 empty rows
  itemsWrap.appendChild(buildItemRow());
  itemsWrap.appendChild(buildItemRow());

  const filesInput = h('input', {
    type: 'file', id: 'create-files', multiple: 'multiple', style: 'display:none',
    'data-testid': 'create-files-input',
  });
  const filesLabel = h('div', { class: 'text-muted', style: 'font-size:12px;margin-top:4px' }, ['لم يتم اختيار ملفات']);
  filesInput.addEventListener('change', () => {
    filesLabel.textContent = filesInput.files.length === 0
      ? 'لم يتم اختيار ملفات'
      : `${filesInput.files.length} ملف مختار`;
  });

  const body = h('form', { id: 'purchase-form' }, [
    h('div', { class: 'field' }, [
      h('label', {}, ['عنوان الطلب *']),
      h('input', { name: 'title', required: 'required', placeholder: 'مثلاً: شراء أجهزة كمبيوتر جديدة', 'data-testid': 'purchase-title' }),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['الوصف / الغرض']),
      h('textarea', { name: 'description', rows: 2, placeholder: 'الغرض من الشراء، الملاحظات...' }, ['']),
    ]),

    // Items table
    h('div', { class: 'mt-3' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px' }, [
        h('label', { style: 'font-weight:600;font-size:15px' }, ['📦 البنود / الأصناف']),
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-sm',
          onClick: () => { itemsWrap.appendChild(buildItemRow()); recalc(); },
          'data-testid': 'btn-add-item',
        }, [h('i', { class: 'fa-solid fa-plus' }), h('span', {}, ['إضافة بند'])]),
      ]),
      h('div', {
        style: 'display:grid;grid-template-columns:3fr 1fr 1fr 1.2fr 40px;gap:8px;padding:0 8px 8px;font-size:12px;color:var(--neutral-600);font-weight:600',
      }, [
        h('div', {}, ['الصنف']),
        h('div', {}, ['الكمية']),
        h('div', {}, ['سعر الوحدة']),
        h('div', { style: 'text-align:center' }, ['الإجمالي']),
        h('div', {}, ['']),
      ]),
      itemsWrap,
      h('div', {
        style: 'display:flex;justify-content:space-between;align-items:center;padding:14px 12px;background:linear-gradient(135deg, rgba(166,140,109,.12), rgba(143,121,97,.08));border-radius:12px;margin-top:8px',
      }, [
        h('span', { style: 'font-weight:600' }, ['🧾 المجموع الكلي']),
        grandEl,
      ]),
    ]),

    // Initial attachments
    h('div', { class: 'field mt-3' }, [
      h('label', { style: 'font-weight:600' }, ['📎 مرفقات مبدئية (فواتير، عروض أسعار، صور)']),
      h('div', { class: 'flex gap-2 items-center mt-2' }, [
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-sm',
          onClick: () => filesInput.click(),
        }, [h('i', { class: 'fa-solid fa-paperclip' }), h('span', {}, ['اختر ملفات'])]),
        filesLabel,
      ]),
      filesInput,
    ]),

    // Workflow preview — only visible to admins/managers with EDIT_FULL
    canSeeSettings && settings.length > 0 ? h('div', { class: 'mt-4', style: 'background:rgba(143,121,97,.05);padding:14px;border-radius:12px;border:1px solid var(--neutral-200)' }, [
      h('div', { style: 'font-weight:600;margin-bottom:10px;display:flex;align-items:center;gap:8px' }, [
        h('i', { class: 'fa-solid fa-route', style: 'color:var(--brand-bronze)' }),
        h('span', {}, ['مسار الاعتماد (مُعدّ مسبقاً)']),
      ]),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        settings.map(s => h('div', {
          style: 'flex:1;min-width:180px;padding:10px;background:white;border-radius:8px;border-right:3px solid var(--brand-bronze)',
        }, [
          h('div', { style: 'font-size:11px;color:var(--brand-bronze);font-weight:700' }, [`المرحلة ${s.step_number}`]),
          h('div', { style: 'font-weight:600;font-size:13px;margin:4px 0' }, [s.step_name]),
          h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [
            h('i', { class: 'fa-solid fa-user', style: 'margin-left:4px' }),
            h('span', {}, [s.default_assignee_name]),
          ]),
        ])),
      ),
    ]) : h('div', { style: 'background:rgba(143,121,97,.05);padding:12px;border-radius:8px;font-size:13px;color:var(--neutral-600);margin-top:16px' }, [
      h('i', { class: 'fa-solid fa-info-circle', style: 'color:var(--brand-bronze);margin-left:6px' }),
      h('span', {}, ['سيتم توجيه الطلب تلقائياً حسب مسار الاعتماد المُعدّ مسبقاً من قبل المسؤول.']),
    ]),
  ]);

  const backdrop = openModal('طلب مشتريات جديد', body, {
    large: true,
    footer: [
      h('button', {
        class: 'btn btn-primary', 'data-testid': 'btn-save-purchase',
        onClick: async () => {
          const form = document.getElementById('purchase-form');
          const title = form.querySelector('[name=title]').value.trim();
          const description = form.querySelector('[name=description]').value.trim();
          if (!title) return toast('العنوان مطلوب', 'error');

          const items = [];
          form.querySelectorAll('.item-row').forEach(row => {
            const name = row.querySelector('.it-name').value.trim();
            const qty  = Number(row.querySelector('.it-qty').value);
            const price = Number(row.querySelector('.it-price').value);
            if (name && qty > 0) items.push({ item_name: name, quantity: qty, unit_price: price });
          });
          if (items.length === 0) return toast('أضف بنداً واحداً على الأقل بكمية أكبر من صفر', 'error');

          const fd = new FormData();
          fd.append('title', title);
          fd.append('description', description);
          fd.append('items', JSON.stringify(items));
          for (const f of filesInput.files) fd.append('files[]', f);

          try {
            const out = await api.purchases.create(fd);
            toast(`تم إنشاء الطلب ${out.request_code} · الإجمالي ${fmtSar(out.grand_total)}`, 'success');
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
    ].filter(Boolean)),

    // Items table
    h('h4', { style: 'margin: 0 0 12px' }, ['📦 البنود المطلوبة']),
    buildItemsTable(p.items || [], p.grand_total),

    // Timeline
    h('h4', { style: 'margin: 24px 0 12px' }, ['📍 مراحل الطلب']),
    buildTimeline(p.steps),

    // Action box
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
                `${a.uploader_name} · ${(a.file_size / 1024).toFixed(1)} KB · ${a.step_name || 'مرفق مبدئي'} · ${fmtDateTime(a.created_at)}`,
              ]),
            ]),
          ]),
          h('a', {
            class: 'btn btn-secondary btn-sm', href: api.purchases.downloadUrl(a.id), target: '_blank',
          }, [h('i', { class: 'fa-solid fa-download' })]),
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

function buildItemsTable(items, grand) {
  if (!items || items.length === 0) {
    return h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لا توجد بنود'])]);
  }
  return h('div', {}, [
    h('div', { class: 'table-wrap' }, [
      h('table', { class: 'data', 'data-testid': 'items-table' }, [
        h('thead', {}, [h('tr', {}, [
          h('th', { style: 'width:40px' }, ['#']),
          h('th', {}, ['الصنف / الوصف']),
          h('th', { style: 'text-align:center' }, ['الكمية']),
          h('th', { style: 'text-align:center' }, ['سعر الوحدة']),
          h('th', { style: 'text-align:center' }, ['الإجمالي']),
        ])]),
        h('tbody', {}, items.map((it, i) => h('tr', {}, [
          h('td', {}, [String(i + 1)]),
          h('td', {}, [it.item_name]),
          h('td', { style: 'text-align:center' }, [String(Number(it.quantity))]),
          h('td', { style: 'text-align:center' }, [fmtSar(it.unit_price)]),
          h('td', { style: 'text-align:center;font-weight:600' }, [fmtSar(it.total_price)]),
        ]))),
      ]),
    ]),
    h('div', {
      style: 'display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:linear-gradient(135deg, rgba(166,140,109,.12), rgba(143,121,97,.08));border-radius:12px;margin-top:10px',
    }, [
      h('span', { style: 'font-weight:600' }, ['🧾 المجموع الكلي']),
      h('strong', { style: 'font-size:18px;color:var(--brand-bronze)' }, [fmtSar(grand)]),
    ]),
  ]);
}

function buildTimeline(steps) {
  return h('div', { class: 'purchase-timeline' },
    steps.map(s => h('div', {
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
  const filesInput = h('input', {
    type: 'file', id: 'purchase-files', multiple: 'multiple',
    'data-testid': 'purchase-files-input', style: 'display:none',
  });
  const filesLabel = h('div', { class: 'text-muted', style: 'font-size:12px;margin-top:4px' }, ['لم يتم اختيار ملفات']);
  filesInput.addEventListener('change', () => {
    filesLabel.textContent = filesInput.files.length === 0
      ? 'لم يتم اختيار ملفات'
      : `${filesInput.files.length} ملف مختار`;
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
      closeModal(); reload?.();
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
        h('div', { class: 'text-muted', style: 'font-size:12px' }, ['اختر إجراءً وأضف تعليقاً/مرفقات']),
      ]),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['تعليق / ملاحظات']),
      h('textarea', {
        id: 'purchase-comment', rows: 3, placeholder: 'أضف ملاحظاتك حول القرار...',
        'data-testid': 'purchase-comment',
      }, ['']),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['مرفقات (فواتير / إيصالات / صور)']),
      h('div', { class: 'flex gap-2 items-center' }, [
        h('button', {
          type: 'button', class: 'btn btn-secondary btn-sm',
          onClick: () => filesInput.click(),
        }, [h('i', { class: 'fa-solid fa-paperclip' }), h('span', {}, ['اختر ملفات'])]),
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
