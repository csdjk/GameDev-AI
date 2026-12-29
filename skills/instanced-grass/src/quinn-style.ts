import type { Material } from "three";

// Approved comparison settings. The remaining channels keep the source NPR response.
export const quinnPreset = {
  brightness: 2, shadow: 1, light: 1, specular: 1,
  texture: 1, normal: 1, ao: 1, outlineWidth: 1, outlineColor: "#000000",
} as const;
export const plainOutline = { outlineWidth: 1.6, outlineColor: "#282832" } as const;

const storageKey = "gamedev.quinn.material.v1";
type Listener = (textured: boolean, available: boolean) => void;
const listeners = new Set<Listener>();
const materials = new Set<Material>();
let textured = true;

function notify() {
  for (const listener of listeners) listener(textured, materials.size > 0);
}
function change(next: boolean) {
  if (textured === next) return;
  textured = next;
  notify();
}
if (typeof window !== "undefined") {
  const read = () => {
    try { change(localStorage.getItem(storageKey) !== "plain"); }
    catch (error) { console.warn("Cannot read Quinn material preference", error); }
  };
  read();
  window.addEventListener("storage", event => {
    if (event.key === storageKey || event.key === null) read();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) read(); });
}

export function isQuinnTextured() { return textured; }

export function setQuinnTextured(next: boolean) {
  change(next);
  if (typeof window === "undefined") return;
  try { localStorage.setItem(storageKey, next ? "textured" : "plain"); }
  catch (error) { console.warn("Cannot save Quinn material preference", error); }
}

export function observeQuinnStyle(listener: Listener) {
  listeners.add(listener);
  listener(textured, materials.size > 0);
  return () => { listeners.delete(listener); };
}

function release(event: { target: Material }) {
  trackQuinnMaterial(event.target, false);
}

// A preview may have several actors, or replace the selected model in place.
export function trackQuinnMaterial(material: Material, available: boolean) {
  if (available === materials.has(material)) return;
  if (available) {
    materials.add(material);
    material.addEventListener("dispose", release);
    if (materials.size === 1) notify();
  } else {
    materials.delete(material);
    material.removeEventListener("dispose", release);
    if (!materials.size) notify();
  }
}
