/* بناء موقع «دليل إسكندرية»: يقرأ data/businesses.csv ويطلع صفحات جاهزة */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './assets/lib.js';
import { DAYS, parseHours, slotsText, fmtTime } from './assets/hours.js';
import { renderCard, searchHaystack } from './assets/cards.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(ROOT, 'data');
const CSV_PATH = path.join(DATA, 'businesses.csv');
const OFFERS_PATH = path.join(DATA, 'offers.json');

export const SITE = {
  name: 'دليل إسكندرية',
  tagline: 'دليل الأعمال والخدمات في الإسكندرية',
  city: 'الإسكندرية',
  // ← غيّر ده لرابط الموقع بعد النشر (بيستخدم في الـcanonical ومشاركة الصفحات)
  url: 'https://mozareda653-maker.github.io/daleel-alexandria',
  phone: '01040544595',
  year: 2026,
};

/* ---------- صور حقيقية محلية (WebP) ---------- */
const CREDITS_PATH = path.join(ROOT, 'assets', 'img', 'credits.json');
const CREDITS = fs.existsSync(CREDITS_PATH) ? JSON.parse(fs.readFileSync(CREDITS_PATH, 'utf8')) : [];
const HERO_IMG = CREDITS.find((c) => c.cat === 'hero') || null;
const CAT_IMGS = {};
for (const c of CREDITS) {
  if (c.cat === 'hero') continue;
  (CAT_IMGS[c.cat] = CAT_IMGS[c.cat] || []).push(c);
}
const CAT_KEYS = [
  [/مطعم|كافي|مقهى|طعام|أكل|حلويات/, 'food'],
  [/صيدلي|أدوية/, 'pharmacy'],
  [/عياد|طبيب|أسنان|مستشفى|معمل|صح/, 'clinic'],
  [/فني|صيانة|سباك|كهربا|نجار|تكييف/, 'repair'],
  [/قاع|مناسبات|أفراح|حفلات/, 'events'],
  [/محل|متجر|تسوق|ملابس|جوال|ذهب|أثاث/, 'shops'],
  [/تدريب|كورس|تعليم|أكاديم|لغات|حضان/, 'training'],
  [/شرك|مكتب|مقاول|عقار|شحن|سياح/, 'offices'],
];
function catKey(name) {
  const n = String(name || '');
  for (const [re, k] of CAT_KEYS) if (re.test(n)) return k;
  return 'shops';
}
function hashStr(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function pickImage(b) {
  const key = catKey(b.category_main || b.category_sub);
  const pool = CAT_IMGS[key] || CAT_IMGS.shops || [];
  if (!pool.length) return null;
  return pool[hashStr(b.slug) % pool.length];
}
/* صورة داخل قالب: نسختان (480 / 900) مع srcset وlazy */
function imgTag(base, { alt = '', sizes = '100vw', cls = '', eager = false, w = 900, h = 600, srcSet = null } = {}) {
  const set = srcSet || `${base}-480.webp 480w, ${base}-900.webp 900w`;
  const src = srcSet ? `${base}-1400.webp` : `${base}-480.webp`;
  return `<img${cls ? ` class="${cls}"` : ''} src="${src}" srcset="${set}" sizes="${sizes}" width="${w}" height="${h}" alt="${L.escapeHtml(alt)}"${eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"'}>`;
}
const CAT_LABEL = { food: 'مطاعم وكافيهات', pharmacy: 'صيدليات', clinic: 'عيادات وأطباء', repair: 'فنيين وصيانة', events: 'قاعات ومناسبات', shops: 'محلات', training: 'مراكز تدريب وكورسات', offices: 'شركات ومكاتب' };

const MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const WEEKDAY_AR = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];

