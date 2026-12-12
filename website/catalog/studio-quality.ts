/** Bound offscreen pixel cost; CSS and input coordinates never change. */
export function studioRenderSize(w:number,h:number,quality:number,mobile:boolean,adaptive=1){
  const cap=quality===1?900000:quality===2?4200000:mobile?1300000:3200000;
  const factor=Math.min(1,Math.sqrt(cap/Math.max(1,w*h)),quality===1?.8:quality===0?adaptive:1);
  return [Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor))] as const;
}
export function createQualityGovernor(){
  let slow=0,fast=0,scale=1;
  return {get scale(){return scale;},sample(ms:number){
    if(!Number.isFinite(ms)||ms<0||ms>120){slow=fast=0;return false;}
    if(ms>24){slow++;fast=0;}else if(ms<18){fast++;slow=0;}else{slow=fast=0;}
    const previous=scale;
    if(slow>=18){scale=Math.max(.55,scale*.86);slow=0;}
    if(fast>=180){scale=Math.min(1,scale+.08);fast=0;}
    return scale!==previous;
  },reset(){slow=fast=0;scale=1;}};
}
