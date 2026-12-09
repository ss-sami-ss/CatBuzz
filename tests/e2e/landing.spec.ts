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
  const signIn = await header.getByRole("button", { name: "ورود", exact: true }).boundingBox();
  expect(brand!.x).toBeLessThan(signIn!.x);
  await expect(header.locator("[data-condition]")).toHaveCSS("width", "36px");
  await page.getByLabel("تنظیم محل هواشناسی").click();
  await page.getByLabel("انتخاب شهر").selectOption({ label: "تهران" });
  await page.getByRole("button", { name: "نمایش هوا", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("تهران، صاف");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "تماس با ما" }).click();
  await expect(page.getByRole("dialog", { name: "تماس با ما" }).getByRole("form", { name: "فرم تماس" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "دربارهٔ ما" }).click();
  await expect(page.getByRole("dialog", { name: "دربارهٔ ما" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("shared site chrome and all footer sections stay available on internal pages", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByRole("banner").getByRole("link", { name: "CatBuzz" })).toBeVisible();
  const footer = page.getByRole("contentinfo");
  const logo = (await footer.getByRole("link", { name: "CatBuzz" }).boundingBox())!;
  const menu = (await footer.getByRole("navigation").boundingBox())!;
  expect(logo.y + logo.height).toBeLessThan(menu.y);
  expect(logo.x + logo.width / 2).toBeCloseTo(menu.x + menu.width / 2, 0);
  expect((await footer.getByRole("navigation").evaluate((element) => getComputedStyle(element).gridTemplateColumns)).split(" ")).toHaveLength(2);
  for (const title of ["راهنمای شروع", "سؤالات متداول", "همکاری با CatBuzz"]) {
    await footer.getByRole("button", { name: title }).click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: title })).toHaveCount(0);
  }
});

test("landing cards respond to hover or touch and respect reduced motion", async ({ page }, testInfo) => {
  const mobile = testInfo.project.name.startsWith("mobile");
  await page.emulateMedia({ reducedMotion: mobile ? "reduce" : "no-preference" });
  await page.goto("/");
  const tile = page.locator("main article").first();
  const opacity = () => tile.evaluate((el) => Number(getComputedStyle(el, "::before").opacity));
  if (mobile) {
    await tile.scrollIntoViewIfNeeded();
    const box = await tile.boundingBox();
    if (!box) throw new Error("Missing landing card");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await expect.poll(opacity).toBeGreaterThan(.7);
    await expect(tile).toHaveCSS("transform", "none");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await tile.hover();
    await expect.poll(opacity).toBeGreaterThan(.9);
    await page.mouse.move(0, 0);
  }
  await expect.poll(opacity).toBe(0);
  await page.goto("/about");
  await expect(page.locator("body")).toHaveCSS("background-image", /radial-gradient/);
});
