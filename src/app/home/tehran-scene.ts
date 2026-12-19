import type { Map as LibreMap } from "maplibre-gl";

export const seasons = ["بهار", "تابستان", "پاییز", "زمستان"];
const colors: [string, string, string][] = [
  ["#506566", "#49793d", "#58abbc"],
  ["#566261", "#365c34", "#56a8b6"],
  ["#625962", "#397437", "#59a4b4"],
  ["#525e78", "#4f865e", "#639eaf"],
];

export function currentSeason() {
  const month = new Intl.DateTimeFormat("en-US-u-ca-persian", { timeZone: "Asia/Tehran", month: "numeric" }).format(new Date());
  return Math.floor((Number(month) - 1) / 3);
}

export function paintScene(map: LibreMap, simple: boolean, season: number) {
  const [land, trees, lake]: [string, string, string] = simple ? ["#f7e9cc", "#88d899", "#73cce3"] : colors[season]!;
  map.setPaintProperty("land", "background-color", land);
  map.getContainer().closest<HTMLElement>("[data-tehran]")?.style.setProperty("--map-land", land);
  map.setPaintProperty("gardens", "fill-color", trees);
  map.setPaintProperty("lake", "fill-color", lake);
  if(!simple) map.setPaintProperty("gardens","fill-color",["#294837","#1f4034","#434532","#637985"][season]!);
  for (const [kind, width, original] of [["street", 3, "#fffaf0"], ["road", simple?6:7, "#fffdf6"], ["major", simple?9:12, "#ffc576"]] as const) {
    const start = kind === "street" ? 13 : kind === "road" ? 11 : 9;
    for (const id of [kind + "-edge", kind]) {
      const edge = id !== kind;
      const color = simple ? (edge ? "#d6bc9c" : original) : edge ? "#c4a087" : kind==="street" ? "#596176" : kind==="major"?"#303b56":"#414c65";
      map.setPaintProperty(id, "line-color", color);
      map.setPaintProperty(id, "line-opacity", ["interpolate", ["linear"], ["zoom"], start - 1, 0, start, 1]);
      const size = width + (edge ? 2 : 0);
      map.setPaintProperty(id, "line-width", ["interpolate", ["linear"], ["zoom"], 9, size * .26, 13, size, 16, size * 2.8]);
    }
    if (kind !== "street") map.setLayoutProperty(kind + "-lane", "visibility", simple ? "none" : "visible");
  }
}

// Prefer unused colors, then reuse the color whose nearest pin is farthest away.
export function catColors(cats: { center: [number, number] }[]) {
  const palette = ["#ffba65", "#87d5ff", "#ec9fcd", "#95e0ad", "#c6adff", "#ffe170", "#ff9286"];
  const assigned: string[] = [];
  for (const { center: [x, y] } of cats) {
    const distance = palette.map(() => Infinity);
    assigned.forEach((color, i) => {
      const [lng, lat] = cats[i]!.center;
      const slot = palette.indexOf(color);
      distance[slot] = Math.min(distance[slot]!, ((x - lng) * .81) ** 2 + (y - lat) ** 2);
    });
    assigned.push(palette[distance.indexOf(Math.max(...distance))]!);
  }
  return assigned;
}

// Stable random priority for the lifetime of the map. Work in screen space so
// nearby points share a slot even when the map is tilted.
export function arrangePins(map: LibreMap, ranks: WeakMap<HTMLElement, number>) {
  const host = map.getContainer();
  const zoom = map.getZoom();
  const far = zoom < 11;
  host.toggleAttribute("data-overview", far);
  const limits = far ? [3, 2, 4] : zoom < 13 ? [4, 3, 6] : zoom < 14 ? [4, 4, 6] : zoom < 15 ? [5, 6, 8] : [Infinity, Infinity, Infinity];
  const center=map.getCenter();
  const nearbyCats: {lng:number;lat:number}[]=[];
  const placed: { x: number; y: number; index: number }[] = [];
  const points = Array.from(host.querySelectorAll<HTMLElement>("[data-point]")).map(pin => {
    if (!ranks.has(pin)) ranks.set(pin, Math.random());
    const chosen = pin.getAttribute("aria-pressed") === "true";
    const cat = pin.dataset.point !== "vet";
    // Reserve one slot around the camera focus before sampling the rest of the city.
    const focused=cat && Math.hypot((Number(pin.dataset.lng)-center.lng)*90500,(Number(pin.dataset.lat)-center.lat)*111000)<180;
    const priority = chosen ? 5 : focused ? 4 : !far && pin.dataset.urgent === "true" ? 3 : cat ? 2 : 0;
    return { pin, chosen, index: pin.dataset.point === "group" ? 2 : cat ? 0 : 1, rank: priority + ranks.get(pin)! };
  });
  for (const { pin, chosen, index } of points.sort((a,b) => b.rank - a.rank)) {
    const lng=Number(pin.dataset.lng),lat=Number(pin.dataset.lat);
    const pt=map.project([lng,lat]);
    const radius = index === 1 ? (far ? 18 : 23.5) : 0;
    pt.y -= radius;
    const underControl = index === 1 && ((pt.x < 54 + radius && pt.y < 140 + radius)
      || (pt.x > host.clientWidth - 120 - radius && pt.y < 60 + radius));
    const inside = !underControl && pt.x >= radius && pt.y >= radius
      && pt.x < host.clientWidth - radius && pt.y < host.clientHeight - radius;
    const gap = far ? 90 : zoom < 13 ? 80 : zoom < 16 ? 72 : 0;
    const cat=pin.dataset.point==="cat";
    const crowded=cat && zoom<16 && nearbyCats.some(p=>Math.hypot((p.lng-lng)*90500,(p.lat-lat)*111000)<230);
    pin.toggleAttribute("data-compact",cat && zoom>=16 && zoom<17);
    const show = chosen || (inside && !crowded && limits[index]! > 0 &&
      !placed.some(p => (index === 1 || p.index === 1 || p.index === index) && Math.hypot(p.x - pt.x, p.y - pt.y) < gap));
    pin.hidden = !show;
    if (show) {
      if(cat && inside)nearbyCats.push({lng,lat});
      if(!inside)continue;
      placed.push({ x: pt.x, y: pt.y, index });
      limits[index] = limits[index]! - 1;
    }
  }
}
