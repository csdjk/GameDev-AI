import * as T from "three";
import { snowfall } from "./snow-refill";
import { sweepHelpers, sweepSnow } from "./snow-surface";
import { createSnowWalker } from "./snow-walker";
import { CameraPasses } from "./renderer";
import { bindCanvasTap } from "../../ui/canvas-tap";
import { bindSampler } from "./commands";
import { cameraFor, nodeReference, meshFor } from "./source-runtime";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehaviorContext,
  type UnityBehavior,
} from "./types";

// This scene only accepts pressure from the walker. Keep the pointer brush
// and footprint camera in their original refill and rolling-ball lessons.
function snowTracks(ctx: UnityBehaviorContext, ground: T.ShaderMaterial, script: string): UnityBehavior {
  const { renderer } = ctx;
  const passes = new CameraPasses(ctx, false, true);
  const mask = new T.WebGLRenderTarget(2048, 2560, { depthBuffer: false, format: T.RedFormat });
  const restore = bindSampler(ground, "_MaskTex", mask.texture);
  // Retain the last pose across render frames and reuse substep storage.
  const path: { root: T.Vector3; left: T.Vector3; right: T.Vector3 }[] = [];
  let count = 0;
  function trace(player: T.Vector3, left: T.Vector3, right: T.Vector3) {
    const sample = path[count++] ??= { root: new T.Vector3(), left: new T.Vector3(), right: new T.Vector3() };
    sample.root.set(player.x, .68, player.z);
    // Sole.y measures clearance above the planted pose. A high swing
    // leaves only the loose powder collapsing from either side.
    sample.left.copy(left).y = .96 * (1 - T.MathUtils.smoothstep(left.y, .02, .21));
    sample.right.copy(right).y = .96 * (1 - T.MathUtils.smoothstep(right.y, .02, .21));
  }
  const sweep = passes.pass(sweepSnow, {
    startPath: { value: new T.Vector3() }, endPath: { value: new T.Vector3() },
    startLeft: { value: new T.Vector3() }, endLeft: { value: new T.Vector3() },
    startRight: { value: new T.Vector3() }, endRight: { value: new T.Vector3() },
    drift: ground.uniforms.deposits,
  }, false, sweepHelpers);
  sweep.blending = T.CustomBlending;
  sweep.blendEquation = T.MaxEquation;
  const copy = passes.pass("return sampleInput(uv);");
  let walker: Awaited<ReturnType<typeof createSnowWalker>> | undefined;
  let debug = false, clear = true;
  return {
    studioShadow: { type: T.PCFShadowMap, position: new T.Vector3(3.5, 5, 5.3) },
    implemented: [script],
    timeDependent: true,
    interactionHint: {
      en: "Move with WASD, arrows or the stick. Hold Shift or push the stick fully to run. Move the mouse to look, Esc to release, click to resume. Drag on touchscreens. Scroll or pinch to zoom.",
      zh: "WASD、方向键或摇杆移动，按住 Shift 或推满摇杆奔跑。移动鼠标转向，Esc 释放，点击画面继续。触屏拖动转向，滚轮或双指缩放。",
    },
    async mountWalker(orbit, light) {
      walker = await createSnowWalker(ctx, orbit, light, ground, trace);
      return walker.position;
    },
    update(_, dt) { walker?.update(dt); },
    setPaused(value) { walker?.setPaused(value); },
    outputs: ["Accumulated snow mask"],
    setOutput(value) {
      debug = !!value;
      walker?.setInspecting(debug);
    },
    render() {
      const dest = renderer.getRenderTarget();
      if (clear) {
        const color = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
        renderer.setRenderTarget(mask);
        renderer.setClearColor(0,1);
        renderer.clear();
        renderer.setClearColor(color,alpha);
        clear = false;
      }
      if (count > 1) {
        const auto = renderer.autoClear;
        renderer.autoClear = false;
        mask.scissorTest = true;
        try {
          const u = sweep.uniforms;
          for (let i = 1; i < count; i++) {
            const a = path[i - 1], b = path[i];
            u.startPath.value = a.root;
            u.endPath.value = b.root;
            u.startLeft.value = a.left;
            u.endLeft.value = b.left;
            u.startRight.value = a.right;
            u.endRight.value = b.right;
            // Scissor the swept soles, including their loose shoulders.
            const minX = Math.min(a.root.x,b.root.x,a.left.x,b.left.x,a.right.x,b.right.x) - .8;
            const maxX = Math.max(a.root.x,b.root.x,a.left.x,b.left.x,a.right.x,b.right.x) + .8;
            const minZ = Math.min(a.root.z,b.root.z,a.left.z,b.left.z,a.right.z,b.right.z) - .8;
            const maxZ = Math.max(a.root.z,b.root.z,a.left.z,b.left.z,a.right.z,b.right.z) + .8;
            const x = Math.floor((.5 - maxX / 50) * mask.width);
            const y = Math.floor((.5 + minZ / 50) * mask.height);
            mask.scissor.set(x, y, Math.ceil((.5 - minX / 50) * mask.width) - x,
              Math.ceil((.5 + maxZ / 50) * mask.height) - y);
            passes.draw(sweep, passes.original, mask);
          }
          [path[0], path[count-1]] = [path[count-1], path[0]];
          count = 1;
        } finally {
          mask.scissorTest = false;
          renderer.autoClear = auto;
          renderer.setRenderTarget(dest);
        }
      }
      if (debug) passes.draw(copy, mask, dest);
      else {
        renderer.setRenderTarget(dest);
        walker?.prepareRender();
        renderer.render(ctx.scene, ctx.camera);
      }
    },
    dispose() {
      walker?.dispose();
      restore?.();
      mask.dispose();
      passes.dispose();
    },
  };
}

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
  const mats = (
    Array.isArray(surface.material) ? surface.material : [surface.material]
  ) as T.ShaderMaterial[];
  const powder = brush && mats.find(m => m.uniforms.walker);
  if (powder) return snowTracks(ctx, powder, data.script);
  const p = new CameraPasses(ctx, false, true),
    a = new T.WebGLRenderTarget(1024, 1024),
    b = a.clone(),
    current = a.clone(),
    footprints = a.clone();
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
  // Seed the same deformation mask that the brush edits. Alternating soles
  // have a rounded toe, a narrower heel and a small uncompressed arch.
  const falling = !!ctx.scene.userData.snowRefill;
  const powderLayer = falling && brush ? snowfall(ctx.scene,surface,mats.find(m=>m.uniforms._FloorTex)!) : undefined;
  const trail = brush && ctx.galleryPreview ? p.pass(`
    vec2 q = uv - .5;
    ${falling ? "q = mat2(.8,.6,-.6,.8)*q;" : ""}
    float stepId = floor(q.y * 11. + .5);
    float side = mod(stepId, 2.) * 2. - 1.;
    float y = q.y * 11. - stepId;
    float x = (q.x - ${falling ? ".058" : ".092"} * sin(.85 * stepId) - .037 * side) * 45. - y * side * .46;
    float toe = length(vec2(x, (y-.105)*4.7));
    float heel = length(vec2(x*1.19, (y+.184)*8.));
    float tread = .86 + .14 * smoothstep(.32,.45,abs(fract(12.*y)-.5));
    float depth = ${falling ? "smoothstep(-.55,.13,q.y)" : "1."};
    return vec3(depth * tread * (1.-smoothstep(.69,1.16,min(toe,heel))),0.,0.);
  `) : undefined;
  const refill = trail && falling ? p.pass(`
    float flake = fract(43758.5469 * sin(dot(floor(uv*512.),vec2(12.9898,78.233)) + tick));
    return max(vec3(0.),sampleInput(uv) - fall * step(.58,flake));
  `,{tick:{value:0},fall:{value:0}}) : undefined;
  let elapsed = 0, rate = .18, untouched = true;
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
  let drawing: number | undefined, debug = false, clear = true;
  const stamps: T.Vector2[] = [];
  const touches = new Set<number>();
  let pendingTap: T.Vector2 | undefined;
  function point(e: PointerEvent) {
    if (e.type === "pointerdown" && e.pointerType === "touch") {
      touches.add(e.pointerId);
      if (touches.size > 1) {
        drawing = undefined;
        pendingTap = undefined;
        return;
      }
    }
    if (e.type === "pointerdown" ? !e.isPrimary || e.button !== 0 : drawing !== e.pointerId) return;
    const r = ctx.element.getBoundingClientRect();
    pick.set(2 * (e.clientX - r.left) / r.width - 1, 1 - 2 * (e.clientY - r.top) / r.height);
    ray.layers.mask = ctx.camera.layers.mask;
    ray.setFromCamera(pick, ctx.camera);
    // The tessellation adapter renders the subdivided surface as a child mesh.
    const uv = ray.intersectObject(surface!, true)[0]?.uv;
    if (!uv && drawing === undefined) return;
    if (e.type === "pointerdown") {
      drawing = e.pointerId;
      if (e.pointerType === "touch") {
        pendingTap = uv;
        return;
      }
      ctx.element.setPointerCapture(e.pointerId);
    }
    pendingTap = undefined;
    e.stopImmediatePropagation();
    if (uv) stamps.push(uv);
  }
  function up(event: PointerEvent) {
    if (event.type !== "lostpointercapture") touches.delete(event.pointerId);
    if (event.pointerId !== drawing) return;
    if (pendingTap && event.type === "pointerup") stamps.push(pendingTap);
    pendingTap = undefined;
    drawing = undefined;
    if (event.pointerType !== "touch" && ctx.element.hasPointerCapture(event.pointerId))
      ctx.element.releasePointerCapture(event.pointerId);
  }
  const ball = !brush && cam && ctx.galleryPreview ? ctx.nodes?.find(node =>
    node.name === "Sphere" && node.visible && node.children.some(child => child instanceof T.Mesh && child.layers.test(cam.layers))) : undefined;
  const rest = ball?.position.clone();
  const radius = ball ? new T.Box3().setFromObject(ball).getSize(new T.Vector3()).y / 2 : 0;
  const release = ball ? bindCanvasTap(ctx.element, ({ x, y }) => {
    if (debug) return;
    ray.layers.mask = ctx.camera.layers.mask;
    ray.setFromCamera(pick.set(2 * x - 1, 2 * y - 1), ctx.camera);
    const hit = ray.intersectObject(surface, true)[0];
    if (!hit) return;
    // The footprint camera looks up through a narrow slab at the snow plane.
    // Sink the lower cap into that slab while the top remains above the snow.
    untouched = false;
    hit.point.y += radius * .6;
    ball.position.copy(ball.parent ? ball.parent.worldToLocal(hit.point) : hit.point);
    ball.updateWorldMatrix(true, true);
  }) : undefined;
  if (brush) {
    ctx.element.addEventListener("pointerdown", point, true);
    ctx.element.addEventListener("pointermove", point, true);
    ctx.element.addEventListener("pointerup", up, true);
    ctx.element.addEventListener("pointercancel", up, true);
    ctx.element.addEventListener("lostpointercapture", up, true);
  }
  const zh = document.documentElement.lang.startsWith("zh");
  const size = brush ? stamp.uniforms.size : blur.uniforms.radius;
  return {
    timeDependent: !!(refill || ball),
    controlsLabel: refill ? {zh:"落雪与笔刷",en:"Snow and brush"} : undefined,
    update(t,dt) {
      if (ball && rest && untouched) {
        ball.position.x = rest.x + 1.65 * Math.sin(t * .88);
        ball.position.z = rest.z + .46 * Math.sin(t * 1.76);
        ball.updateWorldMatrix(true, true);
      }
      powderLayer?.update(t,rate);
      if (refill && dt>0) {
        elapsed += dt;
        refill.uniforms.tick.value = Math.floor(t * 60);
      }
    },
    controls: [{
      label: brush ? (zh ? "笔刷大小" : "Brush size") : (zh ? "印记柔和度" : "Track softness"),
      value: size.value, min: .05, max: Math.max(8, size.value * 2), step: .05,
      set(next) { size.value = this.value = next; },
    }, ...(refill ? [{
      label: zh ? "积雪回填速度" : "Snow refill rate", value:rate, min:0, max:.6, step:.01,
      set(next:number) { rate=this.value=next; },
    }] : []), ...(powderLayer ? [powderLayer.control] : [])],
    implemented: [data.script],
    interactionHint: brush ? { en: "Tap or drag on the snow to leave tracks", zh: "点按雪面留下印记，沿雪面拖动可画出轨迹" }
      : release ? { en: "Tap the snow to press a round imprint with the ball", zh: "点按雪面，用球压出圆形凹痕" } : undefined,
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
        if (trail) {
          p.draw(trail, b, a);
          p.draw(copy, a, current);
        }
        clear = false;
      }
      if (refill && elapsed>=1/30) {
        refill.uniforms.fall.value = rate * elapsed / .42;
        p.draw(refill,a,b);
        p.draw(copy,b,a);
        p.draw(copy,b,current);
        elapsed = 0;
      }
      if (brush && stamps.length) {
        for (const uv of stamps) {
          cursor.copy(uv);
          p.draw(stamp, a, b);
          p.draw(copy, b, a);
        }
        p.draw(copy, a, current);
        stamps.length = 0;
      } else if (!brush && cam) {
        cam.updateWorldMatrix(true, false);
        viewProjection
          .multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
          .multiply(flip);
        for (const m of mats) {
          const vertexVP = m.uniforms?._GroundCameraMatrixVP;
          if (vertexVP && ctx.galleryPreview) vertexVP.value = viewProjection.elements;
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
      powderLayer?.dispose();
      release?.();
      if (rest) ball!.position.copy(rest);
      ctx.element.removeEventListener("pointerdown", point, true);
      ctx.element.removeEventListener("pointermove", point, true);
      ctx.element.removeEventListener("pointerup", up, true);
      ctx.element.removeEventListener("pointercancel", up, true);
      ctx.element.removeEventListener("lostpointercapture", up, true);
      for (const reset of resets) reset!();
      for (const target of [a, b, current, footprints]) target.dispose();
      white.dispose();
      p.dispose();
    },
  };
}
