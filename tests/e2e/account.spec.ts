import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("مسیر حساب از صفحهٔ اصلی برای کاربر مهمان در دسترس است", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "ورود به CatBuzz" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("برای دسترسی به حساب وارد شوید.");
  await expect(page.getByLabel("ایمیل")).toBeVisible();
  await expect(page.getByRole("button", { name: "دریافت کد", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ورود", exact: true })).toBeFocused();
});
test("حساب جدید با کد ایمیل فعال می‌شود و تغییرات حساب باقی می‌ماند", async ({ page, request }) => {
  test.skip(!process.env.CATBUZZ_TEST_MAILPIT, "Requires the local CatBuzz database, Redis and Mailpit.");
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  const email = `account-${suffix}@example.test`;
  const username = `test_${suffix}`;
  const password = `Sample-${suffix}`;

  await page.goto("/");
  await page.getByRole("button", { name: "ثبت‌نام", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "عضویت در CatBuzz" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("برای دسترسی به حساب وارد شوید.");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("نوع درخواست")).toHaveCount(0);
  await dialog.getByRole("textbox", { name: /^نام\s*\*?$/ }).fill("نام آزمایشی");
  await dialog.getByLabel("نام خانوادگی").fill("حساب آزمایشی");
  await dialog.getByLabel("نام کاربری").fill(username);
  await dialog.locator('input[name="password"]').fill(password);
  await dialog.getByLabel("تکرار رمز عبور").fill("different-password");
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill(email);
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(dialog.getByText("رمز عبور و تکرار آن یکسان نیستند.", { exact: true })).toBeVisible();
  await dialog.getByLabel("تکرار رمز عبور").fill(password);
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill("09120000000");
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("ارسال پیامک فعال نیست");
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill(email);
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(page.getByRole("heading", { name: "تأیید ایمیل" })).toBeVisible();

  let code: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    if (!response.ok()) return undefined;
    const result = await response.json() as { messages: { Subject: string }[] | null };
    code = result.messages?.[0]?.Subject.match(/\b\d{6}\b/)?.[0];
    return code;
  }).toBeTruthy();

  await page.getByLabel("کد شش‌رقمی").fill(code!);
  await page.getByRole("button", { name: "تأیید کد", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^نام\s*\*?$/ })).toHaveValue("نام آزمایشی");
  await expect(page.getByLabel("نام خانوادگی")).toHaveValue("حساب آزمایشی");
  await expect(page.getByLabel("نام کاربری عمومی")).toHaveValue(username);
  await page.getByRole("button", { name: "ذخیرهٔ مشخصات" }).click();
  await expect(page.getByRole("status")).toHaveText("مشخصات ذخیره شد.");

  const feeding = page.getByRole("checkbox", { name: "غذارسانی" });
  await feeding.focus();
  await feeding.press("Space");
  await page.getByRole("checkbox", { name: "جابه‌جایی" }).check();
  await page.getByRole("button", { name: "ذخیرهٔ توانمندی‌ها" }).click();
  await expect(page.getByRole("status")).toHaveText("توانمندی‌ها ذخیره شد.");

  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "بستن", exact: true }).click();
  await page.getByRole("banner").getByRole("link", { name: "فضای کار من", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.reload();
  await expect(page.getByLabel("نام کاربری عمومی")).toHaveValue(`test_${suffix}`);
  await expect(feeding).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "جابه‌جایی" })).toBeChecked();

  await page.getByRole("button", { name: "خروج از حساب" }).click();
  await expect(page.getByRole("heading", { name: "ورود و ثبت‌نام" })).toBeVisible();
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
  await page.getByText("ورود با نام کاربری و رمز عبور", { exact: true }).click();
  const passwordForm = page.getByRole("form", { name: "ورود با رمز عبور" });
  await passwordForm.getByLabel("نام کاربری").fill(username);
  await passwordForm.getByLabel("رمز عبور").fill(password);
  await passwordForm.getByRole("button", { name: "ورود با رمز عبور" }).click();
  await expect(page.getByLabel("نام کاربری عمومی")).toHaveValue(username);
});
