import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import sharp from "sharp";

async function signUp(page: Page, request: APIRequestContext, mailpit: string) {
  const email = randomUUID() + "@example.test";
  const started = await page.request.post("/api/v1/auth/challenges", {
    data: { contact: { kind: "email", value: email }, purpose: "sign_up" },
  });
  expect(started.status()).toBe(201);
  const { data: challenge } = await started.json();
  let code: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(mailpit + "/api/v1/search", { params: { query: "to:" + email } });
    if (response.ok()) {
      const body = await response.json() as { messages?: { Subject: string }[] };
      code = body.messages?.[0]?.Subject.match(/\b\d{6}\b/)?.[0];
    }
    return code;
  }).toBeTruthy();
  expect((await page.request.post("/api/v1/auth/verify", { data: { challengeId: challenge.challengeId, code } })).status()).toBe(200);
}

test("groups directory is accessible from the home navigation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "گروه‌ها", exact: true }).click();
  await expect(page.getByRole("heading", { name: "گروه‌ها" })).toBeVisible();
  await expect(page.getByLabel("محدودهٔ گروه")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("two signed-in users exchange group and private messages and lose access after revocation", async ({ page, browser, request, baseURL }) => {
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(!mailpit || !baseURL, "Requires the local CatBuzz and Mailpit stack.");
  test.setTimeout(60_000);
  const ready = expect.configure({ timeout: 15_000 });
  const origin = new URL(baseURL!).origin;
  const name = "گروه آزمایشی " + randomUUID().slice(0, 8);
  const memberContext = await browser.newContext({ baseURL: origin, viewport: page.viewportSize() ?? undefined });
  const memberPage = await memberContext.newPage();
  try {
    await signUp(page, request, mailpit!);
    await signUp(memberPage, request, mailpit!);

    await page.goto("/groups");
    await page.getByLabel("نام گروه").fill(name);
    await page.getByRole("button", { name: "ایجاد گروه" }).click();
    await ready(page.getByRole("heading", { name })).toBeVisible();
    const groupUrl = page.url();

    await memberPage.goto(groupUrl);
    await memberPage.getByRole("button", { name: "عضویت در گروه", exact: true }).click();
    await ready(memberPage.getByText("متصل", { exact: true })).toBeVisible();
    await memberPage.getByLabel("پیام شما").fill("پیام ساختگی برای آزمون گروه");
    await memberPage.getByRole("button", { name: "ارسال پیام" }).click();
    await expect(page.getByRole("log").getByText("پیام ساختگی برای آزمون گروه")).toBeVisible();
    await expect(memberPage.getByRole("log").getByText("پیام ساختگی برای آزمون گروه")).toHaveCount(1);
    expect(await memberPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.getByRole("link", { name: /پیام خصوصی به/ }).click();
    await page.getByRole("button", { name: "باز کردن گفتگوی خصوصی" }).click();
    await ready(page.getByRole("heading", { name: "گفت‌وگوی خصوصی" })).toBeVisible();
    await page.getByLabel("پیام شما").fill("پیام خصوصی آزمایشی");
    await page.getByRole("button", { name: "ارسال پیام" }).click();
    await ready(page.getByRole("log").getByText("پیام خصوصی آزمایشی")).toHaveCount(1);
    await memberPage.goto("/messages");
    await memberPage.getByRole("link", { name: "کاربر CatBuzz" }).click();
    await ready(memberPage.getByRole("log").getByText("پیام خصوصی آزمایشی")).toBeVisible();
    await page.getByText("افزودن تصویر", { exact: true }).click();
    await page.getByLabel("عکس پیام").setInputFiles({
      name: "sample.png", mimeType: "image/png",
      buffer: await sharp({ create: { width: 4, height: 4, channels: 3, background: "orange" } }).png().toBuffer(),
    });
    await page.getByRole("button", { name: "ارسال تصویر", exact: true }).click();
    const imageLink = memberPage.getByRole("link", { name: "دریافت تصویر پیام" });
    await ready(imageLink).toBeVisible();
    const imageUrl = (await imageLink.getAttribute("href"))!;
    const imageResponse = await memberPage.request.get(imageUrl);
    expect(imageResponse.status()).toBe(200);
    expect(imageResponse.headers()["content-type"]).toBe("image/jpeg");
    const textMessage = memberPage.getByRole("listitem").filter({ hasText: "پیام خصوصی آزمایشی" });
    await textMessage.getByText("گزارش پیام", { exact: true }).click();
    await textMessage.getByLabel("دلیل گزارش").selectOption("other");
    await textMessage.getByLabel("توضیح").fill("شرح آزمایشی برای ثبت گزارش");
    await textMessage.getByRole("button", { name: "ثبت گزارش" }).click();
    await expect(memberPage.getByText("گزارش ثبت شد.")).toBeVisible();
    await memberPage.getByText("مدیریت گفتگو", { exact: true }).click();
    await memberPage.getByRole("button", { name: "مسدود کردن گفتگو" }).click();
    await ready(page.getByText("این گفتگو در دسترس نیست.")).toBeVisible();
    expect((await page.request.get(imageUrl)).status()).toBe(404);
    await expect(memberPage.getByRole("log")).toHaveCount(0);
    await memberPage.reload();
    await memberPage.getByRole("button", { name: "رفع مسدودسازی" }).click({ timeout: 15_000 });
    await ready(memberPage.getByRole("log").getByText("پیام خصوصی آزمایشی")).toHaveCount(1);
    await page.goto(groupUrl);
    await memberPage.goto(groupUrl);
    await page.reload();
    await expect(page.getByRole("button", { name: "حذف عضو" })).toBeVisible();
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "حذف عضو" }).click();
    await expect(memberPage.getByRole("log")).toHaveCount(0);
    await expect(memberPage.getByRole("button", { name: "عضویت در گروه", exact: true })).toBeVisible();
  } finally {
    await memberContext.close();
  }
});
