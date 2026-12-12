import * as T from "three";
import { CameraPasses } from "./renderer";
import { meshFor, nodeReference, sceneNodes } from "./source-runtime";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehavior,
  type UnityBehaviorContext,
} from "./types";

export function prop(
  ctx: UnityBehaviorContext,
  e: SerializedBehavior,
  k: string,
) {
  const record = sceneNodes(ctx)
    .find((n) => n.name === e.node)
    ?.behaviours?.find((b) => e.script.endsWith("/" + b.type + ".cs"));
  return record?.properties.find((p) => p.name === k)?.value;
}
export function bindSampler(
  mat: T.Material,
  field: string,
  texture: T.Texture,
) {
  const native = mat as T.ShaderMaterial;
  if (native.uniforms?.[field]) {
    const old = native.uniforms[field].value;
    native.uniforms[field].value = texture;
    return () => {
      native.uniforms[field].value = old;
    };
  }
  if (field === "_MainTex" && "map" in mat) {
    const surface = mat as T.MeshStandardMaterial,
      old = surface.map;
    surface.map = texture;
    surface.needsUpdate = true;
    return () => {
      surface.map = old;
      surface.needsUpdate = true;
    };
  }
  return null;
}
function lookup<T>(
  ctx: UnityBehaviorContext,
  e: SerializedBehavior,
  k: string,
  map?: Map<string, T>,
) {
  const id = prop(ctx, e, k);
  if (typeof id === "string") return map?.get(id);
  const ref = vectorValue(e, k);
  return map?.get(String(ref.guid) + "_" + ref.fileID);
}
function snapshot(
  ctx: UnityBehaviorContext,
  e: SerializedBehavior,
): UnityBehavior | null {
  const panel = meshFor(ctx, e.node),
    target = nodeReference(ctx, e, "targetObject"),
    root = target && ctx.nodes?.[sceneNodes(ctx).indexOf(target)];
  let subject: T.Mesh | undefined;
  root?.traverse((o) => {
    if (!subject && (o as T.Mesh).isMesh) subject = o as T.Mesh;
  });
  if (!subject && target) {
    subject = meshFor(ctx, target.path);
    if (!subject)
      ctx.scene.traverse((o) => {
        if (
          !subject &&
          (o as T.Mesh).isMesh &&
          o.userData.unity?.path?.startsWith(target.path + "/")
        )
          subject = o as T.Mesh;
      });
  }
  if (!subject || !panel) return null;
  const rt = new T.WebGLRenderTarget(512, 512, { samples: 4 }),
    mat = lookup(ctx, e, "replaceMaterial", ctx.materials) || subject.material;
  const probe = new T.Mesh(subject.geometry, mat),
    stage = new T.Scene();
  stage.background = new T.Color(0.5, 0.5, 0.5);
  stage.add(probe);
  probe.matrixAutoUpdate = false;
  probe.frustumCulled = false;
  const bindings = (
    Array.isArray(panel.material) ? panel.material : [panel.material]
  )
    .map((m) => bindSampler(m, "_MainTex", rt.texture))
    .filter(Boolean);
  if (!bindings.length) {
    rt.dispose();
    return null;
  }
  const object = subject;
  return {
    implemented: [e.script],
    render() {
      const dest = ctx.renderer.getRenderTarget();
      object.updateWorldMatrix(true, false);
      probe.matrix.copy(object.matrixWorld);
      probe.matrixWorldNeedsUpdate = true;
      ctx.renderer.setRenderTarget(rt);
      ctx.renderer.render(stage, ctx.camera);
      ctx.renderer.setRenderTarget(dest);
      ctx.renderer.render(ctx.scene, ctx.camera);
    },
    dispose() {
      for (const reset of bindings) reset!();
      rt.dispose();
    },
  };
}

