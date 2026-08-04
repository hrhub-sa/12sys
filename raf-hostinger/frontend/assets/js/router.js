// Hash-based router with layout
import { api, getToken, getUser, setUser, setPerms, setToken, can, permLevel } from './api.js';
import { $, h, initials, toast } from './utils.js';
import { renderLogin } from './modules/login.js';
import { renderDashboard } from './modules/dashboard.js';
import { renderEmployees } from './modules/employees.js';
import { renderTasks } from './modules/tasks.js';
import { renderPurchases } from './modules/purchases.js';
import { renderRoles } from './modules/roles.js';
import { renderUsers } from './modules/users.js';
import { renderDepartments } from './modules/departments.js';
import { renderImport } from './modules/import.js';

const ROUTES = {
  '/dashboard':   { title: 'الرئيسية',              module: 'dashboard',   icon: 'fa-gauge-high',       render: renderDashboard },
  '/tasks':       { title: 'المهام والمسارات',      module: 'tasks',       icon: 'fa-list-check',       render: renderTasks },
  '/purchases':   { title: 'المشتريات',              module: 'purchases',   icon: 'fa-cart-shopping',    render: renderPurchases },
  '/employees':   { title: 'الموارد البشرية',       module: 'employees',   icon: 'fa-users',            render: renderEmployees },
  '/departments': { title: 'الأقسام',               module: 'departments', icon: 'fa-building-user',    render: renderDepartments },
  '/roles':       { title: 'الأدوار والصلاحيات',    module: 'roles',       icon: 'fa-shield-halved',    render: renderRoles },
  '/users':       { title: 'المستخدمون',             module: 'users',       icon: 'fa-user-gear',        render: renderUsers },
  '/import':      { title: 'استيراد Excel',          module: 'import',      icon: 'fa-file-import',      render: renderImport },
};

function renderShell(activePath) {
  const user = getUser();
  const app = document.getElementById('app');
  app.innerHTML = '';

  const visibleRoutes = Object.entries(ROUTES).filter(([, r]) => can(r.module, 'view'));

  const sidebar = h('aside', { class: 'sidebar', id: 'sidebar' }, [
    h('div', { class: 'brand' }, [
      h('div', { class: 'mark' }, ['ر']),
      h('div', { class: 'brand-text' }, [
        h('div', { class: 'title' }, ['راف']),
        h('div', { class: 'subtitle' }, ['نظام إدارة الشركات']),
      ]),
    ]),
    h('nav', {},
      visibleRoutes.map(([path, r]) => h('a', {
        class: 'nav-item' + (path === activePath ? ' active' : ''),
        href: `#${path}`,
        'data-testid': `nav-${r.module}`,
      }, [
        h('i', { class: `fa-solid ${r.icon}` }),
        h('span', {}, [r.title]),
      ])),
    ),
    h('div', { class: 'sidebar-footer' }, [
      h('div', {}, [`الإصدار 1.0 · ${new Date().getFullYear()}`]),
    ]),
  ]);

  const route = ROUTES[activePath] || ROUTES['/dashboard'];

  const topbar = h('header', { class: 'topbar' }, [
    h('div', { class: 'flex items-center gap-3' }, [
      h('button', { class: 'btn btn-ghost sidebar-toggle', onClick: () => document.getElementById('sidebar').classList.toggle('open') }, [
        h('i', { class: 'fa-solid fa-bars' }),
      ]),
      h('div', { class: 'page-title' }, [route.title]),
    ]),
    h('div', { class: 'topbar-actions' }, [
      h('div', { class: 'user-chip', onClick: userMenu, 'data-testid': 'user-menu' }, [
        h('div', { class: 'info' }, [
          h('div', { class: 'name' }, [user?.full_name || 'مستخدم']),
          h('div', { class: 'role' }, [user?.role_name || '']),
        ]),
        h('div', { class: 'avatar' }, [initials(user?.full_name)]),
      ]),
    ]),
  ]);

  const contentWrap = h('div', {}, [
    topbar,
    h('main', { class: 'content', id: 'route-content' }, [
      h('div', { class: 'empty' }, [
        h('i', { class: 'fa-solid fa-spinner fa-spin icon' }),
        h('h4', {}, ['جاري التحميل...']),
      ]),
    ]),
  ]);

  const shell = h('div', { class: 'app-shell' }, [sidebar, contentWrap]);
  app.appendChild(shell);

  // Render active module
  Promise.resolve(route.render(document.getElementById('route-content'))).catch(err => {
    console.error(err);
    document.getElementById('route-content').innerHTML =
      `<div class="empty"><i class="fa-solid fa-triangle-exclamation icon" style="color:#ef4444"></i>
       <h4>خطأ في التحميل</h4><p>${err.message}</p></div>`;
  });
}

function userMenu() {
  const chip = document.querySelector('.user-chip');
  const rect = chip.getBoundingClientRect();
  const existing = document.getElementById('user-menu-pop'); if (existing) return existing.remove();
  const user = getUser();
  const menu = h('div', {
    id: 'user-menu-pop',
    style: `position:fixed; top:${rect.bottom + 6}px; left:${rect.left}px; background:white;
            border:1px solid var(--neutral-200); border-radius:10px; box-shadow: var(--shadow-lg);
            min-width:220px; z-index:100; padding:8px;`
  }, [
    h('div', { style: 'padding:10px 12px; border-bottom:1px solid var(--neutral-100)' }, [
      h('div', { style: 'font-weight:600' }, [user?.full_name || '']),
      h('div', { style: 'font-size:12px;color:var(--neutral-600)' }, [user?.email || '']),
    ]),
    h('button', {
      class: 'btn btn-ghost', style: 'width:100%; justify-content:flex-start; margin-top:6px',
      'data-testid': 'btn-logout',
      onClick: async () => {
        try { await api.logout(); } catch {}
        setToken(null); setUser(null); setPerms(null);
        location.hash = '#/login';
      },
    }, [
      h('i', { class: 'fa-solid fa-right-from-bracket' }),
      h('span', {}, ['تسجيل الخروج']),
    ]),
  ]);
  document.body.appendChild(menu);
  setTimeout(() => {
    const off = (e) => { if (!menu.contains(e.target) && !chip.contains(e.target)) { menu.remove(); document.removeEventListener('click', off); } };
    document.addEventListener('click', off);
  }, 0);
}

export async function boot() {
  const token = getToken();
  const hash = location.hash.replace(/^#/, '') || '/dashboard';

  if (hash === '/login' || !token) {
    if (!token && hash !== '/login') location.hash = '#/login';
    renderLogin();
    return;
  }

  try {
    const { user, permissions } = await api.me();
    setUser(user); setPerms(permissions);
  } catch (e) {
    location.hash = '#/login';
    renderLogin();
    return;
  }

  const route = ROUTES[hash];
  if (!route || !can(route.module, 'view')) {
    if (hash !== '/dashboard') { location.hash = '#/dashboard'; return; }
  }
  renderShell(hash);
}

window.addEventListener('hashchange', boot);
