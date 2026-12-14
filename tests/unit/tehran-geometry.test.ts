import {expect,it} from "vitest";
import {onRoute,route} from "@/app/home/tehran-geometry";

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
