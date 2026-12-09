"use client";

import { useRef, useState } from "react";
import { DetailsSurface } from "@/components/motion/details-surface";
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
    <DetailsSurface centered hideScrollbar title="امکانات CatBuzz" open={open} onOpenChange={(next) => {
      setOpen(next);
      if (!next) requestAnimationFrame(() => trigger.current?.focus());
    }}>
      <WorkspaceLinks {...roles} className={styles.mobileWorkspaceLinks} onNavigate={() => setOpen(false)} />
    </DetailsSurface>
  </div>;
}
