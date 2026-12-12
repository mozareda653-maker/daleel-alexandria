/* نموذج «أضف نشاطك»: تحقق + حفظ محلي + إرسال على واتساب + تحميل CSV */
import { toCSV } from './lib.js';

const NL = String.fromCharCode(10);
const COLS = ['name','category_main','category_sub','address','area','phone_business','working_hours','website','social_links','short_description','source_url','verified_at','lat','lon','is_featured','is_published'];
const form = document.getElementById('addForm');
const success = document.getElementById('addSuccess');

const showError = (input, on) => {
  const field = input.closest('.field');
  if (field) field.classList.toggle('err', on);
};

function validPhone(v) {
  const d = String(v || '').replace(/[^0-9]/g, '');
  return d.length >= 8 && d.length <= 15;
}

if (form) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    let ok = true;
    const req = ['name', 'category_main', 'phone_business', 'submitter_name', 'submitter_phone'];
    for (const name of req) {
      const el = form.elements[name];
      if (!el) continue;
      let bad = !String(el.value || '').trim();
      if (!bad && (name === 'phone_business' || name === 'submitter_phone')) bad = !validPhone(el.value);
      showError(el, bad);
      if (bad) ok = false;
    }
    if (!ok) {
      const firstErr = form.querySelector('.field.err input, .field.err select');
      if (firstErr) firstErr.focus();
      return;
    }
    const data = {};
    for (const el of form.elements) {
      if (el.name) data[el.name] = String(el.value || '').trim();
    }
    const row = {
      name: data.name,
      category_main: data.category_main,
      category_sub: data.category_sub,
      address: data.address,
      area: data.area,
      phone_business: data.phone_business,
      working_hours: data.working_hours,
      website: data.website,
      social_links: data.social_links,
      short_description: data.short_description,
      source_url: '',
      verified_at: new Date().toISOString().slice(0, 10),
      lat: '', lon: '', is_featured: '0', is_published: '0',
      submitter_name: data.submitter_name,
      submitter_phone: data.submitter_phone,
      submitted_at: new Date().toISOString(),
    };
    try {
      const key = 'daleel_pending';
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      arr.push(row);
      localStorage.setItem(key, JSON.stringify(arr));
    } catch (err) {}

    const lines = [
      'طلب إضافة نشاط لدليل إسكندرية',
      'الاسم: ' + row.name,
      'التصنيف: ' + row.category_main + (row.category_sub ? ' / ' + row.category_sub : ''),
      row.area ? 'المنطقة: ' + row.area : '',
      row.address ? 'العنوان: ' + row.address : '',
      'التليفون: ' + row.phone_business,
      row.working_hours ? 'المواعيد: ' + row.working_hours : '',
      row.website ? 'الموقع: ' + row.website : '',
      row.social_links ? 'سوشيال: ' + row.social_links : '',
      row.short_description ? 'وصف: ' + row.short_description : '',
      'صاحب النشاط: ' + row.submitter_name + ' — ' + row.submitter_phone,
    ].filter(Boolean);
    const wa = document.getElementById('sendWa');
    if (wa) wa.href = 'https://wa.me/201040544595?text=' + encodeURIComponent(lines.join(NL));

    const dl = document.getElementById('downloadRow');
    if (dl) {
      dl.onclick = () => {
        const csv = toCSV([row], COLS);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'business-' + (row.name || 'new').replace(/\s+/g, '-') + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
    }
    form.hidden = true;
    success.classList.remove('hidden');
    window.scrollTo({ top: success.offsetTop - 100, behavior: 'smooth' });
  });

  form.addEventListener('input', (e) => {
    if (e.target.closest('.field.err')) showError(e.target, false);
  });
}
