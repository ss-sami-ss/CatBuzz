import {sampleCats} from "../../src/app/home/discovery";
import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test.beforeEach(async({page},info)=>{
  if(info.title.startsWith("live map handles"))return;
  await page.route("**/api/v1/map?*",route=>{
    const params=new URL(route.request().url()).searchParams;
    const need=params.get("needs");
    const data=sampleCats.filter(cat=>(!need||cat.needs.some(n=>n===need))
      && cat.name?.includes(params.get("catName")??""));
    return route.fulfill({json:{data}});
  });
});

test("live Tehran weather stays separate from previews and map credits have no overlay", async ({page})=>{
  await page.route("https://api.open-meteo.com/**",route=>route.fulfill({
    json:{current:{temperature_2m:9,weather_code:0,is_day:1}},
  }));
  await page.goto("/discover");
  const panel=page.locator("[data-tehran]");
  await expect(page.locator("header summary bdi")).toHaveText("۹°C");
  await expect(panel.locator("[data-condition]")).toHaveAttribute("data-condition","☀️",{timeout:45000});
  await page.getByLabel("هوای نقشه").selectOption("برفی");
  await expect(panel.locator("[data-condition]")).toHaveAttribute("data-condition","☀️");
  await expect(panel.locator("small bdi")).toHaveText("۹°C");
  const credits=panel.locator('a[href*="openstreetmap.org"]');
  await expect(credits).toBeVisible();
  await expect(panel.getByLabel("منابع نقشه")).toHaveCount(0);
});

test("map filters needs and searches cats alongside streets", async ({page})=>{
  await page.goto("/discover");
  await page.getByRole("button",{name:"فیلتر",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"فیلتر نقشه"});
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  await expect(dialog.getByText(/نمونه|فقط فهرست|نقشه و فهرست/)).toHaveCount(0);
  await dialog.getByRole("button",{name:"فوری",exact:true}).click();
  await dialog.getByRole("button",{name:"نمایش نتایج"}).click();
  const results=page.getByRole("region",{name:"گربه‌های این محدوده"});
  await expect(results.getByRole("listitem")).toHaveCount(1);
  const search=page.getByRole("searchbox",{name:"جست‌وجوی مکان در تهران"});
  await search.fill("برفی");
  await page.getByRole("search").getByRole("button",{name:/برفی.*گربه/}).click();
  await expect(page.getByRole("dialog",{name:"اطلاعات نشان"})).toContainText("برفی");
});

test("map and list share selection and use the visible bounds", async ({ page }) => {
  await page.goto("/discover");
  const map = page.getByRole("region", { name: "نقشهٔ گربه‌ها" });
  const results = page.getByRole("region", { name: "گربه‌های این محدوده" });
  const marker = map.getByRole("button", { name: "برفی، فوری", exact: true });
  await expect(marker).toBeVisible({ timeout: 18000 });

  await marker.click();
  const popup = map.getByRole("dialog", { name: "اطلاعات نشان" });
  await expect(popup).toContainText("برفی");
  await expect(popup).toContainText("درمان");
  const rect = (await popup.boundingBox())!;
  const canvas = (await map.locator(".maplibregl-map").boundingBox())!;
  expect(Math.abs(rect.width - rect.height)).toBeLessThan(2);
  expect(rect.y + rect.height / 2).toBeCloseTo(canvas.y + canvas.height / 2, 0);
  expect(rect.x + rect.width / 2).toBeCloseTo(canvas.x + canvas.width / 2, 0);
  const colors = await map.locator('[data-point="cat"]').evaluateAll(pins =>
    pins.map(pin => getComputedStyle(pin).getPropertyValue("--cat-color")));
  expect(new Set(colors.slice(0,3)).size).toBe(3);
  expect(new Set(colors).size).toBe(7);
  await popup.getByRole("button").click();
  await expect(popup).toHaveCount(0);
  await expect(results.getByRole("button", { name: /برفی/ })).toHaveAttribute("aria-pressed", "true");
  await results.getByRole("button", { name: /نارنج/ }).click();
  await expect(map.getByRole("button", { name: "نارنج", exact: true })).toHaveAttribute("aria-pressed", "true");

  await map.getByRole("button", { name: "کوچک‌نمایی", exact: true }).click();
  await expect(map.getByRole("button", { name: "جست‌وجو در این محدوده" })).toHaveCount(0);

  await expect(results.getByRole("listitem")).toHaveCount(3);
});

