# قراردادهای API و رخداد

## قرارداد عمومی

پایه `/api/v1`، JSON و schema مشترک. endpointهای زیر قرارداد پیشنهادی برای ساخت‌اند. T06 آن‌ها را به OpenAPI و validator اجرایی تبدیل می‌کند. عملیات ایجاد 201، خواندن/ویرایش موفق 200، حذف موفق بدون body برابر 204 است. 401 برای نبود هویت، 403 برای عدم مجوز، 404 برای منبع ناموجود یا خصوصیِ غیرقابل‌افشا، 409 برای تعارض، 422 برای خطای فیلد و 429 برای محدودیت نرخ استفاده شود.

```json
{"data":{"id":"uuid"},"meta":{"requestId":"uuid","nextCursor":null}}
```

```json
{"error":{"code":"MISSION_FULL","message":"ظرفیت مأموریت تکمیل شده است","fieldErrors":{}},"requestId":"uuid"}
```

cursor پایدار، limit پیش‌فرض 20 و سقف 100؛ ترتیب دارای tie-breaker id است. bounded bbox و zoom اعتبارسنجی شوند. نام و مکان دقیق در cursor عمومی رمزگشایی‌پذیر قرار نگیرد. قرارداد تغییر breaking با نسخه و برنامهٔ مهاجرت ثبت شود.

## پیاده‌سازی اجرایی (T06، 2026-11-16)

- **منبع واحد:** schemaهای zod 4.6.7 در `src/shared/contracts` (common، errors، envelope، auth، users، cats، map، caregivers، placements). route handlerها با همین schemaها اعتبارسنجی می‌کنند و نوع‌های TypeScript از آن‌ها گرفته می‌شود.
- **OpenAPI:** سند 3.1 در `GET /api/v1/openapi.json` از همان schemaها تولید می‌شود (`src/server/http/openapi.ts`). هر عملیات `x-task` دارد و تا ساخت آن تسک فقط قرارداد است.
- **پاسخ و خطا:** `withApi`، `ok`، `parseJson` و `parseQuery` در `src/server/http/respond.ts`. خطای فیلد 422 با پیام فارسی (locale فارسی zod)، JSON خراب 400، خطای ناشناخته 500 بدون جزئیات داخلی و با requestId. پاسخ‌ها پیش‌فرض `no-store` هستند. فهرست کدها و پیام‌ها در `src/shared/contracts/errors.ts` است.
- **cursor:** فقط کلید مرتب‌سازی و id، با امضای HMAC (`CURSOR_SECRET`). cursor دست‌کاری‌شده یا متعلق به secret دیگر 422 `INVALID_CURSOR` می‌گیرد.
- **حریم خصوصی:** آزمون خودکار بررسی می‌کند که DTOهای عمومی هیچ کلید خصوصی (مکان دقیق، تلفن، نشانی، نام واقعی، فاصله و ...) ندارند و فیلد اضافهٔ کوئری حذف می‌شود. `platformVerified` فقط `false` پذیرفته می‌شود (D21).
- schema بقیهٔ endpointها همراه تسک سازندهٔ همان endpoint اضافه می‌شود.

## endpointهای اصلی

