import * as T from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { createStudioBloom } from "../../ink-slash/src/studio-bloom";
import paths from "./layers.json";
import original from "./print.webp";
import sky from "./background.webp";
import robe from "./repair.webp";
import vertexShader from "./print.vert.glsl?raw";
import fragmentShader from "./foil.frag.glsl?raw";

const W = 1024,
  H = 1536;
const distance = 6.5;
export const parts = ["all", "background", "figure", "blade", "chips", "frame"] as const;
export type Part = (typeof parts)[number];

export async function loadArt() {
  return Promise.all(
    [original, sky, robe].map(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      if (image.naturalWidth !== W || image.naturalHeight !== H)
        throw new Error("Mismatched plate dimensions");
      return image;
    }),
  );
}

// All dies share the original print's pixel grid. A channel can overlap another
// where a foreground object conceals part of the image underneath.
function dies() {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rgba = new Uint8Array(W * H * 4);
  const light = new Uint8Array(W * H * 4);
  ctx.lineJoin = "round";
  // Keep light on its own die. R holds the red orb, GBA the silhouette,
  // sword and shard strokes. These share the exact paths used to cut the art.
  for (const [i, part] of (["figure", "blade", "chips", "frame", "light"] as const).entries()) {
    const path = new Path2D(paths[part]);
    ctx.clearRect(0, 0, W, H);
    ctx.fill(path, "evenodd");
    const data = ctx.getImageData(0, 0, W, H).data;
    for (let j = 0; j < data.length; j += 4) {
      if (part === "light") light[j] = data[j + 3];
      else rgba[j + i] = data[j + 3];
    }
    if (i < 3) {
      ctx.clearRect(0, 0, W, H);
      ctx.lineWidth = [5, 4, 3][i];
      ctx.stroke(path);
      const stroke = ctx.getImageData(0, 0, W, H).data;
      for (let j = 0; j < stroke.length; j += 4) light[j + i + 1] = stroke[j + 3];
    }
  }
  return [new T.DataTexture(rgba, W, H), new T.DataTexture(light, W, H)];
}

// Store distance along each closed cut once. Nearest sampling keeps the end
// of a loop from interpolating through half a turn at the seam. The separate
// full-resolution stroke mask still defines the exact coverage of the foil.
function contourPhases() {
  const w = W / 2,
    h = H / 2;
  const data = new Uint8Array(w * h * 4);
  const nearest = new Float32Array(w * h);
  const svg = new SVGLoader();
  const point = new T.Vector2();
  for (const [channel, part] of (["figure", "blade", "chips"] as const).entries()) {
    nearest.fill(Infinity);
    const shape = svg.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${paths[part]}"/></svg>`);
    for (const [island, cut] of shape.paths[0].subPaths.entries()) {
      // Walk the polyline once, including the closing edge of each loop.
      const points = cut.getPoints(16);
      const lengths = [0];
      for (let k = 1; k < points.length; k++)
        lengths.push(lengths[k - 1] + points[k].distanceTo(points[k - 1]));
      const length = lengths[lengths.length - 1];
      const samples = Math.ceil(length / 2);
      const laps = Math.max(1, Math.round(length / [1260, 1140, 600][channel]));
      let end = 1;
      for (let i = 0; i < samples; i++) {
        const t = i / samples;
        while (lengths[end] < length * t) end++;
        const fraction = (length * t - lengths[end - 1]) / (lengths[end] - lengths[end - 1]);
        point.lerpVectors(points[end - 1], points[end], fraction);
        const x = point.x / 2 - 0.5,
          y = point.y / 2 - 0.5;
        const phase = (laps * t + 0.382 * island + 0.21 * channel) % 1;
        for (let row = Math.max(0, Math.ceil(y - 4)); row <= Math.min(y + 4, h - 1); row++) {
          for (let col = Math.max(0, Math.ceil(x - 4)); col <= Math.min(x + 4, w - 1); col++) {
            const index = row * w + col;
            const d = (x - col) ** 2 + (y - row) ** 2;
            if (d >= nearest[index]) continue;
            nearest[index] = d;
            data[index * 4 + channel] = Math.round(phase * 255);
            if (channel === 0) data[index * 4 + 3] = island === 0 ? 255 : 95;
          }
        }
      }
    }
  }
  const texture = new T.DataTexture(data, w, h);
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}

export type Settings = {
  yaw: number;
  pitch: number;
  depth: number;
  foil: number;
  sparkle: number;
  outline: number;
  bloom: number;
  speed: number;
  part: Part;
};

