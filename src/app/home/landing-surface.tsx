"use client";

import { createContext, useContext, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { DetailsSurface } from "@/components/motion/details-surface";
import { AccountView } from "../account/account-view";

type Purpose = "sign_in" | "sign_up";
const AuthPopup = createContext<(purpose: Purpose, trigger: HTMLButtonElement) => void>(() => {});

export function LandingAuthButton({ purpose, className, children }: { purpose: Purpose; className?: string; children: ReactNode }) {
  const open = useContext(AuthPopup);
  return <button type="button" className={className} aria-haspopup="dialog" data-auth={purpose}
    onClick={(event) => open(purpose, event.currentTarget)}>{children}</button>;
}

function pointAtSurface(event: PointerEvent<HTMLDivElement>) {
  if (event.type === "pointermove" && event.pointerType === "touch") return;
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-reactive]") : null;
  if (!target) return;
  const box = target.getBoundingClientRect();
  target.style.setProperty("--light-x", `${event.clientX - box.left}px`);
  target.style.setProperty("--light-y", `${event.clientY - box.top}px`);
  return target;
}

export function LandingSurface({ children, className, localDemo }: { children: ReactNode; className?: string; localDemo: boolean }) {
  const touched = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const [purpose, setPurpose] = useState<Purpose | null>(null);

  function openAccount(mode: Purpose, button: HTMLButtonElement) {
    trigger.current = button;
    setPurpose(mode);
  }

  function closeAccount() {
    setPurpose(null);
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current :
      document.querySelector<HTMLElement>("[data-account-link]"))?.focus());
  }

  function release() {
    touched.current?.removeAttribute("data-touched");
    touched.current = null;
  }

  function press(event: PointerEvent<HTMLDivElement>) {
    const target = pointAtSurface(event);
    if (event.pointerType !== "touch" || !event.isPrimary || !target) return;
    release();
    target.setAttribute("data-touched", "");
    touched.current = target;
  }

  return <div className={className} onPointerMove={pointAtSurface} onPointerDown={press}
    onPointerUp={release} onPointerCancel={release}>
    <AuthPopup.Provider value={openAccount}>{children}</AuthPopup.Provider>
    <DetailsSurface centered open={purpose !== null} onOpenChange={(open) => { if (!open) closeAccount(); }}
      title={purpose === "sign_up" ? "عضویت در CatBuzz" : "ورود به CatBuzz"}>
      {purpose && <AccountView key={purpose} purpose={purpose} localDemo={localDemo} inDialog onSessionChange={() => {
        closeAccount();
        router.refresh();
      }} />}
    </DetailsSurface>
  </div>;
}
