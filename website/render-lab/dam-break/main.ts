import {
  Box3,
  OrthographicCamera,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { closeDevice, openDevice } from "../../rendering/backend";
import { createTank, count, step } from "./gpu";
import markup from "./panel.html?raw";
import "./style.css";

const id = <T extends HTMLElement = HTMLElement>(name: string) =>
  document.getElementById(name) as T;
const angle = Math.PI / 180;
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const modes = ["free", "pin", "ghost", "compare"] as const;
type Mode = (typeof modes)[number];
const knobs = [
  ["mass", "箱子质量", 1400, 8200, 100, 3600],
  ["gravity", "重力", 36, 102, 1, 75],
  ["absorption", "水色深浅", 0.25, 2.2, 0.05, 1],
  ["foam", "泡沫与飞沫", 0, 2, 0.05, 1],
  ["shine", "水面反光", 0, 1.8, 0.05, 1],
] as const;

export async function startDamBreak() {
  document.title = "溃坝实验 · GameDev-AI";
  document.body.innerHTML = markup;
  const mount = id("flume"),
    msg = id("message"),
    tray = document.querySelector<HTMLElement>(".tank .tray")!;
  const url = new URL(location.href);
  const read = (key: string, lo: number, hi: number, initial: number) => {
    const raw = url.searchParams.get(key);
    return raw && Number.isFinite(Number(raw))
      ? clamp(Number(raw), lo, hi)
      : initial;
  };
  const marks = new Float32Array(32);
  const settings: Record<string, number> = {};
  const abort = new AbortController();
  const opts = { signal: abort.signal };
  let active = true,
    failed = false,
    frameId = 0;
  const cleanup: Array<() => void> = [];
  function dispose() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frameId);
    abort.abort();
    for (const free of cleanup.reverse()) free();
  }
  window.addEventListener(
    "pagehide",
    (e) => {
      if (!e.persisted) dispose();
    },
    opts,
  );
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  const fail = (reason: unknown) => {
    if (!active || failed) return;
    failed = true;
    console.error("Dam break", reason);
    dispose();
    tray.hidden = true;
    msg.hidden = false;
    msg.textContent = "当前设备无法运行 WebGPU 实验。请检查硬件加速后重试。";
    const retry = document.createElement("button");
    retry.textContent = "重新加载";
    retry.onclick = () => location.reload();
    msg.append(retry);
  };
  try {
    const init = performance.now();
    const device = await openDevice("C", false);
    if (!active) {
      await closeDevice(device);
      return;
    }
    cleanup.push(() => void closeDevice(device).catch(console.error));
    if (device.route !== "C") throw Error("WebGPU required");
    const renderer = device.renderer;
    renderer.onDeviceLost = fail;
    renderer.onError = fail;
    const canvas = renderer.domElement;
    canvas.dataset.rendererRoute = device.route;
    canvas.setAttribute(
      "aria-label",
      "溃坝水槽，拖动橙箱，点击水面造浪，拖动空处转动镜头",
    );
    mount.append(canvas);
    let boxX = -6,
      boxV = 0,
      tick = 0,
      gpuMs = 0,
      lastGpu = 0,
      frameMs = 0,
      completed = 0;
    const history: {
      tick: number;
      ms: number;
      cpu: number;
      steps: number;
      gpu: number | null;
      clock: number;
      x: number;
    }[] = [];
    const tank = await createTank(
      renderer,
      (j, ms, x, speed) => {
        boxX = x;
        boxV = speed;
        if (ms !== null) {
          lastGpu = ms;
          gpuMs = gpuMs ? gpuMs * 0.9 + ms * 0.1 : ms;
        }
        const line = history[j % 2048];
        if (line?.tick === j) line.gpu = ms;
        completed = j;
      },
      fail,
    );
    if (!active) {
      tank.dispose();
      return;
    }
    cleanup.push(() => tank.dispose());
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 360);
    const eye = new Vector3(),
      forward = new Vector3(),
      right = new Vector3(),
      up = new Vector3();
    const ray = new Raycaster(),
      ndc = new Vector2(),
      point = new Vector3();

    const hit = new Box3(new Vector3(), new Vector3());
    let width = 0,
      height = 0,
      zScale = 1,
      yaw = 16,
      pitch = 36,
      view = 0;
    let mode: Mode =
      modes.find((m) => m === url.searchParams.get("mode")) ?? "free";
    const dual = () => mode === "compare";
    const stacked = () => dual() && width / height < 1.27;
    const aspect = () => width / height;
    const panelRatio = () => aspect() * (dual() ? (stacked() ? 2 : 0.5) : 1);
    const duet = document.querySelector<HTMLElement>(".duet")!;
    const focus = new Vector3();
    const recenter = () => {
      if (aspect() < 0.95) {
        yaw = 78;
        pitch = 62;
      } else {
        yaw = 16;
        pitch = 36;
      }
      view = 0;
      zScale = 1;
    };
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio);
      width = Math.max(1, Math.round(mount.clientWidth * dpr));
      height = Math.max(1, Math.round(mount.clientHeight * dpr));
      duet.hidden = !dual();
      duet.classList.toggle("stacked", stacked());
      tank.resize(width, height, dual());
      const two = mode === "ghost" || dual();
      id("size").textContent =
        width +
        " × " +
        height +
        "　·　" +
        (two ? "2 × " : "") +
        count.toLocaleString("en-US") +
        " 粒子";
    };
    const basis = () => {
      const a = yaw * angle,
        b = pitch * angle;
      eye.set(
        -Math.sin(a) * Math.cos(b),
        Math.sin(b),
        Math.cos(a) * Math.cos(b),
      );
      const top = !dual() && aspect() < 0.95;
      const ratio = panelRatio();
      focus.set(
        dual() ? 6 + Math.max(0, boxX - 40) * 0.85 : 0,
        top ? -5 : 3,
        dual() && stacked() ? 1 : 0,
      );
      const visible = Math.max(179, ratio * (view === 1 ? 77 : 86));
      const w =
        (dual()
          ? Math.max(103, ratio * 87)
          : top
            ? Math.max(104, aspect() * (mount.clientHeight < 670 ? 263 : 239))
            : visible) / zScale;
      camera.left = -w / 2;
      camera.right = w / 2;
      camera.bottom = -w / (2 * ratio);
      camera.top = -camera.bottom;
      camera.position.copy(focus).addScaledVector(eye, 170);
      camera.lookAt(focus);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      if (top) {
        const shift =
          (-Math.min(32, mount.clientHeight * 0.05) * w) / mount.clientWidth;
        focus.addScaledVector(up, shift);
        camera.position.addScaledVector(up, shift);
        camera.updateMatrixWorld();
      }
      right.toArray(marks, 0);
      marks[3] = width / w / (dual() && !stacked() ? 2 : 1);
      up.toArray(marks, 4);
      forward.toArray(marks, 8);
      focus.toArray(marks, 12);
    };
    resize();
    recenter();
    if (dual()) {
      view = 1;
      yaw = 0;
      pitch = 89.99;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let playing = !reduced.matches;
    let last = 0,
      logical = 0,
      pending = 0,
      release = 0,
      seed = true,
      dirty = true;
    let speed = read("speed", 0.25, 1, 1),
      startX = read("x", -27, 56, -6),
      goal = startX,
      dragging = false;

    const marker = id<HTMLInputElement>("origin"),
      loop = id<HTMLInputElement>("loop");
    marker.checked = url.searchParams.get("origin") !== "0";
    loop.checked = url.searchParams.get("loop") !== "0";
    const syncURL = () => {
      url.searchParams.set("mode", mode);
      url.searchParams.set("speed", String(speed));
      url.searchParams.set("origin", marker.checked ? "1" : "0");
      url.searchParams.set("loop", loop.checked ? "1" : "0");
      for (const [key, , , , , initial] of knobs) {
        if (settings[key] === initial) url.searchParams.delete(key);
        else url.searchParams.set(key, String(settings[key]));
      }
      window.history.replaceState(null, "", url);
    };
    function sync() {
      dirty = true;
      const pause = id("pause");
      pause.setAttribute("aria-label", playing ? "暂停" : "继续");
      pause.innerHTML = playing
        ? '<svg viewBox="0 0 24 24"><path d="M8 5v14m8-14v14" stroke-width="4"/></svg>'
        : '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 4l14 8-14 8z"/></svg>';
      id("speed").textContent = speed + "×";
      id("view").querySelector("span")!.textContent = ["俯视", "侧视", "斜视"][
        view
      ];
      document
        .querySelectorAll<HTMLButtonElement>("[data-mode]")
        .forEach((b) =>
          b.setAttribute("aria-pressed", String(mode === b.dataset.mode)),
        );
      id("guide").textContent = dual()
        ? "两边共用同一条箱子轨迹，留意黄框里的水"
        : mode === "ghost"
          ? "黄框仍然挡水　·　切回双向耦合，观察水路变化"
          : mode === "pin"
            ? "橙箱已锁定　·　拖动箱子可重新定位"
            : "拖动橙箱改变水路　·　点水面造浪　·　拖动空处转动视角";
      if (!playing) {
        id("fps").textContent = "—";
        id("gpu").textContent = "—";
      }
      if (dual() && view === 1)
        id("guide").textContent = "俯视切片　·　箱子同轨移动，留意黄框里的水";
    }
    function restart(run = true) {
      boxX = goal = startX;
      boxV = 0;
      seed = true;
      pending = logical = 0;
      release = 0.32;
      dragging = false;
      marks[22] = 0;
      last = 0;
      playing = run;
      sync();
    }
    function pause() {
      playing = !playing;
      last = 0;
      sync();
    }
    const changeView = () => {
      view = (view + 1) % 3;
      if (view === 0) {
        if (dual()) {
          yaw = 16;
          pitch = 36;
          zScale = 1;
        } else recenter();
      } else {
        yaw = !dual() && aspect() < 0.95 ? 90 : 0;
        pitch = view === 1 ? 89.99 : 16;
        zScale = 1;
      }
      sync();
    };
    reduced.addEventListener(
      "change",
      (e) => {
        if (e.matches && playing) pause();
      },
      opts,
    );
    const params = id("params");
    for (const [key, label, min, max, increment, initial] of knobs) {
      settings[key] = read(key, min, max, initial);
      const l = document.createElement("label");
      l.className = "param";
      l.innerHTML =
        "<span>" +
        label +
        '<output></output></span><input type="range" aria-label="' +
        label +
        '">';
      const el = l.querySelector("input")!;
      el.min = String(min);
      el.max = String(max);
      el.step = String(increment);
      el.value = String(settings[key]);
      el.id = key;
      function render() {
        settings[key] = el.valueAsNumber;
        l.querySelector("output")!.value = el.value;
        dirty = true;
      }
      render();
      el.oninput = render;
      el.onchange = syncURL;
      params.append(l);
    }
    id("defaults").onclick = () => {
      for (const [key, , , , , initial] of knobs) {
        const slider = id<HTMLInputElement>(key);
        slider.value = String(initial);
        slider.dispatchEvent(new Event("input"));
      }
      mode = "free";
      speed = 1;
      loop.checked = marker.checked = true;
      startX = -6;
      url.searchParams.delete("x");
      resize();
      recenter();
      syncURL();
      restart();
    };
    document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(
      (b) =>
        (b.onclick = () => {
          const next = b.dataset.mode as Mode;
          if (mode === next) return;
          const wasDual = dual();
          mode = next;
          resize();
          if (wasDual !== dual()) {
            recenter();
            if (dual()) {
              view = 1;
              yaw = 0;
              pitch = 89.99;
            }
          }
          syncURL();
          restart();
        }),
    );
    marker.onchange = loop.onchange = () => {
      dirty = true;
      syncURL();
    };
    id("pause").onclick = pause;
    id("reset").onclick = () => restart();
    id("view").onclick = changeView;
    id("speed").onclick = () => {
      speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
      syncURL();
      sync();
    };
    function panel(open: boolean) {
      id("options").hidden = !open;
      id("settings").setAttribute("aria-expanded", String(open));
    }
    id("settings").onclick = () => panel(!!id("options").hidden);

    function cast(e: PointerEvent) {
      const r = canvas.getBoundingClientRect();
      let u = (e.clientX - r.left) / r.width,
        v = (e.clientY - r.top) / r.height;
      if (dual()) {
        if (stacked()) v = (v * 2) % 1;
        else u = (u * 2) % 1;
      }
      ndc.set(2 * u - 1, 1 - 2 * v);
      ray.setFromCamera(ndc, camera);
    }
    let pointer = -1,
      px = 0,
      py = 0,
      total = 0,
      offset = 0;
    const grip = new Plane(new Vector3(0, 1, 0), 0);
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (pointer !== -1) return;
        panel(false);
        cast(e);
        hit.min.set(boxX - 8, 0, -10);
        hit.max.set(boxX + 8, 20, 10);
        dragging = !!ray.ray.intersectBox(hit, point);
        if (dragging) {
          grip.constant = -point.y;
          offset = boxX - point.x;
          goal = boxX;
        }
        pointer = e.pointerId;
        px = e.clientX;
        py = e.clientY;
        total = 0;
        canvas.setPointerCapture(pointer);
      },
      opts,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== pointer) return;
        const dx = e.clientX - px,
          dy = e.clientY - py;
        total += Math.hypot(dx, dy);
        px = e.clientX;
        py = e.clientY;
        if (dragging) {
          cast(e);
          if (ray.ray.intersectPlane(grip, point))
            goal = clamp(point.x + offset, -64, 66);
          if (total > 2) {
            release = 0;
            if (!playing) pause();
          }
        } else {
          yaw -= dx * 0.28;
          pitch = clamp(pitch + dy * 0.24, 13, 89.99);
          view = 0;
          id("view").querySelector("span")!.textContent = "俯视";
          if (dual())
            id("guide").textContent = "两边共用同一条箱子轨迹，留意黄框里的水";
        }
        dirty = true;
      },
      opts,
    );
    function finish(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      if (!dragging && total < 5 && e.type === "pointerup") {
        cast(e);
        marks[20] = ndc.x * camera.right;
        marks[21] = ndc.y * camera.top;
        marks[22] = 37;
        release = 0;
        if (!playing) pause();
      }
      dragging = false;
      pointer = -1;
    }
    for (const name of [
      "pointerup",
      "lostpointercapture",
      "pointercancel",
    ] as const)
      canvas.addEventListener(name, finish, opts);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        zScale = clamp(zScale * Math.exp(-e.deltaY * 0.001), 0.65, 2.5);
        dirty = true;
      },
      { ...opts, passive: false },
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "Escape") panel(false);
        if (e.target instanceof HTMLInputElement) return;
        if (
          e.code === "Space" &&
          e.target instanceof HTMLButtonElement &&
          e.target.matches(":focus-visible")
        )
          return;
        if (e.code === "Space") {
          e.preventDefault();
          pause();
        }
        if (e.code === "KeyR") restart();
      },
      opts,
    );
    const observer = new ResizeObserver(() => {
      const wasPortrait = aspect() < 0.95;
      resize();
      if (!dual() && wasPortrait !== aspect() < 0.95) recenter();
      dirty = true;
    });
    cleanup.push(() => observer.disconnect());
    observer.observe(mount);
    document.addEventListener(
      "visibilitychange",
      () => {
        last = 0;
        dirty = true;
      },
      opts,
    );
    let labelTime = 0,
      firstMs = 0;
    function animate(now: number) {
      if (!active || failed) return;
      frameId = requestAnimationFrame(animate);
      if (document.hidden || (!playing && !dirty)) return;
      const cpuStart = performance.now();
      const elapsed = last ? now - last : 0;
      last = now;
      if (playing && elapsed > 0)
        frameMs = frameMs ? frameMs * 0.92 + 0.08 * elapsed : elapsed;
      if (playing && loop.checked && logical >= 5.2 && !dragging) {
        boxX = goal = startX;
        boxV = 0;
        pending = logical = 0;
        seed = true;
        release = 0.32;
      }
      if (playing) {
        const dt = Math.min(0.05, elapsed / 1000);
        if (release > 0) release = Math.max(0, release - dt);
        else pending += dt * speed;
      }
      const steps = Math.min(6, Math.floor(pending / step));
      logical += steps * step;
      pending -= steps * step;
      basis();
      marks[7] = clamp(pending / step, 0, 1);
      marks[11] = settings.absorption;
      marks[15] = settings.shine;
      marks[16] = width;
      marks[17] = height;
      marks[18] = settings.foam;
      marks[19] = 0;
      marks[23] = Math.max(0, logical - step + pending);
      marks[24] = mode === "pin" ? 1 : 0;
      marks[25] = mode === "ghost" ? 0 : 1;
      marks[26] = goal;
      marks[27] = dragging ? 1 : 0;
      marks[28] = settings.mass;
      marks[29] = settings.gravity;
      marks[30] = startX;
      marks[31] = marker.checked ? 1 : 0;
      try {
        tank.draw(++tick, marks, seed, steps);
      } catch (e) {
        fail(e);
        return;
      }
      if (!firstMs) firstMs = performance.now() - init;
      history[tick % 2048] = {
        tick,
        ms: elapsed,
        cpu: performance.now() - cpuStart,
        steps,
        gpu: null,
        clock: logical,
        x: boxX,
      };
      if (steps) marks[22] = 0;
      dirty = seed = false;
      if (playing && now - labelTime > 300 && frameMs > 0) {
        labelTime = now;
        id("fps").textContent = String(Math.round(1000 / frameMs));
        id("gpu").textContent = gpuMs > 0 ? gpuMs.toFixed(1) : "—";
      }
    }

    Object.assign(window, {
      damLab: {
        get info() {
          return {
            tick,
            completed,
            firstMs,
            width,
            height,
            mode,
            playing,
            logical,
            speed,
            boxX,
            boxV,
            yaw,
            pitch,
            dragging,
            goal,
            frameMs,
            lastGpu,
            seed,
            backend: canvas.dataset.rendererRoute,
            vendor: tank.vendor,
            adapter: tank.adapter,
            timed: tank.timed,
            compileMs: tank.compileMs,
            resources: tank.resources(),
            count,
            visibility: document.visibilityState,
          };
        },
        samples: () =>
          history
            .slice()
            .filter(Boolean)
            .sort((a, b) => a.tick - b.tick),
        restart,
        pause,
        dispose,
      },
    });
    if (failed) return;
    tray.hidden = false;
    msg.hidden = true;
    restart(playing);
    frameId = requestAnimationFrame(animate);
  } catch (error) {
    fail(error);
  }
}
