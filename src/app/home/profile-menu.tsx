"use client";

import { Popover } from "@base-ui/react/popover";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { accountApi, accountFailure } from "../account/account-controller";
import styles from "./landing.module.css";

export function ProfileMenu({ name, avatar }: { name: string; avatar: string | null }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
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

  return <Popover.Root>
    <Popover.Trigger data-account-link className={styles.profileTrigger} aria-label="منوی پروفایل">
      {picture(30)}<span>پروفایل</span><span aria-hidden="true">⌄</span>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner className={styles.profilePositioner} sideOffset={8} align="end" collisionPadding={12}>
        <Popover.Popup className={styles.profilePopup}>
          <div className={styles.profileHeading}>{picture(44)}<Popover.Title>{name}</Popover.Title></div>
          <Link href="/account#edit-profile">ویرایش پروفایل</Link>
          <button type="button" disabled={signingOut} onClick={() => void signOut()}>{signingOut ? "در حال خروج…" : "خروج از حساب"}</button>
          {error && <p role="alert">{error}</p>}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
