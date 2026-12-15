"use client";

import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormButton } from "../home/landing-surface";
import { useState, useSyncExternalStore } from "react";
import { spaces, spaceIds, type Space } from "./spaces";
import styles from "./spaces.module.css";

export type WorkspaceRoles = { available: readonly Space[]; reviewer: boolean; preview: boolean };
const event="catbuzz-menu-change";
function subscribe(callback:()=>void){
  window.addEventListener(event,callback);
  return ()=>window.removeEventListener(event,callback);
}
function preference(){return window.sessionStorage.getItem("catbuzz-menu")==="custom";}
function LeftArrow(){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
    <path d="m15 5-7 7 7 7"/>
  </svg>;
}
type Item = [string,string];
export function WorkspaceLinks({ available, preview, className, onNavigate }: WorkspaceRoles & {
  className?: string; onNavigate?: () => void;
}) {
  const custom=useSyncExternalStore(subscribe,preference,()=>false);
  function choose(value:string){
    sessionStorage.setItem("catbuzz-menu",value);
    window.dispatchEvent(new Event(event));
    setOpen("");
  }
  const path = usePathname();
  const [,root,segment,tab] = path.split("/");
  const current = root==="workspace" && spaceIds.find(id=>segment===id && available.includes(id) || preview && segment==="preview-"+id);
  const [open,setOpen] = useState("");
  const close = ()=>{setOpen(""); onNavigate?.();};
  const groups: [string,Item[]][] = [
    ["نقشه و پرونده‌ها",[["/discover","نقشه و پرونده‌ها"]]],
    ["خدمات",[["/clinics","کلینیک‌ها"],["/veterinary/online","ویزیت آنلاین"],["/veterinary/in-person","درخواست ویزیت حضوری"],["/counseling","درخواست مشاوره"],["/join","همکاری با CatBuzz"]]],
    ["جامعه",[["/community","جامعه"],["/groups","گروه‌ها"],["/education","آموزش"]]],
    ["کارهای من",[["/account/care","سرپرستی من"],["/account/lost","گزارش‌های گمشدهٔ من"],["/calendar","تقویم"],["/messages","پیام‌ها"],["/account/activity","سابقهٔ فعالیت"],
      ...(available.includes("volunteer")?[["/missions","مأموریت‌های داوطلبی"] as Item]:[])]],
  ];
  const section = root==="cats"?"/discover":path;
  const match = groups.find(([,items])=>items.some(([href])=>section===href||section.startsWith(href+"/")));
  const expanded = groups.find(([label])=>label===open);
  return <nav className={className} aria-label="فضای کار شما" onKeyDown={e=>{if(e.key==="Escape" && open){e.stopPropagation();setOpen("");}}}>
    <div className={styles.toggle} role="group" aria-label="انتخاب منو">
      <button type="button" aria-pressed={!custom} onClick={()=>choose("default")}>پیش‌فرض</button>
      <button type="button" aria-pressed={custom} onClick={()=>choose("custom")}>منوی من</button>
    </div>
    {custom ? <>
      {(["خدمات","سرپرستی"] as const).map(label=>
        <Popover.Root key={label} open={open===label} onOpenChange={visible=>setOpen(previous=>visible?label:previous===label?"":previous)}>
          <Popover.Trigger className={styles.group+" "+styles.careTrigger}
            data-active={label==="خدمات"?root==="clinics"||root==="veterinary":root==="caregivers"}
            openOnHover delay={80} closeDelay={180}>
            {label}<LeftArrow/>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side="left" align="center" sideOffset={9} collisionPadding={8} className={styles.carePosition}>
              <Popover.Popup dir="rtl" className={styles.carePopup} aria-label={"گزینه‌های "+label}>
                {label==="سرپرستی"?<>
                  <Link href="/caregivers" aria-current={root==="caregivers"?"page":undefined} onClick={close}>سرپرستی گربه</Link>
                  <FormButton form="care" beforeOpen={close}>اعلام سرپرستی</FormButton>
                  <FormButton form="listing" beforeOpen={close}>گربه نیازمند سرپرست</FormButton>
                </>:<>
                  <Link href="/clinics" aria-current={root==="clinics"?"page":undefined} onClick={close}>کلینیک‌ها</Link>
                  <details>
                    <summary>درخواست ویزیت<span onPointerEnter={e=>{if(e.pointerType==="mouse"){const menu=e.currentTarget.closest("details");if(menu)menu.open=true;}}}><LeftArrow/></span></summary>
                    <Link href="/veterinary/online" onClick={close}>ویزیت آنلاین</Link>
                    <Link href="/veterinary/in-person" onClick={close}>ویزیت حضوری</Link>
                  </details>
                </>}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>)}
      <Link href="/lost" aria-current={root==="lost"?"page":undefined} onClick={close}>گربه‌های گمشده</Link>
    </> : current ? <>
      {spaces[current].slice(1).map((label,i)=><Link key={label} href={"/workspace/"+segment+"/"+i}
        aria-current={Number(tab??0)===i?"page":undefined} onClick={close}>{label}</Link>)}
      <Link href="/discover" onClick={close}>فضای شخصی</Link>
    </> : <>
      <Link href="/discover" aria-current={section==="/discover"?"page":undefined} onClick={close}>نقشه و پرونده‌ها</Link>
      <Link href="/caregivers" aria-current={root==="caregivers"?"page":undefined} onClick={close}>سرپرستی</Link>
      <Link href="/lost" aria-current={root==="lost"?"page":undefined} onClick={close}>گربه‌های گمشده</Link>
      {groups.slice(1).map(([label])=><button key={label} type="button" className={styles.group} data-active={match?.[0]===label}
        aria-expanded={open===label} onClick={()=>setOpen(open===label?"":label)}>{label}<LeftArrow/></button>)}
      {expanded && <div className={styles.sub}>{expanded[1].map(([href,label])=>
        <Link key={href} href={href} onClick={close} aria-current={section===href?"page":undefined}>{label}</Link>)}</div>}
    </>}
  </nav>;
}
