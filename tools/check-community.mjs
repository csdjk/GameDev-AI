import { appendFileSync, closeSync, copyFileSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const kinds = new Set(['shader', 'vfx', 'tool', 'plugin', 'workflow', 'other']);
const fields = ['title', 'summary', 'usage', 'kind', 'engines', 'tags', 'author', 'license', 'source', 'demo', 'cover'];
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const coverPattern = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]*\.(?:png|jpe?g|webp)$/iu;
const basePath = 'community/cases/';
const html = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const textFor = (value, lang) => typeof value === 'string' ? value : value?.[lang] || value?.en || value?.zh || '';

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function checkKeys(value, allowed, name) {
  requireValue(object(value), name + ' must be an object.');
  for (const key of Object.keys(value)) requireValue(allowed.includes(key), name + ' has unknown field ' + JSON.stringify(key));
}

function checkText(value, max, name) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),
    name + ' must be non-empty text of at most ' + max + ' characters.');
}

function checkLocalized(value, max, name) {
  if (typeof value === 'string') return checkText(value, max, name);
  checkKeys(value, ['en', 'zh'], name);
  requireValue(Object.keys(value).length > 0, name + ' needs English, Chinese, or both.');
  for (const [lang, line] of Object.entries(value)) checkText(line, max, name + '.' + lang);
}

function checkList(value, min, max, name) {
  requireValue(Array.isArray(value) && value.length >= min && value.length <= max, name + ' needs ' + min + '–' + max + ' items.');
  const seen = new Set();
  for (const entry of value) {
    checkText(entry, 48, name);
    const key = entry.trim().toLowerCase();
    requireValue(!seen.has(key), 'Duplicate ' + name + ' entry: ' + JSON.stringify(entry));
    seen.add(key);
  }
}

function checkUrl(value, name) {
  checkText(value, 2048, name);
  let url;
  try { url = new URL(value); } catch { /* Report the field with the invalid URL below. */ }
  requireValue(/^https:\/\//i.test(value) && !/[\s\\\u0000-\u001f]/.test(value) && url?.hostname && !url.username && !url.password,
    name + ' must be an HTTPS URL without credentials or whitespace.');
}

function directory(path) {
  requireValue(lstatSync(path).isDirectory(), 'Expected a regular directory at ' + path);
}

function inspectFiles(dir, manifest, cover) {
  let hasSource = false;
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, file.name);
    if (file.isDirectory()) {
      if (inspectFiles(path, manifest, cover)) hasSource = true;
      continue;
    }
    requireValue(file.isFile(), 'Symlinks and special files cannot be included: ' + path);
    if (path !== manifest && path !== cover && !/^(?:license|licence|copying)(?:\..*)?$/i.test(file.name) &&
      !file.name.startsWith('.') && !/\.(?:png|jpe?g|webp|gif|svg|mp4|mov|webm)$/i.test(file.name) && lstatSync(path).size) hasSource = true;
  }
  return hasSource;
}

function checkCover(path, name) {
  const s = lstatSync(path);
  requireValue(s.isFile() && s.size > 0 && s.size <= 5 * 1024 * 1024, 'Cover must be a regular image of up to 5 MiB.');
  const head = Buffer.alloc(32), tail = Buffer.alloc(12);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, head, 0, head.length, 0);
    readSync(fd, tail, 0, tail.length, Math.max(0, s.size - tail.length));
  } finally { closeSync(fd); }
  const ext = extname(name).toLowerCase();
  const matches = ext === '.png' ? s.size >= 45 && head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      && head.toString('ascii', 12, 16) === 'IHDR' && head.readUInt32BE(16) > 0 && head.readUInt32BE(20) > 0 && tail.toString('ascii', 4, 8) === 'IEND'
    : ext === '.webp' ? s.size >= 26 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP'
      && head.readUInt32LE(4) + 8 <= s.size && ['VP8 ', 'VP8L', 'VP8X'].includes(head.toString('ascii', 12, 16)) && head.readUInt32LE(16) > 0
    : s.size >= 12 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff && tail.includes(Buffer.from([0xff, 0xd9]));
  requireValue(matches, 'Cover content does not match its filename extension.');
}

