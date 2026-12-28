import * as T from "three";
import { bindSubjectDrag } from "../rendering/subject-drag";
import type { UnityBehaviorContext } from "./behaviors/types";
import type { Edit } from "./material-inputs";
import { journalSpreads } from "./journal-print";

const last = journalSpreads - 1;
const turnTime = 1.9, dwell = .95, interval = turnTime + dwell;
const ease = (t:number) => .5 - .5*Math.cos(Math.PI*t);
const inverse = (t:number) => Math.acos(1-2*t)/Math.PI;

// Position is measured in turns, from zero at the opening spread to last at
// the end. The two poses (i, 180°) and (i+1, 0°) meet on the same spread.
export function journalTurn(ctx:UnityBehaviorContext, angle:Edit, draw:(index:number,angle:number)=>void,
    changed:(before?:number[],spreadChanged?:boolean)=>void) {
  const { camera,element,scene }=ctx;
  const ray=new T.Raycaster(), base=new T.Plane(new T.Vector3(0,1,0),-.98);
  const spine=new T.Vector3(0,1.02,0), point=new T.Vector3(), normal=new T.Vector3();
  const leaf=new T.Plane(), origin=new T.Vector2(), across=new T.Vector2();
  const clock=()=>Number(scene.userData.unityTime || 0);
  const spread:Edit={
    label:"_PageSpread", value:1, min:1, max:journalSpreads, integer:true, step:1,
    set(value) { this.value=value; },
    input(value) { edit(Math.min(value-1,last-1),value===journalSpreads ? 180 : 0); },
  };
  const pose=[angle,spread];
  // A fully turned leaf is the left page of the following spread. Keep
  // that leaf selected while the angle slider is scrubbed back from 180°.
  const index=()=>T.MathUtils.clamp(spread.value-1-Number(angle.value===180),0,last-1);
  const position=()=>index()+angle.value/180;
  angle.input=value=>edit(index(),value);
  let active=false, side=1, direction=1, before:number[]=[];
  let start=0, movingLeaf=0, movement=0, velocity=0, sample=0;
  let anchor=0, phase=inverse(angle.value/180)*turnTime;
  let settle: { start:number; duration:number; from:number; target:number } | undefined;

  function sync() {
    anchor=clock();
    const t=direction>0 ? position() : last-position();
    const whole=Math.floor(t);
    phase=((direction>0 ? 0 : last)+whole)*interval+inverse(t-whole)*turnTime;
    settle=undefined;
  }
  function set(spreadNumber:number, value:number, previous?:number[]) {
    const spreadChanged=spread.value!==spreadNumber;
    if (angle.value===value && !spreadChanged) return;
    spread.value=spreadNumber;
    angle.set(value);
    changed(previous,spreadChanged);
    ctx.requestDraw?.();
  }
  function edit(sheet:number, degrees:number) {
    direction=sheet===last-1 && degrees===180 ? -1 : 1;
    set(sheet+1+Number(degrees===180),degrees,pose.map(field=>field.value));
    sync();
  }
  function show(value:number) {
    const sheet=Math.min(last-1,Math.floor(value));
    const ticks=1/angle.step;
    const degrees=T.MathUtils.clamp(Math.round((value-sheet)*180*ticks)/ticks,0,180);
    set(sheet+1+Number(degrees===180),degrees);
  }
  const unbind=bindSubjectDrag(element,{
    hit(p) {
      ray.setFromCamera(p,camera);
      const a=T.MathUtils.degToRad(angle.value);
      leaf.setFromNormalAndCoplanarPoint(normal.set(-Math.sin(a),Math.cos(a),0),spine);
      if (ray.ray.intersectPlane(leaf,point) && Math.abs(point.z)<7) {
        const distance=point.x*Math.cos(a)+(point.y-spine.y)*Math.sin(a);
        if (distance>=0 && distance<=10.5) {
          side=angle.value<90 ? 1 : -1;
          return true;
        }
      }
      if (!ray.ray.intersectPlane(base,point) || Math.abs(point.x)>10.14 || Math.abs(point.z)>7) return false;
      side=point.x>0 ? 1 : -1;
      return true;
    },
    begin(p) {
      origin.copy(p);
      point.set(-10,1,0).project(camera);
      across.set(-point.x,-point.y);
      point.set(10,1,0).project(camera);
      across.x+=point.x; across.y+=point.y;
      across.divideScalar(Math.max(.05,across.lengthSq()));
      before=pose.map(field=>field.value);
      start=position();
      movingLeaf=side>0 ? Math.floor(start) : Math.ceil(start)-1;
      movement=velocity=0;
      sample=performance.now();
      active=true;
    },
    move(p) {
      const dx=origin.x-p.x,dy=origin.y-p.y;
      movement=Math.max(movement,Math.hypot(dx*element.clientWidth,dy*element.clientHeight)*.5);
      if (movement<3 || movingLeaf<0 || movingLeaf>=last) return;
      const pos=Math.cos(Math.PI*(start-movingLeaf))-2*(dx*across.x+dy*across.y);
      const next=movingLeaf+Math.acos(T.MathUtils.clamp(pos,-1,1))/Math.PI;
      if (Math.abs(next-position())>.0005) {
        const at=performance.now();
        velocity=(next-position())/Math.max(.016,(at-sample)*.001);
        sample=at;
        show(next);
      }
    },
    end(cancelled) {
      active=false;
      if (cancelled) { set(before[1],before[0]); sync(); return; }
      const click=movement<3;
      const flick=performance.now()-sample<95 && Math.abs(velocity)>.58;
      const from=position();
      let target=click ? movingLeaf+Number(side>0) : flick
        ? movingLeaf+Number(velocity>0) : Math.round(from);
      // Consecutive taps may arrive before the preceding leaf has landed.
      if (click && settle && side*(settle.target-start)>0) target=settle.target+side;
      target=T.MathUtils.clamp(target,0,last);
      if (scene.userData.studioPaused) {
        if (click) show(target);
        if (position()!==start) {
          direction=Math.sign(position()-start);
          changed(before);
        }
        sync();
        return;
      }
      direction=Math.sign(target-from)||direction;
      const duration=.18+.72*Math.abs(from-target);
      settle={start:clock(),duration,from,target};
      phase=(direction>0 ? target : 2*last-target)*interval;
      anchor=settle.start+duration+1.65;
    },
  },ctx.orbit);
  return {
    pose,spread,sync,dispose:unbind,
    draw() { draw(index(),angle.value); },
    advance(time:number) {
      if (active) return;
      if (settle) {
        const t=(time-settle.start)/settle.duration;
        if (t<1) {
          show(T.MathUtils.lerp(settle.from,settle.target,ease(t)));
          return;
        }
        settle=undefined;
      }
      // Read each spread before lifting the next leaf. Reverse only at an end.
      const elapsed=(phase+Math.max(0,time-anchor))%(2*last*interval);
      const step=Math.floor(elapsed/interval);
      const offset=ease(Math.min(1,(elapsed-step*interval)/turnTime));
      direction=step<last ? 1 : -1;
      show(step<last ? step+offset : 2*last-step-offset);
    },
  };
}