| Method / path | مجوز و قرارداد |
|---|---|
| POST /auth/challenges | contact و purpose. ثبت‌نام از فرم سایت نام، نام خانوادگی، نام کاربری، رمز و تکرار آن را در registration می‌فرستد. کد فعال‌سازی به ایمیل ارسال می‌شود و برای فعال‌سازی تلفنی تا راه‌اندازی پیامک پاسخ ۵۰۳ برمی‌گردد. در بازیابی رمز با purpose برابر `password_reset`، ایمیل یا شمارهٔ تأییدشده شناسهٔ حساب است و کد فقط به ایمیل تأییدشدهٔ حساب فعال می‌رسد. |
| POST /auth/verify | challengeId و code؛ یک‌بارمصرف و منقضی‌شونده برای ورود و ثبت‌نام. حساب تازه و مشخصات آن پس از تأیید ایمیل در یک تراکنش ثبت می‌شوند. |
| POST /auth/password/reset | challengeId، code، password و passwordConfirmation. کد بازیابی یک‌بارمصرف است. تغییر رمز و لغو نشست‌های قبلی در یک تراکنش انجام می‌شود. |
| POST /auth/password | ورود حساب فعال با `identifier` (نام کاربری، ایمیل یا شمارهٔ تلفن تأییدشده) و `password`. دارای محدودیت نرخ و بررسی مبدأ است. |
| PUT /me/avatar | عکس خصوصی حساب فعال با محتوای JPEG، PNG یا WebP تا یک مگابایت. سرور عکس را پاک‌سازی و کوچک می‌کند. |
| GET/PATCH /me | پروفایل خود، فیلدهای خصوصی فقط خود فرد |
| GET /me/credentials | وضعیت صلاحیت‌های خود با شناسه، حرفه، وضعیت و تاریخ انقضا؛ پاسخ خصوصی با no-store و بدون مدرک یا شناسهٔ بازبین |
| GET /me/activity | حداکثر ۵۰ فعالیت اخیر حساب فعال، با نوع مأموریت، زمان تأیید و منشأ `mission_review`. فعالیت زمانی نمایش داده می‌شود که تخصیص تکمیل شده و رخداد تأیید پایان از ایجادکنندهٔ مأموریت ثبت شده باشد. |
| GET /credentials/reviews | صف خصوصی حداکثر ۵۰ صلاحیت در انتظار بررسی برای بازبین مجاز، بدون صلاحیت خود بازبین و بدون کلید فایل |
| GET /credentials/{id}/evidence | مدرک آمادهٔ خصوصی JPG یا PDF صلاحیت در انتظار بررسی برای بازبین مجاز؛ PDF دانلود می‌شود، پاسخ no-store است و بازکردن مدرک در audit ثبت می‌شود |
| POST /credentials/{id}/review | فقط بازبین منتخب فعال؛ تغییر pending به verified/rejected یا verified به revoked؛ دلیل ساخت‌یافته اجباری؛ تأیید با تاریخ اعتبار آینده و فایل خصوصی آماده؛ 409 برای وضعیت ناسازگار |
| PUT /me/capabilities | فهرست توانمندی و محدوده؛ صلاحیت vet از این مسیر فعال نشود |
| GET /map | عمومی؛ bbox حداکثر ۲ درجه در هر محور، zoom از ۳ تا ۲۰، needs با ویرگول (حداقل یک نیاز مشترک)؛ خروجی PublicMapItem با حداکثر ۵۰۰ نتیجه و no-store |
| GET /cats | cursor و فیلتر؛ PublicCatSummary |
| POST /cats | حساب فعال؛ mediaIds آماده و متعلق به ثبت‌کننده؛ انتشار عمومی عکس در صورت انتخاب publishPhotos |
| GET/PATCH/DELETE /cats/{id} | پروندهٔ عمومی گربهٔ خیابانی فعال؛ ویرایش یا بایگانی با version توسط ثبت‌کننده |
| POST /cats/{id}/sightings | observedAt، location، precision؛ محدودیت زمان/مکان معتبر |
| GET /cats/{id}/access/location | دسترسی دقیق با assignment یا grant فعال، audit و no-store |
| GET /cats/{id}/similar | حداکثر ۲۰ پروندهٔ خیابانی فعال در سلول عمومی و سلول‌های مجاور هم‌اندازه؛ برای مقایسهٔ دستی |
| POST /cats/{id}/merge-requests | candidateId و reason؛ ثبت در صف بررسی و audit؛ هر جفت پرونده فقط یک درخواست باز |
| GET /cat-merge-reviews | حداکثر ۱۰۰ درخواست باز ادغام به ترتیب ثبت، فقط برای بازبین فعال |
| PATCH /cats/{id}/merge-requests/{mergeId} | بازبین فعال و مستقل در `TRIAGE_REVIEWER_IDS`؛ تصمیم `approve` با `canonicalId` یا `reject`، هر دو با `reason`؛ ثبت پاسخ و audit در یک تراکنش |
| GET /cats/{id} (پروندهٔ ادغام‌شده) | پاسخ ۳۰۷ با `Location` پروندهٔ اصلی، اگر پروندهٔ اصلی عمومی است |
| GET/POST /colonies | فهرست عمومی صفحه‌بندی‌شده و ایجاد توسط حساب فعال |
| GET/PATCH/DELETE /colonies/{id} | خواندن تقریبی، ویرایش نسخه‌دار توسط ثبت‌کننده یا مراقب فعال، بایگانی فقط توسط ثبت‌کننده |
| POST /colonies/{id}/memberships | catId، action، at و version؛ شروع با اختیار کلونی و ثبت‌کنندهٔ گربه، پایان با اختیار کلونی؛ تاریخچه حفظ می‌شود |
| POST /colonies/{id}/caretakers | userId، action و version؛ فقط ثبت‌کنندهٔ کلونی، با سابقهٔ ممیزی |
| GET/POST /help-requests | فهرست خصوصی نویسنده یا صف باز بازبین؛ حساب فعال، نوع، شدت، هدف و حداکثر ۵ عکس خصوصی آماده برای ثبت |
| POST /help-requests/{id}/triage | بازبین مجاز، نسخه، شدت، مسئول فعال و مهلت آینده؛ audit و outbox |
| GET /help-requests/{id} | فقط نویسنده یا بازبین فعلی |
| POST /help-requests/{id}/resolve | فقط مسئول مجاز همان گزارش، با نسخه و پاسخ غیرخالی |
| GET /help-requests/{id}/evidence/{mediaId} | فقط نویسنده یا بازبین فعلی؛ JPEG پاک‌سازی‌شده، private/no-store |
| GET/POST /missions | فهرست برای حساب فعال؛ ایجاد فقط مسئول مجاز گزارش triage‌شده |
| POST /missions/{id}/acceptances | نسخه، نقش، مهارت و ظرفیت؛ صلاحیت دامپزشکی برای vet_visit؛ Idempotency-Key با اعتبار ۲۴ ساعت |
| POST /missions/{id}/updates | نسخه، انصراف یا ثبت نتیجهٔ شرکت‌کننده؛ تأیید پایان توسط ایجادکنندهٔ مجاز پس از ثبت نتایج |
| GET /education | حداکثر ۵۰ نسخهٔ جاری آموزش عمومی با فیلترهای اختیاری `q` و `topic`، نام عمومی بازبین و زمان بازبینی. |
| POST /education | انتشار یک نسخه توسط بازبین فعال triage. بدنه شامل `slug`، `version` قبلی (صفر برای مقالهٔ جدید)، `topic`، `title` و `body` است. برخورد نسخه ۴۰۹ می‌دهد و نسخه‌های قبلی حفظ می‌شوند. |
| GET/POST /hazards | فهرست عمومی حداکثر ۵۰ خطر منتشرشده و ثبت خصوصی گزارش با `clientReportId`، `category` و `description` برای حساب فعال. تکرار همان گزارش رسید موجود را برمی‌گرداند. متن اصلی گزارش و شناسهٔ گزارش‌دهنده در خروجی عمومی نمی‌آیند. |
| GET /admin/hazards | صف گزارش‌ها برای بازبین فعال triage. پارامتر `status` یکی از `pending` (پیش‌فرض) و `published` است. متن اصلی فقط در صف خصوصی ارائه می‌شود. |
| POST /admin/hazards/{id} | بازبین دیگری گزارش را با `action` و `version` رد یا منتشر می‌کند. انتشار نیاز به `summary` عمومی و `cellId` با شبکهٔ درشت `g0.1` دارد. رد گزارش منتشرشده آن را از فهرست عمومی خارج می‌کند. |
| GET /missions/metrics | فقط بازبین triage فعال. برای مأموریت‌های لغونشدهٔ ایجادشده در ۳۰ روز اخیر، شمار کل، شمار تکمیل‌شده، شمار دارای پذیرش و میانگین گرد‌شدهٔ ثانیه تا اولین پذیرش را برمی‌گرداند. بدون پذیرش، میانگین `null` است. پوشش با شمار سلول‌های دارای مأموریت و سلول‌های دارای مأموریت تکمیل‌شده گزارش می‌شود. سلول عمومی هنگام ایجاد مأموریت از کلونی یا پروندهٔ گربهٔ خیابانی ثبت می‌شود. مأموریت بدون سلول در شمار مأموریت‌ها می‌آید و در شمار سلول‌ها وارد نمی‌شود. پاسخ فقط تجمیعی و بدون شناسهٔ منطقه یا کاربر است. |
| GET/POST /groups | گروه عمومی یا محلی با سلول تقریبی؛ گروه پنهان در فهرست عمومی نمایش نمی‌یابد |
| GET/POST /groups/{id}/membership-requests | ثبت درخواست ورود توسط حساب فعال؛ فهرست اعضا و درخواست‌ها فقط برای مدیر و ناظر |
| POST /groups/{id}/membership-requests/review | پذیرش، رد و حذف عضو؛ تغییر نقش و واگذاری مدیریت فقط توسط مدیر |
| DELETE /groups/{id}/membership | خروج خود یا لغو درخواست؛ مدیر ابتدا مدیریت را واگذار می‌کند |
| GET /groups/{id} | جزئیات گروه و عضویت حساب فعال؛ گروه پنهان فقط برای عضو فعال |
| GET /groups/{id}/messages | ۲۰ پیام آخر به‌صورت پیش‌فرض؛ با cursor پیام‌های بعدی به ترتیب قدیمی به جدید، فقط برای عضو فعال |
| POST /groups/{id}/messages | `clientMessageId` و `body`؛ ایجاد ۲۰۱، تکرار همان پیام از همان نویسنده ۲۰۰ و محتوای متفاوت ۴۰۹ |
| WebSocket /realtime/groups/{id} | نشست معتبر، عضویت فعال و Origin مجاز؛ سیگنال `sync` پس از commit و بازیابی پیام با HTTP؛ قطع با کد ۱۰۰۸ هنگام لغو دسترسی |
| WebSocket /realtime/conversations/{id} | فقط دو عضو فعال گفت‌وگوی خصوصی با نشست معتبر و Origin مجاز. سرور پس از اتصال و ثبت پیام، سیگنال `sync` می‌فرستد و پیام‌ها از HTTP گرفته می‌شوند. مسدودسازی اتصال هر دو طرف را با کد ۱۰۰۸ می‌بندد. اعتبار نشست و دسترسی هنگام سیگنال و هر ۱۵ ثانیه دوباره بررسی می‌شود. |
| POST /conversations | شروع گفت‌وگوی دونفره با recipientId. فقط دو حساب فعال. درخواست هم‌زمان از دو طرف یک گفت‌وگو می‌سازد. |
| GET /conversations | فهرست گفتگوهای خصوصی حساب فعال با شناسهٔ گفتگو، نام کاربری طرف مقابل و وضعیت مسدودسازی خود درخواست‌دهنده. |
| POST /conversations/{id}/images | ارسال عکس به‌صورت پیام مستقل با بدنهٔ خام JPEG/PNG/WebP تا ۸ MiB و پارامترهای `clientMessageId` و `size` (تعداد بایت). عکس به JPEG بدون فراداده تبدیل می‌شود. ارسال دوباره با همان شناسه و تصویر همان پیام را برمی‌گرداند. |
| GET /conversations/{id}/images/{messageId} | دریافت JPEG خصوصی بدون cache برای اعضای مجاز همان گفتگو. پیام باید قابل‌مشاهده باشد و مسدودسازی دسترسی هر دو طرف را می‌بندد. تاریخچه فقط نشانگر `hasImage` را دارد. |
| GET/POST /conversations/{id}/messages | تاریخچه و ارسال متن برای دو عضو فعال گفت‌وگوی خصوصی. خروج یکی از طرفین دسترسی خواندن و ارسال را می‌بندد. cursor به همان گفتگو و clientMessageId به همان پیام محدود است. |
| PUT /conversations/{id}/block | با بدنهٔ `{ blocked: boolean }`، عضو فعال وضعیت مسدودسازی خودش را تغییر می‌دهد. مسدودسازی هر کدام از دو طرف، شروع مجدد، خواندن و ارسال را برای هر دو طرف با ۴۰۴ می‌بندد. |
| POST /conversations/{id}/reports | با `messageId`، `category` (abuse, privacy, spam, other) و `description` (۵ تا ۱۰۰۰ نویسه)، پیام قابل‌مشاهدهٔ دریافتی همان گفت‌وگو را گزارش می‌کند. ثبت پس از مسدودسازی هم ممکن است. پاسخ فقط شناسهٔ گزارش را دارد. ارسال دوباره، رسید گزارش باز یا در حال بررسی را برمی‌گرداند. |
| GET /clinics | فهرست صفحه‌بندی‌شده با وضعیت تأیید؛ مختصات، نشانی و تماس فقط با رضایت صریح انتشار |
| GET /clinics/{id} | پروفایل عمومی، ساعات کاری ساختاریافته، منطقهٔ زمانی و خدمات |
| GET/POST /cats/{id}/health-records | خلاصهٔ عمومی بدون جزئیات؛ ثبت گزارش خصوصی و اصلاح با amendsRecordId؛ ثبت حرفه‌ای نیازمند مدرک و مأموریت فعال دامپزشکی است. دستهٔ care_instruction فقط برای ثبت حرفه‌ای پروندهٔ گربهٔ خیابانی است و انتشار عمومی ندارد. |
| GET /cats/{id}/health-records/private | نویسنده، صاحب گربهٔ خانگی یا دامپزشک واجد‌شرایط و مرتبط؛ no-store |
| POST /health-records/{id}/confirm | تأیید مستقل با مجوز دامپزشکی و ثبت audit؛ انتشار اختیاری دسته و روز برای گربهٔ خیابانی |
| GET/POST /cats/{id}/care-logs | ثبت مراقبت غیرپزشکی و خواندن خصوصی توسط نویسنده یا صاحب گربهٔ خانگی |
| POST /uploads/intents | نشست فعال؛ عکس JPEG/PNG/WebP تا ۸ MiB یا ویدئوی MP4 تا ۲۴ MiB؛ URL نسبی امضاشدهٔ قرنطینه با اعتبار ۵ دقیقه |
| PUT /uploads/{id}/content | مالک با همان نشست فعال و token؛ بدنهٔ خام و Content-Type مطابق intent؛ ۲۰۴ |
| POST /uploads/{id}/complete | برای عکس، پاک‌سازی و تبدیل به JPEG و پاسخ ready. برای ویدئو، تأیید بایت‌ها در قرنطینه و پاسخ processing. تکرار درخواست وضعیت جاری processing، ready یا rejected را برمی‌گرداند. |
| GET /uploads/{id}/status | فقط مالک می‌تواند شناسه، MIME و وضعیت فایل را ببیند. ویدئوی قرنطینه‌شده نشانی دریافت ندارد. |
| GET /uploads/{id}/access | مالک عکس آماده؛ URL دانلود امضاشده با اعتبار ۵ دقیقه |
| GET /public-images/{id} | JPEG پاک‌سازی‌شده با رضایت انتشار و اتصال به پروندهٔ خیابانی فعال؛ no-store |
| GET /uploads/{id}/content | مالک و token دانلود؛ فقط JPEG پاک‌سازی‌شده، private/no-store |
| GET/POST /fundraisers | GET با targetKind و targetId فقط درخواست منتشرشده؛ POST با Idempotency-Key در انتظار بررسی. checkoutAvailable در هر دو پاسخ false است |
| GET /funding-reviews | صف درخواست و هزینهٔ در انتظار بررسی برای بازبین فعال مالی |
| POST /fundraisers/{id}/reviews | پذیرش یا رد با reason توسط بازبین مستقل |
| POST /fundraisers/{id}/checkout | amountMinor و Idempotency-Key؛ ایجاد پرداخت pending |
| POST /payments/webhooks/{provider} | raw body، امضا و event id؛ session کاربر لازم نیست |
| GET /payments/{id} | مالک/مالی؛ وضعیت سرور |
| POST /payments/{id}/refund-requests | دلیل و مبلغ؛ policy و سقف قابل‌بازپرداخت |
| GET/POST /expenses | GET بر اساس هدف؛ POST با Idempotency-Key، مبلغ و تصویر خصوصی یا توضیح نبود سند |
| POST /expenses با targetKind=placement | نگهدارنده یا درخواست‌دهندهٔ خانهٔ موقت، هزینهٔ گربهٔ عضو همان نگهداری را با catId و فاکتور اصلی خصوصی ثبت می‌کند. زمان هزینه باید پس از تحویل دوطرفه و در مدت نگهداری باشد. نسخهٔ پوشانده‌شده در صورت ثبت فقط پس از بازبینی مستقل نمایش عمومی دارد. |
| GET /placements/{id}/expenses | فهرست هزینهٔ خانهٔ موقت فعال یا پایان‌یافته برای طرفین. پیوند فاکتور اصلی فقط به ثبت‌کننده داده می‌شود. بازبین مجاز از مسیر مستقل سند را می‌خواند. |
| POST /expenses/{id}/reviews | بازبین مستقل، نتیجه و reason |
| GET /expenses/{id}/invoice | نسخهٔ عمومی پوشانده‌شده پس از تأیید؛ original=true یا preview=true فقط برای ثبت‌کننده یا بازبین مجاز |
| GET/POST /posts | feed cursor، mediaIds و target اختیاری |
| PUT/DELETE /posts/{id}/reaction | یک واکنش کاربر؛ تکرار درخواست بی‌اثر |
| GET/POST /posts/{id}/comments | متن محدود، author و moderation |
| POST /cats/{id}/name-polls | options، closeAt و صاحب اختیار انتخاب نهایی |
| PUT /name-polls/{id}/vote | optionId؛ قبل از closeAt، یک رأی جاری |
| GET/POST /consultation-requests | درخواست عمومی با دادهٔ پالایش‌شده |
| POST /consultation-requests/{id}/offers | vet تأییدشده، رایگان یا شرایط اعلام‌شده |
| POST /consultation-requests/{id}/accept-offer | requester، offerId، version؛ قبول یکی |
| POST /appointments/holds | vetId و slotId؛ expiry و جلوگیری از تداخل |
| POST /appointments/{id}/checkout | hold معتبر؛ مبلغ از سرور |
| POST /appointments/{id}/cancel | policy لغو و outcome مالی |
| GET/POST /adoption-listings | GET حداکثر ۵۰ آگهی باز برای گربهٔ خیابانی قابل نمایش، همراه نام عمومی گربه (`catName`)، برمی‌گرداند. ثبت آگهی با اختیار ثبت‌کنندهٔ پرونده است. |
| GET/PUT /me/adoption-readiness | خواندن و تنظیم نوع آمادگی برای حساب فعال خود کاربر. در PUT فقط یکی از `permanent` و `foster` می‌تواند true باشد. برای موقت، `fromDate` و `toDate` به‌شکل ISO و با ترتیب معتبر الزامی‌اند. برای دائمی یا لغو، هر دو تاریخ null هستند. داده عمومی نیست. |
| GET /adoption-listings/{id}/applications | یادداشت خصوصی فقط برای ثبت‌کنندهٔ آگهی و متقاضی همان درخواست |
| GET /adoption-applications/reviews | صف خصوصی درخواست‌های باز آگهی‌های حساب فعلی؛ متن درخواست فقط برای ثبت‌کنندهٔ آگهی |
| POST /adoption-applications/{id}/decision | تصمیم نسخه‌دار ثبت‌کننده؛ پذیرش با ادعای باز، در حال بررسی یا تأییدشده ممنوع |
| POST /adoption-applications/{id}/placement | ثبت‌کنندهٔ آگهی برای درخواست پذیرفته‌شده، تاریخ تحویل را وارد می‌کند. خانهٔ موقت تاریخ پایان لازم دارد. برنامهٔ تکراری با همان تاریخ‌ها همان شناسه را برمی‌گرداند. ادعای مالکیت حل‌نشده یا هم‌پوشانی با نگهداری فعال مانع ثبت است. |
| GET/POST /lost-found-reports | ثبت و فهرست خصوصی گزارش‌های حساب جاری؛ اتصال به پروندهٔ گربهٔ خانگی فقط با اختیار مالک |
| POST /adoption-listings/{id}/applications | اطلاعات خصوصی متقاضی |
| GET/POST /ownership-claims | ادعاهای خود فرد یا صف بازبین؛ ثبت مدرک خصوصی |
| GET /ownership-claims?catId={id} | وضعیت ادعاهای حساب جاری برای همان پرونده. ادعای باز یا در حال بررسی اول نمایش داده می‌شود. |
| GET /ownership-claims?review=1 | فقط بازبین مجاز؛ ادعاهای باز یا در حال بررسی افراد دیگر، بدون متن یا آدرس مدرک |
| GET /ownership-claims/{id} و /proof | متن و تصویر خصوصی برای مدعی یا بازبین مجاز |
| POST /ownership-claims/{id}/decision | پس‌گرفتن توسط مدعی یا پذیرش/رد نسخه‌دار توسط بازبین؛ پذیرش به‌تنهایی انتقال مالکیت ایجاد نمی‌کند |
| GET/PUT /me/caregiver-profile | پروفایل نگهدارندهٔ خود؛ فیلدهای خصوصی فقط خود فرد |
| POST /me/caregiver-profile/submit | ارسال برای بررسی؛ draft → pending_review |
| PUT /me/caregiver-profile/availability | بازه‌های تاریخ‌دار و روزهای هفتگی ISO از ۱ تا ۷؛ بازهٔ بسته بر زمان باز اولویت دارد |
| GET /caregivers | یکی از area و bbox، به‌همراه فیلترهای from/to، kind، mode، postOp، pricing و حداقل امتیاز. bbox با قالب minLng,minLat,maxLng,maxLat حداکثر دو درجه در هر محور است. پاسخ bbox تنها پروفایل منتشرشده با مرکز سلول عمومی داخل محدوده را برمی‌گرداند و آن مرکز را در publicArea.center می‌گذارد. |
| GET /caregivers/{id} | پروفایل عمومی، خلاصهٔ اعتبار و متن ثابت عدم تأیید |
| GET /caregivers/{id}/reviews | نظرهای منتشرشدهٔ درخواست‌دهندگان قبلی؛ cursor؛ بدون نام واقعی |
| GET /placement-requests | فهرست خصوصی درخواست‌های هر یک از طرفین و شناسهٔ نگهداری پس از پذیرش |
| POST /placement-requests | catIds، caregiverId، kind، mode، from/to؛ Idempotency-Key؛ owned فقط صاحب، foster فقط نقش پرونده |
| POST /placement-requests/{id}/decision | فقط نگهدارنده؛ accept/decline، version و Idempotency-Key؛ تراکنش ظرفیت؛ 409 `CAREGIVER_CAPACITY_FULL` یا `CAT_ALREADY_PLACED` |
| POST /placement-requests/{id}/cancel | هر طرف پیش از تحویل، با reason؛ ابطال grant |
| GET /placements/{id} | دادهٔ خصوصی دو طرف، شناسه و نام نمایشی گربه‌های عضو در cats و وضعیت صریح پرداخت غیرفعال. handoverWindow برای نگهداری در انتظار تحویل با زمان تهران مقدار early، open یا expired دارد. در نگهداری فعال، endConfirmations آخرین نتیجهٔ انتخابی هر طرف را بدون دلیل خصوصی برمی‌گرداند. |
| GET /me/placements | تا ۵۰ نگهداری یا واگذاری حساب فعال، شامل هر دو مسیر آگهی و درخواست نگهداری. موارد فعال اول می‌آیند. پاسخ شامل شناسه، نوع، وضعیت، نقش حساب، بازه و نام‌های نمایشی گربه‌هاست. |
| GET /placements/{id}/care-instructions | آخرین نسخه‌های دستور دامپزشک فقط برای نگهدارنده و مسئول پروندهٔ خانهٔ موقت در وضعیت in_care و داخل بازهٔ نگهداری. پاسخ شامل id، catId، note و occurredAt است و cache نمی‌شود. |
| POST /placements/{id}/medication | ثبت برنامه توسط دامپزشک نویسندهٔ دستور جاری با مدرک و مأموریت فعال. ورودی instructionId، localTime، startDate، endDate برای تکرار و recurrence از نوع once/daily/weekly. زمان محلی تهران و Idempotency-Key الزامی است. نوبت تکراری همان دستور رد می‌شود. |
| GET /placements/{id}/medication | فهرست خصوصی نوبت‌های مرتبط با دستور جاری برای نگهدارنده و مسئول پرونده در بازهٔ فعال. نوبت‌ها در تقویم عمومی یا اعلان عمومی نمایش داده نمی‌شوند. |
| GET /me/foster-medication-options | حداکثر ۱۰۰ دستور جاری نوشته‌شده توسط دامپزشک دارای مدرک و مأموریت فعال، برای گربه‌های حاضر در خانهٔ موقت فعال. پاسخ خصوصی شامل شناسهٔ دستور و نگهداری، نام گربه، متن دستور و بازهٔ نگهداری است. |
| PATCH /placements/{id}/medication/{occurrenceId} | ثبت انجام نوبت فقط توسط نگهدارنده پس از رسیدن زمان نوبت با ورودی version. تکرار همان درخواست تغییری ایجاد نمی‌کند. |
| GET/PUT /placements/{id}/contact | اشتراک یا لغو صریح نشانی یا تلفن تأییدشده پس از پذیرش؛ مشاهده فقط توسط طرف مقابل در مدت مجوز و با audit |
| POST /placement-requests/{id}/cancel | انصراف نسخه‌دار پیش از تأیید تحویل، آزادسازی ظرفیت و ابطال مجوز تماس |
| POST /placements/{id}/complaints | گزارش خصوصی تخلف توسط یکی از دو طرف؛ خطر رفاه مسیر کمک فوری را فعال می‌کند |
| GET /admin/placement-complaints | صف خصوصی بازبین مجاز |
| POST /admin/placement-complaints/{id}/decision | ثبت رسیدگی یا رد گزارش همراه دلیل |
| POST /placements/{id}/handover | تأیید نقش خود، یادداشت و mediaIds اختیاری؛ دو تأیید → in_care |
| GET/POST /placements/{id}/reports | ثبت فقط نگهدارنده در in_care؛ خواندن طرفین و مسئول پرونده |
| GET/POST /placements/{id}/followups | فهرست خصوصی برای دو طرف سرپرستی دائمِ فعال یا پایان‌یافته. در وضعیت فعال، ثبت‌کنندهٔ آگهی تاریخ پیگیری را به وقت تهران پیشنهاد می‌دهد. تکرار همان تاریخ همان رکورد را برمی‌گرداند. |
| PATCH /placements/{id}/followups/{followupId} | نسخه‌دار. سرپرست پیشنهاد را می‌پذیرد، هر طرف می‌تواند پیش از تکمیل رضایت را لغو کند و سرپرست پس از موعد فقط برای پیگیری مورد توافق نتیجه را ثبت می‌کند. یادداشت و نتیجه خصوصی‌اند. |
| POST /placements/{id}/end | تأیید هر دو طرف با outcome یکسان و version؛ returned/adopted/transferred/terminated_early. پایان زودهنگام دلیل ساختاریافته می‌خواهد و هر طرف دلیل خودش را ثبت می‌کند. هر تأیید adopted مستلزم نبود ادعای حل‌نشده و وجود درخواست سرپرستی دائم پذیرفته‌شده برای همهٔ گربه‌های نگهداری است؛ در صورت رد، پاسخ ۴۰۹ با توضیح و بدون تغییر وضعیت یا نسخه برمی‌گردد. |
| انتقال با outcome=transferred | فقط خانهٔ موقت و با destinationId پذیرفته‌شده، برای همان درخواست‌دهنده و همان گربه‌ها با نگهدارندهٔ دیگر. هر دو طرف باید همان مقصد را تأیید کنند. مقصد در انتظار تحویل دوطرفهٔ خودش باقی می‌ماند. |
| POST /placements/{id}/reviews | فقط طرفین پس از ended، یک بار تا 14 روز؛ انتشار کور |
| POST /admin/caregiver-profiles/{id}/decisions | ناظر دارای scope؛ publish/reject/suspend برای کنترل محتوا، reason و audit |
| GET /admin/caregiver-profiles?suspended=1 | فقط ناظر مجاز؛ حداکثر ۵۰ نگهداری پذیرفته‌شده یا در جریان با پروفایل تعلیق‌شده، شامل شناسه‌ها، وضعیت و بازه؛ بدون اطلاعات تماس |
| GET/POST /schedules | برنامه‌های حساب فعال؛ POST با Idempotency-Key و روز آغاز، ساعت محلی و timezone از IANA. برای recurrence روزانه و هفتگی تاریخ پایان حداکثر تا ۳۶۵ روز بعد لازم است |
| PATCH /schedules/{id}/future | مالک و version فعلی؛ جایگزینی نوبت‌های زمان‌بندی‌شده از زمان from و نگهداری سوابق قبلی |
| GET /occurrences | بازهٔ from تا to حداکثر ۳۱ روز برای مالک یا مسئول نوبت |
| PATCH /occurrences/{id} | status یا scheduledAt یا assigneeId به همراه version؛ ویرایش یک نوبت توسط مالک برنامه |
| GET/POST /in-kind-pledges | تعهدهای حساب جاری؛ مقدار اعشاری با واحد؛ ثبت با Idempotency-Key |
| POST /in-kind-pledges/{id}/deliveries | تأیید کامل تعهد توسط مسئول مقصد؛ رسید تکراری همان نتیجه را برمی‌گرداند |
| POST /cats/{id}/relationships | ثبت رابطهٔ مادر و بچه در انتظار بازبینی؛ خودارجاع و رابطهٔ معکوس ممنوع |
| GET /notifications | اعلان‌های حساب فعال، cursor محدود به حساب؛ دادهٔ خصوصی رویداد در پاسخ نیست |
| PATCH /notifications/{id}/read | مالک اعلان؛ زمان نخستین خواندن ثابت می‌ماند |
| GET/PUT /notifications/preferences | ساعات سکوت برای یادآوری به وقت تهران و رضایت اعلان فوری؛ وضعیت مجوز مرورگر از تنظیمات محلی مرورگر خوانده می‌شود |
| GET/POST /counseling-requests | فهرست خصوصی و ثبت درخواست خود فرد؛ دعوت فقط با اشتراک‌گذاری لینک عمومی توسط خود کاربر |
| GET /counseling-requests/{id} | فرد موضوع درخواست یا مشاورِ دارای تخصیص معتبر؛ اطلاعات تماس فقط برای مشاور، در کانال دارای رضایت |
| GET /counseling-requests/reviews | صف تخصیص با رضایت معتبر؛ بدون موضوع، توضیحات و تماس |
| POST /counseling-requests/{id}/assignments | بازبین مجاز، version و مشاور دارای مدرک معتبر |
| POST /counseling-requests/{id}/consents | فرد احرازشده، version درخواست، policyVersion و انتخاب صریح کانال تماس تأییدشده |
| POST /counseling-requests/{id}/revoke-consent | ابطال فوری و لغو jobهای تماس آینده |
| POST /moderation-reports | نوع، target و شرح؛ محرمانه |
| POST /moderation-reports/{id}/decisions | ناظر دارای scope، reason و audit |

