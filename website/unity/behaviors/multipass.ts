import * as THREE from "three";
import { installScreen } from "./screen";
import { CameraPasses } from "./renderer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehavior,
  type UnityBehaviorContext,
} from "./types";

type Descriptor = {
  shaderPath?: string;
  floats?: { name: string; value: number }[];
  colors?: { name: string; value: number[] }[];
  textures?: { name: string; id: string; scale: number[]; offset: number[] }[];
};
function float(d: Descriptor, n: string, v: number) {
  return d.floats?.find((p) => p.name === n)?.value ?? v;
}
function drawables(ctx: UnityBehaviorContext) {
  const meshes: THREE.Mesh[] = [];
  ctx.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  return meshes;
}
function namedMaterial(m: THREE.Mesh, path: string) {
  return (Array.isArray(m.material) ? m.material : [m.material]).find(
    (mat) => (mat.userData.unity as Descriptor)?.shaderPath === path,
  );
}
function sideRender(
  ctx: UnityBehaviorContext,
  selected: Set<THREE.Mesh>,
  meshes: THREE.Mesh[],
  mat: THREE.Material | null,
  destination: THREE.WebGLRenderTarget | null,
  background: number | null,
  clear: boolean,
) {
  const { renderer, scene, camera } = ctx,
    hidden: THREE.Mesh[] = [];
  const oldBackground = scene.background,
    oldOverride = scene.overrideMaterial,
    oldLayers = camera.layers.mask,
    auto = renderer.autoClear;
  const oldClear = renderer.getClearColor(new THREE.Color()),
    alpha = renderer.getClearAlpha();
  for (const mesh of meshes)
    if (mesh.visible && !selected.has(mesh)) {
      mesh.visible = false;
      hidden.push(mesh);
    }
  try {
    renderer.autoClear = false;
    scene.background = null;
    scene.overrideMaterial = mat;
    camera.layers.enableAll();
    renderer.setRenderTarget(destination);
    if (background !== null) renderer.setClearColor(background, 1);
    if (clear) renderer.clear();
    renderer.render(scene, camera);
  } finally {
    renderer.setClearColor(oldClear, alpha);
    renderer.autoClear = auto;
    scene.overrideMaterial = oldOverride;
    scene.background = oldBackground;
    camera.layers.mask = oldLayers;
    for (const mesh of hidden) mesh.visible = true;
  }
}

const glassPath =
  "Assets/Scenes/CommandBuffer/BlurryRefraction/GlassWithoutGrab.shader";
function glass(
  ctx: UnityBehaviorContext,
  entry: SerializedBehavior,
): UnityBehavior | null {
  const pane = drawables(ctx).filter((m) => namedMaterial(m, glassPath));
  if (!pane.length) return null;
  const original = namedMaterial(pane[0], glassPath)!,
    d = original.userData.unity as Descriptor;
  const normal = d.textures?.find((t) => t.name === "_BumpMap"),
    tint = d.textures?.find((t) => t.name === "_MainTex");
  const normalMap = normal && ctx.textures?.get(normal.id),
    tintMap = tint && ctx.textures?.get(tint.id);
  if (!normalMap || !tintMap) return null;
  const passes = new CameraPasses(ctx, false, true),
    a = passes.buffer(2),
    b = passes.buffer(2);
  const copy = passes.pass("return sampleInput(uv);");
  const blur = passes.pass(`vec2 d=direction/viewport;
    return .40*sampleInput(uv)+.15*(sampleInput(uv+d)+sampleInput(uv-d))+
    .10*(sampleInput(uv+d*2.)+sampleInput(uv-d*2.))+.05*(sampleInput(uv+d*3.)+sampleInput(uv-d*3.));`);
  const st = (t: { scale: number[]; offset: number[] }) =>
    new THREE.Vector4(
      ...([...t.scale, ...t.offset] as [number, number, number, number]),
    );
  const replacement = new THREE.ShaderMaterial({
    uniforms: {
      grab: { value: a.texture },
      bump: { value: normalMap },
      tint: { value: tintMap },
      dimensions: { value: passes.dimensions },
      normalST: { value: st(normal!) },
      tintST: { value: st(tint!) },
      strength: { value: float(d, "_BumpAmt", 10) },
      mixTint: { value: float(d, "_TintAmt", 0.1) },
    },
    vertexShader: `varying vec2 st;varying vec4 clipPos;void main(){st=uv;clipPos=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=clipPos;}`,
    fragmentShader: `uniform sampler2D grab,bump,tint;uniform vec4 normalST,tintST;uniform vec2 dimensions;uniform float strength,mixTint;varying vec2 st;varying vec4 clipPos;
      void main(){vec2 n=texture2D(bump,st*normalST.xy+normalST.zw).rg*2.-1.;
      vec2 uv=clipPos.xy/clipPos.w*.5+.5+n*strength*2./dimensions*(clipPos.z/clipPos.w);
      vec3 c=mix(texture2D(grab,uv).rgb,texture2D(tint,st*tintST.xy+tintST.zw).rgb,mixTint);
      gl_FragColor=vec4(c,1.);
      }`,
    side: original.side,
  });
  const originals = pane.map((mesh) => mesh.material);
  for (const mesh of pane)
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => (m === original ? replacement : m))
      : replacement;
  return {
    implemented: [entry.script, glassPath],
    resize() {
      passes.resize();
    },
    render() {
      replacement.visible = false;
      let target: THREE.WebGLRenderTarget | null;
      try {
        target = passes.capture();
      } finally {
        replacement.visible = true;
      }
      passes.draw(copy, passes.original, a);
      for (const step of [2, 4]) {
        passes.uniforms.direction.value.set(step, 0);
        passes.draw(blur, a, b);
        passes.uniforms.direction.value.set(0, step);
        passes.draw(blur, b, a);
      }
      ctx.renderer.setRenderTarget(target);
      ctx.renderer.render(ctx.scene, ctx.camera);
    },
    dispose() {
      pane.forEach((m, i) => (m.material = originals[i]));
      replacement.dispose();
      passes.dispose();
    },
  };
}

