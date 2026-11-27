# محیط توسعه، استقرار و عملیات

## محیط‌ها

local، staging و production دیتابیس، bucket، secret و callback جدا دارند. دادهٔ واقعی production به لپ‌تاپ و staging کپی نشود. در local از PostgreSQL/PostGIS و سرویس‌های آزمایشی استفاده شود. ابزار package manager در T02 انتخاب و lockfile commit شود.

### محیط local (T03، 2026-11-16)

`compose.yaml` سه سرویس دارد: PostgreSQL 18 با PostGIS 3.7 (`postgis/postgis:18-3.7-alpine`؛ دیتابیس `catbuzz` و `catbuzz_test` هر دو با افزونهٔ postgis)، Redis 8.8.4 با `noeviction` و AOF برای BullMQ، و SeaweedFS 4.51 به‌عنوان storage سازگار با S3 با دو bucket `catbuzz-private` و `catbuzz-public`. MinIO تصویر Docker عمومی منتشر نمی‌کند و انتخاب نشد. چون کد فقط با API استاندارد S3 کار می‌کند، provider واقعی staging/production (D12) مستقل از این انتخاب است. همهٔ پورت‌ها فقط روی 127.0.0.1 باز هستند و رمزهای compose مقدار محلی عمومی‌اند، نه secret. دستورها در README آمده‌اند. staging تا تعیین D12 (محل میزبانی) باز است.

## متغیرهای نمونه

`DATABASE_URL`، `REDIS_URL`، `AUTH_SECRET`، `APP_ORIGIN`، `STORAGE_ENDPOINT`، `STORAGE_BUCKET_PRIVATE`، `STORAGE_BUCKET_PUBLIC`، `STORAGE_ACCESS_KEY`، `STORAGE_SECRET_KEY`، `SMS_PROVIDER_KEY` یا `EMAIL_PROVIDER_KEY`، `PAYMENT_PROVIDER_SECRET`، `PAYMENT_WEBHOOK_SECRET`، `REALTIME_SECRET` و شناسهٔ عمومی نقشه در صورت نیاز.

`.env.example` مقدار واقعی ندارد. متغیر عمومی تنها برای مقداری است که انتشارش مجاز است. شروع development باید نبود سرویس اختیاری را با حالت آزمایشی آشکار مدیریت کند، نه موفقیت جعلی.

## Pipeline

PR → install از lockfile → lint/typecheck → tests مرتبط → build → migration check روی DB موقت → preview/staging → smoke → انتشار مجاز. deploy و migration برنامهٔ rollback دارند. worker و web نسخهٔ قرارداد event سازگار داشته باشند.

## Migration

backup پیش از migration پرریسک، سازگاری expand/contract برای deploy چندمرحله‌ای و حفظ قابلیت خواندن دادهٔ قدیمی. rollback کد به معنی rollback خودکار schema نیست. backfill طولانی job جدا و قابل ازسرگیری باشد. هیچ دستور حذف دیتای واقعی بدون دامنه و مجوز مشخص اجرا نشود.

## پایش

requestId، latency، نرخ خطا، slow query، طول صف، dead-letter، شکست webhook، مغایرت پرداخت، fail اعلان، storage و رشد DB ثبت شوند. لاگ حاوی محتوای خصوصی نباشد. dashboard عملیات با وضعیت مأموریت‌های فوری بدون مسئول و jobهای عقب‌افتاده وجود داشته باشد.

## Runbookهای حداقلی

| رخداد | اقدام |
|---|---|
| قطع provider پرداخت | checkout جدید محدود/غیرفعال، pendingها حفظ، reconciliation پس از اتصال |
| صف اعلان عقب‌افتاده | بررسی worker/Redis، scale یا retry کنترل‌شده، جلوگیری از duplicate |
| خطای tile/geocoder | پیام و لیست جایگزین، cache مجاز طبق قرارداد provider |
| افزایش خطای API | rollback نسخهٔ سازگار، بررسی dependency و correlation logs |
| مغایرت مالی | توقف تسویهٔ مورد اختلاف، بررسی event/provider و entry جبرانی |
| نشت داده | ابطال کلید/grant، توقف مسیر آسیب‌دیده، ثبت رخداد و رفع |
| فایل orphan | job پاکسازی فقط objectهای بدون reference پس از grace period |

## آمادگی انتشار

