"use client";

import { useCallback, useEffect, useReducer, useRef, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/text-field";
import type { Capability } from "@/shared/contracts/users";
import { accountApi, accountFailure, initialModel, reduceAccount } from "./account-controller";
import { WorkspaceLinks } from "./workspace-links";
import styles from "./account.module.css";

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

export function AccountView({ purpose = "sign_in", localDemo = false, inDialog = false, profileOnly = false, onSessionChange }: {
  purpose?: "sign_in" | "sign_up"; localDemo?: boolean; inDialog?: boolean; profileOnly?: boolean; onSessionChange?: () => void;
}) {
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
            <TextField label="رمز عبور" name="password" type="password" autoComplete="new-password" dir="ltr" minLength={8} maxLength={128} required error={fieldError("registration.password")} />
            <TextField label="تکرار رمز عبور" name="passwordConfirmation" type="password" autoComplete="new-password" dir="ltr" maxLength={128} required error={fieldError("registration.passwordConfirmation")} />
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
            onSessionChange?.();
            await load();
          });
        }}>
          <TextField label="نام کاربری، ایمیل یا شمارهٔ تلفن" name="identifier" dir="ltr" autoComplete="username" maxLength={254} required />
          <TextField label="رمز عبور" name="password" type="password" dir="ltr" autoComplete="current-password" maxLength={128} required />
          <Button type="submit" disabled={busy}>ورود با رمز عبور</Button>
        </form>
      )}
      {!inDialog && screen.kind === "email" && (
        purpose === "sign_up" ? <Link href="/account">ورود به حساب</Link>
          : <Link href="/account?mode=sign_up">ساخت حساب</Link>
      )}
      {screen.kind === "code" && (
        <form className={styles.panel} aria-busy={busy} onSubmit={(event) => {
          const data = formData(event);
          void run(async () => {
            await accountApi.verify(screen.challenge.challengeId, String(data.get("code")));
            onSessionChange?.();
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
          {!profileOnly && screen.account.me.status === "active" && <WorkspaceLinks className={styles.workspace}
            caregiver={screen.account.caregiver || screen.account.capabilities.includes("foster")}
            volunteer={screen.account.capabilities.length > 0}
            veterinarian={screen.account.credentials.some((credential) => credential.status === "verified" && credential.profession === "veterinarian")}
            reviewer={localDemo && screen.account.me.username === "ali"} />}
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
              if (profileOnly) onSessionChange?.();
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
              onSessionChange?.();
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
              if (profileOnly) onSessionChange?.();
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
          {!profileOnly && <Button variant="secondary" disabled={busy} onClick={() => void run(async () => {
            await accountApi.logout();
            onSessionChange?.();
            dispatch({ type: "show", screen: { kind: "email" }, notice: "از حساب خارج شدید." });
          })}>خروج از حساب</Button>}
        </>
      )}
    </div>
  );
}
