import { htmlLanguage, loadLocale, localLanguage } from "../language";
import { siteHeader } from "../ui/navigation";
import { uiMotionEnabled } from "../ui/preferences";
import { bindSubjectDrag } from "../rendering/subject-drag";
import { Film, H, clamp } from "./film";
import { FilmSound } from "./sound";
import { createStudio } from "./studio";
import { controls, guide, labelControls, updateGrip } from "./view";
import { words } from "./words";
import "./game.css";

const app = document.querySelector<HTMLElement>("#app")!;
let t = words(localLanguage());
document.title = t.title + " · GameDev-AI";
app.innerHTML =
  siteHeader("games", localLanguage()) +
  `<main class="workshop" id="main-content" tabindex="-1">
    ${controls}
  </main>`;
const main = app.querySelector<HTMLElement>("main")!;

function failure(reason: unknown) {
  console.error("Screen protector game", reason);
  main.classList.remove("focused");
  app.querySelector<HTMLElement>(".gd-header")!.inert = false;
  main.innerHTML = `<div role="alert" class="load-error"><p>${t.error}</p><button>${t.retry}</button></div>`;
  main.querySelector("button")!.onclick = () => location.reload();
}

function play() {
  const stage = main.querySelector<HTMLElement>(".stage")!;
  const grip = stage.querySelector<HTMLElement>(".rotate")!;
  const done = main.querySelector<HTMLElement>(".finish")!;
  const studio = createStudio(stage);
  const { canvas, lease } = studio;
  const { signal } = lease;
  const sound = new FilmSound();
  const vent = (amount: number) => sound.vent(amount);
  lease.defer(() => sound.dispose());
  let film = new Film();
  let motion = uiMotionEnabled();
  let audible = sound.available;
  let nextClock = 0;
  let rotating = false;
  let prevTime = 0,
    speed = 0;
  function label() {
    labelControls(main, t, audible, sound.available);
    guide(main, film, t);
  }
  function update() {
    if (film.result && done.hidden) sound.complete();
    guide(main, film, t);
    main.classList.toggle("started", !film.showHint);
  }

  function end(cancelled: boolean) {
    if (!film.finger) return;
    sound.stop();
    film.end(cancelled);
    update();
  }

  // Keep a fast canvas stroke out of the browser's fling recognizer. Otherwise
  // the first tap on Replay can be consumed as a request to stop scrolling.
  stage.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false, signal });

  // Release focus from a toolbar button before capturing the stroke.
  stage.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      rotating = grip.contains(e.target as Node);
      (rotating ? grip : main).focus({ preventScroll: true });
    },
    { capture: true, signal },
  );
  stage.addEventListener(
    "pointermove",
    (e) => {
      if (!motion || !e.isPrimary) return;
      const rect = canvas.getBoundingClientRect();
      studio.aim(e.clientX - rect.left - rect.width * 0.5, e.clientY - rect.top - rect.height * 0.5);
    },
    { capture: true, signal },
  );
  stage.addEventListener("pointerleave", () => studio.aim(0, 0), { signal });

  lease.defer(
    bindSubjectDrag(stage, {
      hit: (cursor) => film.accepts(studio.toPhone(cursor)),
      begin: (cursor) => {
        sound.unlock();
        if (!sound.available && audible) {
          audible = false;
          label();
        }
        prevTime = performance.now();
        speed = 0;
        film.begin(studio.toPhone(cursor), rotating);
        if (main.dataset.step !== film.step) update();
      },
      move: (cursor) => {
        const stroke = film.move(studio.toPhone(cursor));
        if (!stroke) return;
        if (film.step !== "press") return;
        const now = performance.now();
        const velocity = clamp((stroke.distance * 1000) / Math.max(now - prevTime, 4), 0, 7);
        speed = speed ? 0.54 * speed + 0.46 * velocity : velocity;
        prevTime = now;
        sound.drag(speed);
        if (stroke.vented) vent(stroke.vented);
        if (!main.classList.contains("started")) update();
      },
      end,
    }),
  );

  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) end(true);
      else nextClock = 0;
    },
    { signal },
  );
  document.addEventListener(
    "ui-motion-change",
    () => {
      motion = uiMotionEnabled();
      if (!motion) studio.aim(0, 0);
    },
    { signal },
  );

  function focusMode() {
    end(true);
    app.querySelector<HTMLElement>(".gd-header")!.inert = main.classList.toggle("focused");
    label();
  }
  window.addEventListener(
    "keydown",
    (event) => {
      if (
        film.step === "align" &&
        (event.target === grip || event.target === main) &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        const x = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
        const y = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
        if (x || y) {
          event.preventDefault();
          if (event.target === grip) film.nudge(0, 0, ((y - x) * Math.PI) / 1800);
          else film.nudge(x * 0.002, y * 0.002, 0);
          return;
        }
      }
      if (event.key === "Escape" && !event.defaultPrevented && !event.repeat && main.classList.contains("focused"))
        focusMode();
    },
    { signal },
  );
  main.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element).closest("button");
      switch (button?.dataset.key) {
        case "apply":
          if (film.step !== "align" || film.finger) return;
          sound.unlock();
          film.apply();
          sound.snap();
          main.focus({ preventScroll: true });
          update();
          break;
        case "finish":
          film.finish();
          update();
          break;
        case "resume":
          film.resume();
          main.focus({ preventScroll: true });
          update();
          break;
        case "lift":
          sound.unlock();
          film.lift();
          main.focus({ preventScroll: true });
          update();
          break;
        case "again":
          if (!film.result) return;
          film = new Film();
          main.focus({ preventScroll: true });
          update();
          break;
        case "expand":
          focusMode();
          break;
        case "wallpaper":
          studio.wallpaper();
          break;
        case "sound":
          audible = !audible;
          sound.enable(audible);
          sound.unlock();
          audible = audible && sound.available;
          label();
          break;
      }
    },
    { signal },
  );

  let languageChange = 0;
  document.addEventListener(
    "beforelanguagechange",
    (event) => {
      event.preventDefault();
      const { locale, url } = event.detail;
      const order = ++languageChange;
      void loadLocale(locale).then(() => {
        if (order !== languageChange || signal.aborted) return;
        end(true);
        url.searchParams.set("lang", locale);
        history.replaceState(history.state, "", url);
        document.documentElement.lang = htmlLanguage(locale);
        document.documentElement.dataset.locale = locale;
        t = words(locale);
        document.title = t.title + " · GameDev-AI";
        app.querySelector(".gd-header")!.outerHTML = siteHeader("games", localLanguage());
        label();
        nextClock = 0;
      });
    },
    { signal },
  );

  label();
  update();
  lease.startFrames((now, elapsed) => {
    try {
      const dt = Math.min(elapsed, 0.066);
      const { step, travel } = film;
      const changed = film.tick(dt, vent, motion);
      if (changed && step !== "press" && step !== "align" && dt > 0) {
        const distance = (step === film.step ? film.travel : H) - travel;
        if (distance > 0) sound.drag(distance / dt, step === "lay" ? "lay" : "peel");
      }
      if (changed && (step !== film.step || film.clear)) update();
      else if (changed && film.step === "align") updateGrip(grip, film);
      const clock = now >= nextClock;
      if (clock) nextClock = now + 1000;
      studio.draw(film, dt, changed, clock, motion);
    } catch (err) {
      lease.dispose();
      failure(err);
    }
  });
  window.addEventListener(
    "pagehide",
    (e) => {
      end(true);
      if (!e.persisted) lease.dispose();
    },
    { signal },
  );
}

try {
  play();
} catch (err) {
  failure(err);
}
