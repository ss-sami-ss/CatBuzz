"use client";

import { createContext, useContext, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DetailsSurface } from "@/components/motion/details-surface";
import { AccountView } from "../account/account-view";

const AdoptionBoard=dynamic(()=>import("../caregivers/adoption-board").then(m=>m.AdoptionBoard),{loading:()=><p>در حال بارگذاری…</p>});
const MyListings=dynamic(()=>import("../caregivers/my-listings").then(m=>m.MyListings),{loading:()=><p>در حال بارگذاری…</p>});
const LostFound=dynamic(()=>import("../caregivers/lost-found").then(m=>m.LostFound),{loading:()=><p>در حال بارگذاری…</p>});
const titles={care:"اعلام سرپرستی گربه",listing:"گربه نیازمند سرپرست",lost:"گربه‌های گمشده و پیداشدهٔ من"};
type FormKey=keyof typeof titles;
const Forms=createContext<(key:FormKey)=>void>(()=>{});
export function FormButton({form,children,beforeOpen,className}:{form:FormKey;children:ReactNode;beforeOpen?:()=>void;className?:string}){
  const open=useContext(Forms);
  return <button className={className} type="button" onClick={()=>{beforeOpen?.();open(form);}} aria-haspopup="dialog">{children}</button>;
}
type Purpose = "sign_in" | "sign_up";
const AuthPopup = createContext<{ authenticated: boolean; open: (purpose: Purpose, trigger: HTMLButtonElement) => void }>({
  authenticated: false, open: () => {},
});

export function LandingAuthButton({ purpose, className, children, accountLabel }: {
  purpose: Purpose; className?: string; children: ReactNode; accountLabel?: string;
}) {
  const { open, authenticated } = useContext(AuthPopup);
  if (authenticated && accountLabel) return <Link href="/account" className={className}>{accountLabel}</Link>;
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

export function LandingSurface({ children, className, authenticated }: {
  children: ReactNode; className?: string; authenticated: boolean;
}) {
  const touched = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const [form,setForm]=useState<FormKey|null>(null);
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
    <AuthPopup.Provider value={{ open: openAccount, authenticated }}>
      <Forms.Provider value={key=>{setForm(key);if(!authenticated)setPurpose("sign_in");}}>{children}</Forms.Provider>
    </AuthPopup.Provider>
    <DetailsSurface centered open={authenticated && !!form && !purpose} title={form?titles[form]:"پنل کاربری"} onOpenChange={next=>{
      if(!next){setForm(null);router.refresh();}
    }}>
      {authenticated && !purpose && (form==="care"?<AdoptionBoard personal/>:form==="listing"?<MyListings/>:form==="lost"?<LostFound/>:null)}
    </DetailsSurface>
    <DetailsSurface centered open={purpose !== null} onOpenChange={(open) => { if (!open) {setForm(null);closeAccount();} }}
      title={purpose === "sign_up" ? "عضویت در CatBuzz" : form?"ابتدا وارد شوید":"ورود به CatBuzz"}>
      {purpose && <AccountView key={purpose} purpose={purpose} inDialog onOpenSignUp={() => setPurpose("sign_up")} onSessionChange={() => {
        closeAccount();
        router.refresh();
      }} />}
    </DetailsSurface>
  </div>;
}
