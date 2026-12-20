import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
process.chdir(root);
const mode = process.argv[2] ?? 'all';
if (!['all','unit','browser','editor'].includes(mode)) throw new Error('Expected all, unit, browser or editor');
const seed = process.env.PROPERTY_SEED ?? '20261209';
if (!/^\d+$/.test(seed) || Number(seed) > 0xffffffff) throw new Error('Expected a uint32 PROPERTY_SEED');
// Use the isolated heat API even when website/.env.local points at production.
process.env.VITE_SUPABASE_URL = '';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = '';
process.env.VITE_EFFECT_HEAT_URL = '';
const shard = process.env.PROPERTY_SHARD ?? '1/1';
if (!/^[1-9]\d*\/[1-9]\d*$/.test(shard)) throw new Error('Expected PROPERTY_SHARD=index/count');
const [index, count] = shard.split('/').map(Number);
const files = (await readdir(here)).sort();
// Start the long software-rendered walks first, on separate workers.
const browserFiles = files.filter(name => name.endsWith('_browser.py'))
  .sort((a, b) => Number(b.endsWith('_roam_browser.py')) - Number(a.endsWith('_roam_browser.py')));
if (index > count || count > browserFiles.length) throw new Error('Invalid PROPERTY_SHARD: ' + shard);
const env = { ...process.env, PROPERTY_SEED: seed, PYTHONUTF8: '1', PYTHONUNBUFFERED: '1' };
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
console.log('PROPERTY_SEED=' + seed);

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(args.join(' ') + ' exited with ' + (signal ?? code) + ' (PROPERTY_SEED=' + seed + ')'));
    });
  });
}

async function browserProperties() {
  const { build, preview } = await import('vite');
  const folder = await mkdtemp(join(tmpdir(), 'gamedev-properties-'));
  process.env.UNITY_ASSET_PROFILE = 'public';
  process.env.EFFECT_HEAT_DB = join(folder, 'heat.sqlite');
  let server;
  try {
    if (!env.PROPERTY_BASE_URL) {
      const outDir = join(folder, 'dist');
      await build({ logLevel: 'warn', build: { outDir } });
      server = await preview({ logLevel: 'warn', build: { outDir },
        preview: { host: '127.0.0.1', port: 0, open: false } });
      env.PROPERTY_BASE_URL = 'http://127.0.0.1:' + server.httpServer.address().port + '/GameDev-AI/';
    }
    console.log('Browser properties on ' + env.PROPERTY_BASE_URL);
    const failures = [];
    for (const file of browserFiles.filter((_, i) => i % count === index - 1)) {
      console.log('Running ' + file);
      try { await run(python, [join(here,file)]); }
      catch (error) { failures.push(error); }
    }
    if (failures.length) throw new AggregateError(failures, 'Browser regressions on shard ' + shard);
  } finally {
    try { await server?.close(); }
    finally { await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); }
  }
}

async function editorProperties() {
  // The production build sets NODE_ENV for Vite. Start this gate in a fresh dev process.
  process.env.NODE_ENV = 'development';
  const { createServer } = await import('vite');
  const folder = await mkdtemp(join(tmpdir(), 'gamedev-editor-properties-'));
  process.env.UNITY_ASSET_PROFILE = 'public';
  process.env.EFFECT_HEAT_DB = join(folder, 'heat.sqlite');
  let editor;
  try {
    // The editor is only available in dev. Its tests intercept writes with an in-memory revision ledger.
    editor = await createServer({ logLevel: 'error', cacheDir: join(folder, 'vite-cache'),
      server: { host: '127.0.0.1', port: 0, open: false, hmr: false, watch: null },
      plugins: [{ name: 'read-only-property-server', enforce: 'pre', configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
          res.statusCode = 405;
          res.end();
        });
      } }],
    });
    await editor.listen();
    env.PROPERTY_BASE_URL = 'http://127.0.0.1:' + editor.httpServer.address().port + '/GameDev-AI/';
    await run(python, [join(here, 'catalog_browser.py'), '--admin-only']);
  } finally {
    try { await editor?.close(); }
    finally { await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); }
  }
}

if (mode === 'unit' || mode === 'all') {
  await run(process.execPath, ['--test', ...files.filter(n => n.endsWith('.test.mjs')).map(n=>join(here,n))]);
  await run(python, ['-m', 'unittest', 'discover', '-s', here, '-p', 'test_*.py','-v']);
}
if (mode === 'browser' || mode === 'all') {
  await browserProperties();
  if (index === 1) await run(process.execPath, [fileURLToPath(import.meta.url), 'editor']);
}
if (mode === 'editor') await editorProperties();
