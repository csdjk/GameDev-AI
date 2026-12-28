import { Plane, Raycaster, Vector2, Vector3, Vector4, type Camera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bindSubjectDrag } from "./subject-drag.ts";

export type FieldHost = {
  camera?: Camera;
  canvas?: HTMLCanvasElement;
  orbit?: OrbitControls;
  requestDraw?(): void;
};

// xy are coordinates on a subject plane, z is age in simulation seconds,
// w is the release envelope. Use simulation time so a paused strike can
// be examined from another camera angle and restored from a share link.
export function fieldInput(host: FieldHost, project: (world:Vector3, local:Vector2, screen:Vector2)=>boolean,
    z:number, lifetime:number, period=0) {
  const field=new Vector4(0,0,0,0);
  const ray=new Raycaster(), plane=new Plane(new Vector3(0,0,1),-z);
  const world=new Vector3(), local=new Vector2(), previous=new Vector4();
  let held=false, last=0, moved=false;
  const locate=(p:Vector2)=>{
    ray.setFromCamera(p,host.camera!);
    return !!ray.ray.intersectPlane(plane,world) && project(world,local,p);
  };
  function change(p:Vector2) {
    if (!locate(p)) return;
    if (!held || field.x!==local.x || field.y!==local.y) {
      field.set(local.x,local.y,.085,1);
      moved=true;
      host.requestDraw?.();
    }
  }
  const unbind=host.canvas && host.camera && bindSubjectDrag(host.canvas,{
    hit:locate,
    begin(p) {
      previous.copy(field);
      change(p);
      held=true;
    },
    move:change,
    end(cancelled) {
      held=false;
      if (cancelled) field.copy(previous);
      host.requestDraw?.();
    },
  },host.orbit);
  function advance(now:number) {
    const delta=now>=last ? now-last : period ? Math.max(0,now+period-last) : 0;
    last=now;
    if (field.w>0 && !held && !moved) {
      field.z+=delta;
      const u=Math.min(1,Math.max(0,(field.z/lifetime-.28)/.72));
      field.w=(1-u)*(1-u)*(1+2*u);
    }
    moved=false;
  }
  const state={
    interactionState:{
      snapshot:()=>field.w>0 ? field.toArray().map(n=>+n.toFixed(7)).join(",") : "",
      restore(value:string) {
        const a=value.split(",").map(Number);
        if (a.length!==4 || !a.every(Number.isFinite) || Math.max(Math.abs(a[0]),Math.abs(a[1]))>2 ||
            a[2]<0 || a[2]>lifetime || a[3]<0 || a[3]>1) return;
        field.fromArray(a);
        moved=true;
      },
    },
    resetInteraction() {
      const saved=field.clone();
      field.set(0,0,0,0);
      held=false;
      return ()=>{field.copy(saved);moved=true;host.requestDraw?.();};
    },
  };
  return {
    field, advance, state,
    // Include a click that began and ended between consecutive frames.
    get pressed(){return held || moved;},
    dispose(){unbind?.();},
  };
}

// Elemental layers share the same set of uniforms. Attach the pointer once
// to the whole sequence, including its impact, sparks and floor projection.
export function interactiveSequence<D extends {update(seconds:number):void;dispose():void}>(
    demo:D, uniforms: Record<string,{value:unknown}>, input:ReturnType<typeof fieldInput>) {
  uniforms.contactPoint={value:input.field};
  return {
    ...demo, ...input.state,
    update(time:number){input.advance(time);demo.update(time);},
    dispose(){input.dispose();demo.dispose();},
  };
}
