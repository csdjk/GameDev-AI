import * as T from "three";
import { tuningControls } from "./tuning";
import { createPreviewPrimitive } from "../catalog/preview-model";
import { fieldControls } from "../../skills/instanced-grass/src/field-controls";
import { createMeadow } from "../../skills/instanced-grass/src/meadow";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { bindUrpWater } from "./water-input";
import { createSsprCourtyard, ssprFloorY } from "./sspr-courtyard";
import { installSspr } from "./sspr";
import { installSsr } from "./ssr";
import { createWetFloor } from "./wet-floor";
import { bindCanvasTap } from "../ui/canvas-tap";
import { bindFurDrag } from "./fur-drag";
import type { Values } from "../catalog/data";
import type { WebGLContext, PreviewEffect } from "../rendering/effect";
import type { UrpEntry } from "./catalog";
import { distanceTexture, surfaceMaterial, type Controls } from "./surfaces";
import {
  cloud,
  fur,
  lightning,
  mirror,
  rain,
  texturedAnimation,
} from "./geometry";
import {
  calibration,
  heightfield,
  outlined,
  probes,
  transparency,
  textureBake,
} from "./special";
import { cloudShells } from "./cloud-shells";
import { fireTrail, starfieldCrack } from "./trails";
import { releaseAll } from "../rendering/resources";
import { createPatternPreview } from "./pattern-preview";
import { createPbrPreview } from "./pbr-preview";
import { sampleFinish } from "./sample-finish";
import { studyBackdrop } from "./study-backdrop";
import { postSubject } from "./post-subject";
import { nativeSubjects } from "./specimens";
import { installUrpPreviewModel } from "./preview-model";
import { installPost, isPost } from "./post";
import { usesPostReferenceImage } from "./post-input";
import { createPostReferenceImage } from "../catalog/post-reference-image";
import { paintCan, workshop, worleySlice } from "./bundled";

type Context = Pick<WebGLContext, "renderer" | "scene" | "camera" | "setPostEffect">
  & Partial<Pick<WebGLContext, "requestDraw">>;
const ball = () => new T.SphereGeometry(0.78, 64, 40);
const standard = (color: number, r = 0.45, m = 0.1) =>
  new T.MeshStandardMaterial({ color, roughness: r, metalness: m });
function subjects(host: T.Group) {
  const a = new T.Mesh(createPreviewPrimitive("sphere").center().scale(.44,.44,.44), standard(0x38809d,.24,.47));
  a.position.set(-0.48, -0.09, 0.16);
  const b = new T.Mesh(
    new RoundedBoxGeometry(0.71, 0.93, 0.61, 4, 0.07),
    standard(0xca7144, 0.32, 0.12),
  );
  b.position.set(0.43, -0.16, -0.16);
  b.rotation.y = 0.32;
  const gold = standard(0xdec667,.21,.78);
  const shackle = new T.Mesh(new T.TorusGeometry(.251,.069,24,64),gold);
  shackle.position.set(0,.46,0);
  b.add(shackle);
  for (const y of [-.34,.34]) {
    const trim = new T.Mesh(new RoundedBoxGeometry(.72,.031,.62,3,.012),gold);
    trim.position.y=y;
    b.add(trim);
  }
  host.add(a,b);
  return b;
}
export async function createUrpEffect(ctx: Context, item: UrpEntry): Promise<PreviewEffect> {
  if (["hex", "bands", "dither"].includes(item.kernel))
    return createPatternPreview(ctx.scene, item, surfaceMaterial);
  if (item.kernel === "pbr") return createPbrPreview(ctx.scene, item, () => {
    const material = standard(0xffffff);
    sampleFinish(material, "pbr");
    return material;
  });
  const root = new T.Group();
  root.name = item.title.en;
  ctx.scene.add(root);
  const cleanups: Array<() => void> = [];
  let retired = false;
  function dispose() {
    if (retired) return;
    retired = true;
    const clean = releaseAll(cleanups.splice(0));
    root.removeFromParent();
    const owned = new Set<{ dispose(): void }>();
    root.traverse(obj => {
      const mesh = obj as T.Mesh;
      if (mesh.geometry) owned.add(mesh.geometry);
      if (mesh.material)
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) owned.add(mat);
      if (obj instanceof T.InstancedMesh) owned.add(obj);
    });
    if (!releaseAll([...owned].map(resource => () => resource.dispose())) || !clean)
      throw Error("Failed to release URP preview " + item.id);
  }
  try {
    return await buildUrpEffect(ctx, item, root, cleanups, dispose);
  } catch (error) {
    // Preserve the loader error even if an already-created resource also fails.
    releaseAll([dispose]);
    throw error;
  }
}

