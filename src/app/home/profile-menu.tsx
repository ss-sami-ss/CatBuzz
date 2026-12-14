"use client";

import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { WorkspaceRoles } from "../account/workspace-links";
import { spaces, spaceIds } from "../account/spaces";
import Image from "next/image";
import { DetailsSurface } from "@/components/motion/details-surface";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AccountView } from "../account/account-view";
import { accountApi, accountFailure } from "../account/account-controller";
import styles from "./landing.module.css";

export function ProfileMenu({ roles, name, username, avatar }: { roles: WorkspaceRoles; name: string; username: string | null; avatar: string | null }) {
  const path = usePathname();
  const [picker, setPicker] = useState(false);
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("");

  function picture(size: number) {
    return avatar ? <Image src={`data:image/jpeg;base64,${avatar}`} unoptimized alt="" width={size} height={size} className={styles.profilePhoto} />
      : <span aria-hidden="true" className={styles.profilePhoto} style={{ inlineSize: size, blockSize: size }}>{initials}</span>;
  }

  async function signOut() {
    setSigningOut(true);
    setError("");
    try {
      await accountApi.logout();
      router.refresh();
    } catch (cause) {
      setSigningOut(false);
      setError(accountFailure(cause).message);
    }
  }

  return <><Popover.Root open={menu} onOpenChange={setMenu}>
    <Popover.Trigger ref={trigger} data-account-link className={styles.profileTrigger} aria-label={username ? `منوی پروفایل ${username}` : "منوی پروفایل"}>
      {picture(30)}{username && <bdi className={styles.profileUsername}>{username}</bdi>}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner className={styles.profilePositioner} sideOffset={8} align="end" collisionPadding={12}>
        <Popover.Popup className={styles.profilePopup}>
          <div className={styles.profileHeading}>{picture(44)}<Popover.Title>{name}</Popover.Title></div>
          {roles.preview && <button type="button" onClick={()=>{setMenu(false); setPicker(true);}}>پیش‌نمایش نقش‌ها</button>}
          {roles.available.map(id=><Link key={id} href={id==="personal"?"/discover":"/workspace/"+id} onClick={()=>setMenu(false)}>{id==="personal"?"فضای شخصی":spaces[id][0]}</Link>)}
          {roles.reviewer && <Link href="/operations" onClick={()=>setMenu(false)}>پنل عملیات</Link>}
          <Link href="/account/care" onClick={()=>setMenu(false)}>سرپرستی و نگهداری من</Link>
          <Link href="/account/lost" onClick={()=>setMenu(false)}>اعلام گربهٔ گمشده و آگهی‌های من</Link>
          <Link href="/join" onClick={()=>setMenu(false)}>همکاری با CatBuzz</Link>
          <Link href="/account/activity" onClick={()=>setMenu(false)}>سابقهٔ فعالیت</Link>
          <button type="button" onClick={() => { setMenu(false); setEditing(true); }}>ویرایش پروفایل</button>
          <button type="button" disabled={signingOut} onClick={() => void signOut()}>{signingOut ? "در حال خروج…" : "خروج از حساب"}</button>
          {error && <p role="alert">{error}</p>}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>
    {roles.preview && <DetailsSurface centered hideScrollbar open={picker} title="پیش‌نمایش نقش‌ها" onOpenChange={setPicker}>
      <p>فقط برای حساب آزمایشی علی • دسترسی‌های واقعی تغییر نمی‌کنند.</p>
      <div className={styles.roleGrid}>{spaceIds.map(id=>{
        const selected = path.split("/")[2] === "preview-"+id;
        return <Link key={id} aria-current={selected?"page":undefined} href={"/workspace/preview-"+id} onClick={()=>setPicker(false)}>
          <span aria-hidden="true">{selected?"✓":"○"}</span>{spaces[id][0]}</Link>;
      })}</div>
      <Link href="/discover" onClick={()=>setPicker(false)}>بازگشت به حساب اصلی</Link>
    </DetailsSurface>}
    <DetailsSurface centered hideScrollbar open={editing} title="ویرایش پروفایل" onOpenChange={(open) => {
      setEditing(open);
      if (!open) requestAnimationFrame(() => trigger.current?.focus());
    }}>
      {editing && <AccountView inDialog profileOnly onSessionChange={() => router.refresh()} />}
    </DetailsSurface>
  </>;
}
