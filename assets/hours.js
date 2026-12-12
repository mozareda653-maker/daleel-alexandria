/* قراءة مواعيد العمل بصيغة OpenStreetMap وعرضها بالعربي + حساب "مفتوح الآن" */
import { toLatinDigits, arNum } from './lib.js';

export const DAYS = [
  { key: 'sat', ar: 'السبت', osm: ['Sa'] },
  { key: 'sun', ar: 'الأحد', osm: ['Su'] },
  { key: 'mon', ar: 'الاثنين', osm: ['Mo'] },
  { key: 'tue', ar: 'الثلاثاء', osm: ['Tu'] },
  { key: 'wed', ar: 'الأربعاء', osm: ['We'] },
  { key: 'thu', ar: 'الخميس', osm: ['Th'] },
  { key: 'fri', ar: 'الجمعة', osm: ['Fr'] },
];
const OSM_INDEX = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };
const KEY_TO_OSM = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function hm(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 24 || mi > 59) return null;
  return h * 60 + mi;
}

function parseRuleDays(part) {
  const out = [];
  for (const chunk of part.split(',')) {
    const t = chunk.trim();
    if (!t) continue;
    const range = /^([A-Za-z]{2})\s*-\s*([A-Za-z]{2})$/.exec(t);
    if (range) {
      const a = OSM_INDEX[range[1][0].toUpperCase() + range[1][1].toLowerCase()];
      const b = OSM_INDEX[range[2][0].toUpperCase() + range[2][1].toLowerCase()];
      if (a == null || b == null) continue;
      let i = a;
      for (let n = 0; n < 8; n++) {
        out.push(i);
        if (i === b) break;
        i = (i + 1) % 7;
      }
      continue;
    }
    const one = /^([A-Za-z]{2})/.exec(t);
    if (one) {
      const d = OSM_INDEX[one[1][0].toUpperCase() + one[1][1].toLowerCase()];
      if (d != null) out.push(d);
    }
  }
  return out;
}

export function parseHours(raw) {
  const text = toLatinDigits(String(raw == null ? '' : raw)).trim();
  const res = { raw: String(raw == null ? '' : raw), ok: false, is24: false, days: {} };
  for (const d of DAYS) res.days[d.key] = null;
  if (!text) return res;
  if (/24\s*\/\s*7|24h|open 24/i.test(text)) {
    res.ok = true; res.is24 = true;
    for (const d of DAYS) res.days[d.key] = [[0, 1440]];
    return res;
  }
  let any = false;
  for (const rule of text.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    const m = /^([A-Za-z]{2}(?:\s*[-,]\s*[A-Za-z]{2})*)\s*(.*)$/.exec(r);
    if (!m) continue;
    const days = parseRuleDays(m[1]);
    if (!days.length) continue;
    const rest = m[2].trim();
    let slots = null;
    if (/^(off|closed)$/i.test(rest)) slots = null;
    else if (/^open$/i.test(rest) || rest === '') slots = [[0, 1440]];
    else {
      const found = [];
      for (const piece of rest.split(',')) {
        const tm = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(piece.trim());
        if (tm) {
          const a = hm(tm[1]), b = hm(tm[2]);
          if (a != null && b != null) found.push([a, b === 0 ? 1440 : b]);
        }
      }
      if (!found.length) continue;
      slots = found;
    }
    any = true;
    for (const idx of days) {
      const key = DAYS.find((d) => KEY_TO_OSM[d.key] === idx).key;
      res.days[key] = slots;
    }
  }
  res.ok = any;
  return res;
}

export function fmtTime(min) {
  let m = ((min % 1440) + 1440) % 1440;
  let h = Math.floor(m / 60);
  const mi = m % 60;
  const suffix = h < 12 ? 'ص' : 'م';
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return mi ? `${arNum(h12)}:${arNum(String(mi).padStart(2, '0'))} ${suffix}` : `${arNum(h12)} ${suffix}`;
}

export function slotsText(slots) {
  if (!slots) return 'مغلق';
  if (slots.length === 1 && slots[0][0] === 0 && slots[0][1] === 1440) return 'مفتوح ٢٤ ساعة';
  return slots.map(([a, b]) => `${fmtTime(a)} – ${fmtTime(b)}`).join('، ');
}

export function cairoNow(base) {
  const d = base || new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const wd = { Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat' }[get('weekday')];
  let h = parseInt(get('hour'), 10);
  if (h === 24) h = 0;
  return { dayKey: wd, minutes: h * 60 + parseInt(get('minute'), 10) };
}

export function isOpenNow(parsed, now) {
  if (!parsed || !parsed.ok) return null;
  const { dayKey, minutes } = now || cairoNow();
  const todaySlots = parsed.days[dayKey] || null;
  if (todaySlots) {
    for (const [a, b] of todaySlots) {
      if (b === 1440 || b >= a) {
        if (minutes >= a && minutes < b) return true;
      } else if (minutes >= a) return true;
    }
  }
  const idx = DAYS.findIndex((d) => d.key === dayKey);
  const prev = DAYS[(idx + 6) % 7].key;
  const prevSlots = parsed.days[prev] || null;
  if (prevSlots) {
    for (const [a, b] of prevSlots) {
      if (b < a && minutes < b) return true;
    }
  }
  return false;
}
