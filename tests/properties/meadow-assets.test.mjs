import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { meadowAssets } from "../../tools/meadow-assets.mjs";

function inventory(checkout, remoteAddress = "127.0.0.1", preview = false) {
  let result;
  const plugin = meadowAssets("/");
  const serve = preview ? plugin.configurePreviewServer : plugin.configureServer;
  serve({
    config: { root: join(checkout, "website") },
    middlewares: {
      use(path, handle) {
        assert.equal(path, "/local-meadow");
        handle({ socket: { remoteAddress }, method: "GET", url: "/models.json" }, {
          setHeader() {},
          writeHead(code) { result = code; return this; },
          end(body) { if (body) result = JSON.parse(body); },
        });
      },
    },
  });
  return result;
}

test("Quinn uses one complete local set in the checkout and nested previews", t => {
  const projects = mkdtempSync(join(tmpdir(), "quinn-assets-"));
  t.after(() => rmSync(projects, { recursive: true }));
  const main = join(projects, "media", "gallery");
  const nested = join(main, "Temp", "worktree");
  mkdirSync(join(main, "tools"), { recursive: true });
  writeFileSync(join(main, "tools/meadow-assets.mjs"), "");
  const slot = (root, id) => {
    const dir = join(root, "LearnURP/Assets/CommonRaw/Models/Actor/Textures/Quinn");
    mkdirSync(dir, { recursive: true });
    for (const kind of ["D", "BN", "MSA"]) writeFileSync(join(dir, `T_Quinn_${id}ID_${kind}.png`), "");
  };
  slot(projects, "01");
  slot(main, "02");
  const warn = t.mock.method(console, "warn", () => {});
  assert.equal(inventory(nested).quinn, false);
  assert.match(warn.mock.calls[0].arguments.join(" "), /T_Quinn_01ID_D\.png/);
  slot(projects, "02");
  assert.equal(inventory(main).quinn, true);
  assert.equal(inventory(nested).quinn, true);
  assert.deepEqual(inventory(main, "127.0.0.1", true), { quinn: true, yae: false });
  assert.equal(inventory(main, "192.0.2.1", true), 404);
  assert.equal(inventory(nested, "192.0.2.1"), 404);
  assert.equal(warn.mock.callCount(), 1);
});
