import * as T from "three";
import { presentationKind } from "./rendering/layout";
import { acquirePreviewRuntime } from "./ui/preview-runtime";
import { createInkCamera } from "../skills/ink-slash/src/camera";
import { mountFlyCamera } from "./ui/fly-camera";
import { clearStudioCanvas, registerStudioControls } from "./catalog/studio-panel";
import {
  createInkSlash,
  beats,
  duration,
  ease,
  eventTime,
  motionTime,
  chamber,
  measureContacts,
  styles,
  type Style,
  preset,
} from "../skills/ink-slash/src";
import { pipeline, createInkStudio, paperFlash } from "../skills/ink-slash/src/render";
import { audio, cues } from "./sound";
import { createFighters } from "../skills/ink-slash/src/fighters";
import type { QuinnCast } from "../skills/instanced-grass/src/quinn-npr";

function texture(size: number, paint: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d")!);
  return new T.CanvasTexture(canvas);
}
function glow(g: CanvasRenderingContext2D) {
  const n = g.canvas.width / 2,
    r = g.createRadialGradient(n, n, 0, n, n, n);
  r.addColorStop(0, "white");
  r.addColorStop(0.14, "#ffffff85");
  r.addColorStop(0.5, "#ffffff21");
  r.addColorStop(1, "#ffffff00");
  g.fillStyle = r;
  g.fillRect(0, 0, n * 2, n * 2);
}
export function scene(canvas: HTMLCanvasElement, invalidate: () => void, asset: QuinnCast) {
  const runtime = acquirePreviewRuntime({
    canvas,
    powerPreference: "high-performance",
  });
  const renderer = runtime.renderer;
  renderer.domElement.dataset.effectLayout = presentationKind("ink-slash", {});
  renderer.domElement.addEventListener("webglcontextrestored", invalidate, { signal: runtime.signal });
  const mobile = matchMedia("(pointer:coarse), (max-width:700px)").matches;
  const post = pipeline(renderer, mobile),
    sound = audio(),
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.08, 180);
  const orbit = createInkCamera(canvas, new T.Vector3(1.08, 1.65, 8.65), aim, () => {
    post.resetHistory();
    invalidate();
  });
  const flight = mountFlyCamera(canvas, camera, orbit.beginFlight, () => orbit.updateFlight(camera));
  const focus = new T.Vector3();
  const studio = createInkStudio(renderer, world, post.quality.hdr, mobile);
  registerStudioControls(canvas, { ...post.controls, ...studio.controls });
  const sceneSettings = document.getElementById("scene-settings");
  function redrawSettings() { post.resetHistory(); invalidate(); }
  sceneSettings?.addEventListener("studiosettingschange", redrawSettings);
  const local = new T.PointLight(0xffffff, 0, 6, 1.6);
  world.add(local);
  const shadowMap = texture(128, glow);
  const fighters = createFighters(asset, new T.Vector3(1.45, 0, 0));
  const { hero, defender: target, sword } = fighters;
  world.add(fighters.root);
  // The skinned mesh casts the directional shadow. Local contact fades
  // independently at each ankle when stepping or lifting off.
  const footShadows = [hero, target].flatMap(({ rig, base }) => rig.legs.map(({ foot }) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(.91, .56),
      new T.MeshBasicMaterial({ map: shadowMap, color: 0x000000, transparent: true, depthWrite: false }),
    );
    mesh.rotation.set(-Math.PI / 2, 0, 0, "YXZ");
    mesh.position.y = .005;
    mesh.renderOrder = -4;
    world.add(mesh);
    return { mesh, foot, base };
  }));
  const wake = new T.Vector3();
  const starMap = texture(256, g => {
    glow(g);
    // A quick glancing edge at the contact, distinct from the broad light pool.
    g.fillStyle = "white";
    g.beginPath();
    g.moveTo(4, 128);
    g.lineTo(124, 124);
    g.lineTo(128, 80);
    g.lineTo(132, 124);
    g.lineTo(252, 128);
    g.lineTo(132, 132);
    g.lineTo(128, 178);
    g.lineTo(124, 132);
    g.fill();
  });
  const flash = new T.Sprite(
    new T.SpriteMaterial({
      map: starMap,
      blending: T.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }),
  );
  flash.renderOrder = 30;
  world.add(flash);
  const glint = flash.clone();
  glint.material = flash.material.clone();
  const flare = texture(128, (g) => {
    const halo = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    halo.addColorStop(0, "#ffffffdf");
    halo.addColorStop(.19, "#ffffff4c");
    halo.addColorStop(.47, "#ffffff0e");
    halo.addColorStop(1, "#ffffff00");
    g.fillStyle = halo;
    g.fillRect(0, 0, 128, 128);
    g.translate(64, 64);
    g.fillStyle = "white";
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        r = i % 2 ? 4 : i % 4 ? 42 : 63;
      g.lineTo(r * Math.cos(a), r * Math.sin(a));
    }
    g.fill();
  });
  glint.material.map = flare;
  world.add(glint);
  const fx = createInkSlash(world, mobile ? 150 : 240),
    dir = new T.Vector3(),
    origin = new T.Vector3(),
    projected = new T.Vector3();
  const points = beats.map(() => new T.Vector3()),
    hits: (T.Vector3 | null)[] = [null, null, null];
  const tuning = {
    bloom: styles.ink.bloom,
    shake: 1,
    shockwave: 1,
    impactFlash: 1,
    exposure: styles.ink.exposure,
  };
  let clock = 0,
    angle = 0,
    auto = !reduced,
    slow = false,
    paused = reduced,
    idle = 0,
    lastRadius = -1,
    events = cues(hits);
  let previousCameraX = 0;
  let blend = false;
  let lastWidth = -1;
  function contacts(){
    measureContacts(fx.settings,dir,points,hits);
    fx.setContacts(hits);
    events = cues(hits);
    lastRadius = fx.settings.radius;
    lastWidth = fx.settings.width;
  }
  function play(next = angle, transition = false) {
    post.resetHistory();
    blend = transition && !reduced && clock > 0 && clock < duration;
    if (blend) post.snapshot();
    previousCameraX = focus.x;
    fighters.remember();
    angle = next;
    dir.set(Math.cos(angle), 0, Math.sin(angle));
    origin.set(-1.35, 0, 0).addScaledVector(dir, 0.41);
    contacts();
    fx.combo(origin, dir, hits);
    clock = idle = 0;
    paused = false;
  }
  function select(style: Style) {
    post.resetHistory();
    const { radius, speed, count } = fx.settings;
    Object.assign(fx.settings, preset(style), { radius, speed, count });
    Object.assign(tuning, {
      bloom: styles[style].bloom,
      exposure: styles[style].exposure,
    });
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h) {
      post.resize(w, h);
      invalidate();
    }
  }
  runtime.observeSize(canvas, resize);
  resize();
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function aim(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        1 - ((e.clientY - b.top) / b.height) * 2,
      ),
      camera,
    );
    target.skin.computeBoundingSphere();
    if (ray.intersectObject(target.skin, false).length > 0) {
      play(0, true);
      return;
    }
    const p = ray.ray.intersectPlane(plane, new T.Vector3());
    if (p) {
      const near = Math.hypot(p.x - target.base.position.x, p.z) < 1.35;
      play(near ? 0 : Math.atan2(p.z, p.x + 1.35), true);
    }
  }
  const monitor = runtime.performance({ scene: world, camera, focus, invalidate });
  function render() {
    if (lastRadius !== fx.settings.radius || lastWidth !== fx.settings.width)
      contacts();
    fx.seek(clock);
    const t = motionTime(clock, hits),
      style = styles[fx.settings.style];
    const charge=chamber(t);
    fighters.sample(clock, fx.settings, fx.root, hits, blend ? 1 - ease(0, .16, clock) : 0);
    for (const { mesh, foot, base } of footShadows) {
      foot.getWorldPosition(mesh.position);
      const lift = ease(.09, .52, mesh.position.y);
      mesh.visible = lift < 1;
      mesh.material.opacity = .68 * (1 - lift);
      mesh.position.y = .005;
      mesh.rotation.y = base.rotation.y;
      mesh.translateX(.05);
      mesh.scale.setScalar(1 + lift);
    }
    let kick = 0,
      light = 0,
      burst = 0,
      age = 10,
      finalAge = 10;
    let contact: T.Vector3 | null = null;
    let strokeAngle = 0;
    const moon = fx.settings.style === "moon";
    for (let i = 0; i < 3; i++) {
      const b = beats[i],
        a = t - b.at;
      light += (1 - ease(0.01, 0.4, a)) * ease(-b.lead, 0, a);
      const hit = hits[i];
      if (!hit) continue;
      const elapsed = clock - eventTime(i, hits);
      if (elapsed < 0) continue;
      contact = hit;
      strokeAngle = i === 0 ? -.12 : i === 1 ? 1.18 : 0;
      age = elapsed;
      burst = (i === 2 ? 1 : 0.55) * (1 - ease(0, 0.19, age));
      kick = (i + 1) * 0.031 * (1 - ease(0, 0.26, age));
      if (i === 2) finalAge = elapsed;
    }
    flash.visible = burst > 0.001;
    if (contact) {
      // Use the struck face for the flash and the post-process wave.
      flash.position.copy(contact).applyMatrix4(fx.root.matrixWorld).addScaledVector(dir, -.14);
    } else flash.position.set(1.45, .93, 0);
    flash.scale.setScalar((.75 + burst * .83) * (1 + age * 1.5));
    flash.material.color.set(style.edge).multiplyScalar(2.4);
    flash.material.opacity = burst * .72 * tuning.impactFlash;
    flash.material.rotation = strokeAngle;
    local.color.set(style.light);
    local.intensity = (light * 3.8 + burst * 10 + charge * 3) * (moon ? .48 : 1);
    local.position.copy(origin).addScaledVector(dir, 1.95);
    local.position.y = 1.4;
    if (charge > 0) local.position.lerp(hero.point,charge);
    // The long side view keeps the feet, the sword and the defender in
    // one shot. Ease towards the point and follow the recoil, without a cut.
    const aspect = post.quality.width / post.quality.height;
    const reach=fx.settings.radius;
    const margin=Math.max(0,reach-2.5)*.82+Math.max(0,fx.settings.width-1.12)*1.22;
    const reverse=1-ease(.1,.95,dir.x);
    const cloud=ease(.13,.48,t)*(1-ease(.83,1.23,t));
    const rise=ease(1.52,1.91,t)*(1-ease(2.18,2.55,t));
    const follow=ease(3.36,3.75,t)*(1-ease(4.02,4.56,t));
    const half=Math.max(3.56+margin+reverse*1.68,aspect*(1.98+.42*margin+.42*reverse));
    const punch=reduced?0:.042*charge+.073*(1-ease(.023,.21,finalAge));
    const distance=8.9*(1-punch+(reduced?.09:.055*rise+.06*follow));
    camera.aspect=aspect;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(half/(8.9*aspect)));
    const shake=reduced?0:kick*tuning.shake*.59;
    const lateral=reduced?0:-.38*cloud+.19*rise-.2*charge+.57*follow;
    focus.x=-1.1*Math.min(1,1-dir.x)+dir.x*lateral+shake*Math.sin(clock*175);
    if (blend && clock < .16) focus.x=T.MathUtils.lerp(previousCameraX,focus.x,ease(0,.16,clock));
    focus.y=1.05+(reduced?.14:.24*cloud+.47*rise-.11*charge)+shake*Math.cos(clock*137);
    focus.z=dir.z*lateral;
    camera.updateProjectionMatrix();
    orbit.place(camera, focus, distance, 8.9);
    projected.copy(flash.position).project(camera);
    const u = post.u;
    sword.group.updateWorldMatrix(true, false);
    wake.set(1.45, 0, 0).applyMatrix4(sword.group.matrixWorld).project(camera);
    const gather = ease(2.64,3.075,t)*(1-ease(3.09,3.235,t));
    glint.visible = gather > 0;
    glint.position.set(1.45, 0, 0).applyMatrix4(sword.group.matrixWorld);
    glint.scale.set(1.65 * gather, 1.1 * gather, 1);
    glint.material.rotation = 0.32;
    glint.material.color.set(style.accent).multiplyScalar(4);
    glint.material.opacity = gather;
    u.wake.value.set(wake.x * 0.5 + 0.5, wake.y * 0.5 + 0.5);
    wake.set(0, 0, 0).applyMatrix4(sword.group.matrixWorld).project(camera);
    u.anchor.value.set(wake.x * 0.5 + 0.5, wake.y * 0.5 + 0.5);
    u.flow.value = reduced ? 0 : light;
    u.phase.value = clock;
    u.blend.value = blend ? 1 - ease(0, 0.14, clock) : 0;
    u.center.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
    u.age.value = finalAge;
    u.strength.value = reduced ? 0 : tuning.shockwave * (1 - ease(0.06, 0.53, finalAge));
    u.flash.value = reduced ? 0 : burst * 0.11 * tuning.impactFlash;
    u.paperBeat.value=paperFlash(finalAge,tuning.impactFlash,reduced);
    u.contrastBeat.value = reduced
      ? 0
      : Math.max(.32*charge,.34*(1-ease(.063,.21,finalAge)));
    u.bloom.value = tuning.bloom;
    u.saturation.value = style.saturation;
    u.warmth.value = style.temperature;
    renderer.toneMappingExposure = tuning.exposure;
    monitor.render(() => post.draw(world, camera, paused));
  }
  function seek(seconds: number) {
    blend = false;
    post.resetHistory();
    clock = T.MathUtils.clamp(seconds, 0, duration);
    idle = 0;
    render();
  }
  function step(dt: number) {
    if (!paused) {
      if (lastRadius !== fx.settings.radius || lastWidth !== fx.settings.width)
        contacts();
      const next = Math.min(
        duration,
        clock + dt * fx.settings.speed * (slow ? 0.35 : 1),
      );
      for (const event of events)
        if (clock < event.at && next >= event.at)
          sound.play(event.hit, event.i);
      clock = next;
      if (clock === duration) {
        idle += dt;
        if (auto && idle > 0.24) play();
        else if (!auto) paused = true;
      }
    }
    render();
  }
  function dispose() {
    sceneSettings?.removeEventListener("studiosettingschange", redrawSettings);
    flight.dispose();
    orbit.dispose();
    sound.dispose();
    fighters.dispose();
    fx.dispose();
    post.dispose();
    studio.dispose();
    shadowMap.dispose();
    starMap.dispose();
    world.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    flash.material.dispose();
    glint.material.dispose();
    flare.dispose();
    clearStudioCanvas(canvas);
    runtime.dispose(false);
  }
  play();
  if (reduced) {
    paused = true;
    clock = 1.995;
  }
  return {
    fx,
    camera,
    focusSubject: orbit.focusSubject,
    resetView: orbit.reset,
    cameraSnapshot: orbit.snapshot,
    restoreCamera: orbit.restore,
    updateFlight: flight.update,
    get direction() { return angle; },
    play,
    step,
    seek,
    select,
    dispose,
    renderer,
    tuning,
    sound,
    quality: post.quality,
    needsSamples: post.needsSamples,
    resetHistory: post.resetHistory,
    get hits() {
      return hits;
    },
    get time() {
      return clock;
    },
    get auto() {
      return auto;
    },
    set auto(v: boolean) {
      auto = v;
    },
    get slow() {
      return slow;
    },
    set slow(v: boolean) {
      slow = v;
    },
    get paused() {
      return paused;
    },
    set paused(v: boolean) {
      if (v !== paused) post.resetHistory();
      paused = v;
    },
  };
}
