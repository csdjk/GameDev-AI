type Change = { before: unknown; after: unknown; apply(value: unknown): void };
type Step = Map<unknown, Change>;
const editable = (node: EventTarget | null) => node instanceof Element ? node.closest(
  'textarea,[contenteditable]:not([contenteditable=false]),input:not([type]),input[type=text],input[type=number],input[type=search],input[type=url],input[type=email],input[type=password]',
) : null;

/** History holds model changes, so rebuilding or translating an inspector does not invalidate its steps. */
export function createParameterHistory(host: HTMLElement) {
  const backward: Step[] = [], forward: Step[] = [];
  const subscribers = new Set<() => void>();
  const events = new AbortController();
  const capture = { capture: true, signal: events.signal };
  const roots = new Set<HTMLElement>();
  const toolDefaults: { changed(): boolean; reset(): void }[] = [];
  let pending: Step = new Map();
  let gesture: Element | null = null, draft: Element | null = null;
  let depth = 0, replaying = false;
  const refresh = () => subscribers.forEach(fn => fn());

  function finish() {
    if (depth) return;
    gesture = null;
    if (!pending.size) return;
    backward.push(pending);
    if (backward.length > 100) backward.shift();
    forward.length = 0;
    pending = new Map();
    refresh();
  }
  function begin(target: Element) {
    if (gesture !== target) { finish(); gesture = target; }
  }
  function record<T>(key: unknown, before: T, after: T, apply: (value: T) => void) {
    if (replaying || Object.is(before, after)) return;
    const existing = pending.get(key);
    const initial = existing ? existing.before : before;
    if (Object.is(initial, after)) pending.delete(key);
    else pending.set(key, { before: initial, after, apply: apply as Change["apply"] });
    if (!gesture && !depth) finish();
    else refresh();
  }
  function batch(fn: () => void) {
    depth++;
    try { fn(); } finally {
      depth--;
      if (!gesture && !depth) finish();
    }
  }
  function replay(redo: boolean) {
    finish();
    const from = redo ? forward : backward, to = redo ? backward : forward;
    const step = from.pop();
    if (!step) return false;
    const changes = [...step.values()];
    if (!redo) changes.reverse();
    replaying = true;
    try { for (const change of changes) change.apply(redo ? change.after : change.before); }
    finally { replaying = false; }
    to.push(step);
    const focused = host.ownerDocument.activeElement;
    if (focused && [...roots].some(root => root.contains(focused)))
      focused.dispatchEvent(new Event("parameterrestore"));
    host.dispatchEvent(new Event("parameterreplay", { bubbles: true }));
    refresh();
    return true;
  }
  function watch(root: HTMLElement) {
    if (roots.has(root)) return;
    roots.add(root);
    root.addEventListener("pointerdown", event => {
      const field = (event.target as Element)?.closest('input[type=range],input[type=color],canvas');
      if (field) begin(field);
    }, capture);
    root.addEventListener("input", event => {
      const target = event.target as Element;
      if (editable(target)) { begin(target); draft = target; }
      // Number and HEX editors can forward a synthetic input to their paired field.
      else if (!gesture && target.matches('input[type=color]')) begin(target);
    }, capture);
    root.addEventListener("change", event => {
      if (gesture === event.target && !draft) queueMicrotask(finish);
    }, capture);
    root.addEventListener("parametercommit", event => {
      if (gesture === event.target) { draft = null; finish(); }
    }, capture);
    root.addEventListener("focusout", event => {
      if (gesture === event.target) { draft = null; finish(); }
    }, { signal: events.signal });
    root.addEventListener("keydown", event => {
      const target = event.target as Element;
      if (target.matches('input[type=number]') && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        begin(target);
        draft = target;
      } else if (target.matches('input[type=range]') &&
          /^(?:Arrow(?:Left|Right|Up|Down)|Home|End|PageUp|PageDown)$/.test(event.key)) begin(target);
    }, capture);
    root.addEventListener("keyup", event => {
      if (event.target !== gesture) return;
      if (event.key === "Enter" || event.key === "Escape") draft = null;
      if (!draft) finish();
    }, capture);
  }
  watch(host);
  const finishPointer = () => {
    if (!draft && gesture && !gesture.matches('input[type=color]')) queueMicrotask(finish);
  };
  window.addEventListener("pointerup", finishPointer, capture);
  window.addEventListener("pointercancel", finishPointer, capture);
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) || !host.isConnected) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && !(key === "y" && !event.shiftKey)) return;
    const text = editable(event.target);
    // Keep native character undo in draft entries and in text fields outside the inspector.
    if (text && (draft === text || ![...roots].some(root => root.contains(text)))) return;
    if (replay(key === "y" || event.shiftKey) || text) event.preventDefault();
  }, { signal: events.signal });

  return {
    record, batch, refresh, watch,
    toolValue<T>(key: unknown, read: () => T, write: (value: T) => void) {
      const initial = read();
      const edit = (next: T) => {
        const before = read();
        write(next);
        record(key, before, read(), write);
      };
      toolDefaults.push({ changed: () => !Object.is(initial, read()), reset: () => edit(initial) });
      return edit;
    },
    get hasTools() { return toolDefaults.length > 0; },
    canResetTools: () => toolDefaults.some(setting => setting.changed()),
    resetTools() { for (const setting of toolDefaults) if (setting.changed()) setting.reset(); },
    latest(key: unknown) { return !pending.size && Boolean(backward[backward.length - 1]?.has(key)); },
    get canUndo() { return backward.length > 0 || pending.size > 0; },
    get canRedo() { return forward.length > 0 && !pending.size; },
    undo: () => replay(false), redo: () => replay(true),
    action(undo: () => void, redo: () => void, key = Symbol()) { record(key, false, true, next => next ? redo() : undo()); },
    subscribe(fn: () => void) { subscribers.add(fn); return () => subscribers.delete(fn); },
    clear() { gesture = draft = null; pending.clear(); backward.length = forward.length = 0; refresh(); },
    dispose() { events.abort(); subscribers.clear(); roots.clear(); toolDefaults.length = 0; pending.clear(); backward.length = forward.length = 0; },
  };
}
export type ParameterHistory = ReturnType<typeof createParameterHistory>;
