import { api, can } from '../api.js';
import { h, toast, openModal, confirmDialog, fmtDate, fmtDateTime, daysBadge } from '../utils.js';

const DOC_LABEL = {
  ownership_deed: 'صك الملكية',
  housing_license: 'تصريح الإيواء',
  operation_contract: 'عقد التشغيل',
  other: 'أخرى',
};

export async function renderInvestors(root) {
  root.innerHTML = '';
  const canEdit = can('investors', 'edit');

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['عقود المستثمرين']),
      h('p', {}, ['إدارة عقود الوحدات مع المستثمرين، الوثائق الرسمية، وتواريخ الانتهاء']),
    ]),
    canEdit && h('button', { class: 'btn btn-primary', onClick: () => openModal_(null, root), 'data-testid': 'btn-add-investor' }, [
      h('i', { class: 'fa-solid fa-plus' }),
      h('span', {}, ['عقد جديد']),
    ]),
  ].filter(Boolean)));

  const toolbar = h('div', { class: 'toolbar' }, [
    h('input', { class: 'search', placeholder: '🔍 بحث بالاسم / الهوية / الوحدة...', id: 'inv-search', 'data-testid': 'search-investor' }),
  ]);
  root.appendChild(toolbar);

  const listWrap = h('div', { id: 'inv-list' });
  root.appendChild(listWrap);
  await loadList();

  document.getElementById('inv-search').addEventListener('input', debounce(loadList, 300));

  async function loadList() {
    const s = document.getElementById('inv-search').value;
    listWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i></div>';
    try {
      const rows = await api.investors.list(s);
      if (rows.length === 0) {
        listWrap.innerHTML = '';
        listWrap.appendChild(h('div', { class: 'empty' }, [
          h('i', { class: 'fa-solid fa-file-signature icon' }),
          h('h4', {}, ['لا توجد عقود']),
        ]));
        return;
      }
      const table = h('div', { class: 'table-wrap' }, [
        h('table', { class: 'data', 'data-testid': 'table-investors' }, [
          h('thead', {}, [h('tr', {}, [
            h('th', {}, ['#']),
            h('th', {}, ['اسم المستثمر']),
            h('th', {}, ['رقم الهوية']),
            h('th', {}, ['الوحدة']),
            h('th', {}, ['الإحداثيات']),
            h('th', {}, ['نهاية العقد']),
            h('th', {}, ['المتبقي']),
            h('th', {}, ['المرفقات']),
            h('th', {}, ['إجراءات']),
          ])]),
          h('tbody', {}, rows.map(r => rowOf(r, loadList))),
        ]),
      ]);
      listWrap.innerHTML = ''; listWrap.appendChild(table);
    } catch (err) { toast(err.message, 'error'); }
  }
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

function rowOf(r, reload) {
  const canEdit = can('investors', 'edit');
  const docTypes = ['ownership_deed','housing_license','operation_contract'];
  return h('tr', {}, [
    h('td', {}, [String(r.id)]),
    h('td', {}, [h('strong', {}, [r.investor_name])]),
    h('td', {}, [r.national_id || '—']),
    h('td', {}, [h('div', {}, [
      h('div', { style: 'font-weight:500' }, [r.unit_name]),
      r.unit_details ? h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [r.unit_details]) : null,
    ].filter(Boolean))]),
    h('td', {}, [
      r.latitude && r.longitude
        ? h('span', { style: 'font-family: monospace; font-size: 12px' }, [`${Number(r.latitude).toFixed(4)}, ${Number(r.longitude).toFixed(4)}`])
        : h('span', { class: 'text-muted' }, ['—'])
    ]),
    h('td', {}, [r.contract_end_date ? fmtDate(r.contract_end_date) : '—']),
    h('td', { html: r.contract_end_date ? daysBadge(r.days_to_expiry) : '<span class="text-muted">—</span>' }),
    h('td', {}, [
      h('div', { class: 'doc-badges' }, docTypes.map(t => {
        const attId = r[`doc_${t}`];
        const uploaded = !!attId;
        return h('div', {
          class: `doc-badge ${uploaded ? 'uploaded' : 'missing'}`,
          title: DOC_LABEL[t] + (uploaded ? ' — رفع مسبقاً' : ' — غير مرفوع'),
          'data-testid': `doc-badge-${t}-${r.id}`,
          onClick: () => openDocDrawer(r.id, t, reload),
        }, [h('i', { class: 'fa-solid fa-file-lines' })]);
      })),
    ]),
    h('td', {}, [
      h('div', { class: 'row-actions' }, [
        h('button', { class: 'btn btn-ghost btn-sm', title: 'عرض', onClick: () => openView(r.id), 'data-testid': `view-inv-${r.id}` }, [h('i', { class: 'fa-solid fa-eye' })]),
        canEdit && h('button', { class: 'btn btn-ghost btn-sm', title: 'تعديل', onClick: () => openModal_(r, null, reload), 'data-testid': `edit-inv-${r.id}` }, [h('i', { class: 'fa-solid fa-pen' })]),
        canEdit && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', title: 'حذف', onClick: async () => {
          if (await confirmDialog(`حذف عقد ${r.investor_name}؟`, { danger: true })) {
            try { await api.investors.delete(r.id); toast('تم الحذف', 'success'); reload(); }
            catch (err) { toast(err.message, 'error'); }
          }
        }, 'data-testid': `del-inv-${r.id}` }, [h('i', { class: 'fa-solid fa-trash' })]),
      ].filter(Boolean)),
    ]),
  ]);
}

