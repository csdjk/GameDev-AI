import * as T from "three";
import { sampleTexture } from "./sample-texture";
import type { SceneResources } from "./viewer";
import type { Item } from "./index-types";
import { spriteStudy } from "./sprite-study";

// The two UI studies use Screen Space Overlay canvases with anchored Image components.
export function installCanvas(data: SceneResources | undefined, renderer: T.WebGLRenderer,
  study?: { scene:T.Scene; item:Item; sample?:T.ShaderMaterial }) {
  const flat = study && spriteStudy(study.item,data,study.sample);
  if (!flat && !data) return null;
  const overlay = new T.Scene(),
    camera = new T.OrthographicCamera(0, 1, 1, 0, 0.1, 10);
  camera.position.z = 1;
  const cleanup: (() => void)[] = [],
    layout: ((w: number, h: number) => void)[] = [];
  if (flat && study) {
    study.scene.traverse(n=>{if(n instanceof T.Mesh || n instanceof T.Sprite) n.visible=false;});
    overlay.add(flat.panel);
    layout.push(flat.layout);
    cleanup.push(flat.dispose);
  }
  if (data && !flat) for (const node of data.manifest.nodes) {
    const sprite = node.image,
      rect = node.rect;
    if (!sprite?.enabled || !rect || !node.active) continue;
    const canvas = data.manifest.nodes[node.parent]?.canvas;
    if (!canvas?.enabled || canvas.mode === "WorldSpace") continue;
    const saved = node.behaviours
      .find((b) => b.type === "Image")
      ?.properties.find((p) => p.name === "m_Material")?.value;
    const key =
      typeof saved === "string" ? saved : (saved as { id?: string })?.id;
    let material = key ? data.materials.get(key) : undefined;
    let tex = data.textures.get(sprite.spriteTexture);
    if (!tex) {
      tex = sampleTexture("_MainTex", "UI");
      const generated = tex;
      cleanup.push(() => generated.dispose());
    }
    if (material instanceof T.ShaderMaterial && material.uniforms._MainTex) {
      const map = tex.clone();
      map.colorSpace = T.NoColorSpace;
      map.needsUpdate = true;
      material.uniforms._MainTex.value = map;
      cleanup.push(() => map.dispose());
    } else {
      material = new T.MeshBasicMaterial({ map: tex, transparent: true });
      const owned = material;
      cleanup.push(() => owned.dispose());
    }
    material.depthWrite = false;
    material.depthTest = false;
    const geom = new T.PlaneGeometry(1, 1),
      uv = geom.getAttribute("uv"),
      [u0, v0, u1, v1] = sprite.uv;
    const color = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      color.set(sprite.color, i * 4);
      uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    }
    geom.setAttribute("color", new T.BufferAttribute(color, 4));
    const panel = new T.Mesh(geom, material);
    panel.renderOrder = canvas.sortingOrder;
    overlay.add(panel);
    cleanup.push(() => geom.dispose());
    layout.push((w, h) => {
      const scaler = canvas.scaler;
      const ratio =
        scaler?.mode === "ScaleWithScreenSize"
          ? Math.exp(
              Math.log(w / scaler.referenceResolution[0]) * (1 - scaler.match) +
                Math.log(h / scaler.referenceResolution[1]) * scaler.match,
            )
          : canvas.scaleFactor;
      const ax = w * rect.anchorMin[0] + rect.offsetMin[0] * ratio,
        ay = h * rect.anchorMin[1] + rect.offsetMin[1] * ratio;
      const bx = w * rect.anchorMax[0] + rect.offsetMax[0] * ratio,
        by = h * rect.anchorMax[1] + rect.offsetMax[1] * ratio;
      let width = bx - ax,
        height = by - ay;
      if (sprite.preserveAspect) {
        const factor = Math.min(
          width / sprite.spriteSize[0],
          height / sprite.spriteSize[1],
        );
        width = sprite.spriteSize[0] * factor;
        height = sprite.spriteSize[1] * factor;
      }
      panel.position.set((ax + bx) / 2, (ay + by) / 2, 0);
      panel.scale.set(width, height, 1);
    });
  }
  if (!layout.length) return null;
  let width = 1, height = 1;
  return {
    scene: overlay, camera,
    resize(w: number, h: number) {
      width = w;
      height = h;
      for (const apply of layout) apply(w, h);
    },
    render(time: number, imageView: T.Vector3) {
      const scale = imageView.z;
      camera.left = width * (.5 - (.5 + imageView.x) / scale);
      camera.bottom = height * (.5 - (.5 + imageView.y) / scale);
      camera.right = camera.left + width / scale;
      camera.top = camera.bottom + height / scale;
      camera.updateProjectionMatrix();
      const prior = renderer.autoClear;
      overlay.userData.unityTime = time;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay, camera);
      renderer.autoClear = prior;
    },
    dispose() {
      cleanup.forEach((f) => f());
      overlay.clear();
    },
  };
}
