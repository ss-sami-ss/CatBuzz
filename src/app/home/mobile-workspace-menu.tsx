"use client";

import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { WorkspaceLinks, type WorkspaceRoles } from "../account/workspace-links";
import styles from "./landing.module.css";

export function MobileWorkspaceMenu({ roles }: { roles: WorkspaceRoles }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return <div className={styles.mobileWorkspace}>
    <button ref={trigger} type="button" className={styles.workspaceToggle} aria-label="منوی امکانات"
      aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <span aria-hidden="true" />
    </button>
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.sideShade}/>
        <Dialog.Popup dir="rtl" className={styles.sideMenu} finalFocus={trigger}>
          <div><Dialog.Title>امکانات CatBuzz</Dialog.Title><Dialog.Close aria-label="بستن">×</Dialog.Close></div>
          <WorkspaceLinks {...roles} className={styles.mobileWorkspaceLinks} onNavigate={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
