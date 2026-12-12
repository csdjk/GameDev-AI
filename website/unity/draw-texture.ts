import * as T from "three";
import type { Edit } from "./viewer";

// Each native brush pass reads the previous render texture and writes the next.
export function drawingSurface(material: T.ShaderMaterial, mesh: T.Mesh) {
  const u = material.uniforms, paint = !!u._BrushColor;
  const zh = document.documentElement.lang.startsWith("zh");
  const size = paint ? u._BrushSize : u._Size;
  const strength = paint ? u._BrushStrength : u._Strength;
  size.value = paint ? .052 : 18;
  strength.value = .65;
  (paint ? u._BrushColor : u._Color).value = new Float32Array([.21, .73, 1, 1]);
  if (paint) {
    u._DrawModel.value = 1; // UV brush
    u._DrawChannel.value = 4; // RGB
    u._BrushHardness.value = .025;
    u._IsDraw.value = 1;
    // The exported UV unwrap inverts render-texture Y for Unity's backend.
    // WebGL reads/writes the same bottom-left UV on every feedback step.
    material.vertexShader = material.vertexShader.replace(/return;\s*}\s*$/,
      "gl_Position.y = -gl_Position.y; return; }");
  }
  let redraw = () => {};
  function control(label: string, uniform: T.IUniform<number>, min: number, max: number, step: number): Edit {
    return {
      label, min, max, step, value: uniform.value,
      set(value) { this.value = uniform.value = value; redraw(); },
    };
  }
  material.userData.studioBrush = [
    control(zh ? "笔刷大小" : "Brush size", size, paint ? .01 : 3, paint ? .18 : 40, paint ? .001 : 1),
    control(zh ? "绘制强度" : "Brush strength", strength, .1, 1, .01),
    ...(paint ? [control(zh ? "笔刷边缘过渡" : "Brush edge softness", u._BrushHardness, .002, .15, .001)] : []),
  ];
  // These passes are editor operations. Only the accumulated texture is drawn in the studio.
  const display = new T.MeshBasicMaterial({ side: T.DoubleSide });
  mesh.material = display;
  return (renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) => {
    let from = new T.WebGLRenderTarget(512, 512, { depthBuffer: false }), to = from.clone();
    const pass = new T.Scene(), geometry = new T.PlaneGeometry(2, 2);
    const drawCamera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 3);
    drawCamera.position.z = 1;
    drawCamera.updateMatrixWorld();
    material.side = T.DoubleSide;
    material.depthTest = material.depthWrite = false;
    pass.add(new T.Mesh(geometry, material));
    let edited = false;
    const marks: number[] = [];
    function stamp(x: number, y: number) {
      if (paint) u._Mouse.value = [x, y, 0];
      else u._Pos.value = [x, y, 0, 0];
      u._MainTex.value = from.texture;
      renderer.setRenderTarget(to);
      renderer.render(pass, drawCamera);
      [from, to] = [to, from];
      display.map = from.texture;
    }
    function seed() {
      if (edited && paint) return;
      const prev = renderer.getRenderTarget(), color = renderer.getClearColor(new T.Color());
      const alpha = renderer.getClearAlpha();
      try {
        renderer.setRenderTarget(from);
        renderer.setClearColor(0x0a1825, 1);
        renderer.clear();
        for (let i = 0; i < 22; i++) {
          const t = i / 21;
          stamp(.14 + .71 * t, .49 + .15 * Math.sin(2 * Math.PI * t));
        }
        // DrawTexture previews its controls on all accumulated marks.
        for (let i = 0; i < marks.length; i += 2) stamp(marks[i], marks[i + 1]);
      } finally {
        renderer.setRenderTarget(prev);
        renderer.setClearColor(color, alpha);
      }
    }
    redraw = seed;
    seed();
    display.needsUpdate = true;
    const canvas = renderer.domElement, ndc = new T.Vector2(), ray = new T.Raycaster();
    let pointer: number | undefined, last: T.Vector2 | undefined, tapPending = false;
    const touches = new Set<number>();
    function draw(event: PointerEvent) {
      const down = event.type === "pointerdown";
      const touch = event.pointerType === "touch";
      if (touch && down) {
        touches.add(event.pointerId);
        if (touches.size > 1) {
          pointer = undefined;
          last = undefined;
          tapPending = false;
          return;
        }
      }
      if (down ? !event.isPrimary || event.button !== 0 || pointer !== undefined : event.pointerId !== pointer) return;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      ray.setFromCamera(ndc.set(2*(event.clientX-box.left)/box.width-1, 1-2*(event.clientY-box.top)/box.height), camera);
      const uv = ray.intersectObject(mesh, false)[0]?.uv;
      if (!uv) { last = undefined; return; }
      if (down) {
        pointer = event.pointerId;
        if (touch) {
          // OrbitControls must receive both downs to recognize a pinch. Defer the
          // initial mark so a two-finger gesture does not leave paint behind.
          tapPending = true;
          last = uv;
          return;
        }
        canvas.setPointerCapture(pointer);
        last = undefined;
      }
      if (event.type !== "pointerup") event.stopImmediatePropagation();
      tapPending = false;
      const prev = renderer.getRenderTarget();
      try {
        const spacing = paint ? size.value * .5 : Math.max(.006, size.value / 1500);
        const steps = last ? Math.max(1, Math.ceil(last.distanceTo(uv) / spacing)) : 1;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = last ? T.MathUtils.lerp(last.x, uv.x, t) : uv.x;
          const y = last ? T.MathUtils.lerp(last.y, uv.y, t) : uv.y;
          stamp(x, y);
          if (!paint) marks.push(x, y);
        }
        edited = true;
        last = uv;
      } finally { renderer.setRenderTarget(prev); }
    }
    function stop(event: PointerEvent) {
      if (event.type !== "lostpointercapture") touches.delete(event.pointerId);
      if (pointer !== event.pointerId) return;
      if (tapPending && event.type === "pointerup") draw(event);
      pointer = undefined;
      last = undefined;
      tapPending = false;
      if (event.pointerType !== "touch" && canvas.hasPointerCapture(event.pointerId))
        canvas.releasePointerCapture(event.pointerId);
    }
    const listeners = new AbortController(), options = { capture: true, signal: listeners.signal };
    canvas.addEventListener("pointerdown", draw, options);
    canvas.addEventListener("pointermove", draw, options);
    canvas.addEventListener("pointerup", stop, options);
    canvas.addEventListener("pointercancel", stop, options);
    canvas.addEventListener("lostpointercapture", stop, options);
    return () => {
      listeners.abort();
      redraw = () => {};
      from.dispose(); to.dispose(); geometry.dispose(); display.dispose();
    };
  };
}