function openModal_(existing, root, reload) {
  const b = h('form', { id: 'inv-form' }, [
    h('div', { class: 'grid-2' }, [
      field('اسم المستثمر *', 'investor_name', existing?.investor_name, 'text', true),
      field('رقم الهوية', 'national_id', existing?.national_id),
      field('الهاتف', 'phone', existing?.phone),
      field('اسم الوحدة *', 'unit_name', existing?.unit_name, 'text', true),
      field('خط العرض (Latitude)', 'latitude', existing?.latitude, 'number'),
      field('خط الطول (Longitude)', 'longitude', existing?.longitude, 'number'),
      field('بداية العقد', 'contract_start_date', existing?.contract_start_date, 'date'),
      field('نهاية العقد', 'contract_end_date', existing?.contract_end_date, 'date'),
    ]),
    h('div', { class: 'field' }, [
      h('label', {}, ['تفاصيل الوحدة']),
      h('textarea', { name: 'unit_details', rows: 3 }, [existing?.unit_details || '']),
    ]),
  ]);
  const backdrop = openModal(existing ? 'تعديل عقد مستثمر' : 'عقد جديد', b, {
    large: true,
    footer: [
      h('button', { class: 'btn btn-primary', 'data-testid': 'btn-save-investor', onClick: async () => {
        const fd = new FormData(document.getElementById('inv-form'));
        const data = Object.fromEntries(fd.entries());
        if (existing?.id) data.id = existing.id;
        try {
          const out = await api.investors.save(data);
          toast('تم الحفظ', 'success');
          backdrop.remove();
          if (reload) reload(); else location.hash = '#/investors';
          // After creation, prompt for documents
          if (!existing) setTimeout(() => openDocDrawer(out.id, 'ownership_deed', () => location.reload()), 300);
        } catch (err) { toast(err.message, 'error'); }
      } }, ['حفظ']),
      h('button', { class: 'btn btn-secondary', onClick: () => backdrop.remove() }, ['إلغاء']),
    ],
  });
}

function field(label, name, value, type = 'text', required = false) {
  return h('div', { class: 'field' }, [
    h('label', {}, [label]),
    h('input', { type, name, value: value ?? '', required: required ? 'required' : null, step: type === 'number' ? 'any' : null }),
  ]);
}

