// Build local terrain from Terrarium z11 and a conservative settlement mask
// from the local OpenStreetMap lane network. No external requests at runtime.
import sharp from "sharp";
import fs from "node:fs";
const w=1280,h=1536,heights=new Int16Array(w*h);
const dir="public/tehran-relief";
fs.mkdirSync(dir,{recursive:true});
for(let i=0;i<5;i++)for(let j=0;j<6;j++){
  const name=(1314+i)+"-"+(803+j)+".png";
  const file=".next/tehran-dem/"+name;
  if(!fs.existsSync(file)){
    const res=await fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/"+name.replace("-","/"));
    if(!res.ok)throw Error(name);
    fs.mkdirSync(".next/tehran-dem",{recursive:true});
    fs.writeFileSync(file,Buffer.from(await res.arrayBuffer()));
  }
  const pixels=await sharp(file).removeAlpha().raw().toBuffer();
  for(let k=0;k<65536;k++)heights[(j*256+(k>>8))*w+i*256+k%256]=pixels[k*3]*256+pixels[k*3+1]-32768;
}
function project(x,y){
  return [Math.floor(((180+x)/360*2048-1314)*256),Math.floor(((1-Math.asinh(Math.tan(y*Math.PI/180))/Math.PI)*1024-803)*256)];
}
const cells=new Uint32Array(w*h);
for(const file of fs.readdirSync("public/tehran-lanes")){
  const lines=JSON.parse(fs.readFileSync("public/tehran-lanes/"+file));
  for(const line of lines)for(const [x,y] of line){
    const [u,v]=project(x,y);
    for(let p=-5;p<=5;p++)for(let q=-5;q<=5;q++)if(p*p+q*q<26)cells[(v+q)*w+u+p]++;
  }
}
const areas=[];
for(let j=35500;j<35880;j+=2){
  let row="";
  for(let i=51100;i<51700;i+=2){
    const [x,y]=project((i+1)/1000,(j+1)/1000),k=y*w+x;
    row+=cells[k]>=10&&heights[k]<1950&&Math.abs(heights[k+w]-heights[k-w])<36?"1":"0";
  }
  areas.push(row);
}
fs.writeFileSync("src/app/home/tehran-urban.json",JSON.stringify(areas));
for(const snow of [false,true]){
  const rgba=Buffer.alloc(w*h*4);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const k=y*w+x,z=heights[k],dx=heights[k+1]-heights[k-1],dy=heights[k+w]-heights[k-w];
    const sun=(55+dx*.86+dy*.55)/Math.hypot(90,dx,dy);
    const slope=Math.hypot(dx,dy);
    const peak=Math.min(1,Math.max(0,(z-(snow?1750:2980)+sun*160)/420));
    const alpha=Math.max(0,Math.min(1,(z-1480)/350+slope/44, x/70,y/65,(w-x)/70,(h-y)/70,1-cells[k]/15));
    const grain=Math.sin(x*432.1+y*21.72)*6;
    for(let c=0;c<3;c++){
      const rock=[39,53,76][c]+sun*95+grain;
      const ice=[106,132,166][c]+sun*135+grain;
      rgba[k*4+c]=Math.max(0,Math.min(255,rock*(1-peak)+ice*peak));
    }
    rgba[k*4+3]=alpha*255;
  }
  await sharp(rgba,{raw:{width:w,height:h,channels:4}}).webp({quality:92}).toFile(dir+(snow?"/snow.webp":"/rock.webp"));
}
// Preserve local relief while flattening the urban plain to keep the
// projected street, marker and traffic coordinates aligned.
for(let i=0;i<5;i++)for(let j=0;j<6;j++){
  const data=Buffer.alloc(65536*3);
  for(let k=0;k<65536;k++){
    const x=i*256+k%256,y=j*256+(k>>8);
    const fade=Math.min(1,x/75,y/75,(w-x-1)/75,(h-y-1)/75);
    const z=Math.round(Math.max(0,heights[y*w+x]-1750)*fade);
    data[3*k]=128+(z>>8);data[3*k+1]=z%256;
  }
  await sharp(data,{raw:{width:256,height:256,channels:3}}).png().toFile(dir+"/"+(1314+i)+"-"+(803+j)+".png");
}
