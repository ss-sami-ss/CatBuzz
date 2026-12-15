import {expect,it} from "vitest";
import {citySites,inSettlement,onRoute,route} from "@/app/home/tehran-geometry";

it("follows street segments around corners without crossing a block",()=>{
  const street=route([[1,1],[21,1],[21,11],[11,11]],"road");
  expect(street.length).toBe(40);
  for(let i=0;i<=40;i++){
    const {x,y}=onRoute(street,i);
    if(i<=20) expect(y).toBe(1);
    else if(i<=30)expect(x).toBe(21);
    else expect(y).toBe(11);
  }
});

it("keeps city blocks near urban lanes and excludes the Alborz and open outskirts",()=>{
  expect(inSettlement(51.39,35.73)).toBe(true);
  expect(inSettlement(51.4,35.74)).toBe(true);
  expect(inSettlement(51.42,35.86)).toBe(false);
  expect(inSettlement(51.16,35.84)).toBe(false);
  expect(inSettlement(51.45,36.02)).toBe(false);
});

it("uses the same individual sites in overlapping camera bounds",()=>{
  const large=citySites(51.33,35.71,51.43,35.8);
  const small=citySites(51.36,35.74,51.39,35.78);
  expect(small).toEqual(large.filter(({at:[x,y]})=>x>=51.36&&x<=51.39&&y>=35.74&&y<=35.78));
  for(const kind of [0,1,2])expect(small.some(s=>s.kind===kind)).toBe(true);
  const city=citySites(51,35,52,36);
  expect(city.filter(s=>s.kind===0)).toHaveLength(55540);
  expect(city.filter(s=>s.kind===1)).toHaveLength(6423);
  expect(city.filter(s=>s.kind===2)).toHaveLength(31767);
});
