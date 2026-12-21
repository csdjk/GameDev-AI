import * as T from "three";
import type { WebGLContext, PreviewEffect } from "../../../website/rendering/effect";
import type { createPrint, Part, Settings } from "./index";
import frontShader from "./surface.frag.glsl?raw";
import { createReverse } from "./reverse";

// A slight lean leaves room to see the print square-on above the studio floor.
const lean = T.MathUtils.degToRad(8);
const axis = new T.Vector3(1, 0, 0);
export function printDirection(yaw: number, pitch: number) {
  return new T.Vector3().setFromSphericalCoords(1, T.MathUtils.degToRad(90 - pitch), T.MathUtils.degToRad(yaw))
    .applyAxisAngle(axis, -lean);
}

const vertexShader = `
  varying vec2 st;
  varying vec3 localEye;
  void main() {
    st = uv;
    localEye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const edgeShader = `
  varying vec2 st;
  varying vec3 localEye;
  uniform bool exporting;
  void main() {
    float stripe = .5 + .5 * cos(25.133 * st.x);
    float polish = pow(.5 + .5 * cos(st.y * 7. + normalize(localEye).x * 12.), 6.);
    vec3 brass = mix(vec3(.33,.12,.025), vec3(1.,.76,.35), .4 * stripe + .6 * polish);
    gl_FragColor = vec4(exporting ? brass : brass * brass, 1.);
  }`;

export function mountCard(
  { scene, renderer, camera }: WebGLContext,
  print: ReturnType<typeof createPrint>,
  backArt: HTMLImageElement,
) {
  const surface = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
    anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
  });
  const exporting = { value: false };
  const front = new T.ShaderMaterial({
    uniforms: { plate: { value: surface.texture }, exporting }, vertexShader, fragmentShader: frontShader,
  });
  const reverse = createReverse(backArt, exporting, surface.texture.anisotropy);
  const sides = new T.ShaderMaterial({ vertexShader, fragmentShader: edgeShader, uniforms: { exporting } });
  const solid = new T.BoxGeometry(2, 3, .024);
  const sheet = new T.PlaneGeometry(2, 3);
  const card = new T.Mesh<T.BufferGeometry, T.Material | T.Material[]>(solid, [sides, sides, sides, sides, front, reverse.material]);
  const laminate = card.material;
  card.rotation.x = -lean;
  card.name = "Foil card";
  card.castShadow = true;
  scene.add(card);
  const bounds = new T.Box3().setFromObject(card);
  const eye = new T.Vector3(), size = new T.Vector2();
  const clear = new T.Color();
  const state = { part: "all" } as Settings;
  let seconds = 0;

  // The same offscreen pass supplies the live face and transparent proofs.
  // Never clear or resize the host canvas to create an export.
  function into(target: T.WebGLRenderTarget, draw: () => void) {
    const previous = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    try {
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      draw();
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
    }
  }
  function drawPrint() {
    print.render(renderer, state, surface.width, surface.height, false, seconds);
  }
  function update(time: number) {
    seconds = time * state.speed / 100;
    reverse.update(seconds);
    // Keep the complete direction. The print handles grazing rays in its own plane.
    eye.copy(camera.position).applyAxisAngle(axis, lean);
    if (eye.z <= 0 && state.part === "all") return;
    const z = Math.abs(eye.z);
    state.yaw = T.MathUtils.radToDeg(Math.atan2(eye.x, z));
    state.pitch = T.MathUtils.radToDeg(Math.atan2(eye.y, Math.hypot(eye.x, z)));
    renderer.getDrawingBufferSize(size);
    const scale = Math.min(size.x / 2.26, size.y / 3.38);
    const density = Math.max(1, Math.ceil(scale), Math.min(512, 2 * Math.floor(scale)));
    surface.setSize(2 * density, 3 * density);
    into(surface, drawPrint);
  }

  function snapshot(part?: Part, width = part ? 1024 : 1440) {
    const height = width * 1.5;
    const target = new T.WebGLRenderTarget(width, height, { samples: part ? 0 : 2 });
    const pixels = new Uint8Array(width * height * 4);
    try {
      into(target, () => {
        if (part) {
          print.render(renderer, { ...state, part, yaw: 0, pitch: 0 }, width, height, true);
          return;
        }
        const view = camera.clone();
        view.aspect = width / height;
        view.setFocalLength(35);
        view.position.setLength(1.85 / Math.tan(T.MathUtils.degToRad(view.fov / 2)));
        view.lookAt(0, 0, 0);
        view.updateProjectionMatrix();
        exporting.value = true;
        renderer.render(card, view);
      });
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    } finally {
      exporting.value = false;
      target.dispose();
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const data = ctx.createImageData(width, height);
    const stride = width * 4;
    for (let y = 0; y < height; ++y) {
      const row = (height - 1 - y) * stride;
      data.data.set(pixels.subarray(row, row + stride), y * stride);
    }
    // The geometry pass uses premultiplied alpha, Canvas ImageData uses straight RGB.
    for (let i = 0; i < data.data.length; i += 4) {
      const alpha = data.data[i + 3];
      if (!alpha || alpha === 255) continue;
      for (let c = i; c < i + 3; ++c) data.data[c] *= 255 / alpha;
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
  }

  function releaseGPU() {
    solid.dispose();
    sheet.dispose();
    front.dispose();
    reverse.dispose();
    sides.dispose();
    surface.dispose();
    print.dispose();
  }
  renderer.domElement.addEventListener("webglcontextlost", releaseGPU);

  return {
    homeOffset: printDirection(-17, 4),
    layout: { kind: "grounded", motion: bounds, clearance: .02 },
    set(values) {
      Object.assign(state, values);
      reverse.set(state);
      const isolated = state.part !== "all";
      card.geometry = isolated ? sheet : solid;
      card.material = isolated ? front : laminate;
      card.castShadow = !isolated;
      front.side = isolated ? T.DoubleSide : T.FrontSide;
      front.transparent = isolated;
      front.depthWrite = !isolated;
    },
    snapshot,
    update,
    dispose() {
      renderer.domElement.removeEventListener("webglcontextlost", releaseGPU);
      card.removeFromParent();
      releaseGPU();
    },
  } satisfies PreviewEffect & { snapshot: typeof snapshot };
}
