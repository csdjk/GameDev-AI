import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

const vite = await createServer({
  configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { attachQuinnOutline, quinnSteps, quinnMaterial, bindQuinnMaterial, markQuinnSlots } =
  await vite.ssrLoadModule("/skills/instanced-grass/src/quinn-npr.ts");
const { setQuinnTextured, observeQuinnStyle } = await vite.ssrLoadModule("/skills/instanced-grass/src/quinn-style.ts");
const { quinnArmor } = await vite.ssrLoadModule("/skills/instanced-grass/src/armor.ts");
const { loadQuinnMaps } = await vite.ssrLoadModule("/skills/instanced-grass/src/quinn-maps.ts");
const { createPreviewModelFromAsset } = await vite.ssrLoadModule("/website/catalog/preview-model.ts");
const { sequence } = await vite.ssrLoadModule("/website/rendering/elemental.ts");
const bytes = await readFile(new URL("../../website/public/models/Quinn.glb", import.meta.url));
const load = () => new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");

test("Quinn can switch the same skin and outline without replacing the maps or losing the pose", async t => {
  const { scene } = await load();
  const mesh = scene.getObjectByName("SKM_Quinn_Simple_LOD2");
  const maps = await loadQuinnMaps("local/", async () => new T.Texture());
  const states = [];
  const stop = observeQuinnStyle((mode, available) => states.push([mode, available]));
  t.after(() => { stop(); setQuinnTextured(true); maps.dispose(); });
  markQuinnSlots(mesh.geometry);
  mesh.material.dispose();
  const surface = mesh.material = quinnMaterial();
  bindQuinnMaterial(surface, maps.maps);
  const hull = attachQuinnOutline(mesh);
  const outline = hull.material.uniforms;
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  surface.onBeforeCompile(shader);
  const u = shader.uniforms;
  const version = surface.version;
  const pose = mesh.skeleton;
  for (const textured of [true, false, true]) {
    setQuinnTextured(textured);
    assert.equal(u.quinnTextured.value, textured);
    assert.equal(u.quinnExposure.value, textured ? 2 : 1);
    assert.equal(outline.outlineWidth.value, textured ? 1 : 1.6);
    assert.equal(outline.outlineColor.value.getHex(), textured ? 0 : 0x282832);
    assert.equal(surface.version, version);
    assert.equal(u.quinnColor1.value, maps.maps[1].map);
    assert.equal(hull.skeleton, pose);
  }
  surface.dispose();
  hull.material.dispose();
  mesh.geometry.dispose();
  mesh.skeleton.dispose();
  assert.deepEqual(states, [[true,false],[true,true],[false,true],[true,true],[true,false]]);
});

test("Quinn keeps its two UV regions and releases a partial texture set on failure", async () => {
  const { scene, animations } = await load();
  const live = new Set();
  const decode = async (url, color) => {
    assert.equal(color, url.endsWith("_D.png"));
    const texture = new T.Texture();
    live.add(texture);
    texture.addEventListener("dispose", () => live.delete(texture));
    return texture;
  };
  await assert.rejects(loadQuinnMaps("local/", (url, color) => {
    if (url.endsWith("02ID_BN.png")) throw Error("missing normal");
    return decode(url, color);
  }), /missing normal/);
  assert.equal(live.size, 0);
  const pair = await loadQuinnMaps("local/", decode);
  const model = createPreviewModelFromAsset(scene, animations, {}, pair.maps);
  const fx = sequence({ scene: new T.Scene(), previewModel: model },
    { frame: [2,2,2], duration: 4, view: [0,0,1], extent: 2, fields: [] });
  const body = fx.layer(model.geometry, "", "", "solid");
  const effect = fx.finish();
  const u = body.material.uniforms;
  for (const name of ["quinn", "sphere", "quinn"]) {
    model.setModel(name);
    effect.update(.3);
    const active = name === "quinn";
    assert.equal(u.quinnTextured.value, active);
    setQuinnTextured(false);
    assert.equal(u.quinnTextured.value, false);
    assert.equal(u.outlineWidth.value, 1.6);
    setQuinnTextured(true);
    assert.equal(u.outlineWidth.value, active ? 1 : 1.6);
    for (const i of [0, 1]) {
      assert.equal(u["quinnColor"+i].value, active ? pair.maps[i].map : null);
      assert.equal(u["quinnNormal"+i].value, active ? pair.maps[i].normalMap : null);
      assert.equal(u["quinnMSA"+i].value, active ? pair.maps[i].roughnessMap : null);
    }
    if (!active) continue;
    const slot = model.geometry.getAttribute("quinnSlot");
    assert.ok(slot.array instanceof Float32Array);
    const indices = model.geometry.index.array;
    for (let i=0; i<indices.length; i++) assert.equal(slot.getX(indices[i]), Number(i>=15777));
  }
  effect.dispose();
  assert.equal(live.size, 6);
  pair.dispose();
  assert.equal(live.size, 0);
});

test("both Quinn slots keep the point study's lighting, live blade radiance and no dissolve inputs", async () => {
  const light = {
    solarTint: { value: new T.Color() }, daylight: { value: new T.Vector2(1, 1) },
    fireLight: { value: 1 }, emberColor: { value: new T.Color(1, 0, 0) },
    fireCenter: { value: new T.Vector4() }, bladeLight: { value: new T.Vector4() },
  };
  for (const local of [false, true]) {
    const resources = new Set();
    const armor = await quinnArmor(local ? "maps/" : undefined, light, async () => {
      const texture = new T.Texture();
      resources.add(texture);
      texture.addEventListener("dispose", () => resources.delete(texture));
      return texture;
    });
    assert.equal(resources.size, local ? 6 : 0);
    assert.equal(armor.materials.length, 2);
    for (const mat of armor.materials) {
      resources.add(mat);
      mat.addEventListener("dispose", () => resources.delete(mat));
      assert.equal(mat.metalness, 0);
      assert.equal(mat.metalnessMap, null);
      const shader = { fragmentShader: T.ShaderLib.standard.fragmentShader, uniforms: {} };
      mat.onBeforeCompile(shader);
      assert.ok(shader.fragmentShader.includes(quinnSteps));
      assert.doesNotMatch(shader.fragmentShader, /_NoiseTex|_StartPoint|_Threshold|_DistanceEffect/);
      assert.ok(shader.fragmentShader.indexOf("outgoingLight += emberColor") >
        shader.fragmentShader.indexOf("outgoingLight = quinnSurface"));
      assert.equal(shader.uniforms.bladeLight, light.bladeLight);
      assert.equal(shader.uniforms.fireCenter, light.fireCenter);
      if (local) {
        setQuinnTextured(false);
        assert.equal(shader.uniforms.quinnTextured.value, false);
        assert.equal(shader.uniforms.quinnExposure.value, 1);
        setQuinnTextured(true);
        assert.equal(shader.uniforms.quinnExposure.value, 2);
      } else assert.equal(shader.uniforms.quinnExposure, undefined);
    }
    armor.dispose();
    assert.equal(resources.size, 0);
  }
});

test("one outline follows the actual skinned surface and never casts a second shadow", async () => {
  const { scene, animations } = await load();
  const mesh = scene.getObjectByName("SKM_Quinn_Simple_LOD2");
  const hull = attachQuinnOutline(mesh);
  assert.equal(hull.geometry, mesh.geometry);
  assert.equal(hull.skeleton, mesh.skeleton);
  assert.equal(hull.castShadow, false);
  assert.equal(hull.material.side, T.BackSide);
  assert.equal(hull.material.uniforms.outlineWidth.value, 1.6);
  assert.doesNotMatch(hull.material.fragmentShader, /discard/);
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(animations.find(clip => /walk/i.test(clip.name))).play();
  const a = new T.Vector3(), b = new T.Vector3();
  for (let frame = 0; frame < 60; frame++) {
    mixer.setTime(frame / 60);
    scene.updateMatrixWorld(true);
    for (let i = 0; i < mesh.geometry.attributes.position.count; i += 127) {
      mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld);
      hull.getVertexPosition(i, b).applyMatrix4(hull.matrixWorld);
      assert.ok(a.distanceTo(b) < 1e-6);
    }
  }
  hull.material.dispose();
  mesh.skeleton.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("an animated cut shares displacement and clipping, releases its hull and skips primitives", async () => {
  const { scene, animations } = await load();
  const previewModel = createPreviewModelFromAsset(scene, animations);
  const host = { scene: new T.Scene(), previewModel };
  const fx = sequence(host, { frame: [2, 2, 2], duration: 4, view: [0, 0, 1], extent: 2, fields: [] });
  const cut = "if (point3.y < baseY) discard;", shift = "pos.x += t;";
  const body = fx.layer(previewModel.geometry, shift, "col += tint;",
    "solid", 1, "", cut);
  assert.match(body.material.fragmentShader, /if\(isQuinn\) col=quinnBase/);
  const hull = body.children.find(o => o.userData.quinnOutline);
  const effect = fx.finish();
  for (const m of [body.material, hull.material]) {
    assert.ok(m.vertexShader.includes(shift));
    assert.ok(m.fragmentShader.includes(cut));
    assert.equal(m.uniforms.t, body.material.uniforms.t);
  }
  for (const model of ["quinn", "sphere", "cube", "quinn", "plane", "quinn"]) {
    previewModel.setModel(model);
    effect.update(0);
    const actor = model === "quinn";
    assert.equal(hull.visible, actor);
    assert.equal(body.material.uniforms.isQuinn.value, actor);
    const attr = hull.geometry.attributes.outlineNormal;
    if (actor) {
      const version = attr.version;
      effect.update(.5);
      assert.ok(attr.version > version);
      assert.ok(attr.array.every(Number.isFinite));
    } else assert.equal(attr, undefined);
  }
  let releases = 0;
  hull.material.addEventListener("dispose", () => releases++);
  effect.dispose();
  assert.equal(releases, 1);
  assert.equal(host.scene.children.length, 0);
});
