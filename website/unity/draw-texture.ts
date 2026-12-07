import * as T from "three";
import type { Edit } from "./viewer";

// Reuse the authored UV brush pass for each stamp. The previous output becomes the next input.
export function drawingSurface(material: T.ShaderMaterial, mesh: T.Mesh) {
  let redraw = () => {};
  const zh = document.documentElement.lang.startsWith("zh");
  material.uniforms._Size.value = 18;
  material.uniforms._Strength.value = 0.65;
  material.uniforms._Color.value = new Float32Array([0.21, 0.73, 1, 1]);
  const edits: Edit[] = [
    ["_Size", zh ? "笔刷大小" : "Brush size", 3, 40, 1],
    ["_Strength", zh ? "绘制强度" : "Brush strength", 0.1, 1, 0.01],
  ].map((v) => {
    const key = String(v[0]);
    return {
      label: String(v[1]),
      min: Number(v[2]),
      max: Number(v[3]),
      step: Number(v[4]),
      value: material.uniforms[key].value,
      set(n: number) {
        material.uniforms[key].value = n;
        this.value = n;
        redraw();
      },
    };
  });
  material.userData.studioBrush = edits;
  return (renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) => {
    const a = new T.WebGLRenderTarget(512, 512, { depthBuffer: false }),
      b = a.clone();
    const pass = new T.Scene(),
      quadGeometry = new T.PlaneGeometry(2, 2);
    const drawCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3);
    drawCamera.position.z = 1;
    drawCamera.updateMatrixWorld();
    material.side = T.DoubleSide;
    material.depthTest = false;
    material.depthWrite = false;
    pass.add(new T.Mesh(quadGeometry, material));
    const display = new T.MeshBasicMaterial({
      map: a.texture,
      side: T.DoubleSide,
    });
    mesh.material = display;
    const points: T.Vector2[] = [];
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      points.push(
        new T.Vector2(0.14 + 0.71 * t, 0.49 + 0.15 * Math.sin(2 * Math.PI * t)),
      );
    }
    function paint() {
      const prev = renderer.getRenderTarget(),
        color = renderer.getClearColor(new T.Color()),
        alpha = renderer.getClearAlpha();
      let src = a,
        dst = b;
      try {
        renderer.setRenderTarget(src);
        renderer.setClearColor(0x0a1825, 1);
        renderer.clear();
        for (const pos of points) {
          material.uniforms._Pos.value = [pos.x, pos.y, 0, 0];
          material.uniforms._MainTex.value = src.texture;
          renderer.setRenderTarget(dst);
          renderer.render(pass, drawCamera);
          [src, dst] = [dst, src];
        }
        display.map = src.texture;
      } finally {
        renderer.setRenderTarget(prev);
        renderer.setClearColor(color, alpha);
      }
    }
    redraw = paint;
    paint();
    const canvas = renderer.domElement,
      start = new T.Vector2(),
      ray = new T.Raycaster();
    const press = (e: PointerEvent) => start.set(e.clientX, e.clientY);
    const release = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
      const bounds = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          (2 * (e.clientX - bounds.left)) / bounds.width - 1,
          1 - (2 * (e.clientY - bounds.top)) / bounds.height,
        ),
        camera,
      );
      const uv = ray.intersectObject(mesh, false)[0]?.uv;
      if (uv) {
        points.push(uv);
        paint();
      }
    };
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointerup", release);
    return () => {
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointerup", release);
      redraw = () => {};
      a.dispose();
      b.dispose();
      quadGeometry.dispose();
      display.dispose();
    };
  };
}