test("the list stays usable when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, options?: unknown) {
        return type.startsWith("webgl") || type === "experimental-webgl"
          ? null
          : Reflect.apply(getContext, this, [type, options]);
      },
    });
  });
  await page.goto("/discover");
  await expect(page.getByRole("region", { name: "نقشهٔ گربه‌ها" }).getByRole("alert")).toHaveText("نقشه در دسترس نیست. گربه‌ها را در فهرست ببینید.", { timeout: 18000 });
  await expect(page.getByRole("region", { name: "گربه‌های این محدوده" }).getByRole("listitem")).toHaveCount(3);
});

test("live map handles denied location and keeps the most recent manual area", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, fail) => {
      fail?.({ code: 1, message: "Test permission denied", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    };
  });
  let releaseFirst!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  let markFirstHandled!: () => void;
  const firstHandled = new Promise<void>((resolve) => { markFirstHandled = resolve; });
  let requests = 0;
  const zoomLevels: string[] = [];
  await page.route("**/api/v1/map?*", async (route) => {
    const index = ++requests;
    zoomLevels.push(new URL(route.request().url()).searchParams.get("zoom") ?? "");
    if (index === 1) await first;
    try {
      await route.fulfill({ json: { data: [{
        kind: "cat", id: `00000000-0000-4000-8000-00000000000${index}`,
        name: index === 1 ? "نمونهٔ پاسخ قدیمی" : index === 2 ? "نمونهٔ محدودهٔ تازه" : "نمونهٔ محدودهٔ گروه",
        center: [51.399, 35.728], needs: [], lastSeenAt: "2026-11-12T12:00:00Z", thumbnailUrl: null,
      }, ...(index === 1 ? [] : [{ kind: "cluster", cellId: "fixture-group", center: [51.41, 35.735], count: 4 }])] } });
    } finally {
      if (index === 1) markFirstHandled();
    }
  });
  try {
    await page.goto("/discover");
    await expect.poll(() => requests).toBe(1);
    const map = page.getByRole("region", { name: "نقشهٔ گربه‌ها" });
    await map.getByRole("button", { name: "نمایش محدودهٔ تقریبی من" }).click({ timeout: 18000 });
    await expect(map.getByText(/موقعیت در دسترس نیست/)).toBeVisible();
    await expect(map.getByText(/موقعیت در دسترس نیست/)).toHaveCount(0, { timeout: 8000 });
    await map.getByRole("button", { name: "نمایش محدودهٔ تقریبی من" }).click();
    await map.getByRole("button", { name: "بستن پیام موقعیت" }).click();
    await expect(map.getByText(/موقعیت در دسترس نیست/)).toHaveCount(0);
    await map.getByRole("button", { name: "کوچک‌نمایی", exact: true }).click();
    await expect(map.getByRole("button", { name: "جست‌وجو در این محدوده" })).toHaveCount(0);
    const results = page.getByRole("region", { name: "گربه‌های این محدوده" });
    await expect(results.getByRole("button", { name: /محدودهٔ تازه/ })).toBeVisible();
    const group = map.getByRole("button", { name: "بررسی محدودهٔ گروه ۴ گربه" });
    await expect(group).toBeVisible();
    expect(zoomLevels[0]).toBe("14");
    expect(Number(zoomLevels[1])).toBeLessThan(14);
    releaseFirst();
    await firstHandled;
    await group.press("Enter");
    await expect(results.getByRole("button", { name: /محدودهٔ گروه/ })).toBeVisible();
    expect(Number(zoomLevels[2])).toBeGreaterThan(Number(zoomLevels[1]));
    await map.getByRole("button", { name: "کوچک‌نمایی", exact: true }).click();
    const searchArea = map.getByRole("button", { name: "جست‌وجو در این محدوده" });
    await expect(searchArea).toHaveCount(0);
    await expect.poll(() => requests, { timeout: 12000 }).toBe(4);
    await expect(results.getByRole("button", { name: /محدودهٔ گروه/ })).toBeVisible();
    await expect(results.getByRole("button", { name: /پاسخ قدیمی/ })).toHaveCount(0);
    await expect(page.getByText(/۴ گربه در نقاط گروه‌بندی‌شده/)).toBeVisible();
    await expect(map.getByRole("button", { name: "نمایش محدودهٔ تقریبی من" })).toBeVisible({ timeout: 18000 });
    await expect.poll(() => requests).toBe(4);
    expect(Number(zoomLevels[3])).toBe(Number(zoomLevels[2]) - 1);
  } finally { releaseFirst(); }
});

