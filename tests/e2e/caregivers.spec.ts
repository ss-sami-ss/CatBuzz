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
