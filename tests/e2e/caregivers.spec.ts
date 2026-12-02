import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("guest can open the caregiver directory from the home page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "نگهداری موقت", exact: true }).click();
  await expect(page.getByRole("heading", { name: "نگهداری موقت گربه" })).toBeVisible();
  await expect(page.getByRole("form", { name: "جست‌وجوی نگهدارنده" })).toBeVisible();
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("searches the caregiver map with active filters and paginates public cells", async ({ page }) => {
  const first = "00000000-0000-4000-8000-000000000001";
  const second = "00000000-0000-4000-8000-000000000002";
  const viewportRequests: URLSearchParams[] = [];
  await page.route(/\/api\/v1\/caregivers(?:\?|$)/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (!query.has("bbox")) return route.fulfill({ json: { data: [] } });
    viewportRequests.push(query);
    const next = query.has("cursor");
    return route.fulfill({ json: { data: [{
      id: next ? second : first, username: next ? "sample_second" : "sample_first",
      publicArea: { cellId: "g0.01:5140:3572", label: "محلهٔ آزمایشی", center: [51.405, 35.725], approximate: true },
      pricing: { type: "free" }, trust: { averageRating: null },
    }], meta: { nextCursor: next ? null : "sample-next" } } });
  });
  await page.goto("/caregivers");
  await page.getByLabel("نوع نگهداری").selectOption("foster");
  await page.getByLabel("از تاریخ").fill("2026-12-10");
  await page.getByLabel("تا تاریخ").fill("2026-12-12");
  await page.getByRole("button", { name: "جست‌وجو روی نقشه" }).click();
  const map = page.getByRole("region", { name: "نقشهٔ نگهدارندگان" });
  await map.getByRole("button", { name: "جست‌وجو در این محدوده" }).click({ timeout: 25_000 });
  await expect(map.getByRole("button", { name: "محلهٔ آزمایشی", exact: true })).toBeVisible();
  expect(viewportRequests[0]?.get("kind")).toBe("foster");
  expect(viewportRequests[0]?.get("from")).toBe("2026-12-10");
  expect(viewportRequests[0]?.get("to")).toBe("2026-12-12");
  expect(viewportRequests[0]?.has("area")).toBe(false);
  await page.getByRole("button", { name: "نگهدارندگان بیشتر" }).click();
  await map.getByRole("button", { name: /محلهٔ آزمایشی، .* نگهدارنده/ }).click();
  const group = page.getByRole("list", { name: "نگهدارندگان محدودهٔ انتخابی" });
  await expect(group.getByRole("link", { name: "sample_first" })).toHaveAttribute("href", "/caregivers/" + first);
  await expect(group.getByRole("link", { name: "sample_second" })).toHaveAttribute("href", "/caregivers/" + second);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "بستن نقشه" }).click();
  await expect(map).toHaveCount(0);
  await expect(page.getByText("نگهدارنده‌ای با این شرایط پیدا نشد.")).toBeVisible();
});

test("operations queues require an authorized reviewer", async ({ page }) => {
  await page.goto("/operations");
  await expect(page.getByRole("heading", { name: "پنل عملیات" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "نگهداری فعال با پروفایل تعلیق‌شده" })).toBeVisible();
  await expect(page.getByText("این صف به ورود با حساب بازبین مجاز نیاز دارد.")).toHaveCount(7);
  await expect(page.getByText("برای رسیدگی به درخواست‌های آگهی خود وارد حساب کاربری شوید.")).toBeVisible();
  await expect(page.getByRole("button", { name: /ثبت تصمیم|تخصیص مشاور/ })).toHaveCount(0);
});

test("community report form submits the decision and refreshes the queue", async ({ page }) => {
  const id = "00000000-0000-4000-8000-000000000001";
  let decided = false;
  await page.route("**/api/v1/admin/community-reports", (route) => route.fulfill({ json: {
    data: decided ? [] : [{ id, category: "privacy", body: "متن آزمایشی پست", description: "شرح آزمایشی گزارش", moderation: "visible" }],
  } }));
  await page.route(`**/api/v1/admin/community-reports/${id}/decision`, async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().postDataJSON()).toEqual({ decision: "hide", reason: "دلیل آزمایشی بازبین" });
    decided = true;
    await route.fulfill({ json: { data: { id, status: "actioned" } } });
  });
  await page.goto("/operations");
  const queue = page.getByRole("region", { name: "گزارش‌های جامعه" });
  await expect(queue.getByText("متن آزمایشی پست")).toBeVisible();
  await queue.getByRole("combobox", { name: "تصمیم گزارش جامعه" }).selectOption("hide");
  await queue.getByLabel("دلیل تصمیم").fill("دلیل آزمایشی بازبین");
  await queue.getByRole("button", { name: "ثبت تصمیم گزارش جامعه" }).click();
  await expect(queue.getByText("تصمیم ثبت شد.")).toBeVisible();
  await expect(queue.getByText("موردی در صف نیست.")).toBeVisible();
});
