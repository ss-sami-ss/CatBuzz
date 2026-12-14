import type {Map as LibreMap} from "maplibre-gl";
import {onRoute,type district} from "./tehran-geometry";

// Paint a small reusable atlas once per season. The feet of each sprite are
// projected from geographic coordinates, so the city follows the camera.
function sprite(index:number,season:number){
  const canvas=document.createElement("canvas");
  canvas.width=96;canvas.height=128;
  const c=canvas.getContext("2d")!;
  c.scale(4,4);c.translate(12,24);
  let seed=index+1;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function glow(x:number,y:number,r:number){
    const light=c.createRadialGradient(x,y,0,x,y,r);
    light.addColorStop(0,"#fffddf");light.addColorStop(.11,"#ffca66ef");
    light.addColorStop(.38,"#ff8e235a");light.addColorStop(1,"#ff6c1500");
    c.fillStyle=light;c.fillRect(x-r,y-r,r*2,r*2);
  }
  if(!index){glow(0,0,7);glow(0,0,3);return canvas;}
  c.fillStyle="#12193382";c.beginPath();c.ellipse(1,0,8,3,.23,0,7);c.fill();
  if(index<=12){
    const gold=season===2&&index%3===0;
    for(let k=0;k<170;k++){
      const t=rand()*6.283,r=Math.sqrt(rand());
      const x=Math.cos(t)*r*5,y=Math.sin(t)*r*7-6;
      c.fillStyle=(gold?["#62331c","#8a4b16","#bf7424","#f9b641"]:["#102630","#13372f","#29503a","#537346"])[Math.max(0,Math.min(3,Math.floor(rand()*2-(x+y+6)*.29)))]!;
      if(season===3&&y< -3&&rand()<(.48-y*.036))c.fillStyle=(x<0?"#fffaff":"#cbdaf3");
      c.beginPath();c.arc(x,y,.4+rand()*.96,0,7);c.fill();
    }
    if(season===3){
      for(let i=0;i<22;i++){
        const y=-12+rand()*10,x=(rand()-.5)*7;
        c.fillStyle="#f8fcff";c.fillRect(x,y,.9,.55);
      }
    }
    if(index%2)glow(-3,-1,4);
    return canvas;
  }
  const h=5+Math.floor(rand()*4)*2.6,w=7+rand()*5;
  c.transform(1,-.12,.07,1,-w/2,0);
  const base=rand();
  c.fillStyle=base<.36?"#b89e8d":base<.7?"#9c9ca5":"#bcb6b0";
  c.fillRect(0,-h,w,h);
  c.save();c.translate(w,0);c.transform(1,-.8,0,1,0,0);
  c.fillStyle="#424860";c.fillRect(0,-h,4,h);
  c.fillStyle="#252e4c";for(let y=-h+1;y<-1;y+=2.6)c.fillRect(1,y,2,1.5);
  c.restore();
  c.save();c.translate(0,-h);c.transform(1,0,-1.25,1,0,0);
  c.fillStyle=season===3?"#ebedf8":"#ded7cf";c.fillRect(0,-3.2,w,3.2);
  c.fillStyle=season===3?"#dce7ff":"#afb1c1";c.fillRect(.45,-2.85,w-.9,2.5);
  c.fillStyle="#696b80";c.fillRect(2,-2,3,1.3);
  c.fillStyle="#faf3e7";c.fillRect(2,-2.6,3,1);
  c.restore();
  for(let y=-h+1;y<-.9;y+=2.6){
    c.fillStyle="#f5eee36b";c.fillRect(0,y-.65,w,.33);
    for(let x=.8;x<w-1;x+=2.3){
      const lit=rand()<.33;
      c.fillStyle=lit?"#fffbd3":"#424759";c.fillRect(x,y,1.18,1.56);
      if(lit)glow(x+.55,y+.8,3.1);
    }
  }
  if(index%3===0)glow(1,0,4);
  return canvas;
}

export function cityLights(map:LibreMap,season:number,ctx:CanvasRenderingContext2D){
  const atlas=Array.from({length:48},(_,i)=>sprite(i,season));
  const points:{at:[number,number];icon:number;size:number}[]=[];
  let zoom=0;
  function prepare(scene:ReturnType<typeof district>){
    points.length=0;
    zoom=map.getZoom();
    for(const b of scene.blocks){
      const ring=b.geometry.coordinates[0]!,a=ring[0]!,d=ring[2]!;
      const seed=b.properties!.seed as number;
      const at:[number,number]=[(a[0]!+d[0]!)/2,(a[1]!+d[1]!)/2];
      const tree=seed*313%1>.74;
      points.push({at,icon:tree?1+Math.floor(seed*231)%12:13+Math.floor(seed*351)%35,size:(tree?.92:1)*(1.02+(seed*137%1)*.48)});
    }
    for(const {at,seed} of scene.shrubs)points.push({at,icon:1+Math.floor(seed*12),size:.57+seed*.42});
    points.sort((a,b)=>b.at[1]-a.at[1]);
    const bins=new Set<string>();
    for(const path of scene.paths){
      if(path.className!=="major"&&path.className!=="road")continue;
      const main=path.className==="major";
      const step=main?17:31;
      for(let d=step*.45;d<path.length;d+=step){
        const {x,y,angle}=onRoute(path,d);
        if(x<0||y<0||x>map.getContainer().clientWidth||y>map.getContainer().clientHeight)continue;
        const key=Math.round(x/15)+":"+Math.round(y/15);
        if(bins.has(key))continue;
        bins.add(key);
        const offset=(.53+y/map.getContainer().clientHeight*.86)*(main?6.5:4)*Math.min(2.7,Math.max(.65,1+(zoom-13)*.55));
        points.push({at:map.unproject([x-Math.sin(angle)*offset,y+Math.cos(angle)*offset]).toArray(),icon:0,size:main?1:.68});
      }
    }
  }
  function paint(){
    const {clientWidth:w,clientHeight:h}=map.getContainer();
    ctx.clearRect(0,0,w,h);
    const ratio=Math.min(2,2**(map.getZoom()-zoom))*Math.max(.24,Math.min(1,2**((zoom-12)*.86)));
    for(const item of points){
      const {x,y}=map.project(item.at);
      if(x< -25||y< -16||x>w+25||y>h+36)continue;
      const s=item.size*ratio*(.54+y/h*.91);
      ctx.drawImage(atlas[item.icon]!,x-12*s,y-24*s,24*s,32*s);
    }
    const haze=ctx.createLinearGradient(0,0,0,h);
    haze.addColorStop(0,"#7392d238");haze.addColorStop(.32,"#8799d200");haze.addColorStop(1,"#10183712");
    ctx.fillStyle=haze;ctx.fillRect(0,0,w,h);
  }
  return {paint,prepare};
}
