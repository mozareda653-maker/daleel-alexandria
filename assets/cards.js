/* كرت النشاط: نفس القالب في البناء (Node) وفي المتصفح */
import { escapeHtml, catStyle, ICONS, phonePretty, waLink, normAr, isArabicish } from './lib.js';

export function monogram(name) {
  const n = String(name || '').trim().replace(/^ال/, '');
  const ch = n.charAt(0);
  return escapeHtml(ch || '؟');
}

/* صورة الكرت: مسار محلي داخل الريبو + شارة «صورة تعبيرية» */
export function cardMedia(b, rel = '') {
  if (!b || !b.img) return '';
  const base = `${rel}assets/img/${b.img}`;
  const alt = b.img_alt || 'صورة تعبيرية للنشاط';
  return `<figure class="card-media">
    <img src="${base}-480.webp" srcset="${base}-480.webp 480w, ${base}-900.webp 900w" sizes="(min-width:760px) 42vw, 92vw" width="900" height="600" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">
    <figcaption class="img-note">صورة تعبيرية</figcaption>
  </figure>`;
}

export function renderCard(b, opts = {}) {
  const href = opts.href || '#';
  const st = catStyle(b.category_main || b.category_sub);
  const catLine = [b.category_sub, b.category_main].filter(Boolean).map(escapeHtml).join(' · ');
  const area = (b.area || '').trim();
  const telNum = b.phone_intl ? '+' + b.phone_intl : (b.phone_short || '');
  const tel = telNum ? `tel:${escapeHtml(telNum)}` : '';
  const wa = b.whatsapp ? waLink(b.phone_business, `مرحبًا، وصلت لصفحتكم على دليل إسكندرية`) : '';
  const rawDesc = (b.short_description || '').trim();
  const desc = rawDesc && rawDesc.length >= 14 && isArabicish(rawDesc) && normAr(rawDesc) !== normAr(b.category_sub) && normAr(rawDesc) !== normAr(b.category_main) ? rawDesc : '';
  const subline = desc ? '' : (b.address || '').trim();
  const media = cardMedia(b, opts.rel || '');
  return `<article class="biz-card reveal" style="--cat:${b.is_featured ? 'var(--coral)' : 'var(--ink-45)'}" data-id="${escapeHtml(b.id)}" data-area="${escapeHtml(area)}" data-sub="${escapeHtml(b.category_sub || '')}" data-name="${escapeHtml(b.name)}" data-featured="${b.is_featured ? 1 : 0}">
  ${b.is_featured ? '<span class="badge-featured">مميز</span>' : ''}
  ${media}
  <div class="biz-card-top">
    <div class="tile" style="--g:${st.g}" aria-hidden="true">${monogram(b.name)}</div>
    <div class="biz-head">
      <h3 class="biz-name" dir="auto"><a class="stretched" href="${escapeHtml(href)}">${escapeHtml(b.name)}</a></h3>
      ${catLine ? `<div class="biz-cat">${catLine}</div>` : ''}
    </div>
  </div>
  ${desc ? `<p class="biz-desc">${escapeHtml(desc)}</p>` : (subline ? `<p class="biz-desc biz-addr" dir="auto">${escapeHtml(subline)}</p>` : '')}
  <div class="biz-meta">
    ${area ? `<span class="chip chip-area">${ICONS.pin}${escapeHtml(area)}</span>` : ''}
    ${b.phone_business ? `<span class="chip chip-phone" dir="ltr">${ICONS.phone}${escapeHtml(b.phone_intl ? phonePretty(b.phone_business) : b.phone_business)}</span>` : ''}
  </div>
  <div class="biz-actions">
    ${tel ? `<a class="mini-btn" href="${tel}" data-track="call">${ICONS.phone}اتصال</a>` : ''}
    ${wa ? `<a class="mini-btn wa" href="${escapeHtml(wa)}" target="_blank" rel="noopener" data-track="whatsapp">${ICONS.whatsapp}واتساب</a>` : ''}
    <a class="mini-btn" href="${escapeHtml(href)}">التفاصيل</a>
  </div>
</article>`;
}

export function searchHaystack(b) {
  return normAr([b.name, b.category_main, b.category_sub, b.area, b.address, b.short_description].filter(Boolean).join(' '));
}
