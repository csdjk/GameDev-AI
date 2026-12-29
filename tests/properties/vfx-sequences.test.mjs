import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import * as T from "three";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());

test("vfx-black-hole samples the current view and restores the host after an MSAA resolve", async () => {
  const { createDemo } = await vite.ssrLoadModule("/skills/vfx-black-hole/src/index.ts");
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const demo = createDemo({ scene, camera });
  const lens = scene.children[0].children.find(m => m.material.fragmentShader.includes("sceneColor"));
  const { sceneColor, frameSize } = lens.material.uniforms;
  const studio = new T.WebGLRenderTarget(320, 180, { type: T.HalfFloatType, samples: 4 });
  let target = studio, read = "previous", copies = 0, resolved;
  const gl = {
    DRAW_FRAMEBUFFER_BINDING: 1, READ_FRAMEBUFFER_BINDING: 2,
    getParameter(key) { return key === 1 ? "studio" : read; },
    bindFramebuffer(_, value) { read = value; },
    blitFramebuffer() {
      assert.equal(read, "studio");
      assert.notEqual(target, studio);
      resolved = target;
    },
  };
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(value) { target = value; },
    getContext: () => gl,
    copyFramebufferToTexture() { copies++; },
  };
  const draw = (view = camera) => lens.onBeforeRender(renderer, scene, view);
  let released = 0;
  try {
    demo.update(2.36);
    draw(camera.clone());
    assert.equal(sceneColor.value, null);
    draw();
    assert.equal(target, studio);
    assert.equal(read, "previous");
    assert.equal(sceneColor.value, resolved.texture);
    assert.equal(resolved.texture.type, studio.texture.type);
    resolved.addEventListener("dispose", () => released++);
    gl.blitFramebuffer = () => { throw Error("resolve failed"); };
    assert.throws(() => draw(), /resolve failed/);
    assert.equal(target, studio);
    assert.equal(read, "previous");
    studio.samples = 0;
    draw();
    assert.equal(released, 1);
    const first = sceneColor.value;
    first.addEventListener("dispose", () => released++);
    draw();
    assert.equal(copies, 2);
    assert.equal(sceneColor.value, first);
    studio.setSize(128, 256);
    draw();
    assert.deepEqual(frameSize.value.toArray(), [128, 256]);
    assert.equal(released, 2);
    sceneColor.value.addEventListener("dispose", () => released++);
  } finally {
    demo.dispose();
    studio.dispose();
  }
  assert.equal(released, 3);
});

const sequences = [
  "vfx-black-hole", "vfx-colorful-big-explosion", "vfx-dark-lightning",
  "vfx-dark-pillar-burst", "vfx-dimensional-rend",
];

for (const slug of sequences) {
  test(`${slug} supports seeking, variable playback and clean removal`, async () => {
    const { createDemo } = await vite.ssrLoadModule(`/skills/${slug}/src/index.ts`);
    const entry = JSON.parse(readFileSync(`skills/${slug}/entry.json`, "utf8"));
    const defaults = Object.fromEntries(entry.controls.map(c => [c.key, c.default]));
    const scene = new T.Scene(), other = new T.Group();
    scene.add(other);
    const effect = createDemo({ scene, camera: new T.PerspectiveCamera() });
    const { duration, advance } = effect.timeline;
    const { peak } = entry.elemental;
    const resources = new Set();
    const meshes = [];
    scene.traverse(node => {
      if (!node.isMesh) return;
      meshes.push(node);
      resources.add(node.geometry).add(node.material);
    });
    assert(meshes.length > 0);
    for (const resource of resources) {
      resource.addEventListener("dispose", () => assert(resources.delete(resource)));
    }
    try {
      assert(peak > 0 && peak < duration);
      assert(effect.layout.motion.containsBox(effect.layout.framing));
      if (effect.layout.kind === "grounded") {
        assert.equal(effect.layout.supportY, 0);
        assert(effect.studioBounds.equals(effect.layout.framing));
        const lights = meshes.filter(m => m.renderOrder === 3);
        assert(lights.length > 0);
        for (const { material } of lights) {
          assert.equal(material.blending, T.CustomBlending);
          assert.equal(material.blendSrc, T.SrcAlphaFactor);
          assert.equal(material.blendDst, T.OneFactor);
          assert.equal(material.blendSrcAlpha, T.ZeroFactor);
          assert.equal(material.blendDstAlpha, T.OneFactor);
        }
      }
      for (const playRate of [0.1, 1, 2]) {
        effect.set({ ...defaults, playRate });
        const step = advance(duration - 0.005, 0.1);
        assert(Math.abs(step - (0.1 * playRate - 0.005)) < 1e-9);
      }
      effect.set(defaults);
      const visibleAt = time => {
        effect.update(time);
        return meshes.filter(mesh => mesh.visible).map(mesh => mesh.uuid);
      };
      const visible = visibleAt(peak);
      assert(visible.length > 0);
      if (slug === "vfx-dimensional-rend") {
        const shadow = meshes.find(m => visible.includes(m.uuid) && m.material.transparent && m.geometry.hasAttribute("pivot")
          && m.material.blending === T.NormalBlending && !m.material.transmission);
        assert(shadow && !shadow.material.depthWrite);
        assert(!visibleAt(1.82).includes(shadow.uuid));
      }
      visibleAt(duration - 0.01);
      visibleAt(0);
      assert.deepEqual(visibleAt(peak), visible);
      assert.deepEqual(visibleAt(duration + peak), visible);
    } finally {
      effect.dispose();
    }
    assert.deepEqual(scene.children, [other]);
    assert.equal(resources.size, 0);
  });
}