function readCase(dir, slug) {
  requireValue(slug.length <= 64 && slugPattern.test(slug), 'Use a slug of 1–64 lowercase letters, numbers and internal single hyphens.');
  directory(dir);
  const file = join(dir, 'case.json');
  const stat = lstatSync(file);
  requireValue(stat.isFile() && stat.size <= 65536, 'case.json must be a regular UTF-8 file under 64 KiB.');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)));
  checkKeys(data, fields, 'case.json');
  checkLocalized(data.title, 120, 'title');
  checkLocalized(data.summary, 600, 'summary');
  if (data.usage !== undefined) checkLocalized(data.usage, 6000, 'usage');
  const { kind = 'other', engines = [], tags = [] } = data;
  requireValue(kinds.has(kind), 'kind must be one of ' + [...kinds].join(', '));
  checkList(engines, 0, 8, 'engines');
  checkList(tags, 0, 12, 'tags');
  if (data.author !== undefined) {
    checkKeys(data.author, ['name', 'url'], 'author');
    checkText(data.author.name, 100, 'author.name');
    if (data.author.url !== undefined) checkUrl(data.author.url, 'author.url');
  }
  if (data.license !== undefined) checkText(data.license, 100, 'license');
  if (data.source !== '.') checkUrl(data.source, 'source');
  if (data.demo !== undefined) checkUrl(data.demo, 'demo');
  let cover;
  if (data.cover !== undefined) {
    requireValue(typeof data.cover === 'string' && data.cover.length <= 128 && coverPattern.test(data.cover),
      'cover must be a local PNG, JPEG or WebP filename in the same case folder.');
    cover = join(dir, data.cover);
    checkCover(cover, data.cover);
  }
  const hasSource = inspectFiles(dir, file, cover);
  requireValue(data.source !== '.' || hasSource, 'source "." requires a non-empty project, source file or documentation alongside case.json.');
  requireValue(!hasSource || data.author, 'Cases that include project files must specify author.name.');
  return { ...data, kind, engines, tags };
}

// Git writes -z lists so unusual filenames cannot forge additional affected paths.
function readPaths(file) {
  return file ? readFileSync(file, 'utf8').split('\0').filter(Boolean) : [];
}

function treeURL(repo, sha, slug, cover) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !/^[0-9a-f]{40,64}$/i.test(sha || '')) return undefined;
  return 'https://github.com/' + repo + '/' + (cover ? 'blob' : 'tree') + '/' + sha + '/' + basePath + slug + (cover ? '/' + encodeURIComponent(cover) : '');
}
function link(url, label) {
  return url ? '<a href="' + html(url) + '" rel="noopener noreferrer">' + html(label) + '</a>' : '';
}