تصمیم‌های لازم D01/D04/D05/D10/D12/D13/D14 برای قابلیت فعال تعیین شده، مسئولان عملیاتی معرفی شده، backup restore انجام شده، QA بحرانی پاس شده، محتوا و سیاست‌های عمومی آماده و rollout محدود برنامه‌ریزی شده باشد. قابلیت درگاه/ویزیت آماده‌نشده با feature flag صریح غیرفعال بماند و در تحویل ناتمام ثبت شود.

انتشار روی سرویس بیرونی و ارسال واقعی پیام نیازمند مجوز موجود کارفرما در همان جریان کار است. این بسته به‌تنهایی مجوز خرید سرویس یا انتشار محسوب نمی‌شود.

## WebSocket محلی گروه‌ها

پس از `npm run infra:up` و اجرای Next.js، در ترمینال دوم `npm run realtime` را اجرا کنید. سرویس از `.env.local` استفاده می‌کند و به‌صورت پیش‌فرض روی `127.0.0.1:3001` گوش می‌دهد. نشانی قابل دسترسی مرورگر در `CATBUZZ_REALTIME_URL` و Origin مجاز در `APP_ORIGIN` تنظیم می‌شوند. اعلان PostgreSQL بعد از commit همگام‌سازی را آغاز می‌کند و مرورگر در صورت وقفه با cursor از HTTP بازیابی می‌کند. اتصال روی staging به proxy دارای WebSocket و نشانی `wss://` در همان میزبان نیاز دارد.

در آزمون محلی، نام میزبان در نشانی برنامه و نشانی WebSocket باید یکسان باشد تا مرورگر کوکی نشست را همراه اتصال بفرستد. اگر برنامه روی `http://localhost:3100` اجرا می‌شود، نشانی WebSocket را با `ws://localhost` تنظیم کنید.

## worker اعلان‌ها

پس از راه‌اندازی PostgreSQL و Redis، در ترمینال جداگانه `npm run worker` را اجرا کنید. پردازشگر از `.env.local` استفاده می‌کند و هر سه ثانیه outbox و رویدادهای موعدرسیده را بررسی می‌کند. outbox تا پایان تراکنش ثبت اعلان در وضعیت pending می‌ماند؛ صف BullMQ از شناسهٔ همان رویداد و ثبت اعلان از کلید یکتای رویداد و گیرنده استفاده می‌کند. چهار تلاش با فاصلهٔ افزایشی انجام می‌شود. job شکست‌خورده در مجموعهٔ failed صف `catbuzz-outbox` برای رسیدگی نگه‌داری و وضعیت آن در PostgreSQL هم ثبت می‌شود.

یادآوری در بازهٔ ۳۰ دقیقه قبل تا یک روز بعد از موعد، فقط برای مسئول نوبت زمان‌بندی‌شده است. تغییر زمان، نسخهٔ قبلی رویداد را از اعتبار می‌اندازد. مهلت ثبت‌شدهٔ گزارش فوری مبناست؛ وقتی مهلت وجود ندارد، پیش‌فرض ۳۰ دقیقه پس از ثبت است. مقادیر دقیقه‌ها قابل تنظیم‌اند. اعلان فوریت فقط برای حساب‌های فعال درج‌شده در هر دو فهرست CATBUZZ_ESCALATION_RECIPIENT_IDS و TRIAGE_REVIEWER_IDS ساخته می‌شود. پیش‌فرض فهرست گیرندگان خالی است. گذشت مهلت وضعیت گزارش را تغییر نمی‌دهد. کانال اجراشده in_app است.

worker در همان چرخه، نظرهای کور نگهداری را پس از گذشت ۱۴ روز از پایان نگهداری منتشر می‌کند. اگر هر دو طرف زودتر نظر بدهند، API آن‌ها را در همان تراکنش منتشر می‌کند.

### دسترسی پنل عملیات

پنل `/operations` از حساب کاربری قابل دسترسی است. شناسهٔ UUID حساب‌های فعال مجاز را از طریق `CREDENTIAL_REVIEWER_IDS` برای صلاحیت، `OWNERSHIP_REVIEWER_IDS` برای ادعای مالکیت، `COUNSELING_REVIEWER_IDS` برای تخصیص مشاور و `CAREGIVER_REVIEWER_IDS` برای محتوای نگهدارنده و تخلف نگهداری تنظیم کنید. دسترسی به درخواست‌های سرپرستی بر اساس مالکیت آگهی در دیتابیس تعیین می‌شود. در تخصیص مشاور، مسئول صف شناسهٔ حساب مشاور را وارد می‌کند و سرور صلاحیت و رضایت معتبر را بررسی می‌کند.
