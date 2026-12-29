/** Keep common viewer/navigation state when a standalone preview is retired. */
export function retiredURL(target, source) {
  const current = new URL(source);
  const url = new URL(target, current);
  for (const key of ["lang", "q", "category", "skill", "kind", "group", "shown", "sort", "dir"]) {
    const value = current.searchParams.get(key);
    if (value) url.searchParams.set(key, value);
  }
  for (const tag of current.searchParams.getAll("tag")) url.searchParams.append("tag", tag);
  for (const [key, value] of current.searchParams) {
    if (key.startsWith("studio.")) url.searchParams.set(key, value);
  }
  url.hash = current.hash;
  return url.pathname + url.search + url.hash;
}

export function retiredPage(target, site) {
  const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const literal = JSON.stringify(target).replaceAll("<", "\\u003c");
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>GameDev-AI</title>' +
    '<link rel="canonical" href="' + esc(new URL(target, site).href) + '">' +
    '<script>location.replace((' + retiredURL.toString() + ')(' + literal + ',location.href));</script>' +
    '<noscript><meta http-equiv="refresh" content="0;url=' + esc(target) + '"></noscript>' +
    '</head><body><p>该独立预览已移除。<a href="' + esc(target) + '">查看保留的案例</a></p></body></html>';
}
