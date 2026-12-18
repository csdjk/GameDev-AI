import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadQuinnRig } from "../../../skills/instanced-grass/src/companions";
import { mouseLook } from "../../../skills/instanced-grass/src/mouse-look";
import { meadowModelSources } from "../../catalog/meadow-models";
import { winterGrove } from "./winter-grove";
import type { UnityBehaviorContext } from "./types";
import "./snow-walker.css";

export type Footfall = { center: T.Vector2; axis: T.Vector2; side: number; radius: number };
const scale = 1.55;
const walkSpeed = 3.2, runSpeed = 6.9;

function movementPad(ctx: UnityBehaviorContext, orbit: OrbitControls, toggle: (next: boolean) => void) {
  const canvas = ctx.renderer.domElement;
  const host = document.createElement("div");
  host.className = "snow-walk";
  const zh = document.documentElement.lang.startsWith("zh");
  const pad = document.createElement("div"), handle = document.createElement("i");
  pad.className = "snow-stick";
  pad.setAttribute("aria-label", zh ? "拖动摇杆移动" : "Drag to move");
  pad.append(handle);
  const hint = document.createElement("span");
  const button = document.createElement("button");
  button.type = "button";
  host.append(pad, hint, button);
  canvas.parentElement!.append(host);
  const controller = new AbortController(), { signal } = controller;
  const keys = new Set<string>(), stick = new T.Vector2();
  let pointer: number | undefined, shown = true, paused = false;
  const enabled = () => shown && !paused && !host.hidden && orbit.enabled && !document.hidden &&
    document.documentElement.dataset.previewSuspended !== "true" && !canvas.closest("[inert]");
  const look = mouseLook(canvas, orbit, signal, enabled, () => ctx.invalidateHistory?.(), undefined, release, mode => {
    const active = mode === "locked" || mode === "canvas";
    canvas.classList.toggle("snow-looking", active);
    const action = active ? (zh ? "移鼠转向 · Esc 释放鼠标" : "Mouse to look · Esc to release")
      : (zh ? "点击画面开始环视" : "Click to look around");
    hint.textContent = (zh ? "WASD 移动 · Shift 奔跑 · " : "WASD to move · Shift to run · ") + action;
  }, "canvas");
  function release() {
    look.leave();
    keys.clear();
    if (pointer !== undefined && pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
    pointer = undefined;
    stick.set(0,0);
    handle.style.transform = "";
  }
  function change(next: boolean) {
    shown = next;
    release();
    toggle(next);
    hint.hidden = pad.hidden = !next || paused;
    button.textContent = next ? (zh ? "隐藏角色" : "Hide character") : (zh ? "显示角色" : "Show character");
  }
  change(true);
  button.onclick = () => change(!shown);
  function steer(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    const r = pad.getBoundingClientRect(), radius = r.width * .32;
    stick.set(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2).divideScalar(radius).clampLength(0,1);
    handle.style.transform = `translate(${stick.x*radius}px,${stick.y*radius}px)`;
  }
  pad.onpointerdown = e => {
    if (!enabled() || pointer !== undefined) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    pointer = e.pointerId;
    steer(e);
  };
  pad.onpointermove = steer;
  pad.onlostpointercapture = pad.onpointerup = pad.onpointercancel = e => {
    if (pointer === e.pointerId) release();
  };
  const editing = (node: EventTarget | null) => node instanceof HTMLElement &&
    (node.isContentEditable || !!node.closest("input,textarea,select,[role=slider]"));
  window.addEventListener("keydown", e => {
    if (e.code === "Escape" && look.ownsPointer()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      release();
      return;
    }
    if (!enabled() || e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || editing(e.target) ||
        (e.repeat && !keys.has(e.code)) ||
        !/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(e.code)) return;
    const modal = e.target instanceof Element && e.target.closest("dialog,[aria-modal=true]");
    if (modal && !modal.contains(canvas)) return;
    if (!e.code.startsWith("Shift")) {
      e.preventDefault();
      if (!e.repeat && e.isTrusted && (e.target === canvas || e.target === document.body)) look.startMoving();
    }
    keys.add(e.code);
  }, {capture: true, signal});
  window.addEventListener("keyup", e => keys.delete(e.code), {signal});
  window.addEventListener("blur", release, {signal});
  document.addEventListener("visibilitychange", release, {signal});
  document.addEventListener("gallerypreviewvisibility", release, {signal});
  document.addEventListener("focusin", e => {
    if (editing(e.target) || (look.ownsPointer() && e.target !== canvas)) release();
  }, {signal});
  return { keys, stick, host, release, updateLook: look.update,
    setPaused(value:boolean) {
      paused = value;
      if (paused) release();
      hint.hidden = pad.hidden = !shown || paused;
    },
    dispose() { release(); controller.abort(); host.remove(); } };
}

export async function createSnowWalker(ctx: UnityBehaviorContext, orbit: OrbitControls,
  light: T.DirectionalLight, ground: T.ShaderMaterial, stamp: (step: Footfall) => void) {
  const sources = await meadowModelSources();
  const asset = await loadQuinnRig(sources.quinnModel, {
    sun: { value: new T.Vector3(.43,.195,-1).normalize() },
    solarTint: { value: new T.Color() }, daylight: { value: new T.Vector2(1,1) },
    fireLight: { value: 0 }, fireCenter: { value: new T.Vector4(0,0,0,0) },
    bladeLight: { value: new T.Vector4(0,0,0,0) }, emberColor: { value: new T.Color() },
  }, sources.quinn);
  const rig = asset.actor;
  // The studio fitted the terrain before this asynchronous rig existed.
  rig.traverse(node => { if (node instanceof T.Mesh) node.castShadow = true; });
  ctx.scene.traverse(node => {
    if (node instanceof T.Mesh && node.material === ground) {
      node.castShadow = false;
      node.receiveShadow = true;
    }
  });
  // Follow the walker with a tight shadow frustum in world units. The
  // studio scales the light's parent to the size of the full clearing.
  light.shadow.radius = 2;
  const camera = light.shadow.camera;
  camera.left = camera.bottom = -4.5;
  camera.right = camera.top = 4.5;
  camera.updateProjectionMatrix();
  const anchor = new T.Vector3();
  function trackShadow() {
    light.parent!.worldToLocal(anchor.copy(body.position));
    light.position.sub(light.target.position).add(anchor);
    light.target.position.copy(anchor);
  }
  const mixer = new T.AnimationMixer(rig);
  const [idle, walk, run] = ["Idle","Walking","Running"].map(name => {
    const clip = T.AnimationClip.findByName(asset.animations,name);
    if (!clip) throw Error("Missing Quinn animation: " + name);
    return mixer.clipAction(clip).play();
  });
  const feet = ["l","r"].map((side,i) => {
    const ankle = rig.getObjectByName("foot_"+side), ball = rig.getObjectByName("ball_"+side);
    if (!ankle || !ball) throw Error("Missing Quinn foot: " + side);
    return { ankle, ball, side: i ? -1 : 1, raised: false, reach: 0, last: new T.Vector2(Infinity,Infinity),
      heel: new T.Vector3(), toe: new T.Vector3(),
      shadow: ground.uniforms[i ? "rightSole" : "leftSole"].value as T.Vector3 };
  });
  const body = new T.Group();
  body.name = "Snow walker";
  body.add(rig);
  rig.scale.multiplyScalar(scale);
  // Keep the orbit centered on the walker while steering with either hand.
  orbit.enablePan = false;
  orbit.maxPolarAngle = Math.PI * .44;
  orbit.dampingFactor = .18;
  const grove = winterGrove(ctx.scene,ground);
  ctx.scene.add(body);
  const {keys,stick,host,release,updateLook,setPaused,dispose} = movementPad(ctx, orbit, shown => {
    body.visible = shown;
    ground.uniforms.walker.value.y = shown ? 1 : 0;
    ctx.invalidateHistory?.();
  });
  const player = body.position, offset = new T.Vector3(), forward = new T.Vector3();
  const target = new T.Vector3(), delta = new T.Vector3();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let phase = 0, time = 0, speed = 0, walking = 0, fast = 0;

  function pose(dt: number, distance: number, settle=false) {
    time += dt;
    // Ratios measured from the planted ball track after walk-axis correction.
    // These clips contain two and three gait cycles, respectively.
    phase += distance / (scale * T.MathUtils.lerp(2.91,4.31,fast));
    idle.time = time % idle.getClip().duration;
    walk.time = phase % 2 * walk.getClip().duration / 2;
    // The run clip plants each foot about .15 cycles later than the walk.
    run.time = (phase + .15) % 3 * run.getClip().duration / 3;
    idle.setEffectiveWeight(1-walking);
    walk.setEffectiveWeight(walking*(1-fast));
    run.setEffectiveWeight(walking*fast);
    mixer.update(0);
    const displacement = ground.uniforms._Displacement.value;
    const depth = .005 + .54 * (1-Math.exp(-10*displacement)) + .14 * Math.log1p(displacement);
    player.y = depth * .36 + .03*walking;
    body.updateMatrixWorld(true);
    ground.uniforms.walker.value.set(player.x,body.visible ? 1 : 0,player.z);
    for (const foot of feet) {
      const heel = foot.heel.setFromMatrixPosition(foot.ankle.matrixWorld);
      const toe = foot.toe.setFromMatrixPosition(foot.ball.matrixWorld);
      const ankleHeight = (heel.y-player.y)/scale, ballHeight = (toe.y-player.y)/scale;
      foot.shadow.lerpVectors(heel,toe,.56);
      foot.shadow.y = Math.max(0,ballHeight-.03)*scale;
      // The walk clip dips close to ground mid-swing, then lifts its toe
      // again. Wait until the foot starts to travel back under the hips.
      const reach = (toe.x-player.x)*Math.sin(body.rotation.y) + (toe.z-player.z)*Math.cos(body.rotation.y);
      const swinging = reach > foot.reach;
      foot.reach = reach;
      if (ankleHeight > .175 && ballHeight > .055) foot.raised = true;
      if (settle) {
        // Blending into Idle slides the supporting boot toward the hips.
        // Only the lifted boot makes a new contact as the hiker stops.
        if (!foot.raised || ankleHeight > .15 || ballHeight > .055) continue;
      } else {
        if (walking < .5 || distance === 0) continue;
        if (!foot.raised || swinging || ankleHeight > .15 || ballHeight > .04) continue;
      }
      foot.raised = false;
      const axis = new T.Vector2(toe.x-heel.x,toe.z-heel.z).normalize();
      // In Quinn LOD2 the back and tip are -0.086 and +0.283 from
      // the ankle along this axis (measured in unscaled model units).
      const center = new T.Vector2(heel.x,heel.z).addScaledVector(axis,.099*scale);
      if (settle && center.distanceToSquared(foot.last) < .09) continue;
      foot.last.copy(center);
      stamp({center,axis,side:foot.side,radius:.18*scale});
    }
    // Start the next stride just as the free foot lifts, even if the
    // previous input stopped halfway through a swing.
    if (settle) phase = .38;
  }

  function approach() {
    // Replay a short approach with the same rig and contact detector used
    // by live input. No synthetic alternating offsets or timed stamps.
    walking = 1;
    body.rotation.y = -.18;
    const dir = new T.Vector3(Math.sin(body.rotation.y),0,Math.cos(body.rotation.y));
    const steps = 94, stride = walkSpeed/30;
    player.copy(dir).multiplyScalar(-steps*stride);
    for (let i=0;i<steps;i++) {
      player.addScaledVector(dir,stride);
      pose(1/30,stride);
    }
    walking = 0;
    for (const foot of feet) foot.raised = true;
    pose(0,0,true);
  }
  approach();
  trackShadow();
  const down = (a:string,b:string) => Number(keys.has(a) || keys.has(b));
  function advance(dt:number) {
    const x = down("KeyD","ArrowRight") - down("KeyA","ArrowLeft") + stick.x;
    const z = down("KeyW","ArrowUp") - down("KeyS","ArrowDown") - stick.y;
    forward.subVectors(orbit.target,ctx.camera.position).setY(0).normalize();
    target.set(forward.x*z-forward.z*x,0,forward.z*z+forward.x*x).clampLength(0,1);
    const moving = target.lengthSq() > .01;
    const sprint = down("ShiftLeft","ShiftRight") || stick.lengthSq()>.83;
    const desired = moving ? (sprint ? runSpeed : walkSpeed)*target.length() : 0;
    speed = T.MathUtils.damp(speed,desired,20,dt);
    const before = walking;
    fast = T.MathUtils.damp(fast,moving && sprint ? 1 : 0,12,dt);
    delta.set(0,0,0);
    if (moving) {
      const angle = Math.atan2(target.x,target.z)-body.rotation.y;
      body.rotation.y += Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*19));
      delta.copy(target).normalize().multiplyScalar(speed*dt);
      offset.copy(player);
      player.add(delta);
      grove.constrain(player);
      delta.subVectors(player,offset).setY(0);
      orbit.target.add(delta);
      ctx.camera.position.add(delta);
      ctx.camera.updateMatrixWorld();
    }
    const distance = delta.length();
    walking = T.MathUtils.damp(walking,distance > .001*dt ? 1 : 0,20,dt);
    pose(dt,distance,before>=.035 && walking<.035);
  }
  return {
    position: player,
    setPaused,
    setInspecting(active:boolean) { release(); host.hidden = active; },
    update(dt:number) {
      if (host.hidden || dt<=0) return;
      if (!body.visible) {
        time += dt;
        if (!reduced.matches) grove.update(time);
        return;
      }
      updateLook();
      if (reduced.matches && !keys.size && !stick.lengthSq() && walking<.001) return;
      const count = Math.max(1,Math.ceil(dt*60-1e-6));
      for(let i=0;i<count;i++) advance(dt/count);
      trackShadow();
      grove.update(time);
    },
    dispose() {
      dispose();
      grove.dispose();
      body.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      asset.dispose();
    },
  };
}
