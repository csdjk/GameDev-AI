// Begin the renderer's dependency graph while the details UI is still loading.
const demos = import.meta.glob("../../skills/*/src/index.ts");
export function preparePreviewModules(slug?: string, urp = false) {
  const tasks: Promise<unknown>[] = [
    import("three"),
    import("three/addons/controls/OrbitControls.js"),
    import("./studio"),
    import("../ui/material-textures"),
    import("./post-reference-image"),
    import("./subject-framing"),
  ];
  if (urp) tasks.push(import("../urp/effects"));
  else if (slug) {
    const demo = demos["../../skills/" + slug + "/src/index.ts"];
    if (demo) tasks.push(demo());
  }
  // renderDetail still owns error handling, and imports share the browser module cache.
  for (const task of tasks) void task.catch(() => {});
}
