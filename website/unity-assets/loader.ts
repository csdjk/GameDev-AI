import { addOrthographicSky } from "./sky";
import { bindUnityAnimations } from "./animation";
import { bakedMaterials } from "./baked";
import {
  bindUnityParticles,
  prepareUnityTargets,
  captureUnityTargets,
} from "./particles";
import * as T from "three";
import { terrainMaterial } from "./terrain";
import { readUnityMesh } from "./mesh";
import type {
  UnityMaterial,
  UnitySceneManifest,
  UnityTexture,
} from "./types";
export type * from "./types";

export interface UnityLoadOptions {
  /** Legacy scene archives omit runInEditMode. Their source types were reflected in Unity. */
  editModeScripts?: ReadonlySet<string>;
  baseUrl?: string;
  studioLights?: boolean;
  selectManifest?: (archive: UnitySceneManifest) => UnitySceneManifest;
  replayOneShots?: boolean;
  materialFactory?: (
    source: UnityMaterial,
    textures: Map<string, T.Texture>,
  ) => T.Material | null | undefined | Promise<T.Material | null | undefined>;
}
const color = (c: number[]) =>
  new T.Color(c[0], c[1], c[2]).convertSRGBToLinear();
const wrap = (w: string) =>
  w === "Repeat"
    ? T.RepeatWrapping
    : w === "Mirror" || w === "MirrorOnce"
      ? T.MirroredRepeatWrapping
      : T.ClampToEdgeWrapping;