## نمونهٔ DTO عمومی نقشه

```json
{
  "id":"cat-uuid",
  "name":"نارنج",
  "publicArea":{"cellId":"public-cell","center":[51.4,35.7],"approximate":true},
  "needs":["medical"],
  "lastSeenAt":"2026-11-14T08:00:00Z",
  "thumbnailUrl":"approved-public-media-url"
}
```

مختصات بالا نمونه است. فیلد exactLocation، ownerPhone، realName و rawExif در این DTO و پاسخ HTML اولیه وجود نداشته باشند.

## Idempotency و تعارض

کلید mutation به actor، endpoint و hash بدنه scope شود. تکرار کلید با بدنهٔ یکسان نتیجهٔ قبلی می‌دهد؛ بدنهٔ متفاوت 409. مدت نگهداری کلید پرداخت بر اساس چرخهٔ provider تعیین شود. درخواست pending و retry موازی با unique constraint کنترل شوند. پذیرش و پرداخت فقط با disable کردن دکمه محافظت نمی‌شوند.

## رخدادهای دامنه

`cat.created`، `sighting.recorded`، `help_request.escalated`، `mission.accepted`، `mission.completed`، `payment.succeeded`، `refund.completed`، `expense.reviewed`، `occurrence.due`، `consent.revoked`، `message.created`، `caregiver_profile.decided`، `placement.requested`، `placement.accepted`، `placement.handed_over`، `placement.report_missing` و `placement.ended`. نشانی و تلفن در payload رخدادهای placement نیست.

