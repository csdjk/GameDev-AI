import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export const curationPath = "website/content/gallery-curation.json";
const load = (file) =>
  JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));

export function knownGalleryKeys(root) {
  const unity = load(join(root, "website/public/unity-index.json"));
  const urp = load(join(root, "website/urp/source-index.json"));
  const dir = join(root, "skills");
  const skills = readdirSync(dir).filter((slug) =>
    existsSync(join(dir, slug, "entry.json")),
  );
  return new Set([
    "skills:ink-slash",
    ...skills.map((slug) => "skills:" + slug),
    ...[...unity.scenes, ...unity.programs].map((item) => "unity:" + item.id),
    ...urp.items.map((item) => "urp:" + item.id),
  ]);
}

export function readCuration(root) {
  const data = load(join(root, curationPath));
  if (
    !Array.isArray(data.hidden) ||
    !data.hidden.every((v) => typeof v === "string")
  ) {
    throw new Error("Invalid gallery curation file");
  }
  return { hidden: [...new Set(data.hidden)].sort() };
}

export function applyCuration(current, changes, allowed) {
  if (
    !Array.isArray(changes) ||
    !changes.length ||
    changes.length > allowed.size
  ) {
    throw new Error("Invalid number of gallery changes");
  }
  const hidden = new Set(current.hidden);
  const seen = new Set();
  for (const change of changes) {
    if (
      !change ||
      typeof change.hidden !== "boolean" ||
      !allowed.has(change.key) ||
      seen.has(change.key)
    ) {
      throw new Error("Invalid or repeated gallery key");
    }
    seen.add(change.key);
    if (change.hidden) hidden.add(change.key);
    else hidden.delete(change.key);
  }
  return { hidden: [...hidden].sort() };
}

export function writeCuration(root, state) {
  const file = join(root, curationPath);
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(state, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function revision(state) {
  return createHash("sha256")
    .update(JSON.stringify(state.hidden))
    .digest("hex");
}

function localRequest(req) {
  const remote = req.socket.remoteAddress;
  const loopback =
    remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
  const host = req.headers.host;
  if (
    !loopback ||
    !host ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)
  )
    return false;
  const origin = (req.socket.encrypted ? "https://" : "http://") + host;
  return (
    (!req.headers.origin || req.headers.origin === origin) &&
    req.headers["sec-fetch-site"] !== "cross-site" &&
    (req.method !== "POST" || req.headers.origin === origin)
  );
}

async function body(req) {
  let text = "";
  let size = 0;
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk);
    if (size > 96 * 1024) throw new Error("Gallery change list is too large");
    text += chunk;
  }
  return JSON.parse(text);
}

function repositoryBaseline(root) {
  // Compare against the owner's remote-tracking copy; a local save must never
  // send a blanket replacement of someone else's published list.
  for (const ref of ["refs/remotes/origin/main", "HEAD"]) {
    try {
      const text = execFileSync("git", ["show", ref + ":" + curationPath], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      const data = JSON.parse(text);
      if (Array.isArray(data.hidden)) return data.hidden;
    } catch {
      /* A project may not yet contain a committed visibility list. */
    }
  }
  return [];
}

export function galleryCuration(base, root) {
  const file = join(root, curationPath);
  return {
    name: "gallery-curation",
    enforce: "pre",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "gallery-curation.json",
        source: readFileSync(file),
      });
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || "").split("?")[0];
        if (
          path !== base + "__admin/curation" &&
          path !== base + "gallery-curation.json"
        )
          return next();
        const reply = (status, data) => {
          res.writeHead(status, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          });
          res.end(JSON.stringify(data));
        };
        const local = path === base + "__admin/curation";
        if (local && !localRequest(req))
          return reply(403, { error: "Local editor only" });
        if (req.method === "GET") {
          try {
            const state = readCuration(root);
            return reply(
              200,
              local
                ? {
                    ...state,
                    revision: revision(state),
                    baseline: repositoryBaseline(root),
                  }
                : state,
            );
          } catch {
            return reply(500, { error: "Could not read curation file" });
          }
        }
        if (!local || req.method !== "POST")
          return reply(405, { error: "Method not allowed" });
        if (
          req.headers["content-type"]?.split(";")[0].trim() !==
          "application/json"
        )
          return reply(415, { error: "JSON required" });
        let payload;
        try {
          payload = await body(req);
        } catch {
          return reply(400, { error: "Invalid change list" });
        }
        if (!payload || typeof payload.revision !== "string")
          return reply(400, { error: "Revision required" });
        // A short exclusive lock serializes editors opened on different dev server ports.
        const temp = join(root, "Temp");
        const lock = join(temp, "gallery-curation.lock");
        try {
          mkdirSync(temp, { recursive: true });
          writeFileSync(lock, String(process.pid), { flag: "wx" });
        } catch (err) {
          if (err.code === "EEXIST")
            return reply(423, { error: "Another local editor is saving" });
          return reply(500, { error: "Could not lock curation file" });
        }
        try {
          const current = readCuration(root);
          if (revision(current) !== payload.revision)
            return reply(409, { ...current, revision: revision(current) });
          const allowed = knownGalleryKeys(root);
          let updated;
          try {
            updated = applyCuration(current, payload.changes, allowed);
          } catch {
            return reply(400, { error: "Invalid or repeated gallery key" });
          }
          if (revision(updated) !== payload.revision)
            writeCuration(root, updated);
          reply(200, { ...updated, revision: revision(updated) });
        } catch {
          reply(500, { error: "Could not save curation file" });
        } finally {
          rmSync(lock, { force: true });
        }
      });
    },
  };
}
