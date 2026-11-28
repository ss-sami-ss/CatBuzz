import { z } from "zod";
import { PublicMapItem } from "@/shared/contracts/map";
import type { Bounds, Need } from "./discovery";

const MapResponse = z.object({ data: z.array(PublicMapItem) });
export type MapItem = z.infer<typeof PublicMapItem>;

export function mapSearch(bounds: Bounds, need: Need | null) {
  const params = new URLSearchParams({ bbox: bounds.join(","), zoom: "14" });
  if (need) params.set("needs", need);
  return params.toString();
}

export async function loadPublicMap(query: string, signal: AbortSignal): Promise<MapItem[]> {
  const response = await fetch("/api/v1/map?" + query, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Map request failed");
  return MapResponse.parse(await response.json()).data;
}