## نمونهٔ DTO عمومی نگهدارنده

```json
{
  "id":"caregiver-uuid",
  "username":"sample_caregiver",
  "publicArea":{"cellId":"public-cell","label":"محلهٔ نمونه","approximate":true},
  "serviceKinds":["foster","sitting"],
  "modes":["host_home"],
  "capacity":2,
  "pricing":{"type":"free"},
  "home":{"otherPets":false,"children":false,"postOpCare":true,"medication":["oral"]},
  "trust":{"source":"user_reviews","platformVerified":false,"reviewsCount":0,"averageRating":null,"completedPlacements":0}
}
```

مقادیر نمونه‌اند. address، phone، realName، private geography و فاصلهٔ دقیق در این DTO وجود ندارند. averageRating تا رسیدن به 3 نظر null است. platformVerified همیشه false است (D21).

هر رخداد eventId، version، occurredAt، aggregateId و payload حداقلی دارد. اطلاعات تماس و شرح مشاوره در event عمومی قرار نگیرد. outbox در transaction اصلی نوشته می‌شود. webhook امضاشده ابتدا ثبت پایدار و سپس پردازش idempotent می‌شود.
### نظرسنجی نام

| مسیر | قرارداد |
|---|---|
| GET /cats/{id}/name-polls | آخرین نظرسنجی پروندهٔ خیابانی فعال و گزینه‌ها، یا null. تعداد رأی هر گزینه پس از مهلت منتشر می‌شود. هویت رأی‌دهندگان و رأی‌های فردی برگردانده نمی‌شود. |
| POST /cats/{id}/name-polls | ثبت‌کنندهٔ فعال پروندهٔ خیابانی فعال می‌تواند با ۲ تا ۱۰ نام یکتا و تاریخ پایان آینده یک نظرسنجی باز کند. هر پرونده هم‌زمان یک نظرسنجی باز دارد. |
| PUT /name-polls/{id}/vote | حساب فعال با شناسهٔ گزینهٔ متعلق به همان نظرسنجی رأی می‌دهد. ثبت دوباره، رأی همان حساب را تا پیش از پایان به‌روز می‌کند. پس از پایان پاسخ ۴۰۹ است. |
| POST /name-polls/{id}/finalize | ثبت‌کنندهٔ پرونده پس از مهلت با نسخهٔ پرونده، نام برنده را اعمال می‌کند. در تساوی یکی از گزینه‌های پیشتاز را می‌فرستد. نام، نسخه، تاریخچه و نتیجه در یک تراکنش ثبت می‌شوند. |
### درخواست دامپزشکی عمومی

