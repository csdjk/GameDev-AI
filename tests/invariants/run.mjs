import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = fileURLToPath(new URL("./", import.meta.url));
process.chdir(root);
const python =
  process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

function run(program, file) {
  console.log("\n>>> " + file);
  return new Promise((resolve, reject) => {
    const child = spawn(program, [join(dir, file)], {
      stdio: "inherit",
      env: { ...process.env, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
    });
    child.once("error", reject);
    child.once("exit", (code, signal) =>
      code === 0
        ? resolve()
        : reject(new Error(file + " exited with " + (signal ?? code))),
    );
  });
}

const tmp = await mkdtemp(join(tmpdir(), "gamedev-invariant-"));
let server;
try {
  process.env.UNITY_ASSET_PROFILE = "public";
  process.env.VITE_EFFECT_HEAT_URL = "";
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "";
  process.env.EFFECT_HEAT_DB = join(tmp, "heat.sqlite");
  for (const file of ["core.mjs", "catalog.mjs", "state.mjs", "render.mjs"])
    await run(process.execPath, file);
  await run(python, "mathematics.py");
  const outDir = join(tmp, "dist");
  await build({ logLevel: "error", build: { outDir } });
  process.env.INVARIANT_DIST = outDir;
  await run(python, "snapshot.py");
  server = await preview({
    logLevel: "error",
    build: { outDir },
    preview: { host: "127.0.0.1", port: 0, open: false },
  });
  process.env.INVARIANT_BASE_URL =
    "http://127.0.0.1:" + server.httpServer.address().port + "/GameDev-AI/";
  for (const file of [
    "labs_browser.py",
    "catalog_browser.py",
    "state_browser.py",
  ])
    await run(python, file);
} finally {
  try {
    await server?.close();
  } finally {
    await rm(tmp, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 200,
    });
  }
}
