interface Actions {
  seek(frame: number): void;
  play(playing: boolean): void;
  speed(rate: number): void;
  water(on: boolean): void;
  reset(): void;
  closeup(near: boolean): void;
}

export function createControls(actions: Actions) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const play = document.querySelector<HTMLButtonElement>("#play")!;
  const timeline = document.querySelector<HTMLInputElement>("#timeline")!;
  const frameLabel = document.querySelector<HTMLElement>("#frame")!;
  const speed = document.querySelector<HTMLSelectElement>("#speed")!;
  const water = document.querySelector<HTMLButtonElement>("#water")!;
  const near = document.querySelector<HTMLButtonElement>("#closeup")!;
  const cuts = Array.from(document.querySelectorAll<HTMLButtonElement>(".cuts button"));
  const starts = [0, 38, 51, 78, 85, 99];
  const last = Number(timeline.max);
  let current = -1,
    playing = false;

  function sync(frame: number, running: boolean) {
    const index = Math.min(last, Math.max(0, Math.floor(frame)));
    if (current !== index || timeline.valueAsNumber !== index) {
      current = index;
      timeline.valueAsNumber = index;
      timeline.style.setProperty("--progress", `${(index / last) * 100}%`);
      frameLabel.textContent = String(index).padStart(3, "0");
      for (let i = 0; i < cuts.length; i++) {
        const active = index >= starts[i] && (i === cuts.length - 1 || index < starts[i + 1]);
        cuts[i].setAttribute("aria-current", String(active));
      }
    }
    if (running !== playing) {
      playing = running;
      play.classList.toggle("playing", running);
      play.ariaLabel = running ? "暂停" : "播放";
      play.title = play.ariaLabel + "（空格）";
    }
  }

  function seek(frame: number) {
    if (playing) actions.play(false);
    actions.seek(Math.min(last, Math.max(0, frame)));
  }
  play.addEventListener("click", () => actions.play(!playing), options);
  for (const button of cuts) button.addEventListener("click", () => seek(Number(button.dataset.frame)), options);
  near.addEventListener(
    "click",
    () => {
      const on = near.ariaPressed !== "true";
      near.ariaPressed = String(on);
      actions.closeup(on);
    },
    options,
  );
  document.querySelector("#prev")!.addEventListener("click", () => seek(current - 1), options);
  document.querySelector("#next")!.addEventListener("click", () => seek(current + 1), options);
  timeline.addEventListener(
    "pointerdown",
    () => {
      if (playing) actions.play(false);
    },
    options,
  );
  timeline.addEventListener("input", () => seek(timeline.valueAsNumber), options);
  speed.addEventListener("change", () => actions.speed(Number(speed.value)), options);
  water.addEventListener(
    "click",
    () => {
      const on = water.ariaPressed !== "true";
      water.ariaPressed = String(on);
      water.title = on ? "隐藏水浪" : "显示水浪";
      actions.water(on);
    },
    options,
  );
  document.querySelector("#reset")!.addEventListener(
    "click",
    () => {
      near.ariaPressed = "false";
      actions.reset();
    },
    options,
  );

  window.addEventListener(
    "keydown",
    (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.target === speed)
        return;
      if (event.code === "Space" && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) actions.play(!playing);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        seek(current + (event.key === "ArrowLeft" ? -1 : 1));
      }
    },
    options,
  );
  return { sync, dispose: () => controller.abort() };
}