function outline(
  ctx: UnityBehaviorContext,
  name: string,
  entry: SerializedBehavior,
): UnityBehavior | null {
  const command = name === "CommandBufferOutline",
    shield = name === "DepthShieldOutline";
  const mask = vectorValue(entry, "outlineLayer").m_Bits ?? 0;
  const meshes = drawables(ctx),
    selected = new Set(
      meshes.filter((m) =>
        command
          ? m.userData.unity?.path?.startsWith("dragon/")
          : !!(mask & (1 << m.userData.unity?.layer)),
      ),
    );
  if (!selected.size) return null;
  const p = new CameraPasses(ctx, shield, true),
    ratio = shield ? 1 : 2 ** numberValue(entry, "downSample", 1);
  const maskRT = p.buffer(ratio, true),
    a = p.buffer(ratio),
    b = p.buffer(ratio);
  const mat = shield
    ? new THREE.ShaderMaterial({
        uniforms: {
          farPlane: { value: (ctx.camera as THREE.PerspectiveCamera).far },
        },
        vertexShader:
          "varying float eyeZ;void main(){vec4 v=modelViewMatrix*vec4(position,1.);eyeZ=-v.z;gl_Position=projectionMatrix*v;}",
        fragmentShader:
          "varying float eyeZ;uniform float farPlane;void main(){gl_FragColor=vec4(vec3(eyeZ/farPlane),1.);}",
      })
    : new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const extract = p.pass(
    shield
      ? "float z=sampleInput(uv).r;return vec3(z<1. && -viewPosition(uv).z/cameraFar<=z-.0001?1.:0.);"
      : "return sampleInput(uv);",
  );
  const blur = p.pass(
    shield
      ? `vec3 sum=vec3(0.);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)sum+=sampleInput(uv+vec2(float(i),float(j))*texel*direction.x);return sum/9.;`
      : `vec2 d=direction*texel;return .4026*sampleInput(uv)+.2442*(sampleInput(uv+d)+sampleInput(uv-d))+.0545*(sampleInput(uv+2.*d)+sampleInput(uv-2.*d));`,
  );
  const c = vectorValue(entry, "outlineColor"),
    power = numberValue(entry, "outlinePower", 1);
  const composite = p.pass(
    `float src=texture2D(unblurred,uv).r;` +
      (shield ? "src=1.-step(1.,src);" : "") +
      `float edge=sampleInput(uv).r-src;vec3 back=texture2D(tOriginal,uv).rgb;` +
      (shield ? "back*=clamp(1.-edge,0.,1.);" : "") +
      "return back+clamp(outlineColor*outlinePower*edge,0.,1.);",
    {
      unblurred: { value: maskRT.texture },
      outlineColor: { value: new THREE.Vector3(c.r, c.g, c.b) },
      outlinePower: { value: power },
    },
    true,
  );
  return {
    implemented: [entry.script],
    resize() {
      p.resize();
    },
    update(time) {
      p.update(time);
    },
    render() {
      const dest = p.capture();
      sideRender(
        ctx,
        selected,
        meshes,
        mat,
        maskRT,
        shield ? 0xffffff : 0x000000,
        true,
      );
      p.draw(extract, maskRT, a);
      const iterations = numberValue(
        entry,
        "iterations",
        numberValue(entry, "iteration", 3),
      );
      for (let i = 0; i < iterations; i++) {
        const k = shield
          ? numberValue(entry, "BlurRadius", 1)
          : 1 + i * numberValue(entry, "blurSpread", 0.6);
        p.uniforms.direction.value.set(k, 0);
        p.draw(blur, a, b);
        p.uniforms.direction.value.set(shield ? k : 0, k);
        p.draw(blur, b, a);
      }
      p.draw(composite, a, dest);
    },
    dispose() {
      mat.dispose();
      p.dispose();
    },
  };
}