function drawMesh(
  ctx: UnityBehaviorContext,
  e: SerializedBehavior,
): UnityBehavior | null {
  const g = lookup(ctx, e, "mesh", ctx.geometries),
    mat = lookup(ctx, e, "mat", ctx.materials),
    n = nodeReference(ctx, e, "trs"),
    target = n && ctx.nodes?.[sceneNodes(ctx).indexOf(n)];
  if (!g || !mat || !target) return null;
  const mesh = new T.Mesh(g, mat);
  mesh.name = "Unity CommandDrawMesh";
  ctx.scene.add(mesh);
  mesh.matrixAutoUpdate = false;
  return {
    implemented: [e.script],
    timeDependent: false,
    update() {
      target.updateWorldMatrix(true, false);
      mesh.matrix.copy(target.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
    },
  };
}

function bake(
  ctx: UnityBehaviorContext,
  entries: SerializedBehavior[],
): UnityBehavior | null {
  const program = new CameraPasses(ctx, false, true),
    camera = new T.Camera();
  const targets: T.WebGLRenderTarget[] = [],
    outputs: string[] = [],
    preview = program.pass("return sampleInput(uv);");
  const bakes: (() => void)[] = [];
  let selected = -1;
  for (const e of entries.filter(
    (e) => e.enabled && e.script.endsWith("/CommandBufferBakeTexture.cs"),
  )) {
    const geo = lookup(ctx, e, "mesh", ctx.geometries),
      mat = lookup(ctx, e, "material", ctx.materials) as
        T.RawShaderMaterial | undefined;
    if (!geo || !mat?.isRawShaderMaterial) continue;
    const rt = new T.WebGLRenderTarget(1024, 1024),
      fixed = rt.clone();
    targets.push(rt, fixed);
    const stage = new T.Scene(),
      mesh = new T.Mesh(geo, mat);
    stage.background = new T.Color(0);
    mesh.frustumCulled = false;
    stage.add(mesh);
    const fixedMat = lookup(ctx, e, "fixedMaterial", ctx.materials) as
      T.ShaderMaterial | undefined;
    const values = fixedMat?.uniforms?._BackgroundColor?.value || [0, 0, 0];
    const bg = new T.Vector3(values[0] || 0, values[1] || 0, values[2] || 0),
      color = vectorValue(e, "color");
    const expand = program.pass(
      `vec3 original=sampleInput(uv);if(distance(original,bg)>=.001)return original;
      float best=0.;vec3 winner=bg;for(int x=-3;x<=3;x++)for(int y=-3;y<=3;y++){
        vec3 c=clamp(sampleInput(uv+vec2(float(x),float(y))*texel),0.,1.);float d=distance(c,bg);if(d>best){best=d;winner=c;}}
      return winner;`,
      { bg: { value: bg } },
    );
    outputs.push(e.node + " · UV bake", e.node + " · Expanded edges");
    bakes.push(() => {
      if (mat.uniforms._PixelNumber)
        mat.uniforms._PixelNumber.value = numberValue(e, "pixelNum", 100);
      if (mat.uniforms._Color)
        mat.uniforms._Color.value = new Float32Array([
          color.r,
          color.g,
          color.b,
          color.a,
        ]);
      ctx.renderer.setRenderTarget(rt);
      ctx.renderer.render(stage, camera);
      program.draw(expand, rt, fixed);
    });
  }
  if (!targets.length) {
    program.dispose();
    return null;
  }
  let dirty = true;
  return {
    implemented: [
      entries.find((e) => e.script.endsWith("/CommandBufferBakeTexture.cs"))!
        .script,
    ],
    outputs,
    setOutput(value) {
      selected = outputs.indexOf(value || "");
    },
    render() {
      const dest = ctx.renderer.getRenderTarget();
      if (dirty) {
        for (const run of bakes) run();
        dirty = false;
      }
      if (selected >= 0) program.draw(preview, targets[selected], dest);
      else {
        ctx.renderer.setRenderTarget(dest);
        ctx.renderer.render(ctx.scene, ctx.camera);
      }
    },
    dispose() {
      program.dispose();
      for (const rt of targets) rt.dispose();
    },
  };
}

export function installMeshCommand(
  ctx: UnityBehaviorContext,
  name: string,
  e: SerializedBehavior,
  entries: SerializedBehavior[],
) {
  if (name === "CommandBuffer2") return snapshot(ctx, e);
  if (name === "CommandDrawMesh") return drawMesh(ctx, e);
  if (name === "CommandBufferBakeTexture") return bake(ctx, entries);
  return null;
}
