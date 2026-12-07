import { scene } from "./scene";
import { presets, type Settings } from "../skills/ink-slash/src";
export function start() {
  const el = (id: string) => document.getElementById(id)!,
    demo = scene(document.querySelector("canvas")!),
    settings = demo.fx.settings;
  const aside = document.querySelector("aside")!;
  function togglePanel(open: boolean) {
    aside.hidden = !open;
    el("tune").setAttribute("aria-expanded", String(open));
  }
  el("tune").onclick = () => togglePanel(Boolean(aside.hidden));
  function clean(on: boolean) {
    togglePanel(false);
    document.body.classList.toggle("clean", on);
    el("clean").dataset.t = on ? "Exit|退出" : "Clean view|纯净展示";
    el("clean").textContent =
      el("clean").dataset.t!.split("|")[
        document.documentElement.lang === "en" ? 0 : 1
      ];
    if (on) window.scrollTo(0, 0);
  }
  el("clean").onclick = () => clean(!document.body.classList.contains("clean"));
  el("play").onclick = () => demo.play();
  function sync() {
    for (const key of ["auto", "slow"] as const)
      el(key).setAttribute("aria-pressed", String(demo[key]));
  }
  el("auto").onclick = () => {
    demo.auto = !demo.auto;
    sync();
  };
  el("slow").onclick = () => {
    demo.slow = !demo.slow;
    sync();
  };
  sync();
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") clean(false);
    if (
      e.code === "Space" &&
      !(e.target instanceof HTMLInputElement) &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      if (!e.repeat) demo.play(0);
    }
  });
  const fields: [keyof Settings, string, number?, number?, number?][] = [
    ["radius", "Reach|范围", 1, 3.4, 0.05],
    ["speed", "Speed|速度", 0.4, 2, 0.01],
    ["color", "Ink|墨色"],
    ["dry", "Dry brush|飞白", 0, 1, 0.01],
    ["count", "Splatter|溅墨", 0, 180, 1],
  ];
  for (const [key, label, min, max, step] of fields) {
    const row = document.createElement("label"),
      name = document.createElement("span"),
      input = document.createElement("input");
    name.dataset.t = label;
    input.id = key;
    input.type = key === "color" ? "color" : "range";
    if (min !== undefined) Object.assign(input, { min, max, step });
    input.oninput = () => {
      if (key === "color") settings.color = input.value;
      else settings[key] = input.valueAsNumber;
      mark("");
      if (demo.fx.time > 1) demo.play();
    };
    row.append(name, input);
    el("fields").append(row);
  }
  function mark(id: string) {
    for (const child of el("presets").children)
      child.setAttribute("aria-pressed", String(child.id === id));
  }
  for (const key of Object.keys(presets) as (keyof typeof presets)[]) {
    const b = document.createElement("button");
    b.id = key + "Preset";
    b.dataset.t = { ink: "Ink|浓墨", dry: "Dry|飞白", red: "Vermilion|朱砂" }[
      key
    ];
    b.onclick = () => {
      Object.assign(settings, presets[key]);
      for (const [k] of fields)
        (el(k) as HTMLInputElement).value = String(settings[k]);
      mark(b.id);
      demo.play();
    };
    el("presets").append(b);
  }
  el("inkPreset").click();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) demo.step(0.48);
  let last = performance.now(),
    frame = 0;
  function tick(now: number) {
    demo.step(Math.min(0.05, (now - last) / 1000));
    last = now;
    frame = requestAnimationFrame(tick);
  }
  if (
    import.meta.env.DEV &&
    new URLSearchParams(location.search).has("capture")
  )
    Object.assign(window, { demo });
  else frame = requestAnimationFrame(tick);
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) {
      cancelAnimationFrame(frame);
      demo.dispose();
    }
  });
}
