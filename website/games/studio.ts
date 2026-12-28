import * as T from "three";
import { acquirePreviewRuntime } from "../ui/preview-runtime";
import { Film, H, clamp, pressureRadius, type Point } from "./film";
import { displayTexture } from "./display";
import deviceSource from "./device.glsl?raw";
import protectorSource from "./protector.glsl?raw";

// Phone coordinates start in the top-left. Both passes and the gesture
// solver use the same scale, even when the viewport turns mid-round.
const vertexShader = `
  uniform vec2 extent;
  varying vec2 phone;
  void main(){
    phone=vec2(.5,1.05)+position.xy*vec2(.5,-.5)*extent;
    gl_Position=vec4(position.xy,0.,1.);
  }`;

export function createStudio(host: HTMLElement) {
  const lease = acquirePreviewRuntime({ alpha: true, antialias: true });
  const { renderer } = lease;
  const canvas = renderer.domElement;
  host.prepend(canvas);
  const camera = new T.Camera();
  const lock = displayTexture();
  const rt = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const airMap = new T.DataTexture(null, 1, 1, T.RedFormat);
  airMap.magFilter = airMap.minFilter = T.LinearFilter;
  const extent = new T.Vector2();
  const light = new T.Vector2(),
    aim = new T.Vector2();
  const finger = new T.Vector3();
  const uniforms = {
    clockFace: { value: lock.map },
    palette: { value: 0 },
    extent: { value: extent },
    light: { value: light },
    finger: { value: finger },
    shift: { value: new T.Vector2() },
    turn: { value: new T.Vector2(1, 0) },
    peeled: { value: 0 },
    contact: { value: 0 },
    focusX: { value: 0.5 },
    aligning: { value: false },
    lifting: { value: false },
    reach: { value: pressureRadius },
    sheen: { value: 1 },
    texel: { value: new T.Vector2() },
    back: { value: rt.texture },
    airMap: { value: airMap },
  };
  const geometry = new T.PlaneGeometry(2, 2);
  function pass(fragmentShader: string, transparent = false) {
    const mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
        transparent,
        depthTest: false,
        depthWrite: false,
      }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }
  const device = pass(deviceSource);
  const surface = pass(protectorSource, true);
  let baked = false,
    size = 1,
    previous: Film["air"] | undefined;
  let lastClear = false;
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    // Keep the loose sheet and pull tab in reach even before alignment.
    size = Math.min(w / 1.38, h / 2.38);
    extent.set(w / size, h / size);
    host.style.setProperty("--unit", size + "px");
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    rt.setSize(canvas.width, canvas.height);
    baked = false;
  }
  resize();
  lease.observeSize(host, resize);
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      baked = false;
      airMap.needsUpdate = true;
      lock.map.needsUpdate = true;
    },
    { signal: lease.signal },
  );
  let failing: string | undefined;
  renderer.debug.onShaderError = (gl, program, vert, frag) => {
    failing = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vert), gl.getShaderInfoLog(frag)].join("\n");
  };
  lease.defer(() => {
    geometry.dispose();
    device.material.dispose();
    surface.material.dispose();
    airMap.dispose();
    rt.dispose();
    lock.map.dispose();
  });

  return {
    lease,
    canvas,
    toPhone(p: Point): Point {
      return { x: 0.5 + p.x * extent.x * 0.5, y: H * 0.5 - p.y * extent.y * 0.5 };
    },
    aim(x: number, y: number) {
      aim.set(clamp(x / size, -1, 1), clamp(y / size, -1, 1));
    },
    wallpaper() {
      uniforms.palette.value = (uniforms.palette.value + 1) % 3;
      baked = false;
    },
    draw(film: Film, dt: number, changed: boolean, clock: boolean, motion: boolean) {
      if (clock && lock.update(new Date(), document.documentElement.lang)) baked = false;
      if (previous !== film.air) {
        airMap.image = { data: film.air.data, width: film.air.width, height: film.air.height };
        uniforms.texel.value.set(1 / film.air.width, 1 / film.air.height);
        previous = film.air;
        airMap.needsUpdate = true;
        changed = true;
      }
      if (changed) {
        if (film.step === "lay" || film.step === "press") airMap.needsUpdate = true;
        uniforms.shift.value.set(film.offset.x, film.offset.y);
        uniforms.turn.value.set(Math.cos(film.angle), Math.sin(film.angle));
        uniforms.peeled.value = film.backing;
        uniforms.contact.value = film.front;
        uniforms.focusX.value = film.focusX;
        uniforms.aligning.value = film.step === "align";
        uniforms.lifting.value = film.step === "lifting";
      }
      const touch = film.step === "lay" || film.step === "press" ? film.finger : undefined;
      if (touch && (finger.x !== touch.x || finger.y !== touch.y)) {
        finger.set(touch.x, touch.y, finger.z);
        changed = true;
      }
      const target = touch ? 1 : 0;
      if (finger.z !== target) {
        finger.z = motion ? target + (finger.z - target) * Math.exp(-dt * (touch ? 42 : 19)) : target;
        if (Math.abs(finger.z - target) < 0.004) finger.z = target;
        changed = true;
      }
      if (!light.equals(aim)) {
        if (!motion || light.distanceToSquared(aim) < 0.00001) light.copy(aim);
        else light.lerp(aim, 1 - Math.exp(-dt * 18));
        changed = true;
      }
      if (lastClear !== film.clear) {
        lastClear = film.clear;
        uniforms.sheen.value = lastClear && motion ? 0 : 1;
        changed = true;
      }
      if (uniforms.sheen.value < 1) {
        uniforms.sheen.value = motion ? Math.min(1, uniforms.sheen.value + dt * 1.4) : 1;
        changed = true;
      }
      if (!baked) {
        renderer.setRenderTarget(rt);
        renderer.render(device, camera);
        renderer.setRenderTarget(null);
        baked = true;
        changed = true;
      }
      if (!changed) return;
      renderer.render(surface, camera);
      if (failing) throw new Error(failing);
    },
  };
}
