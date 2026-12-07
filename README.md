# بستهٔ شروع پروژه CatBuzz

نسخهٔ 1.0 — تاریخ 2026-11-14 — زبان محصول فارسی و RTL

این بسته برای شروع طراحی تفصیلی و ساخت تهیه شده است. از 2026-11-15 تنها عامل توسعه Claude است (D17). همهٔ قابلیت‌های درخواستی کارفرما در PRD و جدول ردیابی ثبت شده‌اند. نام محصول CatBuzz است (پیش‌تر CATCARE) و ظاهر فعلی موقت است. نسخهٔ وب واکنش‌گرا با Next.js، TypeScript و MVI مبنای پیشنهادی است.

## وضعیت واقعی

نسخهٔ محلی CatBuzz کد اجرایی، migrationهای دیتابیس و آزمون‌های خودکار حساب، پرونده، مأموریت، پیام‌رسانی، همکاری، سرپرستی و آموزش را دارد. وضعیت هر تسک و شواهد پذیرش در [بک‌لاگ](TASKS.md) و [برنامهٔ آزمون](docs/12-QA-ACCEPTANCE.md) ثبت شده‌اند.

برای تحویل و بررسی انتشار، وضعیت فعلی و تصمیم‌های باز را در بخش «بستهٔ تحویل T62» در [راهنمای عملیات](docs/13-DEVOPS.md) ببینید.

## ترتیب مطالعه

1. [BRD](docs/01-BRD.md) برای هدف و قواعد کسب‌وکار.
2. [PRD](docs/02-PRD.md) برای دامنه و معیارهای پذیرش.
3. [تصمیم‌ها و ریسک‌ها](docs/03-DECISIONS-AND-RISKS.md) برای فرض‌ها و موانع انتشار.
4. [UX و طراحی](docs/04-UX-DESIGN.md)، [معماری](docs/05-ARCHITECTURE.md) و [مدل داده](docs/06-DATA-MODEL.md).
5. [API](docs/07-API-CONTRACTS.md) و [گردش‌کارها](docs/08-WORKFLOWS.md).
6. [تسک‌ها](TASKS.md)، [برآورد](docs/14-ESTIMATE.md) و [همکاری عامل‌ها](docs/15-AI-COLLABORATION.md).

## فهرست تکمیلی

- [امنیت و دسترسی](docs/09-SECURITY-AND-ACCESS.md)
- [پرداخت، فاکتور و شفافیت](docs/10-FINANCE.md)
- [دامپزشکی، سرپرستی و مشاوره](docs/11-CARE-AND-COUNSELING.md)
- [برنامهٔ آزمون](docs/12-QA-ACCEPTANCE.md)
- [طراحی حرکت](docs/18-MOTION-DESIGN.md)
- [توسعه، عملیات و انتشار](docs/13-DEVOPS.md)
- [ردیابی نیازها](docs/16-TRACEABILITY.md)
- [منابع و سابقه](docs/17-SOURCES.md)
- [راهنمای عامل‌ها](AGENTS.md)، [راهنمای Claude](CLAUDE.md)، [پرامپت‌های شروع](START-PROMPTS.md)
- [ثبت تغییرات](CHANGELOG.md)
- [تصویر صفحهٔ اول](assets/home-desktop-mobile.png)
- [شرح تولید تصویر](assets/IMAGE-PROMPT.md)
- [متن گفت‌وگوی ارسالی](references/prior-chat.txt)
- [فهرست فایل‌ها و SHA-256](MANIFEST.json)

## شروع عملی

بسته را در پوشهٔ پروژه استخراج کنید. فایل‌های AGENTS.md و CLAUDE.md باید در ریشهٔ مخزن توسعه باقی بمانند. ابتدا T01 تا T04 انجام شوند؛ تصمیم کشور، پرداخت یا ویزیت نباید کار مستقل روی پوسته، مدل داده و دادهٔ آزمایشی را متوقف کند. هر اتصال خارجی تا تعیین ارائه‌دهنده با adapter و دادهٔ آزمایشی علامت‌دار توسعه یابد.

در شروع، شناسهٔ نسخهٔ این بسته و commit اولیه ثبت شود. تغییر دامنه ابتدا در PRD و DECISIONS ثبت و سپس به TASKS و TRACEABILITY منتقل شود. هیچ تسک این بسته از پیش تکمیل‌شده محسوب نمی‌شود.

## اجرای محلی (PowerShell)

پیش‌نیاز: Node.js 20.9 یا جدیدتر (روی 26.5.0 آزمایش شد) و Docker Desktop برای سرویس‌های محلی.

```powershell
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run infra:up     # PostgreSQL/PostGIS، Redis و storage سازگار با S3 (SeaweedFS)
npm run infra:check  # PostGIS در دو دیتابیس، سیاست Redis و bucketها
npm run db:migrate   # ساخت جدول‌ها
# ایمیل‌های فعال‌سازی محلی: http://127.0.0.1:58025 (Mailpit)
npm run db:seed      # دادهٔ نمونهٔ علامت‌دار (فقط local)
npm run test:db      # آزمون migration و قیود روی catbuzz_test
npm run dev          # http://localhost:3000
npm run check        # typecheck + lint + test + build
npm run test:e2e     # Playwright (یک بار: npx playwright install chromium)
npm run infra:down   # توقف سرویس‌ها؛ داده در volume می‌ماند
```

پورت‌های محلی 55432 (DB)، 56379 (Redis) و 58333 (S3) هستند تا با پروژه‌های دیگر روی همان سیستم تداخل نکنند. صفحه‌های نمونهٔ طراحی در `/sample` و `/sample/forms` هستند.

## تعریف تحویل

«پایلوت» یک مرحلهٔ اجرایی با دامنهٔ P1 است. «محصول کامل درخواستی» شامل P1 و P2 است. P3 پیشنهادهای توسعهٔ پیشرفتهٔ گفت‌وگوی قبلی است و برآورد مستقل دارد. انتقال قابلیت بین مراحل تنها با ثبت تصمیم کارفرما انجام شود.