function preview(items, args, casesDir) {
  const env = process.env;
  const changed = args.changed ? readPaths(args.changed) : [...items.keys()].map(k => basePath + k + '/case.json');
  const base = new Set(readPaths(args.base));
  const affected = new Set(changed.filter(p => p.startsWith(basePath)).map(p => p.slice(basePath.length).split('/')[0]).filter(s => slugPattern.test(s) && s.length <= 64));
  const repo = env.REVIEW_REPO || env.GITHUB_REPOSITORY;
  const sha = env.REVIEW_SHA || env.GITHUB_SHA;
  const directoryOut = resolve(args.preview);
  mkdirSync(directoryOut, { recursive: true });
  const rows = [], cards = [];
  for (const slug of [...affected].sort()) {
    const item = items.get(slug);
    const status = item ? (base.has(basePath + slug + '/case.json') ? 'Modified / 修改' : 'Added / 新增') : 'Removed / 删除';
    const folder = item ? treeURL(repo, sha, slug) : treeURL(env.GITHUB_REPOSITORY, env.BASE_SHA, slug);
    const subject = link(folder, slug) || html(slug);
    if (!item) {
      rows.push('<tr><td>' + status + '</td><td>' + subject + '</td><td colspan="3"></td></tr>');
      cards.push('<article><p>' + status + '</p><h2>' + subject + '</h2></article>');
      continue;
    }
    const source = item.source === '.' ? folder : item.source;
    const links = [link(source, 'Source / 源码'), link(item.demo, 'Demo / 演示'), item.cover && link(treeURL(repo, sha, slug, item.cover), 'Cover / 封面')].filter(Boolean).join(' · ');
    const author = item.author?.name ?? 'Author not provided / 未提供作者';
    const license = item.license ?? (item.source === '.'
      ? 'Repository MIT (original code) / 本仓库 MIT（原创代码）'
      : 'See upstream project / 见原项目');
    rows.push('<tr><td>' + status + '</td><td>' + subject + '<br>' + html(textFor(item.title, 'zh')) + '</td><td>' + html(author) + '</td><td>' + html(license) + '</td><td>' + links + '</td></tr>');
    let image = '';
    if (item.cover) {
      const name = slug + extname(item.cover).toLowerCase();
      copyFileSync(join(casesDir, slug, item.cover), join(directoryOut, name));
      image = '<img alt="" src="' + html(name) + '">';
    }
    const langs = ['zh', 'en'].filter((lang, i) => i === 0 || ['title','summary','usage'].some(key => textFor(item[key], lang) !== textFor(item[key], 'zh')));
    const details = langs.map(lang => {
      const usage = item.usage ? '<p class="usage">' + html(textFor(item.usage, lang)) + '</p>' : '';
      return '<section lang="' + lang + '"><h2>' + html(textFor(item.title, lang)) + '</h2><p>' + html(textFor(item.summary, lang)) + '</p>' + usage + '</section>';
    }).join('');
    const credits = (link(item.author?.url, author) || html(author)) + ' · ' + html(license);
    cards.push('<article><p>' + status + ' · ' + html(item.kind) + ' · ' + html(slug) + '</p>' + image + details + '<p>' + html([...item.engines,...item.tags].join(' · ')) + '</p><p>' + credits + '</p><p>' + links + '</p></article>');
  }
  const title = 'Community case review / 社区案例审核';
  const count = 'Affected cases / 涉及案例：' + affected.size + ' · Catalog / 目录总数：' + items.size;
  const summaryRows = [];
  let bytes = 0;
  for (const row of rows) {
    bytes += Buffer.byteLength(row);
    if (summaryRows.length >= 75 || bytes > 512 * 1024) break;
    summaryRows.push(row);
  }
  const summary = ['## ' + title, count, '<table><thead><tr><th>Change</th><th>Case</th><th>Author</th><th>License</th><th>Review</th></tr></thead><tbody>' + summaryRows.join('') + '</tbody></table>', 'Download the **community-case-preview** artifact and open index.html for all previews. 下载制品并打开 index.html，可查看全部改动的封面与使用说明。'].join('\n\n');
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary + '\n');
  const style = 'html{color-scheme:dark;background:#111318;color:#eee;font:16px/1.6 system-ui}main{max-width:54rem;margin:auto;padding:2rem 1rem}article{border-top:1px solid #424751;padding:1rem 0}img{display:block;max-width:100%;max-height:22rem}.usage{white-space:pre-wrap}a{color:#a6c8ff}';
  writeFileSync(join(directoryOut, 'index.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' + title + '</title><style>' + style + '</style><main><h1>' + title + '</h1><p>' + count + '</p>' + cards.join('') + '</main></html>');
}

function main() {
  const { values } = parseArgs({ options: { root: { type: 'string' }, changed: { type: 'string' }, base: { type: 'string' }, preview: { type: 'string' } } });
  const community = resolve(values.root || '.', 'community');
  const casesDir = join(community, 'cases');
  for (const path of [community, casesDir]) {
    if (lstatSync(path, { throwIfNoEntry: false })) directory(path);
  }
  const items = new Map();
  const errors = [];
  const slugs = lstatSync(casesDir, { throwIfNoEntry: false }) ? readdirSync(casesDir).sort() : [];
  for (const slug of slugs) {
    try { items.set(slug, readCase(join(casesDir, slug), slug)); }
    catch (error) { errors.push(JSON.stringify(basePath + slug) + ': ' + error.message); }
  }
  if (errors.length) throw new Error(errors.join('\n'));
  if (values.preview) preview(items, values, casesDir);
  console.log('Validated community cases: ' + items.size);
}

try { main(); } catch (error) {
  console.error('Community validation failed:\n' + error.message);
  process.exitCode = 1;
}
