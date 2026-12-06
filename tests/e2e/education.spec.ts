import { expect, test } from "@playwright/test";

test("searches reviewed articles and sends a private hazard report", async ({ page }) => {
  await page.route("**/api/v1/education**", (route) => route.fulfill({ json: {
    data: new URL(route.request().url()).searchParams.get("q") === "آب" ? [{
      slug: "sample-water", version: 2, topic: "water", title: "آموزش آزمایشی آب",
      body: "متن آزمایشی آموزش", reviewerName: null, reviewedAt: "2026-12-06T12:00:00Z",
    }] : [],
  } }));
  const reports: unknown[] = [];
  await page.route("**/api/v1/hazards", (route) => {
    if (route.request().method() === "POST") reports.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: [] } });
  });
  await page.goto("/community");
  await page.getByRole("link", { name: "آموزش و خطرهای محیطی" }).click();
  await page.getByRole("searchbox", { name: "جست‌وجوی آموزش" }).fill("آب");
  await page.getByRole("button", { name: "جست‌وجو", exact: true }).press("Enter");
  await page.getByText("آموزش آزمایشی آب", { exact: true }).click();
  await expect(page.getByText("نسخهٔ ۲", { exact: false })).toBeVisible();
  await page.getByLabel("نوع خطر").selectOption("traffic");
  await page.getByLabel("توضیح گزارش").fill("شرح خصوصی آزمایشی");
  await page.getByRole("button", { name: "ارسال برای بازبینی" }).click();
  await expect(page.getByText("گزارش برای بازبینی ثبت شد.")).toBeVisible();
  expect(reports).toEqual([expect.objectContaining({ category: "traffic", description: "شرح خصوصی آزمایشی" })]);
  await expect(page.getByText("هنوز گزارشی منتشر نشده است.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("reviewer publishes a redacted summary and removes it from the public list", async ({ page }) => {
  const id = "f3e6a8d6-ca24-4e02-a134-4248adcae210";
  let status = "pending";
  await page.route("**/api/v1/admin/hazards?status=*", (route) => route.fulfill({ json: { data:
    new URL(route.request().url()).searchParams.get("status") === status ? [{
      id, status, category: "traffic", description: "گزارش خصوصی آزمایشی",
      version: status === "pending" ? 0 : 1, summary: "خلاصهٔ عمومی آزمایشی", cellId: "g0.1:100:100",
    }] : [],
  } }));
  const actions: unknown[] = [];
  await page.route("**/api/v1/admin/hazards/" + id, (route) => {
    const input = route.request().postDataJSON();
    actions.push(input);
    status = input.action === "publish" ? "published" : "dismissed";
    return route.fulfill({ json: { data: {} } });
  });
  await page.goto("/operations");
  await page.getByRole("link", { name: "بازبینی آموزش و خطرها" }).click();
  await page.getByLabel("خلاصهٔ قابل انتشار").fill("خلاصهٔ عمومی آزمایشی");
  await page.getByLabel("شناسهٔ محدودهٔ تقریبی").fill("g0.1:100:100");
  await page.getByRole("button", { name: "انتشار خطر" }).click();
  await expect(page.getByText("تصمیم ثبت شد.")).toBeVisible();
  await page.getByLabel("وضعیت گزارش").selectOption("published");
  await page.getByRole("button", { name: "برداشتن از فهرست عمومی" }).click();
  await expect(page.getByText("گزارشی با این وضعیت وجود ندارد.")).toBeVisible();
  expect(actions).toEqual([{ action: "publish", version: 0, summary: "خلاصهٔ عمومی آزمایشی", cellId: "g0.1:100:100" },
    { action: "dismiss", version: 1 }]);
});
