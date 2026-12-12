import type * as Three from "three";
import { defaults, variants, summarize, type Policy } from "./model";

type Host = { THREE: typeof Three; scene: Three.Scene; camera: Three.PerspectiveCamera; canvas: HTMLCanvasElement; container: HTMLElement; requestDraw?: () => void; lang?: "en" | "zh"; localize?: (en: string, zh: string) => string };
export function createDemo({ THREE: T, scene, camera, canvas, container, requestDraw = () => {}, lang, localize }: Host) {
  const zh = (lang ?? document.documentElement.lang).startsWith("zh");
  const root = new T.Group();
  scene.add(root);
  const geometry = new T.BoxGeometry(.28, .28, .13);
  const material = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .32, metalness: .2 });
  const tiles = new T.InstancedMesh(geometry, material, variants.length);
  tiles.instanceMatrix.setUsage(T.DynamicDrawUsage);
  tiles.frustumCulled = false;
  root.add(tiles);
  const tile = new T.Object3D();
  const tint = new T.Color();
  let policy: Policy = { ...defaults }, view = "all", selected = 0, enabled = true, disposed = false;
  const textures: Three.CanvasTexture[] = [], meshes: Three.Mesh[] = [];
  function label(width: number, height: number, y: number) {
    const sheet = document.createElement("canvas");
    sheet.width = 1280; sheet.height = Math.round(1280 * height / width);
    const ctx = sheet.getContext("2d")!;
    const texture = new T.CanvasTexture(sheet);
    texture.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, toneMapped: false });
    const plane = new T.Mesh(new T.PlaneGeometry(width, height), mat);
    plane.position.set(0, y, .1); plane.renderOrder = 5;
    root.add(plane); textures.push(texture); meshes.push(plane);
    return { sheet, ctx, texture };
  }
  const heading = label(4.6, .65, 1.58), footer = label(4.6, .72, -1.55);
  const choose = (en: string, cn: string) => localize?.(en, cn) ?? (zh ? cn : en);
  function refresh() {
    const result = summarize(policy);
    for (const row of result.rows) {
      const local = row.id % 24, side = Math.floor(row.id / 24);
      const shown = view === "all" || (view === "removed" ? !!row.reason : !row.reason);
      tile.position.set((side ? 1.14 : -1.14) + ((local % 4) - 1.5) * .4, 1.02 - Math.floor(local / 4) * .4, 0);
      const scale = shown ? (row.reason ? .52 : 1) : 0;
      tile.scale.setScalar(row.id === selected ? scale * 1.12 : scale);
      tile.updateMatrix();
      tiles.setMatrixAt(row.id, tile.matrix);
      tint.setHex(row.id === selected ? 0xf2d28d : row.reason ? 0x743a46 : 0x5ce0cc);
      tiles.setColorAt(row.id, tint);
    }
    tiles.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    const c = heading.ctx, w = heading.sheet.width, h = heading.sheet.height;
    c.clearRect(0, 0, w, h);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = "#b3bac4"; c.font = "24px system-ui";
    c.fillText(choose("48 sample variants · keyword × pass × shader", "48 组示例变体 · 关键词 × Pass × Shader"), w / 2, 29, w - 48);
    c.fillStyle = "#6ce3d0"; c.font = "600 38px system-ui";
    c.fillText(choose(result.retained + " retained", "保留 " + result.retained), w * .29, 83, w * .38);
    c.fillStyle = "#df8293";
    c.fillText(choose(result.removed + " stripped", "裁剪 " + result.removed), w * .71, 83, w * .38);
    c.fillStyle = "#d1d8e2"; c.font = "25px system-ui";
    c.fillText("Demo/Lit", w * .25, h - 18);
    c.fillText("Demo/Character", w * .75, h - 18);
    heading.texture.needsUpdate = true;
    const row = result.rows[selected], f = footer.ctx, fw = footer.sheet.width, fh = footer.sheet.height;
    f.clearRect(0, 0, fw, fh); f.textAlign = "center"; f.textBaseline = "middle";
    f.fillStyle = "#d7dee8"; f.font = "29px system-ui";
    f.fillText(row.shader + " · " + row.pass, fw / 2, 30);
    f.fillStyle = "#929dab"; f.font = "24px ui-monospace, monospace";
    f.fillText(row.keywords.join(" + ") || choose("No keywords", "无关键词"), fw / 2, 74, fw - 48);
    f.fillStyle = row.reason ? "#df8293" : "#6ce3d0"; f.font = "26px system-ui";
    const reason = row.reason === "shader" ? choose("entire shader excluded", "整个 Shader 被剔除") :
      row.reason === "pass" ? choose("Meta pass excluded", "Meta Pass 被裁剪") : row.reason;
    f.fillText(row.reason ? choose("Stripped: ", "裁剪原因：") + reason :
      choose("Retained", "保留") + (policy.active && policy.reserveCharacter && row.shader === "Demo/Character" ? choose(" · keyword exception", " · 关键词规则豁免") : ""), fw / 2, 121, fw - 48);
    f.fillStyle = "#7f8b9a"; f.font = "22px system-ui";
    f.fillText(choose("Select a tile to inspect it", "点选方块查看规则命中结果"), fw / 2, fh - 20, fw - 48);
    footer.texture.needsUpdate = true;
    container.dataset.variantRetained = String(result.retained);
    container.dataset.variantRemoved = String(result.removed);
    requestDraw();
  }
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = choose("Export report", "导出报告");
  button.title = choose("Download the sample decision report as JSON", "下载示例规则与逐条决策 JSON");
  button.style.cssText = "position:absolute;right:12px;inset-block:var(--demo-hud-inset,auto 12px);z-index:4;pointer-events:auto;border:1px solid #ffffff30;border-radius:8px;background:#111923db;color:#d7e1ed;padding:8px 12px;font:12px system-ui;cursor:pointer";
  container.append(button);
  let blobURL = "";
  function exportReport() {
    if (!enabled) return;
    if (blobURL) URL.revokeObjectURL(blobURL);
    const payload = { schema: "gamedev-ai/shader-variant-report/v1", sampleOnly: true, policy, ...summarize(policy) };
    blobURL = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = blobURL; a.download = "shader-variant-report.json";
    a.click();
  }
  button.addEventListener("click", exportReport);
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let down: { x: number; y: number; id: number } | undefined;
  function pointerDown(event: PointerEvent) {
    if (!enabled || event.button !== 0) return;
    down = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function pointerUp(event: PointerEvent) {
    const start = down; down = undefined;
    if (!enabled || !start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    scene.updateMatrixWorld(true);
    // The host keeps the camera current; capture its instance through the supplied context.
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(tiles)[0];
    if (hit?.instanceId !== undefined) { selected = hit.instanceId; refresh(); }
  }
  function cancel() { down = undefined; }
  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", cancel);
  refresh();
  return {
    homeOffset: new T.Vector3(0, .05, 6.6),
    groundY: -2.1,
    staticPreview: true,
    set(values: Record<string, unknown>) {
      for (const key of ["active", "stripStereo", "stripEditor", "stripMeta", "reserveCharacter"] as const)
        if (typeof values[key] === "boolean") policy[key] = values[key] as boolean;
      if (["", "Demo/Lit", "Demo/Character"].includes(String(values.excludeShader))) policy.excludeShader = String(values.excludeShader);
      if (["all", "retained", "removed"].includes(String(values.view))) view = String(values.view);
      refresh();
    },
    setInputEnabled(value: boolean) { enabled = value; down = undefined; button.disabled = !value; },
    update(_time?: number) {},
    metrics() {
      const r = summarize(policy);
      return choose(r.retained + " / " + r.total + " sample variants retained", "示例保留 " + r.retained + " / " + r.total + " · 裁剪 " + r.removed);
    },
    dispose() {
      if (disposed) return; disposed = true;
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", cancel);
      button.removeEventListener("click", exportReport); button.remove();
      if (blobURL) URL.revokeObjectURL(blobURL);
      delete container.dataset.variantRetained; delete container.dataset.variantRemoved;
      scene.remove(root); tiles.dispose(); geometry.dispose(); material.dispose();
      for (const mesh of meshes) { mesh.geometry.dispose(); (mesh.material as Three.Material).dispose(); }
      for (const texture of textures) texture.dispose();
    },
  };
}
