import * as T from "three";
import { createUnityShaderMaterial, lookupUnityShader } from "./shaders";
import { screenSky, depthCapture } from "./shaders-camera";
import { topologyObject } from "./shaders-topology";
import type { UnityMaterial } from "../unity-assets/types";

function subset(source: T.BufferGeometry, start: number, count: number) {
  const out = new T.BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes))
    out.setAttribute(name, attr);
  if (source.index)
    out.setIndex(
      new T.BufferAttribute(
        source.index.array.subarray(start, start + count),
        1,
      ),
    );
  else out.setIndex(Array.from({ length: count }, (_, i) => i + start));
  out.boundingBox = source.boundingBox;
  out.boundingSphere = source.boundingSphere;
  return out;
}
/** Install source-order color, outline and stencil passes, plus translated primitive stages. */
export async function installUnityPasses(
  scene: T.Scene,
  textures: Map<string, T.Texture> = new Map(),
) {
  const draws: T.Mesh[] = [];
  let points = false;
  scene.traverse((node) => {
    if (node instanceof T.Mesh) draws.push(node);
    if (node instanceof T.PointLight || node instanceof T.SpotLight)
      points = true;
  });
  const updates: ((cam: T.Camera, renderer?: T.WebGLRenderer) => void)[] = [],
    dispose: (() => void)[] = [];
  // ShaderToy examples assign a screen-coordinate procedural to RenderSettings.skybox.
  // Re-evaluate the authored shader at the viewport resolution and current time.
  const manifest = scene.userData.unity;
  const skySource = manifest?.materials?.find(
    (m: UnityMaterial) => m.id === manifest.environment?.skybox,
  );
  if (skySource?.shaderPath?.includes("/ShaderToy/")) {
    const skyMat = await createUnityShaderMaterial(skySource, textures);
    if (skyMat) {
      const sky = screenSky(scene, skyMat);
      updates.push(sky.update);
      dispose.push(sky.dispose);
    }
  }
  const bakedVariants = new Map<T.Material, T.ShaderMaterial>();
  for (const draw of draws) {
    let slots = Array.isArray(draw.material) ? draw.material : [draw.material];
    if (
      (draw.userData.unity?.baked?.lightmap ?? -1) >= 0 &&
      slots.some((m) => m.userData.unityShader?.lightmap)
    ) {
      const authored = draw.material;
      slots = await Promise.all(
        slots.map(async (source) => {
          const info = source.userData.unityShader,
            d = source.userData.unity as UnityMaterial | undefined;
          if (!info?.lightmap || !d || !(source instanceof T.ShaderMaterial))
            return source;
          let m = bakedVariants.get(source);
          if (!m) {
            m =
              (await createUnityShaderMaterial(
                { ...d, keywords: [...d.keywords, "LIGHTMAP_ON"] },
                textures,
              )) ?? undefined;
            if (!m) return source;
            m.userData.unity = d;
            bakedVariants.set(source, m);
            for (const k of Object.keys(m.uniforms))
              if (k.startsWith("_") && source.uniforms[k])
                m.uniforms[k] = source.uniforms[k];
            const owned = m;
            dispose.push(() => owned.dispose());
          }
          return m;
        }),
      );
      draw.material = Array.isArray(authored) ? slots : slots[0];
      dispose.push(() => {
        draw.material = authored;
      });
    }
    const lists = slots.map((material) => {
      const meta = material.userData.unityShader;
      if (!meta) return [];
      const info = lookupUnityShader(meta.id);
      return (
        info?.passes.filter(
          (p) =>
            !p.reason &&
            !p.action &&
            (p.index === meta.passIndex ||
              [
                "",
                "ALWAYS",
                "FORWARDBASE",
                "SRPDEFAULTUNLIT",
                "UNIVERSALFORWARD",
              ].includes(p.mode.toUpperCase()) ||
              (p.mode.toUpperCase() === "FORWARDADD")),
        ) ?? []
      );
    });
    if (
      !lists.some(
        (list, i) => list.length > 1 || slots[i].userData.unityShader?.adapter,
      )
    )
      continue;
    const original = draw.geometry;
    const groups =
      slots.length === 1
        ? [
            {
              start: 0,
              count:
                original.index?.count ??
                original.getAttribute("position").count,
              materialIndex: 0,
            },
          ]
        : original.groups;
    // Keep the source object and its transform, layers, parent and animation targets intact.
    const empty = new T.BufferGeometry();
    draw.geometry = empty;
    dispose.push(() => {
      draw.geometry = original;
      empty.dispose();
    });
    for (const group of groups) {
      const i = group.materialIndex ?? 0,
        primary = slots[i];
      if (!primary) continue;
      const geo =
        groups.length === 1
          ? original
          : subset(original, group.start, group.count);
      if (geo !== original) dispose.push(() => geo.dispose());
      const meta = primary.userData.unityShader;
      const passes = lists[i].length
        ? lists[i]
        : [{ index: 0, adapter: undefined }];
      for (const p of passes) {
        let material = primary;
        if (meta && p.index !== meta.passIndex) {
          const desc = (primary.userData.unity ?? {
            shaderGuid: meta.id,
          }) as Partial<UnityMaterial>;
          const extra = await createUnityShaderMaterial(
            desc,
            textures,
            p.index,
          );
          if (!extra) continue;
          // UI edits and script-driven textures should affect every pass that uses the slot.
          if (primary instanceof T.ShaderMaterial)
            for (const key of Object.keys(extra.uniforms)) {
              if (key.startsWith("_") && primary.uniforms[key])
                extra.uniforms[key] = primary.uniforms[key];
            }
          primary.userData.preparePreviewPass?.(extra, p.index);
          material = extra;
          dispose.push(() => extra.dispose());
        }
        const adapted =
          p.adapter &&
          p.adapter !== "shadow-receiver" &&
          material instanceof T.ShaderMaterial
            ? topologyObject(geo, material, p.adapter)
            : null;
        const node = adapted?.node ?? new T.Mesh(geo, material);
        node.name = draw.name + " / " + p.index;
        node.layers.mask = draw.layers.mask;
        node.renderOrder = draw.renderOrder + p.index * 0.001;
        node.receiveShadow = draw.receiveShadow;
        node.castShadow =
          draw.castShadow && (!meta || p.index === meta.passIndex);
        node.userData.unity = draw.userData.unity;
        if (adapted) {
          dispose.push(adapted.dispose);
          if (adapted.update) updates.push(adapted.update);
        }
        draw.add(node);
        dispose.push(() => node.removeFromParent());
        if ("mode" in p && p.mode?.toUpperCase() === "FORWARDADD" && !adapted) {
          const originalPointDraw=points;
          const extraNodes:T.Mesh[]=[];
          updates.push(()=>{
            const studio=scene.userData.galleryStudioLights as {edited:boolean;lights:T.Light[]}|undefined;
            if(!studio?.edited){
              node.visible=originalPointDraw;delete node.userData.galleryAddLight;
              extraNodes.forEach(n=>n.visible=false);return;
            }
            const pointLights=studio.lights.filter(l=>l instanceof T.PointLight);
            const wanted=pointLights.length;
            node.visible=wanted>0;
            if(wanted)node.userData.galleryAddLight=pointLights[0];
            else delete node.userData.galleryAddLight;
            while(extraNodes.length<Math.max(0,wanted-1)){
              const added=new T.Mesh(geo,material);
              added.name=node.name+" / studio additive";
              added.layers.mask=node.layers.mask;added.renderOrder=node.renderOrder;
              added.userData.unity=node.userData.unity;draw.add(added);extraNodes.push(added);
            }
            extraNodes.forEach((added,i)=>{
              added.visible=i+1<wanted;
              added.userData.galleryAddLight=pointLights[i+1];
            });
          });
          node.visible=originalPointDraw;
          dispose.push(()=>extraNodes.forEach(n=>n.removeFromParent()));
        }
      }
    }
  }
  const raw = new Set<T.ShaderMaterial>();
  scene.traverse((node) => {
    if (node instanceof T.Mesh)
      for (const m of Array.isArray(node.material)
        ? node.material
        : [node.material])
        if (m instanceof T.ShaderMaterial) raw.add(m);
  });
  const depth = depthCapture(scene, [...raw]);
  if (depth) {
    updates.push(depth.update);
    dispose.push(depth.dispose);
  }
  return {
    update: (cam: T.Camera, renderer?: T.WebGLRenderer) => {
      for (const update of updates) update(cam, renderer);
    },
    dispose: () => {
      for (const fn of dispose.reverse()) fn();
      dispose.length = 0;
    },
  };
}
