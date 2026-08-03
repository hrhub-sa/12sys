import { api } from '../api.js';
import { h, fmtDateTime, daysBadge, STATUS_LABEL, TASK_STATUS_LABEL } from '../utils.js';

export async function renderDashboard(root) {
  const data = await api.dashboard();
  const c = data.counts;

  root.innerHTML = '';

  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['لوحة التحكم']),
      h('p', {}, ['نظرة شاملة على أداء الشركة وعمليات اليوم']),
    ]),
  ]));

  const kpis = [
    { label: 'إجمالي الموظفين', value: c.employees_total, icon: 'fa-users' },
    { label: 'على رأس العمل', value: c.employees_active, icon: 'fa-user-check', cls: 'accent-green' },
    { label: 'في إجازة', value: c.employees_leave, icon: 'fa-plane-departure', cls: 'accent-amber' },
    { label: 'مهام جارية', value: c.tasks_pending, icon: 'fa-list-check' },
    { label: 'مهام تنتظر قراري', value: c.my_pending_approvals, icon: 'fa-hourglass-half', cls: 'accent-red' },
    { label: 'الأقسام', value: c.departments, icon: 'fa-building' },
  ];

  root.appendChild(h('div', { class: 'kpi-grid' },
    kpis.map(k => h('div', { class: 'kpi-card ' + (k.cls || '') , 'data-testid': `kpi-${k.icon}` }, [
      h('div', { class: 'label' }, [k.label]),
      h('div', { class: 'value' }, [String(k.value ?? 0)]),
      h('div', { class: 'icon' }, [h('i', { class: `fa-solid ${k.icon}` })]),
    ])),
  ));

  // Layout: 2/3 charts + 1/3 recent
  const twoCol = h('div', { style: 'display:grid; grid-template-columns: 2fr 1fr; gap:20px; align-items:start' }, [
    h('div', {}, [
      // Tasks chart
      h('div', { class: 'card' }, [
        h('div', { class: 'card-header' }, [h('h3', {}, ['المهام حسب الحالة'])]),
        buildBarChart(data.tasks_by_status, r => TASK_STATUS_LABEL[r.status] || r.status),
      ]),
      // Emp by dept chart
      h('div', { class: 'card' }, [
        h('div', { class: 'card-header' }, [h('h3', {}, ['الموظفون حسب القسم'])]),
        buildBarChart(data.emp_by_dept, r => r.name),
      ]),
      // Expiring documents
      h('div', { class: 'card' }, [
        h('div', { class: 'card-header' }, [
          h('h3', {}, ['وثائق تنتهي قريباً (خلال 30 يوماً)']),
          h('a', { href: '#/employees', class: 'btn btn-ghost btn-sm' }, ['عرض الكل ←']),
        ]),
        data.expiring.length === 0
          ? h('div', { class: 'empty' }, [
              h('i', { class: 'fa-solid fa-shield-check icon' }),
              h('h4', {}, ['كل الوثائق سارية 👍']),
            ])
          : buildExpiringTable(data.expiring),
      ]),
    ]),
    h('div', {}, [
      h('div', { class: 'card' }, [
        h('div', { class: 'card-header' }, [h('h3', {}, ['آخر النشاطات'])]),
        data.activities.length === 0
          ? h('div', { class: 'empty' }, [h('h4', {}, ['لا يوجد نشاط']) ])
          : h('div', {}, data.activities.slice(0, 12).map(a =>
              h('div', { style: 'display:flex; gap:10px; padding:10px 0; border-bottom:1px solid var(--neutral-100)' }, [
                h('div', { style: 'width:32px;height:32px;border-radius:50%;background:rgba(143,121,97,.12);color:var(--brand-bronze);display:flex;align-items:center;justify-content:center;flex-shrink:0' }, [
                  h('i', { class: 'fa-solid fa-bolt' }),
                ]),
                h('div', { style: 'flex:1;min-width:0' }, [
                  h('div', { style: 'font-size:13px;font-weight:500' }, [a.description || a.action]),
                  h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [`${a.user_name || 'النظام'} · ${fmtDateTime(a.created_at)}`]),
                ]),
              ]),
            )),
      ]),
    ]),
  ]);
  root.appendChild(twoCol);
}

function buildBarChart(rows, labelFn) {
  if (!rows || rows.length === 0) return h('div', { class: 'empty' }, [h('h4', {}, ['لا توجد بيانات'])]);
  const max = Math.max(1, ...rows.map(r => Number(r.c || 0)));
  return h('div', { class: 'chart-bar' },
    rows.map(r => h('div', { class: 'chart-bar-item' }, [
      h('div', { class: 'val' }, [String(r.c)]),
      h('div', { class: 'bar', style: `height:${(Number(r.c || 0) / max) * 100}%` }),
      h('div', { class: 'lbl' }, [labelFn(r)]),
    ]))
  );
}

function buildExpiringTable(rows) {
  const wrap = h('div', { class: 'table-wrap' });
  const table = h('table', { class: 'data' }, [
    h('thead', {}, [h('tr', {}, [
      h('th', {}, ['الموظف']), h('th', {}, ['الهوية']), h('th', {}, ['الجواز']),
      h('th', {}, ['التأمين']), h('th', {}, ['العقد']),
    ])]),
    h('tbody', {}, rows.slice(0, 8).map(e => h('tr', {}, [
      h('td', {}, [h('strong', {}, [e.full_name]), h('div', { style: 'font-size:11px;color:var(--neutral-600)' }, [e.employee_code])]),
      h('td', { html: e.id_expiry ? daysBadge(daysLeft(e.id_expiry)) : '<span class="text-muted">—</span>' }),
      h('td', { html: e.passport_expiry ? daysBadge(daysLeft(e.passport_expiry)) : '<span class="text-muted">—</span>' }),
      h('td', { html: e.insurance_expiry ? daysBadge(daysLeft(e.insurance_expiry)) : '<span class="text-muted">—</span>' }),
      h('td', { html: e.contract_end ? daysBadge(daysLeft(e.contract_end)) : '<span class="text-muted">—</span>' }),
    ]))),
  ]);
  wrap.appendChild(table);
  return wrap;
}

function daysLeft(d) {
  if (!d) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  const target = new Date(d);
  return Math.floor((target - today) / 86400000);
}