function fmtDate(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  if (!m) return String(iso);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${L.arNum(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${L.arNum(d.getUTCFullYear())}`;
}

/* ---------- قراءة البيانات ---------- */
const COLUMNS = ['name','category_main','category_sub','address','area','phone_business','working_hours','website','social_links','short_description','source_url','verified_at','lat','lon','is_featured','is_published'];

const AR_COLS = {
  'اسم النشاط التجاري': 'name',
  'التصنيف الرئيسي': 'category_main',
  'التصنيف الفرعي': 'category_sub',
  'عنوان النشاط': 'address',
  'المنطقة': 'area',
  'رقم التواصل التجاري المعلن': 'phone_business',
  'مواعيد العمل': 'working_hours',
  'الموقع الإلكتروني': 'website',
  'روابط حسابات التواصل الاجتماعي': 'social_links',
  'وصف مختصر للخدمات': 'short_description',
  'خط العرض': 'lat',
  'خط الطول': 'lon',
  'رابط مصدر المعلومات': 'source_url',
  'تاريخ التحقق من البيانات': 'verified_at',
};

function mapHeaders(rows) {
  return rows.map((r) => {
    const o = {};
    for (const [k, v] of Object.entries(r)) {
      const key = AR_COLS[k.trim()] || k.trim();
      o[key] = v;
    }
    return o;
  });
}

function readCSV() {
  if (!fs.existsSync(CSV_PATH)) return [];
  const txt = fs.readFileSync(CSV_PATH, 'utf8');
  return mapHeaders(L.parseCSV(txt));
}

function readOffers() {
  if (!fs.existsSync(OFFERS_PATH)) return [];
  try {
    const arr = JSON.parse(fs.readFileSync(OFFERS_PATH, 'utf8'));
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function buildBusinesses(rows) {
  const usedSlugs = new Set();
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const name = String(r.name || '').trim();
    if (!name) continue;
    const pub = String(r.is_published == null ? '1' : r.is_published).trim().toLowerCase();
    if (['0', 'false', 'no', 'لا', 'no', 'draft'].includes(pub)) continue;
    const area = String(r.area || '').trim();
    let catMain = String(r.category_main || '').trim();
    const catSub = String(r.category_sub || '').trim();
    // الصيدليات كانت متوسمة جوّه «عيادات وأطباء» — نفصلها تصنيف لوحده
    if (/^صيدلي/.test(catSub) || /^صيدلي/.test(catMain)) catMain = 'صيدليات';
    const dedupe = L.normAr(name) + '|' + L.normAr(area || catMain);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    let slug = L.slugify(name + (area ? '-' + area : ''));
    if (!slug) slug = 'business';
    let uniq = slug, n = 2;
    while (usedSlugs.has(uniq)) { uniq = slug + '-' + n; n++; }
    usedSlugs.add(uniq);
    const phoneRaw = String(r.phone_business || '').trim();
    const phones = phoneRaw.split(/[;؛]+/).map((x) => x.trim()).filter(Boolean);
    const phone = phones[0] || '';
    const digits = L.toLatinDigits(phone).replace(/\D/g, '');
    const isShort = digits.length > 0 && digits.length <= 6;
    const phoneIntl = isShort ? '' : L.phoneIntl(phone);
    const lat = parseFloat(String(r.lat || '').replace(',', '.'));
    const lon = parseFloat(String(r.lon || '').replace(',', '.'));
    const b = {
      id: uniq,
      slug: uniq,
      name,
      category_main: catMain || 'أنشطة أخرى',
      category_sub: catSub,
      address: String(r.address || '').trim(),
      area,
      phone_business: phone,
      phones,
      phone_short: isShort ? phone : '',
      phone_intl: phoneIntl,
      whatsapp: phoneIntl && phoneIntl.startsWith('20') && phoneIntl.length >= 12 ? phoneIntl : '',
      working_hours: String(r.working_hours || '').trim(),
      website: L.normalizeWebsite(r.website),
      social: L.parseSocial(r.social_links),
      social_raw: String(r.social_links || '').trim(),
      short_description: String(r.short_description || '').trim(),
      source_url: String(r.source_url || '').trim(),
      verified_at: String(r.verified_at || '').trim(),
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
      is_featured: /^(1|true|yes|نعم)$/i.test(String(r.is_featured || '').trim()),
      hours: parseHours(r.working_hours),
    };
    b.search = searchHaystack(b);
    out.push(b);
  }
  out.sort((a, b) => (b.is_featured - a.is_featured) || a.category_main.localeCompare(b.category_main, 'ar') || a.name.localeCompare(b.name, 'ar'));
  return out;
}

function buildTaxonomy(businesses) {
  const mains = new Map();
  const areas = new Map();
  for (const b of businesses) {
    const m = b.category_main;
    if (!mains.has(m)) mains.set(m, { name: m, slug: L.slugify(m), count: 0, subs: new Map() });
    const c = mains.get(m);
    c.count++;
    if (b.category_sub) c.subs.set(b.category_sub, (c.subs.get(b.category_sub) || 0) + 1);
    if (b.area) areas.set(b.area, (areas.get(b.area) || 0) + 1);
  }
  const catList = [...mains.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
  const areaList = [...areas.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
  return { catList, areaList };
}

const CAT_INTRO = [
  [/مطعم|كافي|مقهى|طعام|أكل|حلويات/, 'أماكن الأكل والشرب في الإسكندرية: مطاعم، كافيهات، مشويات، حلويات ومخابز. كل مكان بعنوانه ورقمه ومواعيد عمله، وتقدر تتصل أو تبعت واتساب من غير ما تسأل حد.'],
  [/صيدلي|أدوية|ادوية/,
    'صيدليات الإسكندرية: صيدليات ومراكز دواء بعناوينها وأرقامها ومواعيد عملها. تعرف أقرب صيدلية وتتصل بيها على طول.'],
  [/عياد|طبيب|مستشفى|معمل|أسنان|صح/, 'أطباء وعيادات ومراكز طبية في الإسكندرية بكل التخصصات: باطنة، أسنان، جلدية، أطفال، تحاليل وأشعة. العناوين وأرقام الحجز في مكان واحد.'],
  [/محل|متجر|تسوق|ملابس|جوال|ذهب|أثاث/, 'محلات ومتاجر الإسكندرية: ملابس، أحذية، عطور، موبايلات، ذهب وأثاث. تعرف المحل وأين يقع قبل ما تنزل.'],
  [/شرك|مكتب|مقاول|عقار|شحن|سياح/, 'شركات ومكاتب في الإسكندرية: مقاولات، عقارات، شحن، استشارات وخدمات. بيانات تواصل مباشرة مع كل مكتب.'],
  [/تدريب|كورس|تعليم|أكاديم|لغات|حضان/, 'مراكز تدريب وكورسات في الإسكندرية: لغات، حاسب، دورات مهنية وحضانات. شوف المركز وعنوانه ورقمه قبل ما تسجل.'],
  [/قاع|مناسبات|أفراح|حفلات|تصوير/, 'قاعات وأماكن مناسبات في الإسكندرية: أفراح، حفلات، تصوير وديكور. المساحة والعنوان ورقم الحجز.'],
  [/فني|صيانة|سباك|كهربا|نجار|تكييف|ورشة/, 'فنيين وخدمات صيانة في الإسكندرية: كهرباء، سباكة، تكييف، نجارة وألمنيوم. خدمة قريبة منك برقم مباشر.'],
  [/سيار/, 'سيارات في الإسكندرية: معارض، صيانة، إطارات وغسيل.'],
];

function catIntro(name, count) {
  for (const [re, txt] of CAT_INTRO) if (re.test(name)) return txt;
  return `أنشطة وخدمات تحت تصنيف «${name}» في الإسكندرية، مع العناوين وأرقام التواصل ومواعيد العمل.`;
}

/* ---------- قوالب ---------- */
const LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-5.2-7-11a7 7 0 1 1 14 0c0 5.8-7 11-7 11z"/><path d="M12 12.5a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z"/></svg>';

function header(rel, active) {
  const home = rel || './';
  const isActive = (k) => (active === k ? ' aria-current="page"' : '');
  return `<a class="skip-link" href="#main">تخطَّ إلى المحتوى</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="${home}">
      <span class="brand-mark">${LOGO}</span>
      <span>${SITE.name}<small>${SITE.tagline}</small></span>
    </a>
    <nav class="main-nav" aria-label="التنقل الرئيسي">
      <a href="${home}"${isActive('home')}>الرئيسية</a>
      <a href="${home}#categories">التصنيفات</a>
      <a href="${rel}offers/"${isActive('offers')}>العروض</a>
      <a href="${rel}add/"${isActive('add')}>أضف نشاطك</a>
    </nav>
    <div class="header-actions">
      <a class="icon-btn" href="${home}#search" aria-label="ابحث في الدليل">${L.ICONS.search}</a>
      <a class="btn btn-primary btn-sm" href="${rel}add/">أضف نشاطك</a>
      <button class="icon-btn menu-toggle" type="button" data-open-menu aria-label="افتح القائمة" aria-expanded="false" aria-controls="menuSheet">${L.ICONS.menu}</button>
    </div>
  </div>
</header>
<div class="menu-sheet" id="menuSheet" hidden>
  <div class="menu-panel" role="dialog" aria-modal="true" aria-label="القائمة">
    <div class="menu-head">
      <span class="brand"><span class="brand-mark">${LOGO}</span><span>${SITE.name}</span></span>
      <button class="icon-btn" type="button" data-close-menu aria-label="اقفل القائمة">${L.ICONS.close}</button>
    </div>
    <a class="menu-link" href="${home}">الرئيسية ${L.ICONS.chevron}</a>
    <a class="menu-link" href="${home}#categories">التصنيفات ${L.ICONS.chevron}</a>
    <a class="menu-link" href="${rel}offers/">العروض ${L.ICONS.chevron}</a>
    <a class="menu-link" href="${rel}add/">أضف نشاطك ${L.ICONS.chevron}</a>
  </div>
</div>`;
}

function footer(rel, cats, lastUpdate) {
  const home = rel || './';
  const top = cats.slice(0, 5).map((c) => `<li><a href="${rel}c/${c.slug}/">${L.escapeHtml(c.name)}</a></li>`).join('');
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <span class="brand"><span class="brand-mark">${LOGO}</span><span>${SITE.name}<small>${SITE.tagline}</small></span></span>
        <p class="footer-about">دليل محلي لكل اللي محتاجه في الإسكندرية: مطاعم، عيادات، محلات، فنيين، كورسات وقاعات. بيانات متحققة، وأرقام تواصل مباشرة، من غير وسيط.</p>
      </div>
      <div>
        <h4>تصنيفات</h4>
        <ul>${top || '<li><a href="' + home + '#categories">كل التصنيفات</a></li>'}</ul>
      </div>
      <div>
        <h4>الدليل</h4>
        <ul>
          <li><a href="${home}">الرئيسية</a></li>
          <li><a href="${rel}offers/">العروض</a></li>
          <li><a href="${rel}add/">أضف نشاطك</a></li>
          <li><a href="${rel}credits/">حقوق الصور</a></li>
          <li><a href="https://wa.me/20${SITE.phone.replace(/^0/, '')}" target="_blank" rel="noopener">كلمنا على واتساب</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© ${L.arNum(SITE.year)} ${SITE.name}</span>
      <span>${lastUpdate ? 'آخر تحديث للبيانات: ' + lastUpdate : ''}</span>
    </div>
    <p class="odbl">بيانات الأنشطة مبنية على بيانات OpenStreetMap المفتوحة © مساهمو OpenStreetMap، متاحة تحت رخصة <a href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener">ODbL</a>. كل صفحة نشاط فيها رابط مصدر المعلومة وتاريخ التحقق منها.</p>
  </div>
</footer>`;
}

function page({ title, description, rel = '', canonical = '', body, bodyClass = '', extraHead = '', jsonld = null, script = 'assets/app.js', dataInline = '' }) {
  const cssHref = `${rel}assets/style.css`;
  const jsHref = `${rel}${script}`;
  const abs = canonical ? `${SITE.url}${canonical}` : '';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<script>document.documentElement.classList.add("js")</script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${L.escapeHtml(title)}</title>
<meta name="description" content="${L.escapeHtml(description)}">
<meta name="theme-color" content="#075059">
${abs ? `<link rel="canonical" href="${abs}">
<meta property="og:url" content="${abs}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${L.escapeHtml(title)}">
<meta property="og:description" content="${L.escapeHtml(description)}">
<meta property="og:locale" content="ar_EG">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${L.escapeHtml(title)}">
<meta name="twitter:description" content="${L.escapeHtml(description)}">
<link rel="manifest" href="${rel}manifest.webmanifest">
<link rel="icon" href="${rel}assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${rel}assets/icon-192.png">
<link rel="preload" href="${rel}assets/fonts/cairo-1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${cssHref}">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
${extraHead}
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
${body}
${dataInline || ''}
<script type="module" src="${jsHref}"></script>
</body>
</html>
`;
}

function writePage(relPath, html) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html, 'utf8');
}

/* ---------- عناصر مشتركة ---------- */
function hoursTable(b) {
  if (!b.hours.ok) {
    if (b.working_hours) {
      return `<p class="hours-raw">${L.escapeHtml(b.working_hours)}</p>
      <p class="hours-note" style="margin-top:10px">المواعيد دي مكتوبة عندنا بصيغة مختصرة. الأفضل تكلم النشاط تتأكد قبل ما تروح.</p>`;
    }
    return `<p class="hours-note">مواعيد العمل مش متسجلة عندنا للنشاط ده. كلم النشاط تتأكد قبل ما تروح، ولو تعرف المواعيد الصح ابعتلنا من <a href="../../add/">صفحة الإضافة</a> أو من «بلّغ عن بيانات غلط».</p>`;
  }
  const rows = DAYS.map((d) => {
    const slots = b.hours.days[d.key];
    return `<tr data-day="${d.key}"><th scope="row">${d.ar}</th><td><bdi>${L.escapeHtml(slotsText(slots))}</bdi></td></tr>`;
  }).join('');
  return `<div class="hours-head"><span class="open-pill" data-open-pill>${L.ICONS.clock}<span data-open-text>حالة العمل دلوقتي</span></span></div>
  <table class="hours-table" data-hours='${JSON.stringify(b.hours.days)}'>${rows}</table>`;
}

function mapBlock(b) {
  const q = encodeURIComponent([b.name, b.address, b.area, 'الإسكندرية'].filter(Boolean).join(' '));
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${q}`;
  if (b.lat != null && b.lon != null) {
    const d = 0.006;
    const bbox = [b.lon - d, b.lat - d, b.lon + d, b.lat + d].join('%2C');
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${b.lat}%2C${b.lon}`;
    return `<div class="map-frame"><iframe src="${src}" title="خريطة موقع ${L.escapeHtml(b.name)}" loading="lazy" referrerpolicy="no-referrer"></iframe></div>
    <a class="btn btn-outline btn-sm" style="margin-top:12px" href="${gmaps}" target="_blank" rel="noopener">${L.ICONS.map}افتح في خرائط جوجل</a>`;
  }
  return `<div class="map-frame"><div class="map-fallback">${L.ICONS.pin}<p>الإحداثيات مش متسجلة للنشاط ده.</p><a class="btn btn-outline btn-sm" href="${gmaps}" target="_blank" rel="noopener">${L.ICONS.map}دوّر عليه على الخريطة</a></div></div>`;
}

