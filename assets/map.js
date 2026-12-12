/* خريطة دليل إسكندرية: Leaflet + كلسترنج + شيت سفلي */
import { normAr, scoreMatch, arNum, catStyle, catIconSvg, phonePretty, waLink, ICONS } from './lib.js';
import { parseHours, isOpenNow } from './hours.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const ALEX = [31.2001, 29.9187];
const SHORT_CAT = {
  'مطاعم وكافيهات': 'مطاعم',
  'عيادات وأطباء': 'عيادات',
  'صيدليات': 'صيدليات',
  'محلات': 'محلات',
  'شركات ومكاتب': 'شركات',
  'مراكز تدريب وكورسات': 'تدريب',
  'فنيين وصيانة': 'فنيين',
  'قاعات ومناسبات': 'قاعات',
};
const shortCat = (n) => SHORT_CAT[n] || String(n).split(' ')[0];
const state = {
  all: [], filtered: [], markers: new Map(),
  cat: '', area: '', sort: 'near', q: '', user: null, selected: null,
};

/* ---------- أدوات ---------- */
const toRad = (d) => (d * Math.PI) / 180;
function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function fmtKm(km) {
  if (km == null) return '';
  if (km < 1) return arNum(Math.round(km * 1000)) + ' م';
  return arNum(km.toFixed(1)) + ' كم';
}
const pad2 = (n) => (n < 10 ? '0' + n : String(n));

/* ---------- الخريطة ---------- */
const map = L.map('map', {
  center: ALEX, zoom: 12, zoomControl: false, attributionControl: true,
  preferCanvas: false, zoomSnap: 0.5,
});
L.control.zoom({ position: 'topright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, minZoom: 10, attribution: '© مساهمو OpenStreetMap',
}).addTo(map);

const QS = new URLSearchParams(location.search);
const CL_R = Number(QS.get('r')) || 64;
const CL_S = Number(QS.get('s')) || 32;
const cluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: CL_R,
  spiderfyOnMaxZoom: true,
  iconCreateFunction: (c) => L.divIcon({
    html: '<span class="pin-cluster" style="width:' + CL_S + 'px;height:' + CL_S + 'px;font-size:' + Math.round(CL_S * 0.36) + 'px">' + arNum(c.getChildCount()) + '</span>',
    className: 'pin-wrap', iconSize: [CL_S, CL_S],
  }),
});
map.addLayer(cluster);

function pinIcon(cat, active) {
  const st = catStyle(cat);
  const size = active ? 40 : 30;
  return L.divIcon({
    html: '<span class="pin' + (active ? ' pin-on' : '') + '"><span class="pin-mark">' + catIconSvg(st.icon) + '</span></span>',
    className: 'pin-wrap', iconSize: [size, size + 8], iconAnchor: [size / 2, size + 6],
  });
}

/* ---------- الشيت ---------- */
const sheet = $('#sheet');
const STATES = { peek: 0.16, half: 0.52, full: 0.9 };
let sheetState = 'peek';
let userMoved = false;

function setSheet(next) {
  sheetState = next;
  sheet.dataset.state = next;
  document.body.classList.toggle('sheet-open', next !== 'peek');
  document.body.classList.toggle('hero-gone', next !== 'peek');
  document.body.classList.toggle('sheet-full', next === 'full');
  if (next !== 'peek') setTimeout(() => map.invalidateSize(), 260);
  if (next !== 'full' && !state.selected && !userMoved) setTimeout(() => fitCity(true), 480);
}

