import type * as Three from "three";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer: Three.WebGLRenderer;
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  cameraManagedByHost?: boolean;
};

export function createDemo({
  THREE: T,
  scene,
  camera,
  canvas,
  container,
  cameraManagedByHost = false,
}: Host) {
  const prevPos = camera.position.clone(),
    prevQuat = camera.quaternion.clone();
  const root = new T.Group();
  scene.add(root);
  const size = 512;
  const sheet = document.createElement("canvas");
  sheet.width = sheet.height = size;
  const ctx = sheet.getContext("2d")!;
  function blank() {
    ctx.fillStyle = "#eee4d2";
    ctx.fillRect(0, 0, size, size);
    for (let j = 0; j < 16; j++) {
      for (let i = 0; i < 16; i++) {
        if ((i + j) % 2 === 0) {
          ctx.fillStyle = "#e7ddca";
          ctx.fillRect(i * 32, j * 32, 32, 32);
        }
      }
    }
    ctx.strokeStyle = "rgba(108,93,83,.17)";
    ctx.lineWidth = 1;
    for (let i = 32; i < size; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i + 0.5, 0);
      ctx.lineTo(i + 0.5, size);
      ctx.moveTo(0, i + 0.5);
      ctx.lineTo(size, i + 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = "#397977";
    ctx.fillRect(0, 37, size, 5);
    ctx.fillRect(0, 49, size, 2);
    ctx.fillRect(0, 438, size, 5);
    ctx.fillRect(0, 448, size, 9);
    ctx.strokeStyle = "#4f9293";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 2) {
      const y = 400 + 12 * Math.sin((2 * Math.PI * x) / 64);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  blank();
  const cleanPixels = ctx.getImageData(0, 0, size, size);
  const tex = new T.CanvasTexture(sheet);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  const shape = [
    [0.32, -0.82],
    [0.38, -0.8],
    [0.42, -0.74],
    [0.5, -0.64],
    [0.64, -0.46],
    [0.73, -0.22],
    [0.75, 0.02],
    [0.72, 0.22],
    [0.65, 0.37],
    [0.52, 0.51],
    [0.37, 0.61],
    [0.29, 0.67],
    [0.27, 0.78],
    [0.3, 0.82],
    [0.32, 0.84],
    [0.32, 0.87],
  ];
  const geom = new T.LatheGeometry(
    shape.map(([r, y]) => new T.Vector2(r, y)),
    112,
  );
  const mat = new T.MeshStandardMaterial({
    map: tex,
    roughness: 0.5,
    metalness: 0.03,
    side: T.DoubleSide,
  });
  const vessel = new T.Mesh(geom, mat);
  root.add(vessel);
  const dark = new T.MeshStandardMaterial({ color: 0x705c4a, roughness: 0.9 });
  const innerGeom = new T.CylinderGeometry(0.299, 0.205, 0.19, 80, 1, true);
  const inside = new T.Mesh(innerGeom, dark);
  dark.side = T.DoubleSide;
  inside.position.y = 0.752;
  root.add(inside);
  const capGeom = new T.CircleGeometry(0.262, 80);
  const cap = new T.Mesh(capGeom, dark);
  cap.rotation.x = -Math.PI / 2;
  cap.position.y = 0.681;
  root.add(cap);
  const standMat = new T.MeshStandardMaterial({
    color: 0x665e59,
    roughness: 0.92,
  });
  const standGeo = new T.CylinderGeometry(0.76, 0.83, 0.115, 80);
  const stand = new T.Mesh(standGeo, standMat);
  stand.position.y = -0.883;
  root.add(stand);

  const inset = document.createElement("aside");
  inset.style.cssText =
    "position:absolute;right:10px;top:10px;width:clamp(75px,22%,148px);z-index:3;pointer-events:none;border-radius:6px;background:#182528e8;padding:5px;color:#fff;font:600 10px/1.5 system-ui;letter-spacing:.06em;box-shadow:0 2px 10px #0004";
  const caption = document.createElement("div");
  caption.textContent = "UV · 512²";
  caption.style.padding = "1px 2px 3px";
  sheet.style.cssText =
    "display:block;width:100%;height:auto;aspect-ratio:1;border-radius:3px";
  inset.append(caption, sheet);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.style.cssText =
    "position:absolute;left:10px;bottom:10px;z-index:3;padding:7px 12px;border:1px solid #ffffff55;border-radius:7px;color:white;background:#263330eb;font:600 12px system-ui;cursor:pointer";
  container.append(inset, clear);
  let pigment = "#ed6b53",
    radius = 10,
    strokes = 0,
    active: number | null = null;
  let inputEnabled = true;
  let previous: { x: number; y: number } | undefined;
  const ray = new T.Raycaster(),
    ndc = new T.Vector2();
  const oldAction = canvas.style.touchAction;
  canvas.style.touchAction = "none";
  const oldCursor = canvas.style.cursor;
  canvas.style.cursor = "crosshair";
  function reset() {
    ctx.putImageData(cleanPixels, 0, 0);
    tex.needsUpdate = true;
    previous = undefined;
    strokes = 0;
  }
  function clearTouch(event: PointerEvent) {
    if (event.pointerType === "touch") reset();
  }
  clear.addEventListener("click", reset);
  clear.addEventListener("pointerup", clearTouch);
  function dab(x: number, y: number) {
    x = ((x % size) + size) % size;
    ctx.fillStyle = pigment;
    for (const dx of [0, -size, size]) {
      if (x + dx + radius < 0 || x + dx - radius > size) continue;
      ctx.beginPath();
      ctx.arc(x + dx, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function paint(event: PointerEvent, first: boolean) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    camera.updateMatrixWorld();
    vessel.updateWorldMatrix(true, false);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(vessel, false)[0];
    if (!hit?.uv) {
      previous = undefined;
      return;
    }
    const x = hit.uv.x * size,
      y = (1 - hit.uv.y) * size;
    if (first || !previous) {
      dab(x, y);
      strokes++;
    } else {
      let dx = x - previous.x;
      const dy = y - previous.y;
      if (dx > size / 2) dx -= size;
      else if (dx < -size / 2) dx += size;
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(dx, dy) / Math.max(1, radius * 0.45)),
      );
      for (let i = 1; i <= steps; i++)
        dab(previous.x + (dx * i) / steps, previous.y + (dy * i) / steps);
    }
    previous = { x, y };
    tex.needsUpdate = true;
  }
  function down(e: PointerEvent) {
    if (!inputEnabled || active !== null || e.button !== 0) return;
    active = e.pointerId;
    previous = undefined;
    canvas.setPointerCapture(e.pointerId);
    paint(e, true);
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (e.pointerId === active) paint(e, false);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== active) return;
    active = null;
    previous = undefined;
    if (canvas.hasPointerCapture(e.pointerId))
      canvas.releasePointerCapture(e.pointerId);
  }
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);
  let aspect = -1;
  function frame() {
    if (!cameraManagedByHost && camera.aspect !== aspect) {
      aspect = camera.aspect;
      const vertical = Math.tan((camera.fov * Math.PI) / 360);
      const distance = Math.max(
        1.25 / vertical,
        0.98 / (vertical * Math.max(0.35, aspect)),
      );
      camera.position.set(0, 0.31 * distance, distance);
      camera.lookAt(0, -0.04, 0);
    }
    const zh = document.documentElement.lang.startsWith("zh");
    const label = zh ? "清除笔迹" : "Clear strokes";
    if (clear.textContent !== label) clear.textContent = label;
  }
  frame();
  return {
    setInputEnabled(enabled: boolean) {
      inputEnabled = enabled;
      if (!enabled && active !== null) {
        const pointerId = active;
        active = null;
        previous = undefined;
        if (canvas.hasPointerCapture(pointerId))
          canvas.releasePointerCapture(pointerId);
      }
      canvas.style.cursor = enabled ? "crosshair" : "";
      clear.disabled = !enabled;
    },
    set(params: Record<string, unknown>) {
      if (
        typeof params.color === "string" &&
        /^#[0-9a-f]{6}$/i.test(params.color)
      )
        pigment = params.color;
      radius = Math.max(2, Math.min(36, Number(params.radius ?? 10)));
      vessel.rotation.y = (Number(params.turn ?? 0) * Math.PI) / 180;
      previous = undefined;
    },
    update(_t: number) {
      frame();
    },
    metrics() {
      if (!inputEnabled)
        return document.documentElement.lang.startsWith("zh")
          ? "笔画 " + strokes
          : strokes + " strokes";
      return document.documentElement.lang.startsWith("zh")
        ? "笔画 " + strokes + " · 拖动陶罐表面绘制"
        : strokes + " strokes · drag across the vessel to paint";
    },
    dispose() {
      if (active !== null && canvas.hasPointerCapture(active))
        canvas.releasePointerCapture(active);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      clear.removeEventListener("click", reset);
      clear.removeEventListener("pointerup", clearTouch);
      clear.remove();
      inset.remove();
      canvas.style.touchAction = oldAction;
      canvas.style.cursor = oldCursor;
      camera.position.copy(prevPos);
      camera.quaternion.copy(prevQuat);
      scene.remove(root);
      for (const g of [geom, innerGeom, capGeom, standGeo]) g.dispose();
      for (const m of [mat, dark, standMat]) m.dispose();
      tex.dispose();
    },
  };
}
