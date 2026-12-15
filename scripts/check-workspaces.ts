import {chromium,expect} from "@playwright/test";
import {createDb} from "../src/server/db/client";
import {createUserSession,resolveSession,revokeSessions} from "../src/server/auth/auth-service";
import {spaces,spaceIds} from "../src/app/account/spaces";
async function run(){
 const url=process.env.DATABASE_URL!;
 if(!["localhost","127.0.0.1"].includes(new URL(url).hostname)) throw Error("Only local");
 const {db,sql}=createDb(url);
 const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
 const deps={db,now:()=>new Date()};
 const {token}=await createUserSession(db,"00000000-0000-4000-8000-00000000a110",new Date(),"CatBuzz local workspace QA");
 try{
 const page=await browser.newPage({baseURL:"http://localhost:3000"});
 await page.goto("/workspace/preview-admin");
 await expect(page).toHaveURL(/account/);
 await page.context().addCookies([{name:"catbuzz_session",value:token,url:"http://localhost:3000"}]);
 for(const width of [1440,360]){
 await page.setViewportSize({width,height:800});
 if(process.argv.includes("--member-home")){
   if(process.argv.includes("--night-header"))await page.route("https://api.open-meteo.com/**",
     route=>route.fulfill({json:{current:{temperature_2m:8,weather_code:0,is_day:0}}}));
   await page.goto("/");
   await expect(page.getByRole("main",{name:"خانه"})).toBeVisible();
   await expect(page.getByRole("heading",{name:"خانهٔ من"})).toHaveCount(0);
   for(const name of ["پیام‌ها","اعلان‌ها"])await expect(page.locator("header").getByRole("link",{name,exact:true})).toBeVisible();
   const weather=page.locator("header summary").filter({has:page.locator("bdi")});
   const weatherLeft=(await weather.boundingBox())!.x;
   for(const name of ["پیام‌ها","اعلان‌ها"]){
     const icon=(await page.locator("header").getByRole("link",{name,exact:true}).boundingBox())!;
     expect(icon.x+icon.width).toBeLessThanOrEqual(weatherLeft);
   }
   await weather.click();
   const gps=page.getByRole("button",{name:"استفاده از موقعیت من"});
   await expect(gps).toBeVisible();
   const label=await page.locator('label[for="weather-city"]').boundingBox();
   expect((await gps.boundingBox())!.x).toBeLessThan(label!.x);
   await weather.click();
   await expect(page.locator("canvas[data-buildings]")).toBeVisible({timeout:45000});
   if(process.argv.includes("--night-header")){
     const moon=page.locator('[data-compact-toolbar] [data-condition="🌙"]');
     await expect(moon).toBeVisible();
     expect((await moon.boundingBox())!.width).toBeLessThan(30);
     expect(await moon.evaluate(node=>{
       const range=document.createRange();
       range.setStart(node.parentElement!,0);
       range.setEndBefore(node);
       return range.toString();
     })).toMatch(/بهار|تابستان|پاییز|زمستان/);
   }
   await expect(page.getByRole("region",{name:"گربه‌های نیازمند نگهداری"})).toBeVisible();
   await expect(page.getByRole("region",{name:"آمادهٔ سرپرستی"})).toBeVisible();
   await page.getByRole("button",{name:"فیلتر",exact:true}).click();
   await expect(page.getByRole("dialog",{name:"فیلتر نقشه"})).toBeVisible();
   await page.getByRole("button",{name:"نمایش نتایج"}).click();
   if(process.argv.includes("--cat-search")){
     await expect(page.locator('[aria-labelledby="care-people"]')).toContainText("دائمی");
     const box=page.getByRole("searchbox",{name:"جست‌وجوی مکان در تهران"});
     await box.fill("نارنج نمونه 16");
     await page.getByRole("search").getByRole("button",{name:/نارنج نمونه 16/}).first().click();
     await expect(page.getByRole("dialog",{name:"اطلاعات نشان"})).toContainText("نارنج نمونه 16");
     await page.getByLabel("بستن اطلاعات نشان").click();
   }
   const slides=page.locator("[aria-roledescription]");
   await expect(slides.locator("[aria-current]")).toHaveCount(1);
   await expect(slides.getByLabel(/توقف اسلایدها|پخش اسلایدها/)).toHaveCount(0);
   await expect(slides.getByLabel("نکتهٔ قبلی")).toHaveText("‹");
   await expect(slides.getByLabel("نکتهٔ بعدی")).toHaveText("›");
   await slides.getByLabel(/نکتهٔ ۸،/).click();
   await slides.getByLabel("نکتهٔ بعدی").click();
   await expect(slides.getByRole("heading")).toHaveText("یک کاسه آب تازه");
   await slides.getByLabel("نکتهٔ قبلی").click();
   await expect(slides.getByRole("heading")).toHaveText("آب در روزهای سرد");
   await page.getByRole("button",{name:/درخواست امداد/}).click();
   await expect(page.getByRole("dialog").getByText("پیگیری گزارش‌های من")).toHaveAttribute("href","/missions/reports");
   await page.keyboard.press("Escape");
   if(process.argv.includes("--sample-cluster")){
     const search=page.getByRole("searchbox",{name:"جست‌وجوی مکان در تهران"});
     await search.fill("برادران مظفر شمالی");
     await search.press("Enter");
     await expect(page.locator('canvas[data-zoom="17"]')).toHaveCount(1,{timeout:30000});
     const pair=page.locator('[data-point="group"][data-lng="51.405"][data-lat="35.705"]');
     await expect(pair).toHaveText("۲",{timeout:20000});
     if(width<500){
       const canvas=page.locator(".maplibregl-canvas");
       await canvas.scrollIntoViewIfNeeded();
       const box=(await canvas.boundingBox())!;
       const pin=(await pair.boundingBox())!;
       const x=box.x+box.width/2, y=box.y+box.height/2;
       console.log({box,pin});
       await page.mouse.move(x,y);
       await page.mouse.down();
       await page.mouse.move(x+(x-pin.x-pin.width/2)*0.8,y+(y-pin.y-pin.height/2)*0.8,{steps:12});
       await page.waitForTimeout(300);
       await page.mouse.up();
     }
     await pair.click();
     const popup=page.getByRole("dialog",{name:"اطلاعات نشان"});
     await expect(popup).toContainText("دادهٔ آزمایشی");
     const links=popup.locator('a[href^="/cats/"]');
     await expect(links).toHaveCount(2);
     const ids=await links.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href")));
     expect(new Set(ids).size).toBe(2);
     console.log(width,"two distinct cat profiles at zoom 17");
     await page.keyboard.press("Escape");
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
   console.log(width,"member-home");
   continue;
 }
 if(process.argv.includes("--contact")){
   await page.goto("/caregivers");
   await page.getByRole("button",{name:"مشاهدهٔ خدمات"}).first().click();
   await expect(page.getByRole("dialog",{name:/خدمات/})).toBeVisible();
   await expect(page).toHaveURL(/caregivers$/);
   await page.keyboard.press("Escape");
   await page.goto("/lost");
   const report=page.getByRole("button",{name:"اعلام گربه گمشده"});
   const title=await page.getByRole("heading",{name:"گربه‌های گمشده و پیداشده",exact:true}).boundingBox();
   const action=await report.boundingBox();
   expect(Math.abs(title!.x+title!.width-action!.x-action!.width)).toBeLessThan(2);
   await expect(page.getByRole("region",{name:"آگهی‌های نمونه"}).getByRole("article")).toHaveCount(4);
   await report.click();
   await expect(page.getByLabel("نوع گزارش")).toBeVisible({timeout:14000});
   await expect(page).toHaveURL(/lost$/);
   const modal=page.getByRole("dialog").last();
   expect(await modal.evaluate(el=>[el,...el.querySelectorAll("*")].every(n=>
     n.scrollHeight<=n.clientHeight || getComputedStyle(n).scrollbarWidth==="none"))).toBe(true);
   await modal.locator("form button").last().scrollIntoViewIfNeeded();
   await expect(modal.locator("form button").last()).toBeInViewport();
   console.log(width,"contact");
   continue;
 }
 if(process.argv.includes("--panels")){
   await page.emulateMedia({colorScheme:"dark"});
   await page.goto("/caregivers");
   const account=page.getByRole("button",{name:/منوی پروفایل/});
   const dialog=page.getByRole("dialog");
   const close=async()=>{await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);};
   await account.click();
   await page.getByRole("button",{name:"پروفایل",exact:true}).click();
   await expect(dialog.getByText("مشخصات حساب")).toBeVisible();
   await close();
   await account.click();
   await page.getByRole("button",{name:"خروج از حساب"}).click();
   await dialog.getByText("انصراف").click();
   await expect(dialog).toHaveCount(0);
   await account.click();
   await page.getByRole("button",{name:"پنل کاربری"}).click();
   await dialog.getByRole("button",{name:"سرپرستی گربه",exact:true}).click();
   await expect(dialog.getByLabel("نوع نگهداری")).toBeVisible({timeout:18000});
   await expect(dialog.getByText("گربه‌های نیازمند سرپرست")).toHaveCount(0);
   await close();
   await page.getByRole("button",{name:"گربه نیازمند سرپرست",exact:true}).click();
   await expect(dialog.getByText("ثبت پروندهٔ جدید گربه")).toBeVisible({timeout:18000});
   await close();
   if(width===360)await page.getByRole("button",{name:"منوی امکانات"}).click();
   await page.getByRole("button",{name:"منوی من",exact:true}).click();
   const serviceMenu=page.getByRole("button",{name:"خدمات",exact:true});
   await expect(serviceMenu).toHaveAttribute("aria-expanded","false");
   await expect(page.getByRole("button",{name:"ثبت و مدیریت گزارش"})).toHaveCount(0);
   if(width===1440) await serviceMenu.locator("svg").hover();
   else await serviceMenu.click();
   const submenu=page.getByRole("dialog",{name:"گزینه‌های خدمات"});
   await expect(submenu).toBeVisible();
   const anchor=(await serviceMenu.boundingBox())!;
   const flyout=(await submenu.boundingBox())!;
   console.log(width,anchor,flyout);
   expect(flyout.x).toBeGreaterThanOrEqual(0);
   expect(flyout.x+flyout.width).toBeLessThanOrEqual(width+1);
   if(width===1440)expect(flyout.x+flyout.width).toBeLessThanOrEqual(anchor.x+1);
   const arrow=(await serviceMenu.locator("svg").boundingBox())!;
   expect(arrow.x-anchor.x).toBeLessThan(22);
   await expect(submenu.getByRole("link",{name:"کلینیک‌ها"})).toHaveAttribute("href","/clinics");
   await submenu.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
   const initial=(await submenu.boundingBox())!;
   await submenu.locator("summary svg").hover();
   await expect(submenu.getByText("ویزیت آنلاین")).toBeVisible();
   await submenu.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
   const after=(await submenu.boundingBox())!;
   console.log(width,initial,after);
   expect(after.y).toBeCloseTo(initial.y,0);
   expect(after.height).toBeGreaterThan(initial.height);
   const arrowIcon=submenu.locator("summary svg");
   await expect(arrowIcon).toHaveCSS("transform","matrix(0, -1, 1, 0, 0, 0)");
   const parent=(await submenu.locator("summary").boundingBox())!;
   for(const name of ["ویزیت آنلاین","ویزیت حضوری"]){
     const child=(await submenu.getByText(name).boundingBox())!;
     expect(child.x).toBeCloseTo(parent.x,0);
     expect(parent.width-child.width).toBeGreaterThanOrEqual(12);
   }
   await expect(submenu.locator("summary")).toHaveCSS("color","rgb(230, 255, 246)");
   await expect(page.locator("header a[href='/']").first()).toHaveCSS("color","rgb(242, 255, 249)");
   await expect(page.locator("header a[href='/messages']").first()).toHaveCSS("color","rgb(181, 245, 222)");
   await expect(submenu.getByText("ویزیت حضوری")).toHaveAttribute("href","/veterinary/in-person");
   await expect(submenu.getByText("ویزیت آنلاین")).toHaveAttribute("href","/veterinary/online");
   await expect(submenu.getByText("سرپرستی",{exact:true})).toHaveCount(0);
   await arrowIcon.click();
   await expect(arrowIcon).toHaveCSS("transform","none");
   await expect(submenu.getByText("ویزیت آنلاین")).toBeHidden();
   await page.keyboard.press("Escape");
   const care=page.getByRole("button",{name:"سرپرستی",exact:true});
   await expect(care).toBeVisible();
   expect((await care.boundingBox())!.width).toBeCloseTo(anchor.width,0);
   await care.click();
   await expect(page.getByRole("link",{name:"سرپرستی گربه",exact:true}).first()).toBeVisible();
   await expect(page.getByRole("button",{name:"گربه نیازمند سرپرست",exact:true}).first()).toBeVisible();
   await page.getByRole("button",{name:"اعلام سرپرستی",exact:true}).click();
   await expect(dialog.getByLabel("نوع نگهداری")).toBeVisible({timeout:15000});
   await close();
   await expect(page).toHaveURL(/caregivers$/);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   if(width!==360)await page.getByRole("button",{name:"پیش‌فرض",exact:true}).click();
   console.log(width,"panels");
   continue;
 }
 if(process.argv.includes("--notices")){
   await page.goto("/account/care");
   await expect(page.getByRole("form",{name:"اعلام آمادگی برای سرپرستی"})).toBeVisible({timeout:15000});
   await expect(page.getByText("گربه‌های نیازمند سرپرست")).toHaveCount(0);
   if(width===360){
     await page.getByRole("button",{name:"منوی امکانات"}).click();
     const drawer=page.getByRole("dialog",{name:"امکانات CatBuzz"});
     await expect(drawer).toBeVisible();
     await expect.poll(async()=>Math.round(await drawer.evaluate(e=>e.getBoundingClientRect().right))).toBe(width);
     expect((await drawer.boundingBox())!.height).toBe(800);
     await drawer.getByRole("link",{name:"گربه‌های گمشده"}).click();
     await expect(drawer).toHaveCount(0);
   }else await page.goto("/lost");
   await page.getByRole("link",{name:"اعلام گربهٔ گمشده یا پیداشده"}).click();
   await expect(page.getByLabel("نوع گزارش")).toBeVisible({timeout:15000});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await page.goto("/caregivers");
   await expect(page.getByRole("heading",{name:"افراد آمادهٔ سرپرستی"})).toBeVisible();
   await expect(page.getByRole("form",{name:"اعلام آمادگی برای سرپرستی"})).toHaveCount(0);
   console.log(width,"notices");
   continue;
 }
 if(process.argv.includes("--visits")){
   await page.goto("/veterinary");
   await expect(page).toHaveURL(/veterinary\/online$/);
   await page.goto("/veterinary/in-person");
   await expect(page.getByRole("heading",{name:"درخواست‌های من"})).toBeVisible({timeout:20000});
   await expect(page.getByText(/دامپزشک کجا بیاید|فقط ویزیت‌های حضوری|صف درخواست‌های باز/)).toHaveCount(0);
   await expect(page.locator('[name="meetingPoint"]')).toBeVisible();
   await page.locator('select[name="area"]').selectOption({index:1});
   await expect(page.getByRole("button",{name:"در منزل"})).toHaveCount(0);
   await page.getByRole("button",{name:"ارسال عکس"}).click();
   await expect(page.getByRole("button",{name:"گرفتن عکس"})).toBeVisible();
   await expect(page.getByRole("heading",{name:"درخواست ویزیت حضوری"})).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await page.goto("/veterinary/online");
   await expect(page.getByRole("heading",{name:"درخواست‌های من"})).toBeVisible({timeout:20000});
   await expect(page.getByRole("button",{name:"ثبت درخواست ویزیت آنلاین",exact:true})).toBeVisible();
   await expect(page.locator('[name="meetingPoint"]')).toHaveCount(0);
   await expect(page.getByText("فقط ویزیت‌های حضوری")).toHaveCount(0);
   await expect(page.getByRole("heading",{name:"صف درخواست‌های باز"})).toHaveCount(0);
   await expect(page.getByText("درخواست آزمایشی دامپزشکی",{exact:true})).toHaveCount(0);
   await page.getByText(/سوابق آزمایشی/).click();
   await page.getByRole("button",{name:"نسخه",exact:true}).first().click();
   const rx=page.getByRole("dialog");
   await expect(rx.getByText("مهر بیمار")).toBeVisible();
   await rx.getByRole("button",{name:/افزودن زمان/}).click();
   await rx.locator('input[type="date"]').fill("2030-06-03");
   await rx.locator('input[type="time"]').fill("12:00");
   await rx.getByRole("button",{name:"پیش‌نمایش"}).click();
   await expect(rx.getByRole("status")).toContainText("پیش‌نمایش شروع");
   await page.keyboard.press("Escape");
   await page.goto("/veterinary/practice");
   await expect(page.getByRole("button",{name:"ذخیرهٔ تنظیمات پذیرش"})).toBeVisible({timeout:20000});
   await page.goto("/calendar");
   await expect(page.getByText("دارو و ویزیت مجدد")).toBeVisible();
   await page.getByRole("button",{name:/منوی پروفایل/}).click();
   await page.getByRole("button",{name:"تنظیمات برنامه"}).click();
   const settings=page.getByRole("dialog",{name:"تنظیمات برنامه"});
   await expect(settings.getByRole("button",{name:width===1440?"پیش‌فرض دستگاه":"تیره"})).toHaveAttribute("aria-pressed","true");
   await settings.getByRole("button",{name:"پیش‌فرض دستگاه"}).click();
   await page.emulateMedia({colorScheme:"light"});
   await expect(page.locator("html")).toHaveAttribute("data-theme","light");
   await page.emulateMedia({colorScheme:"dark"});
   await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
   await settings.getByRole("button",{name:"پیشرفته"}).click();
   await settings.getByRole("button",{name:"تیره"}).click();
   await settings.getByRole("button",{name:"ساده",exact:true}).click();
   await page.keyboard.press("Escape");
   await page.goto("/discover");
   await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
   await expect(page.locator("html")).toHaveAttribute("data-detail","simple");
   await expect(page.locator(".maplibregl-map[data-simple]").first()).toBeVisible({timeout:30000});
   console.log(width,"visits");
   continue;
 }
 await page.goto("/join");
 await page.getByRole("button",{name:/امدادگر/}).click();
 await expect(page.getByLabel("توانمندی")).toBeVisible();
 for(const key of spaceIds){
 await page.getByRole("button",{name:/منوی پروفایل/}).click();
 await page.getByRole("button",{name:"پنل کاربری"}).click();
 await page.getByRole("button",{name:"پیش‌نمایش نقش‌ها"}).click();
 await page.locator('a[href="/workspace/preview-'+key+'"]').click({timeout:5000});
 await expect(page.locator("main h1")).toHaveText(spaces[key][0],{timeout:12000});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 console.log(width,key);
 }
 }
 }finally{
 const session=await resolveSession(deps,token);
 if(session) await revokeSessions(deps,session,"current");
 await browser.close();await sql.end();
 }
}
run().catch(e=>{console.error(e.message.slice(0,650));process.exit(1)});