let drag = null;
function onDown(e) {
  const p = e.touches ? e.touches[0] : e;
  drag = { y: p.clientY, h: sheet.offsetHeight, moved: false };
  sheet.classList.add('dragging');
}
function onMove(e) {
  if (!drag) return;
  const p = e.touches ? e.touches[0] : e;
  const dy = p.clientY - drag.y;
  if (Math.abs(dy) > 6) drag.moved = true;
  const base = STATES[sheetState] * window.innerHeight;
  const next = Math.min(Math.max(drag.h - base + dy, 90), window.innerHeight * 0.92);
  sheet.style.height = next + 'px';
  if (e.cancelable) e.preventDefault();
}
function onUp() {
  if (!drag) return;
  sheet.classList.remove('dragging');
  const h = sheet.offsetHeight;
  const vh = window.innerHeight;
  let next = 'peek';
  if (h > vh * 0.72) next = 'full';
  else if (h > vh * 0.34) next = 'half';
  sheet.style.height = '';
  setSheet(next);
  drag = null;
}
$('#sheetHandle').addEventListener('pointerdown', onDown);
window.addEventListener('pointermove', onMove, { passive: false });
window.addEventListener('pointerup', onUp);
$$('[data-sheet]').forEach((b) => b.addEventListener('click', () => setSheet(b.dataset.sheet)));
const sheetHead = document.querySelector('.sheet-head');
if (sheetHead) sheetHead.addEventListener('click', (e) => {
  if (e.target.closest('select, button, a')) return;
  if (sheetState === 'peek') setSheet('half');
});

/* ملاءمة الخريطة على الدبابيس الظاهرة، مع بادينج للشريط العلوي والشيت */
function fitCity(animate) {
  const pts = state.filtered.filter((b) => b.lat != null && b.lon != null);
  if (!pts.length) return;
  const bounds = L.latLngBounds(pts.map((b) => [b.lat, b.lon]));
  const sheetH = Math.min(sheet.offsetHeight, window.innerHeight * 0.6);
  // البادينج بيتقاس من الواقع: آخر الشريط العلوي وأول الشيت،
  // عشان الملايمة تختار زوم يخلي كل الدبابيس جوه المساحة الظاهرة
  const topBlock = document.querySelector('.map-top');
  const padTop = Math.round((topBlock ? topBlock.getBoundingClientRect().height : 104) + 18);
  const padBottom = Math.round(Math.max(24, window.innerHeight - sheet.getBoundingClientRect().top + 18));
  map.fitBounds(bounds, {
    paddingTopLeft: [24, padTop],
    paddingBottomRight: [24, padBottom],
    maxZoom: 13,
    animate: !!animate,
    duration: 0.5,
  });
  // نظبط المدينة في المساحة الظاهرة بين آخر الشريط العلوي وأول الشيت،
  // من غير ما أي دبوس يتقص من فوق أو يستخبى تحت الشيت.
  const apply = () => {
    const topBlock = document.querySelector('.map-top');
    const barBottom = topBlock ? topBlock.getBoundingClientRect().bottom : 0;
    const sheetTop = window.innerHeight - sheetH;
    const icons = [...document.querySelectorAll('#map .leaflet-marker-icon')];
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const el of icons) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.top < minTop) minTop = r.top;
      if (r.bottom > maxBottom) maxBottom = r.bottom;
    }
    if (!isFinite(minTop) || !isFinite(maxBottom)) return;
    const lo = Math.round(barBottom + 10 - minTop);
    const hi = Math.round(sheetTop - 6 - maxBottom);
    const mid = Math.round((barBottom + sheetTop) / 2 - (minTop + maxBottom) / 2);
    const push = lo > hi ? Math.round((lo + hi) / 2) : Math.max(lo, Math.min(hi, mid));
    if (Math.abs(push) > 2) map.panBy([0, -push], { animate: !!animate, duration: 0.3 });
  };
  if (animate) setTimeout(apply, 500); else apply();
}

/* ---------- الفلترة ---------- */
const cats = [...new Set(state.all.map((b) => b.category_main))];

function openNow(b) {
  const p = parseHours(b.working_hours);
  if (!p.ok) return null;
  return isOpenNow(p);
}

