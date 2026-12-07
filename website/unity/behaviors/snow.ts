import * as T from "three";
import { CameraPasses } from "./renderer";
import { bindSampler } from "./commands";
import { cameraFor, nodeReference, meshFor } from "./source-runtime";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehaviorContext,
  type UnityBehavior,
} from "./types";

export function installSnow(
  ctx: UnityBehaviorContext,
  name: string,
  data: SerializedBehavior,
): UnityBehavior | null {
  if (name !== "SnowGround" && name !== "DrawTexture") return null;
  const surface = meshFor(ctx, data.node);
  if (!surface) return null;
  const brush = name === "DrawTexture",
    cam = cameraFor(ctx, nodeReference(ctx, data, "drawCamera"));
  if (!brush && !cam) return null;
  const p = new CameraPasses(ctx, false, true),
    a = new T.WebGLRenderTarget(1024, 1024),
    b = a.clone(),
    current = a.clone(),
    footprints = a.clone();
  const mats = (
    Array.isArray(surface.material) ? surface.material : [surface.material]
  ) as T.ShaderMaterial[];
  const resets = mats
    .map((m) => bindSampler(m, "_MaskTex", current.texture))
    .filter(Boolean);
  if (!resets.length) {
    p.dispose();
    for (const target of [a, b, current, footprints]) target.dispose();
    return null;
  }
  const viewProjection = new T.Matrix4(),
    flip = new T.Matrix4().makeScale(1, 1, -1);
  const brushColor = vectorValue(data, "brushColor"),
    cursor = new T.Vector2(0.5, 0.5),
    pick = new T.Vector2(),
    ray = new T.Raycaster();
  const stamp = p.pass(
    "return clamp(sampleInput(uv)+brushColor*strength*pow(clamp(1.-distance(uv,cursor),0.,1.),500./size),0.,1.);",
    {
      brushColor: {
        value: new T.Vector3(
          brushColor.r || 0,
          brushColor.g || 0,
          brushColor.b || 0,
        ),
      },
      strength: { value: numberValue(data, "brushStrength", 1) },
      size: { value: numberValue(data, "brushSize", 1) },
      cursor: { value: cursor },
    },
  );
  const accumulate = p.pass(
    "return clamp(sampleInput(uv)+texture2D(feet,uv).rgb,0.,1.);",
    { feet: { value: footprints.texture } },
  );
  const blur = p.pass(
    "vec3 c=vec3(0.);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)c+=sampleInput(uv+vec2(float(i),float(j))*radius*texel);return c/9.;",
    { radius: { value: numberValue(data, "blurRadius", 1) } },
  );
  const copy = p.pass("return sampleInput(uv);"),
    white = new T.MeshBasicMaterial({ color: 0xffffff }),
    black = new T.Color(0);
  let holding = false,
    debug = false,
    clear = true;
  function point(e: PointerEvent) {
    const r = ctx.element.getBoundingClientRect();
    pick.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    );
    holding = !!(e.buttons & 1);
  }
  const up = () => {
    holding = false;
  };
  if (brush) {
    ctx.element.addEventListener("pointerdown", point);
    ctx.element.addEventListener("pointermove", point);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  return {
    implemented: [data.script],
    outputs: ["Accumulated snow mask"],
    setOutput(value) {
      debug = !!value;
    },
    render() {
      const { renderer, scene } = ctx,
        dest = renderer.getRenderTarget();
      if (clear) {
        const c = renderer.getClearColor(new T.Color()),
          alpha = renderer.getClearAlpha();
        renderer.setClearColor(0x000000, 1);
        for (const rt of [a, b, current, footprints]) {
          renderer.setRenderTarget(rt);
          renderer.clear();
        }
        renderer.setClearColor(c, alpha);
        clear = false;
      }
      if (brush && holding) {
        ray.layers.enableAll();
        ray.setFromCamera(pick, ctx.camera as T.PerspectiveCamera);
        const hit = ray.intersectObject(surface, false)[0];
        if (hit?.uv) {
          cursor.copy(hit.uv);
          p.draw(stamp, a, b);
          p.draw(copy, b, a);
          p.draw(copy, a, current);
        }
      } else if (!brush && cam) {
        cam.updateWorldMatrix(true, false);
        viewProjection
          .multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
          .multiply(flip);
        for (const m of mats) {
          const u = m.uniforms?.hlslcc_mtx4x4_GroundCameraMatrixVP;
          if (u) u.value = viewProjection.elements;
          if (m.uniforms?._MaskTex_TexelSize)
            m.uniforms._MaskTex_TexelSize.value = [
              1 / 1024,
              1 / 1024,
              1024,
              1024,
            ];
        }
        const over = scene.overrideMaterial,
          bg = scene.background;
        try {
          scene.overrideMaterial = white;
          scene.background = black;
          renderer.setRenderTarget(footprints);
          renderer.render(scene, cam);
        } finally {
          scene.overrideMaterial = over;
          scene.background = bg;
        }
        p.draw(accumulate, a, b);
        p.draw(copy, b, a);
        p.draw(copy, b, current);
        for (let i = 0; i < numberValue(data, "iteration", 1); i++) {
          p.draw(blur, current, b);
          p.draw(blur, b, current);
        }
      }
      if (debug) p.draw(copy, current, dest);
      else {
        renderer.setRenderTarget(dest);
        renderer.render(scene, ctx.camera);
      }
    },
    dispose() {
      ctx.element.removeEventListener("pointerdown", point);
      ctx.element.removeEventListener("pointermove", point);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      for (const reset of resets) reset!();
      for (const target of [a, b, current, footprints]) target.dispose();
      white.dispose();
      p.dispose();
    },
  };
}
