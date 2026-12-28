import type { words } from "./words";
import { maxAlignment, maxBubbles, type Film } from "./film";

type Copy = ReturnType<typeof words>;
const drawings = {
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6M18.5 5.5a9 9 0 0 1 0 13"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5"/>',
  expand: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
  shrink: '<path d="M8 4v5H3m18 0h-5V4M3 15h5v5m8 0v-5h5"/>',
  wallpaper:
    '<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 4-4 3 3 5-6 5 6"/>',
  swipe: '<path d="m15 5 5 5-5 5m5-5H9m-6 6 3-3m0 6 3-3"/>',
  align: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 12h8m-4-4v8"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  rotate: '<path d="M4 10a8 8 0 0 1 14-3l2 3m0-6v6h-6M20 14a8 8 0 0 1-14 3l-2-3m0 6v-6h6"/>',
  lift: '<path d="M18 12V5l-3 3m3-3 3 3M4 4h7M4 4v16h10m4-6-6 6v-4a2 2 0 0 1 2-2z"/>',
  again: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>',
};
function icon(id: keyof typeof drawings) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">${drawings[id]}</svg>`;
}

export const controls = `
  <div class="stage">
    <div class="rotate" role="slider" tabindex="0" aria-valuemin="-4.5" aria-valuemax="4.5" hidden>
      ${icon("rotate")}
    </div>
  </div>
  <div class="caption">
    <h1></h1>
    <div class="guidance">
      <p class="hint" role="status">${icon("swipe")}${icon("align")}<span></span></p>
      <div class="actions">
        <button class="lift" data-key="lift" hidden>${icon("lift")}<span></span></button>
        <button class="primary" data-key="apply" hidden>${icon("check")}<span></span></button>
        <button class="primary" data-key="finish" hidden>${icon("check")}<span></span></button>
      </div>
    </div>
    <div class="finish" hidden>
      <div class="score" role="status">
        <div class="score-name"></div>
        <strong></strong>
        <div class="breakdown">
          <span class="alignment"></span><b></b>
          <span class="bubbles"></span><b></b>
        </div>
      </div>
      <button class="resume" data-key="resume"></button>
      <div class="choices">
        <button class="lift" data-key="lift">${icon("lift")}<span></span></button>
        <button class="primary again" data-key="again">${icon("again")}<span></span></button>
      </div>
    </div>
  </div>
  <div class="tools">
    <button data-key="wallpaper">${icon("wallpaper")}</button>
    <button data-key="sound"></button>
    <button data-key="expand"></button>
  </div>`;

export function updateGrip(grip: HTMLElement, film: Film) {
  grip.style.transform = `translate(-50%, -50%) translate(calc(var(--unit) * ${film.offset.x}),calc(var(--unit) * ${film.offset.y})) rotate(${film.angle}rad) translateY(calc(var(--unit) * .79))`;
  grip.setAttribute("aria-valuenow", String(((-film.angle * 180) / Math.PI).toFixed(2)));
}

export function guide(main: HTMLElement, film: Film, t: Copy) {
  const { step, canLift, result } = film;
  const hint = step === "press" ? t.hint : t[step];
  main.dataset.step = step;
  const label = main.querySelector<HTMLElement>(".hint span")!;
  if (label.textContent !== hint) label.textContent = hint;
  const grip = main.querySelector<HTMLElement>(".rotate")!;
  grip.hidden = step !== "align";
  if (!grip.hidden) updateGrip(grip, film);
  main.querySelector<HTMLElement>(".guidance")!.hidden = !!result;
  main.querySelector<HTMLButtonElement>(".actions .lift")!.hidden = !canLift;
  main.querySelector<HTMLButtonElement>('[data-key="apply"]')!.hidden = step !== "align";
  main.querySelector<HTMLButtonElement>('[data-key="finish"]')!.hidden = step !== "press";
  const card = main.querySelector<HTMLElement>(".finish")!;
  card.hidden = !result;
  if (result) {
    card.querySelector("strong")!.textContent = result.total + "%";
    card.querySelector(".alignment + b")!.textContent = result.alignment + " / " + maxAlignment;
    card.querySelector(".bubbles + b")!.textContent = result.bubbles + " / " + maxBubbles;
    card.querySelector<HTMLButtonElement>(".resume")!.hidden = film.clear;
  }
  main
    .querySelector("canvas")!
    .setAttribute("aria-label", t.title + " · " + (result ? t.perfection + " " + result.total + "%" : hint));
}

export function labelControls(main: HTMLElement, t: Copy, audible: boolean, available: boolean) {
  const expanded = main.classList.contains("focused");
  main.querySelector("h1")!.textContent = t.title;
  main.querySelector(".rotate")!.setAttribute("aria-label", t.rotate);
  for (const key of ["apply", "finish", "lift", "again"] as const) {
    main.querySelectorAll(`[data-key="${key}"] span`).forEach((span) => {
      span.textContent = key === "again" ? t.replay : t[key];
    });
  }
  main.querySelector(".score-name")!.textContent = t.perfection;
  main.querySelector(".alignment")!.textContent = t.alignment;
  main.querySelector(".bubbles")!.textContent = t.bubbles;
  main.querySelector(".resume")!.textContent = t.resume;
  for (const key of ["wallpaper", "sound", "expand"] as const) {
    const button = main.querySelector<HTMLButtonElement>(`[data-key="${key}"]`)!;
    button.title = key === "expand" && expanded ? t.shrink : t[key];
    button.setAttribute("aria-label", button.title);
    if (key === "sound") {
      button.disabled = !available;
      button.setAttribute("aria-pressed", String(audible));
      button.innerHTML = icon(audible ? "sound" : "mute");
    } else if (key === "expand") {
      button.setAttribute("aria-pressed", String(expanded));
      button.innerHTML = icon(expanded ? "shrink" : "expand");
    }
  }
}
