import { z } from "zod";
import { PublicMapItem } from "@/shared/contracts/map";
import type { Bounds, Need } from "./discovery";

const MapResponse = z.object({ data: z.array(PublicMapItem) });
export type MapItem = z.infer<typeof PublicMapItem>;

export function mapSearch(bounds: Bounds, need: Need | null, zoom: number) {
  const params = new URLSearchParams({ bbox: bounds.join(","), zoom: String(Math.floor(zoom)) });
  if (need) params.set("needs", need);
  return params.toString();
}

export async function loadPublicMap(query: string, signal: AbortSignal): Promise<MapItem[]> {
  const response = await fetch("/api/v1/map?" + query, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Map request failed");
  return MapResponse.parse(await response.json()).data;
}

export async function searchTehranCats(name:string, need:Need|null, signal:AbortSignal) {
  const query=mapSearch([51.05,35.48,51.7,35.94],need,14);
  const items=await loadPublicMap(query+"&catName="+encodeURIComponent(name),signal);
  return items.flatMap(item=>{
    const members=item.kind==="cat"?[item]:item.sampleMembers??[];
    return members.map(member=>({...member,center:item.center,sample:item.kind==="cluster"}));
  });
}
export type CatHit=Awaited<ReturnType<typeof searchTehranCats>>[number];
