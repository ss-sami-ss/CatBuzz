import Link from "next/link";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getCapabilities } from "@/server/account/account-service";
import { listOwnCredentials } from "@/server/auth/access-policy";
import { resolveSession } from "@/server/auth/auth-service";
import { SESSION_COOKIE } from "@/server/auth/session-cookie";
import { getDb } from "@/server/db/client";
import { adoptionReadiness, caregiverProfiles, userPrivate, users } from "@/server/db/schema";
import { WeatherControl } from "./home/weather-control";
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
  const [identity, capabilities, credentials, care] = userId ? await Promise.all([
    getDb().select({ username: users.username, avatar: userPrivate.avatarJpeg })
      .from(users).leftJoin(userPrivate, eq(userPrivate.userId, users.id)).where(eq(users.id, userId)).limit(1).then(([row]) => row),
    getCapabilities(getDb(), userId),
    listOwnCredentials(getDb(), userId, new Date()),
    getDb().select({ profile: caregiverProfiles.userId, permanent: adoptionReadiness.permanent, foster: adoptionReadiness.foster })
      .from(users).leftJoin(caregiverProfiles, eq(caregiverProfiles.userId, users.id))
      .leftJoin(adoptionReadiness, eq(adoptionReadiness.userId, users.id)).where(eq(users.id, userId)).limit(1).then(([row]) => row),
  ]) : [undefined, [], [], undefined] as const;
  const name = identity?.username || "حساب کاربری";
  const reviewer = userId !== null && ["CLINIC_REVIEWER_IDS", "CREDENTIAL_REVIEWER_IDS", "TRIAGE_REVIEWER_IDS", "OWNERSHIP_REVIEWER_IDS",
    "COUNSELING_REVIEWER_IDS", "CAREGIVER_REVIEWER_IDS", "FINANCE_REVIEWER_IDS"].some((key) =>
    process.env[key]?.split(",").some((id) => id.trim().toLowerCase() === userId));
  const roles = {
    caregiver: Boolean(care?.profile || care?.permanent || care?.foster || capabilities.some((capability) => capability === "foster")),
    veterinarian: credentials.some((credential) => credential.profession === "veterinarian" && credential.status === "verified"),
    volunteer: capabilities.length > 0,
    reviewer,
  };
  return <LandingSurface className={styles.site} authenticated={Boolean(session)}>
    <div aria-hidden="true" className={styles.siteMotifs}>
      <span /><span /><span /><span /><span /><span /><span /><span />
    </div>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
      <nav aria-label={session ? "حساب و هواشناسی" : "ورود و ثبت‌نام"} className={styles.headerActions} data-guest={session ? undefined : ""}>
        {userId && <MobileWorkspaceMenu roles={roles} />}
        {session ? <ProfileMenu name={name} username={identity?.username ?? null} avatar={identity?.avatar ?? null} /> : <>
          <LandingAuthButton purpose="sign_in" className={styles.quiet}>ورود</LandingAuthButton>
          <LandingAuthButton purpose="sign_up" className={styles.button}>ثبت‌نام</LandingAuthButton>
        </>}
        <WeatherControl />
      </nav>
    </header>
    {userId && <div className={styles.workspaceBar}>
      <WorkspaceLinks className={styles.workspaceLinks} {...roles} />
    </div>}
    <PageFrame hasWorkspace={Boolean(userId)}>{children}</PageFrame>
    <footer className={styles.footer}>
      <div className={styles.footerPanel} data-reactive>
        <div className={styles.footerIdentity}>
          <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
          <p className={styles.footerMessage}>با هم، محله را برای گربه‌ها امن‌تر می‌کنیم.</p>
        </div>
        <FooterDialogs email={process.env.CATBUZZ_CONTACT_EMAIL} />
      </div>
    </footer>
  </LandingSurface>;
}
