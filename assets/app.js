/* سلوك الموقع: القائمة، البحث الفوري، فلاتر التصنيف، صفحة النشاط */
import { scoreMatch, arCount, PLURAL } from './lib.js';
import { renderCard } from './cards.js';
import { isOpenNow } from './hours.js';

const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- تتبع محلي لنقرات الاتصال والواتساب ---------- */
function track(type, id) {
  try {
    const key = 'daleel_events';
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    arr.push({ t: Date.now(), type, id: id || document.body.dataset.biz || '' });
    localStorage.setItem(key, JSON.stringify(arr.slice(-800)));
  } catch (e) { /* المتصفح قافل التخزين */ }
  if (typeof window.DALEEL_ANALYTICS === 'function') {
    try { window.DALEEL_ANALYTICS(type, id); } catch (e) {}
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-track]');
  if (!el) return;
  const card = el.closest('[data-id]');
  track(el.dataset.track, card ? card.dataset.id : '');
});

/* ---------- القائمة على الموبايل ---------- */
const sheet = qs('#menuSheet');
function openMenu() {
  if (!sheet) return;
  sheet.hidden = false;
  sheet.classList.add('open');
  document.body.classList.add('no-scroll');
  const btn = qs('[data-open-menu]');
  if (btn) btn.setAttribute('aria-expanded', 'true');
  const first = sheet.querySelector('a,button');
  if (first) first.focus();
}
function closeMenu() {
  if (!sheet) return;
  sheet.classList.remove('open');
  sheet.hidden = true;
  document.body.classList.remove('no-scroll');
  const btn = qs('[data-open-menu]');
  if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
}
qsa('[data-open-menu]').forEach((b) => b.addEventListener('click', openMenu));
qsa('[data-close-menu]').forEach((b) => b.addEventListener('click', closeMenu));
if (sheet) sheet.addEventListener('click', (e) => { if (e.target === sheet) closeMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheet && !sheet.hidden) closeMenu();
});

/* ---------- ظهور تدريجي ---------- */
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { rootMargin: '0px 0px -40px 0px' });
  qsa('.reveal').forEach((el, i) => {
    el.style.transitionDelay = Math.min(i, 8) * 40 + 'ms';
    io.observe(el);
  });
} else {
  qsa('.reveal').forEach((el) => el.classList.add('in'));
}
setTimeout(() => {
  qsa('.reveal:not(.in)').forEach((el) => {
    if (el.getBoundingClientRect().top < window.innerHeight * 1.2) el.classList.add('in');
  });
}, 800);

/* ---------- توست ---------- */
let toastEl;
function toast(msg) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

/* ---------- البحث الفوري في الرئيسية ---------- */
const searchForm = qs('#search');
const qInput = qs('#q');
if (searchForm && qInput) {
  const results = qs('#results');
  const grid = qs('#resultsGrid');
  const empty = qs('#resultsEmpty');
  const count = qs('#resultsCount');
  const clearBtn = qs('#clearSearch');
  let DATA = [];
  let ready = false;

  const load = async () => {
    if (ready) return DATA;
    const inline = document.getElementById('bizData');
    if (inline) {
      try { DATA = (JSON.parse(inline.textContent).businesses) || []; } catch (e) { DATA = []; }
      ready = true;
      return DATA;
    }
    try {
      const res = await fetch('./data/businesses.json', { cache: 'no-cache' });
      const json = await res.json();
      DATA = json.businesses || [];
    } catch (e) { DATA = []; }
    ready = true;
    return DATA;
  };

  const render = (q) => {
    const term = q.trim();
    if (!term) {
      results.hidden = true;
      grid.innerHTML = '';
      document.body.classList.remove('searching');
      return;
    }
    const all = DATA.map((b) => ({ b, s: scoreMatch(b, term) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s || x.b.name.localeCompare(y.b.name, 'ar'));
    const strong = all.filter((x) => x.s >= 18);
    const list = strong.length ? strong : all;
    const hits = list.slice(0, 300).map((x) => x.b);
    results.hidden = false;
    document.body.classList.add('searching');
    const safeTerm = term.replace(/[<>&"]/g, '');
    count.innerHTML = list.length ? 'لقينا <b>' + arCount(list.length, PLURAL.biz) + '</b> لـ «' + safeTerm + '»' : '';
    grid.innerHTML = hits.map((b) => renderCard(b, { href: './b/' + b.slug + '/' })).join('');
    empty.hidden = list.length > 0;
    qsa('.reveal', grid).forEach((el) => el.classList.add('in'));
  };

  let t;
  const onInput = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      await load();
      render(qInput.value);
      const url = new URL(location.href);
      if (qInput.value.trim()) url.searchParams.set('q', qInput.value.trim());
      else url.searchParams.delete('q');
      history.replaceState(null, '', url);
    }, 120);
  };
  qInput.addEventListener('input', onInput);
  searchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await load();
    render(qInput.value);
    const r = qs('#results');
    if (r && !r.hidden) window.scrollTo({ top: r.offsetTop - 80, behavior: 'smooth' });
  });
  if (clearBtn) clearBtn.addEventListener('click', () => {
    qInput.value = '';
    render('');
    const url = new URL(location.href);
    url.searchParams.delete('q');
    history.replaceState(null, '', url);
    qInput.focus();
  });

  const initial = new URL(location.href).searchParams.get('q') || '';
  if (initial) {
    qInput.value = initial;
    load().then(() => render(initial));
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== qInput) { e.preventDefault(); qInput.focus(); }
  });
}

