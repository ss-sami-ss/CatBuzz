import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("guest can open the caregiver directory", async ({ page }) => {
  await page.goto("/caregivers");
  await expect(page.getByRole("heading", { name: "سرپرستی گربه‌ها" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "گربه‌های نیازمند سرپرست" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "افراد آمادهٔ سرپرستی" })).toBeVisible();
  await expect(page.getByRole("form", { name: "جست‌وجوی نگهدارنده" })).toBeVisible();
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("shows adoption listings and lets a user save and clear readiness", async ({ page }) => {
  test.setTimeout(90000);
  const catId = "00000000-0000-4000-8000-000000000011";
  // Keep the mock across reloads without intercepting Next's streamed page requests.
  await page.addInitScript((catId)=>{
    const realFetch=window.fetch.bind(window);
    window.fetch=async(input,options)=>{
      if(input==="/api/v1/adoption-listings") return Response.json({data:[{
        id:catId,catId,catName:"گربهٔ آزمایشی",kind:"permanent",description:"آگهی آزمایشی",
      }]});
      if(input==="/api/v1/me/adoption-readiness"){
        if(options?.method==="PUT") sessionStorage.setItem("test-readiness",String(options.body));
        return Response.json({data:JSON.parse(sessionStorage.getItem("test-readiness")??"null")??
          {permanent:false,foster:false,fromDate:null,toDate:null}});
      }
      return realFetch(input,options);
    };
  },catId);
  await page.goto("/caregivers");
  const listing = page.getByRole("link", { name: "پرونده و درخواست سرپرستی گربهٔ آزمایشی" });
  await expect(listing).toHaveAttribute("href", `/cats/${catId}#adoption-title`);
  await page.goto("/account/care");
  await expect(page.getByText("گربه‌های نیازمند سرپرست")).toHaveCount(0);
  const form = page.getByRole("form", { name: "اعلام آمادگی برای سرپرستی" });
  const kind = form.getByRole("combobox", { name: "نوع نگهداری" });
  await form.getByLabel("شهر").fill("تهران");
  await form.getByLabel("محله").fill("ونک");
  await form.getByLabel("تجربهٔ نگهداری").fill("دو سال");
  await form.getByLabel("شرایط خانه").fill("پنجره ایمن");
  await kind.selectOption("permanent");
  await expect(form.getByLabel("از تاریخ")).toHaveCount(0);
  await kind.selectOption("foster");
  await form.getByLabel("از تاریخ").fill("2026-12-15");
  await form.getByLabel("تا تاریخ").fill("2026-12-14");
  await form.getByRole("button", { name: "ذخیرهٔ آمادگی" }).click();
  await expect(form.getByRole("alert")).toContainText("تاریخ پایان");
  await form.getByLabel("تا تاریخ").fill("2026-12-20");
  await form.getByRole("button", { name: "ذخیرهٔ آمادگی" }).click();
  await expect(form.getByRole("status")).toHaveText("آمادگی شما ذخیره شد.");
  await page.reload({waitUntil:"domcontentloaded"});
  await expect(kind).toHaveValue("foster",{timeout:20000});
  await expect(form.getByLabel("از تاریخ")).toHaveValue("2026-12-15");
  await expect(form.getByLabel("تا تاریخ")).toHaveValue("2026-12-20");
  expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await form.getByRole("button", { name: "حذف اعلام آمادگی" }).click();
  await expect(form.getByRole("status")).toHaveText("آمادگی شما لغو شد.");
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("test-readiness")!))).toEqual({ permanent: false, foster: false, fromDate: null, toDate: null });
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

test("shows private foster instructions and clears them after a denied refresh", async ({ page }) => {
  const stay = "00000000-0000-4000-8000-000000000010";
  const cat = "00000000-0000-4000-8000-000000000011";
  const path = "/api/v1/placements/" + stay;
  let state: "error" | "empty" | "ready" | "denied" = "error";
  await page.route("**" + path, (route) => route.fulfill({ json: { data: {
    kind: "foster", status: "in_care", version: 1, role: "caregiver", catIds: [cat],
    fromDate: "2026-12-01", toDate: "2026-12-10",
  } } }));
  await page.route("**" + path + "/reports", (route) => route.fulfill({ json: { data: [] } }));
  await page.route("**" + path + "/contact", (route) => route.fulfill({ status: 404, json: {} }));
  const note = "دستور مراقبت آزمایشی";
  const dose = "00000000-0000-4000-8000-000000000012";
  await page.route("**" + path + "/medication", (route) => route.fulfill({ json: { data: [
    { id: dose, instructionId: stay, scheduledAt: "2026-01-01T08:00:00Z", completedAt: null, status: "scheduled", version: 0 },
    { id: cat, instructionId: stay, scheduledAt: "2099-12-02T08:00:00Z", completedAt: null, status: "scheduled", version: 0 },
  ] } }));
  await page.route("**" + path + "/medication/" + dose, (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ version: 0 });
    return route.fulfill({ json: { data: { id: dose, status: "done", version: 1, completedAt: "2026-12-03T08:00:00Z" } } });
  });
  await page.route("**" + path + "/care-instructions", (route) => route.fulfill({
    status: state === "denied" ? 404 : state === "error" ? 503 : 200,
    json: { data: state === "ready" ? [{ id: stay, catId: cat, occurredAt: "2026-12-02T08:00:00Z", note }] : [] },
  }));
  await page.goto("/caregivers/stays/" + stay);
  const section = page.getByRole("region", { name: "دستورهای دامپزشک" });
  await expect(section.getByRole("alert")).toBeVisible();
  state = "empty";
  await section.getByRole("button", { name: "تلاش دوباره برای دریافت دستورها" }).click();
  await expect(section.getByText("هنوز دستور مراقبتی ثبت نشده است.")).toBeVisible();
  state = "ready";
  const refresh = section.getByRole("button", { name: "به‌روزرسانی دستورها" });
  await refresh.click();
  await expect(section.getByText(note)).toBeVisible();
  await expect(section.getByRole("link", { name: "پروندهٔ گربه" })).toHaveAttribute("href", "/cats/" + cat);
  const medication = section.getByRole("region", { name: "نوبت‌های دارو" });
  await expect(medication.getByText("هنوز موعد نوبت نرسیده است.")).toBeVisible();
  await medication.getByRole("button", { name: "ثبت انجام نوبت" }).click();
  await expect(medication.getByText("انجام نوبت ثبت شد.")).toBeVisible();
  await expect(medication.getByRole("button", { name: "ثبت انجام نوبت" })).toHaveCount(0);
  state = "denied";
  await refresh.click();
  await expect(section.getByText(note)).toHaveCount(0);
  await expect(medication).toHaveCount(0);
  await expect(section.getByRole("status")).toContainText("دسترسی به دستورهای این نگهداری");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("records a foster expense with a private invoice", async ({ page }) => {
  const stay = "00000000-0000-4000-8000-000000000020";
  const cat = "00000000-0000-4000-8000-000000000021";
  const invoice = "00000000-0000-4000-8000-000000000022";
  const path = "/api/v1/placements/" + stay;
  const invoiceUrl = "/api/v1/expenses/" + invoice + "/invoice?original=true";
  let recorded = false;
  await page.route("**" + path, (route) => route.fulfill({ json: { data: {
    kind: "foster", status: "ended", version: 1, role: "caregiver", catIds: [cat], cats: [{ id: cat, name: "نمونه" }],
    fromDate: "2026-12-01", toDate: "2026-12-10",
  } } }));
  await page.route("**" + path + "/reports", (route) => route.fulfill({ json: { data: [] } }));
  await page.route("**" + path + "/contact", (route) => route.fulfill({ status: 404, json: {} }));
  await page.route("**" + path + "/expenses", (route) => route.fulfill({ json: { data: recorded ? [{
    id: invoice, catId: cat, category: "خوراک نمونه", reviewStatus: "pending", incurredAt: "2026-12-02T06:30:00Z",
    amountMinor: 12000, currency: "IRR", originalUrl: invoiceUrl, invoiceUrl: null,
  }] : [] } }));
  await page.route("**/api/v1/uploads/intents", (route) => route.fulfill({
    status: 201, json: { data: { id: invoice, uploadUrl: "/api/v1/uploads/" + invoice + "/content" } },
  }));
  await page.route("**/api/v1/uploads/" + invoice + "/content", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/v1/uploads/" + invoice + "/complete", (route) => route.fulfill({ json: { data: { id: invoice } } }));
  await page.route("**/api/v1/expenses", (route) => {
    expect(route.request().headers()["idempotency-key"]).toBeTruthy();
    expect(route.request().postDataJSON()).toEqual({ targetKind: "placement", targetId: stay, catId: cat,
      category: "خوراک نمونه", currency: "IRR", amountMinor: 12000, incurredAt: "2026-12-02T06:30:00.000Z",
      originalInvoiceMediaId: invoice });
    recorded = true;
    return route.fulfill({ status: 201, json: { data: { id: invoice, status: "pending" } } });
  });
  await page.goto("/caregivers/stays/" + stay);
  const section = page.getByRole("region", { name: "هزینه‌های خانهٔ موقت" });
  await expect(section.getByText("هنوز هزینه‌ای ثبت نشده است.")).toBeVisible();
  const form = section.getByRole("form", { name: "ثبت هزینهٔ نگهداری" });
  await form.getByLabel("عنوان هزینه").fill("خوراک نمونه");
  await form.getByLabel("مبلغ به ریال").fill("12000");
  await form.getByLabel("زمان هزینه به وقت تهران").fill("2026-12-02T10:00");
  await form.getByLabel("اصل فاکتور خصوصی").setInputFiles({ name: "invoice.jpg", mimeType: "image/jpeg", buffer: Buffer.from("sample") });
  await form.getByRole("button", { name: "ثبت هزینه" }).click();
  await expect(section.getByText("هزینه برای بازبینی ثبت شد.")).toBeVisible();
  await expect(section.getByRole("link", { name: "اصل فاکتور خصوصی" })).toHaveAttribute("href", invoiceUrl);
  await expect(section.getByRole("link", { name: "نسخهٔ پوشانده‌شدهٔ فاکتور" })).toHaveCount(0);
});

test("records a found cat and refreshes the private report list", async ({ page }) => {
  let recorded = false;
  for (const [path, data] of [["me/placement-cats", []], ["me/caregiver-profile", null], ["placement-requests", []]] as const) {
    await page.route("**/api/v1/" + path, (route) => route.fulfill({ json: { data } }));
  }
  await page.route("**/api/v1/lost-found-reports", (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ type: "found", description: "گزارش آزمایشی", lastSeenAt: "2026-12-02T06:30:00.000Z" });
      recorded = true;
      return route.fulfill({ status: 201, json: { data: { id: "sample" } } });
    }
    return route.fulfill({ json: { data: recorded ? [{
      id: "sample", type: "found", description: "گزارش آزمایشی", lastSeenAt: "2026-12-02T06:30:00.000Z",
    }] : [] } });
  });
  await page.goto("/account/lost");
  const section = page.getByRole("main");
  await section.getByLabel("شهر").fill("تهران");
  await section.getByLabel("محلهٔ آخرین مشاهده").fill("ونک");
  await section.getByLabel("رنگ و طرح مو").fill("سفید");
  await expect(section.getByText("هنوز گزارشی ثبت نکرده‌اید.")).toBeVisible();
  await section.getByLabel("نوع گزارش").selectOption("found");
  await section.getByLabel("شرح گزارش").fill("گزارش آزمایشی");
  await section.getByLabel("آخرین مشاهده به وقت تهران").fill("2026-12-02T10:00");
  await section.getByRole("button", { name: "ثبت گزارش" }).click();
  await expect(section.getByText("گزارش به‌صورت خصوصی ذخیره شد.")).toBeVisible();
  await expect(section.getByRole("article").getByText("گزارش آزمایشی")).toBeVisible();
});

