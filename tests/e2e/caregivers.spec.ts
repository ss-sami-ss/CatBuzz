import { expect, test } from "@playwright/test";

test("guest can open the caregiver directory from the home page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "نگهداری موقت", exact: true }).click();
  await expect(page.getByRole("heading", { name: "نگهداری موقت گربه" })).toBeVisible();
  await expect(page.getByRole("form", { name: "جست‌وجوی نگهدارنده" })).toBeVisible();
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