function sortList(list) {
  const origin = state.user || { lat: ALEX[0], lng: ALEX[1] };
  const withDist = list.map((b) => ({
    b, km: b.lat != null ? distanceKm([origin.lat, origin.lng], [b.lat, b.lon]) : null,
  }));
  if (state.sort === 'near') {
    withDist.sort((x, y) => ((x.km ?? 1e9) - (y.km ?? 1e9)) || x.b.name.localeCompare(y.b.name, 'ar'));
  }
  else if (state.sort === 'name') withDist.sort((x, y) => x.b.name.localeCompare(y.b.name, 'ar'));
  else if (state.sort === 'open') {
    withDist.sort((x, y) => {
      const ox = openNow(x.b), oy = openNow(y.b);
      return (oy === true ? 1 : 0) - (ox === true ? 1 : 0) || (x.km ?? 1e9) - (y.km ?? 1e9);
    });
  }
  return withDist;
}

function applyFilters() {
  const q = state.q.trim();
  state.filtered = state.all.filter((b) => {
    if (state.cat && b.category_main !== state.cat) return false;
    if (state.area && b.area !== state.area) return false;
    if (q && scoreMatch(b, q) === 0) return false;
    return true;
  });
  if (state.selected && !state.filtered.some((b) => b.id === state.selected.id)) closeCard();
  userMoved = false;
  renderMarkers();
  renderList();
  if (!state.selected) fitCity(false);
  const c = $('#sheetCount');
  const label = state.filtered.length
    ? arNum(state.filtered.length) + (state.filtered.length === 1 ? ' نشاط' : state.filtered.length === 2 ? ' نشاطين' : state.filtered.length <= 10 ? ' أنشطة' : ' نشاط')
    : 'مفيش نتايج';
  c.textContent = label + (state.cat ? ' في ' + state.cat : '');
}

/* ---------- الدبابيس ---------- */
function renderMarkers() {
  cluster.clearLayers();
  state.markers.clear();
  const pts = state.filtered.filter((b) => b.lat != null && b.lon != null);
  pts.forEach((b) => {
    const m = L.marker([b.lat, b.lon], { icon: pinIcon(b.category_main), title: b.name, keyboard: false });
    m.on('click', () => selectBiz(b, true));
    state.markers.set(b.id, m);
    cluster.addLayer(m);
  });
  if (pts.length && state.selected) {
    const sel = state.markers.get(state.selected.id);
    if (sel) sel.setZIndexOffset(1000);
  }
}

/* ---------- اللستة ---------- */
function renderList() {
  const list = $('#placeList');
  const rows = sortList(state.filtered);
  if (!rows.length) {
    list.innerHTML = '<li class="place-empty">مفيش نشاط بالفلتر ده. جرّب تصنيف تاني أو امسح البحث.</li>';
    return;
  }
  list.innerHTML = rows.map(({ b, km }, i) => {
    const st = catStyle(b.category_main);
    const open = openNow(b);
    const status = open === true ? '<span class="dot-open"></span>مفتوح' : open === false ? '<span class="dot-shut"></span>مقفول' : '';
    const mark = b.img
      ? `<span class="place-thumb"><img src="assets/img/${b.img}-480.webp" alt="" width="480" height="320" loading="lazy" decoding="async"></span>`
      : `<span class="place-mark">${catIconSvg(st.icon)}</span>`;
    return `<li><button class="place-row${state.selected && state.selected.id === b.id ? ' active' : ''}" data-id="${b.id}">
      <span class="place-idx">${arNum(pad2(i + 1))}</span>
      ${mark}
      <span class="place-main">
        <span class="place-name" dir="auto">${b.name.replace(/[<>&]/g, '')}</span>
        <span class="place-sub">${(b.category_sub || b.category_main).replace(/[<>&]/g, '')}${b.area ? ' · ' + b.area.replace(/[<>&]/g, '') : ''}</span>
      </span>
      <span class="place-side">${km != null ? '<span class="place-km">' + fmtKm(km) + '</span>' : ''}${status}</span>
    </button></li>`;
  }).join('');
  $$('.place-row', list).forEach((btn) => btn.addEventListener('click', () => {
    const b = state.filtered.find((x) => x.id === btn.dataset.id);
    if (b) selectBiz(b, true);
  }));
}

