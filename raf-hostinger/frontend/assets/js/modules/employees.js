import { api, can } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDate, daysBadge, STATUS_LABEL, DOC_TYPE_LABEL } from '../utils.js';

let departments = [];

export async function renderEmployees(root) {
  departments = await api.departments.list().catch(() => []);
  root.innerHTML = '';

  const canEdit = can('employees', 'edit');

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['الموارد البشرية']),
      h('p', {}, ['إدارة سجلات الموظفين والوثائق والصلاحيات']),
    ]),
    h('div', { class: 'flex gap-2' }, [
      canEdit && h('a', { class: 'btn btn-secondary', href: '#/import', 'data-testid': 'btn-import-nav' }, [
        h('i', { class: 'fa-solid fa-file-import' }),
        h('span', {}, ['استيراد Excel']),
      ]),
      canEdit && h('button', { class: 'btn btn-primary', onClick: () => openEmployeeModal(null, root), 'data-testid': 'btn-add-employee' }, [
        h('i', { class: 'fa-solid fa-plus' }),
        h('span', {}, ['إضافة موظف']),
      ]),
    ].filter(Boolean)),
  ]));

  const toolbar = h('div', { class: 'toolbar' }, [
    h('input', { class: 'search', placeholder: '🔍 بحث بالاسم / الرقم الوظيفي / الهاتف...', id: 'emp-search', 'data-testid': 'search-employee' }),
    h('select', { id: 'emp-status', 'data-testid': 'filter-status' }, [
      h('option', { value: '' }, ['كل الحالات']),
      ...Object.entries(STATUS_LABEL).map(([k, v]) => h('option', { value: k }, [v])),
    ]),
    h('select', { id: 'emp-dept', 'data-testid': 'filter-dept' }, [
      h('option', { value: '' }, ['كل الأقسام']),
      ...departments.map(d => h('option', { value: d.id }, [d.name_ar])),
    ]),
  ]);
  root.appendChild(toolbar);

  const listWrap = h('div', { id: 'emp-list' });
  root.appendChild(listWrap);
  await loadList();

  ['emp-search','emp-status','emp-dept'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('input', debounce(loadList, 300));
    el.addEventListener('change', loadList);
  });

  async function loadList() {
    const params = {
      search: document.getElementById('emp-search').value,
      status: document.getElementById('emp-status').value,
      dept:   document.getElementById('emp-dept').value,
    };
    listWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i></div>';
    try {
      const rows = await api.employees.list(params);
      if (rows.length === 0) {
        listWrap.innerHTML = '';
        listWrap.appendChild(h('div', { class: 'empty' }, [
          h('i', { class: 'fa-solid fa-users icon' }),
          h('h4', {}, ['لا يوجد موظفون']),
        ]));
        return;
      }
      const table = h('div', { class: 'table-wrap' }, [
        h('table', { class: 'data', 'data-testid': 'table-employees' }, [
          h('thead', {}, [h('tr', {}, [
            h('th', {}, ['الرقم الوظيفي']),
            h('th', {}, ['الاسم']),
            h('th', {}, ['المسمى الوظيفي']),
            h('th', {}, ['القسم']),
            h('th', {}, ['الهاتف']),
            h('th', {}, ['الحالة']),
            h('th', {}, ['انتهاء الهوية']),
            h('th', {}, ['انتهاء العقد']),
            h('th', {}, ['المرفقات']),
            h('th', {}, ['إجراءات']),
          ])]),
          h('tbody', {}, rows.map(e => h('tr', {}, [
            h('td', {}, [h('strong', {}, [e.employee_code])]),
            h('td', {}, [e.full_name]),
            h('td', {}, [e.job_title || '—']),
            h('td', {}, [e.department_name || '—']),
            h('td', {}, [e.phone || '—']),
            h('td', { html: `<span class="badge badge-${e.status}">${STATUS_LABEL[e.status]}</span>` }),
            h('td', { html: e.id_expiry ? daysBadge(e.days_id) : '<span class="text-muted">—</span>' }),
            h('td', { html: e.contract_end ? daysBadge(e.days_contract) : '<span class="text-muted">—</span>' }),
            h('td', {}, [
              h('div', { class: 'doc-badges' }, [
                docBadgeOf(e, 'id_copy', 'صورة الهوية', 'fa-id-card'),
                docBadgeOf(e, 'passport', 'جواز السفر', 'fa-passport'),
                docBadgeOf(e, 'national_address', 'التأمين الصحي', 'fa-shield-heart'),
                docBadgeOf(e, 'contract', 'العقد', 'fa-file-contract'),
              ]),
            ]),
            h('td', {}, [
              h('div', { class: 'row-actions' }, [
                h('button', { class: 'btn btn-ghost btn-sm', title: 'عرض', onClick: () => openEmployeeView(e.id), 'data-testid': `view-emp-${e.id}` }, [h('i', { class: 'fa-solid fa-eye' })]),
                canEdit && h('button', { class: 'btn btn-ghost btn-sm', title: 'تعديل', onClick: () => openEmployeeModal(e, root), 'data-testid': `edit-emp-${e.id}` }, [h('i', { class: 'fa-solid fa-pen' })]),
                canEdit && h('button', { class: 'btn btn-ghost btn-sm', title: 'حذف', style: 'color:#ef4444', onClick: async () => {
                  if (await confirmDialog(`حذف الموظف ${e.full_name}؟`, { danger: true })) {
                    try { await api.employees.delete(e.id); toast('تم الحذف', 'success'); loadList(); }
                    catch (err) { toast(err.message, 'error'); }
                  }
                }, 'data-testid': `del-emp-${e.id}` }, [h('i', { class: 'fa-solid fa-trash' })]),
              ].filter(Boolean)),
            ]),
          ]))),
        ]),
      ]);
      listWrap.innerHTML = ''; listWrap.appendChild(table);
    } catch (err) { toast(err.message, 'error'); }
  }
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function docBadgeOf(emp, docType, label, iconClass) {
  const attId = emp[`doc_${docType}`];
  const uploaded = !!attId;
  return h('div', {
    class: `doc-badge ${uploaded ? 'uploaded' : 'missing'}`,
    title: label + (uploaded ? ' — مرفوع' : ' — غير مرفوع'),
    'data-testid': `emp-doc-${docType}-${emp.id}`,
    onClick: (e) => { e.stopPropagation(); openEmpDocDrawer(emp.id, docType, label); },
  }, [h('i', { class: `fa-solid ${iconClass}` })]);
}

