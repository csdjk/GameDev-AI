import { setIconAction } from "./action-icons";

// The attack and optional target layer share one clock. Hiding the target
// fades only its layer, without retriggering the sword or shifting its phase.
export function createAttackSound(url: string, targetUrl?: string) {
  let context: AudioContext | undefined;
  let buffers: AudioBuffer[] | undefined;
  let pending: Promise<AudioBuffer[]> | undefined;
  let enabled = false;
  let generation = 0;
  let active: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  let targetOn = true;
  let start = 0,
    offset = 0,
    speed = 1;
  const controller = new AbortController();

  function stop() {
    if (!active.length || !context) return;
    const now = context.currentTime;
    for (const { source, gain } of active) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.003);
      source.stop(now + 0.018);
    }
    active = [];
  }

  function sync(time: number, playing: boolean, rate: number, target = true) {
    if (!playing || !enabled || !buffers || !context || context.state !== "running") {
      stop();
      return;
    }
    const ctx = context;
    const now = ctx.currentTime;
    const duration = buffers[0].duration;
    const phase = time % duration;
    const level = 0.62;
    if (active[1] && target !== targetOn) {
      const gain = active[1].gain.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(target ? level : 0, now, 0.003);
    }
    targetOn = target;
    if (active.length && speed === rate) {
      const delta = Math.abs(((offset + (now - start) * rate) % duration) - phase);
      // Use circular distance so wrapping to frame zero does not retrigger the cue.
      if (Math.min(delta, duration - delta) < Math.max(0.045, 0.055 * rate)) return;
    }
    stop();
    active = buffers.map((buffer, i) => {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(i === 0 || targetOn ? level : 0, now + 0.008);
      source.connect(gain).connect(ctx.destination);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };
      source.start(now, phase);
      return { source, gain };
    });
    offset = phase;
    start = now;
    speed = rate;
  }

  async function enable() {
    const { signal } = controller;
    signal.throwIfAborted();
    const id = ++generation;
    const ctx = (context ??= new AudioContext({ latencyHint: "interactive" }));
    const resume = ctx.resume();
    const decode = async (path: string) => {
      const response = await fetch(path, { signal });
      if (!response.ok) throw Error("Attack audio HTTP " + response.status);
      return ctx.decodeAudioData(await response.arrayBuffer());
    };
    const loading = pending ??= Promise.all((targetUrl ? [url, targetUrl] : [url]).map(decode))
      .then(tracks => {
        if (tracks[1] && tracks[1].duration !== tracks[0].duration) throw Error("Attack layers have different durations");
        return tracks;
      });
    const [decoded] = await Promise.all([loading, resume]).catch(error => {
      if (pending === loading) pending = undefined;
      throw error;
    });
    if (id !== generation) return;
    buffers = decoded;
    enabled = true;
  }
  function mute() {
    generation++;
    enabled = false;
    stop();
  }
  return {
    enable,
    sync,
    stop,
    mute,
    select(track: string) {
      if (track === url) return false;
      mute();
      url = track;
      buffers = pending = undefined;
      return true;
    },
    dispose() {
      mute();
      controller.abort();
      if (context) void context.close().catch(error => console.warn("Attack audio close", error));
      buffers = pending = undefined;
    },
  };
}

export function mountAttackSound(canvas: HTMLCanvasElement, t: (en: string, zh: string) => string, url: string, targetUrl?: string) {
  const sound = createAttackSound(url, targetUrl);
  const events = new AbortController();
  const { signal } = events;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "strike-sound";
  let wanted: boolean | undefined;
  let visible = true;
  let request = 0;
  function label(failed = false) {
    const text = failed
      ? t("Retry sound", "重试加载音效")
      : wanted
        ? t("Mute effects", "关闭音效")
        : t("Enable effects audio", "开启音效");
    setIconAction(button, wanted ? "sound" : "muted", text);
    button.setAttribute("aria-pressed", String(!!wanted));
  }
  function toggle(on: boolean) {
    wanted = on;
    const id = ++request;
    label();
    if (!on) {
      sound.mute();
      return;
    }
    void sound.enable().catch(error => {
      if (signal.aborted || request !== id) return;
      console.error("Attack audio unavailable", error);
      wanted = false;
      label(true);
    });
  }
  label();
  button.addEventListener("click", () => toggle(!wanted), { signal });
  const suspended = () => document.hidden || document.documentElement.dataset.previewSuspended === "true";
  const suspend = () => {
    if (suspended()) sound.stop();
  };
  document.addEventListener("visibilitychange", suspend, { signal });
  document.addEventListener("gallerypreviewvisibility", suspend, { signal });
  window.addEventListener("pagehide", sound.stop, { signal });
  canvas.addEventListener("webglcontextlost", sound.stop, { signal });
  const observer = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (!visible) sound.stop();
  });
  observer.observe(canvas);
  return {
    button,
    select(track: string) {
      if (sound.select(track) && wanted) toggle(true);
    },
    // Initial autoplay stays quiet. Explicit play/replay unlocks the context
    // once, and the user's choice of mute takes priority thereafter.
    onPlay() {
      sound.stop();
      if (wanted === undefined) toggle(true);
    },
    sync(time: number, running: boolean, rate: number, target = true) {
      sound.sync(time, running && visible && !suspended(), rate, target);
    },
    stop: sound.stop,
    dispose() {
      events.abort();
      observer.disconnect();
      button.remove();
      sound.dispose();
    },
  };
}
