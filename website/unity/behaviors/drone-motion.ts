import * as T from "three";
import { bindSubjectDrag } from "../../rendering/subject-drag";
import type { Drone } from "../motion-drone";
import type { UnityBehaviorContext } from "./types";

// The shared camera's depth capture excludes the studio floor and sky.
// Test the actual silhouette so gaps between the fan blades stay open.
export const shutterPass = /* glsl */ `
  vec3 color = texture2D(tOriginal,uv).rgb;
  if (blurAmount <= 0.) return color;
  if (length(shutter*viewport)>.5 && all(greaterThanEqual(uv, sweepMin)) && all(lessThanEqual(uv,sweepMax))) {
    bool onBody = texture2D(tDepth,uv).r < 1.;
    vec3 sum=vec3(0.);
    float weights=0.;
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    for(int i=0;i<20;i++){
      float phase=(float(i)+jitter)/20.;
      float weight=1.-.82*phase;
      vec2 sampleUV=uv+shutter*phase;
      vec3 c=(onBody || texture2D(tDepth,sampleUV).r < 1.) ? texture2D(tOriginal,sampleUV).rgb : color;
      sum += c*c*weight;
      weights += weight;
    }
    color = mix(color,sqrt(sum/weights),min(.95,blurAmount*1.08));
  }
  if (historyWeight<=0.) return color;
  return mix(color,sampleInput(uv),historyWeight);
`;

