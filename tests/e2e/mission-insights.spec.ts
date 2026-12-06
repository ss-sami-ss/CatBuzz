import { expect, test } from "@playwright/test";

test("opens personal activity from the account and shows the verification source", async ({ page }) => {
  await page.route("**/api/v1/me/activity", (route) => route.fulfill({
    json: { data: [{ type: "feeding", verifiedAt: "2026-11-21T12:00:00.000Z", source: "mission_review" }] },
  }));
  await page.goto("/account");
  await page.getByRole("link", { name: "سابقهٔ فعالیت" }).click();
  await expect(page.getByRole("heading", { name: "سابقهٔ فعالیت تأییدشده" })).toBeVisible();
  await expect(page.getByRole("list", { name: "فعالیت‌های تأییدشده" })).toContainText("تأیید پایان توسط مسئول مأموریت");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("shows metrics denial and supports keyboard retry after a request error", async ({ page }) => {
  let responseStatus = 403;
  await page.route("**/api/v1/missions/metrics", (route) => route.fulfill({
    status: responseStatus,
    json: responseStatus === 200 ? { data: {
      windowStart: "2026-11-01T12:00:00.000Z", windowEnd: "2026-12-01T12:00:00.000Z",
      missions: 2, respondedMissions: 1, completedMissions: 1,
      meanResponseSeconds: 120, areasWithMissions: 2, areasWithCompletedMissions: 1,
    } } : {},
  }));
  await page.goto("/operations");
  await page.getByRole("link", { name: "شاخص‌های مأموریت" }).click();
  await expect(page.getByText("شاخص‌های مأموریت برای بازبین‌های مجاز در دسترس‌اند.")).toBeVisible();
  responseStatus = 503;
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("دریافت اطلاعات انجام نشد.");
  responseStatus = 200;
  await page.getByRole("button", { name: "تلاش دوباره" }).press("Enter");
  await expect(page.getByText("۱۲۰ ثانیه", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "پوشش منطقه‌ای" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("shows sign-in and empty activity states", async ({ page }) => {
  await page.goto("/account/activity");
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toHaveAttribute("href", "/account");
  await page.route("**/api/v1/me/activity", (route) => route.fulfill({ json: { data: [] } }));
  await page.reload();
  await expect(page.getByText("هنوز مأموریت تأییدشده‌ای در سابقهٔ شما ثبت نشده است.")).toBeVisible();
});
