/* أدوات مشتركة بين البناء (Node) والمتصفح: تطبيع عربي، شرائح، هواتف، CSV */

export const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/* تحويل الأرقام لأرقام عربية-هندية */
export function arNum(v) {
  return String(v == null ? '' : v).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
}

export function toLatinDigits(s) {
  return String(s == null ? '' : s).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

export function stripDiacritics(s) {
  return String(s == null ? '' : s).replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '');
}

/* تطبيع للبحث: همزات، تاء مربوطة، ياء، أرقام، تشكيل */
export function normAr(s) {
  return toLatinDigits(stripDiacritics(s))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/[\u200B-\u200F\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/* كلمات البحث مع إزالة "ال" التعريف حتى يطابق "الفلاح" و"فلاح" */
export function searchTokens(q) {
  const base = normAr(q);
  if (!base) return [];
  const out = new Set();
  for (const w of base.split(' ')) {
    if (!w) continue;
    out.add(w);
    if (w.length > 3 && w.startsWith('ال')) out.add(w.slice(2));
    if (w.length > 3 && w.startsWith('و')) out.add(w.slice(1));
  }
  return [...out];
}

export function matchesQuery(haystackNorm, q) {
  const tokens = searchTokens(q);
  if (!tokens.length) return true;
  return tokens.every((t) => haystackNorm.includes(t));
}

export function slugify(s) {
  const base = stripDiacritics(String(s == null ? '' : s))
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return base.slice(0, 64).replace(/-$/g, '') || 'item';
}

export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* رقم دولي لمصر: 0104... -> 20104... */
export function phoneIntl(raw) {
  let d = toLatinDigits(String(raw == null ? '' : raw)).replace(/[^\d+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('20')) return d;
  if (d.startsWith('0')) return '20' + d.slice(1);
  if (d.length === 10 && d.startsWith('1')) return '20' + d;
  return d;
}

export function phonePretty(raw) {
  const intl = phoneIntl(raw);
  if (!intl) return '';
  if (intl.startsWith('20')) {
    const rest = intl.slice(2);
    if (rest.startsWith('1') && rest.length === 10) return `0${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}`;
    if (rest.startsWith('3')) return `0${rest.slice(0, 1)} ${rest.slice(1, 5)} ${rest.slice(5)}`;
    return `0${rest}`;
  }
  return intl;
}

export function waLink(raw, text) {
  const intl = phoneIntl(raw);
  if (!intl) return '';
  const q = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${intl}${q}`;
}

/* روابط السوشيال: تقبل نص مفصول بفواصل أو JSON */
export function parseSocial(raw) {
  if (!raw) return [];
  let parts = [];
  const s = String(raw).trim();
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      parts = arr.map((x) => (typeof x === 'string' ? x : x && x.url)).filter(Boolean);
    } catch { parts = []; }
  }
  if (!parts.length) parts = s.split(/[\s,;|]+/).filter(Boolean);
  const out = [];
  const seen = new Set();
  for (let p of parts) {
    p = p.trim().replace(/[)،.]+$/, '');
    if (!p) continue;
    let url = p;
    if (!/^https?:\/\//i.test(url)) {
      if (/^(www\.)?(facebook|fb)\./i.test(url)) url = 'https://' + url.replace(/^www\./, '');
      else if (/^[a-z0-9._-]+$/i.test(url)) continue;
      else url = 'https://' + url.replace(/^\/+/, '');
    }
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { continue; }
    if (!/^[\w.-]+\.[a-z]{2,}$/i.test(host)) continue;
    const key = host + new URL(url).pathname;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ url, host, label: socialLabel(host) });
  }
  return out;
}

export function socialLabel(host) {
  if (host.includes('facebook') || host === 'fb.com') return 'فيسبوك';
  if (host.includes('instagram')) return 'إنستجرام';
  if (host.includes('tiktok')) return 'تيك توك';
  if (host.includes('twitter') || host === 'x.com') return 'إكس';
  if (host.includes('youtube') || host.includes('youtu.be')) return 'يوتيوب';
  if (host.includes('whatsapp') || host === 'wa.me') return 'واتساب';
  if (host.includes('linkedin')) return 'لينكدإن';
  if (host.includes('t.me') || host.includes('telegram')) return 'تيليجرام';
  if (host.includes('google')) return 'جوجل';
  if (host.includes('tripadvisor')) return 'تريب أدفايزر';
  return host;
}

export function normalizeWebsite(raw) {
  let w = String(raw == null ? '' : raw).trim();
  if (!w) return '';
  if (/^https?:\/\//i.test(w)) return w;
  return 'https://' + w.replace(/^\/+/, '');
}

/* ---------- CSV ---------- */
export function parseCSV(text) {
  let s = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((x) => String(x).trim() !== ''));
  if (!clean.length) return [];
  const head = clean[0].map((h) => String(h).replace(/^\uFEFF/, '').trim());
  return clean.slice(1).map((r) => {
    const o = {};
    head.forEach((h, i) => { o[h] = String(r[i] == null ? '' : r[i]).trim(); });
    return o;
  });
}

export function toCSV(rows, columns) {
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const head = columns.join(',');
  const body = rows.map((r) => columns.map((c) => esc(r[c])).join(',')).join('\n');
  return '\uFEFF' + head + '\n' + body + '\n';
}

/* ---------- التصنيفات: أيقونات وألوان ---------- */
const CAT_ICONS = {
  /* شوكة وسكينة */
  food: '<path d="M8 3v8M6 3v4a2 2 0 0 0 4 0V3M8 11v10"/><path d="M16 3v18"/><path d="M16 3c-1.7 2-2.5 4-2.5 6.4 0 2.3.8 4.2 2.5 5.6"/>',
  /* شنطة تسوق */
  shop: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.2a3 3 0 0 1 6 0V8"/>',
  /* كبسولة دواء */
  pharmacy: '<rect x="3.6" y="8.4" width="16.8" height="7.2" rx="3.6" transform="rotate(-45 12 12)"/><path d="M9.1 14.9l5.8-5.8"/>',
  /* صليب عيادة */
  medical: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
  /* حقيبة مكتب */
  building: '<rect x="3" y="7.5" width="18" height="12.5"/><path d="M9 7.5V5h6v2.5"/><path d="M3 13h18"/>',
  /* كتاب مفتوح */
  edu: '<path d="M4 5.5h5.5A2.5 2.5 0 0 1 12 8v11a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 5.5h-5.5A2.5 2.5 0 0 0 12 8v11a2.5 2.5 0 0 1 2.5-2.5H20z"/>',
  /* كوباية مناسبات */
  party: '<path d="M6.5 3h11l-1.2 6.2a4.4 4.4 0 0 1-8.6 0z"/><path d="M12 13.5V20M8.5 20h7"/>',
  /* عجلة ضبط/صيانة */
  tools: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/>',
  /* عربية */
  car: '<path d="M4 15.5h16M5.6 15.5l1.5-4.8A2 2 0 0 1 9 9.2h6a2 2 0 0 1 1.9 1.5l1.5 4.8"/><circle cx="7.6" cy="17.8" r="1.5"/><circle cx="16.4" cy="17.8" r="1.5"/>',
  default: '<path d="M12 21s-6.5-4.8-6.5-10.2A6.5 6.5 0 0 1 12 4.3a6.5 6.5 0 0 1 6.5 6.5C18.5 16.2 12 21 12 21z"/>',
};

const CAT_RULES = [
  { re: /مطعم|كافي|كافيه|مقهى|قهوة|طعام|أكل|اكل|مأكول|حلوي|حلويات|فطار|مشويات|بيتزا|فرن|مخبز|عصير|ايس|آيس/, icon: 'food' },
  { re: /صيدلي|أدوية|ادوية|فارما/, icon: 'pharmacy' },
  { re: /عياد|طبيب|أطباء|اطباء|مستشفى|معمل|تحاليل|أسنان|اسنان|صح|علاج|مركز طبي|نظارات|بصريات/, icon: 'medical' },
  { re: /محل|متجر|تسوق|ملابس|أحذية|احذية|عطور|جوال|موبايل|إلكترون|الكترون|أثاث|اثاث|ذهب|مجوهرات|سوبر|بقالة|هايبر/, icon: 'shop' },
  { re: /شرك|مكتب|مقاول|استشار|محاسب|عقار|تأمين|تامين|شحن|لوجست|سياح|سفر|بنك|صراف/, icon: 'building' },
  { re: /تدريب|كورس|كورسات|تعليم|مركز تدريب|مدرس|أكاديم|اكاديم|لغات|حضان|مدرس/, icon: 'edu' },
  { re: /قاع|مناسبات|أفراح|افراح|حفلات|زفاف|تصوير|ديكور/, icon: 'party' },
  { re: /فني|صيانة|سباك|كهربا|نجار|تكييف|خدمات|ورشة|حداد|نقاش|ألمنيوم|الومنيوم/, icon: 'tools' },
  { re: /سيار|توكيل|معرض سيار|بنشر|إطارات|اطارات|غسيل سيار/, icon: 'car' },
];

export function catStyle(name) {
  const n = String(name || '');
  for (const r of CAT_RULES) if (r.re.test(n)) return { icon: r.icon, g: r.g };
  return { icon: 'default', g: 'linear-gradient(140deg,#14a2ae,#075059)' };
}

export function catIconSvg(kind) {
  const path = CAT_ICONS[kind] || CAT_ICONS.default;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export const ICONS = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-5.2-7-11a7 7 0 1 1 14 0c0 5.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3h3l1.5 4.5-2 1.5a12 12 0 0 0 6 6l1.5-2L21 14.5v3a2.5 2.5 0 0 1-2.7 2.5A16.5 16.5 0 0 1 4 5.7 2.5 2.5 0 0 1 6.5 3z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.6 2 2.2 6.4 2.2 11.84c0 1.9.52 3.66 1.44 5.18L2 22l5.12-1.6a9.8 9.8 0 0 0 4.92 1.32c5.44 0 9.84-4.4 9.84-9.84C21.88 6.4 17.48 2 12.04 2zm0 17.9c-1.62 0-3.14-.44-4.44-1.2l-.32-.2-3.04.94.96-2.96-.2-.32a8.1 8.1 0 0 1-1.26-4.32c0-4.5 3.66-8.14 8.16-8.14 4.5 0 8.14 3.64 8.14 8.14 0 4.5-3.64 8.06-8 8.06zm4.5-6.1c-.24-.12-1.44-.7-1.66-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1.02-.38-1.94-1.2-.72-.64-1.2-1.42-1.34-1.66-.14-.24-.02-.38.1-.5.12-.12.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.2-.46-.4-.4-.54-.4h-.46c-.16 0-.42.06-.64.3-.22.24-.84.82-.84 2s.86 2.32.98 2.48c.12.16 1.7 2.6 4.12 3.64.58.24 1.02.38 1.38.48.58.18 1.1.16 1.52.1.46-.06 1.44-.58 1.64-1.14.2-.56.2-1.04.14-1.14-.06-.1-.22-.16-.46-.28z"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M8 8l4-4 4 4"/><path d="M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-1.5 4L16 12H5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4l6 2 6-2v14l-6 2-6-2-6 2V6l6-2z"/><path d="M9 4v14M15 6v14"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5 1-4.7 4.6 1.1 6.4-5.8-3.1-5.8 3.1 1.1-6.4L2.6 9.5l6.5-1L12 2.6z"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M18 16l.9 2.1L21 19l-2.1.9L18 22l-.9-2.1L15 19l2.1-.9L18 16z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z"/><path d="M14 3v5h5"/></svg>',
};

/* ---------- صيغ الجمع العربية ---------- */
export const PLURAL = {
  biz: { one: 'نشاط', two: 'نشاطان', few: 'أنشطة', many: 'نشاط' },
  cat: { one: 'تصنيف', two: 'تصنيفان', few: 'تصنيفات', many: 'تصنيف' },
  area: { one: 'منطقة', two: 'منطقتان', few: 'مناطق', many: 'منطقة' },
  offer: { one: 'عرض', two: 'عرضان', few: 'عروض', many: 'عرض' },
  mainAdj: { one: 'رئيسي', two: 'رئيسيان', few: 'رئيسية', many: 'رئيسي' },
  result: { one: 'نتيجة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة' },
};

export function arWord(n, forms) {
  const num = Number(n) || 0;
  if (num === 1) return forms.one;
  if (num === 2) return forms.two;
  if (num >= 3 && num <= 10) return forms.few;
  return forms.many;
}

export function arCount(n, forms) {
  return arNum(n) + ' ' + arWord(n, forms);
}

/* ترتيب نتائج البحث بحسب أهمية المكان اللي اتطابق فيه */
export function scoreMatch(b, q) {
  const tokens = searchTokens(q);
  if (!tokens.length) return 0;
  const name = normAr(b.name);
  const sub = normAr(b.category_sub);
  const main = normAr(b.category_main);
  const area = normAr(b.area);
  const addr = normAr(b.address);
  const desc = normAr(b.short_description);
  let score = 0;
  for (const t of tokens) {
    if (name.includes(t)) score += 100;
    else if (sub.includes(t)) score += 45;
    else if (area.includes(t)) score += 40;
    else if (addr.includes(t)) score += 18;
    else if (main.includes(t)) score += 12;
    else if (desc.includes(t)) score += 6;
    else return 0;
  }
  return score;
}

/* هل النص عربي بشكل كافي لعرضه في واجهة عربية؟ (بيرفض الأوصاف المخلوطة بكلمات إنجليزية) */
export function isArabicish(str, min = 0.72) {
  const letters = String(str || '').replace(/[^\p{L}]/gu, '');
  if (!letters) return false;
  const arabic = letters.replace(/[^\u0600-\u06FF]/g, '');
  return arabic.length / letters.length >= min;
}
