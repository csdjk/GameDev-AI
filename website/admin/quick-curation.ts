export type QuickCurationSnapshot = { hidden: string[]; revision: string };
export type QuickCurationReason = "unavailable" | "forbidden" | "conflict" | "locked" | "invalid";

export class QuickCurationError extends Error {
  readonly reason: QuickCurationReason;
  readonly status?: number;

  constructor(reason: QuickCurationReason, message: string, status?: number) {
    super(message);
    this.name = "QuickCurationError";
    this.reason = reason;
    this.status = status;
  }
}

const keyPattern = /^(?:skills:[a-z0-9-]+|(?:unity|urp):[a-f0-9]{32})$/;
const copy = (snapshot: QuickCurationSnapshot): QuickCurationSnapshot => ({
  hidden: [...snapshot.hidden], revision: snapshot.revision,
});

function snapshotFrom(value: unknown, status: number): QuickCurationSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new QuickCurationError("invalid", "Invalid curation snapshot.", status);
  const data = value as Record<string, unknown>;
  if (typeof data.revision !== "string" || !data.revision.trim() ||
      data.revision !== data.revision.trim() || !Array.isArray(data.hidden) ||
      !data.hidden.every(key => typeof key === "string" && keyPattern.test(key)) ||
      new Set(data.hidden).size !== data.hidden.length)
    throw new QuickCurationError("invalid", "Invalid curation snapshot.", status);
  return { hidden: [...data.hidden], revision: data.revision };
}

export function createQuickCurationClient(
  endpoint: string,
  onSnapshot?: (snapshot: QuickCurationSnapshot) => void,
) {
  let queue: Promise<unknown> = Promise.resolve();

  // A failed request releases the queue, so later attempts can recover.
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  function announce(snapshot: QuickCurationSnapshot) {
    onSnapshot?.(copy(snapshot));
    return copy(snapshot);
  }

  async function request(init: RequestInit = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(endpoint, {
        ...init, cache: "no-store", credentials: "same-origin", signal: controller.signal,
      });
      const status = response.status;
      if (status === 401 || status === 403)
        throw new QuickCurationError("forbidden", "Local editing is not permitted.", status);
      if (status === 423)
        throw new QuickCurationError("locked", "Another editor is saving.", status);
      if (!response.ok && status !== 409)
        throw new QuickCurationError(
          status === 400 || status === 415 ? "invalid" : "unavailable",
          "The local editor could not complete the request.", status,
        );
      let data: unknown;
      try { data = await response.json(); }
      catch {
        if (controller.signal.aborted)
          throw new QuickCurationError("unavailable", "The local editor request timed out.");
        throw new QuickCurationError("invalid", "The local editor returned invalid JSON.", status);
      }
      return { status, snapshot: snapshotFrom(data, status) };
    } catch (error) {
      if (error instanceof QuickCurationError) throw error;
      throw new QuickCurationError("unavailable", controller.signal.aborted
        ? "The local editor request timed out." : "Could not reach the local editor.");
    } finally {
      clearTimeout(timeout);
    }
  }

  async function read() {
    const result = await request();
    if (result.status === 409)
      throw new QuickCurationError("conflict", "The curation snapshot changed.", 409);
    return announce(result.snapshot);
  }

  return {
    refresh(): Promise<QuickCurationSnapshot> {
      return enqueue(read);
    },
    setHidden(key: string, hidden: boolean): Promise<QuickCurationSnapshot> {
      return enqueue(async () => {
        if (!keyPattern.test(key) || typeof hidden !== "boolean")
          throw new QuickCurationError("invalid", "Invalid visibility change.");
        // Re-read before each queued intent, preserving changes saved by other tabs.
        let snapshot = await read();
        if (snapshot.hidden.includes(key) === hidden) return snapshot;
        for (let attempt = 0; attempt < 3; attempt++) {
          const result = await request({
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ revision: snapshot.revision, changes: [{ key, hidden }] }),
          });
          snapshot = result.snapshot;
          if (result.status === 409) {
            announce(snapshot);
            if (snapshot.hidden.includes(key) === hidden) return copy(snapshot);
            if (attempt === 2)
              throw new QuickCurationError("conflict", "Other editors keep changing the catalogue.", 409);
            continue;
          }
          if (snapshot.hidden.includes(key) !== hidden)
            throw new QuickCurationError("invalid", "The server did not apply the visibility change.", result.status);
          return announce(snapshot);
        }
        throw new QuickCurationError("conflict", "The visibility change could not be saved.", 409);
      });
    },
  };
}
