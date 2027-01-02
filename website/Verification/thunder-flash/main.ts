import { count, fps, referenceAt } from "./alignment";

// Only the private Vite page references these local files. The two studio
// takes are rendered by the same gallery camera with lightning on and off.
const clips = import.meta.glob<string>(
  [
    "../../../Verification/thunder-flash/中段斜切/霹雳一闪-分段对照.mp4",
    "../../../Verification/thunder-flash/中段斜切/霹雳一闪-纯动作对照.mp4",
  ],
  { query: "?url", import: "default" },
);
const lifetime = new AbortController();
const { signal } = lifetime;
const events = { signal };
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const loading = el("loading");
const controls = el("controls");
const dispose = () => lifetime.abort();
if (import.meta.hot) import.meta.hot.dispose(dispose);
window.addEventListener(
  "pagehide",
  event => {
    if (!event.persisted) dispose();
  },
  events,
);

function failed(error: unknown) {
  if (signal.aborted) return;
  console.error(error);
  dispose();
  controls.inert = true;
  loading.hidden = false;
  loading.textContent = "无法加载对照画面";
  const retry = document.createElement("button");
  retry.textContent = "重试";
  retry.addEventListener("click", () => location.reload());
  loading.append(retry, document.querySelector(".detail")!.cloneNode(true));
}

async function openClip(name: string, frames: number) {
  const key = Object.keys(clips).find(path => path.endsWith("/" + name));
  if (!key) throw Error("Missing local clip " + name);
  const url = await clips[key]();
  signal.throwIfAborted();
  const video = document.createElement("video");
  video.muted = video.playsInline = true;
  video.preload = "auto";
  signal.addEventListener(
    "abort",
    () => {
      video.removeAttribute("src");
      video.load();
    },
    { once: true },
  );
  await new Promise<void>((resolve, reject) => {
    video.addEventListener("loadeddata", () => resolve(), { signal, once: true });
    video.addEventListener("error", () => reject(video.error), { signal, once: true });
    video.src = url;
  });
  if (video.videoWidth !== 3840 || video.videoHeight !== 1080 || Math.round(video.duration * fps) !== frames)
    throw Error("Unexpected clip length " + name);
  video.addEventListener("error", () => failed(video.error), events);
  return video;
}

function panel(id: string, startX: number) {
  const canvas = el<HTMLCanvasElement>(id);
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  return (picture: VideoFrame, frame: number) => {
    ctx.drawImage(picture, startX, 0, 1920, 1080, 0, 0, canvas.width, canvas.height);
    canvas.dataset.frame = String(frame);
  };
}

function at(video: HTMLVideoElement, frame: number) {
  // Switching back to an idle decoder may require a fresh picture even
  // when currentTime still points at the requested frame. Seek within the
  // frame, never to the boundary of the following one.
  const start = frame / fps;
  const phase = (video.currentTime - start) * fps;
  video.currentTime = start + (phase > 0.25 && phase < 0.5 ? 0.55 : 0.32) / fps;
}

function hashFrame() {
  const text = new URLSearchParams(location.hash.slice(1)).get("frame");
  return text && Number.isFinite(+text) ? Math.min(count - 1, Math.max(0, Math.floor(+text))) : undefined;
}

