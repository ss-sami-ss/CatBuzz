import type {Map as LibreMap} from "maplibre-gl";
import type {Feature,Polygon,Position} from "geojson";

import layout from "./tehran-layout.json";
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

// The camera only selects rows of a fixed city plan. Codes pack the column
// and kind (building, street tree, park tree) into one integer per site.
export function citySites(west:number,south:number,east:number,north:number){
  const sites:{at:XY;seed:number;kind:number}[]=[];
  const first=Math.max(0,Math.floor((south-35.5)*4000));
  const last=Math.min(layout.length-1,Math.ceil((north-35.5)*4000));
  for(let row=first;row<=last;row++){
    const lat=35.5+row/4000;
    if(lat<south||lat>north)continue;
    for(const code of layout[row]!){
      const col=Math.floor(code/3),lng=51.1+col/5000;
      if(lng<west)continue;
      if(lng>east)break;
      sites.push({at:[lng,lat],seed:hash(col+row*3000),kind:code%3});
    }
  }
  return sites;
}

export function district(map:LibreMap,season:number){
  const zoom=map.getZoom(),host=map.getContainer();
  const width=host.clientWidth,height=host.clientHeight;
  const paths:Route[]=[];
  const layers=["major","road","street","lanes"].filter(l=>map.getLayer(l));
  const features=map.queryRenderedFeatures({layers});
  for(const feature of features){
    const g=feature.geometry;
    const id=feature.layer.id;
    const lines=g.type==="LineString"?[g.coordinates]:g.type==="MultiLineString"?g.coordinates:[];
    for(const line of lines){
      if(line.length<2)continue;
      const points:XY[]=line.map(p=>{
        const {x,y}=map.project([p[0]!,p[1]!]);
        return [x,y];
      });
      const path=route(points,id);
      if(path.length>28 && points.some(([x,y])=>x>=0&&x<width&&y>=0&&y<height))paths.push(path);

    }
  }
  const bounds=map.getBounds();
  const sites=citySites(bounds.getWest()-.001,bounds.getSouth()-.001,bounds.getEast()+.001,bounds.getNorth()+.001);
  const blocks:Feature<Polygon>[]=[];
  // At city scale the same sites are drawn by the sprite pass alone.
  if(zoom>=13){
    const palette=[
      ["#fdf5d9","#c9ccc1","#efdfbf","#dde3d9","#f4e7d2"],
      ["#f5e4c7","#d2c4ac","#fff1de","#c1d4cb","#f3d7b2"],
      ["#f6d9ae","#efdbc0","#dc996c","#d2c8ab","#fff2cb"],
      ["#d1e1ed","#b1c2d4","#eef5ff","#9baabd","#d7ddea"]
    ][season]!;
    for(const {at:[x,y],seed,kind} of sites){
      if(kind!==0)continue;
      const dx=.000085+.00007*seed,dy=.00007+.000052*hash(seed);
      const ring:Position[]=[];
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const)
        ring.push([x+dx*u+dy*v*.095,y+dy*v-dx*u*.085]);
      ring.push(ring[0]!);
      blocks.push({type:"Feature",geometry:{type:"Polygon",coordinates:[ring]},
        properties:{height:8+seed*16,color:palette[Math.floor(seed*palette.length)]}});
    }
  }
  return {sites,blocks,paths,cars:streetCars(paths,zoom,width,height)};
}

function streetCars(paths:Route[],zoom:number,width:number,height:number){
  const cars:Route[]=[];
  const count=Math.max(1,Math.min(2,width*height/450000));
  for(const [kind,total] of [["major",16],["road",9],["street",2],["lanes",1]] as const){
    if((kind==="street"&&zoom<13)||(kind==="lanes"&&zoom<15))continue;
    const choices=paths.filter(p=>p.className===kind).sort((a,b)=>b.length*(1+b.seed)-a.length*(1+a.seed));
    cars.push(...choices.slice(0,Math.round(total*count)));
  }
  return cars;
}