export function createPrint(images: HTMLImageElement[]) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.1, 16);
  const [art, background, repair, masks, light] = [...images.map((image) => new T.Texture(image)), ...dies()];
  for (const texture of [art, background, repair, masks, light]) {
    texture.flipY = true;
    texture.generateMipmaps = true;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.magFilter = T.LinearFilter;
    texture.needsUpdate = true;
  }
  const phases = contourPhases();
  const shared = {
    art: { value: art },
    background: { value: background },
    repair: { value: repair },
    masks: { value: masks },
    lightMask: { value: light },
    phaseMap: { value: phases },
    seconds: { value: -1 },
    distanceToPrint: { value: distance },
    foil: { value: 0 },
    sparkle: { value: 0 },
    outline: { value: 0 },
    depth: { value: 0 },
    composite: { value: true },
  };

  // Flat plates only need two triangles. Share the relief mesh for the hem
  // and the shards.
  const sheet = new T.PlaneGeometry(2, 3);
  const relief = new T.PlaneGeometry(2, 3, 48, 64);
  const geometry = { background: sheet, frame: sheet, figure: relief, chips: relief, blade: sheet };
  const heights = { background: -0.196, figure: 0.076, blade: 0.182, chips: 0.238, frame: 0 };
  const layers = (["background", "figure", "blade", "frame", "chips"] as const).map((part, i) => {
    const material = new T.ShaderMaterial({
      uniforms: { ...shared, height: { value: heights[part] } },
      defines: { [part.toUpperCase() + "_PLATE"]: 1 },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new T.Mesh(geometry[part], material);
    mesh.renderOrder = i + 1;
    mesh.name = part;
    scene.add(mesh);
    return mesh;
  });

  // Thin laminated edge, visible at oblique angles only.
  const edge = new T.Mesh(
    new T.BoxGeometry(2, 3, 0.024),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying float face;
        void main() {
          // Fade edge-on metal as its projected thickness drops below a pixel.
          float angle = dot(normal, normalize(cameraPosition - position));
          face = (1. - abs(normal.z)) * smoothstep(.025, .34, angle);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying float face;
        layout(location=1) out vec4 emission;
        void main() {
          gl_FragColor = vec4(mix(vec3(.1, .07, .06), vec3(.79, .54, .21), face), 1.);
          emission = vec4(0., 0., 0., 1.);
        }`,
    }),
  );
  edge.position.z = -0.012;
  scene.add(edge);

  // One geometry pass writes the print and its registered highlights together.
  // Normal alpha blending masks light behind opaque layers before blurring.
  const target = new T.WebGLRenderTarget(1, 1, { count: 2, depthBuffer: false, samples: 2 });
  const bloom = createStudioBloom(T.UnsignedByteType, 0.025, false);
  const viewport = new T.Vector4();
  bloom.controls.bloomRadius.apply(0.82);
  const resolve = new T.ShaderMaterial({
    uniforms: {
      printColor: { value: target.textures[0] },
      halo: { value: target.textures[1] },
      intensity: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec2 coords;
      uniform sampler2D printColor, halo;
      uniform float intensity;
      void main() {
        vec4 base = texture2D(printColor, coords);
        vec3 blur = texture2D(halo, coords).rgb;
        float peak = max(blur.r, max(blur.g, blur.b));
        vec3 glow = blur * ((1. - exp2(-intensity * peak)) / max(.0001, peak));
        // The framebuffer is premultiplied. Keep the alpha of transparent PNGs.
        gl_FragColor = vec4(base.rgb + (base.a - base.rgb) * glow, base.a);
      }`,
  });
  const quad = new FullScreenQuad(resolve);

  function render(
    renderer: T.WebGLRenderer,
    state: Settings,
    width: number,
    height: number,
    proof = false,
    seconds = -1,
  ) {
    const a = T.MathUtils.degToRad(state.yaw);
    const b = T.MathUtils.degToRad(state.pitch);
    camera.position.set(
      distance * Math.sin(a) * Math.cos(b),
      distance * Math.sin(b),
      distance * Math.cos(a) * Math.cos(b),
    );
    camera.lookAt(0, 0, 0);
    const scale = proof ? width / 2 : Math.max(1, Math.floor(Math.min(height / 3.38, width / 2.26)));
    // Skip empty stage space in the bloom passes. Crop by even pixel
    // counts to keep the same pixel centres with Bloom disabled or enabled.
    const lit = !proof && state.bloom > 0 && state.foil > 0 && (a !== 0 || b !== 0 || seconds >= 0);
    const left = lit ? Math.max(0, Math.floor((width - scale * 2.26) / 2)) : 0;
    const bottom = lit ? Math.max(0, Math.floor((height - scale * 3.38) / 2)) : 0;
    const w = width - 2 * left;
    const h = height - 2 * bottom;
    camera.aspect = w / h;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * distance * scale)));
    camera.updateProjectionMatrix();
    shared.depth.value = state.depth / 100;
    shared.foil.value = state.foil / 100;
    shared.sparkle.value = state.sparkle / 100;
    shared.outline.value = state.outline / 100;
    shared.seconds.value = proof ? -1 : seconds;
    shared.composite.value = state.part === "all";
    for (const layer of layers) layer.visible = state.part === "all" || state.part === layer.name;
    edge.visible = !proof && state.part === "all";
    if (!lit) {
      renderer.render(scene, camera);
      return;
    }
    target.setSize(w, h);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      resolve.uniforms.halo.value = bloom.render(target.textures[1], w, h, false, (pass, level) => {
        renderer.setRenderTarget(level);
        quad.material = pass;
        quad.render(renderer);
      });
    } finally {
      renderer.setRenderTarget(previous);
    }
    resolve.uniforms.intensity.value = state.bloom * 0.048;
    quad.material = resolve;
    renderer.getViewport(viewport);
    try {
      renderer.setViewport(left, bottom, w, h);
      quad.render(renderer);
    } finally {
      renderer.setViewport(viewport);
    }
  }
  return {
    render,
    dispose() {
      for (const t of [art, background, repair, masks, light, phases]) t.dispose();
      for (const layer of layers) layer.material.dispose();
      sheet.dispose();
      relief.dispose();
      edge.geometry.dispose();
      edge.material.dispose();
      target.dispose();
      bloom.dispose();
      resolve.dispose();
      quad.dispose();
    },
  };
}
