import * as T from "three";
import { createInkSlash, contact } from "../skills/ink-slash/src";
const ease = (a: number, b: number, x: number) =>
  T.MathUtils.smoothstep(x, a, b);
export function scene(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: false,
  });
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-5, 5, 3, -3, 0.1, 60);
  camera.position.set(0, 8, 12);
  camera.lookAt(0, 0.7, 0);
  world.add(new T.HemisphereLight(0xfffaf1, 0xccc6bb, 1.7));
  const light = new T.DirectionalLight(0xfff5de, 2.2);
  light.position.set(-4, 7, 2);
  world.add(light);
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = 128;
  const ctx = stamp.getContext("2d")!,
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#27221f91");
  gradient.addColorStop(0.45, "#39332e37");
  gradient.addColorStop(1, "#51474200");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadowMap = new T.CanvasTexture(stamp);
  function actor(x: number, color: number) {
    const base = new T.Group(),
      body = new T.Group();
    world.add(base);
    base.add(body);
    base.position.x = x;
    const shell = new T.Mesh(
      new T.CapsuleGeometry(0.34, 0.78, 8, 24),
      new T.MeshStandardMaterial({ color, roughness: 0.78 }),
    );
    shell.position.y = 0.73;
    body.add(shell);
    const band = new T.Mesh(
      new T.CylinderGeometry(0.346, 0.346, 0.085, 32),
      new T.MeshBasicMaterial({ color: x < 0 ? 0xb92a18 : 0x726e68 }),
    );
    band.position.y = 1.04;
    body.add(band);
    const eye = new T.Mesh(
      new T.SphereGeometry(0.052),
      new T.MeshBasicMaterial({ color: 0xfff2ce }),
    );
    eye.position.set(0.34, 1.04, 0);
    body.add(eye);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(2.35, 1.6),
      new T.MeshBasicMaterial({
        map: shadowMap,
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = -1;
    base.add(shadow);
    return { base, body, shell };
  }
  const hero = actor(-1.35, 0x242327),
    target = actor(1.45, 0xb8b5ae);
  target.base.rotation.y = Math.PI;
  const ground = new T.Mesh(
    new T.PlaneGeometry(8, 3.6),
    new T.MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      opacity: 0.31,
      depthWrite: false,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.renderOrder = -2;
  world.add(ground);
  const fx = createInkSlash(world),
    dir = new T.Vector3(1, 0, 0),
    origin = new T.Vector3(-0.94, 0, 0);
  let lastAngle = 0,
    hit = false,
    stop = 0,
    idle = 0,
    auto = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    slow = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function play(angle = lastAngle) {
    lastAngle = angle;
    dir.set(Math.cos(angle), 0, Math.sin(angle));
    origin.set(-1.35, 0, 0).addScaledVector(dir, 0.41);
    fx.trigger(origin, dir);
    hit = false;
    stop = idle = 0;
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      half = Math.max(w < 620 ? 4.15 : 4.8, (2.65 * w) / h);
    camera.left = -half;
    camera.right = half;
    camera.top = (half * h) / w;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const ray = new T.Raycaster(),
    floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function aim(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - b.left) / b.width) * 2 - 1,
        1 - ((e.clientY - b.top) / b.height) * 2,
      ),
      camera,
    );
    const p = ray.ray.intersectPlane(floor, new T.Vector3());
    if (p) {
      const near = Math.hypot(p.x - 1.45, p.z) < 1.5;
      play(near ? 0 : Math.atan2(p.z, p.x + 1.35));
    }
  }
  canvas.addEventListener("pointerdown", aim);
  function step(dt: number) {
    let delta = dt * (slow ? 0.32 : 1);
    if (stop > 0) {
      const held = Math.min(stop, delta);
      stop -= held;
      delta -= held;
    }
    const before = fx.time;
    if (before < contact && before + delta * fx.settings.speed >= contact) {
      const x = 2.8 * dir.x - 0.41,
        z = -2.8 * dir.z;
      hit =
        x > 0 &&
        Math.abs(z) < 0.89 &&
        Math.hypot(x, z) < fx.settings.radius + 0.32;
      if (hit) {
        fx.impact(new T.Vector3(x, 0.89, z));
        stop = 0.055;
      }
    }
    fx.update(delta);
    const t = fx.time,
      wind = ease(0, 0.16, t),
      swing = ease(0.15, 0.41, t),
      recover = ease(0.53, 1.03, t),
      push = hit ? ease(0.35, 0.47, t) * (1 - ease(0.51, 1, t)) : 0;
    const stride = -0.18 * wind + 0.65 * swing - 0.47 * recover;
    hero.base.position.set(-1.35 + dir.x * stride, 0, dir.z * stride);
    hero.base.rotation.y = -Math.atan2(dir.z, dir.x);
    hero.body.rotation.set(
      0,
      0.96 * wind - 2.1 * swing + 1.14 * recover,
      0.19 * wind - 0.62 * swing + 0.43 * recover,
      "ZXY",
    );
    target.base.position.x = 1.45 + 0.43 * push;
    target.body.rotation.z = 0.5 * push;
    target.shell.material.emissive.setRGB(
      hit ? 0.48 * (1 - ease(0.36, 0.47, t)) : 0,
      0,
      0,
    );
    camera.position.x =
      hit && !reduced
        ? 0.07 * Math.sin(t * 206) * (1 - ease(0.36, 0.51, t))
        : 0;
    // Frame the outer bristles when the stroke sweeps toward the near edge.
    const framing = ease(0, 0.2, t) * (1 - ease(0.8, 1.16, t));
    const leftward = Math.min(1, 1 - dir.x);
    camera.position.x -= reduced ? 1.1 : 1.65 * leftward * framing;
    const reach = reduced ? 5.9 : 1.55 * fx.settings.radius;
    const zoom =
      1 / (1 + Math.max(0, reach / camera.right - 1) * (reduced ? 1 : framing));
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    if (t > 1.22) {
      idle += delta;
      if (auto && idle > 0.42) play();
    }
    renderer.render(world, camera);
  }
  function dispose() {
    observer.disconnect();
    canvas.removeEventListener("pointerdown", aim);
    fx.dispose();
    shadowMap.dispose();
    world.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    renderer.dispose();
  }
  play();
  return {
    fx,
    play,
    step,
    dispose,
    renderer,
    get hit() {
      return hit;
    },
    get auto() {
      return auto;
    },
    set auto(v) {
      auto = v;
    },
    set slow(v: boolean) {
      slow = v;
    },
    get slow() {
      return slow;
    },
  };
}
