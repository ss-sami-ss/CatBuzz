import {AlertCount} from "./calendar/visit-alerts";
import Link from "next/link";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { availableSpaces, previewAllowed } from "@/server/account/workspaces";
import { resolveSession } from "@/server/auth/auth-service";
import { SESSION_COOKIE } from "@/server/auth/session-cookie";
import { getDb } from "@/server/db/client";
import { userPrivate, users } from "@/server/db/schema";
import { LiveWeather, WeatherControl } from "./home/weather-control";
import { ProfileMenu } from "./home/profile-menu";
import { MobileWorkspaceMenu } from "./home/mobile-workspace-menu";
import { PageFrame } from "./home/page-frame";
import { FooterDialogs } from "./home/footer-dialogs";
import { WorkspaceLinks } from "./account/workspace-links";
import { LandingAuthButton, LandingSurface } from "./home/landing-surface";
import styles from "./home/landing.module.css";

export async function SiteShell({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  const userId = session?.status === "active" ? session.userId : null;
  const [identity, available] = userId ? await Promise.all([
    getDb().select({ username: users.username, avatar: userPrivate.avatarJpeg })
      .from(users).leftJoin(userPrivate, eq(userPrivate.userId, users.id)).where(eq(users.id, userId)).limit(1).then(([row]) => row),
    availableSpaces(userId),
  ]) : [undefined, []] as const;
  const name = identity?.username || "حساب کاربری";
  const reviewer = userId !== null && ["CLINIC_REVIEWER_IDS", "CREDENTIAL_REVIEWER_IDS", "TRIAGE_REVIEWER_IDS", "OWNERSHIP_REVIEWER_IDS",
    "COUNSELING_REVIEWER_IDS", "CAREGIVER_REVIEWER_IDS", "FINANCE_REVIEWER_IDS"].some((key) =>
    process.env[key]?.split(",").some((id) => id.trim().toLowerCase() === userId));
  const roles = { available, reviewer, preview: previewAllowed(userId) };
  return <LiveWeather><LandingSurface viewer={userId} className={styles.site} authenticated={Boolean(session)}>
    <div aria-hidden="true" className={styles.siteMotifs}>
      <span /><span /><span /><span /><span /><span /><span /><span />
    </div>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
      <nav aria-label={session ? "حساب و هواشناسی" : "ورود و ثبت‌نام"} className={styles.headerActions} data-guest={session ? undefined : ""}>
        {userId && <MobileWorkspaceMenu roles={roles} />}
        {session ? <ProfileMenu roles={roles} name={name} username={identity?.username ?? null} avatar={identity?.avatar ?? null} /> : <>
          <LandingAuthButton purpose="sign_in" className={styles.quiet}>ورود</LandingAuthButton>
          <LandingAuthButton purpose="sign_up" className={styles.button}>ثبت‌نام</LandingAuthButton>
        </>}
        <WeatherControl />
        {userId && <div className={styles.shortcuts}>
          <Link href="/messages" aria-label="پیام‌ها"><svg viewBox="0 0 24 24"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z M8 9h8m-8 4h5"/></svg></Link>
          <Link href="/calendar#inbox-heading" aria-label="اعلان‌ها" style={{position:"relative"}}><AlertCount key={userId} user={userId}/><svg viewBox="0 0 24 24"><path d="M5 10a7 7 0 0 1 14 0q0 4 2 7H3q2-3 2-7M10 20q2 2 4 0"/></svg></Link>
        </div>}
      </nav>
    </header>
    {userId && <div className={styles.workspaceBar}>
      <WorkspaceLinks className={styles.workspaceLinks} {...roles} />
    </div>}
    <PageFrame>{children}</PageFrame>
    <footer className={styles.footer}>
      <div className={styles.footerPanel} data-reactive>
        <div className={styles.footerIdentity}>
          <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
          <p className={styles.footerMessage}>با هم، محله را برای گربه‌ها امن‌تر می‌کنیم.</p>
        </div>
        <FooterDialogs email={process.env.CATBUZZ_CONTACT_EMAIL} />
      </div>
    </footer>
  </LandingSurface></LiveWeather>;
}
