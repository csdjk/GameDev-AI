import * as T from "three";
import { mountEditingTools } from "./workspace-ui";
import type { SceneResources } from "./viewer";
import type { ParameterHistory } from "../ui/parameter-history-core";
import { bindNumberEntry } from "../ui/number-entry";
import { parameterText } from "../ui/parameter-language";
type BrushOptions = {
  radius: number;
  strength: number;
  softness: number;
  density: number;
  color: T.Color;
};
type Tool = {
  hit(event: PointerEvent, ray: T.Raycaster, erase: boolean): void;
  reset(): void;
  dispose(): void;
};
function prefabBrush(
  data: SceneResources,
  settings: BrushOptions,
): Tool | null {
  const ground = data.nodes
    .find((g) => g.name === "Plane")
    ?.children.find((o) => o instanceof T.Mesh);
  const container = data.nodes.find((g) => g.name === "CapsuleList");
  const original = container?.children.find((o) => o.name === "Capsule");
  if (!ground || !original || !container) return null;
  const added = new Set<T.Object3D>(),
    hidden = new Set<T.Object3D>();
  const point = new T.Vector3(),
    local = new T.Vector3(),
    ray = new T.Raycaster();
  const reset = () => {
    for (const p of added) p.removeFromParent();
    for (const p of hidden) p.visible = true;
    added.clear();
    hidden.clear();
  };
  return {
    hit(_event, pointer, erase) {
      const hit = pointer.intersectObject(ground)[0];
      if (!hit) return;
      if (erase) {
        for (const p of [...container.children])
          if (
            p.visible &&
            p.getWorldPosition(point).distanceTo(hit.point) <= settings.radius
          ) {
            p.visible = false;
            hidden.add(p);
          }
        return;
      }
      const normal =
        hit.face?.normal.clone().transformDirection(ground.matrixWorld) ??
        new T.Vector3(0, 1, 0);
      const axis = new T.Vector3(1, 0, 0).projectOnPlane(normal);
      if (axis.lengthSq() < 0.01) axis.set(0, 0, 1).projectOnPlane(normal);
      axis.normalize();
      const other = normal.clone().cross(axis);
      for (let i = 0; i < settings.density; i++) {
        const r = Math.sqrt(Math.random()) * settings.radius,
          a = Math.random() * Math.PI * 2;
        point
          .copy(hit.point)
          .addScaledVector(axis, Math.cos(a) * r)
          .addScaledVector(other, Math.sin(a) * r)
          .addScaledVector(normal, 1);
        ray.set(point, normal.clone().negate());
        ray.layers.mask = pointer.layers.mask;
        const pos = ray.intersectObject(ground)[0]?.point;
        if (!pos) continue;
        if (
          container.children.some(
            (p) =>
              p.visible &&
              p.getWorldPosition(local).distanceToSquared(pos) < 0.01,
          )
        )
          continue;
        const clone = original.clone(true);
        clone.visible = true;
        clone.position.copy(container.worldToLocal(pos.clone()));
        container.add(clone);
        added.add(clone);
      }
    },
    reset,
    dispose: reset,
  };
}
function textureBrush(
  data: SceneResources,
  renderer: T.WebGLRenderer,
  settings: BrushOptions,
  world: boolean,
  showCursor: boolean,
): Tool | null {
  const index = data.manifest.nodes.findIndex((n) =>
    n.behaviours.some((b) => /^TexturePainterBase/.test(b.type)),
  );
  const mesh = data.nodes[index]?.children.find(
    (o): o is T.Mesh => o instanceof T.Mesh,
  );
  if (!mesh?.geometry.attributes.uv) return null;
  const target = (
    Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  ) as T.MeshStandardMaterial | T.ShaderMaterial;
  const slot =
    target instanceof T.ShaderMaterial ? target.uniforms._MainTex : undefined;
  const source =
    slot?.value ??
    (target instanceof T.MeshStandardMaterial ? target.map : null);
  const resolved = data.manifest.nodes[index].behaviours.find((b) =>
    /^TexturePainterBase/.test(b.type),
  )!;
  for (const p of resolved.properties) {
    if (p.name === "brushSize") settings.radius = Number(p.value);
    if (p.name === "brushStrength") settings.strength = Number(p.value);
    if (p.name === "brushHardness") settings.softness = Number(p.value);
    if (p.name === "brushColor" && Array.isArray(p.value))
      settings.color.fromArray(p.value);
  }
  const cursorMaterial = showCursor ? [...data.materials.values()].find(material =>
    material.userData.unity?.shaderPath?.endsWith("/BrushShader.shader")) : undefined;
  const cursor = cursorMaterial && new T.Mesh(new T.SphereGeometry(1, 32, 16), cursorMaterial);
  if (cursor) {
    // The source hides the stamp templates. Show a single stamp where the
    // user is painting, alongside the actual model receiving the texture.
    const template = data.nodes.find(node => !node.visible && node.children.some(child =>
      child instanceof T.Mesh && child.material === cursorMaterial));
    if (template) template.getWorldPosition(cursor.position);
    else mesh.getWorldPosition(cursor.position);
    cursor.scale.setScalar(settings.radius);
    cursor.renderOrder = 2;
    data.scene.add(cursor);
  }
  const size = 1024,
    make = () =>
      new T.WebGLRenderTarget(size, size, {
        depthBuffer: false,
        stencilBuffer: false,
      });
  let from = make(),
    to = make();
  const mixed = make();
  const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const geometry = new T.PlaneGeometry(2, 2),
    screen = new T.Scene(),
    draw = new T.Scene(),
    camera = new T.Camera();
  const copy = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      prev: { value: blank as T.Texture },
      src: { value: source ?? blank },
      combine: { value: 0 },
    },
    vertexShader:
      "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:
      "uniform sampler2D prev,src;uniform float combine;varying vec2 v;void main(){vec4 a=texture2D(prev,v);gl_FragColor=mix(a,1.-(1.-a)*(1.-texture2D(src,v)),combine);}",
  });
  screen.add(new T.Mesh(geometry, copy));
  const brush = new T.ShaderMaterial({
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      prev: { value: from.texture },
      hitUV: { value: new T.Vector2() },
      hitWorld: { value: new T.Vector3() },
      worldMatrix: { value: mesh.matrixWorld },
      size: { value: 1 },
      soft: { value: 0.01 },
      strength: { value: 1 },
      tint: { value: settings.color },
      erase: { value: 0 },
      world: { value: world ? 1 : 0 },
    },
    vertexShader:
      "uniform mat4 worldMatrix;varying vec2 v;varying vec3 w;void main(){v=uv;w=(worldMatrix*vec4(position,1.)).xyz;gl_Position=vec4(uv*2.-1.,0.,1.);}",
    fragmentShader:
      "uniform sampler2D prev;uniform vec2 hitUV;uniform vec3 hitWorld,tint;uniform float size,soft,strength,erase,world;varying vec2 v;varying vec3 w;void main(){float d=mix(distance(v,hitUV),distance(w,hitWorld),world);float a=(1.-smoothstep(max(0.,size-soft),size,d))*strength;vec4 old=texture2D(prev,v);gl_FragColor=mix(1.-(1.-old)*(1.-vec4(tint,1.)*a),max(vec4(0.),old-vec4(a)),erase);}",
  });
  const surface = new T.Mesh(mesh.geometry, brush);
  surface.frustumCulled = false;
  draw.add(surface);
  function setMap(value: T.Texture | null) {
    if (slot) slot.value = value;
    else if (target instanceof T.MeshStandardMaterial) {
      target.map = value;
      target.needsUpdate = true;
    }
  }
  let base = source;
  let painted = false;
  function composite() {
    copy.uniforms.prev.value = from.texture;
    copy.uniforms.combine.value = 1;
    renderer.setRenderTarget(mixed);
    renderer.render(screen, camera);
    setMap(mixed.texture);
  }
  // The displayed map switches to a render target after a brush stroke.
  // The inspector edits the independent source sampler behind that composite.
  if (source) target.userData.paintLayer = {
    key: slot ? "_MainTex" : "map",
    read: () => base,
    write(texture: T.Texture) {
      base = texture;
      copy.uniforms.src.value = texture;
      if (!painted) { setMap(base); return; }
      const prior = renderer.getRenderTarget();
      try { composite(); }
      finally { renderer.setRenderTarget(prior); }
    },
  };
  function reset() {
    const prior = renderer.getRenderTarget(),
      clear = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    for (const rt of [from, to, mixed]) {
      renderer.setRenderTarget(rt);
      renderer.clear();
    }
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(prior);
    painted = false;
    setMap(base);
  }
  reset();
  return {
    hit(_e, ray, erase) {
      const hit = ray.intersectObject(mesh)[0];
      if (!hit?.uv) return;
      if (cursor) {
        cursor.position.copy(hit.point);
        cursor.scale.setScalar(settings.radius);
      }
      const rt = renderer.getRenderTarget(),
        auto = renderer.autoClear;
      renderer.autoClear = false;
      try {
        copy.uniforms.prev.value = from.texture;
        copy.uniforms.combine.value = 0;
        renderer.setRenderTarget(to);
        renderer.render(screen, camera);
        const u = brush.uniforms;
        u.prev.value = from.texture;
        u.hitUV.value.copy(hit.uv);
        u.hitWorld.value.copy(hit.point);
        u.size.value = settings.radius;
        u.soft.value = Math.min(settings.softness, settings.radius);
        u.strength.value = settings.strength;
        u.erase.value = erase ? 1 : 0;
        renderer.render(draw, camera);
        [from, to] = [to, from];
        painted = true;
        composite();
      } finally {
        renderer.autoClear = auto;
        renderer.setRenderTarget(rt);
      }
    },
    reset,
    dispose() {
      delete target.userData.paintLayer;
      setMap(source);
      cursor?.removeFromParent();
      cursor?.geometry.dispose();
      for (const t of [from, to, mixed]) t.dispose();
      brush.dispose();
      copy.dispose();
      geometry.dispose();
      blank.dispose();
    },
  };
}
export function installEditor(
  data: SceneResources,
  renderer: T.WebGLRenderer,
  camera: T.Camera,
  host: HTMLElement,
  startPainting: boolean,
  showCursor = false,
  edits?: ParameterHistory,
) {
  const path = data.manifest.source,
    prefab = path.includes("/PrefabPainter/");
  if (!prefab && !path.includes("/TexturePainter/")) return null;
  const settings: BrushOptions = {
    radius: prefab ? 1 : 0.1,
    strength: 1,
    softness: 0.02,
    density: 5,
    color: new T.Color(1, 0, 0),
  };
  const tool = prefab
    ? prefabBrush(data, settings)
    : textureBrush(data, renderer, settings, path.includes("WorldPos"), showCursor);
  if (!tool) return null;
  const bar = document.createElement("div");
  bar.className = "edit-bar";
  const b = (cn: string, en: string) => {
    const x = document.createElement("button");
    x.type = "button";
    parameterText(x, en, cn);
    bar.append(x);
    return x;
  };
  const orbitB = b("观察", "Orbit"),
    paint = b(prefab ? "布置" : "绘制", prefab ? "Place" : "Paint"),
    erase = b("擦除", "Erase"),
    reset = b("清空改动", "Clear edits");
  let mode = 0,
    active: number | null = null;
  const choose = (m: number) => {
    mode = m;
    [orbitB, paint, erase].forEach((e, i) =>
      e.setAttribute("aria-pressed", String(i === m)),
    );
  };
  choose(startPainting ? 1 : 0);
  orbitB.onclick = () => choose(0);
  paint.onclick = () => choose(1);
  erase.onclick = () => choose(2);
  reset.onclick = () => tool.reset();
  function range(
    cn: string,
    en: string,
    key: "radius" | "density" | "strength",
    min: number,
    max: number,
    step: number,
  ) {
    const row = document.createElement("div");
    row.className = "parameter-slider-row brush-setting";
    const label = document.createElement("label");
    parameterText(label, en, cn);
    const slider = document.createElement("input");
    slider.type = "range";
    slider.id = "brush-" + key;
    label.htmlFor = slider.id;
    label.id = slider.id + "-label";
    Object.assign(slider, { min, max, step, value: settings[key] });
    const number = document.createElement("input");
    number.setAttribute("aria-labelledby", label.id);
    function apply(value: number) {
      settings[key] = value;
      slider.value = String(value);
      refresh();
    }
    const change = edits?.toolValue(slider, () => settings[key], apply) ?? apply;
    const refresh = bindNumberEntry(number, slider, { min, max, step }, () => settings[key], change, true);
    slider.oninput = () => change(slider.valueAsNumber);
    row.append(label, slider, number);
    bar.append(row);
  }
  range(
    "笔刷大小",
    "Radius",
    "radius",
    0.005,
    prefab ? 10 : path.includes("WorldPos") ? 1 : 0.3,
    0.005,
  );
  if (prefab) range("数量", "Density", "density", 1, 100, 1);
  else {
    range("强度", "Strength", "strength", 0, 1, 0.01);
    const color = document.createElement("input");
    color.type = "color";
    const label = document.createElement("label");
    const caption = document.createElement("span");
    parameterText(caption, "Brush color", "笔刷颜色");
    color.value = "#" + settings.color.getHexString();
    function write(value: string) { settings.color.set(value); color.value = value; }
    const change = edits?.toolValue(color, () => "#" + settings.color.getHexString(), write) ?? write;
    color.oninput = () => change(color.value);
    label.append(caption, color);
    bar.append(label);
  }
  const ray = new T.Raycaster(),
    canvas = renderer.domElement;
  const draw = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    ray.layers.mask = camera.layers.mask;
    tool.hit(e, ray, mode === 2 || e.shiftKey);
  };
  const touches = new Set<number>();
  let pendingTap = false;
  const down = (e: PointerEvent) => {
    if (!mode || e.button !== 0) return;
    if (e.pointerType === "touch") {
      touches.add(e.pointerId);
      active = touches.size === 1 && e.isPrimary ? e.pointerId : null;
      pendingTap = active !== null;
      return;
    }
    if (!e.isPrimary) return;
    e.stopImmediatePropagation();
    active = e.pointerId;
    canvas.setPointerCapture(active);
    draw(e);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    if (e.pointerType === "touch") e.stopImmediatePropagation();
    pendingTap = false;
    draw(e);
  };
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (active !== e.pointerId) return;
    if (pendingTap && e.type === "pointerup") draw(e);
    active = null;
    pendingTap = false;
  };
  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move, true);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  const tools = mountEditingTools(host, bar, { en: "Brush tools", zh: "笔刷工具" }, edits);
  return {
    get inspecting() { return mode === 0; },
    interactionHint: prefab
      ? { en: "In Place mode, tap the ground to place objects. Use Orbit to rotate", zh: "布置模式下点按地面放置物体，切到「观察」可环绕" }
      : { en: "In Paint mode, drag on the model to paint. Use Orbit to rotate", zh: "绘制模式下沿模型拖动上色，切到「观察」可环绕" },
    name: prefab
      ? "PrefabPainter"
      : path.includes("WorldPos")
        ? "TexturePainterBaseWorldPos"
        : "TexturePainterBaseUV",
    dispose() {
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move, true);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      tools.remove();
      tool.dispose();
    },
  };
}