/* ---------- كارت المكان ---------- */
function selectBiz(b, fly) {
  state.selected = b;
  const open = openNow(b);
  const ref = state.user || { lat: ALEX[0], lng: ALEX[1] };
  const km = b.lat != null ? distanceKm([ref.lat, ref.lng], [b.lat, b.lon]) : null;
  const st = catStyle(b.category_main);
  const card = $('#placeCard');
  card.innerHTML = `<div class="pc-head">
      ${b.img ? `<span class="pc-thumb"><img src="assets/img/${b.img}-480.webp" alt="" width="480" height="320" loading="lazy" decoding="async"></span>` : `<span class="pc-mark">${catIconSvg(st.icon)}</span>`}
      <div class="pc-title">
        <h2 dir="auto">${b.name.replace(/[<>&]/g, '')}</h2>
        <p>${(b.category_sub || b.category_main).replace(/[<>&]/g, '')}${b.area ? ' · ' + b.area.replace(/[<>&]/g, '') : ''}</p>
      </div>
      <button class="pc-close" type="button" aria-label="اقفل">✕</button>
    </div>
    <div class="pc-meta">
      ${km != null ? '<span>' + fmtKm(km) + '</span>' : ''}
      ${open === true ? '<span class="pc-open">مفتوح دلوقتي</span>' : open === false ? '<span class="pc-shut">مقفول دلوقتي</span>' : ''}
      ${b.phone_business ? '<span dir="ltr">' + phonePretty(b.phone_business) + '</span>' : ''}
    </div>
    <div class="pc-actions">
      ${b.phone_business
        ? `<a class="pc-btn" href="tel:${b.phone_intl ? '+' + b.phone_intl : b.phone_business}" data-track="call">${ICONS.phone}اتصال</a>`
        : `<button class="pc-btn" type="button" aria-disabled="true" data-nophone>${ICONS.phone}اتصال</button>`}
      ${b.whatsapp
        ? `<a class="pc-btn" href="${waLink(b.phone_business, 'مرحبًا، وصلت لصفحتكم على دليل إسكندرية')}" target="_blank" rel="noopener" data-track="whatsapp">${ICONS.whatsapp}واتساب</a>`
        : `<button class="pc-btn" type="button" aria-disabled="true" data-nophone>${ICONS.whatsapp}واتساب</button>`}
      <a class="pc-btn" href="https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lon}" target="_blank" rel="noopener" data-track="directions">${ICONS.map}الاتجاهات</a>
      <button class="pc-btn" type="button" data-share>${ICONS.share}مشاركة</button>
    </div>
    <a class="pc-page" href="./b/${b.slug}/">صفحة النشاط كاملة ←</a>`;
  card.hidden = false;
  sheet.classList.add('card-open');
  $('#placeList').hidden = true;
  if (fly && b.lat != null) {
    cluster.clearLayers();
    state.markers.clear();
    const only = L.marker([b.lat, b.lon], { icon: pinIcon(b.category_main, true), title: b.name, keyboard: false });
    only.on('click', () => selectBiz(b, true));
    state.markers.set(b.id, only);
    cluster.addLayer(only);
    // نسنتر الدبوس في المساحة الظاهرة فوق الشيت مش في نص الشاشة
    const vh = window.innerHeight;
    const stripCenter = (140 + (vh - sheet.offsetHeight)) / 2;
    const zoom = 14;
    const pt = map.project([b.lat, b.lon], zoom).add([0, vh / 2 - stripCenter]);
    map.flyTo(map.unproject(pt, zoom), zoom, { duration: 0.6 });
  }
  setSheet('half');
  $$('.pc-close', card).forEach((x) => x.addEventListener('click', closeCard));
  $$('[data-nophone]', card).forEach((x) => x.addEventListener('click', () => {
    const note = document.createElement('div');
    note.className = 'toast show';
    note.textContent = 'النشاط ده مش مسجل رقم تواصل معلن';
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 2400);
  }));
  $$('[data-share]', card).forEach((x) => x.addEventListener('click', async () => {
    const url = location.origin + location.pathname + 'b/' + b.slug + '/';
    try {
      if (navigator.share) await navigator.share({ title: b.name, url });
      else { await navigator.clipboard.writeText(url); }
    } catch (e) {}
  }));
  renderList();
}

