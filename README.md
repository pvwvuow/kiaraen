# Kiaraen — اپ اندروید یادگیری لغات انگلیسی

اپ واژگان کیارا، هم‌خانواده با ربات تلگرام `@kiaraENbot`: یک دیتاست و یک
مدل یادگیری مشترک بین اپ و ربات، تا پیشرفت کاربر بین هر دو سینک شود.

> 📚 مستندات کامل در [`docs/`](docs/) — شروع کنید با [معماری](docs/01-architecture.md)
> 🧭 دیتاست یکپارچه اپ/ربات: [`docs/11-unified-curriculum.md`](docs/11-unified-curriculum.md)
> 🚀 چک‌لیست انتشار و قدم‌های داشبورد: [`docs/12-release-checklist.md`](docs/12-release-checklist.md)
> 🎨 رابط کاربری وب داخل اپ: [`web/README.md`](web/README.md)

**وضعیت فعلی:** نسخه `0.10.0` (`versionCode 14`) روی برنچ
`feat/integration-v0.9` — هنوز منتشر نشده و آمادهٔ مارکت نیست؛ موانع باقی‌مانده
در [`docs/12-release-checklist.md`](docs/12-release-checklist.md) آمده‌اند
(فعال‌سازی Google OAuth، متغیرهای Cloudflare ربات، دیپلوی ربات با دستور
صریح، بیلد CI و تست APK روی گوشی).

## مدل یادگیری (مشترک با ربات)

- **کتاب اصلی:** ۶ جلد × ۳۰ درس × ۲۰ لغت = ۳٬۶۰۰ جایگاه (۳٬۵۹۰ لغت یکتا) —
  همان لغت، ترتیب و معنی ربات؛ شناسهٔ درس مثل ربات (`b1u01`).
- **بانک تکمیلی CEFR:** ۳٬۹۴۱ لغت اضافه (A1…C2، ۱۰۱ دسته، ۱۶ مجموعه) برای
  جست‌وجو/موضوع/مجموعه — درس‌ها فقط از کتاب اصلی‌اند.
- درس ۲۰ لغتی ← آزمون فوری ۱۰ سؤالی (قبولی از ۷) ← وضعیت‌های ✅⭐/📝/❌؛
  اشتباه بعدی درس را ❌ می‌کند تا آزمون اشتباهات پاس شود.
- مرور فاصله‌دار SM-2 با پارامترهای ربات، XP (سقف آزمون ۵۰ در روز)،
  جست‌وجو و افزودن دستی لغت، استریک، هدف روزانه، یادآور و نشان‌ها.

## معماری

- **Android (Kotlin + Compose)** با رابط اصلی WebView (`web/kiara-app.html`
  + لایه‌های `kiara-live.js` / `kiara-auth.js` / `kiara-pages.js`) و صفحات
  نیتیو Compose به‌عنوان fallback؛ طراحی زرد زنده + سفید، آیکون‌های
  soft 3D clay بدون قیافه (وب ۴۸، اندروید ۸۷)، روشن و تیره، RTL فارسی.
- **آفلاین‌فرست:** دیتاست داخل APK است؛ یادگیری بدون اینترنت کار می‌کند و
  سینک ابری بعداً انجام می‌شود.
- **حالت مهمان:** بدون هیچ کلیدی اپ کامل کار می‌کند؛ با ساخت حساب، همان
  پیشرفت به حساب منتقل می‌شود.
- **احراز هویت:** ایمیل+رمز، ورود با گوگل (Supabase OAuth + PKCE) و
  ورود/اتصال تلگرام (کد دیپ‌لینک `@kiaraENbot`) — هر سه به یک حساب
  Supabase می‌رسند ([docs/10](docs/10-auth-google-telegram.md)). فعال‌سازی
  نهایی گوگل/تلگرام به قدم‌های داشبورد در docs/12 وابسته است.
- **بک‌اند:** Supabase (Postgres/RLS/Auth) برای حساب و سینک پیشرفت
  (`app_state`) و پیوند تلگرام (`telegram_links`)؛ حذف حساب داخل اپ
  (`delete_own_account`) و صفحهٔ حریم خصوصی هم هست. ربات روی Cloudflare
  Worker + D1 اجرا می‌شود و به همین Supabase وصل می‌شود.
- **امنیت:** RLS روی همهٔ جدول‌های کاربر؛ کلید service_role هرگز در
  اپ/مخزن نیست؛ هیچ سکرتی در ریپو یا چت نمی‌آید — فقط اسم متغیرها.

## شروع سریع (Android Studio)

1. ریپو را کلون کن و در Android Studio باز کن.
2. **Run** بزن — اپ در «حالت مهمان» کامل کار می‌کند (بدون هیچ کلیدی).
3. برای سینک ابری: [`docs/09-supabase-setup.md`](docs/09-supabase-setup.md) و
   [`docs/12-release-checklist.md`](docs/12-release-checklist.md) — بعد
   `local.properties` را مثل `local.properties.example` پر کن و دوباره Run بزن.

## بیلد APK

```bash
# لوکال
gradle :app:assembleDebug

# یا با کلیدهای عمومی Supabase
gradle :app:assembleDebug -Pkiara.supabase.url=https://YOUR-PROJECT.supabase.co -Pkiara.supabase.anonKey=YOUR-ANON-KEY

# روی GitHub Actions: push روی main → APK دیباگ در Artifacts ورک‌فلو Android CI
# نسخه امضاشده: تگ v* → ورک‌فلو Android Release (Secretهای امضا لازم)
```

## تست‌ها

```bash
node scripts/web/test_live.js        # منطق یادگیری/سینک وب
node scripts/web/test_curriculum.mjs # برابری دیتاست اپ و ربات
node scripts/web/test_auth.mjs       # گاردهای احراز هویت/حذف حساب
python3 scripts/audit_extras.py      # سلامت بانک تکمیلی و کاورها
```

## ساختار مخزن

```
app/                    اپ اندروید (Compose + میزبان WebView)
web/                    رابط کاربری وب داخل اپ + privacy.html
content/curriculum.json دیتاست یکپارچه اپ/ربات (schema 2)
content/wordbank/       منبع بانک تکمیلی CEFR (TSV شش سطح)
content-pack.json       پک نسخه‌دار تولیدشده
supabase/migrations/    مایگریشن‌های نسخه‌دار SQL (00001..00008)
supabase/bootstrap.sql  اسکیمای پایه یکجا — برای SQL Editor داشبورد
supabase/tests/         تست‌های pgTAP امنیتی (RLS)
scripts/                پایپ‌لاین محتوا/دیتاست + تست‌های وب
.github/workflows/      CI، Release، مایگریشن، بکاپ هفتگی
design/                 پیش‌نمایش‌های مرجع UI
docs/                   ۱۲ سند معماری/امنیت/دیتاست/انتشار (فارسی)
local.properties.example  الگوی کلیدهای لوکال (خود فایل gitignored است)
```

## قرارداد مهم

پیش از هر تغییر دیتابیس: مایگریشن جدید، نه ویرایش قبلی‌ها.
دیتاست اپ و ربات باید همیشه یکی بماند — بعد از هر تغییر محتوا،
`test_curriculum.mjs` و `audit_extras.py` باید سبز باشند.
هیچ سکرتی (توکن ربات، service_role، پسورد) در ریپو، چت یا اسناد نمی‌آید.
