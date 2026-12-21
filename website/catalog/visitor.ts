const visitorKey = "gamedev-ai:effect-heat:visitor";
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

export async function galleryVisitor() {
  return existingVisitor() ?? (navigator.locks
    ? navigator.locks.request(visitorKey, createVisitor) : createVisitor());
}