test("confirms a foster transfer to the selected destination", async ({ page }) => {
  const source = "00000000-0000-4000-8000-000000000030";
  const destination = "00000000-0000-4000-8000-000000000031";
  const path = "/api/v1/placements/" + source;
  let ended = false;
  let instructionRequests = 0;
  let endRequests = 0;
  let failedRead = false;
  let releaseEnded!: () => void;
  const delayedDetails = new Promise<void>((resolve) => { releaseEnded = resolve; });
  await page.route("**" + path, async (route) => {
    if (ended && !failedRead) {
      await delayedDetails;
      failedRead = true;
      return route.fulfill({ status: 503, json: { error: { message: "دریافت وضعیت تازه ممکن نشد." } } });
    }
    return route.fulfill({ json: { data: {
    kind: "foster", status: ended ? "ended" : "in_care", version: ended ? 3 : 2, role: "requester", catIds: [],
    fromDate: "2026-12-01", toDate: "2026-12-07", endOutcome: ended ? "transferred" : null,
    endConfirmations: { mine: null, other: "transferred", otherDestination: destination },
    transferDestinations: [{ id: destination, fromDate: "2026-12-07", toDate: "2026-12-10" }],
    transferPlacementId: ended ? destination : null,
    } } });
  });
  for (const endpoint of ["reports", "expenses", "medication"]) {
    await page.route("**" + path + "/" + endpoint, (route) => route.fulfill({ json: { data: [] } }));
  }
  await page.route("**" + path + "/care-instructions", (route) => {
    instructionRequests++;
    return route.fulfill({ json: { data: [
      { id: source, catId: destination, occurredAt: "2026-12-02T08:00:00Z", note: "دستور خصوصی آزمایشی انتقال" },
    ] } });
  });
  await page.route("**" + path + "/contact", (route) => route.fulfill({
    json: { data: ended ? { address: null, phone: null } : { address: "نشانی آزمایشی انتقال", phone: "+12025550123" } },
  }));
  await page.route("**" + path + "/end", (route) => {
    endRequests++;
    expect(route.request().postDataJSON()).toEqual({ version: 2, outcome: "transferred", destinationId: destination });
    ended = true;
    return route.fulfill({ json: { data: { status: "ended" } } });
  });
  await page.goto("/caregivers/stays/" + source);
  await expect(page.getByLabel("خانهٔ موقت مقصد")).toHaveValue(destination);
  const instructions = page.getByRole("region", { name: "دستورهای دامپزشک" });
  const contact = page.getByRole("region", { name: "اطلاعات تماس خصوصی" });
  await expect(instructions.getByText("دستور خصوصی آزمایشی انتقال")).toBeVisible();
  await expect(contact.getByText("نشانی آزمایشی انتقال")).toBeVisible();
  await expect(contact.getByText("+12025550123")).toBeVisible();
  try {
    await page.getByRole("button", { name: "تأیید پایان نگهداری" }).click();
    await expect(page.getByRole("status").filter({ hasText: "تأیید پایان ثبت شد." })).toBeVisible();
    await expect(instructions).toHaveCount(0);
    await expect(contact).toHaveCount(0);
  } finally { releaseEnded(); }
  await expect(page.getByRole("main").getByRole("alert")).toContainText("دریافت وضعیت تازه ممکن نشد.");
  await expect(instructions).toHaveCount(0);
  await expect(contact).toHaveCount(0);
  await page.getByRole("button", { name: "تلاش دوباره برای دریافت پرونده" }).press("Enter");
  await expect(page.getByRole("link", { name: "جزئیات خانهٔ موقت مقصد" })).toHaveAttribute("href", "/caregivers/stays/" + destination);
  expect(endRequests).toBe(1);
  expect(instructionRequests).toBe(1);
  await expect(contact.getByText("طرف مقابل هنوز اطلاعات تماسی به اشتراک نگذاشته است.")).toBeVisible();
  await expect(contact.getByText("نشانی آزمایشی انتقال")).toHaveCount(0);
  await expect(contact.getByText("+12025550123")).toHaveCount(0);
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
