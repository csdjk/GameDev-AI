import * as T from "three";
import { createInkCamera } from "./ink-camera";
import { createStudio } from "./catalog/studio";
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
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(37, 1, 0.08, 150);
  const studio = createStudio(renderer, world, camera, "ink-slash");
  const focus = new T.Vector3(0, 0.82, 0);
  const orbit = createInkCamera(canvas, new T.Vector3(1.8, 4.1, 8), aim);
  let halfWidth = 4.35;
  let baseDistance = 8;
  function actor(x: number, color: number) {
    const base = new T.Group(),
      body = new T.Group();
    world.add(base);
    base.add(body);
    base.position.x = x;
    const shell = new T.Mesh(
      new T.CapsuleGeometry(0.34, 0.78, 8, 24),
      new T.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.23 }),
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
    return { base, body, shell };
  }
  const hero = actor(-1.35, 0x242327),
    target = actor(1.45, 0xb8b5ae);
  target.base.rotation.y = Math.PI;
  studio.attachSubject([hero.base, target.base]);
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
      h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    // Maintain readable subjects in a portrait viewport without cropping the stroke.
    halfWidth = Math.max(w < 620 ? 3.55 : 4.15, 2.24 * camera.aspect);
    baseDistance =
      halfWidth /
      (camera.aspect * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    studio.resize(w, h, renderer.getPixelRatio());
    orbit.place(camera, focus, baseDistance, baseDistance);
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
    if (ray.intersectObject(target.shell, false).length > 0) {
      play(0);
      return;
    }
    const p = ray.ray.intersectPlane(floor, new T.Vector3());
    if (p) {
      const near = Math.hypot(p.x - target.base.position.x, p.z) < 1.35;
      play(near ? 0 : Math.atan2(p.z, p.x + 1.35));
    }
  }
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
    const framing = ease(0, 0.2, t) * (1 - ease(0.8, 1.16, t));
    const leftward = Math.min(1, 1 - dir.x);
    focus.x = -1.2 * leftward * (reduced ? 1 : framing);
    if (hit && !reduced)
      focus.x += 0.045 * Math.sin(t * 206) * (1 - ease(0.36, 0.51, t));
    const pullback = Math.max(0, (1.45 * fx.settings.radius) / halfWidth - 1);
    orbit.place(
      camera,
      focus,
      baseDistance * (1 + pullback * (reduced ? 1 : framing)),
      baseDistance,
    );
    if (t > 1.22) {
      idle += delta;
      if (auto && idle > 0.42) play();
    }
    studio.render();
  }
  function dispose() {
    observer.disconnect();
    orbit.dispose();
    fx.dispose();
    studio.dispose();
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
    camera,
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