export function installCommand(
  ctx: UnityBehaviorContext,
  name: string,
  data: SerializedBehavior,
  entries: SerializedBehavior[],
): UnityBehavior | null {
  if (name === "CommandBufferBlurRefraction") return glass(ctx, data);
  if (["OutLine", "DepthShieldOutline", "CommandBufferOutline"].includes(name))
    return outline(ctx, name, data);
  if (name === "CommandBufferDepthFiled") {
    const blur = entries.find(
      (e) => e.enabled && e.script.endsWith("/GaussBlur.cs"),
    );
    const meshes = drawables(ctx),
      subject = new Set(
        meshes.filter((m) => m.userData.unity?.name === data.node),
      );
    let manual: THREE.Mesh | undefined;
    if (!subject.size) {
      // DrawRenderer explicitly draws the authored, disabled Renderer after image effects.
      const node = ctx.nodes?.find((n) => n.userData.unity?.name === data.node);
      const source = node?.userData.unity,
        geo = source && ctx.geometries?.get(source.mesh);
      const slots: THREE.Material[] =
        source?.materials
          .map((id: string) => ctx.materials?.get(id))
          .filter(Boolean) || [];
      if (node && geo && slots.length) {
        manual = new THREE.Mesh(geo, slots.length === 1 ? slots[0] : slots);
        manual.visible = false;
        node.add(manual);
        meshes.push(manual);
        subject.add(manual);
      }
    }
    if (!blur || !subject.size) return null;
    const background = installScreen(ctx, "GaussBlur", blur);
    if (!background?.render) return null;
    return {
      ...background,
      implemented: [data.script, ...background.implemented],
      render() {
        const dest = ctx.renderer.getRenderTarget();
        background.render!();
        if (manual) manual.visible = true;
        try {
          sideRender(ctx, subject, meshes, null, dest, null, false);
        } finally {
          if (manual) manual.visible = false;
        }
      },
      dispose() {
        manual?.removeFromParent();
        background.dispose();
      },
    };
  }
  if (name === "CommandBufferStencil") {
    const p = new CameraPasses(ctx, false, true),
      red = p.pass("return vec3(1.,0.,0.);");
    red.stencilWrite = true;
    red.stencilWriteMask = 0;
    red.stencilFunc = THREE.EqualStencilFunc;
    red.stencilRef = 1;
    return {
      implemented: [data.script],
      resize() {
        p.resize();
      },
      render() {
        const r = ctx.renderer,
          dest = r.getRenderTarget();
        r.render(ctx.scene, ctx.camera);
        const auto = r.autoClear;
        r.autoClear = false;
        try {
          p.draw(red, p.original, dest);
        } finally {
          r.autoClear = auto;
        }
      },
      dispose() {
        p.dispose();
      },
    };
  }
  if (name === "CommandBuffer1") {
    const obj = ctx.scene.getObjectByName(data.node);
    const meshes = drawables(ctx).filter(
      (m) => m.userData.unity?.name === data.node || m === obj,
    );
    if (!meshes.length) return null;
    const m = new THREE.MeshBasicMaterial({ color: 0xff0000 }),
      old = meshes.map((x) => x.material);
    meshes.forEach((x) => (x.material = m));
    return {
      implemented: [data.script],
      dispose() {
        meshes.forEach((x, i) => (x.material = old[i]));
        m.dispose();
      },
    };
  }
  return null;
}