| مسیر | قرارداد |
|---|---|
| GET /me/pets | شناسنامه‌های فعال گربه‌های خانگی حساب فعال. |
| POST /me/pets | حساب فعال نام، جنسیت، ردهٔ سنی و نشانه‌ها را ثبت می‌کند. مالک از نشست تعیین می‌شود و شناسنامه در نقشه و فهرست عمومی نمایش داده نمی‌شود. |
| POST /veterinary-requests | حساب فعال عنوان صف، شرح خصوصی، شناسهٔ اختیاری پروندهٔ مجاز و حداکثر چهار عکس خصوصی آمادهٔ متعلق به خودش می‌فرستد. ویزیت آنلاین خیابانی با `onlineKind: "street"` رایگان ثبت می‌شود. `onlineKind: "owned"` و درخواست آنلاین متصل به پروندهٔ خانگی تا فعال‌شدن پرداخت پاسخ ۵۰۳ دارند. |
| GET /veterinary-requests | فقط پزشک دارای صلاحیت معتبر؛ حداکثر ۵۰ مورد باز با عنوان، زمان ثبت و نوع ویزیت. صف خیابانی و صف خانگی فقط در شیفت روزانهٔ همان نوع برای پزشک نمایش داده می‌شوند. شرح، تماس و پرونده در صف برنمی‌گردند. |
| GET /visit-providers | برای آنلاین، `kind=street` یا `kind=owned` ارائه‌دهندگان دارای ساعات پذیرش همان صف را می‌آورد. برای حضوری پارامتر `area` به کار می‌رود. |
| GET /visit-hours و PUT /visit-hours | ساعات پذیرش آنلاین خیابانی در `online` و ساعات آنلاین خانگی در `onlineOwned` ذخیره می‌شوند. هر شیفت مستقل و به وقت تهران است. مقدار تهی یعنی پذیرش آن نوع غیرفعال است. |
| GET /me/veterinary-requests | حداکثر ۵۰ درخواست مرتبط با حساب فعال؛ فقط عنوان و شناسه. دسترسی پزشک به موارد تخصیص‌یافته مستلزم صلاحیت فعلی است. |
| GET /veterinary-requests/{id} | شرح، نتیجه و نشانی ضمیمهٔ خصوصی فقط برای درخواست‌دهنده یا پزشک انتخاب‌شدهٔ دارای صلاحیت معتبر؛ پیشنهادها فقط برای درخواست‌دهنده. نتیجه، نام کاربری پزشک در زمان ثبت، تاریخ و تأیید صلاحیت در زمان ثبت را دارد. |
| POST /veterinary-attachments | حساب فعال هر بار یک بدنهٔ خام با `Content-Type` و اندازهٔ بایت در `X-Upload-Size` می‌فرستد. عکس JPEG، PNG یا WebP به JPEG پاک‌سازی‌شده تبدیل می‌شود. PDF و ویدیوهای MP4، MOV، WebM، 3GP و M4V با محدودیت حجم پذیرفته می‌شوند. شناسهٔ خروجی در `mediaIds` استفاده می‌شود. هر درخواست تا چهار پیوست و حداکثر یک ویدیو می‌پذیرد. |
| GET /veterinary-requests/{id}/images/{mediaId} | مسیر موجود برای همهٔ پیوست‌های خصوصی. دسترسی با تطبیق فایل، درخواست و حساب متقاضی یا دامپزشک منتخب بررسی می‌شود. PDF و ویدیو به‌صورت دانلود ارائه می‌شوند. پس از انقضا پاسخ ۴۰۴ است. |
| POST /veterinary-requests/{id}/attachments/extend | فقط دامپزشک منتخب با صلاحیت معتبر می‌تواند مهلت عکس‌های منقضی‌نشده را تا یک سال پس از ثبت درخواست تمدید کند. مهلت پیش‌فرض عکس و PDF ۳۰ روز و ویدیو ۴۸ ساعت است. |
| POST /veterinary-requests/{id}/offers | یک پیشنهاد برای هر پزشک واجد صلاحیت در درخواست باز. برای آنلاین، شیفت فعال همان نوع هنگام ثبت پیشنهاد دوباره بررسی می‌شود. |
| POST /veterinary-requests/{id}/accept | فقط درخواست‌دهنده با شناسهٔ پیشنهاد و نسخه؛ صلاحیت پزشک بازبینی می‌شود، یکی از پذیرش‌های هم‌زمان موفق می‌شود و تصمیم در audit ثبت می‌شود. |
| POST /veterinary-requests/{id}/result | پزشک انتخاب‌شده با صلاحیت معتبر، متن نتیجه و نسخهٔ جاری را می‌فرستد؛ نتیجه فقط یک بار ثبت می‌شود و نسخه و audit در همان تراکنش به‌روز می‌شوند. |

