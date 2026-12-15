import { cardThumbnailURL } from "./card-media";
import { caseURL } from "./study-route";
import { localLanguage } from "../language";
import { mountRoam } from "../../skills/instanced-grass/src/roam";
import type { Sources } from "../../skills/instanced-grass/src/companions";

import { climates, fieldControls, readClimate, type FieldValues } from "../../skills/instanced-grass/src/field-controls";
import { autumnId, autumnPreview, presets } from "./field-presets";

export async function explore(meadow: Parameters<typeof mountRoam>[0],
  orbit: Parameters<typeof mountRoam>[1], canvas: HTMLCanvasElement, draw: () => void, apply: (next:FieldValues) => void) {
  // Don't pass obsolete character overrides on to new shares of old links.
  const address = new URL(location.href);
  const retired = /^(?:quinn(?:EV|IBL|Metal|Gloss|Coat|Detail|Occlusion)|yae(?:EV|Shadow|Face|Hair|Metal|Silk|Rim|Ink))$/;
  for (const [key, value] of [...address.searchParams]) {
    if (retired.test(key) || (key === "edit" && /^\[\s*"Character appearance"\s*,/.test(value)))
      address.searchParams.delete(key, value);
  }
  if (address.href !== location.href) history.replaceState(history.state, "", address);

  const base = import.meta.env.BASE_URL;
  const sources: Sources = { quinnModel: base + "models/Quinn.glb" };
  if (import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    const local = base + "local-meadow/";
    const response = await fetch(local + "models.json");
    if (!response.ok) throw Error("Local model inventory: " + response.status);
    const models = await response.json();
    if (models.quinn) sources.quinn = local;
    if (models.yae) sources.yae = local;
  }
  const roam = await mountRoam(meadow, orbit, canvas, base + "models/RobotExpressive.glb", draw, sources);
  roam.hud.addEventListener("roamchange", () => {
    const url = new URL(location.href);
    if (roam.companion === "quinn") url.searchParams.delete("traveler");
    else url.searchParams.set("traveler",roam.companion);
    history.replaceState(history.state,"",url);
  });
  const current = address.searchParams.get("case");
  if (!presets.some(([,id])=>id===current)) return roam;
  const nav = document.createElement("nav");
  nav.className = "field-seasons";
  nav.dataset.previewPresets = "";
  roam.hud.append(nav);
  // A real href keeps old URLs and open-in-new-tab available. An ordinary
  // click only edits fields on this instance, never navigates the viewer.
  const keys = ["spring","gold","grove"] as const;
  const storage = "gamedev:meadow:v1";
  const zh = () => localLanguage() === "zh";
  let custom: FieldValues | undefined;
  const saved = document.createElement("button"), save = document.createElement("button");
  saved.type = save.type = "button";
  save.textContent = "+";
  const status = document.createElement("span");
  status.setAttribute("role","status");
  status.className = "roam-status";
  roam.hud.append(status);
  function fail(error:unknown) {
    console.error("Meadow preset",error);
    status.textContent = zh() ? "无法读写本地预设，当前画面已保留" : "Local preset unavailable. Current scene unchanged.";
  }
  try {
    const raw = localStorage.getItem(storage);
    if (raw) custom = readClimate(JSON.parse(raw));
  } catch (error) { fail(error); }
  const matches = (v:FieldValues) => fieldControls.every(([k])=>Math.abs(meadow.values[k]-v[k]) < .00001);
  function select(next:FieldValues) {
    if (matches(next)) return;
    meadow.transition();
    apply(next);
    draw();
    refresh();
  }
  const links = presets.map(([collection,id],i)=>{
    const link = document.createElement("a");
    const img = document.createElement("img");
    img.src = id === autumnId ? autumnPreview : cardThumbnailURL(collection+":"+id);
    img.alt = "";
    link.append(img,document.createElement("span"));
    link.addEventListener("click", event=>{
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      select(climates[keys[i]]);
    });
    nav.append(link);
    return link;
  });
  function labels() {
    nav.setAttribute("aria-label",zh() ? "草海预设" : "Meadow presets");
    links.forEach((link,i)=>{
      const [group,id,cn,en] = presets[i];
      link.lastElementChild!.textContent = zh() ? cn : en;
      link.href = caseURL(group,id,localLanguage());
    });
    saved.textContent = zh() ? "我的" : "Mine";
    save.title = custom ? (zh() ? "更新我的预设" : "Update my preset") : (zh() ? "保存为我的预设" : "Save my preset");
    save.setAttribute("aria-label", save.title);
  }
  function refresh() {
    links.forEach((link,i)=>{
      if (matches(climates[keys[i]])) link.setAttribute("aria-current","true");
      else link.removeAttribute("aria-current");
    });
    saved.hidden = !custom;
    const active = !!custom && matches(custom);
    saved.setAttribute("aria-pressed",String(active));
    save.disabled = active;
  }
  saved.onclick = () => { if (custom) select(custom); };
  save.onclick = () => {
    try {
      const next = readClimate(meadow.values);
      if (custom && !confirm(zh() ? "用当前参数覆盖我的草海预设？" : "Replace your saved meadow preset?")) return;
      localStorage.setItem(storage,JSON.stringify(next));
      custom = next;
      status.textContent = "";
      labels();
      refresh();
    } catch (error) { fail(error); }
  };
  nav.append(saved,save);
  roam.hud.addEventListener("roamchange",labels);
  let pending = false;
  meadow.eventsChanged.addEventListener("change",()=>{
    if (pending) return;
    pending = true;
    queueMicrotask(()=>{pending=false;refresh();});
  });
  labels();
  refresh();
  return roam;
}
