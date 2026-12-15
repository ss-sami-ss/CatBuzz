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
  await expect(header.locator("summary bdi")).toHaveText("۱۳°C");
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

test("the hero map supports feeding, pointer pursuit and dragging a shelter", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const map = page.getByRole("figure", { name: "نقشهٔ تعاملی مراقبت از گربه‌ها" });
  const food = map.getByRole("button", { name: "نزدیک کردن غذا به گربه" });
  const house = map.getByRole("button", { name: "نزدیک کردن خانه به گربه" });
  await expect(map.locator("[data-cat]")).toHaveCount(6);
  for (const mood of ["happy", "hungry", "sad", "urgent"]) {
    await expect(map.locator(`[data-mood="${mood}"]`).first()).toBeVisible();
  }
  await expect(page.getByText("نقشهٔ نمایشی", { exact: true })).toHaveCount(0);
  await food.focus();
  await page.keyboard.press("Enter");
  await expect(map.locator('[data-state="food"]')).toHaveCount(1);
  await map.getByRole("button", { name: "شروع دوبارهٔ نقشه" }).click();
  const cat = map.locator('[data-cat="1"]');
  const before = (await cat.boundingBox())!;
  if (!testInfo.project.name.startsWith("mobile")) {
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await expect.poll(async () => (await cat.boundingBox())!.x).not.toBe(before.x);
  }
  const target = (await cat.boundingBox())!;
  const start = (await house.boundingBox())!;
  if (testInfo.project.name.startsWith("mobile")) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: target.x + target.width / 2, y: target.y + target.height / 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 6 });
    await page.mouse.up();
  }
  await expect(cat).toHaveAttribute("data-state", "house");
});

test("both map tools attract nearby groups and leave distant cats alone", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith("mobile"), "Mouse dragging is covered on desktop, touch in the map interaction test.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const map = page.getByRole("figure", { name: "نقشهٔ تعاملی مراقبت از گربه‌ها" });
  for (const [tool, label] of [["food", "غذا"], ["house", "خانه"]]) {
    const first = (await map.locator('[data-cat="1"]').boundingBox())!;
    const second = (await map.locator('[data-cat="4"]').boundingBox())!;
    const start = (await map.getByRole("button", { name: `نزدیک کردن ${label} به گربه` }).boundingBox())!;
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move((first.x + second.x + first.width) / 2, (first.y + second.y + first.height) / 2);
    await page.mouse.up();
    await expect(map.locator(`[data-state="${tool}"]`)).toHaveCount(2);
    await expect(map.locator('[data-cat="6"]')).toHaveAttribute("data-state", "idle");
    if (tool === "food") {
      const fed = map.locator('[data-state="food"]');
      const position = (await fed.first().boundingBox())!;
      await page.mouse.move(position.x + position.width / 2, position.y + position.height / 2);
      await expect(fed).toHaveCount(1);
      const overlaps = await map.locator('[data-cat]:not([data-state="house"])').evaluateAll((pins) => {
        const boxes = pins.map((pin) => pin.getBoundingClientRect());
        return boxes.some((a, index) => boxes.slice(index + 1).some((b) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
      });
      expect(overlaps).toBe(false);
    }
    await map.getByRole("button", { name: "شروع دوبارهٔ نقشه" }).click();
  }
});

test("internal titles align right without section breadcrumbs", async ({page})=>{
  for(const path of ["/caregivers","/cats/new","/veterinary","/clinics"]){
    await page.goto(path);
    await expect(page.getByRole("navigation",{name:"مسیر بخش"})).toHaveCount(0);
    await expect(page.locator("main h1").first()).toHaveCSS("text-align","right");
  }
});

test("clinic filters, pictures and details stay on the same page",async({page})=>{
  await page.goto("/clinics");
  const main=page.getByRole("main");
  await expect(main.getByText("فهرست کلینیک‌ها")).toHaveCount(0);
  await main.getByRole("combobox",{name:"شهر",exact:true}).selectOption("تهران");
  await main.getByRole("combobox",{name:"منطقه",exact:true}).selectOption("3");
  await main.getByRole("combobox",{name:"محله",exact:true}).selectOption("ونک");
  await main.getByRole("combobox",{name:"نوع خدمات و امکانات",exact:true}).selectOption("سی‌تی‌اسکن");
  const card=main.getByRole("button",{name:/کلینیک پنجهٔ مهر/});
  await expect(card).toBeVisible();
  await expect.poll(()=>card.locator("img").evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(500);
  await card.click();
  const detail=page.getByRole("dialog",{name:"کلینیک پنجهٔ مهر"});
  await expect(detail).toContainText("آندوسکوپی");
  await expect(detail).toContainText("ساعات کاری");
  await expect(page).toHaveURL(/clinics$/);
  await detail.getByLabel("بستن جزئیات").click();
  await expect(detail).toBeHidden();
  await main.getByRole("combobox",{name:"نوع خدمات و امکانات",exact:true}).selectOption("پانسیون");
  await expect(main.getByText("مرکزی با این مشخصات پیدا نشد.")).toBeVisible();
  await main.getByText("پاک کردن فیلترها").click();
  await expect(main.getByText("کلینیک خانهٔ آرام")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