function actionRow(b) {
  const telNum = b.phone_intl ? '+' + b.phone_intl : (b.phone_short || '');
  const tel = telNum ? `tel:${L.escapeHtml(telNum)}` : '';
  const wa = b.whatsapp ? L.waLink(b.phone_business, `مرحبًا، وصلت لصفحتكم على ${SITE.name}`) : '';
  const q = encodeURIComponent([b.name, b.address, b.area, 'الإسكندرية'].filter(Boolean).join(' '));
  const dir = (b.lat != null && b.lon != null)
    ? `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lon}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
  const btns = [];
  if (tel) btns.push(`<a class="biz-action call" href="${tel}" data-track="call">${L.ICONS.phone}<span>اتصال</span></a>`);
  if (wa) btns.push(`<a class="biz-action wa" href="${L.escapeHtml(wa)}" target="_blank" rel="noopener" data-track="whatsapp">${L.ICONS.whatsapp}<span>واتساب</span></a>`);
  btns.push(`<a class="biz-action" href="${dir}" target="_blank" rel="noopener" data-track="directions">${L.ICONS.map}<span>الاتجاهات</span></a>`);
  btns.push(`<button class="biz-action" type="button" data-share>${L.ICONS.share}<span>شارك</span></button>`);
  return `<div class="biz-action-row">${btns.join('')}</div>`;
}

function relatedBlock(b, businesses) {
  const pool = businesses.filter((x) => x.id !== b.id && ((x.category_sub && x.category_sub === b.category_sub) || x.category_main === b.category_main));
  const picks = pool.slice(0, 3);
  if (!picks.length) return '';
  const cards = picks.map((x) => renderCard(x, { href: `../${x.slug}/`, rel: '../../' })).join('\n');
  return `<section class="section" style="padding-bottom:0">
    <div class="section-head"><div><h2 class="section-title">أنشطة <span>قريبة منه</span></h2><p class="section-sub">من نفس التصنيف في الإسكندرية</p></div></div>
    <div class="grid">${cards}</div>
  </section>`;
}

/* ---------- الصفحة الرئيسية ---------- */
function homeBody({ businesses, catList, areaList, offers, topSubs = [] }) {
  const total = businesses.length;
  const withCoords = businesses.filter((b) => b.lat != null && b.lon != null).length;
  const areaOptions = areaList.map((a) => `<option value="${L.escapeHtml(a.name)}">${L.escapeHtml(a.name)} (${L.arNum(a.count)})</option>`).join('');

  return `${header('', 'home')}
<div id="map"></div>
<div class="map-top">
  <div class="map-bar">
    <a class="brand" href="./"><span class="brand-mark">${LOGO}</span><span>${SITE.name}</span></a>
    <div class="map-bar-actions">
      <button class="bar-btn" id="searchBtn" type="button" aria-label="ابحث">${L.ICONS.search}</button>
      <button class="bar-btn" id="geoBtn" type="button" aria-label="قريب مني">${L.ICONS.pin}</button>
      <button class="bar-btn" type="button" data-open-menu aria-label="القائمة">${L.ICONS.menu}</button>
    </div>
  </div>
  <div class="hero-overlay" id="heroOverlay">
    <picture class="hero-media" aria-hidden="true">
      <source media="(max-width:719px)" srcset="assets/img/hero-alex-480.webp 480w, assets/img/hero-alex-800.webp 800w" sizes="100vw">
      <img src="assets/img/hero-alex-1400.webp" srcset="assets/img/hero-alex-800.webp 800w, assets/img/hero-alex-1400.webp 1400w" sizes="100vw" width="1400" height="788" alt="" fetchpriority="high" decoding="async">
    </picture>
    <p class="hero-kicker"><span class="dot"></span><bdi>${L.arNum(total)}</bdi> نشاط متحقّق</p>
    <h1>${SITE.city} كلها<em>في خريطة واحدة</em></h1>
    <form id="searchForm" class="search-field" role="search">
      <span class="s-icon">${L.ICONS.search}</span>
      <label class="visually-hidden" for="q">ابحث عن نشاط أو خدمة</label>
      <input id="q" name="q" type="search" placeholder="مطعم، عيادة، صيدلية…" autocomplete="off" enterkeyhint="search">
      <button class="btn btn-primary" type="submit">ابحث</button>
    </form>
    <p class="hero-hint">صورة الغلاف: كوبري استانلي — تصوير Ahmedherz، ويكيميديا كومنز، CC BY-SA 4.0</p>
  </div>
  <div class="cat-chips" id="categories" role="group" aria-label="فلتر بالتصنيف">
    <button class="cat-chip" type="button" data-cat="" aria-pressed="true">الكل</button>
  </div>
</div>
<section class="sheet" id="sheet" data-state="peek" aria-label="قائمة الأنشطة">
  <div class="sheet-handle" id="sheetHandle" role="button" tabindex="0" aria-label="اسحب القائمة"><span></span></div>
  <div class="sheet-head">
    <p class="sheet-count" id="sheetCount"><bdi>${L.arNum(withCoords)}</bdi> نشاط على الخريطة</p>
    <div class="sheet-tools">
      <label class="visually-hidden" for="areaFilter">فلتر بالمنطقة</label>
      <select id="areaFilter" class="select">
        <option value="">كل المناطق</option>
        ${areaOptions}
      </select>
      <div class="sort-row" role="group" aria-label="ترتيب النتائج">
        <button type="button" data-sort="near" aria-pressed="true">الأقرب</button>
        <button type="button" data-sort="name" aria-pressed="false">أبجدي</button>
        <button type="button" data-sort="open" aria-pressed="false">مفتوح دلوقتي</button>
      </div>
    </div>
    <p class="sheet-credit">بيانات الخريطة © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">مساهمو OpenStreetMap</a>، تحت رخصة ODbL</p>
  </div>
  <div class="sheet-body">
    <ul class="place-list" id="placeList"></ul>
    <div class="place-card" id="placeCard" hidden></div>
  </div>
</section>
`;
}

/* ---------- صفحة تصنيف ---------- */
function categoryBody(cat, businesses, catList, areaList) {
  const items = businesses.filter((b) => b.category_main === cat.name);
  const subs = [...cat.subs.entries()].sort((a, b) => b[1] - a[1]);
  const usedAreas = [...new Set(items.map((b) => b.area).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const subChips = subs.map(([s, n]) => `<button class="subchip" type="button" data-sub-filter="${L.escapeHtml(s)}" aria-pressed="false">${L.escapeHtml(s)} <span><bdi>${L.arNum(n)}</bdi></span></button>`).join('');
  const areaOptions = usedAreas.map((a) => `<option value="${L.escapeHtml(a)}">${L.escapeHtml(a)}</option>`).join('');
  const cards = items.map((b) => renderCard(b, { href: `../../b/${b.slug}/`, rel: '../../' })).join('\n');
  const intro = catIntro(cat.name, items.length);

  const key = catKey(cat.name);
  const hero = (CAT_IMGS[key] || [])[0];
  const heroMedia = hero
    ? `<picture class="page-head-media" aria-hidden="true">
      ${imgTag(`../../assets/img/cat/${key}/1`, { sizes: '100vw', eager: true, w: 1600, h: 900, srcSet: `../../assets/img/cat/${key}/1-900.webp 900w, ../../assets/img/cat/${key}/1-1400.webp 1400w` })}
    </picture>`
    : '';
  return `${header('../../', '')}
<section class="page-head${hero ? ' has-photo' : ''}">
  ${heroMedia}
  <div class="wrap">
    <nav class="breadcrumb" aria-label="مسار التصفح"><a href="../../">الرئيسية</a>${L.ICONS.chevron}<span>${L.escapeHtml(cat.name)}</span></nav>
    <h1 class="page-title">${L.escapeHtml(cat.name)} في ${SITE.city}</h1>
    <p class="page-sub">${L.escapeHtml(intro)}</p>
    <span class="chip"><bdi>${L.arNum(items.length)}</bdi> ${L.arWord(items.length, L.PLURAL.biz)} في التصنيف</span>
    ${hero ? `<span class="hero-tag">صورة تعبيرية</span>` : ''}
  </div>
</section>
<div class="filters">
  <div class="wrap filters-inner">
    <div class="filter-row">
      <label class="visually-hidden" for="areaFilter">فلتر بالمنطقة</label>
      <select class="select" id="areaFilter">
        <option value="">كل المناطق</option>
        ${areaOptions}
      </select>
      <label class="visually-hidden" for="sortSelect">ترتيب</label>
      <select class="select" id="sortSelect">
        <option value="default">الترتيب الافتراضي</option>
        <option value="name">الاسم أ – ي</option>
        <option value="area">بالمنطقة</option>
      </select>
    </div>
    <div class="subchips" role="group" aria-label="فلتر بالتصنيف الفرعي">
      <button class="subchip" type="button" data-sub-filter="" aria-pressed="true">الكل</button>
      ${subChips}
    </div>
  </div>
</div>
<main id="main" class="section">
  <div class="wrap">
    <div class="results-bar"><p class="results-count" id="catCount"><bdi>${L.arNum(items.length)}</bdi> ${L.arWord(items.length, L.PLURAL.biz)}</p></div>
    <div class="grid" id="catGrid">${cards}</div>
    <div class="empty-state" id="catEmpty" hidden>
      <div class="em-icon">${L.ICONS.search}</div>
      <h3>مفيش أنشطة بالفلتر ده</h3>
      <p>جرّب تشيل فلتر المنطقة أو تختار تصنيف فرعي تاني.</p>
      <button class="btn btn-teal" type="button" id="resetFilters">شيل الفلاتر</button>
    </div>
  </div>
</main>
${footer('../../', catList, '')}`;
}

/* ---------- صفحة نشاط ---------- */
function businessBody(b, businesses, catList) {
  const catSlug = L.slugify(b.category_main);
  const st = L.catStyle(b.category_main || b.category_sub);
  const desc = (b.short_description || '').trim();
  const descIsReal = desc && desc.length > 15 && L.isArabicish(desc) && L.normAr(desc) !== L.normAr(b.category_sub) && L.normAr(desc) !== L.normAr(b.category_main);
  const oneLiner = `${b.name}${b.category_sub ? ' — ' + b.category_sub : ''} في ${SITE.city}${b.area ? '، منطقة ' + b.area : ''}.`;
  const socialBtns = b.social.map((s) => `<a class="social-btn" href="${L.escapeHtml(s.url)}" target="_blank" rel="noopener nofollow">${L.ICONS.globe}${L.escapeHtml(s.label)}</a>`).join('');
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([b.name, b.address, b.area, 'الإسكندرية'].filter(Boolean).join(' '))}`;
  const waReport = L.waLink(SITE.phone, `عايز أبلّغ عن بيانات غلط في صفحة: ${b.name} — ${SITE.url}/b/${b.slug}/`);

  const heroImg = pickImage(b);
  const bizMedia = heroImg
    ? `<picture class="biz-hero-media" aria-hidden="true">${imgTag(`../../assets/img/cat/${heroImg.cat}/${heroImg.n}`, { sizes: '100vw', eager: true, w: 900, h: 600 })}</picture>`
    : '';
  return `${header('../../', '')}
<section class="biz-hero${bizMedia ? ' has-photo' : ''}">
  ${bizMedia}
  <div class="wrap">
    <nav class="breadcrumb" aria-label="مسار التصفح">
      <a href="../../">الرئيسية</a>${L.ICONS.chevron}
      <a href="../../c/${catSlug}/">${L.escapeHtml(b.category_main)}</a>${L.ICONS.chevron}
      <span>${L.escapeHtml(b.name)}</span>
    </nav>
    <div class="biz-hero-inner">
      <div class="biz-hero-text">
        <h1 class="biz-title" dir="auto">${L.escapeHtml(b.name)}</h1>
        <p class="biz-meta-line">
          <a href="../../c/${catSlug}/">${L.escapeHtml(b.category_sub || b.category_main)}</a>
          ${b.area ? `<span aria-hidden="true">·</span><span>${L.escapeHtml(b.area)}</span>` : ''}
          ${b.verified_at ? `<span aria-hidden="true">·</span><span class="meta-verified">${L.ICONS.check}بيانات متحققة ${fmtDate(b.verified_at)}</span>` : ''}
          ${bizMedia ? `<span aria-hidden="true">·</span><span class="meta-note">صورة تعبيرية</span>` : ''}
        </p>
      </div>
    </div>
    ${actionRow(b)}
  </div>
</section>
<main id="main">
  <div class="wrap biz-layout">
    <div>
      <section class="panel">
        <h2 class="panel-title">${L.ICONS.doc}عن النشاط</h2>
        <div class="prose"><p>${L.escapeHtml(descIsReal ? desc : oneLiner)}</p></div>
        <div class="kv" style="margin-top:18px">
          ${b.address ? `<div class="kv-row"><span class="kv-key">العنوان</span><span class="kv-val">${L.escapeHtml(b.address)}${b.area ? ' — ' + L.escapeHtml(b.area) : ''}</span></div>` : ''}
          ${b.phone_business ? `<div class="kv-row"><span class="kv-key">التليفون</span><span class="kv-val"><a href="tel:${L.escapeHtml(b.phone_intl ? '+' + b.phone_intl : b.phone_business)}" dir="ltr">${L.escapeHtml(b.phone_intl ? L.phonePretty(b.phone_business) : b.phone_business)}</a></span></div>` : ''}
          ${b.website ? `<div class="kv-row"><span class="kv-key">الموقع</span><span class="kv-val"><a href="${L.escapeHtml(b.website)}" target="_blank" rel="noopener nofollow" dir="ltr">${L.escapeHtml(b.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></span></div>` : ''}
          <div class="kv-row"><span class="kv-key">التصنيف</span><span class="kv-val"><a href="../../c/${catSlug}/">${L.escapeHtml(b.category_main)}</a>${b.category_sub ? ' · ' + L.escapeHtml(b.category_sub) : ''}</span></div>
        </div>
      </section>
      <section class="panel">
        <h2 class="panel-title">${L.ICONS.clock}مواعيد العمل</h2>
        ${hoursTable(b)}
      </section>
      <section class="panel">
        <h2 class="panel-title">${L.ICONS.map}المكان على الخريطة</h2>
        ${mapBlock(b)}
      </section>
    </div>
    <aside>
      <section class="panel">
        <h2 class="panel-title">${L.ICONS.phone}تواصل مع النشاط</h2>
        <div class="form-actions" style="margin-top:0">
          ${b.phone_business ? `<a class="btn btn-teal btn-block" href="tel:${L.escapeHtml(b.phone_intl ? '+' + b.phone_intl : b.phone_business)}" data-track="call">${L.ICONS.phone}اتصل دلوقتي</a>` : ''}
          ${b.whatsapp ? `<a class="btn btn-primary btn-block" href="${L.escapeHtml(L.waLink(b.phone_business, `مرحبًا، وصلت لصفحتكم على ${SITE.name}`))}" target="_blank" rel="noopener" data-track="whatsapp">${L.ICONS.whatsapp}كلمه على واتساب</a>` : ''}
          ${!b.phone_business ? '<p class="prose" style="font-size:15px">النشاط ده مش مسجل رقم تواصل معلن. تقدر توصله من العنوان أو من الخريطة.</p>' : ''}
        </div>
        ${socialBtns ? `<div class="social-row" style="margin-top:16px">${socialBtns}</div>` : ''}
        <a class="report-link" href="${L.escapeHtml(waReport)}" target="_blank" rel="noopener">${L.ICONS.flag}بلّغ عن بيانات غلط</a>
      </section>
      <section class="panel">
        <h2 class="panel-title">${L.ICONS.check}مصدر البيانات</h2>
        <p class="source-note">البيانات متحققة بتاريخ ${b.verified_at ? fmtDate(b.verified_at) : 'غير مسجل'}.</p>
        ${b.source_url ? `<a class="social-btn" href="${L.escapeHtml(b.source_url)}" target="_blank" rel="noopener nofollow">${L.ICONS.globe}مصدر المعلومة</a>` : ''}
        <p class="source-note">بعض البيانات مبنية على OpenStreetMap © مساهمو OpenStreetMap، تحت رخصة ODbL.</p>
      </section>
    </aside>
  </div>
  <div class="wrap">${relatedBlock(b, businesses)}</div>
</main>
${footer('../../', catList, '')}`;
}

/* ---------- صفحة العروض ---------- */
function offersBody(offers, businesses, catList) {
  const cards = offers.map((o) => {
    const biz = businesses.find((b) => b.slug === o.business_slug);
    return `<article class="offer-card reveal">
      <span class="offer-tag">${L.escapeHtml(o.tag || 'عرض')}</span>
      <h3>${L.escapeHtml(o.title)}</h3>
      <p>${L.escapeHtml(o.description || '')}</p>
      <div class="offer-biz">
        <span>${L.escapeHtml(biz ? biz.name : o.business_name || '')}</span>
        ${biz ? `<a href="../b/${biz.slug}/">شوف النشاط ${L.ICONS.arrow}</a>` : ''}
      </div>
      ${o.starts_at || o.ends_at ? `<p class="offer-dates">${o.starts_at ? 'من ' + fmtDate(o.starts_at) : ''}${o.ends_at ? ' لحد ' + fmtDate(o.ends_at) : ''}</p>` : ''}
    </article>`;
  }).join('');
  return `${header('../', 'offers')}
<section class="page-head">
  <div class="wrap">
    <nav class="breadcrumb" aria-label="مسار التصفح"><a href="../">الرئيسية</a>${L.ICONS.chevron}<span>العروض</span></nav>
    <h1 class="page-title">عروض وخصومات في ${SITE.city}</h1>
    <p class="page-sub">عروض منشورة من أصحاب الأنشطة في الدليل. كل عرض بيتأكد قبل ما يتنشر، وبيوضّح صاحبه ومدة صلاحيته.</p>
  </div>
</section>
<main id="main" class="section">
  <div class="wrap">
    ${offers.length ? `<div class="offer-grid">${cards}</div>` : `<div class="empty-state">
      <div class="em-icon">${L.ICONS.sparkle}</div>
      <h3>مفيش عروض منشورة دلوقتي</h3>
      <p>القسم شغال وجاهز، وأول عرض بيتأكد هيظهر هنا لكل زوار الدليل. لو عندك نشاط وعايز تنشر عرض أو خصم، ابعتلنا التفاصيل.</p>
      <a class="btn btn-teal" href="../add/">ابعت عرض نشاطك</a>
    </div>`}
  </div>
</main>
${footer('../', catList, '')}`;
}

/* ---------- صفحة أضف نشاطك ---------- */
function addBody(catList) {
  const opts = catList.map((c) => `<option value="${L.escapeHtml(c.name)}">${L.escapeHtml(c.name)}</option>`).join('');
  return `${header('../', 'add')}
<section class="page-head">
  <div class="wrap">
    <nav class="breadcrumb" aria-label="مسار التصفح"><a href="../">الرئيسية</a>${L.ICONS.chevron}<span>أضف نشاطك</span></nav>
    <h1 class="page-title">أضف نشاطك للدليل</h1>
    <p class="page-sub">املا البيانات الأساسية لنشاطك. كل إضافة بتراجع يدويًا للتأكد من صحتها قبل النشر، ومجانية في مرحلة التأسيس.</p>
  </div>
</section>
<main id="main" class="section">
  <div class="wrap" style="max-width:820px">
    <form class="form-card" id="addForm" novalidate>
      <div class="form-grid">
        <div class="field span-2">
          <label for="f-name">اسم النشاط <span class="req">*</span></label>
          <input id="f-name" name="name" type="text" required autocomplete="organization" placeholder="مثال: مطعم النخيل">
          <span class="err-msg">اكتب اسم النشاط</span>
        </div>
        <div class="field">
          <label for="f-cat">التصنيف الرئيسي <span class="req">*</span></label>
          <select id="f-cat" name="category_main" required>
            <option value="">اختار التصنيف</option>
            ${opts}
            <option value="تصنيف آخر">تصنيف آخر</option>
          </select>
          <span class="err-msg">اختار التصنيف الرئيسي</span>
        </div>
        <div class="field">
          <label for="f-sub">التصنيف الفرعي</label>
          <input id="f-sub" name="category_sub" type="text" placeholder="مثال: مشويات، كافيه، صيدلية">
        </div>
        <div class="field">
          <label for="f-area">المنطقة</label>
          <input id="f-area" name="area" type="text" placeholder="مثال: سموحة، العطارين">
        </div>
        <div class="field">
          <label for="f-address">العنوان</label>
          <input id="f-address" name="address" type="text" placeholder="الشارع ورقم العقار">
        </div>
        <div class="field">
          <label for="f-phone">رقم التواصل التجاري <span class="req">*</span></label>
          <input id="f-phone" name="phone_business" type="tel" inputmode="tel" required dir="ltr" placeholder="01000000000">
          <span class="hint">رقم النشاط المعلن، مش رقم شخصي.</span>
          <span class="err-msg">اكتب رقم صحيح (11 رقم للموبايل أو 8 أرقام للأرضي)</span>
        </div>
        <div class="field">
          <label for="f-hours">مواعيد العمل</label>
          <input id="f-hours" name="working_hours" type="text" placeholder="مثال: كل يوم من 10 ص لـ 12 م">
          <span class="hint">اكتبها بالعربي: من ١٠ الصبح لـ ١٢ بالليل، أو «كل يوم ٢٤ ساعة».</span>
        </div>
        <div class="field">
          <label for="f-site">الموقع الإلكتروني</label>
          <input id="f-site" name="website" type="url" dir="ltr" placeholder="https://">
        </div>
        <div class="field">
          <label for="f-social">روابط السوشيال ميديا</label>
          <input id="f-social" name="social_links" type="text" dir="ltr" placeholder="https://facebook.com/…">
        </div>
        <div class="field span-2">
          <label for="f-desc">وصف مختصر للخدمات</label>
          <textarea id="f-desc" name="short_description" placeholder="اكتب في سطرين: بتقدم إيه، وإيه اللي يميزك"></textarea>
        </div>
        <div class="field">
          <label for="f-your-name">اسمك للمتابعة <span class="req">*</span></label>
          <input id="f-your-name" name="submitter_name" type="text" required placeholder="اسم صاحب النشاط">
          <span class="err-msg">اكتب اسمك</span>
        </div>
        <div class="field">
          <label for="f-your-phone">رقمك للتواصل <span class="req">*</span></label>
          <input id="f-your-phone" name="submitter_phone" type="tel" inputmode="tel" required dir="ltr" placeholder="01000000000">
          <span class="hint">مش بيتنشر، للتواصل معاك بس.</span>
          <span class="err-msg">اكتب رقم صحيح</span>
        </div>
      </div>
      <div class="alert alert-info" style="margin-top:18px">الإضافة بتراجع قبل النشر، وممكن نكلمك نأكد البيانات. مفيش رسوم على الإضافة في مرحلة التأسيس.</div>
      <div class="form-actions">
        <button class="btn btn-primary" type="submit">${L.ICONS.plus}ابعت النشاط للمراجعة</button>
        <a class="btn btn-outline" href="../">رجوع للرئيسية</a>
      </div>
    </form>
    <div class="form-card hidden" id="addSuccess" style="text-align:center">
      <div class="em-icon" style="width:64px;height:64px;border-radius:20px;display:grid;place-items:center;margin:0 auto 16px;background:rgba(13,122,77,.12);color:#0d7a4d">${L.ICONS.check}</div>
      <h2 style="font-size:22px;margin-bottom:8px">وصلنا طلبك</h2>
      <p class="prose" style="margin-bottom:18px">طلبك اتسجل وبيراجع قبل النشر. عشان يوصلك بسرعة، ابعته على واتساب في نفس اللحظة أو حمّل نسخة من البيانات.</p>
      <div class="form-actions" style="justify-content:center">
        <a class="btn btn-primary" id="sendWa" href="#" target="_blank" rel="noopener">${L.ICONS.whatsapp}ابعت على واتساب</a>
        <button class="btn btn-outline" type="button" id="downloadRow">${L.ICONS.doc}حمّل البيانات CSV</button>
        <a class="btn btn-outline" href="../">رجوع للرئيسية</a>
      </div>
    </div>
  </div>
</main>
${footer('../', catList, '')}`;
}

/* ---------- لوحة التحكم ---------- */
function adminBody(catList) {
  return `${header('../', '')}
<main id="main" class="admin-shell">
  <div class="wrap">
    <section class="login-wrap" id="loginWrap">
      <form class="login-card" id="loginForm">
        <h1>لوحة تحكم الدليل</h1>
        <p>الصفحة دي لإدارة أنشطة الدليل وعروضه. اكتب كلمة السر للمتابعة.</p>
        <div class="field">
          <label for="adminPass">كلمة السر</label>
          <input id="adminPass" type="password" autocomplete="current-password" required>
          <span class="err-msg">كلمة السر غلط</span>
        </div>
        <button class="btn btn-primary btn-block" type="submit" style="margin-top:16px">دخول</button>
        <p class="source-note" style="margin-top:16px">الصفحة دي محمية محليًا ومش مرتبطة بسيرفر. اللي بيحمي البيانات فعليًا هو حساب النشر بتاعك.</p>
      </form>
    </section>
    <section id="adminApp" hidden>
      <div class="admin-top">
        <div><h1>إدارة دليل إسكندرية</h1><p class="section-sub" id="adminStatus"></p></div>
        <div style="display:flex;gap:8px"><button class="btn btn-outline btn-sm" type="button" id="logoutBtn">خروج</button></div>
      </div>
      <div class="admin-tabs" role="tablist">
        <button class="admin-tab" role="tab" aria-selected="true" data-tab="biz">الأنشطة</button>
        <button class="admin-tab" role="tab" aria-selected="false" data-tab="pending">إضافات بانتظار المراجعة <span id="pendingBadge"></span></button>
        <button class="admin-tab" role="tab" aria-selected="false" data-tab="offers">العروض</button>
        <button class="admin-tab" role="tab" aria-selected="false" data-tab="io">استيراد وتصدير</button>
        <button class="admin-tab" role="tab" aria-selected="false" data-tab="stats">الإحصائيات</button>
        <button class="admin-tab" role="tab" aria-selected="false" data-tab="settings">الإعدادات</button>
      </div>
      <div class="admin-panel active" data-panel="biz">
        <div class="admin-toolbar">
          <input type="search" id="bizSearch" placeholder="دوّر بالاسم أو المنطقة…">
          <button class="btn btn-teal btn-sm" type="button" id="newBizBtn">${L.ICONS.plus}نشاط جديد</button>
          <button class="btn btn-outline btn-sm" type="button" id="exportCsvBtn">${L.ICONS.doc}تصدير CSV</button>
        </div>
        <div class="table-wrap"><table class="data" id="bizTable"></table></div>
      </div>
      <div class="admin-panel" data-panel="pending">
        <div id="pendingList"></div>
      </div>
      <div class="admin-panel" data-panel="offers">
        <div class="admin-toolbar"><button class="btn btn-teal btn-sm" type="button" id="newOfferBtn">${L.ICONS.plus}عرض جديد</button></div>
        <div class="table-wrap"><table class="data" id="offersTable"></table></div>
      </div>
      <div class="admin-panel" data-panel="io">
        <div class="form-card">
          <h2 class="panel-title">${L.ICONS.doc}استيراد من CSV</h2>
          <p class="prose" style="font-size:15px;margin-bottom:14px">الأعمدة المطلوبة: name, category_main, category_sub, address, area, phone_business, working_hours, website, social_links, short_description, source_url, verified_at (واختياري: lat, lon, is_featured, is_published). الأعمدة العربية مقبولة كمان.</p>
          <input type="file" id="csvFile" accept=".csv,text/csv" style="margin-bottom:12px">
          <div class="field"><label for="csvPaste">أو الصق محتوى CSV هنا</label><textarea id="csvPaste" dir="ltr" style="min-height:120px"></textarea></div>
          <div class="form-actions">
            <button class="btn btn-teal" type="button" id="importMerge">استورد وأضف للموجود</button>
            <button class="btn btn-outline" type="button" id="importReplace">استورد واستبدل الكل</button>
          </div>
          <div id="importResult" style="margin-top:14px"></div>
        </div>
        <div class="form-card" style="margin-top:16px">
          <h2 class="panel-title">${L.ICONS.share}نشر التعديلات</h2>
          <p class="prose" style="font-size:15px">التعديلات بتتسجل في المتصفح ده. عشان تظهر للزوار، صدّر ملف CSV واستبدل <code>data/businesses.csv</code> في مجلد الموقع، وبعدها شغّل <code>node build.mjs</code> وارفع الموقع تاني.</p>
          <div class="form-actions">
            <button class="btn btn-primary" type="button" id="exportCsvBtn2">${L.ICONS.doc}حمّل businesses.csv</button>
            <button class="btn btn-outline" type="button" id="exportJsonBtn">${L.ICONS.doc}حمّل businesses.json</button>
          </div>
        </div>
      </div>
      <div class="admin-panel" data-panel="stats">
        <div class="stat-cards" id="statCards"></div>
        <div class="alert alert-warn">الأرقام دي من المتصفح اللي فاتح اللوحة بس، لأن الموقع ساكن ومفيش سيرفر. لإحصائيات كل الزوار: فعّل Cloudflare Web Analytics (مجاني، من غير كوكيز) على الدومين، وهيظهر لك الزيارات لكل صفحة.</div>
        <div class="table-wrap" style="margin-top:16px"><table class="data" id="statsTable"></table></div>
      </div>
      <div class="admin-panel" data-panel="settings">
        <div class="form-card">
          <h2 class="panel-title">كلمة سر اللوحة</h2>
          <p class="prose" style="font-size:15px">كلمة السر بتتخزن كـhash في <code>assets/admin-config.js</code>. لو غيّرتها هنا، حمّل الملف واستبدله عندك في الموقع.</p>
          <div class="form-grid" style="margin-top:12px">
            <div class="field"><label for="newPass">كلمة سر جديدة</label><input id="newPass" type="password" autocomplete="new-password"></div>
            <div class="field"><label for="newPass2">تأكيد كلمة السر</label><input id="newPass2" type="password" autocomplete="new-password"></div>
          </div>
          <div class="form-actions"><button class="btn btn-teal" type="button" id="changePass">${L.ICONS.check}غيّر وحمّل الملف</button></div>
        </div>
      </div>
    </section>
  </div>
</main>
<div class="modal" id="editModal"><div class="modal-card" id="editModalCard"></div></div>
${footer('../', catList, '')}`;
}


/* ---------- صفحة حقوق الصور ---------- */
function creditsBody(catList) {
  const rows = (list) => list.map((c) => {
    const base = `../assets/img/cat/${c.cat}/${c.n}`;
    const author = c.author
      ? (c.author_url ? `<a href="${L.escapeHtml(c.author_url)}" target="_blank" rel="noopener nofollow">${L.escapeHtml(c.author)}</a>` : L.escapeHtml(c.author))
      : 'غير معروف';
    const src = c.source_url ? `<a href="${L.escapeHtml(c.source_url)}" target="_blank" rel="noopener nofollow">${L.escapeHtml(c.source)}</a>` : L.escapeHtml(c.source);
    const lic = c.license_url ? `<a href="${L.escapeHtml(c.license_url)}" target="_blank" rel="noopener nofollow">${L.escapeHtml(c.license)}</a>` : L.escapeHtml(c.license || '');
    return `<article class="credit-row">
      <img src="${base}-480.webp" width="480" height="320" alt="${L.escapeHtml(c.alt)}" loading="lazy" decoding="async">
      <div>
        <h3>${L.escapeHtml(c.alt)}</h3>
        <p>التصوير: ${author} · المصدر: ${src}${lic ? ` · الرخصة: ${lic}` : ''}</p>
      </div>
    </article>`;
  }).join('');

  const groups = Object.keys(CAT_IMGS).map((key) => `<h2 class="credits-cat">${L.escapeHtml(CAT_LABEL[key] || key)}</h2>
    <div class="credits-grid">${rows(CAT_IMGS[key])}</div>`).join('');

  const hero = HERO_IMG ? `<h2 class="credits-cat">صورة الغلاف</h2>
    <div class="credits-grid">
      <article class="credit-row">
        <img src="../assets/img/hero-alex-480.webp" width="480" height="320" alt="${L.escapeHtml(HERO_IMG.alt)}" loading="lazy" decoding="async">
        <div>
          <h3>${L.escapeHtml(HERO_IMG.alt)}</h3>
          <p>التصوير: ${L.escapeHtml(HERO_IMG.author)} · المصدر: <a href="${L.escapeHtml(HERO_IMG.source_url)}" target="_blank" rel="noopener nofollow">${L.escapeHtml(HERO_IMG.source)}</a> · الرخصة: <a href="${L.escapeHtml(HERO_IMG.license_url)}" target="_blank" rel="noopener nofollow">${L.escapeHtml(HERO_IMG.license)}</a></p>
        </div>
      </article>
    </div>` : '';

  return `${header('../', '')}
<section class="page-head">
  <div class="wrap">
    <nav class="breadcrumb" aria-label="مسار التصفح"><a href="../">الرئيسية</a>${L.ICONS.chevron}<span>حقوق الصور</span></nav>
    <h1 class="page-title">حقوق الصور والمصادر</h1>
    <p class="page-sub">كل صورة في الموقع محمّلة جوّه الريبو بصيغة WebP، مش مربوطة من موقع تاني. تحت كل صورة اسم المصوّر ورابط الصورة الأصلية ورخصتها.</p>
  </div>
</section>
<main id="main" class="section">
  <div class="wrap">
    <p class="credits-note">صور الأنشطة في الدليل مش صور للأنشطة نفسها، لأن مفيش صور متاحة من أصحابها. عشان كده كل صورة من دي مكتوب عليها «صورة تعبيرية» في مكانها، وبتوضّح الخدمة بشكل عام مش المكان بعينه. صورة الغلاف هي صورة حقيقية لكوبري استانلي في الإسكندرية.</p>
    <p class="credits-note">الترخيص المذكور جنب كل صورة هو ترخيص الصورة الأصلية زي ما هو منشور عند المصدر. لو صورة عليها حقوق لصاحبها ومحتاج تتشال، كلمنا وهنستبدلها.</p>
    ${hero}
    ${groups}
  </div>
</main>
${footer('../', catList, '')}`;
}

/* ---------- 404 ---------- */
function notFoundBody(catList) {
  return `${header('', '')}
<main id="main" class="section">
  <div class="wrap" style="max-width:640px">
    <div class="empty-state">
      <div class="em-icon">${L.ICONS.search}</div>
      <h3>الصفحة دي مش موجودة</h3>
      <p>الرابط اللي فتحته مش موجود في الدليل. جرّب ترجع للرئيسية أو تدوّر على اللي محتاجه.</p>
      <a class="btn btn-teal" href="./">الرئيسية</a>
    </div>
  </div>
</main>
${footer('', catList, '')}`;
}

/* ---------- SEO / ملفات مساعدة ---------- */
function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: SITE.url + '/',
    inLanguage: 'ar',
    description: SITE.tagline,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: SITE.url + '/?q={search_term_string}' },
      'query-input': 'required name=search_term_string',
    },
  };
}

function breadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

function businessJsonLd(b) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: b.name,
    url: `${SITE.url}/b/${b.slug}/`,
    description: b.short_description || undefined,
    telephone: b.phone_intl ? '+' + b.phone_intl : (b.phone_short || undefined),
    address: {
      '@type': 'PostalAddress',
      streetAddress: b.address || undefined,
      addressLocality: b.area || SITE.city,
      addressRegion: SITE.city,
      addressCountry: 'EG',
    },
  };
  if (b.lat != null && b.lon != null) ld.geo = { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lon };
  if (b.hours.ok) {
    ld.openingHours = DAYS.filter((d) => b.hours.days[d.key]).map((d) => {
      const osm = { sat: 'Sa', sun: 'Su', mon: 'Mo', tue: 'Tu', wed: 'We', thu: 'Th', fri: 'Fr' }[d.key];
      return `${osm} ` + b.hours.days[d.key].map(([a, c]) => `${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}-${String(Math.floor(c / 60) % 24).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`).join(',');
    });
  }
  if (b.social.length) ld.sameAs = b.social.map((s) => s.url);
  if (b.website) ld.sameAs = [...(ld.sameAs || []), b.website];
  return ld;
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14a2ae"/><stop offset=".55" stop-color="#0d6f7a"/><stop offset="1" stop-color="#062b33"/></linearGradient></defs>
<rect width="192" height="192" rx="42" fill="url(#g)"/>
<path d="M96 152s-46-34-46-72a46 46 0 1 1 92 0c0 38-46 72-46 72z" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>
<circle cx="96" cy="80" r="17" fill="none" stroke="#ffd479" stroke-width="9"/>
</svg>`;

function main() {
  const rows = readCSV();
  const businesses = buildBusinesses(rows);
  const { catList, areaList } = buildTaxonomy(businesses);
  const subCount = new Map();
  for (const b of businesses) {
    if (b.category_sub) subCount.set(b.category_sub, (subCount.get(b.category_sub) || 0) + 1);
  }
  const topSubs = [...subCount.entries()]
    .filter(([, n]) => n >= 4)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
  const offersRaw = readOffers();
  const offers = offersRaw
    .filter((o) => o && (o.title || '').trim())
    .map((o) => ({
      id: o.id || L.slugify(o.title || 'offer'),
      title: String(o.title || '').trim(),
      description: String(o.description || '').trim(),
      tag: String(o.tag || 'عرض').trim(),
      business_slug: String(o.business_slug || '').trim(),
      business_name: String(o.business_name || '').trim(),
      starts_at: String(o.starts_at || '').trim(),
      ends_at: String(o.ends_at || '').trim(),
    }));
  const lastUpdate = businesses.map((b) => b.verified_at).filter(Boolean).sort().pop() || '';
  for (const b of businesses) {
    const im = pickImage(b);
    if (im) { b.img = `cat/${im.cat}/${im.n}`; b.img_alt = im.alt; }
  }

  /* تنظيف الصفحات المولدة القديمة */
  for (const d of ['c', 'b']) {
    const p = path.join(ROOT, d);
    if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
  }

  fs.mkdirSync(DATA, { recursive: true });
  const publicRows = businesses.map((b) => ({
    id: b.id, slug: b.slug, name: b.name,
    category_main: b.category_main, category_sub: b.category_sub,
    area: b.area, address: b.address,
    phone_business: b.phone_business, phone_intl: b.phone_intl, phone_short: b.phone_short,
    whatsapp: b.whatsapp, working_hours: b.working_hours, website: b.website,
    social: b.social, social_links: b.social_raw, short_description: b.short_description,
    source_url: b.source_url, lat: b.lat, lon: b.lon, phones: b.phones.join('; '),
    verified_at: b.verified_at, is_featured: b.is_featured, is_published: 1, search: b.search,
    img: b.img || '', img_alt: b.img_alt || '',
  }));
  fs.writeFileSync(path.join(DATA, 'businesses.json'), JSON.stringify({ updated_at: lastUpdate, count: publicRows.length, businesses: publicRows }, null, 0), 'utf8');

  /* الرئيسية */
  writePage('index.html', page({
    title: `${SITE.name} — دليل الأعمال والخدمات في الإسكندرية`,
    description: `دليل ${SITE.city} المحلي: ${businesses.length} نشاط في ${catList.length} تصنيفات — مطاعم، كافيهات، عيادات، صيدليات، محلات، فنيين، كورسات وقاعات، بأرقام تواصل ومواعيد عمل وعناوين على الخريطة.`,
    canonical: '/',
    body: homeBody({ businesses, catList, areaList, offers, topSubs }),
    bodyClass: 'map-page',
    script: 'assets/map.js',
    extraHead: '<link rel="preload" as="image" href="assets/img/hero-alex-1400.webp" imagesrcset="assets/img/hero-alex-480.webp 480w, assets/img/hero-alex-800.webp 800w, assets/img/hero-alex-1400.webp 1400w" imagesizes="100vw"><script src="assets/leaflet/leaflet.js"></script><script src="assets/leaflet/markercluster.js"></script>',
    dataInline: '<script id="bizData" type="application/json">' + JSON.stringify({ updated_at: lastUpdate, count: publicRows.length, businesses: publicRows }).replace(/</g, '\\u003c') + '</scr' + 'ipt>',
    jsonld: websiteJsonLd(),
  }));

  /* صفحات التصنيفات */
  for (const cat of catList) {
    const items = businesses.filter((b) => b.category_main === cat.name);
    writePage(path.join('c', cat.slug, 'index.html'), page({
      title: `${cat.name} في ${SITE.city} — ${items.length} نشاط | ${SITE.name}`,
      description: `${catIntro(cat.name, items.length)} ${items.length} نشاط في ${SITE.city}.`,
      rel: '../../',
      canonical: `/c/${cat.slug}/`,
      body: categoryBody(cat, businesses, catList, areaList),
      jsonld: breadcrumbJsonLd([
        { name: 'الرئيسية', url: SITE.url + '/' },
        { name: cat.name, url: `${SITE.url}/c/${cat.slug}/` },
      ]),
    }));
  }

  /* صفحات الأنشطة */
  for (const b of businesses) {
    const descBits = [b.category_sub || b.category_main, b.area ? 'منطقة ' + b.area : '', b.phone_business ? 'تليفون ' + (b.phone_intl ? L.phonePretty(b.phone_business) : b.phone_business) : '', 'العنوان ومواعيد العمل على الخريطة'].filter(Boolean);
    writePage(path.join('b', b.slug, 'index.html'), page({
      title: `${b.name}${b.category_sub ? ' — ' + b.category_sub : ''} في ${b.area || SITE.city} | ${SITE.name}`,
      description: `${b.name} — ${descBits.join(' · ')}. صفحة النشاط في ${SITE.name}.`,
      rel: '../../',
      canonical: `/b/${b.slug}/`,
      body: businessBody(b, businesses, catList),
      jsonld: businessJsonLd(b),
    }));
  }

  /* العروض */
  writePage(path.join('offers', 'index.html'), page({
    title: `عروض وخصومات في ${SITE.city} | ${SITE.name}`,
    description: `عروض وخصومات منشورة من أنشطة ${SITE.city} في ${SITE.name}. كل عرض بيتأكد قبل النشر.`,
    rel: '../',
    canonical: '/offers/',
    body: offersBody(offers, businesses, catList),
  }));

  /* أضف نشاطك */
  writePage(path.join('add', 'index.html'), page({
    title: `أضف نشاطك للدليل | ${SITE.name}`,
    description: `ضيف نشاطك مجانًا لدليل ${SITE.city}. املا البيانات ونراجعها قبل النشر.`,
    rel: '../',
    canonical: '/add/',
    body: addBody(catList),
    script: 'assets/add.js',
  }));

  /* لوحة التحكم — بتتولد بس لو WITH_ADMIN=1، ومش بتتنشر على اللينك العام */
  if (process.env.WITH_ADMIN === '1') writePage(path.join('admin', 'index.html'), page({
    title: `لوحة التحكم | ${SITE.name}`,
    description: 'إدارة أنشطة وعروض الدليل.',
    rel: '../',
    canonical: '/admin/',
    body: adminBody(catList),
    script: 'assets/admin.js',
    extraHead: '<meta name="robots" content="noindex, nofollow">',
    bodyClass: 'admin-body',
  }));

  /* حقوق الصور */
  writePage(path.join('credits', 'index.html'), page({
    title: `حقوق الصور والمصادر | ${SITE.name}`,
    description: `مصادر الصور ورخصها في ${SITE.name}: اسم المصوّر ورابط الصورة الأصلية لكل صورة.`,
    rel: '../',
    canonical: '/credits/',
    body: creditsBody(catList),
    jsonld: breadcrumbJsonLd([
      { name: 'الرئيسية', url: SITE.url + '/' },
      { name: 'حقوق الصور', url: `${SITE.url}/credits/` },
    ]),
  }));

  /* 404 */
  writePage('404.html', page({
    title: `الصفحة مش موجودة | ${SITE.name}`,
    description: 'الصفحة المطلوبة مش موجودة في الدليل.',
    body: notFoundBody(catList),
    extraHead: '<meta name="robots" content="noindex">',
  }));

  /* sitemap + robots + manifest + icon */
  const urls = [
    { loc: '/', pri: '1.0' },
    ...catList.map((c) => ({ loc: `/c/${c.slug}/`, pri: '0.8' })),
    { loc: '/offers/', pri: '0.5' },
    { loc: '/add/', pri: '0.5' },
    { loc: '/credits/', pri: '0.3' },
    ...businesses.map((b) => ({ loc: `/b/${b.slug}/`, pri: '0.7' })),
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE.url}${u.loc}</loc>${lastUpdate ? `<lastmod>${lastUpdate}</lastmod>` : ''}<priority>${u.pri}</priority></url>`).join('\n')}
</urlset>`;
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), sitemap, 'utf8');
  fs.writeFileSync(path.join(ROOT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`, 'utf8');
  fs.writeFileSync(path.join(ROOT, 'manifest.webmanifest'), JSON.stringify({
    name: SITE.name, short_name: 'دليل إسكندرية', description: SITE.tagline,
    lang: 'ar', dir: 'rtl', start_url: './', scope: './', display: 'standalone',
    background_color: '#fbf7f0', theme_color: '#075059',
    icons: [{ src: 'assets/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  }, null, 2), 'utf8');
  fs.writeFileSync(path.join(ROOT, 'assets', 'icon.svg'), ICON_SVG, 'utf8');

  const missing = {
    بلا_تليفون: businesses.filter((b) => !b.phone_business).length,
    بلا_مواعيد: businesses.filter((b) => !b.hours.ok).length,
    بلا_منطقة: businesses.filter((b) => !b.area).length,
    بلا_عنوان: businesses.filter((b) => !b.address).length,
    بلا_وصف_حقيقي: businesses.filter((b) => !b.short_description || b.short_description.length < 16).length,
  };
  console.log(`✔ ${businesses.length} نشاط · ${catList.length} تصنيف · ${areaList.length} منطقة · ${offers.length} عرض`);
  console.log('نواقص:', JSON.stringify(missing));
}

main();