async function eachLimit<A>(items: A[], fn: (item: A) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

let srgbHalf: Uint16Array | undefined;
function decodeGammaCube(tex: T.Texture) {
  const image = tex.image as { data?: Uint16Array | Float32Array };
  const pixels = image.data;
  if (!pixels) return;
  const linear = (x: number) =>
    x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  if (pixels instanceof Uint16Array && !srgbHalf) {
    srgbHalf = new Uint16Array(65536);
    for (let i = 0; i < 0x7c00; i++)
      srgbHalf[i] = T.DataUtils.toHalfFloat(
        Math.min(65504, linear(T.DataUtils.fromHalfFloat(i))),
      );
  }
  for (let i = 0; i < pixels.length; i++)
    if ((i & 3) !== 3)
      pixels[i] =
        pixels instanceof Uint16Array
          ? srgbHalf![pixels[i]]
          : linear(pixels[i]);
}
async function textureFrom(def: UnityTexture, base: string, gamma: boolean, keepGamma?: (tex: T.Texture) => void) {
  const url = new URL(def.file, base).href;
  let tex: T.Texture;
  if (/\.(?:exr|hdr)$/.test(def.file)) {
    // Fetch the image concurrently with its lazy decoder. createDataTexture
    // applies the same loader metadata as loadAsync (including flipY and type).
    const [decoder, bytes] = await Promise.all([
      def.file.endsWith(".exr")
        ? import("three/addons/loaders/EXRLoader.js").then(m => new m.EXRLoader())
        : import("three/addons/loaders/HDRLoader.js").then(m => new m.HDRLoader()),
      new T.FileLoader().setResponseType("arraybuffer").loadAsync(url),
    ]);
    if (!(bytes instanceof ArrayBuffer)) throw Error("Expected binary texture " + def.file);
    tex = decoder.createDataTexture(bytes);
  } else tex = await new T.TextureLoader().loadAsync(url);
  tex.name = def.name;
  if (def.shape === "cube") {
    tex.mapping = T.EquirectangularReflectionMapping;
    tex.colorSpace = T.LinearSRGBColorSpace;
    // WebGL2 can sample RGBA16F even when it cannot render into it. Explicit
    // storage avoids Three requesting a color-buffer extension on upload.
    if (tex.type === T.HalfFloatType && tex.format === T.RGBAFormat) tex.internalFormat = "RGBA16F";
  } else if (!def.file.endsWith(".exr") && !def.file.endsWith(".hdr"))
    tex.colorSpace = def.sRGB ? T.SRGBColorSpace : T.NoColorSpace;
  tex.wrapS = wrap(def.wrapU);
  tex.wrapT = wrap(def.wrapV);
  tex.magFilter = def.filter === "Point" ? T.NearestFilter : T.LinearFilter;
  tex.minFilter =
    def.filter === "Point"
      ? T.NearestFilter
      : def.filter === "Trilinear"
        ? T.LinearMipmapLinearFilter
        : T.LinearMipmapNearestFilter;
  if (!tex.generateMipmaps)
    tex.minFilter = def.filter === "Point" ? T.NearestFilter : T.LinearFilter;
  tex.anisotropy = Math.max(1, def.aniso);
  tex.userData.unity = def;
  if (def.shape === "cube" && gamma) {
    // The EXR contains the values sampled by Unity's Gamma shaders. Preserve that
    // representation for explicit material samplers before linearizing Three lighting.
    if (keepGamma) {
      const original = tex.clone();
      const image = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
      original.source = new T.TextureSource({ ...image, data: image.data.slice() });
      original.colorSpace = T.NoColorSpace;
      original.needsUpdate = true;
      keepGamma(original);
    }
    decodeGammaCube(tex);
  }
  return tex;
}

function standardMaterial(
  d: UnityMaterial,
  textures: Map<string, T.Texture>,
  owned: Set<T.Texture>,
  studioLights: boolean,
) {
  const scalar = (name: string, fallback: number) =>
    d.floats.find((p) => p.name === name)?.value ?? fallback;
  const tint = d.colors.find((p) =>
    ["_Color", "_BaseColor", "_MainColor"].includes(p.name),
  )?.value ?? [1, 1, 1, 1];
  function slot(names: string[], data = false) {
    const s = names
      .map((name) =>
        d.textures.find((t) => t.name === name && textures.has(t.id)),
      )
      .find(Boolean);
    if (!s) return null;
    const src = textures.get(s.id)!;
    const map = src.clone();
    map.userData.unitySlot = s.name;
    map.needsUpdate = true;
    owned.add(map);
    map.repeat.fromArray(s.scale);
    map.offset.fromArray(s.offset);
    if (data) map.colorSpace = T.NoColorSpace;
    return map;
  }
  const map = slot([
    "_MainTex",
    "_BaseMap",
    "_AlbedoTex",
    "_Diffuse",
    "_DiffuseTex",
    "_Albedo",
  ]);
  const alpha = scalar("_Cutoff", 0.5),
    mode = scalar("_Mode", 0);
  const transparent = mode >= 2 || d.queue >= 3000 || tint[3] < 1;
  const alphaTest =
    mode === 1 || d.keywords.includes("_ALPHATEST_ON") || d.queue === 2450
      ? alpha
      : 0;
  const side = scalar("_Cull", 2);
  const properties = {
    map,
    color: color(tint),
    transparent,
    opacity: tint[3],
    alphaTest,
    depthWrite: scalar("_ZWrite", transparent ? 0 : 1) > 0,
    side: side === 0 ? T.DoubleSide : side === 1 ? T.BackSide : T.FrontSide,
  };
  if (/(^|\/)unlit|sprites\//i.test(d.shader))
    return new T.MeshBasicMaterial(properties);
  const metal = slot(["_MetallicGlossMap", "_MetallicMap"], true);
  const material = new T.MeshStandardMaterial({
    ...properties,
    metalness: scalar("_Metallic", 0),
    roughness: Math.max(
      0.04,
      1 - scalar("_Glossiness", scalar("_Smoothness", 0.5)),
    ),
    normalMap: slot(["_BumpMap", "_NormalMap", "_NormalTex"], true),
    aoMap: slot(["_OcclusionMap"], true),
  });
  material.normalScale.setScalar(scalar("_BumpScale", 1));
  // Standard stores metal in R and smoothness in A; Three's native ORM layout is different.
  if (metal) {
    material.metalness = 1;
    material.roughness = 1;
    material.metalnessMap = metal;
    material.roughnessMap = metal;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.unityGlossScale = { value: scalar("_GlossMapScale", 1) };
      shader.fragmentShader =
        "uniform float unityGlossScale;\n" +
        shader.fragmentShader
          .replace(
            "#include <metalnessmap_fragment>",
            "float metalnessFactor = metalness * texture2D(metalnessMap, vMetalnessMapUv).r;",
          )
          .replace(
            "#include <roughnessmap_fragment>",
            "float roughnessFactor = max(0.04, 1.0 - unityGlossScale * texture2D(roughnessMap, vRoughnessMapUv).a);",
          );
    };
  }
  if (studioLights) {
    // A zero-area directional light creates subpixel spikes on smooth surfaces,
    // including untextured metallic comparison spheres. Give only the
    // studio's direct specular lobe a 2-degree angular footprint. Environment
    // reflections, authored roughness controls and the Unity camera keep their BRDF.
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      const direct = T.ShaderChunk.lights_fragment_begin.replace(
        /DirectionalLight directionalLight;[\s\S]*?RE_Direct\([^;]+;/,
        directional => `PhysicalMaterial softbox = material;
          float alpha = material.roughness * material.roughness;
          float radius = 0.035 * (1.0 - smoothstep(0.2, 0.4, material.roughness));
          softbox.roughness = min(1.0, sqrt(length(vec2(alpha, radius))));
          ${directional.replace("geometryClearcoatNormal, material, reflectedLight",
                               "geometryClearcoatNormal, softbox, reflectedLight")}`,
      );
      shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", direct);
    };
  }
  const emissive = d.colors.find((p) => p.name === "_EmissionColor");
  if (emissive) {
    material.emissive.copy(color(emissive.value));
    material.emissiveMap = slot(["_EmissionMap"]);
  }
  return material;
}

export async function loadUnityScene(
  id: string,
  options: UnityLoadOptions = {},
) {
  if (!/^[a-f0-9]{32}$/i.test(id)) throw Error("Invalid Unity scene GUID");
  const base = new URL(
    options.baseUrl ?? import.meta.env.BASE_URL + "unity-assets/",
    document.baseURI,
  ).href.replace(/\/?$/, "/");
  async function response(path: string) {
    const r = await fetch(new URL(path, base));
    if (!r.ok) throw Error(r.status + " " + path);
    return r;
  }
  const archive: UnitySceneManifest = await (
    await response("scenes/" + id + ".json")
  ).json();
  if (archive.id !== id || archive.version !== 1)
    throw Error("Unexpected Unity scene archive version or ID");
  const manifest = options.selectManifest?.(archive) ?? archive;
  const editScripts = options.editModeScripts;
  if (editScripts) {
    for (const node of manifest.nodes)
      node.behaviours = node.behaviours.filter(b => b.runInEditMode ?? editScripts.has(b.source));
  }
  const scene = new T.Scene();
  scene.name = manifest.name;
  scene.userData.unity = manifest;
  const textures = new Map<string, T.Texture>(),
    geometries = new Map<string, T.BufferGeometry>(),
    materials = new Map<string, T.Material>();
  const ownedTextures = new Set<T.Texture>(),
    ownedMaterials = new Set<T.Material>();
  const warnings: string[] = [];
  const defaultMaterial = new T.MeshStandardMaterial({ color: 0xbcbcbc });
  ownedMaterials.add(defaultMaterial);
  const nodes: T.Group[] = manifest.nodes.map((n) => {
    const g = new T.Group();
    g.name = n.name;
    g.userData.unity = n;
    g.visible = n.active;
    g.position.set(n.position[0], n.position[1], -n.position[2]);
    g.quaternion.set(
      -n.rotation[0],
      -n.rotation[1],
      n.rotation[2],
      n.rotation[3],
    );
    g.scale.fromArray(n.scale);
    g.layers.set(n.layer);
    return g;
  });
  const runtimeCleanup: (() => void)[] = [];
  function dispose() {
    for (const f of runtimeCleanup) f();
    for (const t of ownedTextures) t.dispose();
    for (const t of textures.values()) t.dispose();
    for (const g of geometries.values()) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    scene.clear();
  }
  try {
    // Queue particle streams while textures and meshes are being decoded.
    // The bind step still owns runtime initialization and per-stream warnings.
    const read = async (file: string) => (await response(file)).arrayBuffer();
    const streams = new Map<string, Promise<ArrayBuffer>>();
    if (!editScripts) for (const { particles } of manifest.nodes) {
      if (!particles?.stream || !particles.settings.playOnAwake || streams.has(particles.stream)) continue;
      const data = read(particles.stream);
      void data.catch(() => {}); // bindUnityParticles handles the same rejected promise.
      streams.set(particles.stream, data);
    }
    const meshIds = [
      ...new Set(
        [
          ...manifest.nodes.map((n) => n.mesh),
          ...(manifest.meshAssets ?? []).map((m) => m.id),
        ].filter(Boolean),
      ),
    ];
    const explicitMaps = new Set(manifest.materials.filter(m => m.shaderPath.startsWith("Assets/"))
      .flatMap(m => m.textures.map(t => t.id)));
    const rawCubes = new Map<string, T.Texture>();
    await Promise.all([
      eachLimit(
        manifest.textures.filter((t) => t.file !== ""),
        async (t) => {
          try {
            textures.set(
              t.id,
              await textureFrom(t, base, manifest.colorSpace === "Gamma", explicitMaps.has(t.id) ? raw => {
                rawCubes.set(t.id, raw);
                ownedTextures.add(raw);
              } : undefined),
            );
          } catch (err) {
            const reason = err instanceof Event ? "Could not load or decode " + t.file : String(err);
            warnings.push("Texture " + t.source + ": " + reason);
          }
        },
      ),
      eachLimit(meshIds, async (key) => {
        try {
          geometries.set(
            key,
            readUnityMesh(
              await (await response("meshes/" + key + ".bin")).arrayBuffer(),
            ),
          );
        } catch (err) {
          warnings.push("Mesh " + key + ": " + String(err));
        }
      }),
    ]);
    const targets = prepareUnityTargets(manifest, textures, ownedTextures);
    runtimeCleanup.push(() => {
      for (const { target } of targets.values()) target.dispose();
    });
    const shaderTextures = new Map([...textures, ...rawCubes]);
    for (const d of manifest.materials) {
      const material =
        (await options.materialFactory?.(d, shaderTextures)) ??
        standardMaterial(d, textures, ownedTextures, !!options.studioLights);
      material.name = d.name;
      material.userData.unity = d;
      materials.set(d.id, material);
      ownedMaterials.add(material);
    }
    // Match the legacy Gamma forward lighting captured with these scene assets.
    const lightUnit = manifest.colorSpace === "Gamma" ? 2 : Math.PI;
    const cameras: T.Camera[] = [];
    let camera: T.Camera | null = null;
    for (let i = 0; i < nodes.length; i++) {
      const n = manifest.nodes[i],
        g = nodes[i];
      (n.parent >= 0 ? nodes[n.parent] : scene).add(g);
      const geometry = geometries.get(n.mesh);
      if (geometry && n.enabled) {
        let slots = n.materials.map(
          (key) => materials.get(key) ?? defaultMaterial,
        );
        if (n.terrain) {
          const terrain = terrainMaterial(n.terrain, textures, ownedTextures);
          if (terrain) {
            ownedMaterials.add(terrain);
            slots = [terrain];
          }
        }
        if (n.sprite) {
          const sprite = n.sprite;
          const descriptor = manifest.materials.find(
            (m) => m.id === n.materials[0],
          );
          let mat: T.Material | null | undefined;
          if (
            slots[0] instanceof T.ShaderMaterial &&
            descriptor &&
            options.materialFactory
          ) {
            const tint = descriptor.colors.find((c) => c.name === "_Color")
              ?.value ?? [1, 1, 1, 1];
            const spec: UnityMaterial = {
              ...descriptor,
              colors: [
                ...descriptor.colors.filter((c) => c.name !== "_Color"),
                {
                  name: "_Color",
                  value: tint.map((v, i) => v * sprite.color[i]),
                },
              ],
              textures: [
                ...descriptor.textures.filter((t) => t.name !== "_MainTex"),
                {
                  name: "_MainTex",
                  id: sprite.texture,
                  source: n.meshSource,
                  normal: false,
                  sRGB: true,
                  scale: [1, 1],
                  offset: [0, 0],
                },
              ],
            };
            mat = await options.materialFactory(spec, textures);
            if (mat) mat.userData.unity = spec;
          }
          mat ??= new T.MeshBasicMaterial({
            map: textures.get(sprite.texture),
            color: color(sprite.color),
            opacity: sprite.color[3],
            transparent: true,
            depthWrite: false,
            side: T.DoubleSide,
          });
          ownedMaterials.add(mat);
          slots = [mat];
        }
        slots = bakedMaterials(
          n,
          slots,
          manifest,
          textures,
          ownedMaterials,
          ownedTextures,
        );
        while (slots.length < Math.max(1, geometry.groups.length))
          slots.push(slots.at(-1) ?? defaultMaterial);
        const model = new T.Mesh(
          geometry,
          slots.length === 1 ? slots[0] : slots,
        );
        if (n.pose === "baked-edit-pose") {
          // BakeMesh(false) already includes the renderer’s authored scale in its posed
          // positions. Convert that snapshot back to mesh-local units before parenting it.
          // Live CPU skinning separately starts from the unbaked source mesh.
          const scale = g.getWorldScale(new T.Vector3());
          const axes = [scale.x, scale.y, scale.z].map(Math.abs);
          if (axes.every(value => value > 1e-7) && axes.some(value => Math.abs(value - 1) > 1e-5)) {
            const posed = geometry.clone().scale(1 / axes[0], 1 / axes[1], 1 / axes[2]);
            model.geometry = posed;
            runtimeCleanup.push(() => posed.dispose());
          }
        }
        model.name = n.name;
        model.userData.unity = n;
        model.layers.set(n.layer);
        model.castShadow = n.castShadow;
        model.receiveShadow = n.receiveShadow;
        if (n.sprite)
          model.renderOrder = n.sprite.layer * 32768 + n.sprite.order;
        g.add(model);
      }
      if (n.camera) {
        const c = n.camera;
        const cam = c.orthographic
          ? new T.OrthographicCamera(
              (-c.size * 16) / 9,
              (c.size * 16) / 9,
              c.size,
              -c.size,
              c.near,
              c.far,
            )
          : new T.PerspectiveCamera(c.fov, 16 / 9, c.near, c.far);
        cam.name = n.name;
        cam.layers.mask = c.mask;
        cam.userData.unity = n;
        g.add(cam);
        cameras.push(cam);
        if (i === manifest.camera) camera = cam;
      }
      if (n.light?.enabled) {
        const d = n.light,
          tint = color(d.color);
        let light: T.Light;
        if (d.type === "Directional")
          light = new T.DirectionalLight(tint, d.intensity * lightUnit);
        else if (d.type === "Point")
          light = new T.PointLight(tint, d.intensity * lightUnit, d.range, 2);
        else if (d.type === "Spot")
          light = new T.SpotLight(
            tint,
            d.intensity * lightUnit,
            d.range,
            T.MathUtils.degToRad(d.spot / 2),
            Math.max(0, 1 - d.inner / d.spot),
          );
        else continue;
        if (
          light instanceof T.DirectionalLight ||
          light instanceof T.SpotLight
        ) {
          light.target.position.z = -1;
          g.add(light.target);
        }
        light.position.set(0, 0, 0);
        light.layers.mask = d.mask;
        light.castShadow = d.shadows !== "None";
        light.userData.unity = n;
        g.add(light);
      }
    }
    const env = manifest.environment;
    const ambient =
      env.ambientMode === "Flat"
        ? new T.AmbientLight(color(env.ambient), env.ambientIntensity * Math.PI)
        : new T.HemisphereLight(
            color(env.sky),
            color(env.ground),
            env.ambientIntensity * Math.PI,
          );
    ambient.layers.enableAll();
    scene.add(ambient);
    if (env.fog)
      scene.fog =
        env.fogMode === "Linear"
          ? new T.Fog(color(env.fogColor), env.fogStart, env.fogEnd)
          : new T.FogExp2(color(env.fogColor), env.fogDensity);
    const props = manifest.materials.find((p) => p.id === env.skybox);
    const sky = env.skyTexture ? textures.get(env.skyTexture) : undefined;
    const environment =
      textures.get(env.reflection) ??
      sky ??
      props?.textures
        .map((s) => textures.get(s.id))
        .find((tex) => tex?.mapping === T.EquirectangularReflectionMapping);
    if (environment) {
      scene.environment = environment;
      scene.environmentIntensity =
        env.reflectionIntensity * (manifest.colorSpace === "Gamma" ? 0.3 : 1);
    }
    const main = manifest.nodes[manifest.camera]?.camera;
    scene.background =
      main?.clear === "Skybox" && (sky ?? environment)
        ? (sky ?? environment)!
        : color(main?.background ?? env.sky);
    if (main?.orthographic && main.clear === "Skybox" && (sky ?? environment)) {
      runtimeCleanup.push(
        addOrthographicSky(scene, (sky ?? environment)!, main.fov),
      );
    }
    scene.updateMatrixWorld(true);
    const animations = editScripts ? undefined : await bindUnityAnimations(
      manifest,
      nodes,
      scene,
      read,
      warnings,
      options.replayOneShots,
    );
    const particles = editScripts ? undefined : await bindUnityParticles(
      manifest,
      nodes,
      materials,
      file => streams.get(file) ?? read(file),
      warnings,
      options.replayOneShots,
    );
    streams.clear();
    if (animations) runtimeCleanup.push(animations.dispose);
    if (particles) runtimeCleanup.push(particles.dispose);
    const update = (time: number, renderer?: T.WebGLRenderer) => {
      animations?.update(time);
      particles?.update(time);
      if (renderer)
        captureUnityTargets(scene, nodes, manifest, targets, renderer);
    };
    update(0);
    return {
      update,
      animatedControllers: animations?.count ?? 0,
      particleMaterials: particles?.animatedMaterials,
      scene,
      camera,
      cameras,
      materials,
      textures: shaderTextures,
      geometries,
      nodes,
      manifest,
      warnings,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
