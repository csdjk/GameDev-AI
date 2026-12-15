// Run on the live gallery detail route with ?capture=1, once previewReady is true.
// The caller must use a WebGPU-capable browser on localhost or HTTPS.
export async function verifyBackends() {
  const canvas = document.querySelector("#demo-canvas");
  const capture = window.__atlasCapture;
  if (!capture || document.documentElement.dataset.previewReady !== "true")
    throw Error("Wait for the gallery capture route to finish loading");
  const { width, height } = canvas;
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  async function frame(time, values = {}) {
    await capture(time, values);
    ctx.drawImage(canvas, 0, 0);
    return ctx.getImageData(0, 0, width, height).data;
  }
  function similarity(a, b) {
    let difference = 0;
    for (let i = 0; i < a.length; i++) difference += Math.abs(a[i] - b[i]);
    return 1 - difference / (255 * a.length);
  }
  function restoredFrame(a, b) {
    // Multisample resolves can round a few edge channels differently, even
    // on consecutive unmodified frames. Keep the AA-off run bit-exact.
    if (new URLSearchParams(location.search).get("studio.aa") === "0")
      return similarity(a, b) === 1;
    let changes = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (Math.abs(a[i] - b[i]) > 1 || ++changes > a.length * 0.001) return false;
    }
    return true;
  }
  const times = [0.45, 0.63, 1.15, 2.43, 3.5, 7.91, 8.56, 8.79, 9.14, 9.57];
  const results = [];
  const steady = await frame(3.5, { backend: "webgl2", quality: "high" });
  try {
    for (const [key, value, reset, t] of [
      ["quality", "low", "high", 3.5],
      ["size", 2, 1, 3.5],
      ["jetIntensity", 0, 1, 3.5],
      ["warpStrength", 0, 0.95, 3.5],
      ["finaleIntensity", 0, 1, 9.14],
    ]) {
      const initial = await frame(t);
      const changed = await frame(t, { [key]: value });
      const restored = await frame(t, { [key]: reset });
      if (similarity(initial, changed) === 1 || !restoredFrame(initial, restored))
        throw Error(key + " must change the frame and restore the original view");
    }
    const reference = [];
    for (const time of times) reference.push(await frame(time));
    await capture(3.5, { backend: "webgpu" });
    const start = performance.now();
    while (canvas.dataset.blackHoleBackend === "webgl2" && performance.now() - start < 15000)
      await new Promise(resolve => setTimeout(resolve, 40));
    for (const [i, time] of times.entries()) {
      const score = similarity(reference[i], await frame(time));
      if (canvas.dataset.blackHoleBackend !== "webgpu")
        throw Error("WebGPU was unavailable or lost during rendering");
      if (score < 0.98) throw Error("WebGPU mismatch at " + time + "s: " + score);
      results.push({ time, score });
    }
  } finally {
    await capture(3.5, { backend: "webgl2" });
  }
  if (!restoredFrame(steady, await frame(3.5)))
    throw Error("The WebGL2 frame changed after switching backends");
  return { width, height, results };
}
