"use client";

import { useCallback, useEffect, useReducer, useRef, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/text-field";
import type { Capability } from "@/shared/contracts/users";
import { accountApi, accountFailure, initialModel, reduceAccount } from "./account-controller";
import { useRouter } from "next/navigation";
import styles from "./account.module.css";
import { PetPassports } from "./pet-passports";

const capabilities: Record<Capability, string> = {
  feeding: "غذارسانی",
  transport: "جابه‌جایی",
  trapping: "زنده‌گیری",
  foster: "نگهداری موقت",
  medication: "دادن دارو طبق دستور",
  fundraising: "جمع‌آوری کمک",
  photography: "عکاسی",
};
const capabilityOptions = Object.entries(capabilities) as [Capability, string][];

export function AccountView({ purpose = "sign_in", inDialog = false, profileOnly = false, onSessionChange, onOpenSignUp }: {
  purpose?: "sign_in" | "sign_up"; inDialog?: boolean; profileOnly?: boolean; onSessionChange?: () => void; onOpenSignUp?: () => void;
}) {
  const router = useRouter();
  const refreshSite = onSessionChange ?? (() => router.refresh());
  const [{ screen, busy, error, notice }, dispatch] = useReducer(reduceAccount, initialModel);
  const inFlight = useRef(false);

  const run = useCallback(async (operation: () => Promise<void>, fallback?: { kind: "retry" }) => {
    if (inFlight.current) return;
    inFlight.current = true;
    dispatch({ type: "start" });
    try {
      await operation();
    } catch (cause) {
      const failure = accountFailure(cause);
      dispatch(failure.code === "UNAUTHENTICATED"
        ? { type: "show", screen: { kind: "email" }, notice: "برای دسترسی به حساب وارد شوید." }
        : { type: "error", error: failure, screen: fallback });
    } finally {
      inFlight.current = false;
    }
  }, []);

  const load = useCallback(async () => {
    dispatch({ type: "show", screen: { kind: "account", account: await accountApi.load() } });
  }, []);

  useEffect(() => {
    void run(load, { kind: "retry" });
  }, [load, run]);

  const fieldError = (name: string) => error?.fieldErrors?.[name]?.[0];

  function formData(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return new FormData(event.currentTarget);
  }

  return (
    <div className={styles.stack}>
      {error && <p role="alert" className={styles.error}>{error.message}</p>}
      {notice && <p role="status">{notice}</p>}
      {screen.kind === "loading" && <p role="status">در حال بررسی حساب…</p>}
      {screen.kind === "retry" && (
        <Button disabled={busy} onClick={() => void run(load, { kind: "retry" })}>تلاش دوباره</Button>
      )}
      {screen.kind === "email" && purpose === "sign_up" && (
        <form className={styles.panel} aria-busy={busy} onSubmit={(event) => {
          const data = formData(event);
          const value = (name: string) => String(data.get(name) ?? "");
          const contact = value("contact").trim();
          void run(async () => {
            const challenge = await accountApi.register(contact, {
              firstName: value("firstName"), lastName: value("lastName"), username: value("username"),
              password: value("password"), passwordConfirmation: value("passwordConfirmation"),
            });
            dispatch({ type: "show", screen: { kind: "code", challenge, email: contact } });
          });
        }}>
          {!inDialog && <h2>عضویت در CatBuzz</h2>}
          <div className={styles.fieldPair}>
            <TextField label="نام" name="firstName" autoComplete="given-name" maxLength={60} required error={fieldError("registration.firstName")} />
            <TextField label="نام خانوادگی" name="lastName" autoComplete="family-name" maxLength={60} required error={fieldError("registration.lastName")} />
          </div>
          <TextField label="نام کاربری" name="username" autoComplete="username" dir="ltr" minLength={3} maxLength={30} required error={fieldError("registration.username")} />
          <div className={styles.fieldPair}>
            <TextField label="رمز عبور" name="password" passwordToggle autoComplete="new-password" dir="ltr" minLength={8} maxLength={128} required error={fieldError("registration.password")} />
            <TextField label="تکرار رمز عبور" name="passwordConfirmation" passwordToggle autoComplete="new-password" dir="ltr" maxLength={128} required error={fieldError("registration.passwordConfirmation")} />
          </div>
          <TextField label="ایمیل یا شمارهٔ تلفن" name="contact" dir="ltr" autoCapitalize="none" required error={fieldError("contact.value")}
            description="برای دریافت کد فعال‌سازی فعلاً از ایمیل استفاده کنید. ارسال پیامک هنوز فعال نشده است." />
          <Button type="submit" disabled={busy}>{busy ? "در حال ارسال…" : "دریافت کد تأیید"}</Button>
        </form>
      )}
      {screen.kind === "email" && purpose === "sign_in" && (
        <form className={styles.panel} aria-label="ورود با رمز عبور" onSubmit={(event) => {
          const data = formData(event);
          void run(async () => {
            await accountApi.passwordSignIn(String(data.get("identifier")), String(data.get("password")));
            refreshSite();
            await load();
          });
        }}>
          <TextField label="نام کاربری، ایمیل یا شمارهٔ تلفن" name="identifier" dir="ltr" autoComplete="username" maxLength={254} required />
          <TextField label="رمز عبور" name="password" passwordToggle dir="ltr" autoComplete="current-password" maxLength={128} required />
          <Button type="submit" disabled={busy}>ورود با رمز عبور</Button>
          <div className={`${styles.authLinks} ${styles.signInLinks}`}>
            <button type="button" disabled={busy} onClick={() => dispatch({ type: "show", screen: { kind: "reset" } })}>رمز عبور را فراموش کرده‌ام</button>
            {onOpenSignUp ? <button type="button" disabled={busy} onClick={onOpenSignUp}>ثبت‌نام</button>
              : <Link href="/account?mode=sign_up">ثبت‌نام</Link>}
          </div>
        </form>
      )}
      {screen.kind === "email" && purpose === "sign_up" && <a href="/join">همکاری با CatBuzz</a>}
      {!inDialog && screen.kind === "email" && purpose === "sign_up" && <Link href="/account">ورود به حساب</Link>}
      {screen.kind === "reset" && <form className={styles.panel} aria-busy={busy} onSubmit={(event) => {
        const contact = String(formData(event).get("contact")).trim();
        void run(async () => {
          const challenge = await accountApi.startPasswordReset(contact);
          dispatch({ type: "show", screen: { kind: "reset-code", challenge, contact } });
        });
      }}>
        <h2>بازیابی رمز عبور</h2>
        <TextField label="ایمیل یا شمارهٔ تلفن" name="contact" autoComplete="username" dir="ltr" maxLength={254}
          required error={fieldError("contact.value")} description="اگر شماره وارد کنید، کد به ایمیل تأییدشدهٔ همان حساب فرستاده می‌شود." />
        <Button type="submit" disabled={busy}>{busy ? "در حال ارسال…" : "دریافت کد بازیابی"}</Button>
        <div className={styles.authLinks}><button type="button" disabled={busy} onClick={() => dispatch({ type: "show", screen: { kind: "email" } })}>بازگشت به ورود</button></div>
      </form>}
      {screen.kind === "reset-code" && <form className={styles.panel} aria-busy={busy} onSubmit={(event) => {
        const data = formData(event);
        void run(async () => {
          await accountApi.resetPassword(screen.challenge.challengeId, String(data.get("code")), String(data.get("password")), String(data.get("passwordConfirmation")));
          dispatch({ type: "show", screen: { kind: "email" }, notice: "رمز عبور تغییر کرد. با رمز تازه وارد شوید." });
        });
      }}>
        <h2>تنظیم رمز تازه</h2>
        <p>اگر حساب فعالی برای <bdi>{screen.contact}</bdi> ثبت شده باشد، کد به ایمیل تأییدشدهٔ حساب ارسال می‌شود.</p>
        <TextField label="کد شش‌رقمی" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required error={fieldError("code")} />
        <TextField label="رمز تازه" name="password" passwordToggle minLength={8} maxLength={128} autoComplete="new-password" dir="ltr" required error={fieldError("password")} />
        <TextField label="تکرار رمز تازه" name="passwordConfirmation" passwordToggle maxLength={128} autoComplete="new-password" dir="ltr" required error={fieldError("passwordConfirmation")} />
        <Button type="submit" disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیرهٔ رمز تازه"}</Button>
        <div className={styles.authLinks}><button type="button" disabled={busy} onClick={() => dispatch({ type: "show", screen: { kind: "reset" } })}>تغییر ایمیل یا درخواست کد تازه</button></div>
      </form>}
      {screen.kind === "code" && (
        <form className={styles.panel} aria-busy={busy} onSubmit={(event) => {
          const data = formData(event);
          void run(async () => {
            await accountApi.verify(screen.challenge.challengeId, String(data.get("code")));
            refreshSite();
            try {
              await load();
            } catch (cause) {
              dispatch({ type: "error", error: accountFailure(cause), screen: { kind: "retry" } });
            }
          });
        }}>
          <h2>تأیید ایمیل</h2>
          <p>اگر امکان ادامه با <bdi>{screen.email}</bdi> وجود داشته باشد، کد به همین نشانی ارسال می‌شود.</p>
          <TextField label="کد شش‌رقمی" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required autoFocus error={fieldError("code")} />
          <div className={styles.actions}>
            <Button type="submit" disabled={busy}>{busy ? "در حال تأیید…" : "تأیید کد"}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => dispatch({ type: "show", screen: { kind: "email" } })}>تغییر ایمیل یا دریافت کد جدید</Button>
          </div>
        </form>
      )}
      {screen.kind === "account" && (
        <>
          {!inDialog && <nav className={styles.panel} aria-label="آگهی‌های من">
            <h2>آگهی‌های من</h2>
            <Link href="/account/care">اعلام آمادگی و مدیریت سرپرستی</Link>
            <Link href="/account/lost">اعلام گربهٔ گمشده و مدیریت گزارش‌ها</Link>
          </nav>}
          <form id="edit-profile" className={styles.panel} key={screen.account.me.version} aria-busy={busy} onSubmit={(event) => {
            const data = formData(event);
            void run(async () => {
              const me = await accountApi.updateProfile({
                version: screen.account.me.version,
                username: String(data.get("username")),
                firstName: String(data.get("firstName")),
                lastName: String(data.get("lastName")),
              });
              dispatch({ type: "show", screen: { kind: "account", account: { ...screen.account, me } }, notice: "مشخصات ذخیره شد." });
              refreshSite();
            });
          }}>
            <h2>مشخصات حساب</h2>
            {screen.account.me.verifiedContact && <p>ایمیل تأییدشده <bdi>{screen.account.me.verifiedContact.value}</bdi></p>}
            <TextField label="نام" name="firstName" defaultValue={screen.account.me.firstName ?? ""} autoComplete="given-name" maxLength={60} required error={fieldError("firstName")} />
            <TextField label="نام خانوادگی" name="lastName" defaultValue={screen.account.me.lastName ?? ""} autoComplete="family-name" maxLength={60} required error={fieldError("lastName")} />
            <TextField label="نام کاربری عمومی" name="username" defaultValue={screen.account.me.username ?? ""} autoComplete="username" dir="ltr" maxLength={30} required error={fieldError("username")} description="نام و نام خانوادگی شما خصوصی می‌ماند." />
            <div className={styles.actions}>
              <Button type="submit" disabled={busy}>ذخیرهٔ مشخصات</Button>
              {error?.code === "VERSION_CONFLICT" && <Button variant="secondary" disabled={busy} onClick={() => void run(load)}>دریافت مشخصات تازه</Button>}
            </div>
          </form>
          <form className={styles.panel} onSubmit={(event) => {
            const file = formData(event).get("avatar");
            if (!(file instanceof File) || !file.size) return;
            void run(async () => {
              await accountApi.uploadAvatar(file);
              dispatch({ type: "show", screen, notice: "عکس پروفایل ذخیره شد." });
              refreshSite();
            });
          }}>
            <label className={styles.choice}>عکس پروفایل<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
            <Button type="submit" disabled={busy}>ذخیرهٔ عکس</Button>
          </form>
          <form className={styles.panel} aria-busy={busy} key={screen.account.capabilities.join(",")} onSubmit={(event) => {
            const data = formData(event);
            const selected = capabilityOptions.filter(([value]) => data.has(value)).map(([value]) => value);
            void run(async () => {
              const { capabilities } = await accountApi.updateCapabilities(selected);
              dispatch({ type: "show", screen: { kind: "account", account: { ...screen.account, capabilities } }, notice: "توانمندی‌ها ذخیره شد." });
              refreshSite();
            });
          }}>
            <h2>توانمندی‌های داوطلبانه</h2>
            {screen.account.capabilities.length === 0 && <p>هنوز توانمندی‌ای ثبت نشده است.</p>}
            <fieldset className={styles.options} disabled={busy}>
              <legend>مواردی را که می‌توانید انجام دهید انتخاب کنید.</legend>
              {capabilityOptions.map(([value, label]) => (
                <Checkbox key={value} name={value} defaultChecked={screen.account.capabilities.includes(value)}>{label}</Checkbox>
              ))}
            </fieldset>
            <Button type="submit" disabled={busy}>ذخیرهٔ توانمندی‌ها</Button>
          </form>
          <PetPassports />
          {!profileOnly && <Button variant="secondary" disabled={busy} onClick={() => void run(async () => {
            await accountApi.logout();
            refreshSite();
            dispatch({ type: "show", screen: { kind: "email" }, notice: "از حساب خارج شدید." });
          })}>خروج از حساب</Button>}
        </>
      )}
    </div>
  );
}
