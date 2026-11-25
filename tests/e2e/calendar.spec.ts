import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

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

test("calendar sign-in gate is accessible from home", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "تقویم", exact: true }).click();
  await expect(page.getByRole("heading", { name: "تقویم و اعلان‌ها" })).toBeVisible();
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible();
});

test("account switches calendar views and saves notification preferences", async ({ page, request }) => {
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(!mailpit, "Requires the local Mailpit stack.");
  test.setTimeout(60_000);
  await signUp(page, request, mailpit!);
  await page.goto("/calendar");
  await expect(page.getByText("در این بازه نوبتی ثبت نشده است.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "هفته", exact: true }).click();
  await expect(page.getByRole("button", { name: "هفته", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("در این بازه نوبتی ثبت نشده است.")).toBeVisible();
  await page.getByRole("button", { name: "امروز", exact: true }).click();
  await expect(page.getByText("در این بازه نوبتی ثبت نشده است.")).toBeVisible();
  await expect(page.getByText("هنوز اعلانی ندارید.")).toBeVisible();
  const form = page.getByRole("form", { name: "ترجیحات اعلان" });
  await form.getByRole("checkbox").uncheck();
  await form.getByLabel("شروع ساعات سکوت").fill("22:00");
  await form.getByLabel("پایان ساعات سکوت").fill("07:30");
  await form.getByRole("button", { name: "ذخیرهٔ ترجیحات" }).click();
  await expect(page.getByText("ترجیحات ذخیره شد.")).toBeVisible();
  await page.reload();
  await expect(form.getByRole("checkbox")).not.toBeChecked();
  await expect(form.getByLabel("شروع ساعات سکوت")).toHaveValue("22:00");
  await expect(page.getByText("اعلان مرورگر غیرفعال است.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
