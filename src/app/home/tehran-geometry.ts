import type {Map as LibreMap} from "maplibre-gl";
import type {Feature,Polygon,Position} from "geojson";

import urban from "./tehran-urban.json";

export function inSettlement(lng:number,lat:number){
  return urban[Math.floor((lat*1000-35500)/2)]?.[Math.floor((lng*1000-51100)/2)]==="1";
}
type XY=[number,number];
export type Route={points:XY[];lengths:number[];length:number;className:string;seed:number};
export function route(points:XY[],className:string):Route{
  let length=0;
  const lengths=points.map(([x,y],i)=>{
    if(i){const p=points[i-1]!; length+=Math.hypot(x-p[0],y-p[1]);}
    return length;
  });
  return {points,lengths,length,className,seed:hash(points[0]![0]*31+points[0]![1])};
}
export function onRoute(path:Route,d:number){
  let index=1;
  while(index<path.lengths.length-1 && path.lengths[index]!<d)index++;
  const a=path.points[index-1]!,b=path.points[index]!;
  const s=path.lengths[index-1]!;
  const fraction=Math.min(1,Math.max(0,(d-s)/(path.lengths[index]!-s||1)));
  return {x:a[0]+(b[0]-a[0])*fraction,y:a[1]+(b[1]-a[1])*fraction,angle:Math.atan2(b[1]-a[1],b[0]-a[0])};
}
function hash(n:number){
  const v=Math.sin(n*12.9898)*43758.5453;
  return v-Math.floor(v);
}

// Sample the rendered streets on the same projection as MapLibre. Keep synthetic
// footprints away from streets, water and parks, including dynamically loaded lanes.
export function district(map:LibreMap,season:number){
  const zoom=map.getZoom(),host=map.getContainer();
  const width=host.clientWidth,height=host.clientHeight;
  const mask=document.createElement("canvas");
  mask.width=width;mask.height=height;
  const pen=mask.getContext("2d",{willReadFrequently:true})!;
  const paths:Route[]=[];
  const layers=["major","road","street","lanes","gardens","lake"].filter(l=>map.getLayer(l));
  const features=map.queryRenderedFeatures({layers});
  for(const feature of features){
    const g=feature.geometry;
    const id=feature.layer.id;
    const road=g.type==="LineString"||g.type==="MultiLineString";
    const lines=g.type==="LineString"?[g.coordinates]:g.type==="MultiLineString"||g.type==="Polygon"?g.coordinates:
      g.type==="MultiPolygon"?g.coordinates.flat():[];
    for(const line of lines){
      if(line.length<2)continue;
      const points:XY[]=line.map(p=>{
        const {x,y}=map.project([p[0]!,p[1]!]);
        return [x,y];
      });
      pen.beginPath();
      for(const [x,y] of points)pen.lineTo(x,y);
      if(road){
        pen.lineWidth=(id==="major"?14:id==="road"?10:6)*(zoom<13?Math.max(.25,1+(zoom-13)*.205):Math.min(2.7,1+(zoom-13)*.55));
        pen.lineCap="round";pen.lineJoin="round";pen.stroke();
        const path=route(points,id);
        if(path.length>28 && points.some(([x,y])=>x>=0&&x<width&&y>=0&&y<height))paths.push(path);
      }else pen.fill();
    }
  }
  const shrubs:{at:XY;seed:number}[]=[];
  const blocks:Feature<Polygon>[]=[];
  if(zoom>=10 && width && height){
    const pixels=pen.getImageData(0,0,width,height).data;
    const step=360/(512*2**Math.floor(zoom))*(zoom<12?6:10.5);
    const bounds=map.getBounds();
    const rows=height*width/110;
    const palette=[
      ["#fdf5d9","#c9ccc1","#efdfbf","#dde3d9","#f4e7d2"],
      ["#f5e4c7","#d2c4ac","#fff1de","#c1d4cb","#f3d7b2"],
      ["#f6d9ae","#efdbc0","#dc996c","#d2c8ab","#fff2cb"],
      ["#d1e1ed","#b1c2d4","#eef5ff","#9baabd","#d7ddea"]
    ][season]!;
    const max=Math.min(4200,Math.round(rows*.68));
    const latStep=step*.81;
    const w=Math.floor(bounds.getWest()/step),e=Math.ceil(bounds.getEast()/step);
    const n=Math.ceil(bounds.getNorth()/latStep),s=Math.floor(bounds.getSouth()/latStep);
    const stride=Math.max(1,Math.ceil(Math.sqrt((n-s)*(e-w)/60000)));
    const candidates:Feature<Polygon>[]=[];
    for(let i=w;i<=e;i+=stride)for(let j=s;j<=n;j+=stride){
      const seed=hash(i*77+j*137);
      if(seed<.06)continue;
      const x=i*step,y=j*latStep;
      if(!inSettlement(x,y))continue;
      const p=map.project([x,y]);
      const px=Math.round(p.x),py=Math.round(p.y);
      if(px<3||py<3||px>=width-3||py>=height-3)continue;
      const dx=step*(.18+.21*hash(i+j)),dy=latStep*(.19+.2*hash(i-j));
      let clear=true;
      const ring:Position[]=[];
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const){
        const lng=x+dx*u+dy*v*.095,lat=y+dy*v-dx*u*.085;
        const point=map.project([lng,lat]);
        if(pixels[(Math.round(point.y)*width+Math.round(point.x))*4+3]){clear=false;break;}
        ring.push([lng,lat]);
      }
      if(pixels[(py*width+px)*4+3])continue;
      if(!clear){
        if(shrubs.length<1800)shrubs.push({at:[x,y],seed});
        continue;
      }
      ring.push(ring[0]!);
      const elevation=Math.min(140,step*88000*(0.25+.54*hash(i*5+j*2)+(seed>.976?.54:0)));
      candidates.push({type:"Feature",geometry:{type:"Polygon",coordinates:[ring]},
        properties:{height:elevation,color:palette[Math.floor(hash(i+3*j)*palette.length)],seed}});
    }
    candidates.sort((a,b)=>b.properties!.seed-a.properties!.seed);
    blocks.push(...candidates.slice(0,max));
  }
  const cars:Route[]=[];
  const count=Math.max(1,Math.min(2,width*height/450000));
  for(const [kind,total] of [["major",16],["road",9],["street",2],["lanes",1]] as const){
    if((kind==="street"&&zoom<13)||(kind==="lanes"&&zoom<15))continue;
    const choices=paths.filter(p=>p.className===kind).sort((a,b)=>b.length*(1+b.seed)-a.length*(1+a.seed));
    cars.push(...choices.slice(0,Math.round(total*count)));
  }
  return {cars,blocks,paths,shrubs};
}
