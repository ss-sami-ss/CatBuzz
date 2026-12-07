import { expect, test } from "@playwright/test";

for (const width of [360, 768, 1440]) {
  test(`education disclosure works by keyboard and fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.route("**/api/v1/education", (route) => route.fulfill({ json: { data: [{
      slug: "sample-rtl", title: "راهنمای آزمایشی", topic: "water", version: 2,
      body: "متن آزمایشی برای بررسی چیدمان و خوانایی صفحه",
      reviewedAt: "2026-12-06T12:00:00Z", reviewerName: "sample_review",
    }] } }));
    await page.route("**/api/v1/hazards", (route) => route.fulfill({ json: { data: [] } }));
    await page.goto("/education");
    const root = page.locator("html");
    await expect(root).toHaveAttribute("lang", "fa");
    await expect(root).toHaveAttribute("dir", "rtl");
    const disclosure = page.locator("summary").filter({ hasText: "راهنمای آزمایشی" });
    await disclosure.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("متن آزمایشی برای بررسی چیدمان و خوانایی صفحه")).toBeVisible();
    await expect(disclosure).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByText("متن آزمایشی برای بررسی چیدمان و خوانایی صفحه")).toBeHidden();
    expect(await root.evaluate((element) => element.scrollWidth <= innerWidth)).toBe(true);
  });

  test(`mission metrics stays readable with long values at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.route("**/api/v1/missions/metrics", (route) => route.fulfill({ json: { data: {
      windowStart: "2026-11-06T12:00:00Z", windowEnd: "2026-12-06T12:00:00Z",
      missions: 12500, respondedMissions: 0, completedMissions: 0, meanResponseSeconds: null,
      areasWithMissions: 1024, areasWithCompletedMissions: 0,
    } } }));
    await page.goto("/operations/mission-metrics");
    await expect(page.getByRole("heading", { name: "پوشش منطقه‌ای" })).toBeVisible();
    await expect(page.getByText("هنوز پذیرشی ثبت نشده")).toBeVisible();
    expect(await page.locator("html").evaluate((element) => element.scrollWidth <= innerWidth)).toBe(true);
  });
}
