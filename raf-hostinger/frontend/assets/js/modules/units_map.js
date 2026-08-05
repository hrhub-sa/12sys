import { api } from '../api.js';
import { h, toast, fmtDate } from '../utils.js';

export async function renderUnitsMap(root) {
  root.innerHTML = '';
  root.appendChild(h('div', { class: 'page-header' }, [
    h('div', {}, [
      h('h1', {}, ['مواقع الوحدات']),
      h('p', {}, ['خريطة تفاعلية تعرض جميع الوحدات المسجّلة مع تفاصيل عقد كل وحدة']),
    ]),
  ]));

  const mapEl = h('div', { class: 'map-container', id: 'raf-map', 'data-testid': 'units-map' });
  root.appendChild(mapEl);

  let points = [];
  try { points = await api.investors.mapPoints(); }
  catch (err) { toast(err.message, 'error'); return; }

  if (typeof L === 'undefined') {
    mapEl.innerHTML = '<div class="empty" style="padding:60px"><h4>مكتبة الخرائط لم تُحمَّل بعد</h4></div>';
    return;
  }

  // Default center: KSA
  const defaultCenter = [24.7136, 46.6753];
  const map = L.map(mapEl).setView(defaultCenter, 6);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors',
  }).addTo(map);

  if (points.length === 0) {
    root.appendChild(h('div', { class: 'card mt-3' }, [
      h('div', { class: 'empty' }, [
        h('i', { class: 'fa-solid fa-map-location icon' }),
        h('h4', {}, ['لا توجد إحداثيات مسجّلة']),
        h('p', {}, ['أضف خط العرض/الطول لعقود المستثمرين لعرضها هنا']),
      ]),
    ]));
    return;
  }

  const bounds = [];
  points.forEach(p => {
    if (!p.latitude || !p.longitude) return;
    const lat = Number(p.latitude), lng = Number(p.longitude);
    if (isNaN(lat) || isNaN(lng)) return;
    bounds.push([lat, lng]);

    const days = p.days_to_expiry;
    const isExpired = days !== null && days < 0;
    const isNear = days !== null && days >= 0 && days <= 30;
    const color = isExpired ? '#EF4444' : isNear ? '#F59E0B' : '#10B981';

    const icon = L.divIcon({
      className: 'raf-map-marker',
      html: `<div style="background:${color};width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid white;box-shadow:0 4px 8px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center"><i class="fa-solid fa-home" style="color:white;transform:rotate(45deg);font-size:12px"></i></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    const status = isExpired ? 'العقد منتهٍ'
                 : isNear ? `ينتهي خلال ${days} يوم`
                 : days !== null ? `متبقٍ ${days} يوم`
                 : 'بلا تاريخ';

    const popupHtml = `
      <div class="map-popup">
        <h4>${escapeHtml(p.unit_name)}</h4>
        <div class="row">👤 المستثمر: <strong>${escapeHtml(p.investor_name)}</strong></div>
        ${p.contract_end_date ? `<div class="row">📅 نهاية العقد: ${fmtDate(p.contract_end_date)}</div>` : ''}
        <div class="row">
          <span class="status-pill" style="background:${color}22;color:${color}">● ${status}</span>
        </div>
        <a href="#/investors" class="btn btn-primary btn-sm" style="margin-top:8px;display:inline-flex">
          <i class="fa-solid fa-arrow-left"></i>
          <span>عرض العقد</span>
        </a>
      </div>`;
    L.marker([lat, lng], { icon }).addTo(map).bindPopup(popupHtml);
  });

  if (bounds.length > 0) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}
