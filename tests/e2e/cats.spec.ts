import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("guest sees the sign-in gate for cat registration", async ({ page }) => {
  await page.goto("/cats/new");
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toHaveAttribute("href", "/account");
  await expect(page.getByRole("button", { name: "ثبت پرونده" })).toHaveCount(0);
});

test("registers an unknown cat with two photos and serves only published derivatives", async ({ page, request, browser, baseURL }) => {
  test.setTimeout(90_000);
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(!mailpit || !baseURL, "Requires the local CatBuzz stack.");
  const origin = new URL(baseURL!).origin;
  const name = "نمونه " + randomUUID().slice(0, 8);
  const email = randomUUID() + "@example.test";
  const started = await page.request.post("/api/v1/auth/challenges", { data: { contact: { kind: "email", value: email }, purpose: "sign_up" } });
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
  expect((await page.request.post("/api/v1/auth/verify", { data: { challengeId: challenge.challengeId, code } })).status()).toBe(200);

  const photo = await sharp({ create: { width: 32, height: 24, channels: 3, background: "orange" } }).jpeg().toBuffer();
  await page.goto("/cats/new");
  await page.getByLabel("نام گربه").fill(name);
  await page.getByRole("button", { name: "انتخاب روی نقشه" }).click();
  await expect(page.getByLabel("نقشهٔ انتخاب محل مشاهده")).toHaveAttribute("aria-busy", "false");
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
  } finally {
    await guest.close();
  }
});
