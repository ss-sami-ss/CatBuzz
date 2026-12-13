"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import styles from "./landing.module.css";

type Point = { x: number; y: number };
type Tool = "food" | "house";
type Mood = "happy" | "hungry" | "sad" | "urgent";
type Cat = Point & { id: number; icon: string; mood: Mood; state: "idle" | Tool };
const moods = {
  happy: { icon: "♥", label: "خوشحال" },
  hungry: { icon: "🐟", label: "گرسنه" },
  sad: { icon: "💧", label: "ناراحت" },
  urgent: { icon: "+", label: "اورژانسی" },
};
const initialCats: Cat[] = [
  { id: 1, icon: "🐱", mood: "hungry", x: 24, y: 26, state: "idle" },
  { id: 2, icon: "😺", mood: "happy", x: 66, y: 30, state: "idle" },
  { id: 3, icon: "🐈", mood: "sad", x: 54, y: 78, state: "idle" },
  { id: 4, icon: "🐈‍⬛", mood: "urgent", x: 45, y: 37, state: "idle" },
  { id: 5, icon: "😸", mood: "happy", x: 17, y: 83, state: "idle" },
  { id: 6, icon: "😿", mood: "sad", x: 81, y: 50, state: "idle" },
];
const initialTools = { food: { x: 27, y: 63 }, house: { x: 84, y: 69 } };
const labels = { food: "غذا", house: "خانه" };
const attractionRadius = 19;
const toolCapacity = 3;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const bounded = ({ x, y }: Point): Point => ({
  x: Math.min(88, Math.max(12, x)), y: Math.min(84, Math.max(16, y)),
});
const position = ({ x, y }: Point) => ({ "--map-x": x, "--map-y": y }) as CSSProperties;
const directions = Array.from({ length: 12 }, (_, index) => index * Math.PI / 6);

function separateCats(previous: Cat[], next: Cat[], spacing: Point) {
  const occupied = next.filter((cat, index) => cat === previous[index] && cat.state !== "house");
  return next.map((cat, index) => {
    if (cat === previous[index] || cat.state === "house") return cat;
    const available = (point: Point) => occupied.every((other) =>
      Math.abs(point.x - other.x) >= spacing.x || Math.abs(point.y - other.y) >= spacing.y);
    const alternatives = [1, 2, 3].flatMap((step) => directions.map((angle) => bounded({
      x: cat.x + Math.cos(angle) * spacing.x * step,
      y: cat.y + Math.sin(angle) * spacing.y * step,
    })));
    const location = [cat, ...alternatives].find(available) ?? previous[index] ?? cat;
    const placed = { ...cat, x: location.x, y: location.y };
    occupied.push(placed);
    return placed;
  });
}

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

  function markerSpacing(): Point {
    const map = board.current!;
    const size = (map.querySelector<HTMLElement>("[data-cat]")?.offsetWidth ?? 32) + 4;
    return { x: size / map.clientWidth * 100, y: size / map.clientHeight * 100 };
  }

  function attract(tool: Tool, target: Point, fromKeyboard = false) {
    const nearby = cats
      .filter((cat) => cat.state !== "house" && (fromKeyboard || distance(cat, target) <= attractionRadius))
      .sort((a, b) => distance(a, target) - distance(b, target))
      .slice(0, fromKeyboard ? 1 : toolCapacity);
    const closest = nearby[0];
    if (!closest) return;
    const destination = fromKeyboard ? bounded(closest) : target;
    if (fromKeyboard) setTools((previous) => ({ ...previous, [tool]: destination }));
    const mealCenter = Math.min(72, Math.max(28, destination.x));
    const spacing = markerSpacing();
    setCats((previous) => separateCats(previous, previous.map((cat) => {
      const index = nearby.findIndex(({ id }) => id === cat.id);
      if (index < 0) return cat;
      const arrival = tool === "house" ? destination : bounded({
        x: nearby.length === 1 ? destination.x : mealCenter + 16 * (index - (nearby.length - 1) / 2),
        y: destination.y + (destination.y < 44 ? 19 : -19),
      });
      return { ...cat, ...arrival, state: tool, mood: tool === "food" && cat.mood !== "urgent" ? "happy" : cat.mood };
    }), spacing));
    const count = nearby.length === 1 ? "یک" : new Intl.NumberFormat("fa").format(nearby.length);
    setNotice(tool === "food" ? `${count} گربه به غذا رسید.` : `${count} گربه به خانه رفت.`);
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
    const spacing = markerSpacing();
    setCats((previous) => {
      if (!previous.some((cat) => cat.state !== "house" && distance(cat, cursor) < 16)) return previous;
      const next = previous.map((cat) => {
        if (cat.state === "house" || distance(cat, cursor) >= 16) return cat;
        const angle = Math.atan2(cat.y - cursor.y, cat.x - cursor.x);
        const moved = bounded({ x: cat.x + Math.cos(angle) * 16, y: cat.y + Math.sin(angle) * 16 });
        return { ...cat, ...(distance(cat, moved) < 4 ? bounded({ x: 100 - cat.x, y: 100 - cat.y }) : moved), state: "idle" as const };
      });
      return separateCats(previous, next, spacing);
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
        data-cat={cat.id} data-state={cat.state} style={position(cat)}>
        {cat.icon}
        <span key={cat.mood} className={styles.catMood} data-mood={cat.mood} title={moods[cat.mood].label}>
          {moods[cat.mood].icon}
        </span>
      </span>)}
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