test("Tehran overview and veterinary locations", async ({ page }) => {
  await page.goto("/discover");
  const list = page.getByRole("combobox", { name: "دامپزشکی‌های تهران" });
  await expect(list).toBeVisible({ timeout: 18000 });
  const location = page.getByRole("button", { name: "نمایش محدودهٔ تقریبی من" });
  const zoom = page.getByRole("button", { name: "کوچک‌نمایی", exact: true });
  expect((await location.boundingBox())!.y).toBeGreaterThan((await zoom.boundingBox())!.y);
  const places = page.getByRole("searchbox", { name: "جست‌وجوی مکان در تهران" });
  expect((await places.boundingBox())!.y).toBeLessThan((await zoom.boundingBox())!.y);
  await page.getByLabel("فصل نقشه").selectOption("2");
  await page.getByLabel("هوای نقشه").selectOption("برفی");
  await expect(page.locator('[data-sky="برفی"]')).toBeVisible();
  const strength = page.getByRole("slider", { name: /شدت بارش/ });
  await strength.press("End");
  await expect(strength).toHaveValue("1");
  await page.getByLabel("هوای نقشه").selectOption("بارانی");
  await expect(page.locator('canvas[data-sky="بارانی"]')).toBeVisible();
  const panel = page.locator("[data-tehran]");
  const tint = await panel.locator("[data-sky]").evaluate(node => getComputedStyle(node).backgroundColor);
  expect(tint).not.toBe("rgba(0, 0, 0, 0)");
  expect(await panel.evaluate(node => getComputedStyle(node).backgroundImage)).toContain(tint);
  await strength.press("Home");
  await expect(strength).toHaveValue("0.05");
  await page.getByRole("button", { name: "نقشهٔ ساده" }).click();
  await expect(page.locator("[data-sky]")).toHaveCount(0);
  await page.getByRole("button", { name: "نمای فصلی" }).click();
  await expect(page.getByLabel("فصل نقشه")).toHaveValue("2");
  await page.getByRole("button", { name: "نمای تهران" }).click();
  await expect(page.locator("[data-overview]")).toHaveCount(1, { timeout: 12000 });
  const points = page.locator("[data-point]:visible");
  expect(await points.count()).toBeGreaterThan(0);
  expect(await points.count()).toBeLessThanOrEqual(3);
  if (await list.locator("option").count() > 1) {
    await list.selectOption({ index: 1 });
    const info = page.getByRole("dialog", { name: "اطلاعات نشان" });
    await expect(info).toContainText("خدمات");
    await expect(info).toContainText("نشانی");
  } else await expect(page.locator('[data-point="vet"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("Persian map search opens a neighbourhood and then a local street at maximum zoom", async ({ page }) => {
  await page.goto("/discover");
  const search = page.getByRole("searchbox", { name: "جست‌وجوی مکان در تهران" });
  await expect(search).toBeEnabled({ timeout: 20000 });
  await search.fill("ناموجودآزمایشی");
  await expect(page.getByText(/گربه یا مکانی پیدا نشد/)).toBeVisible();
  await search.fill("یوسف‌آباد");
  await search.press("Enter");
  await expect(page.locator("[data-focus]")).toHaveText("یوسف آباد");
  await expect(page.locator('[data-kind="3"]')).toHaveCount(0);
  await search.fill("فضل اللهی");
  await page.getByRole("search", { name: "جست‌وجوی مکان در تهران" }).getByRole("button", { name: /فضل اللهی/ }).first().click();
  await expect(page.locator('[data-kind="3"][data-focus]')).toBeVisible({ timeout: 12000 });
  await expect(page.getByRole("button", { name: "بزرگ‌نمایی", exact: true })).toBeDisabled({ timeout: 12000 });
  await expect(page.locator('[data-kind="3"]:not([data-focus])').first()).toBeVisible();
});

test("clinic review requires an authorized session", async ({ page }) => {
  await page.goto("/operations/clinics");
  await expect(page.getByText("ورود با حساب مدیر دامپزشکی‌ها لازم است.")).toBeVisible();
  await expect(page.getByRole("button", { name: "تأیید و انتشار روی نقشه" })).toHaveCount(0);
});

test("live map handles Sima Iran count and all twenty cats at the final two zooms",async({page})=>{
  test.skip(process.env.CATBUZZ_TEST_LOCAL_MAP !== "1", "Requires the local Sima Iran map seed");
  test.setTimeout(180000);
  await page.goto("/discover");
  const map=page.locator(".maplibregl-map");
  const search=page.getByRole("searchbox",{name:"جست‌وجوی مکان در تهران"});
  await expect(search).toBeEnabled({timeout:55000});
  await search.fill("سیمای ایران");
  await page.getByRole("button",{name:/سیمای ایران/}).filter({hasText:"خیابان"}).first().click({timeout:40000});
  const group=map.locator('[data-cat-id*="-0000000001"]:not([hidden])');
  await expect(group).toHaveCount(20,{timeout:35000});
  await expect(group.first()).toHaveAttribute("data-compact","",{timeout:10000});
  await map.locator(".maplibregl-ctrl-zoom-in").click();
  await expect(group.first()).not.toHaveAttribute("data-compact","",{timeout:20000});
  await expect(group).toHaveCount(20);
  const fits=()=>group.evaluateAll(nodes=>nodes.every(node=>{
    const bounds=node.closest(".maplibregl-map")!.getBoundingClientRect();
    const box=node.getBoundingClientRect();
    return box.left>=bounds.left && box.right<=bounds.right && box.top>=bounds.top && box.bottom<=bounds.bottom;
  }));
  await expect.poll(fits).toBe(true);
  await map.locator(".maplibregl-ctrl-zoom-out").click();
  await expect(group.first()).toHaveAttribute("data-compact","",{timeout:20000});
  await expect(group).toHaveCount(20);
  await expect.poll(fits).toBe(true);
  await map.locator(".maplibregl-ctrl-zoom-out").click();
  await expect(group).toHaveCount(1,{timeout:20000});
  await expect(map.locator('[data-point="group"][data-lng="51.360529"]:not([hidden])')).toHaveText("۲۰");
  for(let zoom=14;zoom>=10;zoom--){
    await map.locator(".maplibregl-ctrl-zoom-out").click();
    await expect(map.locator("canvas[data-zoom='"+zoom+"']")).toHaveCount(1,{timeout:30000});
    await expect(group).toHaveCount(1);
  }
});

test("weather dismissal and sidebar pagination",async({page})=>{
  await page.goto("/discover");
  const weather=page.locator("header summary").filter({has:page.locator("bdi")});
  await weather.click();
  const city=page.getByLabel("انتخاب شهر",{exact:true});
  await expect(city).toBeVisible();
  await city.fill("Shir");
  const suggestions = page.getByRole("list", { name: "پیشنهاد شهرها" });
  const shiraz = suggestions.getByRole("button", { name: "شیراز", exact: true });
  await expect(shiraz).toBeVisible();
  const fieldBounds = (await city.boundingBox())!;
  const suggestionsBounds = (await suggestions.boundingBox())!;
  expect(suggestionsBounds.y).toBeGreaterThanOrEqual(fieldBounds.y + fieldBounds.height - 1);
  expect(suggestionsBounds.x).toBeCloseTo(fieldBounds.x, 0);
  await shiraz.click();
  await expect(city).toHaveValue("شیراز");
  await expect(suggestions).toHaveCount(0);
  await city.fill("شیراز");
  await expect(page.getByRole("button",{name:"نمایش هوا"})).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(city).toBeHidden();
  await weather.click();
  await weather.click();
  await expect(city).toBeHidden();
  await weather.click();
  await page.getByRole("heading",{name:"گربه‌های این محدوده"}).click();
  await expect(city).toBeHidden();
  const nav=page.getByRole("navigation",{name:"صفحه‌های گربه‌ها"});
  await nav.getByRole("button").last().click();
  await expect(page.getByRole("region",{name:"گربه‌های این محدوده"}).getByRole("listitem")).toHaveCount(2);
});
