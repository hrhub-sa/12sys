import { api, setToken, setUser, setPerms } from '../api.js';
import { $, h, toast } from '../utils.js';

export function renderLogin() {
  const app = document.getElementById('app');
  app.innerHTML = '';

  const wrap = h('div', { class: 'login-wrap' }, [
    h('div', { class: 'login-brand' }, [
      h('div', { class: 'login-logo flex items-center gap-3' }, [
        h('div', { class: 'mark' }, ['ر']),
        h('div', {}, [
          h('div', { style: 'font-size:20px;font-weight:600' }, ['راف']),
          h('div', { style: 'font-size:12px;color:rgba(255,255,255,.5)' }, ['Enterprise Management']),
        ]),
      ]),
      h('div', { class: 'login-hero' }, [
        h('h1', {}, ['إدارة شركتك بذكاء وأناقة.']),
        h('p', {}, ['نظام متكامل لإدارة الموارد البشرية والمهام والمسارات مع صلاحيات دقيقة، مصمم بلمسة راف الفاخرة.']),
        h('div', { style: 'display:flex;gap:24px;margin-top:32px;flex-wrap:wrap' },
          ['موارد بشرية شاملة', 'مسارات مهام ذكية', 'صلاحيات متقدمة', 'استيراد Excel'].map(f =>
            h('div', { style: 'display:flex;align-items:center;gap:8px;color:rgba(255,255,255,.75);font-size:14px' }, [
              h('i', { class: 'fa-solid fa-check', style: 'color:var(--brand-gold)' }),
              h('span', {}, [f]),
            ])
          )
        ),
      ]),
      h('div', { class: 'login-footer' }, [`© ${new Date().getFullYear()} RAF. جميع الحقوق محفوظة.`]),
    ]),
    h('div', { class: 'login-form-wrap' }, [
      h('form', { class: 'login-form', id: 'login-form' }, [
        h('h2', {}, ['أهلاً بعودتك']),
        h('p', { class: 'sub' }, ['سجّل الدخول للوصول إلى لوحة إدارة راف']),
        h('div', { class: 'field' }, [
          h('label', { for: 'email' }, ['البريد الإلكتروني']),
          h('input', { type: 'email', id: 'email', name: 'email', required: 'required', placeholder: 'admin@raf.local', 'data-testid': 'login-email' }),
        ]),
        h('div', { class: 'field' }, [
          h('label', { for: 'password' }, ['كلمة المرور']),
          h('input', { type: 'password', id: 'password', name: 'password', required: 'required', placeholder: '••••••••', 'data-testid': 'login-password' }),
        ]),
        h('button', { type: 'submit', class: 'btn btn-primary btn-block btn-lg', 'data-testid': 'login-submit' }, [
          h('i', { class: 'fa-solid fa-right-to-bracket' }),
          h('span', {}, ['تسجيل الدخول']),
        ]),
        h('div', { class: 'field hint mt-4', style: 'background:var(--off-white);padding:12px;border-radius:8px;border-right:3px solid var(--brand-bronze)' }, [
          h('div', { style: 'font-weight:500;color:var(--neutral-700);margin-bottom:4px' }, ['بيانات تجريبية:']),
          h('div', {}, ['المسؤول: admin@raf.local / Raf@12345']),
          h('div', {}, ['المدير: manager@raf.local / Manager@12345']),
        ]),
      ]),
    ]),
  ]);

  app.appendChild(wrap);

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>جاري التحقق...</span>';
    try {
      const { token, user } = await api.login(email, password);
      setToken(token); setUser(user);
      const me = await api.me();
      setPerms(me.permissions);
      setUser(me.user);
      toast('تم تسجيل الدخول بنجاح', 'success');
      location.hash = '#/dashboard';
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i><span>تسجيل الدخول</span>';
    }
  });
}