export function droneMotion(ctx: UnityBehaviorContext, drone: Drone, amount: T.IUniform<number>) {
  const { body, rotors } = drone;
  const shutter = { value: new T.Vector2() }, historyWeight = { value: 0 };
  const sweepMin = { value: new T.Vector2() }, sweepMax = { value: new T.Vector2() };
  const corner = new T.Vector3(), projected = new T.Vector2();
  // Reject the empty area before the more expensive per-sample depth test.
  // The duct rims enclose the blades at every rotor angle.
  const bounds = new T.Box3();
  for (const part of body.children) {
    if (!(part instanceof T.Mesh)) continue;
    part.geometry.computeBoundingBox();
    bounds.union(part.geometry.boundingBox);
  }
  function sweepBounds() {
    sweepMin.value.set(1,1);
    sweepMax.value.set(0,0);
    for(let i=0;i<8;i++) {
      corner.set(i&1 ? bounds.max.x : bounds.min.x, i&2 ? bounds.max.y : bounds.min.y,
        i&4 ? bounds.max.z : bounds.min.z).applyMatrix4(body.matrixWorld).project(camera);
      if (corner.z < -1 || corner.z > 1) {
        sweepMin.value.set(0,0);
        sweepMax.value.set(1,1);
        return;
      }
      projected.set(corner.x*.5+.5,corner.y*.5+.5);
      sweepMin.value.min(projected);
      sweepMax.value.max(projected);
      projected.sub(shutter.value);
      sweepMin.value.min(projected);
      sweepMax.value.max(projected);
    }
  }
  const current = new T.Vector3(), previous = new T.Vector3();
  const ray = new T.Raycaster(), plane = new T.Plane(), contact = new T.Vector3();
  ray.layers.enableAll();
  const { camera } = ctx;
  let now = 0, extent = 1, rise = 0, held = false, grab = 0, dragX = 0, dragVX = 0, dragAt = 0;
  let released = -1, deltaX = 0, deltaV = 0, clearHistory = true;
  const rate = 2.63;
  function path(t: number) { return extent*Math.sin(t*rate+.24); }
  // On portrait screens follow the longer diagonal and project the hand
  // onto that same path, so a vertical pull travels with the object.
  function alongTrack(p: T.Vector3) {
    const slope = rise/extent;
    return (p.x+slope*p.y)/(1+slope*slope);
  }
  function position(t: number, result: T.Vector3) {
    let x = path(t);
    const dt = t - released;
    // The first exposure after release may still include part of the drag.
    if (held) x = dragX+(t-now)*dragVX;
    else if (released>=0 && dt<0) x = dragX+dt*dragVX;
    else if (released>=0) x += (deltaX+dt*(deltaV+9*deltaX))*Math.exp(-9*dt);
    x = T.MathUtils.clamp(x,-extent,extent);
    const lift = 1-(x/extent)**2;
    return result.set(x,1.08+.14*lift+rise*x/extent,.09*lift);
  }
  const unbind = bindSubjectDrag(ctx.element, {
    hit(p) {
      ray.setFromCamera(p,camera);
      return ray.intersectObject(body,true).length>0;
    },
    begin(p) {
      held = true;
      clearHistory = true;
      camera.getWorldDirection(contact);
      plane.setFromNormalAndCoplanarPoint(contact,body.position);
      ray.setFromCamera(p,camera);
      ray.ray.intersectPlane(plane,contact);
      grab = body.position.x-alongTrack(contact);
      dragX = body.position.x;
      dragVX = 0;
      dragAt = performance.now();
    },
    move(p) {
      ray.setFromCamera(p,camera);
      if (!ray.ray.intersectPlane(plane,contact)) return;
      const x = T.MathUtils.clamp(alongTrack(contact)+grab,-extent,extent);
      if (Math.abs(x-dragX)<.0001) return;
      const at = performance.now();
      dragVX = T.MathUtils.clamp((x-dragX)/Math.max(.016,(at-dragAt)*.001),-5*extent,5*extent);
      dragAt = at;
      dragX = x;
      ctx.requestDraw?.();
    },
    end(cancelled) {
      held = false;
      clearHistory = true;
      released = cancelled || ctx.scene.userData.studioPaused ? -1 : now;
      deltaX = dragX-path(now);
      if (performance.now()-dragAt>=110) dragVX = 0;
      deltaV = dragVX-extent*rate*Math.cos(now*rate+.24);
      ctx.requestDraw?.();
    },
  },ctx.orbit);
  let lastAmount = -1;
  return {
    uniforms: { shutter, historyWeight, sweepMin, sweepMax },
    reset() {
      held = false;
      released = -1;
      clearHistory = true;
    },
    prepare(time: number) {
      now = time;
      const aspect = camera.projectionMatrix.elements[5]/camera.projectionMatrix.elements[0];
      extent = T.MathUtils.clamp(1.03*aspect-1.025,.14,1.11);
      rise = .68*(1-T.MathUtils.smoothstep(aspect,.64,1.53));
      if (time<released || time-released>1.4) released = -1;
      if (held && (ctx.scene.userData.studioPaused || performance.now()-dragAt>110)) dragVX = 0;
      position(time,current);
      body.position.copy(current);
      position(time-(.024+.103*amount.value)*amount.value,previous);
      const turn = Math.cos(time*rate+.24);
      body.rotation.set(-.055+.05*current.x,.31*turn,.185*current.x/extent);
      // A whole number of rotations per flight, with visible phase changes
      // between frames even in the gallery's 18 fps hover clip.
      rotors[0].rotation.y = 12*rate*time;
      rotors[1].rotation.y = -rotors[0].rotation.y;
      body.updateMatrixWorld();
      current.project(camera);
      previous.project(camera);
      shutter.value.set((current.x-previous.x)*.5,(current.y-previous.y)*.5).clampLength(0,.19);
      sweepBounds();
    },
    accumulate(dt: number) {
      // A paused exposure stays reproducible across scrubs, redraws and links.
      if (ctx.scene.userData.studioPaused || clearHistory || held || dt<0 || dt>.15 || lastAmount!==amount.value) historyWeight.value = 0;
      else if (dt>0) historyWeight.value = Math.pow(amount.value,60*dt);
      clearHistory = false;
      lastAmount = amount.value;
    },
    dispose: unbind,
  };
}
