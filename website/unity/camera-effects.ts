import * as T from "three";
import { createUnityDisplayTarget } from "./behaviors/renderer";
import type { SceneResources } from "./viewer";
import type { UnityBehaviour } from "../unity-assets/types";
type Behavior = {
  name: string;
  geometryTarget?: T.WebGLRenderTarget;
  render?(): void;
  drawOriginal?(): void;
  update?(): void;
  resize?(w: number, h: number): void;
  dispose(): void;
};
const read = (b: UnityBehaviour, n: string) =>
  b.properties.find((v) => v.name === n)?.value;
const number = (b: UnityBehaviour, n: string, f: number) =>
  Number(read(b, n) ?? f);
const nodeIndex = (value: unknown) => (value as { node?: number })?.node ?? -1;
const quadVertex =
  "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}";
function sss(
  data: SceneResources,
  b: UnityBehaviour,
  r: T.WebGLRenderer,
  c: T.Camera,
): Behavior {
  const src = new T.WebGLRenderTarget(1, 1),
    mask = new T.WebGLRenderTarget(1, 1),
    a = new T.WebGLRenderTarget(1, 1),
    z = new T.WebGLRenderTarget(1, 1);
  const quad = new T.PlaneGeometry(2, 2),
    fs = new T.Scene(),
    cam = new T.Camera();
  const settings = {
    src: { value: src.texture },
    originalOnly: { value: false },
    blur: { value: a.texture },
    mask: { value: mask.texture },
    stepUV: { value: new T.Vector2() },
    color: {
      value: new T.Vector3().fromArray(
        (read(b, "sssColor") ?? [1, 0.2, 0]) as number[],
      ),
    },
    amount: { value: number(b, "scatteringStrenth", 1) },
  };
  const blur = new T.ShaderMaterial({
    uniforms: settings,
    vertexShader: quadVertex,
    fragmentShader:
      "varying vec2 v;uniform sampler2D src;uniform vec2 stepUV;void main(){vec3 s=texture2D(src,v).rgb*.4026+(texture2D(src,v-stepUV).rgb+texture2D(src,v+stepUV).rgb)*.2442+(texture2D(src,v-2.*stepUV).rgb+texture2D(src,v+2.*stepUV).rgb)*.0545;gl_FragColor=vec4(s,1.);}",
    depthTest: false,
    depthWrite: false,
  });
  const composite = new T.ShaderMaterial({
    uniforms: settings,
    vertexShader: quadVertex,
    fragmentShader:
      "varying vec2 v;uniform sampler2D src,blur,mask;uniform vec3 color;uniform float amount;uniform bool originalOnly;void main(){vec3 s=texture2D(src,v).rgb;if(originalOnly){gl_FragColor=vec4(s,1.);return;}float fac=1.-sqrt(clamp(max(s.r,max(s.g,s.b)),0.,1.));gl_FragColor=vec4(s+texture2D(blur,v).rgb*texture2D(mask,v).rgb*color*amount*fac,1.);}",
    depthTest: false,
    depthWrite: false,
  });
  const q = new T.Mesh(quad, blur);
  fs.add(q);
  const masked = new T.Scene();
  masked.background = new T.Color(0);
  const m = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const copies: { src: T.Mesh; dst: T.Mesh }[] = [];
  const refs = read(b, "targetObjects");
  let roots = Array.isArray(refs)
    ? refs.map((o) => data.nodes[nodeIndex(o)]).filter(Boolean)
    : [];
  if (!roots.length)
    roots = data.nodes.filter((o) => o.name === "Head_Thickness");
  for (const node of roots) {
    node.traverse((src) => {
      if (src instanceof T.Mesh) {
        const dst = new T.Mesh(src.geometry, m);
        dst.matrixAutoUpdate = false;
        dst.layers.mask = src.layers.mask;
        masked.add(dst);
        copies.push({ src, dst });
      }
    });
  }
  return {
    name: b.type,
    geometryTarget: src,
    drawOriginal() {
      settings.originalOnly.value = true;
      try { r.render(fs, cam); }
      finally { settings.originalOnly.value = false; }
    },
    render() {
      if (mask.samples !== src.samples) {
        mask.dispose();
        mask.samples = src.samples;
      }
      const prev = r.getRenderTarget();
      r.setRenderTarget(src);
      r.render(data.scene, c);
      for (const pair of copies) pair.dst.matrix.copy(pair.src.matrixWorld);
      r.setRenderTarget(mask);
      r.render(masked, c);
      q.material = blur;
      settings.src.value = src.texture;
      settings.stepUV.value.set(0, 0);
      r.setRenderTarget(a);
      r.render(fs, cam);
      for (let i = 0; i < number(b, "iteration", 1); i++) {
        const radius = 1 + i * number(b, "blurRadius", 1);
        settings.src.value = a.texture;
        settings.stepUV.value.set(0, radius / a.height);
        r.setRenderTarget(z);
        r.render(fs, cam);
        settings.src.value = z.texture;
        settings.stepUV.value.set(radius / a.width, 0);
        r.setRenderTarget(a);
        r.render(fs, cam);
      }
      q.material = composite;
      settings.src.value = src.texture;
      r.setRenderTarget(prev);
      r.render(fs, cam);
    },
    resize(w, h) {
      const d = r.getPixelRatio(),
        shift = 2 ** number(b, "downSample", 2);
      src.setSize(w * d, h * d);
      mask.setSize(w * d, h * d);
      a.setSize(
        Math.max(1, Math.floor((w * d) / shift)),
        Math.max(1, Math.floor((h * d) / shift)),
      );
      z.setSize(a.width, a.height);
    },
    dispose() {
      [src, mask, a, z, quad, m, blur, composite].forEach((v) => v.dispose());
    },
  };
}
export function installCameraEffects(
  data: SceneResources,
  r: T.WebGLRenderer,
  c: T.Camera,
) {
  const all: Behavior[] = [];
  for (let i = 0; i < data.nodes.length; i++) {
    const n = data.manifest.nodes[i],
      g = data.nodes[i];
    if (!n.active) continue;
    for (const b of n.behaviours) {
      if (!b.enabled) continue;
      if (b.type === "ScreenSpaceSSS") {
        all.push(sss(data, b, r, c));
        continue;
      }
      if (b.type === "CameraDir") {
        g.userData.initialForward = c
          .getWorldDirection(new T.Vector3())
          .toArray();
        all.push({ name: b.type, dispose() {} });
        continue;
      }
      if (b.type === "OutlineStencil") {
        const quad = new T.PlaneGeometry(2, 2);
        const mat = new T.ShaderMaterial({
          uniforms:{diagnostic:{value:false}},
          vertexShader: quadVertex,
          fragmentShader: `varying vec2 v; uniform bool diagnostic;
            void main(){
              if(diagnostic){
                if(v.x<.5) discard;
                gl_FragColor=vec4(1.,0.,0.,1.);
              } else {
                float band=smoothstep(.4,.85,cos((gl_FragCoord.y+.28*gl_FragCoord.x)*.55));
                gl_FragColor=vec4(.09,.81,.98,.39+.38*band);
              }
            }`,
          transparent:true,
          depthTest: false,
          depthWrite: false,
          stencilWrite: true,
          stencilWriteMask: 0,
          stencilFunc: T.EqualStencilFunc,
          stencilRef: 2,
        });
        const overlay = new T.Scene();
        const image = new T.Mesh(quad, mat);
        overlay.add(image);
        const color = createUnityDisplayTarget(r);
        const copy = new T.ShaderMaterial({
          uniforms: { source: { value: color.texture } }, vertexShader: quadVertex,
          fragmentShader: "varying vec2 v; uniform sampler2D source; void main(){gl_FragColor=texture2D(source,v);}",
          depthTest: false, depthWrite: false, toneMapped: false,
        });
        const cam = new T.Camera();
        all.push({
          name: b.type,
          render() {
            mat.uniforms.diagnostic.value=!!data.scene.userData.stencilDiagnostic;
            const previous = r.getRenderTarget();
            if (color.samples > 0) r.setRenderTarget(color);
            r.render(data.scene, c);
            const clear = r.autoClear;
            r.autoClear = false;
            r.render(overlay, cam);
            r.autoClear = clear;
            if (color.samples > 0) {
              r.setRenderTarget(previous);
              image.material = copy;
              r.render(overlay, cam);
              image.material = mat;
            }
          },
          geometryTarget: color,
          drawOriginal() {
            const previous = r.getRenderTarget();
            if (color.samples > 0) r.setRenderTarget(color);
            r.render(data.scene, c);
            if (color.samples > 0) {
              r.setRenderTarget(previous);
              image.material = copy;
              try { r.render(overlay, cam); }
              finally { image.material = mat; }
            }
          },
          resize(w, h) {
            const ratio = r.getPixelRatio();
            color.setSize(Math.max(1, Math.floor(w * ratio)), Math.max(1, Math.floor(h * ratio)));
          },
          dispose() {
            color.dispose();
            copy.dispose();
            quad.dispose();
            mat.dispose();
          },
        });
        continue;
      }
      if (b.type === "DynamicBatch") {
        const geo = new T.BoxGeometry(1, 1, 1),
          mat = new T.MeshStandardMaterial({ color: 0xbcbcbc }),
          draw = new T.InstancedMesh(geo, mat, 100),
          matrix = new T.Matrix4();
        for (let j = 0; j < 100; j++)
          draw.setMatrixAt(j, matrix.makeTranslation(j, 0, 0));
        data.scene.add(draw);
        all.push({
          name: b.type,
          dispose() {
            draw.removeFromParent();
            draw.dispose();
            geo.dispose();
            mat.dispose();
          },
        });
        continue;
      }
      if (b.type === "UpdateProps") {
        const obj = data.nodes[nodeIndex(read(b, "obj"))],
          plane = data.nodes[nodeIndex(read(b, "plane"))];
        if (!obj || !plane) continue;
        const p = new T.Vector3(),
          normal = new T.Vector3(),
          q = new T.Quaternion();
        all.push({
          name: b.type,
          update() {
            plane.getWorldPosition(p);
            normal.set(0, 1, 0).applyQuaternion(plane.getWorldQuaternion(q));
            obj.traverse((node) => {
              if (node instanceof T.Mesh)
                for (const mat of Array.isArray(node.material)
                  ? node.material
                  : [node.material])
                  if (mat instanceof T.ShaderMaterial) {
                    if (mat.uniforms.n)
                      mat.uniforms.n.value = [normal.x, normal.y, -normal.z];
                    if (mat.uniforms.p)
                      mat.uniforms.p.value = [p.x, p.y, -p.z];
                  }
            });
          },
          dispose() {},
        });
        continue;
      }
      if (b.type === "playerShadow") {
        const target = data.manifest.nodes[nodeIndex(read(b, "shadow"))],
          tex = data.textures.get(n.sprite?.texture ?? "");
        if (target && tex) {
          for (const id of target.materials) {
            const mat = data.materials.get(id);
            if (mat instanceof T.ShaderMaterial && mat.uniforms._PlayerTex)
              mat.uniforms._PlayerTex.value = tex;
          }
          all.push({ name: b.type, dispose() {} });
        }
      }
    }
  }
  const pass = all.find((x) => x.render);
  return {
    implemented: all.map((x) => x.name),
    render: pass?.render,
    drawOriginal: pass?.drawOriginal,
    geometryTarget: pass?.geometryTarget,
    update() {
      all.forEach((a) => a.update?.());
    },
    resize(w: number, h: number) {
      all.forEach((a) => a.resize?.(w, h));
    },
    dispose() {
      all.forEach((a) => a.dispose());
    },
  };
}
