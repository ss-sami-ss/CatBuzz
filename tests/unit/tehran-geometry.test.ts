import {expect,it} from "vitest";
import {inSettlement,onRoute,route} from "@/app/home/tehran-geometry";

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