/* ---------- فلاتر صفحة التصنيف ---------- */
const catGrid = qs('#catGrid');
if (catGrid) {
  const cards = qsa('.biz-card', catGrid);
  const areaSel = qs('#areaFilter');
  const sortSel = qs('#sortSelect');
  const countEl = qs('#catCount');
  const emptyEl = qs('#catEmpty');
  const subChips = qsa('[data-sub-filter]');
  let activeSub = '';

  const apply = () => {
    const area = areaSel ? areaSel.value : '';
    const sort = sortSel ? sortSel.value : 'default';
    let shown = 0;
    for (const c of cards) {
      const okArea = !area || c.dataset.area === area;
      const okSub = !activeSub || c.dataset.sub === activeSub;
      const show = okArea && okSub;
      c.hidden = !show;
      if (show) shown++;
    }
    if (countEl) countEl.innerHTML = arCount(shown, PLURAL.biz);
    if (emptyEl) emptyEl.hidden = shown > 0;

    if (sort === 'name') {
      cards.slice().sort((a, b) => a.dataset.name.localeCompare(b.dataset.name, 'ar')).forEach((c) => catGrid.appendChild(c));
    } else if (sort === 'area') {
      cards.slice().sort((a, b) => (a.dataset.area || 'ي').localeCompare(b.dataset.area || 'ي', 'ar')).forEach((c) => catGrid.appendChild(c));
    }
    const url = new URL(location.href);
    if (area) url.searchParams.set('area', area); else url.searchParams.delete('area');
    if (activeSub) url.searchParams.set('sub', activeSub); else url.searchParams.delete('sub');
    history.replaceState(null, '', url);
  };

  subChips.forEach((chip) => chip.addEventListener('click', () => {
    activeSub = chip.dataset.subFilter || '';
    subChips.forEach((c) => c.setAttribute('aria-pressed', String((c.dataset.subFilter || '') === activeSub)));
    apply();
  }));
  if (areaSel) areaSel.addEventListener('change', apply);
  if (sortSel) sortSel.addEventListener('change', apply);
  const reset = qs('#resetFilters');
  if (reset) reset.addEventListener('click', () => {
    activeSub = '';
    if (areaSel) areaSel.value = '';
    subChips.forEach((c) => c.setAttribute('aria-pressed', String((c.dataset.subFilter || '') === '')));
    apply();
  });

  const params = new URL(location.href).searchParams;
  const initArea = params.get('area');
  const initSub = params.get('sub');
  if (initArea && areaSel) areaSel.value = initArea;
  if (initSub) {
    activeSub = initSub;
    subChips.forEach((c) => c.setAttribute('aria-pressed', String((c.dataset.subFilter || '') === activeSub)));
  }
  apply();
}

/* ---------- صفحة النشاط ---------- */
const hoursTable = qs('[data-hours]');
if (hoursTable) {
  try {
    const days = JSON.parse(hoursTable.dataset.hours);
    const open = isOpenNow({ ok: true, days });
    const pill = qs('[data-open-pill]');
    const text = qs('[data-open-text]');
    if (pill && text) {
      if (open === null) { pill.hidden = true; }
      else {
        pill.classList.toggle('closed', !open);
        text.textContent = open ? 'مفتوح دلوقتي' : 'مقفول دلوقتي';
      }
    }
    const wd = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date());
    const map = { Sat: 'sat', Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri' };
    const row = hoursTable.querySelector('tr[data-day="' + map[wd] + '"]');
    if (row) row.classList.add('today');
  } catch (e) {}
}

const shareBtn = qs('[data-share]');
if (shareBtn) {
  shareBtn.addEventListener('click', async () => {
    const data = { title: document.title, url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(location.href); toast('تم نسخ الرابط'); }
    } catch (e) {
      try { await navigator.clipboard.writeText(location.href); toast('تم نسخ الرابط'); } catch (err) { toast('مش قادر أنسخ الرابط'); }
    }
  });
}
