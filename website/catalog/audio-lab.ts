import type { Language } from "../language";
import "./audio-lab.css";

const modes = {
  "stereo-panning": {
    min: -100,
    max: 100,
    initial: -40,
    label: ["Source position", "声源位置"],
  },
  "distance-attenuation": {
    min: 1,
    max: 12,
    initial: 3,
    label: ["Distance", "声源距离"],
  },
  "sound-occlusion": {
    min: 0,
    max: 100,
    initial: 50,
    label: ["Obstruction", "遮挡程度"],
  },
  reverberation: {
    min: 0,
    max: 100,
    initial: 40,
    label: ["Reverb mix", "混响比例"],
  },
} as const;
type Mode = keyof typeof modes;
const cutoffAt = (v: number) => 16000 * Math.pow(400 / 16000, v / 100);

function roomImpulse(context: AudioContext) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.ceil(rate * 1.15), rate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let seed = channel + 175;
    for (let i = Math.round(rate * 0.023); i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = ((2 * seed) / 4294967296 - 1) * Math.exp((-6 * i) / rate);
    }
  }
  return buffer;
}

export function mountAudioLab(host: HTMLElement, slug: string, lang: Language) {
  const mode = slug as Mode;
  const config = modes[mode];
  if (!config) throw new Error("Unknown audio demonstration " + slug);
  const tr = (en: string, zh: string) => (lang === "zh" ? zh : en);
  host.classList.add("audio-lab", "hit-comparison");
  host.innerHTML = `<div class="hit-heading"><h2>${tr("Listen and compare", "试听对比")}</h2><button class="share" type="button" aria-pressed="false"></button></div>
    <canvas width="800" height="220" aria-hidden="true"></canvas>
    <label class="hit-timeline"><span>${tr(config.label[0], config.label[1])}</span><input type="range" min="${config.min}" max="${config.max}" value="${config.initial}"><output></output></label>
    <p class="audio-reading" role="status"></p>`;
  const button = host.querySelector("button")!;
  const slider = host.querySelector("input")!;
  const canvas = host.querySelector("canvas")!;
  const pen = canvas.getContext("2d");
  const reading = host.querySelector<HTMLElement>(".audio-reading")!;
  let context: AudioContext | undefined;
  let nodes:
    | {
        pan: StereoPannerNode;
        level: GainNode;
        filter: BiquadFilterNode;
        dry: GainNode;
        wet?: GainNode;
      }
    | undefined;
  let timer = 0;

  function paint() {
    const value = slider.valueAsNumber;
    const fraction = value / 100;
    const angle = ((fraction + 1) * Math.PI) / 4;
    const left = Math.cos(angle),
      right = Math.sin(angle);
    const cutoff = cutoffAt(value);
    const field = mode === "distance-attenuation" ? `${value} m` : `${value}%`;
    host.querySelector("output")!.textContent = field;
    slider.setAttribute("aria-valuetext", field);
    const decibels = (-20 * Math.log10(Math.max(1, value))).toFixed(1);
    reading.textContent =
      mode === "stereo-panning"
        ? tr(
            `Left channel ${Math.round(left * 100)}% · Right channel ${Math.round(right * 100)}%`,
            `左声道 ${Math.round(left * 100)}% · 右声道 ${Math.round(right * 100)}%`,
          )
        : mode === "distance-attenuation"
          ? tr(
              `Direct level at the listener: ${decibels} dB relative to 1 m`,
              `与 1 米处相比，直达声电平为 ${decibels} dB`,
            )
          : mode === "sound-occlusion"
            ? tr(
                `Low-pass cutoff: ${Math.round(cutoff)} Hz`,
                `低通滤波截止频率为 ${Math.round(cutoff)} Hz`,
              )
            : tr(
                `Direct ${100 - value}% · Room ${value}%`,
                `直达声 ${100 - value}% · 空间声 ${value}%`,
              );
    if (context && nodes) {
      const now = context.currentTime;
      nodes.pan.pan.setTargetAtTime(
        mode === "stereo-panning" ? fraction : 0,
        now,
        0.012,
      );
      nodes.level.gain.setTargetAtTime(
        mode === "distance-attenuation"
          ? 1 / value
          : mode === "sound-occlusion"
            ? 1 - 0.45 * fraction
            : 1,
        now,
        0.012,
      );
      nodes.filter.frequency.setTargetAtTime(
        mode === "sound-occlusion" ? cutoff : context.sampleRate / 2,
        now,
        0.012,
      );
      nodes.dry.gain.setTargetAtTime(
        mode === "reverberation" ? 1 - fraction : 1,
        now,
        0.012,
      );
      nodes.wet?.gain.setTargetAtTime(fraction, now, 0.012);
    }
    if (!pen) return;
    const w = canvas.width,
      h = canvas.height,
      pad = 36;
    pen.fillStyle = "#102027";
    pen.fillRect(0, 0, w, h);
    pen.strokeStyle = "#28414b";
    pen.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      pen.beginPath();
      pen.moveTo((w * i) / 8, pad);
      pen.lineTo((w * i) / 8, h - pad);
      pen.stroke();
    }
    pen.fillStyle = "#cce0e6";
    pen.font = "18px system-ui";
    if (mode === "stereo-panning") {
      for (const [row, amplitude] of [left, right].entries()) {
        const y = 59 + 78 * row;
        pen.fillStyle = "#d2e8ee";
        pen.fillText(row ? "R" : "L", pad, y + 20);
        pen.fillStyle = "#263e48";
        pen.fillRect(76, y, w - 112, 23);
        pen.fillStyle = row ? "#7bbaf6" : "#8eddd0";
        pen.fillRect(76, y, (w - 112) * amplitude, 23);
      }
      return;
    }
    const baseline = h - 44;
    const xAt = (n: number) => pad + n * (w - 2 * pad);
    const yAt = (n: number) => baseline - n * (baseline - pad);
    const axis =
      mode === "sound-occlusion"
        ? ["100 Hz", "16 kHz"]
        : mode === "distance-attenuation"
          ? ["1 m", "12 m"]
          : ["0 s", "1.15 s"];
    pen.textAlign = "left";
    pen.fillText(axis[0], pad, h - 14);
    pen.textAlign = "right";
    pen.fillText(axis[1], w - pad, h - 14);
    pen.textAlign = "left";
    pen.strokeStyle = "#8eddd0";
    pen.lineWidth = 3;
    pen.beginPath();
    for (let x = 0; x <= w - 2 * pad; x++) {
      const n = x / (w - 2 * pad);
      const a =
        mode === "distance-attenuation"
          ? 1 / (1 + n * 11)
          : mode === "sound-occlusion"
            ? (1 - 0.45 * fraction) /
              Math.sqrt(1 + Math.pow((100 * Math.pow(160, n)) / cutoff, 4))
            : n < 0.02
              ? 1 - fraction
              : fraction * Math.exp(-6 * (n - 0.02));
      if (x === 0) pen.moveTo(xAt(n), yAt(a));
      else pen.lineTo(xAt(n), yAt(a));
    }
    pen.stroke();
    if (mode === "distance-attenuation") {
      pen.fillStyle = "#d5f1a7";
      pen.beginPath();
      pen.arc(xAt((value - 1) / 11), yAt(1 / value), 7, 0, Math.PI * 2);
      pen.fill();
    }
  }
  function syncButton() {
    button.textContent = context
      ? tr("Stop sound", "停止试听")
      : tr("Play sound", "开始试听");
    button.setAttribute("aria-pressed", String(!!context));
  }
  function stop() {
    window.clearInterval(timer);
    const previous = context;
    context = undefined;
    nodes = undefined;
    if (previous && previous.state !== "closed")
      void previous.close().catch(() => {});
    syncButton();
  }
  async function toggle() {
    if (context) {
      stop();
      return;
    }
    let opening: AudioContext | undefined;
    try {
      const ac = (opening = new AudioContext());
      context = ac;
      syncButton();
      await ac.resume();
      if (context !== ac) return;
      const filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = -3;
      const pan = ac.createStereoPanner(),
        level = ac.createGain(),
        dry = ac.createGain();
      filter.connect(pan).connect(level).connect(dry).connect(ac.destination);
      let wet: GainNode | undefined;
      if (mode === "reverberation") {
        const room = ac.createConvolver();
        room.buffer = roomImpulse(ac);
        wet = ac.createGain();
        level.connect(room).connect(wet).connect(ac.destination);
      }
      nodes = { pan, level, filter, dry, wet };
      paint();
      const pulse = () => {
        const tone = ac.createOscillator(),
          envelope = ac.createGain(),
          start = ac.currentTime + 0.025;
        tone.type = "sawtooth";
        tone.frequency.value = 294;
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.exponentialRampToValueAtTime(0.11, start + 0.009);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
        tone.connect(envelope).connect(filter);
        tone.start(start);
        tone.stop(start + 0.2);
        tone.onended = () => {
          tone.disconnect();
          envelope.disconnect();
        };
      };
      pulse();
      timer = window.setInterval(pulse, 1450);
    } catch {
      if (opening && context !== opening) return;
      stop();
      reading.textContent = tr(
        "Audio playback is unavailable. You can still adjust the diagram.",
        "当前无法播放声音，仍可拖动滑块观察图示。",
      );
    }
  }
  slider.addEventListener("input", paint);
  button.addEventListener("click", toggle);
  const visibility = () => {
    if (document.hidden) stop();
  };
  document.addEventListener("visibilitychange", visibility);
  syncButton();
  paint();
  return () => {
    stop();
    slider.removeEventListener("input", paint);
    button.removeEventListener("click", toggle);
    document.removeEventListener("visibilitychange", visibility);
  };
}
