import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { createStudio, createStudioCamera } from "../catalog/studio";
import type { createPrint, Settings } from "../../skills/parallax-foil/src/index";

export function previewPixels(surface: HTMLElement) {
  // Snap the two edges independently, as the browser does when it lays out
  // a fractional grid track. A one-pixel stretch softens the whole print.
  const rect = surface.getBoundingClientRect();
  const ratio = Math.min(3, window.devicePixelRatio);
  const px = (edge: number) => Math.round(edge * ratio);
  return [px(rect.right) - px(rect.left), px(rect.bottom) - px(rect.top)];
}

// Keep the studio at display resolution. Only the small rectangle containing
// the print needs the extra samples for hairlines, lettering and foil.
export function createFoilStudio(renderer: T.WebGLRenderer, print: ReturnType<typeof createPrint>) {
  const scene = new T.Scene();
  const camera = createStudioCamera();
  const studio = createStudio(renderer, scene, camera, "parallax-foil");
  const printTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const plate = { value: printTarget.texture };
  const projector = new T.Matrix4();
  const inverse = new T.Quaternion();
  const viewport = new T.Vector4();
  const pixel = new T.Vector2();
  let width = 0,
    height = 0;

  // The observer stays above the studio floor. Rotate the physical card by
  // the inverse of the print camera so its shadow and mirror follow the drag.
  camera.position.set(0, 1.35, 6.3).setLength(print.distance);
  camera.lookAt(0, 0, 0);
  const card = new T.Mesh(
    new T.PlaneGeometry(2, 3),
    new T.ShaderMaterial({
      uniforms: { plate, projector: { value: projector } },
      side: T.DoubleSide,
      depthWrite: false,
      vertexShader: `
      uniform mat4 projector;
      varying vec3 projected;
      void main() {
        projected = (projector * vec4(position, 1.)).xyw;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      varying vec3 projected;
      uniform sampler2D plate;
      void main() {
        vec4 c = texture2D(plate, .5 + .5 * projected.xy / projected.z);
        gl_FragColor = vec4(pow(c.rgb, vec3(2.2)), c.a);
      }`,
    }),
  );
  // Studio reflections are linear. The main view is composited separately
  // after the studio's tone mapper, preserving the authored print colours.
  card.onBeforeRender = (_renderer, _scene, view) => {
    card.material.colorWrite = view !== camera;
  };
  scene.add(card);
  studio.attachSubject(
    [card],
    new T.Box3(new T.Vector3(-1, -1.5, -0.02), new T.Vector3(1, 1.5, 0.02)),
    -1.52,
  );

  const resolve = new T.ShaderMaterial({
    uniforms: { plate, pixel: { value: pixel } },
    transparent: true,
    premultipliedAlpha: true,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D plate;
      uniform vec2 pixel;
      varying vec2 coords;
      void main() {
        vec4 c = texture2D(plate, coords);
        vec4 l = texture2D(plate, coords - vec2(pixel.x, 0.));
        vec4 r = texture2D(plate, coords + vec2(pixel.x, 0.));
        vec4 u = texture2D(plate, coords + vec2(0., pixel.y));
        vec4 d = texture2D(plate, coords - vec2(0., pixel.y));
        // Restore local contrast lost to minification. Limit overshoot and
        // never sharpen a cut-out against its transparent neighbours.
        vec3 detail = c.rgb - .25 * (l.rgb + r.rgb + u.rgb + d.rgb);
        float solid = smoothstep(.94, 1., min(c.a, min(min(l.a, r.a), min(u.a, d.a))));
        c.rgb = clamp(c.rgb + solid * clamp(.49 * detail, -.068, .068), 0., c.a);
        gl_FragColor = c;
      }`,
  });
  const quad = new FullScreenQuad(resolve);

  function preview(state: Settings, w: number, h: number, seconds: number) {
    const scale = Math.max(1, Math.floor(Math.min(h / 3.38, w / 2.26)));
    const sampleScale = Math.max(scale, Math.min(512, 2 * scale));
    if (width !== w || height !== h) {
      width = w;
      height = h;
      studio.resize(w, h, 1);
      camera.aspect = w / h;
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * camera.position.length() * scale)));
      camera.updateProjectionMatrix();
      // At 2x, one bilinear read integrates exactly four source samples.
      const align = sampleScale === 2 * scale ? 2 : 1;
      const extent = (span: number) => align * Math.ceil((sampleScale * span) / align);
      printTarget.setSize(extent(2.26), extent(3.38));
    }
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(printTarget);
      print.render(renderer, state, printTarget.width, printTarget.height, false, seconds);
    } finally {
      renderer.setRenderTarget(previous);
    }
    card.visible = state.part === "all";
    card.quaternion.copy(camera.quaternion).multiply(inverse.copy(print.camera.quaternion).invert());
    projector.multiplyMatrices(print.camera.projectionMatrix, print.camera.matrixWorldInverse);
    studio.render();

    const vw = Math.round((printTarget.width * scale) / sampleScale);
    const vh = Math.round((printTarget.height * scale) / sampleScale);
    pixel.set(1 / vw, 1 / vh);
    const clear = renderer.autoClear;
    renderer.getViewport(viewport);
    try {
      renderer.autoClear = false;
      renderer.setViewport(Math.floor((w - vw) / 2), Math.floor((h - vh) / 2), vw, vh);
      quad.render(renderer);
    } finally {
      renderer.setViewport(viewport);
      renderer.autoClear = clear;
    }
  }

  return {
    preview,
    render: print.render,
    dispose() {
      studio.dispose();
      card.geometry.dispose();
      card.material.dispose();
      printTarget.dispose();
      resolve.dispose();
      quad.dispose();
      print.dispose();
    },
  };
}
