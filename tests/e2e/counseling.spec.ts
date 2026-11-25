import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function signUp(page: Page, request: APIRequestContext, mailpit: string) {
  const email = randomUUID() + "@example.test";
  const started = await page.request.post("/api/v1/auth/challenges", {
    data: { contact: { kind: "email", value: email }, purpose: "sign_up" },
  });
  expect(started.status()).toBe(201);
  const { data: challenge } = await started.json();
  let code: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(mailpit + "/api/v1/search", { params: { query: "to:" + email } });
    if (response.ok()) {
      const body = await response.json() as { messages?: { Subject: string }[] };
      code = body.messages?.[0]?.Subject.match(/\b\d{6}\b/)?.[0];
    }
    return code;
  }).toBeTruthy();
  expect((await page.request.post("/api/v1/auth/verify", { data: { challengeId: challenge.challengeId, code } })).status()).toBe(200);
}

test("the subject explicitly grants and revokes counseling consent", async ({ page, request }) => {
  const mailpit = process.env.CATBUZZ_TEST_MAILPIT;
  test.skip(!mailpit, "Requires the local Mailpit stack.");
  test.setTimeout(60_000);
  await page.goto("/counseling");
  await expect(page.getByRole("link", { name: "وارد حساب کاربری شوید" })).toBeVisible({ timeout: 15_000 });
  await signUp(page, request, mailpit!);
  await page.reload();
  const form = page.getByRole("form", { name: "درخواست مشاوره", exact: true });
  await form.getByLabel("موضوع").fill("موضوع ساختگی آزمون مشاوره");
  await form.getByLabel("شرح خصوصی").fill("جزئیات ساختگی آزمون");
  await form.getByRole("button", { name: "ثبت درخواست", exact: true }).click();
  const consent = page.getByRole("form", { name: "رضایت برای تماس مشاور" });
  await expect(consent.getByRole("checkbox")).not.toBeChecked();
  await consent.getByLabel("راه تماس تأییدشده").selectOption("email");
  await consent.getByRole("checkbox").check();
  await consent.getByRole("button", { name: "ثبت رضایت", exact: true }).click();
  await expect(page.getByText("رضایت ثبت شده. در انتظار تخصیص.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "لغو رضایت و درخواست", exact: true }).click();
  await expect(page.getByText("لغو شده", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
