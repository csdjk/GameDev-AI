import { beats, eventTime, type Contacts } from "../skills/ink-slash/src";
export function cues(hits: Contacts) {
  return beats.flatMap((b, i) => {
    const at = eventTime(i, hits);
    const list = [{ at: at - b.lead, hit: false, i }];
    if (hits[i]) list.push({ at, hit: true, i });
    if (i === 2) {
      list.unshift(
        { at: at - 1.35, hit: false, i: 0 },
        { at: at - 0.59, hit: false, i: 1 },
      );
    }
    return list;
  });
}
export function synth(
  ctx: BaseAudioContext,
  out: AudioNode,
  at: number,
  hit: boolean,
  i: number,
) {
  const heavy = i === 2,
    length = hit ? (heavy ? 0.52 : 0.25) : 0.22;
  const noise = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * length),
      ctx.sampleRate,
    ),
    data = noise.getChannelData(0);
  for (let n = 0; n < data.length; n++) data[n] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = noise;
  filter.type = hit ? "lowpass" : "bandpass";
  filter.frequency.setValueAtTime(hit ? 5400 : 480, at);
  filter.frequency.exponentialRampToValueAtTime(
    hit ? 180 : 3600,
    at + length * 0.76,
  );
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(
    hit ? 0.5 : 0.24,
    at + (hit ? 0.004 : 0.105),
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at);
  if (hit) {
    const bass = ctx.createOscillator(),
      body = ctx.createGain();
    bass.frequency.setValueAtTime(heavy ? 158 : 220, at);
    bass.frequency.exponentialRampToValueAtTime(
      heavy ? 39 : 65,
      at + length * 0.46,
    );
    body.gain.setValueAtTime(0, at);
    body.gain.linearRampToValueAtTime(heavy ? 0.68 : 0.39, at + 0.006);
    body.gain.exponentialRampToValueAtTime(0.0001, at + length);
    bass.connect(body).connect(out);
    bass.start(at);
    bass.stop(at + length);
    if (heavy) {
      const echo = ctx.createOscillator(),
        tail = ctx.createGain();
      const release = at + beats[2].hold;
      echo.frequency.setValueAtTime(86, release);
      echo.frequency.exponentialRampToValueAtTime(35, release + 0.33);
      tail.gain.setValueAtTime(0, release);
      tail.gain.linearRampToValueAtTime(0.32, release + 0.012);
      tail.gain.exponentialRampToValueAtTime(0.0001, release + 0.46);
      echo.connect(tail).connect(out);
      echo.start(release);
      echo.stop(release + 0.46);
    }
  }
}
export function audio() {
  const Context = window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let available = typeof Context === "function";
  let ctx: AudioContext | undefined,
    master: GainNode | undefined,
    muted = false;
  function unlock() {
    if (!available) return;
    if (!ctx) {
      try {
        ctx = new Context();
      } catch {
        // Embedded and audio-less browsers can still play the visual demo.
        available = false;
        return;
      }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  }
  return {
    unlock,
    get available() { return available; },
    play(hit: boolean, i: number) {
      if (ctx && master && !muted) synth(ctx, master, ctx.currentTime, hit, i);
    },
    get muted() {
      return muted;
    },
    set muted(v: boolean) {
      muted = v;
      if (master) master.gain.value = v ? 0 : 1;
    },
    dispose() {
      void ctx?.close();
    },
  };
}