function closeCard() {
  state.selected = null;
  sheet.classList.remove('card-open');
  $('#placeCard').hidden = true;
  $('#placeList').hidden = false;
  setSheet('half');
  renderMarkers();
  renderList();
  userMoved = false;
  fitCity(true);
}

/* ---------- القريب مني ---------- */
$('#geoBtn').addEventListener('click', () => {
  const btn = $('#geoBtn');
  btn.classList.add('busy');
  const done = () => btn.classList.remove('busy');
  if (!navigator.geolocation) { done(); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.user = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      state.sort = 'near';
      $$('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sort === 'near')));
      map.flyTo([state.user.lat, state.user.lng], 14, { duration: 0.8 });
      applyFilters();
      setSheet('half');
      done();
    },
    () => { done(); setSheet('half'); map.flyTo(ALEX, 12, { duration: 0.6 }); },
    { timeout: 8000, maximumAge: 60000 },
  );
});

/* ---------- الشرائح والترتيب ---------- */
$$('[data-cat]').forEach((chip) => chip.addEventListener('click', () => {
  state.cat = chip.dataset.cat;
  $$('[data-cat]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
  applyFilters();
  if (state.cat) setSheet('half');
}));
$$('[data-sort]').forEach((b) => b.addEventListener('click', () => {
  state.sort = b.dataset.sort;
  $$('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  renderList();
}));
const areaSel = $('#areaFilter');
if (areaSel) areaSel.addEventListener('change', () => { state.area = areaSel.value; applyFilters(); });

/* ---------- البحث ---------- */
const qInput = $('#q');
let t;
qInput.addEventListener('input', () => {
  clearTimeout(t);
  t = setTimeout(() => { state.q = qInput.value; applyFilters(); if (state.q) setSheet('half'); }, 130);
});
$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  state.q = qInput.value;
  applyFilters();
  setSheet('half');
  const first = state.filtered[0];
  if (first && first.lat != null) map.flyTo([first.lat, first.lon], 15, { duration: 0.6 });
});

/* ---------- إخفاء الغلاف ---------- */
map.on('dragstart', () => { document.body.classList.add('hero-gone'); userMoved = true; });
const searchBtn = $('#searchBtn');
if (searchBtn) searchBtn.addEventListener('click', () => {
  document.body.classList.remove('hero-gone');
  setSheet('peek');
  setTimeout(() => { qInput.focus(); }, 260);
});

/* ---------- التشغيل ---------- */
async function boot() {
  const node = document.getElementById('bizData');
  let data = [];
  if (node) {
    try { data = JSON.parse(node.textContent).businesses || []; } catch (e) { data = []; }
  }
  state.all = data;
  const withCoords = data.filter((b) => b.lat != null && b.lon != null);
  const stat = $('#mapStat');
  if (stat) stat.textContent = arNum(withCoords.length) + ' نشاط على الخريطة';

  // شرائح التصنيفات
  const counts = new Map();
  data.forEach((b) => counts.set(b.category_main, (counts.get(b.category_main) || 0) + 1));
  const chips = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  $('#categories').insertAdjacentHTML('beforeend', chips.map(([name, n]) =>
    `<button class="cat-chip" type="button" data-cat="${name.replace(/"/g, '')}" aria-pressed="false" title="${name.replace(/"/g, '')}">${shortCat(name).replace(/[<>&]/g, '')}</button>`).join(''));
  $$('[data-cat]').forEach((chip) => chip.addEventListener('click', () => {
    state.cat = chip.dataset.cat;
    $$('[data-cat]').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    applyFilters();
    if (state.cat) setSheet('half');
  }));

  applyFilters();
  setSheet('peek');
  setTimeout(() => map.invalidateSize(), 200);
}
window.__setSheet = setSheet;
boot();