### پست‌های عمومی جامعه

| مسیر | قرارداد |
|---|---|
| GET /community/posts | فهرست پست عمومی قابل‌نمایش با cursor امضاشده، متن، نام کاربری، زمان و تعداد پسندها. پاسخ بدون cache، وضعیت پسند و امکان حذف برای حساب جاری را هم برمی‌گرداند. عکس‌ها در `photoUrls` و پیوند ویدئو و بندانگشتی در `videos: [{ url, posterUrl }]` می‌آیند. |
| POST /community/posts | حساب فعال پست عمومی با متن تا ۲۰۰۰ نویسه و در مجموع حداکثر چهار عکس پاک‌سازی‌شده یا ویدئوی پردازش‌شدهٔ استفاده‌نشدهٔ متعلق به حساب خودش ثبت می‌کند. |
| GET /community/posts/{id}/images/{mediaId} | فقط عکس آمادهٔ همان پست عمومی قابل‌نمایش، بدون cache و بدون افشای کلید ذخیره‌سازی. |
| GET /community/posts/{id}/videos/{mediaId} | فقط MP4 پردازش‌شدهٔ همان پست عمومی قابل‌نمایش، بدون cache. یک بازهٔ بایت معتبر پاسخ ۲۰۶ و بازهٔ نامعتبر پاسخ ۴۱۶ دارد. |
| GET /community/posts/{id}/videos/{mediaId}/thumbnail | بندانگشتی JPEG همان ویدئو با کنترل دسترسی پست و بدون cache. |
| PUT /community/posts/{id}/reaction | حساب فعال با liked واکنش مانند یا لغو آن را به‌شکل تکرارپذیر ثبت می‌کند. |
| GET و POST /community/posts/{id}/comments | خواندن حداکثر ۵۰ نظر قابل‌نمایش و ثبت نظر تا ۱۰۰۰ نویسه توسط حساب فعال. برای پست پنهان، گروهی یا حذف‌شده پاسخ ۴۰۴ است. |
| DELETE /community/posts/{id} | فقط نویسندهٔ پست عمومی. حذف از نمایش با حفظ سابقه و audit؛ تکرار حذف همان پاسخ ۲۰۴ دارد. |
| POST /community/posts/{id}/reports | حساب فعال برای پست عمومی قابل‌نمایشِ فرد دیگر گزارش خصوصی می‌فرستد؛ برای هر حساب و پست یک گزارش باز نگه داشته می‌شود. |
| GET /admin/community-reports | حداکثر ۵۰ گزارش باز پست عمومی برای بازبین تنظیم‌شده در TRIAGE_REVIEWER_IDS. |
| POST /admin/community-reports/{id}/decision | بازبین مستقل با دلیل، گزارش را رد یا پست را پنهان می‌کند. تصمیم و تغییر نمایش در یک تراکنش و audit ثبت می‌شوند. |


- ۲۰۲۶/۱۲/۱۶ · visit-hours برای تنظیم ساعت پذیرش و سابقه، visit-providers برای تطبیق محله و visit-reminders برای مشاهده، ثبت و تأیید یادآوری شخصی در /api/v1. ثبت نسخه همراه نتیجه فقط توسط دامپزشک پذیرفته‌شده دارای اعتبار و در درخواست کلینیکی با احراز عضویت در کلینیک تأییدشده است. نام مرکز هنگام صدور حفظ می‌شود. مراجعهٔ مجدد همراه ثبت نسخه و زمان دارو با انتخاب شروع توسط درخواست‌کننده ثبت می‌شود.
