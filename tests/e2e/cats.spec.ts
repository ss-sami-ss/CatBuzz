import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { expect, test, type APIRequestContext } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("guest sees the sign-in gate for cat registration", async ({ page }) => {
  await page.goto("/cats/new");
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toHaveAttribute("href", "/account");
  await expect(page.getByRole("button", { name: "ثبت پرونده" })).toHaveCount(0);
});

async function signUp(account: APIRequestContext, request: APIRequestContext, mailpit: string) {
  const email = randomUUID() + "@example.test";
  const started = await account.post("/api/v1/auth/challenges", { data: { contact: { kind: "email", value: email }, purpose: "sign_up" } });
  expect(started.status()).toBe(201);
  const { data: challenge } = await started.json();
  let code: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(mailpit + "/api/v1/search", { params: { query: "to:" + email } });
    if (!response.ok()) return;
    const body = await response.json() as { messages?: { Subject: string }[] };
    code = body.messages?.[0]?.Subject.match(/\b\d{6}\b/)?.[0];
    return code;
  }).toBeTruthy();
  const verified = await account.post("/api/v1/auth/verify", { data: { challengeId: challenge.challengeId, code } });
  expect(verified.status()).toBe(200);
  return ((await verified.json()).data as { id: string }).id;
}

test("publishes and plays a processed community video", async ({ page, request, baseURL }) => {
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  const fixture = process.env.CATBUZZ_TEST_VIDEO;
  test.skip(!mailpit || !baseURL || !fixture, "Requires local CatBuzz, a video fixture and the running video worker.");
  test.setTimeout(90_000);
  await signUp(page.request, request, mailpit!);
  await page.goto("/community");
  const composer = page.getByRole("form", { name: "انتشار پست" });
  const title = "ویدئوی آزمایشی " + randomUUID().slice(0, 8);
  await composer.getByLabel("متن پست").fill(title);
  const picker = composer.getByLabel("ویدئوهای عمومی");
  const publish = composer.getByRole("button", { name: "انتشار پست" });
  await picker.setInputFiles({ name: "wrong.txt", mimeType: "text/plain", buffer: Buffer.from("test") });
  await publish.click();
  await expect(composer.getByRole("alert")).toContainText("هر ویدئو باید MP4");
  await picker.setInputFiles({ name: "broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("test") });
  await publish.click();
  await expect(composer.getByRole("alert")).toContainText("ویدئو قابل پردازش نبود", { timeout: 30_000 });
  await picker.setInputFiles(fixture!);
  await publish.click();
  const article = page.getByRole("article").filter({ hasText: title });
  const video = article.locator("video");
  await expect(video).toBeVisible({ timeout: 30_000 });
  const src = (await video.getAttribute("src"))!;
  try {
    expect((await request.get((await video.getAttribute("poster"))!)).status()).toBe(200);
    await video.evaluate(async (element: HTMLVideoElement) => { element.muted = true; await element.play(); });
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0);
    const range = await request.get(src, { headers: { Range: "bytes=0-31" } });
    expect(range.status()).toBe(206);
  } finally {
    await article.getByRole("button", { name: "حذف پست", exact: true }).click();
    await article.getByRole("button", { name: "تأیید حذف پست" }).click();
    await expect(article).toHaveCount(0);
    expect((await request.get(src)).status()).toBe(404);
  }
});

test("registers an unknown cat with two photos and serves only published derivatives", async ({ page, request, browser, baseURL }) => {
  test.setTimeout(90_000);
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(!mailpit || !baseURL, "Requires the local CatBuzz stack.");
  const origin = new URL(baseURL!).origin;
  const name = "نمونه " + randomUUID().slice(0, 8);
  await signUp(page.request, request, mailpit!);

  const photo = await sharp({ create: { width: 32, height: 24, channels: 3, background: "orange" } }).jpeg().toBuffer();
  await page.goto("/cats/new");
  await page.getByLabel("نام گربه").fill(name);
  await page.getByRole("button", { name: "انتخاب روی نقشه" }).click();
  await expect(page.getByLabel("نقشهٔ انتخاب محل مشاهده")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
  await page.locator(".maplibregl-canvas").click();
  const lng = page.getByRole("textbox", { name: "طول جغرافیایی" });
  await expect(lng).not.toHaveValue("");
  await lng.fill("51.401234");
  await page.getByRole("textbox", { name: "عرض جغرافیایی" }).fill("35.721234");
  const photos = page.getByLabel("عکس‌ها", { exact: true });
  await photos.setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("invalid") });
  await page.getByRole("button", { name: "ثبت پرونده", exact: true }).click();
  await expect(page.getByText(/هر عکس باید/)).toBeVisible();
  await photos.setInputFiles(["first.jpg", "second.jpg"].map((file) => ({ name: file, mimeType: "image/jpeg", buffer: photo })));
  await page.getByRole("checkbox", { name: /در پروندهٔ عمومی نمایش داده شوند/ }).check();
  await page.getByRole("button", { name: "ثبت پرونده", exact: true }).click();
  await expect(page).toHaveURL(/\/cats\/[a-f0-9-]+$/, { timeout: 20_000 });
  const id = page.url().split("/").at(-1)!;
  const claim = page.getByRole("region", { name: "ادعای مالکیت" });
  await claim.getByLabel("شرح خصوصی ادعا").fill("ادعای نمونه در آزمون مرورگری");
  await claim.getByLabel("تصویر مدرک خصوصی").setInputFiles({ name: "private-proof.jpg", mimeType: "image/jpeg", buffer: photo });
  await claim.getByRole("button", { name: "ثبت ادعا" }).click();
  await expect(claim.getByText("ادعا برای بررسی ثبت شد.")).toBeVisible({ timeout: 20_000 });
  const proofUrl = (await claim.getByRole("link", { name: "مشاهدهٔ مدرک خصوصی" }).getAttribute("href"))!;
  const proofResponse = await page.request.get(proofUrl);
  expect(proofResponse.status()).toBe(200);
  expect(proofResponse.headers()["cache-control"]).toContain("no-store");
  expect((await request.get(proofUrl)).status()).toBe(401);
  await page.reload();
  await expect(claim.getByText("در انتظار بررسی")).toBeVisible();
  await expect(claim.getByRole("link", { name: "مشاهدهٔ مدرک خصوصی" })).toHaveAttribute("href", proofUrl);
  await claim.getByRole("button", { name: "پس گرفتن ادعا" }).click();
  await expect(claim.getByText("ادعا پس گرفته شد.")).toBeVisible();
  await page.reload();
  await expect(claim.getByText("پس‌گرفته‌شده")).toBeVisible();
  const adoption = page.getByRole("region", { name: "سرپرستی و خانهٔ موقت" });
  const listingForm = adoption.getByRole("form", { name: "ثبت آگهی سرپرستی" });
  await listingForm.getByLabel("نوع آگهی").selectOption("permanent");
  await listingForm.getByLabel("توضیح عمومی آگهی").fill("آگهی نمونه برای سرپرستی");
  await listingForm.getByRole("button", { name: "ثبت آگهی" }).click();
  await expect(adoption.getByText("آگهی نمونه برای سرپرستی")).toBeVisible();
  const applicant = await browser.newContext({ baseURL });
  try {
    await signUp(applicant.request, request, mailpit!);
    const applicantPage = await applicant.newPage();
    await applicantPage.goto(origin + "/cats/" + id);
    const application = applicantPage.getByRole("form", { name: "درخواست سرپرستی دائم" });
    await application.getByLabel("یادداشت خصوصی درخواست").fill("یادداشت خصوصی متقاضی");
    await application.getByRole("button", { name: "ارسال درخواست" }).click();
    await expect(applicantPage.getByText("درخواست سرپرستی برای بررسی ثبت شد.")).toBeVisible();
    await applicantPage.reload();
    const tracking = applicantPage.getByRole("region", { name: "درخواست‌های سرپرستی شما" });
    await expect(tracking.getByText(/در انتظار بررسی/)).toBeVisible();
    await expect(application).toHaveCount(0);
    await expect(adoption.getByText("یادداشت خصوصی متقاضی")).toHaveCount(0);
    await expect(adoption.getByRole("region", { name: "درخواست‌های سرپرستی شما" })).toHaveCount(0);
    const queue = await page.request.get("/api/v1/adoption-applications/reviews");
    const { data: entries } = await queue.json();
    const entry = entries.find((row: { catId: string }) => row.catId === id);
    expect(entry).toBeTruthy();
    const decision = await page.request.post(`/api/v1/adoption-applications/${entry.id}/decision`, {
      headers: { origin }, data: { version: entry.version, decision: "accept", reason: "نتیجهٔ خصوصی آزمایشی" },
    });
    expect(decision.status()).toBe(200);
    await applicantPage.reload();
    await expect(tracking.getByText(/پذیرفته شده/)).toBeVisible();
    await expect(tracking.getByText("آگهی بسته شده است.")).toBeVisible();
    await expect(tracking.getByText("نتیجهٔ خصوصی آزمایشی")).toBeVisible();
    await page.reload();
    const handover = adoption.getByRole("form", { name: "برنامهٔ تحویل سرپرستی" });
    const tehranToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    await handover.getByLabel("تاریخ تحویل به وقت تهران").fill(tehranToday);
    await handover.getByRole("button", { name: "ثبت برنامهٔ تحویل" }).click();
    await expect(adoption.getByRole("link", { name: "جزئیات تحویل" })).toBeVisible();
    await applicantPage.reload();
    await tracking.getByRole("link", { name: "جزئیات تحویل" }).click();
    await expect(applicantPage.getByRole("heading", { name: "جزئیات نگهداری" })).toBeVisible();
    const ownerStay = await page.context().newPage();
    try {
      await ownerStay.goto(applicantPage.url());
      await ownerStay.getByRole("button", { name: "تأیید تحویل", exact: true }).click();
      await expect(ownerStay.getByText("تأیید شما ثبت شده و منتظر طرف دوم است.")).toBeVisible();
      await applicantPage.getByRole("button", { name: "به‌روزرسانی وضعیت تحویل" }).click();
      await applicantPage.getByRole("button", { name: "تأیید تحویل", exact: true }).click();
      await expect(applicantPage.getByText("هر دو طرف تحویل را تأیید کرده‌اند.")).toBeVisible();
      await ownerStay.getByRole("button", { name: "به‌روزرسانی وضعیت تحویل" }).click();
      await expect(ownerStay.getByText("هر دو طرف تحویل را تأیید کرده‌اند.")).toBeVisible();
      const ownerFollowup = ownerStay.getByRole("region", { name: "پیگیری پس از واگذاری" });
      const receiverFollowup = applicantPage.getByRole("region", { name: "پیگیری پس از واگذاری" });
      await ownerFollowup.getByLabel("تاریخ پیگیری به وقت تهران").fill(tehranToday);
      await ownerFollowup.getByRole("button", { name: "پیشنهاد تاریخ" }).click();
      await expect(ownerFollowup.getByText("منتظر رضایت سرپرست")).toBeVisible();
      await receiverFollowup.getByRole("button", { name: "به‌روزرسانی پیگیری‌ها" }).click();
      await expect(receiverFollowup.getByRole("form", { name: "ثبت نتیجهٔ پیگیری" })).toHaveCount(0);
      await receiverFollowup.getByRole("button", { name: "موافقت با پیگیری" }).click();
      const outcome = receiverFollowup.getByRole("form", { name: "ثبت نتیجهٔ پیگیری" });
      await outcome.getByLabel("یادداشت خصوصی").fill("نتیجهٔ پیگیری آزمایشی");
      await outcome.getByRole("button", { name: "ثبت نتیجه" }).click();
      await expect(receiverFollowup.getByText("تکمیل شده")).toBeVisible();
      await ownerFollowup.getByRole("button", { name: "به‌روزرسانی پیگیری‌ها" }).click();
      await expect(ownerFollowup.getByText("نتیجهٔ پیگیری آزمایشی")).toBeVisible();
      const ownerEnd = ownerStay.getByRole("region", { name: "پایان نگهداری" });
      const receiverEnd = applicantPage.getByRole("region", { name: "پایان نگهداری" });
      await ownerEnd.getByRole("button", { name: "تأیید پایان نگهداری" }).click();
      await expect(ownerEnd.getByText("منتظر تأیید طرف مقابل است.")).toBeVisible();
      await receiverEnd.getByRole("button", { name: "به‌روزرسانی وضعیت پایان" }).click();
      await expect(receiverEnd.getByText("تأیید طرف مقابل بازگشت است.")).toBeVisible();
      await receiverEnd.getByLabel("نتیجهٔ نگهداری").selectOption("terminated_early");
      await receiverEnd.getByLabel("دلیل خصوصی پایان زودهنگام").selectOption("other");
      await receiverEnd.getByRole("button", { name: "تأیید پایان نگهداری" }).click();
      await expect(receiverEnd.getByText(/انتخاب دو طرف متفاوت است/)).toBeVisible();
      await receiverEnd.getByLabel("نتیجهٔ نگهداری").selectOption("returned");
      await receiverEnd.getByRole("button", { name: "تأیید پایان نگهداری" }).click();
      await expect(applicantPage.getByText("نتیجهٔ نهایی نگهداری بازگشت است.")).toBeVisible();
      await ownerEnd.getByRole("button", { name: "به‌روزرسانی وضعیت پایان" }).click();
      await expect(ownerStay.getByText("نتیجهٔ نهایی نگهداری بازگشت است.")).toBeVisible();
      const stayPath = new URL(applicantPage.url()).pathname;
      await applicantPage.goto(origin + "/caregivers");
      const stays = applicantPage.getByRole("region", { name: "نگهداری‌ها و واگذاری‌های من" });
      const returned = stays.getByRole("listitem").filter({ has: applicantPage.locator(`a[href="${stayPath}"]`) });
      await expect(returned.getByText(/پایان یافته/)).toBeVisible();
      await returned.getByRole("link", { name: "جزئیات نگهداری" }).click();
      await expect(applicantPage.getByText("نتیجهٔ نهایی نگهداری بازگشت است.")).toBeVisible();
    } finally { await ownerStay.close(); }
  } finally { await applicant.close(); }
  const poll = page.getByRole("region", { name: "نظرسنجی نام" });
  await poll.getByLabel("نام‌های پیشنهادی، هر نام در یک خط").fill("نام آزمایشی اول\nنام آزمایشی دوم");
  await poll.getByLabel("پایان رأی‌گیری به وقت محلی").fill("2099-12-01T10:00");
  await poll.getByRole("button", { name: "باز کردن نظرسنجی" }).click();
  await expect(poll.getByText("نظرسنجی باز شد.")).toBeVisible();
  await poll.getByLabel("نام پیشنهادی").selectOption({ label: "نام آزمایشی دوم" });
  await poll.getByRole("button", { name: "ثبت یا تغییر رأی" }).click();
  await expect(poll.getByText("رأی ثبت شد.")).toBeVisible();

  const guest = await browser.newContext();
  try {
    const detail = await guest.newPage();
    await detail.goto(origin + "/cats/" + id);
    await expect(detail.getByRole("heading", { name })).toBeVisible();
    const guestPoll = detail.getByRole("region", { name: "نظرسنجی نام" });
    await expect(guestPoll.getByRole("link", { name: "برای رأی دادن وارد حساب شوید" })).toBeVisible();
    await expect(guestPoll.getByRole("button", { name: "باز کردن نظرسنجی" })).toHaveCount(0);
    const funding = detail.getByRole("region", { name: "حمایت و هزینه‌ها" });
    await expect(funding.getByText("پرداخت آنلاین در CatBuzz فعال نیست.")).toBeVisible();
    await expect(funding.getByText("درخواست حمایتی منتشر نشده است.")).toBeVisible();
    await expect(funding.getByText("هنوز هزینه‌ای ثبت نشده است.")).toBeVisible();
    await expect(detail.getByRole("img", { name: "عکس " + name })).toHaveCount(2);
    const src = await detail.getByRole("img", { name: "عکس " + name }).first().getAttribute("src");
    const publicImage = await guest.request.get(origin + src);
    expect(publicImage.status()).toBe(200);
    expect(publicImage.headers()["content-type"]).toContain("image/jpeg");
    expect((await detail.content()).includes("51.401234")).toBe(false);
    await detail.goto(origin + "/cats");
    await expect(detail.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    await detail.getByRole("link", { name: "فوری", exact: true }).click();
    await expect(detail).toHaveURL(/need=urgent/);
    await expect(detail.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);

    let version = 0;
    if (process.env.CATBUZZ_TEST_LOCAL_POLL_CLOSE === "1") {
      const localHosts = ["localhost", "127.0.0.1"];
      const url = new URL(process.env.DATABASE_URL ?? parseEnv(await readFile(".env.local", "utf8")).DATABASE_URL!);
      expect(localHosts).toContain(new URL(origin).hostname);
      expect(localHosts).toContain(url.hostname);
      expect(url.pathname).toBe("/catbuzz");
      const response = await page.request.get(`/api/v1/cats/${id}/name-polls`);
      const { data: currentPoll } = await response.json();
      const sql = postgres(url.href, { max: 1 });
      try {
        const closed = await sql`update name_polls set close_at = now()
          where id = ${currentPoll.id} and cat_id = ${id} and close_at > now() returning id`;
        expect(closed).toHaveLength(1);
      } finally {
        await sql.end();
      }
      await poll.getByRole("button", { name: "به‌روزرسانی وضعیت" }).click();
      await expect(poll.getByText("نام آزمایشی دوم • ۱ رأی")).toBeVisible();
      await poll.getByRole("button", { name: "اعمال نام برنده" }).click();
      await expect(page.getByRole("heading", { name: "نام آزمایشی دوم" })).toBeVisible();
      const history = page.getByRole("region", { name: "تاریخچهٔ نام" });
      await expect(history.getByText(name, { exact: false })).toBeVisible();
      await expect(history.getByText("نام آزمایشی دوم", { exact: false })).toBeVisible();
      version = 1;
    }

    const archived = await page.request.delete("/api/v1/cats/" + id, { headers: { origin }, data: { version } });
    expect(archived.status()).toBe(204);
    expect((await guest.request.get(origin + src)).status()).toBe(404);
    await page.goto("/veterinary");
    const veterinary = page.getByRole("form", { name: "ثبت درخواست دامپزشکی" });
    await veterinary.getByLabel("عنوان درخواست برای صف پزشکان").fill("درخواست آزمایشی دامپزشکی");
    await veterinary.getByLabel("شرح خصوصی").fill("شرح آزمایشی خصوصی");
    await veterinary.getByLabel("عکس خصوصی").setInputFiles({ name: "sample.jpg", mimeType: "image/jpeg", buffer: photo });
    await veterinary.getByRole("button", { name: "ثبت درخواست" }).click();
    await expect(page.getByText("درخواست ثبت شد.")).toBeVisible({ timeout: 20_000 });
    const imagePath = await page.getByRole("link", { name: "عکس خصوصی 1" }).getAttribute("href");
    expect(imagePath).toBeTruthy();
    const image = await page.request.get(imagePath!);
    expect(image.status()).toBe(200);
    expect(image.headers()["cache-control"]).toBe("private, no-store");
    expect((await guest.request.get(origin + imagePath)).status()).toBe(401);
    await page.goto("/community");
    const composer = page.getByRole("form", { name: "انتشار پست" });
    const postBody = "پست آزمایشی " + randomUUID().slice(0, 8);
    await composer.getByLabel("متن پست").fill(postBody);
    await composer.getByLabel("عکس‌های عمومی").setInputFiles({ name: "sample-post.jpg", mimeType: "image/jpeg", buffer: photo });
    await composer.getByRole("button", { name: "انتشار پست" }).click();
    const post = page.getByRole("article").filter({ hasText: postBody });
    await expect(post.getByRole("img", { name: "عکس 1 پست" })).toBeVisible({ timeout: 20_000 });
    const postImage = await post.getByRole("img").getAttribute("src");
    expect((await guest.request.get(origin + postImage)).status()).toBe(200);
    await post.getByRole("button", { name: "پسندیدن" }).click();
    await expect(post.getByRole("button", { name: "پسندیدن" })).toHaveAttribute("aria-pressed", "true");
    await post.getByRole("button", { name: "نظرها" }).click();
    await post.getByLabel("متن نظر").fill("نظر آزمایشی");
    await post.getByRole("button", { name: "ثبت نظر" }).click();
    await expect(post.getByText("نظر آزمایشی", { exact: true })).toBeVisible();
    await post.getByRole("button", { name: "حذف پست", exact: true }).click();
    await post.getByRole("button", { name: "تأیید حذف پست" }).click();
    await expect(post).toHaveCount(0);
    expect((await guest.request.get(origin + postImage)).status()).toBe(404);
  } finally {
    await guest.close();
  }
});

test("requester and verified veterinarian finish a request in the browser", async ({ page, request, browser, baseURL }) => {
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(process.env.CATBUZZ_TEST_LOCAL_VET !== "1" || !mailpit || !baseURL, "Requires opt-in local veterinarian fixtures.");
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  const url = new URL(process.env.DATABASE_URL ?? parseEnv(await readFile(".env.local", "utf8")).DATABASE_URL!);
  const localHosts = ["localhost", "127.0.0.1"];
  expect(localHosts).toContain(new URL(origin).hostname);
  expect(localHosts).toContain(url.hostname);
  expect(url.pathname).toBe("/catbuzz");
  const doctorContext = await browser.newContext({ baseURL });
  const sql = postgres(url.href, { max: 1 });
  let credentialId: string | undefined;
  try {
    const requesterId = await signUp(page.request, request, mailpit!);
    const doctorId = await signUp(doctorContext.request, request, mailpit!);
    const [credential] = await sql`insert into professional_credentials
       (user_id, profession, status, verified_by, verified_at)
       values (${doctorId}, 'veterinarian', 'verified', ${requesterId}, now()) returning id`;
    credentialId = credential!.id;
    await page.goto("/veterinary");
    const title = "درخواست آزمایشی " + randomUUID().slice(0, 8);
    const privateText = "شرح خصوصی آزمایشی " + randomUUID().slice(0, 8);
    const form = page.getByRole("form", { name: "ثبت درخواست دامپزشکی" });
    await form.getByLabel("عنوان درخواست برای صف پزشکان").fill(title);
    await form.getByLabel("شرح خصوصی").fill(privateText);
    await form.getByRole("button", { name: "ثبت درخواست" }).click();
    await expect(page.getByText("درخواست ثبت شد.")).toBeVisible();
    const doctor = await doctorContext.newPage();
    const placementId = randomUUID();
    const instructionId = randomUUID();
    await doctor.route("**/api/v1/me/foster-medication-options", (route) => route.fulfill({ json: { data: [{
      placementId, instructionId, catName: "گربهٔ آزمایشی", note: "دستور نمونه", fromDate: "2099-12-01", toDate: "2099-12-04",
    }] } }));
    await doctor.route("**/api/v1/placements/" + placementId + "/medication", (route) => {
      expect(route.request().headers()["idempotency-key"]).toBeTruthy();
      expect(route.request().postDataJSON()).toEqual({
        instructionId, recurrence: "daily", startDate: "2099-12-01", endDate: "2099-12-03", localTime: "10:00",
      });
      return route.fulfill({ status: 201, json: { data: { id: randomUUID() } } });
    });
    await doctor.goto("/veterinary");
    const medication = doctor.getByRole("form", { name: "تنظیم نوبت دارو" });
    await medication.getByLabel("دستور و نگهداری").selectOption(placementId + "/" + instructionId);
    await expect(medication.getByText("دستور نمونه")).toBeVisible();
    await medication.getByLabel("تکرار").selectOption("daily");
    await medication.getByLabel("تاریخ شروع").fill("2099-12-01");
    await medication.getByLabel("آخرین تاریخ برنامه").fill("2099-12-03");
    await medication.getByLabel("ساعت به وقت تهران").fill("10:00");
    await medication.getByRole("button", { name: "ثبت برنامهٔ دارو" }).click();
    await expect(doctor.getByText("برنامهٔ نوبت‌های دارو ثبت شد.")).toBeVisible();
    const queue = doctor.getByRole("region", { name: "صف درخواست‌های باز" });
    const offer = queue.locator("form").filter({ has: doctor.getByRole("heading", { name: title }) });
    await expect(offer).toBeVisible();
    await expect(doctor.getByText(privateText)).toHaveCount(0);
    await offer.getByLabel("متن پیشنهاد").fill("پیشنهاد آزمایشی پزشک");
    await offer.getByRole("button", { name: "ارسال پیشنهاد" }).click();
    await expect(doctor.getByText("پیشنهاد ثبت شد.")).toBeVisible();
    await page.getByRole("region", { name: "درخواست‌های من" }).getByRole("button", { name: title }).click();
    await page.getByRole("button", { name: "پذیرش پیشنهاد" }).click();
    await expect(page.getByText("در انتظار نتیجهٔ دامپزشک")).toBeVisible();
    await doctor.reload();
    await doctor.getByRole("region", { name: "درخواست‌های من" }).getByRole("button", { name: title }).click();
    await expect(doctor.getByText(privateText)).toBeVisible();
    await doctor.getByLabel("نتیجهٔ خصوصی").fill("نتیجهٔ آزمایشی دامپزشک");
    await doctor.getByRole("button", { name: "ثبت نتیجه" }).click();
    await expect(doctor.getByText("نتیجه ثبت شد.")).toBeVisible();
    await page.getByRole("region", { name: "درخواست‌های من" }).getByRole("button", { name: title }).click();
    await expect(page.getByText("نتیجهٔ آزمایشی دامپزشک")).toBeVisible();
    await expect(page.getByText(/صلاحیت معتبر در زمان ثبت/)).toBeVisible();
  } finally {
    if (credentialId) await sql`update professional_credentials set status = 'revoked' where id = ${credentialId}`;
    await sql.end();
    await doctorContext.close();
  }
});
