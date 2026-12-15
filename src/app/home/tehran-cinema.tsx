import {useEffect} from "react";
import type {Map as LibreMap,GeoJSONSource} from "maplibre-gl";
import {district,onRoute,type Route} from "./tehran-geometry";
import {cityLights} from "./tehran-lights";
import styles from "./tehran.module.css";

function traffic(ctx:CanvasRenderingContext2D,paths:Route[],time:number,zoom:number){
  const colors=["#ffcd52","#ffffff","#a9d9e7","#ed7359","#fff5d7"];
  for(const path of paths){
    const main=path.className==="major",small=path.className==="lanes"||path.className==="street";
    const total=Math.max(1,Math.min(6,Math.floor(path.length/(main?70:135))));
    const speed=(main?28:small?8:18)*(.78+path.seed*.5);
    for(let i=0;i<total;i++){
      const d=(time*speed+path.length*(path.seed+i/total))%path.length;
      const {x,y,angle}=onRoute(path,d);
      const scale=Math.min(1.7,Math.max(.62,.93+(zoom-12)*.16))*(small?.55:1);
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
      ctx.globalAlpha=Math.min(1,d/6,(path.length-d)/6);
      ctx.shadowColor="#0e172d";ctx.shadowBlur=2;ctx.shadowOffsetY=1;
      ctx.fillStyle=colors[(i+Math.floor(path.seed*colors.length))%colors.length]!;
      ctx.beginPath();ctx.roundRect(-4,-1.8,8,3.6,1.3);ctx.fill();
      ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.fillStyle="#294051";ctx.fillRect(1,-1.4,1.35,2.8);
      ctx.fillStyle="#ff5134";ctx.fillRect(-4,-1.5,.9,1);ctx.fillRect(-4,.5,.9,1);
      const beam=ctx.createLinearGradient(3,0,15,0);
      beam.addColorStop(0,"#fff4c9bf");beam.addColorStop(.35,"#ffb74960");beam.addColorStop(1,"#ff9b3000");
      for(const side of [-1,1]){
        ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(3,side);ctx.lineTo(15,side-2.4);ctx.lineTo(15,side+2.4);ctx.fill();
        ctx.fillStyle="#fffde1";ctx.shadowColor="#ff991e";ctx.shadowBlur=3;ctx.fillRect(3,side-.55,1.6,1.1);
        ctx.shadowBlur=0;
      }
      ctx.restore();
    }
  }
}

export function TehranCinema({map,season}:{map:LibreMap;season:number}){
  useEffect(()=>{
    const host=map.getContainer();
    const west=50.9765625,east=51.85546875,north=36.17335693522159,south=35.31736632923787;
    map.addSource("relief",{type:"image",url:"/tehran-relief/"+(season===3?"snow":"rock")+".webp",
      coordinates:[[west,north],[east,north],[east,south],[west,south]]});
    map.addLayer({id:"ridges",type:"raster",source:"relief"},"gardens");
    map.addSource("heights",{type:"raster-dem",tiles:[location.origin+"/tehran-relief/{x}-{y}.png"],
      tileSize:256,minzoom:11,maxzoom:11,encoding:"terrarium",bounds:[west+.0001,south+.0001,east-.0001,north-.0001]});
    map.setTerrain({source:"heights",exaggeration:1.35});
    const canvas=document.createElement("canvas");
    canvas.className=styles.traffic!;
    canvas.setAttribute("aria-hidden","true");
    const ctx=canvas.getContext("2d")!;
    const surface=canvas.cloneNode() as HTMLCanvasElement;
    map.getCanvasContainer().append(surface,canvas);
    const detail=surface.getContext("2d")!;
    const lights=cityLights(map,season,detail);
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let cars:Route[]=[],frame=0,last=0,visible=false,invalid=true;
    const source="city-blocks";
    map.addSource(source,{type:"geojson",data:{type:"FeatureCollection",features:[]},tolerance:0});
    map.addLayer({id:"city-shade",source,type:"fill",paint:{"fill-color":"#213742","fill-opacity":.27,"fill-translate":[4,5]}},"street-edge");
    map.addLayer({id:"city-roofs",source,type:"fill-extrusion",paint:{
      "fill-extrusion-height":["get","height"],"fill-extrusion-color":["get","color"],
      "fill-extrusion-vertical-gradient":true,"fill-extrusion-opacity":.98
    }});
    function draw(now:number){
      frame=0;
      if(!visible||map.isMoving()||reduced.matches||!cars.length)return;
      if(now-last>=32){
        ctx.clearRect(0,0,canvas.width,canvas.height);
        traffic(ctx,cars,now/1000,map.getZoom());last=now;
      }
      frame=requestAnimationFrame(draw);
    }
    function pause(){
      cancelAnimationFrame(frame);frame=0;ctx.clearRect(0,0,canvas.width,canvas.height);
    }
    function resume(){pause();draw(performance.now());}
    function changed(){invalid=true;pause();lights.paint();}
    function rebuild(){
      if(!invalid||!visible||map.isMoving()||!map.getSource(source))return;
      invalid=false;
      const scale=Math.min(2,window.devicePixelRatio);
      canvas.width=Math.round(host.clientWidth*scale);canvas.height=Math.round(host.clientHeight*scale);
      ctx.setTransform(scale,0,0,scale,0,0);
      const scene=district(map,season);
      surface.width=canvas.width;surface.height=canvas.height;
      detail.setTransform(scale,0,0,scale,0,0);
      lights.prepare(scene);
      lights.paint();
      cars=scene.cars;
      canvas.dataset.zoom=String(Math.round(map.getZoom()));
      canvas.dataset.routes=String(cars.length);
      canvas.dataset.buildings=String(scene.sites.filter(s=>s.kind===0).length);
      canvas.dataset.parkTrees=String(scene.sites.filter(s=>s.kind===2).length);
      map.getSource<GeoJSONSource>(source)?.setData({type:"FeatureCollection",features:scene.blocks});
      resume();
    }
    const observer=new IntersectionObserver(([entry])=>{
      visible=!!entry?.isIntersecting;
      if(visible){rebuild();resume();}else pause();
    });
    observer.observe(host);
    const data=(e:{sourceId?:string})=>{if(e.sourceId==="lanes"||e.sourceId==="tehran")invalid=true;};
    map.on("sourcedata",data);
    map.on("idle",rebuild);map.on("move",changed);map.on("resize",changed);
    reduced.addEventListener("change",resume);
    return ()=>{
      reduced.removeEventListener("change",resume);
      observer.disconnect();pause();canvas.remove();surface.remove();
      map.off("sourcedata",data);map.off("idle",rebuild);map.off("move",changed);map.off("resize",changed);
      if(map.getSource("heights")){map.setTerrain(null);map.removeSource("heights");}
      if(map.getLayer("ridges"))map.removeLayer("ridges");
      if(map.getSource("relief"))map.removeSource("relief");
      if(map.getLayer("city-roofs"))map.removeLayer("city-roofs");
      if(map.getLayer("city-shade"))map.removeLayer("city-shade");
      if(map.getSource(source))map.removeSource(source);
    };
  },[map,season]);
  return null;
}
