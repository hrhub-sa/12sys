import { api, can } from '../api.js';
import { h, toast } from '../utils.js';

export async function renderImport(root) {
  root.innerHTML = '';
  const canEdit = can('import', 'edit');
  if (!canEdit) {
    root.appendChild(h('div', { class: 'empty' }, [
      h('i', { class: 'fa-solid fa-lock icon' }),
      h('h4', {}, ['ليس لديك صلاحية الوصول لهذه الوحدة']),
    ]));
    return;
  }

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['استيراد Excel']),
      h('p', {}, ['رفع بيانات الموظفين من ملف CSV أو XLSX دفعة واحدة']),
    ]),
  ]));

  const drop = h('div', { class: 'dropzone', 'data-testid': 'import-dropzone' }, [
    h('i', { class: 'fa-solid fa-cloud-arrow-up' }),
    h('div', { style: 'font-weight:600' }, ['اسحب الملف هنا أو اضغط للاختيار']),
    h('div', { class: 'text-muted', style: 'font-size:13px;margin-top:4px' }, ['CSV أو XLSX — الأعمدة المدعومة: الرقم الوظيفي، الاسم، الهاتف، القسم، الحالة، تواريخ الانتهاء ...']),
    h('input', { type: 'file', id: 'import-file', accept: '.csv,.xlsx', style: 'display:none' }),
  ]);
  root.appendChild(drop);

  const previewWrap = h('div', { class: 'mt-4', id: 'preview-wrap' });
  root.appendChild(previewWrap);

  const fileInput = document.getElementById('import-file');
  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', e => {
    e.preventDefault(); drop.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) handleFile(fileInput.files[0]); });

  async function handleFile(file) {
    previewWrap.innerHTML = '<div class="empty"><i class="fa-solid fa-spinner fa-spin icon"></i><h4>جاري القراءة...</h4></div>';
    try {
      const result = await api.import.preview(file);
      renderPreview(result);
    } catch (err) { toast(err.message, 'error'); previewWrap.innerHTML = ''; }
  }

  function renderPreview(result) {
    const valid = result.rows.filter(r => r._valid).length;
    const invalid = result.rows.length - valid;

    previewWrap.innerHTML = '';
    previewWrap.appendChild(h('div', { class: 'card' }, [
      h('div', { class: 'card-header' }, [
        h('h3', {}, ['معاينة البيانات']),
        h('div', { class: 'flex gap-2' }, [
          h('span', { class: 'badge badge-active' }, [`${valid} صالح`]),
          invalid > 0 && h('span', { class: 'badge badge-suspended' }, [`${invalid} مرفوض`]),
          h('button', { class: 'btn btn-primary', 'data-testid': 'btn-commit-import', onClick: commit }, [
            h('i', { class: 'fa-solid fa-database' }), h('span', {}, [`استيراد ${valid} صف`]),
          ]),
        ].filter(Boolean)),
      ]),
      h('div', { class: 'table-wrap', style: 'max-height:500px;overflow:auto' }, [
        h('table', { class: 'data' }, [
          h('thead', {}, [h('tr', {}, [
            h('th', {}, ['#']),
            ...result.columns.map(c => h('th', {}, [c])),
            h('th', {}, ['الحالة']),
          ])]),
          h('tbody', {}, result.rows.map((r, i) => h('tr', {
            style: r._valid ? '' : 'background:rgba(239,68,68,.05)',
          }, [
            h('td', {}, [String(i + 1)]),
            ...result.columns.map(c => h('td', {}, [r[c] || '—'])),
            h('td', {}, [r._valid
              ? h('span', { class: 'badge badge-active' }, ['✓ صالح'])
              : h('span', { class: 'badge badge-suspended' }, ['✕ بيانات ناقصة']),
            ]),
          ]))),
        ]),
      ]),
    ]));

    async function commit() {
      const rows = result.rows.filter(r => r._valid);
      if (!rows.length) return toast('لا توجد صفوف صالحة', 'error');
      try {
        const out = await api.import.commit(rows);
        toast(`تم استيراد ${out.inserted} صف · تخطي ${out.skipped}`, 'success');
        if (out.errors?.length) console.warn('أخطاء الاستيراد:', out.errors);
        previewWrap.innerHTML = '';
      } catch (err) { toast(err.message, 'error'); }
    }
  }
}
