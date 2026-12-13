import type { StyleSpecification, LineLayerSpecification } from "maplibre-gl";

function road(kind: string, width: number, color: string, shadow = false): LineLayerSpecification {
  return {
    id: kind + (shadow ? "-edge" : ""), type: "line", source: "tehran",
    filter: ["==", "kind", kind],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": color,
      "line-translate": [0, shadow ? 1.5 : 0],
      "line-width": ["interpolate", ["linear"], ["zoom"], 9, width * .22, 13, width, 16, width * 3],
    },
  };
}

function lane(kind: string, zoom: number): LineLayerSpecification {
  return {
    id: kind + "-lane", type: "line", source: "tehran", minzoom: zoom,
    filter: ["==", "kind", kind],
    paint: {
      "line-color": kind === "major" ? "#ffe89a" : "#fff",
      "line-dasharray": [4, 4],
      "line-width": ["interpolate", ["linear"], ["zoom"], 11, .7, 16, 1.6],
    },
  };
}

export const tehranStyle: StyleSpecification = {
  version: 8,
  sources: { tehran: { type: "geojson", data: "/tehran.geojson" } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": "#f7e9cc" } },
    { id: "gardens", type: "fill-extrusion", source: "tehran", filter: ["==", "kind", "park"],
      paint: { "fill-extrusion-color": "#88d899", "fill-extrusion-height": 22 } },
    { id: "lake", type: "fill", source: "tehran", filter: ["==", "kind", "water"],
      paint: { "fill-color": "#73cce3" } },
    road("street", 5, "#dde1cd", true), road("street", 3, "#fffaf0"),
    road("road", 7, "#dbc6ac", true), road("road", 6, "#fffdf6"), lane("road", 13),
    road("major", 10, "#d58f62", true), road("major", 8, "#ffc576"), lane("major", 11),
  ],
};
