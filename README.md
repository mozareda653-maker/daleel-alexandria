# دليل إسكندرية — موقع دليل الأعمال والخدمات

موقع ساكن (static) بالكامل: عربي RTL، موبايل أولًا، بدون قاعدة بيانات مدفوعة وبدون اشتراكات.
البيانات في ملف CSV واحد، والأمر `node build.mjs` بيولّد كل صفحات الموقع منه.

---

## 1) الملفات

```
index.html                 الرئيسية (مولّدة)
c/<التصنيف>/index.html      صفحة كل تصنيف رئيسي (مولّدة)
b/<النشاط>/index.html       صفحة كل نشاط (مولّدة)
offers/index.html           العروض (مولّدة)
add/index.html              نموذج «أضف نشاطك» (مولّدة)
data/businesses.csv         ← ملف البيانات الأساسي (عدّل هنا)
data/offers.json            العروض (مصفوفة JSON)
data/businesses.json        نسخة للبحث الفوري (مولّدة)
assets/                     التصميم والسكربتات والخطوط
build.mjs                   سكربت البناء
sitemap.xml robots.txt manifest.webmanifest  (مولّدة)
```

> الصفحات اللي مكتوب عليها «مولّدة» مش بتتعدل بإيدك. عدّل الـCSV أو `build.mjs` وشغّل البناء.

## 2) تحديث البيانات

1. عدّل `data/businesses.csv` (أو صدّره من لوحة التحكم).
2. شغّل:

```bash
node build.mjs
```

3. ارفع الملفات اللي اتغيرت على الاستضافة.

أعمدة الـCSV المطلوبة (الأسماء الإنجليزية أو العربية، الاتنين مقبولين):

| العمود | إجباري | ملاحظات |
|---|---|---|
| `name` | ✔ | اسم النشاط |
| `category_main` | ✔ | التصنيف الرئيسي |
| `category_sub` | | التصنيف الفرعي |
| `address` | | الشارع |
| `area` | | المنطقة (الفلترة بتشتغل على المتوفر بس) |
| `phone_business` | | رقم النشاط المعلن، أكتر من رقم بينهم `;` |
| `working_hours` | | بصيغة OpenStreetMap زي `Mo-Sa 10:00-23:00` أو `24/7` |
| `website` | | |
| `social_links` | | روابط مفصولة بفاصلة |
| `short_description` | | لازم تكون عربية، الوصف المخلوط بكلمات إنجليزية بيتجاهله الموقع |
| `source_url` | | رابط مصدر المعلومة |
| `verified_at` | | تاريخ التحقق `YYYY-MM-DD` |
| `lat` / `lon` | | إحداثيات الخريطة |
| `is_featured` | | `1` تظهر في «أنشطة مميزة» |
| `is_published` | | `0` تخفيها من الموقع |

## 3) لوحة التحكم

- اللوحة بتشتغل في المتصفح: إضافة، تعديل، حذف، تمييز، مراجعة إضافات الزوار، إدارة العروض، استيراد CSV، وتصدير CSV/JSON.
- التعديلات بتتحفظ في متصفحك (`localStorage`). عشان تظهر للناس: صدّر `businesses.csv` → استبدل `data/businesses.csv` → `node build.mjs` → ارفع الموقع.

## 4) النشر

**GitHub Pages**

```bash
git add . && git commit -m "update data" && git push
```
الموقع هيبقى على `https://<username>.github.io/<repo>/`.
بعد النشر، غيّر `SITE.url` في أول `build.mjs` لرابط الموقع، وشغّل البناء تاني.

**Cloudflare Pages** — ارفع المجلد كما هو، مفيش أمر بناء مطلوب.

**معاينة محلية**

```bash
python3 -m http.server 8000
# افتح http://localhost:8000
```
مهم: افتح الموقع من سيرفر، مش بالدبل كليك على الملف، لأن البحث بيقرأ `data/businesses.json`.

## 5) الـSEO

- كل صفحة فيها `title` و`description` و`canonical` و`og:` بالعربي.
- بيانات منظمة: `LocalBusiness` لكل نشاط، و`BreadcrumbList` للتصنيفات، و`WebSite` + `SearchAction` للرئيسية.
- `sitemap.xml` و`robots.txt` بيتولّدوا تلقائيًا.

## 6) الإحصائيات

الموقع ساكن، فمفيش سيرفر يعدّ الزوار. الموجود:

- نقرة اتصال / واتساب / اتجاهات بتتسجل محليًا وبتظهر في تبويب «الإحصائيات» في اللوحة (للمتصفح ده بس).
- لأرقام كل الزوار: فعّل Cloudflare Web Analytics (مجاني، من غير كوكيز) على الدومين. للـevents المخصصة، اربط `window.DALEEL_ANALYTICS = (type, id) => {...}` في `assets/app.js`.

## 7) ترخيص البيانات

بيانات الأنشطة مبنية على OpenStreetMap © مساهمو OpenStreetMap، متاحة تحت رخصة
[ODbL](https://opendatacommons.org/licenses/odbl/). نسبة المصدر ظاهرة في فوتر الموقع وفي كل صفحة نشاط.
