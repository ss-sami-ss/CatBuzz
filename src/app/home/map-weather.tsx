import { useEffect, useRef } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import styles from "./tehran.module.css";

function hash(n: number) {
  const value = Math.sin(n * 127.1) * 43758.5453;
  return value - Math.floor(value);
}

// Fixed geographic cells at adjacent scales fade into one another during zoom.
function flights(ctx: CanvasRenderingContext2D, map: LibreMap, time: number, cloudy: boolean) {
  const zoom = map.getZoom();
  const center = map.getCenter();
  const width = map.getContainer().clientWidth;
  const height = map.getContainer().clientHeight;
  for (let level = Math.floor(zoom); level <= Math.ceil(zoom); level++) {
    const span = 225 / 2 ** level;
    const opacity = 1 - Math.abs(level - zoom);
    const cols = Math.ceil(width / 245) + 2;
    const rows = Math.ceil(height / 215) + 2;
    const x0 = Math.floor(center.lng / span);
    const y0 = Math.floor(center.lat / (.8 * span));
    for (let x = x0 - cols; x <= x0 + cols; x++) {
      for (let y = y0 - rows; y <= y0 + rows; y++) {
        const seed = x * 91 + y * 17 + level;
        const phase = hash(seed) * 6.28;
        const point = (dx: number, dy: number) => map.project([(x + dx) * span, (y + dy) * span * .8]);
        const drift = time * .052 + phase;
        const cloud = point(.24 + .52 * hash(seed + 4) + .32 * Math.sin(drift), .24 + .52 * hash(seed + 7) + .13 * Math.cos(drift));
        if (hash(seed+17)>.64 && cloud.x > -150 && cloud.x < width + 150 && cloud.y > -80 && cloud.y < height + 80) {
          ctx.save();
          ctx.translate(cloud.x, cloud.y);
          ctx.rotate(-.3 + hash(seed + 1) * .5);
          ctx.scale(1.3, .62);
          ctx.globalAlpha = opacity * (cloudy ? .25 : .12);
          for (let k = 0; k < 6; k++) {
            const cx = 92 * hash(seed + k) - 46;
            const cy = 52 * hash(seed + k + 8) - 26;
            const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, 32 + 24 * hash(seed - k));
            gradient.addColorStop(0, "#ffffffec");
            gradient.addColorStop(1, "#ffffff00");
            ctx.fillStyle = gradient;
            ctx.fillRect(cx - 56, cy - 56, 112, 112);
          }
          ctx.restore();
        }
        const angle = time * (.12 + .08 * hash(seed + 10)) + phase;
        const bird = point(.5 + .44 * Math.cos(angle), .5 + .32 * Math.sin(angle * 1.3 + phase));
        if (hash(seed+77)<.88 || bird.x < -60 || bird.y < -60 || bird.x > width + 60 || bird.y > height + 60) continue;
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.translate(bird.x, bird.y);
        ctx.rotate(Math.atan2(-.44 * Math.sin(angle), .416 * Math.cos(angle * 1.3 + phase)));
        ctx.lineCap = "round";
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#233649";
        ctx.shadowColor = "#193926";
        ctx.shadowOffsetY = 2;
        ctx.shadowBlur = 2;
        for (let i = 0; i < 2 + Math.floor(hash(seed + 12) * 3); i++) {
          const bx = (i % 2 ? 1 : -1) * 13 * Math.ceil(i / 2);
          const by = i * 10;
          const wing = 3.5 + 3 * Math.sin(time * 6 + phase + i);
          ctx.beginPath();
          ctx.moveTo(bx - 7, by - wing);
          ctx.quadraticCurveTo(bx - 3, by - 4, bx, by);
          ctx.quadraticCurveTo(bx + 3, by - 4, bx + 7, by - wing);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
}

export function MapWeather({ map, sky, intensity }: { map: LibreMap; sky: string; intensity: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const snow = sky === "برفی";
    let frame = 0;
    let last = 0;
    function draw(now: number) {
      if (!ctx) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(2, devicePixelRatio);
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      const t = motion.matches ? 0 : now / 1000;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      flights(ctx, map, t, ["بارانی", "برفی", "ابری", "مه‌آلود"].includes(sky));
      if (!snow && sky !== "بارانی") return;
      const speed = (snow ? 20 : 165) * (1 + intensity * 2);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#ebf8ff";
      ctx.lineWidth = .85;
      for (let i = 0; i < w * h * (.00015 + .0011 * intensity); i++) {
        const depth = .45 + .55 * hash(i + 6);
        const y = (hash(i + 1) * h + speed * t * depth) % (h + 12);
        const x = (hash(i + 5) * w + (snow ? 12 * Math.sin(t + i) : -.21 * y) + w) % w;
        ctx.globalAlpha = depth * .85;
        ctx.beginPath();
        if (snow) {
          ctx.arc(x, y, depth * 1.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const length = (4 + 6 * intensity) * depth;
          ctx.moveTo(x, y);
          ctx.lineTo(x + .21 * length, y - length);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    function animate(now: number) {
      if (now - last >= 33) { draw(now); last = now; }
      frame = requestAnimationFrame(animate);
    }
    const sync = () => {
      if (motion.matches || !visible) draw(performance.now());
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      resume();
    });
    let visible = false;
    function resume() {
      cancelAnimationFrame(frame);
      draw(performance.now());
      if (visible && !motion.matches) frame = requestAnimationFrame(animate);
    }
    observer.observe(canvas);
    motion.addEventListener("change", resume);
    map.on("move", sync);
    map.on("resize", sync);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", resume);
      map.off("move", sync);
      map.off("resize", sync);
    };
  }, [map, sky, intensity]);
  return <canvas ref={ref} className={styles.sky} data-sky={sky} aria-hidden="true" />;
}
