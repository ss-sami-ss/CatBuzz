// Rasterise local geographic features once, independently of the screen camera.
// Each cell is 0.0002 degrees east by 0.00025 north (about 18 by 28 metres).
import fs from "node:fs";
const urban=JSON.parse(fs.readFileSync("src/app/home/tehran-urban.json"));
const {features}=JSON.parse(fs.readFileSync("public/tehran.geojson"));
const w=3000,h=1520;
const mask=new Uint8Array(w*h);
const project=([x,y])=>[(x-51.1)*5000,(y-35.5)*4000];
function fill(rings,kind){
  const lines=rings.map(r=>r.map(project));
  const ys=lines[0].map(p=>p[1]);
  for(let y=Math.max(0,Math.ceil(Math.min(...ys)));y<=Math.min(h-1,Math.max(...ys));y++){
    const hits=[];
    for(const line of lines)for(let i=1;i<line.length;i++){
      const [a,b]=line[i-1],[c,d]=line[i];
      if((b>y)!==(d>y))hits.push(a+(y-b)*(c-a)/(d-b));
    }
    hits.sort((a,b)=>a-b);
    for(let i=0;i<hits.length;i+=2)
      for(let x=Math.max(0,Math.ceil(hits[i]));x<Math.min(w,hits[i+1]);x++)mask[y*w+x]=kind;
  }
}
function road(line,r){
  let [a,b]=project(line[0]);
  for(let i=1;i<line.length;i++){
    const [c,d]=project(line[i]);
    const len=Math.max(1,Math.ceil(Math.hypot(c-a,d-b)*2));
    for(let j=0;j<=len;j++){
      const x=Math.round(a+(c-a)*j/len),y=Math.round(b+(d-b)*j/len);
      for(let v=y-r;v<=y+r;v++)for(let u=x-r;u<=x+r;u++)
        if(u>=0&&u<w&&v>=0&&v<h)mask[v*w+u]=2;
    }
    a=c;b=d;
  }
}
for(const f of features)if(f.properties.kind==="park")for(const rings of f.geometry.coordinates)fill(rings,1);
for(const f of features){
  const k=f.properties.kind;
  if(k==="water")for(const rings of f.geometry.coordinates)fill(rings,2);
  if(f.geometry.type==="MultiLineString")for(const line of f.geometry.coordinates)road(line,k==="major"?2:k==="road"?1:0);
}
for(const file of fs.readdirSync("public/tehran-lanes"))
  for(const line of JSON.parse(fs.readFileSync("public/tehran-lanes/"+file)))road(line,0);
let buildings=0,trees=0,park=0,eligible=0;
const rows=[];
for(let y=0;y<h;y++){
  const row=[];
  for(let x=0;x<w;x++){
    const value=mask[y*w+x];
    if(value===2)continue;
    const seed=(Math.imul(x,73856093)^Math.imul(y,19349663))>>>0;
    if(value===1){
      if(seed%3===0){row.push(x*3+2);park++;}
    }else if(x%3===1&&y%2===1&&urban[Math.floor(y/8)]?.[Math.floor(x/10)]==="1"){
      if(seed%100<26){
        eligible++;
        if(seed%3===0){row.push(x*3+1);trees++;}
      }else{row.push(x*3);buildings++;}
    }
  }
  rows.push(row);
}
fs.writeFileSync("src/app/home/tehran-layout.json",JSON.stringify(rows));
console.log({buildings,trees,park,eligible});