async function start() {
  const [effects, motion] = await Promise.all([
    openClip("霹雳一闪-分段对照.mp4", count),
    openClip("霹雳一闪-纯动作对照.mp4", count),
  ]);
  if (signal.aborted) return;
  const reference = panel("reference", 0),
    stage = panel("stage", 1920);
  const play = el("play"),
    loop = el("loop"),
    lightning = el("lightning");
  const speed = el<HTMLSelectElement>("speed"),
    timeline = el<HTMLInputElement>("timeline");
  const cuts = Array.from(document.querySelectorAll<HTMLButtonElement>(".cuts button"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  timeline.max = el("last").textContent = String(count - 1);
  let take = effects;
  let position = 0,
    shown = -1,
    request = 0;
  let running = false;
  const sound = el<HTMLButtonElement>("sound");
  let command = 0;
  let pending: { frame: number; since: number } | undefined;

  function sync(n: number, left: number) {
    shown = n;
    timeline.valueAsNumber = n;
    timeline.style.setProperty("--progress", (100 * n) / (count - 1) + "%");
    const label = String(n).padStart(3, "0");
    el("frame").textContent = label;
    el("stage-frame").textContent = "F" + label;
    el("source-frame").textContent = "F" + String(left).padStart(3, "0");
    el("mode").textContent = take === motion ? "纯动作" : "实机";
    cuts.forEach((button, i) => {
      const current =
        n >= Number(button.dataset.frame) && (!cuts[i + 1] || n < Number(cuts[i + 1].dataset.frame));
      button.setAttribute("aria-current", String(current));
    });
    controls.inert = false;
    loading.hidden = true;
  }

  // Each decoded picture contains the source frame and the corresponding
  // studio frame. Only step/scrub seeks. Ordinary playback uses the decoder's
  // own clock, including loop, rate and sound, so the dash isn't skipped.
  function present() {
    if (pending && performance.now() - pending.since > 8000)
      throw Error("Failed to decode comparison frame " + pending.frame);
    if (take.seeking || take.readyState < 2) return;
    const picture = new VideoFrame(take);
    try {
      const n = Math.round((picture.timestamp * fps) / 1e6);
      if (n < 0 || n >= count) throw Error("Unexpected comparison PTS " + picture.timestamp);
      if (pending && pending.frame !== n) return;
      if (pending || n !== shown) {
        const left = referenceAt(n);
        reference(picture, left);
        stage(picture, n);
        sync(n, left);
        position = n;
      }
      if (pending) {
        pending = undefined;
        if (running) resume();
      }
    } finally {
      picture.close();
    }
  }
  function resume() {
    const token = ++command;
    take.loop = loop.ariaPressed === "true";
    take.playbackRate = Number(speed.value);
    void take.play().catch(error => {
      if (token === command && !signal.aborted) failed(error);
    });
  }
  function schedule() {
    if (!request && !document.hidden && (running || pending)) request = requestAnimationFrame(tick);
  }
  function tick() {
    request = 0;
    try {
      present();
      if (running && !pending && take.ended) return seek(count - 1);
      schedule();
    } catch (error) {
      failed(error);
    }
  }
  function seek(n: number, playOn = false) {
    ++command;
    take.pause();
    position = Math.min(count - 1, Math.max(0, Math.floor(n)));
    running = playOn;
    play.classList.toggle("playing", running);
    play.ariaLabel = running ? "暂停" : "播放";
    play.title = play.ariaLabel + "（空格）";
    pending = { frame: position, since: performance.now() };
    at(take, position);
    schedule();
  }
  function syncSound() {
    sound.disabled = take === motion;
    const audible = !effects.muted && take === effects;
    sound.ariaPressed = String(audible);
    sound.title = sound.disabled ? "纯动作无音效" : audible ? "关闭音效" : "开启音效";
    sound.ariaLabel = sound.title;
  }
  sound.addEventListener(
    "click",
    () => {
      effects.muted = !effects.muted;
      syncSound();
    },
    events,
  );
  syncSound();
  speed.addEventListener(
    "change",
    () => {
      take.playbackRate = Number(speed.value);
    },
    events,
  );

  function toggle() {
    const current = running ? shown : position;
    seek(!running && current === count - 1 ? 0 : current, !running);
  }
  play.addEventListener("click", toggle, events);
  el("prev").addEventListener("click", () => seek((running ? shown : position) - 1), events);
  el("next").addEventListener("click", () => seek((running ? shown : position) + 1), events);
  timeline.addEventListener(
    "pointerdown",
    () => {
      if (running) seek(shown);
    },
    events,
  );
  timeline.addEventListener("input", () => seek(timeline.valueAsNumber), events);
  for (const button of cuts) button.addEventListener("click", () => seek(Number(button.dataset.frame)), events);
  loop.addEventListener(
    "click",
    () => {
      const on = loop.ariaPressed !== "true";
      loop.ariaPressed = String(on);
      take.loop = on;
      loop.title = on ? "关闭循环" : "开启循环";
    },
    events,
  );
  lightning.addEventListener(
    "click",
    () => {
      ++command;
      take.pause();
      take = take === effects ? motion : effects;
      syncSound();
      lightning.ariaPressed = String(take === effects);
      lightning.title = take === effects ? "关闭雷电，单看动作" : "显示雷电";
      seek(running ? shown : position, running);
    },
    events,
  );
  window.addEventListener(
    "keydown",
    event => {
      if (
        shown < 0 ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.target === speed
      )
        return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        seek((running ? shown : position) + (event.key === "ArrowLeft" ? -1 : 1));
      } else if (event.code === "Space" && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) toggle();
      }
    },
    events,
  );
  window.addEventListener(
    "hashchange",
    () => {
      const next = hashFrame();
      if (next !== undefined) seek(next);
    },
    events,
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        ++command;
        take.pause();
        cancelAnimationFrame(request);
        request = 0;
      } else {
        if (pending) pending.since = performance.now();
        else if (running) resume();
        schedule();
      }
    },
    events,
  );
  reduced.addEventListener(
    "change",
    () => {
      if (reduced.matches) seek(Math.max(0, shown));
    },
    events,
  );
  signal.addEventListener("abort", () => cancelAnimationFrame(request), { once: true });
  const initial = hashFrame();
  seek(initial ?? (reduced.matches ? 62 : 0), initial === undefined && !reduced.matches);
}

void start().catch(failed);
