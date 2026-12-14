import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("مسیر حساب از صفحهٔ اصلی برای کاربر مهمان در دسترس است", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  const weatherWidth = await header.locator("summary").evaluate((element) => getComputedStyle(element).width);
  for (const name of ["ورود", "ثبت‌نام"]) {
    await expect(header.getByRole("button", { name, exact: true })).toHaveCSS("width", weatherWidth);
    await expect(header.getByRole("button", { name, exact: true })).toHaveCSS("height", "48px");
  }
  await expect(header.getByRole("link", { name: "CatBuzz" })).toHaveCSS("border-top-width", "0px");
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "ورود به CatBuzz" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("برای دسترسی به حساب وارد شوید.");
  await expect(page.getByLabel("نام کاربری، ایمیل یا شمارهٔ تلفن")).toBeVisible();
  await expect(page.getByRole("button", { name: "ورود با رمز عبور", exact: true })).toBeEnabled();
  await expect(page.getByText("ورود با حساب آزمایشی محلی", { exact: true })).toHaveCount(0);
  const dialog = page.getByRole("dialog");
  const passwordInput = dialog.locator('input[name="password"]');
  await passwordInput.fill("hidden-value");
  await dialog.getByRole("button", { name: "نمایش رمز", exact: true }).click();
  await expect(passwordInput).toHaveAttribute("type", "text");
  await dialog.getByRole("button", { name: "پنهان کردن رمز", exact: true }).click();
  await expect(passwordInput).toHaveAttribute("type", "password");
  await dialog.getByRole("button", { name: "رمز عبور را فراموش کرده‌ام" }).click();
  await expect(dialog.getByLabel("ایمیل یا شمارهٔ تلفن")).toBeVisible();
  await dialog.getByRole("button", { name: "بازگشت به ورود" }).click();
  await dialog.getByRole("button", { name: "ثبت‌نام", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "عضویت در CatBuzz" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ورود", exact: true })).toBeFocused();
});
test("حساب جدید با کد ایمیل فعال می‌شود و تغییرات حساب باقی می‌ماند", async ({ page, request }) => {
  test.skip(!process.env.CATBUZZ_TEST_MAILPIT, "Requires the local CatBuzz database, Redis and Mailpit.");
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  const suffix = randomUUID().replaceAll("-", "").slice(0, 16);
  const email = `account-${suffix}@example.test`;
  const username = `test_${suffix}`;
  const password = `Sample-${suffix}`;

  await page.goto("/");
  await page.getByRole("button", { name: "ثبت‌نام", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog", { name: "عضویت در CatBuzz" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("برای دسترسی به حساب وارد شوید.");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("نوع درخواست")).toHaveCount(0);
  await dialog.getByRole("textbox", { name: /^نام\s*\*?$/ }).fill("نام آزمایشی");
  await dialog.getByLabel("نام خانوادگی").fill("حساب آزمایشی");
  await dialog.getByLabel("نام کاربری").fill(username);
  await dialog.locator('input[name="password"]').fill(password);
  await dialog.getByLabel("تکرار رمز عبور").fill("different-password");
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill(email);
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(dialog.getByText("رمز عبور و تکرار آن یکسان نیستند.", { exact: true })).toBeVisible();
  await dialog.getByLabel("تکرار رمز عبور").fill(password);
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill("09120000000");
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("ارسال پیامک فعال نیست");
  await dialog.getByLabel("ایمیل یا شمارهٔ تلفن").fill(email);
  await dialog.getByRole("button", { name: "دریافت کد تأیید", exact: true }).click();
  await expect(page.getByRole("heading", { name: "تأیید ایمیل" })).toBeVisible();

  let code: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    if (!response.ok()) return undefined;
    const result = await response.json() as { messages: { Subject: string }[] | null };
    code = result.messages?.[0]?.Subject.match(/\b\d{6}\b/)?.[0];
    return code;
  }).toBeTruthy();

  await page.getByLabel("کد شش‌رقمی").fill(code!);
  await page.getByRole("button", { name: "تأیید کد", exact: true }).click();
  const profileMenu = page.getByRole("button", { name: "منوی پروفایل" });
  const workspace = page.getByRole("navigation", { name: "فضای کار شما" });
  const mobile = (page.viewportSize()?.width ?? 0) <= 900;
  const hamburger = page.getByRole("button", { name: "منوی امکانات" });
  await expect(profileMenu).toBeVisible();
  if (mobile) {
    await expect(workspace).toHaveCount(0);
    expect((await hamburger.boundingBox())!.x).toBeGreaterThan((await profileMenu.boundingBox())!.x);
  } else {
    await expect(hamburger).toBeHidden();
    expect(await workspace.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await expect(profileMenu).toHaveCSS("height", "48px");
  const header = page.getByRole("banner");
  const weather = header.locator("summary");
  await expect(weather).toHaveCSS("height", "48px");
  await expect(header.getByRole("link", { name: "CatBuzz" })).toHaveCSS("height", "48px");
  await expect(weather).toHaveCSS("width", await profileMenu.evaluate((element) => getComputedStyle(element).width));
  expect((await weather.boundingBox())!.y).toBeCloseTo((await profileMenu.boundingBox())!.y, 0);
  if (mobile) await hamburger.click();
  await expect(workspace.getByRole("link", { name: "نقشه و پرونده‌ها" })).toBeVisible();
  await expect(workspace.getByRole("link", { name: "مأموریت‌های داوطلبی" })).toHaveCount(0);
  await workspace.getByRole("link", { name: "نقشه و پرونده‌ها" }).click();
  await expect(page).toHaveURL(/\/discover$/);
  await expect(page.getByRole("navigation", { name: "مسیر بخش" })).toHaveCount(0);
  if (mobile) await hamburger.click();
  const active = workspace.locator('[aria-current="page"]');
  await expect(active).toHaveText("نقشه و پرونده‌ها");
  await expect(active).toHaveCSS("background-image", /linear-gradient/);
  if (mobile) {
    await page.keyboard.press("Escape");
    await expect(workspace).toHaveCount(0);
  }
  await page.goto("/");
  await profileMenu.click();
  await expect(profileMenu).toContainText(username);
  await page.getByRole("button", { name: "پروفایل", exact:true }).click();
  await expect(page.getByRole("dialog", { name: "ویرایش پروفایل" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "ویرایش پروفایل" })).toHaveCSS("scrollbar-width", "none");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("textbox", { name: /^نام\s*\*?$/ })).toHaveValue("نام آزمایشی");
  await expect(page.getByLabel("نام خانوادگی")).toHaveValue("حساب آزمایشی");
  await expect(page.getByLabel("نام کاربری عمومی")).toHaveValue(username);
  await page.getByRole("button", { name: "ذخیرهٔ مشخصات" }).click();
  await expect(page.getByRole("status")).toHaveText("مشخصات ذخیره شد.");

  const feeding = page.getByRole("checkbox", { name: "غذارسانی" });
  await feeding.focus();
  await feeding.press("Space");
  await page.getByRole("checkbox", { name: "جابه‌جایی" }).check();
  await page.getByRole("button", { name: "ذخیرهٔ توانمندی‌ها" }).click();
  await expect(page.getByRole("status")).toHaveText("توانمندی‌ها ذخیره شد.");
  const image = await page.screenshot({ clip: { x: 0, y: 0, width: 24, height: 24 } });
  await page.getByLabel("عکس پروفایل").setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: image });
  await page.getByRole("button", { name: "ذخیرهٔ عکس" }).click();
  await expect(page.getByRole("status")).toHaveText("عکس پروفایل ذخیره شد.");

  await page.reload();
  await profileMenu.click();
  await page.getByRole("button", { name: "پروفایل", exact:true }).click();
  await expect(page.getByLabel("نام کاربری عمومی")).toHaveValue(`test_${suffix}`);
  await expect(feeding).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "جابه‌جایی" })).toBeChecked();

  await page.goto("/");
  if (mobile) await hamburger.click();
  await workspace.getByRole("button", { name: "کارهای من" }).click();
  await expect(workspace.getByRole("link", { name: "مأموریت‌های داوطلبی" })).toHaveCount(1);
  if (mobile) {
    await workspace.getByRole("link", { name: "تقویم", exact: true }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(workspace).toHaveCount(0);
  }
  await profileMenu.click();
  await expect(page.getByRole("dialog").locator('img[src^="data:image/jpeg;base64,"]')).toHaveCount(1);
  await page.getByRole("button", { name: "خروج از حساب" }).click();
  await page.getByRole("button",{name:"تأیید خروج"}).click();
  await expect(profileMenu).toHaveCount(0);
  expect((await page.request.get("/api/v1/me")).status()).toBe(401);
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  const passwordForm = page.getByRole("form", { name: "ورود با رمز عبور" });
  await passwordForm.getByLabel("نام کاربری، ایمیل یا شمارهٔ تلفن").fill(email);
  await passwordForm.locator('input[name="password"]').fill(password);
  await passwordForm.getByRole("button", { name: "ورود با رمز عبور" }).click();
  await expect(profileMenu).toBeVisible();

  const authenticated = await page.context().storageState();
  const recovery = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const reset = await recovery.newPage();
    await reset.goto("/");
    await reset.getByRole("button", { name: "ورود", exact: true }).click();
    await reset.getByRole("button", { name: "رمز عبور را فراموش کرده‌ام" }).click();
    await reset.getByLabel("ایمیل یا شمارهٔ تلفن").fill(email);
    const challengeResponse = reset.waitForResponse("**/api/v1/auth/challenges");
    await reset.getByRole("button", { name: "دریافت کد بازیابی" }).click();
    const { data: challenge } = await (await challengeResponse).json();
    let recoveryCode: string | undefined;
    await expect.poll(async () => {
      const response = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
      const result = await response.json() as { messages: { Subject: string }[] | null };
      recoveryCode = result.messages?.find(({ Subject }) => Subject.includes("بازیابی رمز عبور"))?.Subject.match(/\b\d{6}\b/)?.[0];
      return recoveryCode;
    }).toBeTruthy();
    const verification = await reset.request.post("/api/v1/auth/verify", { data: { challengeId: challenge.challengeId, code: recoveryCode } });
    expect(verification.status()).toBe(422);
    await reset.getByLabel("کد شش‌رقمی").fill(recoveryCode!);
    const newPassword = `Reset-${suffix}`;
    await reset.locator('input[name="password"]').fill(newPassword);
    await reset.getByLabel("تکرار رمز تازه").fill(newPassword);
    await reset.getByRole("button", { name: "ذخیرهٔ رمز تازه" }).click();
    await expect(reset.getByText("رمز عبور تغییر کرد. با رمز تازه وارد شوید.")).toBeVisible();
    const oldSession = await request.get("/api/v1/me", { headers: {
      Cookie: authenticated.cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
    } });
    expect(oldSession.status()).toBe(401);
    const resetLogin = reset.getByRole("form", { name: "ورود با رمز عبور" });
    await resetLogin.getByLabel("نام کاربری، ایمیل یا شمارهٔ تلفن").fill(username);
    await resetLogin.locator('input[name="password"]').fill(newPassword);
    await resetLogin.getByRole("button", { name: "ورود با رمز عبور" }).click();
    await expect(reset.getByRole("button", { name: "منوی پروفایل" })).toBeVisible();
  } finally {
    await recovery.close();
  }
});