async function openView(id) {
  const c = await api.investors.get(id);
  const body = h('div', {}, [
    h('div', { style: 'display:flex;justify-content:space-between;align-items:start;padding-bottom:14px;border-bottom:1px solid var(--neutral-100);margin-bottom:16px' }, [
      h('div', {}, [
        h('div', { style: 'font-size:20px;font-weight:600' }, [c.investor_name]),
        h('div', { class: 'text-muted', style: 'font-size:13px' }, [c.national_id || '—']),
      ]),
      c.contract_end_date && h('div', { html: daysBadge(c.days_to_expiry) }),
    ].filter(Boolean)),
    h('div', { class: 'grid-2' }, [
      infoRow('الوحدة', c.unit_name),
      infoRow('الهاتف', c.phone),
      infoRow('بداية العقد', c.contract_start_date ? fmtDate(c.contract_start_date) : '—'),
      infoRow('نهاية العقد', c.contract_end_date ? fmtDate(c.contract_end_date) : '—'),
      c.latitude && c.longitude ? infoRow('الإحداثيات', `${c.latitude}, ${c.longitude}`) : null,
    ].filter(Boolean)),
    c.unit_details ? h('div', { style: 'padding:12px;background:var(--off-white);border-radius:8px;margin-top:12px' }, [c.unit_details]) : null,
    h('h4', { style: 'margin: 20px 0 12px' }, ['📎 الوثائق']),
    (c.attachments && c.attachments.length > 0)
      ? h('div', {}, c.attachments.map(a => h('div', { class: 'doc-item' }, [
          h('div', { class: 'doc-info' }, [
            h('div', { class: 'doc-icon' }, [h('i', { class: 'fa-solid fa-file-lines' })]),
            h('div', {}, [
              h('div', { style: 'font-weight:500' }, [DOC_LABEL[a.doc_type] + ' — ' + a.file_name]),
              h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${(a.file_size/1024).toFixed(1)} KB · ${fmtDateTime(a.uploaded_at)}`]),
            ]),
          ]),
          h('a', { class: 'btn btn-secondary btn-sm', href: api.investors.downloadUrl(a.id), target: '_blank' }, [h('i', { class: 'fa-solid fa-download' })]),
        ])))
      : h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لا توجد وثائق'])]),
  ].filter(Boolean));
  openModal(`عقد المستثمر: ${c.investor_name}`, body, { large: true });
}

function infoRow(l, v) {
  return h('div', { style: 'padding:8px 0' }, [
    h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [l]),
    h('div', { style: 'font-weight:500' }, [v || '—']),
  ]);
}

async function openDocDrawer(cid, docType, reload) {
  const c = await api.investors.get(cid);
  const existing = c.attachments.filter(a => a.doc_type === docType);
  const canEdit = can('investors', 'edit');

  const listEl = h('div', {});
  const renderList = () => {
    listEl.innerHTML = '';
    if (existing.length === 0) {
      listEl.appendChild(h('div', { class: 'empty', style: 'padding:20px' }, [h('h4', {}, ['لم يتم رفع أي ملف بعد'])]));
      return;
    }
    existing.forEach(a => listEl.appendChild(h('div', { class: 'doc-item' }, [
      h('div', { class: 'doc-info' }, [
        h('div', { class: 'doc-icon' }, [h('i', { class: 'fa-solid fa-file-lines' })]),
        h('div', {}, [
          h('div', { style: 'font-weight:500' }, [a.file_name]),
          h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${(a.file_size/1024).toFixed(1)} KB · ${fmtDateTime(a.uploaded_at)}`]),
        ]),
      ]),
      h('div', { class: 'flex gap-2' }, [
        h('a', { class: 'btn btn-secondary btn-sm', href: api.investors.downloadUrl(a.id), target: '_blank', 'data-testid': `dl-inv-doc-${a.id}` }, [
          h('i', { class: 'fa-solid fa-download' }),
        ]),
        canEdit && h('button', { class: 'btn btn-ghost btn-sm', style: 'color:#ef4444', onClick: async () => {
          if (await confirmDialog('حذف هذا الملف؟', { danger: true })) {
            await api.investors.deleteDoc(a.id); toast('تم الحذف', 'success'); backdrop.remove(); reload?.();
          }
        } }, [h('i', { class: 'fa-solid fa-trash' })]),
      ].filter(Boolean)),
    ])));
  };
  renderList();

  const body = h('div', {}, [
    h('h4', { style: 'margin:0 0 12px' }, [DOC_LABEL[docType]]),
    listEl,
    canEdit && h('div', { class: 'mt-3' }, [
      h('div', { class: 'field' }, [
        h('label', {}, ['رفع ملف جديد']),
        h('input', { type: 'file', id: 'inv-file-input', 'data-testid': 'inv-doc-file' }),
      ]),
      h('button', { class: 'btn btn-primary btn-sm', 'data-testid': 'btn-upload-inv-doc', onClick: async () => {
        const f = document.getElementById('inv-file-input').files[0];
        if (!f) return toast('اختر ملفاً', 'error');
        try {
          await api.investors.uploadDoc(cid, docType, f);
          toast('تم الرفع', 'success'); backdrop.remove(); reload?.();
        } catch (err) { toast(err.message, 'error'); }
      } }, [h('i', { class: 'fa-solid fa-upload' }), h('span', {}, ['رفع'])]),
    ]),
  ].filter(Boolean));
  const backdrop = openModal(`مستند: ${DOC_LABEL[docType]}`, body);
}
