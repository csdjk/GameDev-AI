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
  travel,
  airTurn,
  strokeProgress,
  path,
  styles,
  type Style,
  preset,
} from "../skills/ink-slash/src";
import { pipeline, createInkStudio } from "../skills/ink-slash/src/render";
import { audio, cues } from "./sound";
import { previewCapsule, targetMarkings } from "./catalog/preview-capsule";
import { inkSword } from "./ink-sword";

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
export function scene(canvas: HTMLCanvasElement, invalidate: () => void) {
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
  const orbit = createInkCamera(canvas, new T.Vector3(2.35, 3.95, 7.1), aim, () => {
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
  function actor(x: number, color: number) {
    const base = new T.Group(),
      body = new T.Group();
    world.add(base);
    base.add(body);
    base.position.x = x;
    const shell = new T.Mesh(
      previewCapsule(.35,.8),
      new T.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.37 }),
    );
    shell.material.onBeforeCompile = shader => {
      shader.vertexShader="varying float targetY;\n"+shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\ntargetY=.5+position.y/.8;");
      shader.fragmentShader="varying float targetY;\n"+targetMarkings+shader.fragmentShader.replace(
        "#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb=markTarget(diffuseColor.rgb,targetY);");
    };
    shell.position.y = 0.75;
    shell.castShadow = true;
    body.add(shell);
    const band = new T.Mesh(
      new T.CylinderGeometry(0.353, 0.353, 0.076, 48),
      new T.MeshStandardMaterial({
        color: 0x19191c,
        metalness: 0.5,
        roughness: 0.24,
      }),
    );
    band.position.y = 1.03;
    body.add(band);
    const eye = new T.Mesh(
      new T.SphereGeometry(0.054, 16, 8),
      new T.MeshBasicMaterial({ color: 0xffffff }),
    );
    eye.position.set(0.35, 1.03, 0);
    body.add(eye);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(2.4, 1.8),
      new T.MeshBasicMaterial({
        map: shadowMap,
        color: 0x000000,
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    shadow.renderOrder = -4;
    base.add(shadow);
    return { base, body, shell, band, eye, shadow };
  }
  const hero = actor(-1.35, 0x282931),
    target = actor(1.45, 0xa7a5a2);
  target.base.rotation.y = Math.PI;
  const sword = inkSword();
  const pivot = new T.Group(),
    rig = new T.Group(),
    position = new T.Vector3();
  hero.base.add(pivot);
  pivot.add(rig);
  rig.position.y = -0.73;
  rig.add(hero.body, sword.group);
  const wake = new T.Vector3();
  const starMap = texture(128, glow);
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
    glow(g);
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
  const residue = texture(128, (g) => {
    g.fillStyle = "white";
    // Seeking or reopening a saved stroke must leave the dry-brush edges in place.
    let grainSeed=321;
    const sample=()=>((grainSeed=Math.imul(grainSeed,1664525)+1013904223>>>0)/4294967296);
    for (let i = 0; i < 430; i++) {
      const x = sample() * 128,
        y = sample() * 128;
      g.globalAlpha = Math.sin((Math.PI * y) / 128) * 0.55;
      g.beginPath();
      g.ellipse(
        x,
        y,
        1 + sample() * 7,
        0.4 + sample() * 2,
        -0.38,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  });
  const echoes = new T.InstancedMesh(
    hero.shell.geometry,
    new T.MeshBasicMaterial({
      map: residue,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    3,
  );
  echoes.frustumCulled = false;
  const echoPose = new T.Object3D(),
    echoTint = new T.Color();
  world.add(echoes);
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
  const previous = {
    cameraX: 0,
    height: 0,
    turn: new T.Quaternion(),
    hero: new T.Vector3(),
    target: new T.Vector3(),
    rotation: new T.Quaternion(),
    tilt: new T.Quaternion(),
    facing: new T.Quaternion(),
  };
  let blend = false;
  let lastWidth = -1;
  const probe = new T.Vector3();
  function contacts() {
    const x = 2.8 * dir.x - 0.41,
      z = -2.8 * dir.z;
    for (let i = 0; i < 3; i++) {
      // Sweep the brush center against the target's vertical capsule near contact.
      const center = i === 2 ? 0.83 : 0.55;
      const reach = fx.settings.radius;
      let nearest = 0.35 + 0.13 * reach * fx.settings.width;
      hits[i] = null;
      for (let j = -16; j <= 5; j++) {
        path(i, center + j / 120, probe).multiplyScalar(reach);
        const y = T.MathUtils.clamp(probe.y, 0.35, 1.15);
        const distance = Math.hypot(probe.x - x, probe.y - y, probe.z - z);
        if (distance > nearest) continue;
        nearest = distance;
        hits[i] = points[i].set(x, y, z);
      }
    }
    fx.setContacts(hits);
    events = cues(hits);
    lastRadius = fx.settings.radius;
    lastWidth = fx.settings.width;
  }
  function play(next = angle, transition = false) {
    post.resetHistory();
    blend = transition && !reduced && clock > 0 && clock < duration;
    if (blend) post.snapshot();
    previous.cameraX = focus.x;
    previous.height = pivot.position.y;
    previous.turn.copy(pivot.quaternion);
    previous.hero.copy(hero.base.position);
    previous.target.copy(target.base.position);
    previous.rotation.copy(hero.body.quaternion);
    previous.tilt.copy(target.body.quaternion);
    previous.facing.copy(hero.base.quaternion);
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
    if (ray.intersectObject(target.shell, false).length > 0) {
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
    const first = ease(0.09, 0.26, t),
      second = ease(0.4, 0.57, t),
      third = Math.min(1, strokeProgress(2, t - beats[2].at) * 1.2),
      recover = ease(2.46, 3.31, t),
      charge = ease(1.31, 1.86, t) - third;
    const airborne = ease(0.69, 1.16, t) * (1 - ease(1.79, 2.045, t));
    const dive = ease(1.76, 1.94, t) * (1 - ease(2.04, 2.22, t));
    travel(t, position);
    hero.base.position.set(
      origin.x + dir.x * position.x - dir.z * position.z,
      0,
      origin.z + dir.z * position.x + dir.x * position.z,
    );
    hero.base.rotation.y = -angle;
    pivot.position.y = 0.73 + position.y;
    pivot.rotation.z = airTurn(t) - 0.74 * dive;
    pivot.rotation.y = Math.PI * 2 * ease(2.59, 3.21, t);
    hero.shadow.material.opacity = 0.62 * (1 - 0.68 * airborne);
    hero.shadow.scale.setScalar(1 + 0.46 * airborne);
    sword.sample(t, fx.settings.style, position.x + 0.41, fx.settings.radius);
    const wind = ease(0, 0.085, t) - first;
    hero.body.rotation.set(
      0.2 * (first - second),
      0.86 * wind - 1.24 * first + 1.24 * second,
      0.28 * wind -
        0.58 * (first - second) +
        0.21 * charge -
        0.72 * (third - recover),
      "ZXY",
    );
    const squash =
      0.16 * wind +
      0.3 * (ease(0.58, 0.68, t) - ease(0.69, 0.78, t)) +
      0.18 * airborne -
      0.18 * dive +
      0.32 * (third - ease(2.07, 2.31, t));
    hero.body.scale.set(1 + squash * 0.45, 1 - squash, 1 + squash * 0.45);
    hero.band.material.emissive
      .set(style.accent)
      .multiplyScalar(0.75 + charge * 2);
    hero.eye.material.color.set(style.edge).multiplyScalar(3);
    // Short exposures appear only during the two fast translations.
    const exposure = Math.max(
      ease(0.69, 0.78, t) * (1 - ease(0.89, 1.13, t)),
      ease(1.87, 1.97, t) * (1 - ease(2.04, 2.19, t)),
    );
    echoes.visible = !reduced && exposure > 0;
    if (echoes.visible) {
      for (let j = 0; j < 3; j++) {
        const past = t - 0.032 * (j + 1);
        travel(past, echoPose.position);
        echoPose.position.applyAxisAngle(world.up, -angle).add(origin);
        echoPose.position.y += 0.73;
        echoPose.rotation.set(0, -angle, airTurn(past) - 0.74 * dive, "YXZ");
        echoPose.updateMatrix();
        echoes.setMatrixAt(j, echoPose.matrix);
        echoes.setColorAt(
          j,
          echoTint.set(style.edge).multiplyScalar(exposure * (1 - j * 0.29)),
        );
      }
      echoes.instanceMatrix.needsUpdate = true;
      echoes.instanceColor!.needsUpdate = true;
    }
    let push = 0,
      lift = 0,
      tilt = 0,
      kick = 0,
      light = 0,
      burst = 0,
      age = 10,
      finalAge = 10;
    for (let i = 0; i < 3; i++) {
      const b = beats[i],
        a = t - b.at;
      light += (1 - ease(0.01, 0.4, a)) * ease(-b.lead, 0, a);
      if (!hits[i]) continue;
      const elapsed = clock - eventTime(i, hits);
      if (elapsed < 0) continue;
      const impulse =
        i === 2
          ? (0.14 * ease(0, 0.027, elapsed) + 0.86 * (1 - Math.exp(-a * 17))) *
            (1 - ease(0.37, 0.93, a))
          : ease(-0.015, 0.09, a) * (1 - ease(0.15, 0.41, a));
      push += impulse * (i === 2 ? 1.44 : i === 1 ? 0.55 : 0.24);
      lift +=
        i === 2
          ? Math.max(0, 3.6 * a - 10 * a * a)
          : i === 1
            ? impulse * 0.62
            : 0;
      tilt += impulse * (i === 2 ? 1.18 : i === 1 ? 0.66 : 0.45);
      age = elapsed;
      burst = (i === 2 ? 1 : 0.55) * (1 - ease(0, 0.19, age));
      kick = (i + 1) * 0.031 * (1 - ease(0, 0.26, age));
      if (i === 2) finalAge = elapsed;
    }
    target.base.position.set(1.45 + push, 0, 0);
    target.body.position.y = lift;
    target.shadow.material.opacity = 0.62 * (1 - lift * 0.6);
    target.body.rotation.z = tilt;
    const compression = burst * (finalAge < 0.2 ? 0.29 : 0.14);
    target.body.scale.set(1 + compression, 1 - compression, 1 + compression);
    if (blend && clock < 0.16) {
      const weight = 1 - ease(0, 0.16, clock);
      pivot.position.y = T.MathUtils.lerp(
        pivot.position.y,
        previous.height,
        weight,
      );
      pivot.quaternion.slerp(previous.turn, weight);
      hero.base.position.lerp(previous.hero, weight);
      target.base.position.lerp(previous.target, weight);
      hero.body.quaternion.slerp(previous.rotation, weight);
      target.body.quaternion.slerp(previous.tilt, weight);
      hero.base.quaternion.slerp(previous.facing, weight);
    }
    target.shell.material.emissive.set(style.light).multiplyScalar(burst * 1.6);
    flash.visible = burst > 0.001;
    flash.position.set(1.45, 0.93, 0);
    flash.scale.setScalar((1.1 + burst * 1.22) * (1 + age * 4));
    flash.material.color.set(style.edge).multiplyScalar(3);
    flash.material.opacity = burst * 0.76 * tuning.impactFlash;
    flash.material.rotation = 0.18 + age * 0.6;
    local.color.set(style.light);
    local.intensity = light * 5 + burst * 19 + charge * 3;
    local.position.copy(origin).addScaledVector(dir, 1.95);
    local.position.y = 1.4;
    if (airborne > 0) local.position.lerp(hero.base.position, airborne);
    local.position.y += position.y * airborne + airborne;
    const aspect = post.quality.width / post.quality.height,
      reach = fx.settings.radius;
    const half = Math.max(
      4.55,
      reach * 1.52 + 1.1,
      aspect * Math.max(3.06, reach * 1.28),
    );
    // On portrait embeds a large stroke sweeping behind the hero and toward
    // the lens grows in perspective, especially at the tip of the final arc.
    const reverseSweep = T.MathUtils.smoothstep(-dir.x, 0, .6);
    const portrait = 1 - ease(.92, 1.18, aspect);
    const brushMargin = reach * .34 * reverseSweep * portrait;
    const punch = reduced
      ? 0
      : 0.045 * charge +
        0.098 * (1 - ease(0.015, 0.18, finalAge)) -
        0.035 * (1 - ease(0.16, 0.46, finalAge));
    const pullback = reduced
      ? 0.55
      : ease(0.63, 1.17, t) * (1 - ease(1.85, 2.18, t));
    const distance = 8.9 * (1 - punch + 0.21 * pullback);
    camera.aspect = aspect;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan((half + brushMargin) / (8.9 * aspect)));
    const shake = reduced ? 0 : kick * tuning.shake;
    focus.x = -1.38 * Math.min(1, 1 - dir.x) + shake * Math.sin(clock * 175);
    // Leave room on the far side of the target for the impact spray.
    if (hits[2]) {
      const framing = reduced
        ? 1
        : ease(1.8, 2.04, t) * (1 - ease(2.45, 3.22, t));
      focus.x += 0.62 * framing * (1 - ease(1.1, 1.8, aspect));
    }
    if (blend && clock < 0.16)
      focus.x = T.MathUtils.lerp(
        previous.cameraX,
        focus.x,
        ease(0, 0.16, clock),
      );
    focus.y =
      1.37 +
      0.42 * (1 - ease(1.08, 1.55, aspect)) +
      shake * Math.cos(clock * 137);
    focus.x -= 0.88 * dir.x * pullback;
    focus.y += 0.82 * pullback;
    focus.z = -0.88 * dir.z * pullback;
    if (!reduced)
      focus.x +=
        0.16 * ease(0, 0.046, finalAge) * (1 - ease(0.046, 0.32, finalAge));
    camera.updateProjectionMatrix();
    orbit.place(camera, focus, distance, 8.9);
    projected.copy(flash.position).project(camera);
    const u = post.u;
    sword.group.updateWorldMatrix(true, false);
    wake.set(1.45, 0, 0).applyMatrix4(sword.group.matrixWorld).project(camera);
    const gather = ease(1.62, 1.84, t) * (1 - ease(1.84, 1.94, t));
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
    u.flash.value = reduced ? 0 : burst * 0.23 * tuning.impactFlash;
    u.contrastBeat.value = reduced
      ? 0
      : Math.max(0.36 * charge, 0.82 * (1 - ease(0.045, 0.19, finalAge)));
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
    residue.dispose();
    echoes.dispose();
    clearStudioCanvas(canvas);
    runtime.dispose(false);
  }
  play();
  if (reduced) {
    paused = true;
    clock = 2.34;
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
