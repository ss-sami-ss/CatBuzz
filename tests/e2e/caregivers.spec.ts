import { expect, test } from "@playwright/test";

test("guest can open the caregiver directory from the home page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "نگهداری موقت", exact: true }).click();
  await expect(page.getByRole("heading", { name: "نگهداری موقت گربه" })).toBeVisible();
  await expect(page.getByRole("form", { name: "جست‌وجوی نگهدارنده" })).toBeVisible();
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("operations queues require an authorized reviewer", async ({ page }) => {
  await page.goto("/operations");
  await expect(page.getByRole("heading", { name: "پنل عملیات" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "نگهداری فعال با پروفایل تعلیق‌شده" })).toBeVisible();
  await expect(page.getByText("این صف به ورود با حساب بازبین مجاز نیاز دارد.")).toHaveCount(6);
  await expect(page.getByText("برای رسیدگی به درخواست‌های آگهی خود وارد حساب کاربری شوید.")).toBeVisible();
  await expect(page.getByRole("button", { name: /ثبت تصمیم|تخصیص مشاور/ })).toHaveCount(0);
});
