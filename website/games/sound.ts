const strokes = {
  press: { rate: 1, gain: 1 },
  peel: { rate: 1.22, gain: 1.26 },
  lay: { rate: 0.84, gain: 0.94 },
};
type Stroke = keyof typeof strokes;
type Sound = Stroke | "vent" | "settle" | "snap";

// Filter the noise twice to keep the fine ridges of a fingertip soft.
// These mono textures are baked once, never in the drag loop.
function texture(ctx: AudioContext, kind: Sound) {
  const rate = 24000,
    seconds = kind in strokes ? 1.45 : 0.15;
  const buffer = ctx.createBuffer(1, Math.round(seconds * rate), rate);
  const samples = buffer.getChannelData(0);
  let grain = 0,
    body = 0,
    bass = 0,
    phase = 0,
    pressure = 0;
  for (let i = 0; i < samples.length; ++i) {
    const t = i / rate;
    grain += 0.55 * (Math.random() * 2 - 1 - grain);
    body += 0.24 * (grain - body);
    bass += 0.057 * (body - bass);
    const seam = Math.min(1, i / 36, (samples.length - 1 - i) / 36);
    if (kind === "press") {
      pressure += 0.004 * (Math.random() - 0.5 - pressure);
      samples[i] = (body - bass * 0.75) * (0.8 + pressure * 9) * seam;
    } else if (kind === "peel") {
      // Small patches release asynchronously along the separating edge.
      if (Math.random() * rate < 135) pressure = 0.2 + 0.8 * Math.random() ** 2;
      pressure *= 0.966;
      samples[i] = ((grain - body) * (0.2 + pressure) + (body - bass) * (0.48 + pressure)) * seam;
    } else if (kind === "lay") {
      // Soft, continuous air flow ahead of the advancing contact line.
      pressure += 0.002 * (Math.random() - 0.5 - pressure);
      samples[i] = (0.38 * body + 0.84 * bass) * (1 + pressure * 8) * seam;
    } else if (kind === "snap") {
      const contact = Math.exp(-t * 132);
      phase += ((2 * Math.PI) / rate) * (315 + 285 * contact);
      samples[i] = (body + 0.52 * Math.sin(phase)) * contact * seam;
    } else if (kind === "vent") {
      // Elastic pressure drop plus a short, diffuse puff of air.
      const recoil = Math.exp(-t * 68);
      phase += ((2 * Math.PI) / rate) * (145 + 275 * recoil);
      samples[i] = (body + 0.51 * Math.sin(phase) * recoil) * Math.exp(-t * 42) * seam;
    } else {
      // The last pocket leaves only a soft contact sound as the film settles.
      samples[i] = (body + bass) * Math.min(1, t * 135) * Math.exp(-t * 37) * seam;
    }
  }
  return buffer;
}

function fade(param: AudioParam, now: number, value: number, duration = 0.009) {
  const current = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(current, now);
  param.linearRampToValueAtTime(value, now + duration);
}

type Friction = {
  kind: Stroke;
  source: AudioBufferSourceNode;
  gain: GainNode;
  until: number;
};

export class FilmSound {
  private ctx?: AudioContext;
  private output?: GainNode;
  private readonly clips = new Map<Sound, AudioBuffer>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private stroke?: Friction;
  private enabled = true;
  private disposed = false;
  private nextVent = 0;
  private nextSnap = 0;
  private nextFinish = 0;
  private readonly Context =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  available = typeof this.Context === "function";

  constructor() {
    document.addEventListener("visibilitychange", this.sync);
    window.addEventListener("blur", this.sync);
    window.addEventListener("focus", this.sync);
  }

  private get audible() {
    return this.available && this.enabled && !this.disposed && !document.hidden && document.hasFocus();
  }

  private sync = () => {
    if (!this.ctx || !this.output) return;
    const now = this.ctx.currentTime;
    fade(this.output.gain, now, this.audible ? 1 : 0);
    if (!this.audible) {
      this.stroke = undefined;
      for (const source of this.voices) source.stop(now + 0.012);
    }
  };

