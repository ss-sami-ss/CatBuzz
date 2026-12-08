"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";

function pointAtSurface(event: PointerEvent<HTMLDivElement>) {
  if (event.type === "pointermove" && event.pointerType === "touch") return;
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-reactive]") : null;
  if (!target) return;
  const box = target.getBoundingClientRect();
  target.style.setProperty("--light-x", `${event.clientX - box.left}px`);
  target.style.setProperty("--light-y", `${event.clientY - box.top}px`);
  return target;
}

export function LandingSurface({ children, className }: { children: ReactNode; className?: string }) {
  const touched = useRef<HTMLElement | null>(null);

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
    onPointerUp={release} onPointerCancel={release}>{children}</div>;
}
