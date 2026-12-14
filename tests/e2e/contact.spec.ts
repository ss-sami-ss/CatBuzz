import {test,expect} from "@playwright/test";

test("guest access to services and missing cat reports opens sign-in in place",async({page})=>{
  for(const [path,label] of [["/lost","اعلام گربه گمشده"],["/caregivers","مشاهدهٔ خدمات"]] as const){
    await page.goto(path);
    if(path==="/lost")await expect(page.locator("main").getByText("سرپرستی")).toHaveCount(0);
    await page.getByRole("button",{name:label,exact:true}).first().click();
    await expect(page.getByRole("dialog",{name:"ابتدا وارد شوید"})).toBeVisible();
    await expect(page).toHaveURL(new RegExp(path+"$"));
    await page.getByRole("dialog").getByRole("button",{name:"ثبت‌نام",exact:true}).click();
    await expect(page.getByRole("dialog",{name:"عضویت در CatBuzz"})).toBeVisible();
  }
});
