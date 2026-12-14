import {useEffect} from "react";
import type {Map as LibreMap,Marker} from "maplibre-gl";
import styles from "./tehran.module.css";

export const landmarks=[
  {name:"برج میلاد",lng:51.37528,lat:35.74472,size:112,min:9,icon:"milad"},
  {name:"میدان آزادی",lng:51.33722,lat:35.69972,size:104,min:9,icon:"azadi"},
  {name:"میدان ونک",lng:51.40999,lat:35.75752,size:76,min:11.5,icon:"vanak"},
  {name:"میدان صنعت",lng:51.36783,lat:35.75383,size:76,min:11.5,icon:"sanat"},
] as const;

export function TehranLandmarks({map,Pin}:{map:LibreMap;Pin:typeof Marker}){
  useEffect(()=>{
    const pins=landmarks.map(site=>{
      const el=document.createElement("div");
      el.className=styles.monument!;
      el.dataset.landmark=site.name;
      const picture=document.createElement("img");
      picture.src="/tehran-icons/"+site.icon+".svg";
      picture.alt="";
      const label=document.createElement("span");
      label.textContent=site.name;
      el.append(picture,label);
      const marker=new Pin({element:el,anchor:site.icon==="milad"?"bottom":"center"})
        .setLngLat([site.lng,site.lat]).addTo(map);
      return {site,el,marker};
    });
    function update(){
      const zoom=map.getZoom();
      for(const {site,el} of pins){
        const width=.76*site.size*Math.max(.6,Math.min(1.6,.8+(zoom-12)*.17));
        el.hidden=zoom<site.min;
        el.style.width=width+"px";
      }
    }
    update();map.on("zoom",update);
    return ()=>{map.off("zoom",update);pins.forEach(p=>p.marker.remove());};
  },[map,Pin]);
  return null;
}
