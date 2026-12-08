import { expect, test } from "@playwright/test";

test("landing keeps discovery out of the public home and offers weather and footer routes", async ({ page }) => {
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({
    json: { current: { temperature_2m: 13, weather_code: 0, is_day: 1 } },
  }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("گربه‌های محله");
  await expect(page.getByRole("searchbox", { name: "جست‌وجوی گربه" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "مأموریت‌ها", exact: true })).toHaveCount(0);
  const header = page.getByRole("banner");
  const brand = await header.getByRole("link", { name: "CatBuzz" }).boundingBox();
  const signIn = await header.getByRole("link", { name: "ورود", exact: true }).boundingBox();
  expect(brand!.x).toBeLessThan(signIn!.x);
  await page.getByLabel("تنظیم محل هواشناسی").click();
  await page.getByLabel("انتخاب شهر").selectOption({ label: "تهران" });
  await page.getByRole("button", { name: "نمایش هوا", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("تهران، صاف");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "تماس با ما" }).click();
  await expect(page.getByRole("form", { name: "فرم تماس" })).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: "دربارهٔ ما" }).click();
  await expect(page.getByRole("heading", { name: "دربارهٔ ما" })).toBeVisible();
});

test("account tools follow verified credentials and caregiver profile", async ({ page }) => {
  const endpoints = {
    "me": { id: "test-user", status: "active", version: 0 },
    "me/capabilities": { capabilities: ["foster"] },
    "me/credentials": [{ profession: "veterinarian", status: "verified" }],
    "me/adoption-readiness": { permanent: false, foster: false },
    "me/caregiver-profile": null,
  };
  for (const [path, data] of Object.entries(endpoints)) {
    await page.route(`**/api/v1/${path}`, (route) => route.fulfill({ json: { data } }));
  }
  await page.goto("/account");
  const workspace = page.getByRole("navigation", { name: "فضای کار شما" });
  await expect(workspace.getByRole("link", { name: "فضای کار دامپزشک" })).toHaveAttribute("href", "/veterinary#veterinary-queue");
  await expect(workspace.getByRole("link", { name: "مدیریت نگهداری و واگذاری" })).toBeVisible();
  await page.route("**/api/v1/me/credentials", (route) => route.fulfill({
    json: { data: [{ profession: "veterinarian", status: "pending" }] },
  }));
  await page.reload();
  await expect(workspace.getByRole("link", { name: "مدیریت نگهداری و واگذاری" })).toBeVisible();
  await expect(workspace.getByRole("link", { name: "فضای کار دامپزشک" })).toHaveCount(0);
});
