export type EffectHeat = { week: number; total: number };

const zero: EffectHeat = { week: 0, total: 0 };
const storagePrefix = "gamedev-ai:effect-heat:";
const updatedKey = storagePrefix + "updated";
const configured = import.meta.env.VITE_EFFECT_HEAT_URL?.trim().replace(/\/+$/, "");
// An explicitly configured self-hosted endpoint still takes precedence.
const cloud = !configured && import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, "");
const endpoint = cloud ? cloud + "/rest/v1/rpc/gallery_heat" :
  configured || (location.hostname.endsWith(".github.io") ? "" : import.meta.env.BASE_URL + "api/effect-heat");
const copyEndpoint = cloud ? cloud + "/rest/v1/rpc/gallery_copy" : endpoint + "/copy";
const headers: Record<string, string> = cloud ? { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY } : {};
const listeners = new Set<() => void>();
let snapshot: Map<string, EffectHeat> | undefined;
let reading: Promise<void> | undefined;
let poll: number | undefined;

export function effectHeat(key: string): EffectHeat | undefined {
  return snapshot && (snapshot.get(key) ?? zero);
}

function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

async function readSnapshot() {
  try {
    const response = await fetch(endpoint, { headers, credentials: "omit", cache: "no-store", signal: globalThis.AbortSignal?.timeout?.(8000) });
    if (!response.ok) throw Error("HTTP " + response.status);
    const { stats } = await response.json();
    if (!stats || typeof stats !== "object" || Array.isArray(stats)) throw Error("Invalid copy ranking");
    const next = new Map<string, EffectHeat>();
    for (const [key, counts] of Object.entries(stats)) {
      const value = counts as Partial<EffectHeat> | null;
      if (!value || !validCount(value.week) || !validCount(value.total) || value.week > value.total) throw Error("Invalid copy count");
      next.set(key, { week: value.week, total: value.total });
    }
    const previous = snapshot;
    const changed = !previous || previous.size !== next.size || [...next].some(([key, item]) => {
      const old = previous.get(key);
      return !old || old.week !== item.week || old.total !== item.total;
    });
    snapshot = next;
    if (changed) listeners.forEach(listener => listener());
  } catch (error) {
    // Keep the last confirmed snapshot while the service is unreachable.
    console.warn("Could not load copy ranking", error);
  }
}

export function loadEffectHeat(): Promise<void> {
  if (!endpoint) return Promise.resolve();
  return reading ??= readSnapshot().finally(() => { reading = undefined; });
}

function refreshVisible() {
  if (document.visibilityState === "visible") void loadEffectHeat();
}
function restored(event: PageTransitionEvent) {
  if (event.persisted) refreshVisible();
}
function refreshAfterCopy() {
  if (!listeners.size || document.hidden) return;
  // A read that began before the write can still be in flight.
  if (reading) void reading.then(loadEffectHeat);
  else void loadEffectHeat();
}
function otherTabUpdated(event: StorageEvent) {
  if (event.key === updatedKey) refreshAfterCopy();
}

export function onEffectHeatChange(listener: () => void): () => void {
  listeners.add(listener);
  if (endpoint && listeners.size === 1) {
    window.addEventListener("storage", otherTabUpdated);
    window.addEventListener("pageshow", restored);
    window.addEventListener("online", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);
    if (!cloud) poll = window.setInterval(refreshVisible, 90_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size || !endpoint) return;
    window.clearInterval(poll);
    poll = undefined;
    window.removeEventListener("storage", otherTabUpdated);
    window.removeEventListener("pageshow", restored);
    window.removeEventListener("online", refreshVisible);
    document.removeEventListener("visibilitychange", refreshVisible);
  };
}

const visitorKey = storagePrefix + "visitor";
const identPattern = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;

function existingVisitor() {
  const saved = localStorage.getItem(visitorKey);
  return saved && identPattern.test(saved) ? saved : undefined;
}

function createVisitor() {
  // Another tab may have initialized the identifier while this tab waited for the lock.
  const saved = existingVisitor();
  if (saved) return saved;
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(visitorKey, id);
  return id;
}

const acknowledged = new Map<string, string>();
const sending = new Set<string>();

async function sendCopy(key: string, day: string) {
  try {
    const id = existingVisitor() ?? (navigator.locks
      ? await navigator.locks.request(visitorKey, createVisitor) : createVisitor());
    const response = await fetch(copyEndpoint, {
      method: "POST", credentials: "omit", keepalive: true, referrerPolicy: "strict-origin",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(cloud ? { item: key, visitor: id } : { key, visitorId: id }),
      signal: globalThis.AbortSignal?.timeout?.(8000),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    const result = await response.json();
    if (typeof result.counted !== "boolean" || !validCount(result.week) || !validCount(result.total) || result.week > result.total)
      throw Error("Invalid copy receipt");
    acknowledged.set(key, day);
    if (result.counted) {
      try { localStorage.setItem(updatedKey, Date.now().toString()); } catch { /* Storage may have been disabled. */ }
    }
    refreshAfterCopy();
  } catch (error) {
    // Without a stable anonymous ID or a reachable service, leave the clipboard operation alone.
    console.warn("Could not record prompt copy", error);
  } finally {
    sending.delete(key);
  }
}

export function recordEffectCopy(key: string): void {
  if (!endpoint || sending.has(key)) return;
  const day = new Date().toISOString().slice(0, 10);
  if (acknowledged.get(key) === day) return;
  sending.add(key);
  void sendCopy(key, day);
}
