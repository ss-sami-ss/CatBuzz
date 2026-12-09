"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import styles from "./landing.module.css";

type Point = { x: number; y: number };
type Tool = "food" | "house";
type Cat = Point & { id: number; icon: string; state: "idle" | "food" | "house" };
const initialCats: Cat[] = [
  { id: 1, icon: "🐱", x: 27, y: 24, state: "idle" },
  { id: 2, icon: "😺", x: 67, y: 29, state: "idle" },
  { id: 3, icon: "🐈", x: 55, y: 76, state: "idle" },
];
const initialTools = { food: { x: 27, y: 63 }, house: { x: 84, y: 69 } };
const labels = { food: "غذا", house: "خانه" };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const bounded = ({ x, y }: Point): Point => ({
  x: Math.min(88, Math.max(12, x)), y: Math.min(84, Math.max(16, y)),
});
const position = ({ x, y }: Point) => ({ "--map-x": x, "--map-y": y }) as CSSProperties;

export function InteractiveMap() {
  const board = useRef<HTMLDivElement>(null);
  const drag = useRef<{ tool: Tool; pointerId: number; origin: Point; offset: Point; moved: boolean } | null>(null);
  const [cats, setCats] = useState(initialCats);
  const [tools, setTools] = useState(initialTools);
  const [dragging, setDragging] = useState<Tool | null>(null);
  const [notice, setNotice] = useState("");

  function point(event: PointerEvent): Point {
    const rect = board.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width * 100, y: (event.clientY - rect.top) / rect.height * 100 };
  }

  function attract(tool: Tool, target: Point, fromKeyboard = false) {
    const closest = cats.filter((cat) => cat.state !== "house")
      .sort((a, b) => distance(a, target) - distance(b, target))[0];
    if (!closest || (!fromKeyboard && distance(closest, target) > 25)) return;
    const destination = fromKeyboard ? bounded(closest) : target;
    if (fromKeyboard) setTools((previous) => ({ ...previous, [tool]: destination }));
    setCats((previous) => previous.map((cat) => cat.id === closest.id
      ? { ...cat, ...(tool === "food" ? bounded({ x: destination.x, y: destination.y + (destination.y < 32 ? 15 : -15) }) : destination), state: tool }
      : cat));
    setNotice(tool === "food" ? "یک گربه به غذا رسید." : "یک گربه به خانه رفت.");
  }

  function start(event: PointerEvent<HTMLButtonElement>, tool: Tool) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const cursor = point(event);
    const origin = tools[tool];
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { tool, pointerId: event.pointerId, origin, offset: { x: origin.x - cursor.x, y: origin.y - cursor.y }, moved: false };
    setDragging(tool);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const cursor = point(event);
    const active = drag.current;
    if (active) {
      if (event.pointerId !== active.pointerId) return;
      const target = bounded({ x: cursor.x + active.offset.x, y: cursor.y + active.offset.y });
      active.moved ||= distance(target, active.origin) > 2;
      if (active.moved) setTools((previous) => ({ ...previous, [active.tool]: target }));
      return;
    }
    if (event.pointerType !== "mouse") return;
    setCats((previous) => {
      if (!previous.some((cat) => cat.state === "idle" && distance(cat, cursor) < 16)) return previous;
      return previous.map((cat) => {
        if (cat.state !== "idle" || distance(cat, cursor) >= 16) return cat;
        const angle = Math.atan2(cat.y - cursor.y, cat.x - cursor.x);
        const moved = bounded({ x: cat.x + Math.cos(angle) * 16, y: cat.y + Math.sin(angle) * 16 });
        return { ...cat, ...(distance(cat, moved) < 4 ? bounded({ x: 100 - cat.x, y: 100 - cat.y }) : moved) };
      });
    });
  }

  function stop(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(null);
    if (cancelled) setTools((previous) => ({ ...previous, [active.tool]: active.origin }));
    else if (active.moved) {
      const cursor = point(event);
      const target = bounded({ x: cursor.x + active.offset.x, y: cursor.y + active.offset.y });
      setTools((previous) => ({ ...previous, [active.tool]: target }));
      attract(active.tool, target);
    } else attract(active.tool, active.origin, true);
  }

  return <figure className={styles.figure} aria-label="نقشهٔ تعاملی مراقبت از گربه‌ها">
    <div ref={board} className={styles.map} onPointerMove={move} onPointerUp={stop} onPointerCancel={(event) => stop(event, true)}>
      <span className={styles.river} aria-hidden="true" />
      <span className={styles.park} aria-hidden="true" />
      {cats.map((cat) => <span key={cat.id} aria-hidden="true" className={styles.pin}
        data-cat={cat.id} data-state={cat.state} style={position(cat)}>{cat.icon}</span>)}
      {(["food", "house"] as const).map((tool) => <button key={tool} type="button" className={styles.courier}
        aria-label={`نزدیک کردن ${labels[tool]} به گربه`} title={`${labels[tool]} را به سمت گربه بکشید`}
        style={position(tools[tool])} data-dragging={dragging === tool || undefined}
        onPointerDown={(event) => start(event, tool)} onClick={(event) => {
          if (event.detail === 0) attract(tool, tools[tool], true);
        }}>{tool === "food" ? "🥣" : "⌂"}</button>)}
      <button type="button" className={styles.mapReset} aria-label="شروع دوبارهٔ نقشه"
        onClick={() => { setCats(initialCats); setTools(initialTools); setNotice(""); }}>↻</button>
    </div>
    <span className={styles.srOnly} aria-live="polite">{notice}</span>
  </figure>;
}