async function buildUrpEffect(ctx: Context, item: UrpEntry, root: T.Group,
  cleanups: Array<() => void>, dispose: () => void): Promise<PreviewEffect> {
  const sampleTint = new T.Color();
  const uniforms: Controls = {
    surfaceLight: { value: 1 },
    boltWidth: { value: 1 },
    boltRate: { value: 7 },
    lampHeight: { value: .84 },
    patternScale: { value: 1 },
    amount: { value: 0.7 },
    clock: { value: 0 },
    dataMap: { value: null },
  };
  const tickers: Array<() => void> = [];
  let post: ReturnType<typeof installPost> | undefined,
    speed = 1;
  const kernel = item.kernel;
  if (kernel === "fur") Object.assign(uniforms, { sampleTint: { value: sampleTint } });
  const fine = tuningControls(kernel,item.variant).map(({key,default:initial}) => {
    const uniform = {value: Number(initial)};
    Object.assign(uniforms, {[key]:uniform});
    return {key,uniform,initial};
  });
  if (kernel === "ice") Object.assign(uniforms, {
    iceTint: { value: new T.Color(1, 1, 1) },
    reflectionStrength: { value: 1 }, fresnelPower: { value: 3 },
    crackIntensity: { value: 1 }, detailScale: { value: 1 },
    normalStrength: { value: 1 }, refractionRatio: { value: .75 },
  });
  const imageReference = usesPostReferenceImage(kernel);
  let groundY: number | undefined;
  let wetFloor: Awaited<ReturnType<typeof createWetFloor>> | undefined;
  let sspr: ReturnType<typeof installSspr> | undefined;
  let ssr: ReturnType<typeof installSsr> | undefined;
  let courtyard: Awaited<ReturnType<typeof createSsprCourtyard>> | undefined;
  let meadow: ReturnType<typeof createMeadow> | undefined;
  const contact = kernel === "rain" ? new T.Vector2(-.33, -.1) : new T.Vector2(.19, -.02);
  const boltEnd = new T.Vector3(.95, -.35, 0);
  if (kernel === "polar") uniforms.polarCenter = { value: new T.Vector2(.5, .5) };
  if (kernel === "sspr" || (kernel === "ssr" && item.variant !== 1)) {
    courtyard=await createSsprCourtyard(root,kernel);
    cleanups.push(courtyard.dispose);
    groundY=ssprFloorY;
    if(kernel==="sspr"){sspr=installSspr(ctx.renderer,ctx.camera,ctx.setPostEffect);cleanups.push(sspr.dispose);}
    else{ssr=installSsr(ctx.renderer,ctx.camera,ctx.setPostEffect);cleanups.push(ssr.dispose);}
    tickers.push(()=>courtyard!.update(uniforms.clock.value));
  } else if (isPost(kernel)) {
    let sample: T.Object3D = root;
    if (imageReference) {
      const reference = await createPostReferenceImage(ctx.renderer, ctx.scene);
      cleanups.push(reference.dispose);
    } else {
      const native = postSubject(root, item.kernel, tickers, uniforms.clock) ?? nativeSubjects(root, item);
      // Unity's Floor is at the layout origin. Several primitives intentionally
      // extend below it, so the lowest vertex is not the supporting plane.
      if (kernel === "rim") groundY = -1.35;
      if (kernel === "hbao" && native?.parent) {
        groundY = native.parent.getWorldPosition(new T.Vector3()).y;
      }
      sample = native ?? subjects(root);
      if (kernel === "coords" && item.variant === 0) {
        sample.rotation.y = 0.72;
        sample.updateMatrixWorld(true);
      }
    }
    post = installPost(
      ctx.renderer,
      ctx.camera,
      item,
      uniforms,
      sample,
      ctx.setPostEffect,
    );
    tickers.push(post.tick);
    cleanups.push(post.dispose);
  } else if (kernel === "skin" || kernel === "vat") {
    const sample = texturedAnimation(item, uniforms);
    root.add(sample.object);
    cleanups.push(sample.dispose);
  } else if (kernel === "grass" || kernel === "tree") {
    meadow = createMeadow({
      renderer: ctx.renderer,
      camera: ctx.camera, canvas: ctx.renderer.domElement,
      season: kernel === "tree" ? "grove" : "spring",
      daylight: ctx.scene.userData.meadowLight,
    });
    if (kernel === "tree") {
      meadow.eye.set(-1.3,1.38,5.4);
      meadow.target.set(-.37,1.92,-.6);
    }
    root.add(meadow.root);
    ctx.scene.userData.meadowView = meadow;
    cleanups.push(() => {
      meadow?.dispose();
      delete ctx.scene.userData.meadowView;
    });
  } else if (kernel === "fur") root.add(fur(item, uniforms));
  else if (kernel === "volume" || kernel === "cloudshell") {
    const object = kernel === "cloudshell" && item.variant < 2
      ? await cloudShells(item, uniforms)
      : cloud(item, uniforms);
    root.add(object);
    if (uniforms.dataMap.value)
      cleanups.push(() => uniforms.dataMap.value?.dispose());
  } else if (kernel === "lightning") {
    const sample = lightning(item, uniforms, boltEnd, ctx.camera);
    root.add(sample.object);
    tickers.push(sample.tick);
  } else if (kernel === "rain") {
    const sample = rain(uniforms, contact);
    root.add(sample.object);
    tickers.push(sample.tick);
  }
  else if (kernel === "bake") {
    const sample = textureBake(ctx.renderer, uniforms);
    root.add(sample.object);
    tickers.push(sample.tick);
    cleanups.push(sample.dispose);
  } else if (kernel === "paintcan") root.add(paintCan(uniforms));
  else if (kernel === "workshop") {
    const sample = workshop(uniforms);
    root.add(sample.object);
    tickers.push(sample.tick);
  } else if (kernel === "worley") root.add(worleySlice(uniforms));
  else if (kernel === "oit") root.add(transparency(item, uniforms));
  else if (kernel === "probe") root.add(probes(item, uniforms));
  else if (kernel === "fire" || kernel === "crack") {
    const effect = kernel === "fire" ? await fireTrail(uniforms) : await starfieldCrack(uniforms);
    root.add(effect.object);
    cleanups.push(effect.dispose);
  }
  else if (kernel === "outline") root.add(outlined(item, uniforms));
  else if (kernel === "height") root.add(heightfield(uniforms));
  else if (kernel === "calibrator") {
    let s = calibration(uniforms);
    root.add(s.object);
    tickers.push(s.tick);
  } else if (kernel === "planar") {
    const lock = subjects(root);
    const keyhole = new T.Mesh(new T.CircleGeometry(.09,32), standard(0x142739));
    keyhole.position.set(.09,.12,.306);
    lock.add(keyhole);
    const slot = new T.Mesh(new T.BoxGeometry(.071,.17,.01),keyhole.material);
    slot.position.set(.09,.01,.306);
    lock.add(slot);
    const patch = mirror(uniforms);
    const lip = new T.Mesh(new T.TorusGeometry(1.129,.019,12,144),standard(0xdeaa5c,.25,.74));
    lip.position.z=-.009;
    patch.add(lip);
    root.add(patch);
    const color = (patch.material as T.ShaderMaterial).uniforms.color
      .value as T.Color;
    tickers.push(() => {
      color.setScalar(0.25 + 0.68 * uniforms.amount.value);
      patch.scale.setScalar(uniforms.mirrorSize!.value / 1.12);
      patch.position.y = uniforms.mirrorElevation!.value;
    });
    cleanups.push(() => patch.getRenderTarget().dispose());
  } else if (
    kernel === "cubeblur" ||
    kernel === "lookdev"
  ) {
    const samples: T.MeshStandardMaterial[] = [];
    const count = kernel === "lookdev" ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const r = count === 5 ? 0.24 : 0.4,
        m = standard([0xd49c5b, 0x6297bc, 0xddcfb1, 0xaa816c, 0xa7bbb6][i]);
      if (kernel !== "lookdev") sampleFinish(m, kernel);
      samples.push(m);
      const geo =
        kernel === "lookdev" && item.variant === 2 && i % 2
          ? new RoundedBoxGeometry(r * 1.65, r * 1.8, r * 1.65, 3, 0.055)
          : new T.SphereGeometry(r, 48, 28);
      const o = new T.Mesh(geo, m);
      o.position.set(
        (i - (count - 1) / 2) * r * 2.05,
        0,
        Math.cos(i * 1.7) * 0.09,
      );
      root.add(o);
    }
    tickers.push(() =>
      samples.forEach((m, i) => {
        const t = i / (samples.length - 1),
          a = uniforms.amount.value;
        m.color.setHex([0xd49c5b,0x6297bc,0xddcfb1,0xaa816c,0xa7bbb6][i]).multiplyScalar(uniforms.surfaceLight.value);
        m.metalness =
          kernel === "cubeblur"
            ? 1
            : t;
        m.roughness =
          kernel === "cubeblur"
            ? Math.max(0.015, a * (0.4 + 0.6 * t))
            : Math.max(0.02, a * (1 - 0.68 * t));
        m.color.multiply(sampleTint);
        if (uniforms.roughnessBias) m.roughness=T.MathUtils.clamp(m.roughness+uniforms.roughnessBias.value,.015,1);
        if (uniforms.metalBias) m.metalness=T.MathUtils.clamp(m.metalness+uniforms.metalBias.value,0,1);
      }),
    );
  } else if (kernel === "wet") {
    wetFloor = await createWetFloor(root,ctx.camera,ctx.renderer.domElement,uniforms.clock);
    cleanups.push(wetFloor.dispose);
    groundY = -.55;
  } else {
    const textureURL = kernel === "ice" && item.variant === 1 ? new URL("./assets/ice-cracks.webp", import.meta.url)
      : kernel === "glint" && item.variant === 0 ? new URL("./assets/sparkle-normal.webp", import.meta.url)
      : undefined;
    if (textureURL) {
      const texture = await new T.TextureLoader().loadAsync(textureURL.href);
      cleanups.push(() => texture.dispose());
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.colorSpace = kernel === "ice" ? T.SRGBColorSpace : T.NoColorSpace;
      uniforms.dataMap.value = texture;
      if (kernel === "ice") {
        const normal = await new T.TextureLoader().loadAsync(new URL("./assets/ice-normal.webp", import.meta.url).href);
        normal.wrapS = normal.wrapT = T.RepeatWrapping;
        uniforms.detailNormal = {value:normal};
        cleanups.push(() => normal.dispose());
      }
    } else if (kernel === "sdf") {
      const tex = distanceTexture();
      uniforms.dataMap.value = tex;
      cleanups.push(() => tex.dispose());
    }
    const mat = surfaceMaterial(item, uniforms);
    if (nativeSubjects(root, item, mat)) {
      if (kernel === "glint" && item.variant === 1) {
        const capsule = root.getObjectByName("Capsule") as T.Mesh;
        // The second preset can be the only visible one. It must bind the
        // current HDR independently; Material.clone omits onBeforeRender.
        const fixed = surfaceMaterial(item, { ...uniforms });
        fixed.defines.FIXED_HUES = 1;
        capsule.material = fixed;
      }
    } else {
      const planar = [
        "face",
        "flow",
        "dispatch",
        "polar",
        "ripple",
        "sdf",
        "gradient",
      ].includes(kernel);
      // The SDF scene scales its text quad to 8.089 x 1.853 in Unity.
      const textQuad = kernel === "sdf" && item.variant === 0;
      const geo = planar
        ? new T.PlaneGeometry(
            textQuad ? 2.85 : ["face", "sdf"].includes(kernel) ? 1.65 : 1.88,
            textQuad ? 2.85 * 1.8526106 / 8.089039 : 1.65,
          )
        : kernel === "ice"
          ? new RoundedBoxGeometry(1.45, 1.22, 1.28, 5, 0.13)
          : kernel === "diamond"
            ? new T.IcosahedronGeometry(0.84, 1)
            : kernel === "stocking"
              ? new T.CapsuleGeometry(0.33, 0.95, 16, 64)
              : ball();
      const obj = new T.Mesh(geo, mat);
      if (kernel === "ripple") {
        obj.rotation.x = -Math.PI/2;
        obj.scale.set(1.64,1.33,1);
        const edge = standard(0x516776,.39,.23);
        const ledge = new T.Mesh(new RoundedBoxGeometry(3.20,.14,2.31,3,.025),edge);
        ledge.position.y=-.081;
        root.add(ledge);
      }
      else if (["polar", "dispatch"].includes(kernel))
        obj.rotation.x = -0.8;
      else if (kernel === "face") obj.rotation.x = -0.187;
      else if (kernel === "stocking") {
        obj.rotation.z = -0.21;
        obj.position.x = -0.34;
        const other = obj.clone();
        other.position.x = 0.36;
        other.rotation.z = 0.12;
        root.add(other);
      }
      root.add(obj);
    }
  }
  const preview = await installUrpPreviewModel(root, item, uniforms.fillLight);
  if (preview) cleanups.unshift(() => {
    delete ctx.scene.userData.previewModel;
    preview.dispose();
  });
  const studyBounds = kernel === "workshop"
    ? new T.Box3(new T.Vector3(-.98,-.70,-.43),new T.Vector3(.98,1.10,.43))
    : kernel === "cloudshell" || kernel === "volume"
      ? new T.Box3().setFromObject(root).expandByScalar(kernel === "cloudshell" ? -.18 : -.095)
      : undefined;
  if (preview) { ctx.scene.userData.previewModel = preview.model.state; groundY = 0; }
  const furDrag = kernel === "fur" && preview
    ? bindFurDrag(ctx.renderer.domElement, ctx.camera, preview.surface, () => preview.model.model === "cloth", ctx.requestDraw)
    : undefined;
  if (furDrag) cleanups.unshift(furDrag.dispose);
  if (kernel === "cloudshell" || kernel === "volume" || (kernel === "outline" && item.variant === 1))
    cleanups.push(studyBackdrop(ctx.scene,kernel !== "outline"));
  const water = kernel === "ripple"
    ? bindUrpWater(root, ctx.camera, ctx.renderer.domElement, item, uniforms) : undefined;
  if (water) cleanups.push(water.dispose);
  if (["rain", "lightning", "polar"].includes(kernel)) {
    const ray = new T.Raycaster(), uv = new T.Vector2();
    const lightning = kernel === "lightning";
    const plane = lightning ? new T.Plane(new T.Vector3(0, 0, 1), 0)
      : new T.Plane(new T.Vector3(0, 1, 0), -.05);
    const localRay = new T.Ray(), inverse = new T.Matrix4(), point = new T.Vector3();
    cleanups.push(bindCanvasTap(ctx.renderer.domElement, ({ x, y }) => {
      ray.setFromCamera(uv.set(x * 2 - 1, y * 2 - 1), ctx.camera);
      if (kernel === "polar") {
        const hit = ray.intersectObject(root, true)[0];
        if (hit?.uv) uniforms.polarCenter!.value.copy(hit.uv);
        return;
      }
      root.updateWorldMatrix(true, false);
      localRay.copy(ray.ray).applyMatrix4(inverse.copy(root.matrixWorld).invert());
      if (!localRay.intersectPlane(plane, point)) return;
      if (lightning) {
        boltEnd.set(T.MathUtils.clamp(point.x, -1.55, 1.55), T.MathUtils.clamp(point.y, -.85, 1.05), 0);
      } else if (Math.abs(point.x) <= 1.4 && Math.abs(point.z) <= .9) {
        contact.set(T.MathUtils.clamp(point.x, -.95, .95), T.MathUtils.clamp(point.z, -.54, .54));
      }
    }));
  }
  function set(values: Values) {
    if (typeof values.sampleTint === "string") sampleTint.set(values.sampleTint);
    const n = Number(values.strength);
    uniforms.amount.value = Number.isFinite(n)
      ? T.MathUtils.clamp(kernel === "depth" ? n * 10 : n, 0, 1)
      : 0.7;
    if (kernel === "ice") {
      for (const [key, fallback, min, max] of [
        ["reflectionStrength", 1, 0, 2], ["fresnelPower", 3, .5, 8],
        ["crackIntensity", 1, 0, 2], ["detailScale", 1, .25, 4],
        ["normalStrength", 1, 0, 2], ["refractionRatio", .75, .5, 1],
      ] as const) {
        const value = Number(values[key]);
        uniforms[key]!.value = Number.isFinite(value) ? T.MathUtils.clamp(value, min, max) : fallback;
      }
      uniforms.iceTint!.value.set(typeof values.iceTint === "string" ? values.iceTint : "#ffffff");
    }
    if (meadow) {
      for (const [key,,, value] of fieldControls) meadow.configure(key, Number(values[key] ?? value));
    }
    for (const {key,uniform,initial} of fine) uniform.value = Number(values[key] ?? initial);
    wetFloor?.set(values);
    sspr?.set(values);
    ssr?.set(values);
    speed = typeof values.speed === "number" ? values.speed : 1;
    if (typeof values.tint === "string") post?.setTint(values.tint);
    if (post && "setHbao" in post) post.setHbao?.(values);
  }
  let lastTime = 0;
  function rememberInteraction() {
    const field = contact.clone(), end = boltEnd.clone(), polar = uniforms.polarCenter?.value.clone();
    const elapsed = uniforms.clock.value, previous = lastTime;
    const restoreMeadow = meadow?.snapshot(), restoreDrape = furDrag?.snapshot();
    const restoreWater = water?.snapshot(), restoreWet = wetFloor?.snapshot(), restorePost = post?.rememberPlacement();
    return () => {
      contact.copy(field);
      boltEnd.copy(end);
      if (polar) uniforms.polarCenter!.value.copy(polar);
      uniforms.clock.value = elapsed;
      lastTime = previous;
      restoreMeadow?.();
      restoreDrape?.();
      restoreWater?.();
      restoreWet?.();
      restorePost?.();
    };
  }
  const restoreDefaults = rememberInteraction();
  function update(time: number, dt = 0) {
    preview?.update(time);
    furDrag?.update(dt);
    if (time < lastTime) uniforms.clock.value = time * speed;
    else uniforms.clock.value += (time - lastTime) * speed;
    // A frozen rift opened from a speed=0 link needs a visible pose.
    if (kernel === "crack" && speed === 0 && uniforms.clock.value === 0) uniforms.clock.value = 1.8;
    lastTime = time;
    meadow?.update(time);
    for (const tick of tickers) tick();
  }
  function openingView() {
    if (kernel === "diamond") return new T.Vector3(.29,.83,1);
    if (kernel === "lightning") return new T.Vector3(.3,.26,1);
    if (kernel === "ice") return new T.Vector3(-1,.54,-.88);
    if (kernel === "parallax") return new T.Vector3(-.49,.23,1);
    if (kernel === "ripple") return new T.Vector3(.18,.83,1);
    if (kernel === "workshop") return new T.Vector3(.22,.53,1);
    if (kernel === "cloudshell" || kernel === "volume") return new T.Vector3(.21,.06,1);
    if (kernel === "paintcan") return new T.Vector3(.38,.83,1);
    if (kernel === "rain") return new T.Vector3(.39,.21,1);
    if (kernel === "planar") return new T.Vector3(.22,.53,1);
    if (kernel === "decal") return new T.Vector3(.33,.8,1);
    if (kernel === "shafts" || kernel === "taa") return new T.Vector3(.08,.075,1);
    if (courtyard) return ssr ? new T.Vector3(.55,1.77,6.4) : new T.Vector3(-3.1,1.72,6.4);
    if (wetFloor) return new T.Vector3(.41,.365,1);
  }
  // A probe layout compares several spatially separated samples. Other
  // material presets share a single pivot, including shell and outline passes.
  const singleModel = preview ? item.kernel !== "probe" : ["skin", "vat", "paintcan"].includes(kernel);
  return { set, update, dispose, orbitAnchor: root, groundY, staticPreview: imageReference,
    layout: imageReference ? { kind: "fullscreen" }
      : preview ? { kind: "grounded", motion: preview.bounds, supportY: 0 } : undefined,
    rotationTarget: singleModel ? root : undefined,
    homeOffset: openingView(),
    previewModel: preview?.model, surfacePresets: wetFloor?.presets ?? preview?.presets, previewBounds: preview ? () => preview.bounds : courtyard?.previewBounds ?? wetFloor?.previewBounds ?? (studyBounds ? () => studyBounds : undefined),
    resetInteraction() {
      const undo = rememberInteraction();
      restoreDefaults();
      return undo;
    },
  };
}