  enable(on: boolean) {
    this.enabled = on;
    this.sync();
  }

  unlock() {
    if (!this.audible) return;
    if (!this.ctx) {
      try {
        this.ctx = new this.Context();
        this.output = this.ctx.createGain();
        this.output.connect(this.ctx.destination);
      } catch (error) {
        this.available = false;
        console.warn("Film audio unavailable", error);
        return;
      }
    }
    if (this.ctx.state !== "running") {
      void this.ctx.resume().catch((error) => {
        if (!this.disposed) console.warn("Film audio could not resume", error);
      });
    }
  }

  private voice(kind: Sound) {
    const ctx = this.ctx!;
    let buffer = this.clips.get(kind);
    if (!buffer) this.clips.set(kind, (buffer = texture(ctx, kind)));
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(this.output!);
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect();
      gain.disconnect();
      if (this.stroke?.source === source) this.stroke = undefined;
    };
    return { source, gain };
  }

  drag(speed: number, kind: Stroke = "press") {
    if (!this.ctx || !this.audible || !(speed > 0.008)) return;
    const now = this.ctx.currentTime;
    if (!this.stroke || this.stroke.kind !== kind || this.stroke.until <= now) {
      this.stop();
      const { source, gain } = this.voice(kind);
      source.loop = true;
      gain.gain.value = 0;
      source.start(now, Math.random());
      this.stroke = { kind, source, gain, until: now };
    }
    const { source, gain } = this.stroke;
    const pressure = Math.sqrt(Math.min(1, speed / 3.5));
    const profile = strokes[kind];
    source.playbackRate.setTargetAtTime((0.53 + 0.48 * pressure) * profile.rate, now, 0.022);
    const volume = (0.012 + 0.083 * pressure) * profile.gain;
    fade(gain.gain, now, volume);
    // Each move extends the same loop. Holding still needs no timer or frame.
    gain.gain.setValueAtTime(volume, now + 0.034);
    gain.gain.linearRampToValueAtTime(0, now + 0.08);
    this.stroke.until = now + 0.085;
    source.stop(this.stroke.until);
  }

  stop() {
    if (!this.stroke || !this.ctx) return;
    const { source, gain, until } = this.stroke;
    const now = this.ctx.currentTime;
    this.stroke = undefined;
    if (until <= now) return;
    fade(gain.gain, now, 0, 0.016);
    source.stop(now + 0.02);
  }

  snap() {
    if (!this.ctx || !this.audible) return;
    const now = this.ctx.currentTime;
    if (now < this.nextSnap) return;
    this.nextSnap = now + 0.12;
    const { source, gain } = this.voice("snap");
    gain.gain.value = 0.145;
    source.start();
  }

  vent(amount: number) {
    if (!this.ctx || !this.audible || !(amount > 0)) return;
    const now = this.ctx.currentTime;
    if (now < this.nextVent) return;
    this.nextVent = now + 0.05;
    const size = Math.min(1, Math.sqrt(amount / 0.012));
    const { source, gain } = this.voice("vent");
    gain.gain.value = 0.085 + 0.155 * size;
    source.playbackRate.value = 1.31 - size * 0.58 + Math.random() * 0.08;
    source.start();
  }

  complete() {
    this.stop();
    if (!this.ctx || !this.audible) return;
    const now = this.ctx.currentTime;
    if (now < this.nextFinish) return;
    this.nextFinish = now + 0.25;
    const { source, gain } = this.voice("settle");
    gain.gain.value = 0.14;
    source.start(Math.max(now, this.nextVent));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener("visibilitychange", this.sync);
    window.removeEventListener("blur", this.sync);
    window.removeEventListener("focus", this.sync);
    this.sync();
    this.clips.clear();
    const ctx = this.ctx;
    if (ctx)
      window.setTimeout(() => {
        if (ctx.state !== "closed")
          void ctx.close().catch((error) => console.warn("Film audio close failed", error));
      }, 24);
  }
}
