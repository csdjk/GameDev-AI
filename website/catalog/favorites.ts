import { compositionChildren } from "./visibility";

// Local preference: collection + immutable effect ID, independent of locale.
export const favoritesStorageKey = "gamedev.preview.favorites.v1";
function read(): Set<string> | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(favoritesStorageKey) ?? "[]");
    if (!Array.isArray(value)) return new Set();
    const keys = value.filter((key): key is string => typeof key === "string" && /^(skills|unity|urp|community):[^:]+$/.test(key));
    return new Set(keys.map(key => {
      const children = compositionChildren(key);
      return children.length === 1 ? children[0] : key;
    }));
  } catch { return undefined; }
}
export function createFavorites() {
  let keys = read() ?? new Set<string>();
  let persistent = true;
  return {
    has(key: string) { return keys.has(key); },
    toggle(key: string) {
      if (persistent) keys = read() ?? keys;
      if (keys.has(key)) keys.delete(key); else keys.add(key);
      let saved = true;
      try { localStorage.setItem(favoritesStorageKey, JSON.stringify([...keys])); }
      catch { saved = false; }
      persistent = saved;
      return { selected: keys.has(key), saved };
    },
    refresh() { if (persistent) keys = read() ?? keys; },
  };
}