async function openEmpDocDrawer(empId, docType, label) {
  const docs = await api.employees.docs(empId);
  const filtered = docs.filter(d => d.doc_type === docType);
  const canEdit = can('employees', 'edit');

  const listEl = h('div', {});
  const renderList = () => {
    listEl.innerHTML = '';
    if (filtered.length === 0) {
      listEl.appendChild(h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لم يتم رفع أي ملف بعد'])]));
      return;
    }
    filtered.forEach(a => listEl.appendChild(h('div', { class: 'doc-item' }, [
      h('div', { class: 'doc-info' }, [
        h('div', { class: 'doc-icon' }, [h('i', { class: 'fa-solid fa-file-lines' })]),
        h('div', {}, [
          h('div', { style: 'font-weight:500' }, [a.file_name]),
          h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${(a.file_size/1024).toFixed(1)} KB · ${fmtDate(a.created_at)}`]),
        ]),
      ]),
      h('div', { class: 'flex gap-2' }, [
        h('a', { class: 'btn btn-secondary btn-sm', href: api.employees.docUrl(a.id), target: '_blank', 'data-testid': `dl-emp-doc-${a.id}` }, [
          h('i', { class: 'fa-solid fa-download' }), h('span', {}, ['عرض']),
        ]),
        canEdit && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async () => {
          if (await confirmDialog('حذف هذا الملف؟', { danger: true })) {
            await api.employees.deleteDoc(a.id);
            toast('تم الحذف', 'success');
            backdrop.remove();
            location.reload();
          }
        } }, [h('i', { class: 'fa-solid fa-trash' })]),
      ].filter(Boolean)),
    ])));
  };
  renderList();

  const body = h('div', {}, [
    listEl,
    canEdit && h('div', { class: 'mt-3' }, [
      h('div', { class: 'field' }, [
        h('label', {}, ['رفع ملف جديد']),
        h('input', { type: 'file', id: 'emp-file-input', 'data-testid': 'emp-doc-file' }),
      ]),
      h('button', { class: 'btn btn-primary btn-sm', 'data-testid': 'btn-upload-emp-doc', onClick: async () => {
        const f = document.getElementById('emp-file-input').files[0];
        if (!f) return toast('اختر ملفاً', 'error');
        try {
          await api.employees.uploadDoc(empId, docType, f);
          toast('تم الرفع', 'success');
          backdrop.remove();
          location.reload();
        } catch (err) { toast(err.message, 'error'); }
      } }, [h('i', { class: 'fa-solid fa-upload' }), h('span', {}, ['رفع'])]),
    ]),
  ].filter(Boolean));
  const backdrop = openModal(`مستند: ${label}`, body);
}

function openEmployeeModal(existing, parentRoot) {
  const e = existing || {};
  const form = h('form', { id: 'emp-form' }, [
    h('div', { class: 'tabs' }, [
      h('div', { class: 'tab active', dataset: { tab: 'basic' }, onClick: switchTab }, ['البيانات الأساسية']),
      h('div', { class: 'tab', dataset: { tab: 'dates' }, onClick: switchTab }, ['التواريخ والانتهاءات']),
      h('div', { class: 'tab', dataset: { tab: 'bank' }, onClick: switchTab }, ['البنكية والمالية']),
    ]),

    h('div', { class: 'tab-content', dataset: { tab: 'basic' } }, [
      h('div', { class: 'grid-2' }, [
        field('الرقم الوظيفي *', 'employee_code', e.employee_code),
        field('الاسم الكامل *', 'full_name', e.full_name),
        field('رقم الهوية', 'national_id', e.national_id),
        field('رقم الجواز', 'passport_no', e.passport_no),
        field('الجنسية', 'nationality', e.nationality),
        field('الجوال', 'phone', e.phone),
        field('البريد الإلكتروني', 'email', e.email, 'email'),
        field('المسمى الوظيفي', 'job_title', e.job_title),
        selectField('القسم', 'department_id', e.department_id, [{value:'',label:'—'}, ...departments.map(d => ({value:d.id, label:d.name_ar}))]),
        selectField('الحالة', 'status', e.status || 'active', Object.entries(STATUS_LABEL).map(([k,v]) => ({value:k,label:v}))),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['ملاحظات']),
        h('textarea', { name: 'notes', rows: 3 }, [e.notes || '']),
      ]),
    ]),

    h('div', { class: 'tab-content hidden', dataset: { tab: 'dates' } }, [
      h('div', { class: 'grid-2' }, [
        field('تاريخ التعيين', 'hire_date', e.hire_date, 'date'),
        field('انتهاء الهوية', 'id_expiry', e.id_expiry, 'date'),
        field('انتهاء الجواز', 'passport_expiry', e.passport_expiry, 'date'),
        field('انتهاء التأمين', 'insurance_expiry', e.insurance_expiry, 'date'),
        field('بداية العقد', 'contract_start', e.contract_start, 'date'),
        field('نهاية العقد', 'contract_end', e.contract_end, 'date'),
        field('نهاية فترة التجربة', 'probation_end', e.probation_end, 'date'),
        field('نهاية فترة الإشعار', 'notice_end', e.notice_end, 'date'),
      ]),
    ]),

    h('div', { class: 'tab-content hidden', dataset: { tab: 'bank' } }, [
      h('div', { class: 'grid-2' }, [
        field('البنك', 'bank_name', e.bank_name),
        field('رقم الحساب', 'bank_account', e.bank_account),
        field('الآيبان (IBAN)', 'iban', e.iban),
        field('الراتب', 'salary', e.salary, 'number'),
      ]),
      h('div', { class: 'field' }, [
        h('label', {}, ['العنوان الوطني']),
        h('textarea', { name: 'national_address', rows: 2 }, [e.national_address || '']),
      ]),
    ]),
  ]);

  const backdrop = openModal(existing ? 'تعديل بيانات موظف' : 'إضافة موظف جديد', form, {
    large: true,
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-employee', onClick: submit }, ['حفظ']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });

  function switchTab(ev) {
    const which = ev.currentTarget.dataset.tab;
    form.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === which));
    form.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('hidden', c.dataset.tab !== which));
  }

  async function submit() {
    const fd = new FormData(form);
    const data = Object.fromEntries(fd.entries());
    if (existing?.id) data.id = existing.id;
    try {
      await api.employees.save(data);
      toast('تم الحفظ بنجاح', 'success');
      backdrop.remove();
      // Reload list
      const listRoot = document.getElementById('route-content');
      if (listRoot) renderEmployees(listRoot);
    } catch (err) { toast(err.message, 'error'); }
  }
}

function field(label, name, value, type = 'text') {
  return h('div', { class: 'field' }, [
    h('label', {}, [label]),
    h('input', { type, name, value: value ?? '' }),
  ]);
}
function selectField(label, name, value, options) {
  return h('div', { class: 'field' }, [
    h('label', {}, [label]),
    h('select', { name },
      options.map(o => h('option', { value: o.value, selected: String(value) === String(o.value) ? 'selected' : null }, [o.label])),
    ),
  ]);
}

async function openEmployeeView(id) {
  try {
    const e = await api.employees.get(id);
    const canEdit = can('employees', 'edit');

    const expiryRow = (label, dateVal, days) => h('div', { class: 'expiry-item' }, [
      h('div', { class: 'lbl' }, [label + (dateVal ? ` · ${fmtDate(dateVal)}` : '')]),
      h('div', { html: dateVal ? daysBadge(days) : '<span class="text-muted">لم يُحدد</span>' }),
    ]);

    const docsList = h('div', { id: 'docs-list' });
    renderDocs(docsList, e.documents || []);

    const body = h('div', {}, [
      // Profile header
      h('div', { style: 'display:flex;align-items:center;gap:16px;padding-bottom:16px;border-bottom:1px solid var(--neutral-100);margin-bottom:16px' }, [
        h('div', { style: 'width:64px;height:64px;border-radius:50%;background:linear-gradient(135deg, var(--brand-gold), var(--brand-bronze));color:white;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:600' }, [e.full_name?.slice(0,1) || 'م']),
        h('div', { style: 'flex:1' }, [
          h('div', { style: 'font-size:20px;font-weight:600' }, [e.full_name]),
          h('div', { class: 'text-muted' }, [`${e.job_title || ''} · ${e.department_name || ''}`]),
          h('div', { style: 'margin-top:6px' }, [
            h('span', { class: `badge badge-${e.status}` }, [STATUS_LABEL[e.status]]),
          ]),
        ]),
      ]),

      h('div', { class: 'grid-2' }, [
        infoRow('الرقم الوظيفي', e.employee_code),
        infoRow('رقم الهوية', e.national_id),
        infoRow('رقم الجواز', e.passport_no),
        infoRow('الجنسية', e.nationality),
        infoRow('الهاتف', e.phone),
        infoRow('البريد', e.email),
        infoRow('تاريخ التعيين', fmtDate(e.hire_date)),
        infoRow('الراتب', e.salary ? `${Number(e.salary).toLocaleString('ar-SA')} ر.س` : '—'),
      ]),

      h('h3', { style: 'margin: 20px 0 12px; font-size: 16px' }, ['⏱️ التواريخ والانتهاءات']),
      expiryRow('انتهاء الهوية', e.id_expiry, e.days_id),
      expiryRow('انتهاء الجواز', e.passport_expiry, e.days_passport),
      expiryRow('انتهاء التأمين', e.insurance_expiry, e.days_insurance),
      expiryRow('انتهاء العقد', e.contract_end, e.days_contract),
      expiryRow('نهاية فترة التجربة', e.probation_end, e.days_probation),
      expiryRow('نهاية فترة الإشعار', e.notice_end, e.days_notice),

      h('h3', { style: 'margin: 20px 0 12px; font-size: 16px; display:flex; justify-content:space-between; align-items:center' }, [
        h('span', {}, ['📎 المرفقات']),
        canEdit && h('button', { class: 'btn btn-primary btn-sm', onClick: () => uploadDoc(e.id, docsList), 'data-testid': 'btn-upload-doc' }, [
          h('i', { class: 'fa-solid fa-upload' }), h('span', {}, ['رفع ملف']),
        ]),
      ].filter(Boolean)),
      docsList,
    ]);
    openModal(`ملف الموظف: ${e.full_name}`, body, { large: true });
  } catch (err) { toast(err.message, 'error'); }
}

function infoRow(label, value) {
  return h('div', { style: 'padding:8px 0' }, [
    h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [label]),
    h('div', { style: 'font-weight:500' }, [value || '—']),
  ]);
}

function renderDocs(root, docs) {
  root.innerHTML = '';
  if (docs.length === 0) {
    root.appendChild(h('div', { class: 'empty', style: 'padding:20px' }, [
      h('h4', {}, ['لا توجد مرفقات']),
    ]));
    return;
  }
  docs.forEach(d => {
    const item = h('div', { class: 'doc-item' }, [
      h('div', { class: 'doc-info' }, [
        h('div', { class: 'doc-icon' }, [h('i', { class: 'fa-solid fa-file-lines' })]),
        h('div', {}, [
          h('div', { style: 'font-weight:500' }, [DOC_TYPE_LABEL[d.doc_type] || d.doc_type]),
          h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${d.file_name} · ${(d.file_size/1024).toFixed(1)} KB`]),
        ]),
      ]),
      h('div', { class: 'flex gap-2' }, [
        h('a', { class: 'btn btn-secondary btn-sm', href: api.employees.docUrl(d.id), target: '_blank' }, [
          h('i', { class: 'fa-solid fa-download' }),
        ]),
        can('employees', 'edit') && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async () => {
          if (await confirmDialog('حذف هذا الملف؟', { danger: true })) {
            await api.employees.deleteDoc(d.id);
            toast('تم الحذف', 'success');
            item.remove();
          }
        } }, [h('i', { class: 'fa-solid fa-trash' })]),
      ].filter(Boolean)),
    ]);
    root.appendChild(item);
  });
}

function uploadDoc(empId, docsList) {
  const body = h('div', {}, [
    h('div', { class: 'field' }, [
      h('label', {}, ['نوع الملف']),
      h('select', { id: 'doc-type' }, Object.entries(DOC_TYPE_LABEL).map(([k,v]) => h('option', { value: k }, [v]))),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['الملف']),
      h('input', { type: 'file', id: 'doc-file', 'data-testid': 'input-doc-file' }),
    ]),
  ]);
  const backdrop = openModal('رفع مرفق', body, {
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-doc', onClick: async () => {
        const t = document.getElementById('doc-type').value;
        const f = document.getElementById('doc-file').files[0];
        if (!f) return toast('اختر ملفاً', 'error');
        try {
          await api.employees.uploadDoc(empId, t, f);
          toast('تم رفع الملف', 'success');
          const docs = await api.employees.docs(empId);
          renderDocs(docsList, docs);
          backdrop.remove();
        } catch (err) { toast(err.message, 'error'); }
      }}, ['رفع']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}
