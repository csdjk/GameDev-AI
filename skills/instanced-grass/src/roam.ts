import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { createMeadow } from "./meadow";
import { terrainHeight } from "./landscape";
import { loadCompanion, type Companion, type Sources } from "./companions";
import { flameArc } from "./flame-arc";
import { emberPool } from "./embers";
import { JumpMotor } from "./jump";
import { mouseLook, type LookMode } from "./mouse-look";
import "./roam.css";

type Meadow = ReturnType<typeof createMeadow>;
const movement = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);
const walkSpeed = 1.65,
  runSpeed = 4.4;

export async function mountRoam(
  meadow: Meadow,
  orbit: OrbitControls,
  canvas: HTMLCanvasElement,
  url: string,
  invalidate: () => void,
  sources: Sources = {},
) {
  const requested = new URLSearchParams(location.search).get("traveler");
  let companion: Companion =
    requested === "robot" || (requested === "yae" && sources.yae)
      ? requested
      : "quinn";
  let traveler = await loadCompanion(
    companion,
    url,
    sources,
    meadow.characterLight,
  );
  const actor = meadow.travelerRoot;
  function attachTraveler() {
    traveler.actor.traverse(node => {
      if (node instanceof T.Mesh && !node.userData.quinnOutline) node.castShadow = true;
    });
    actor.add(traveler.actor);
  }
  attachTraveler();
  const { trees, uniforms } = meadow;
  const trail = uniforms.trail.value;
  const camera = orbit.object;
  const inspectionZoom = orbit.minDistance;
  const view = canvas.parentElement!;
  const player = actor.position;
  const jump = new JumpMotor();
  let lookMode: LookMode = "ready";
  const particles = emberPool(meadow, canvas.clientWidth < 760);
  let arc =
    "eclipse" in traveler
      ? flameArc(meadow, actor, traveler.rig, jump, traveler.eclipse)
      : undefined;
  const wave = uniforms.cutWave.value;
  let wavePower = 1,
    impact = 1,
    kicked = false;
  function clip(x: number, z: number, dx: number, dz: number, first: boolean) {
    if (jump.flying) return false;
    const count = meadow.scars.stamp(
      x,
      z,
      0.24,
      meadow.values.swordFlame > 0,
      true,
    );
    if (count && !reduced.matches) {
      particles.debris(x, z, count, dx, dz);
      if (first) {
        wavePower = 1;
        impact = 0;
        wave.set(player.x, player.z, 0.55, 1);
      }
    }
    return count > 0;
  }
  const aim = new T.Vector3(),
    velocity = new T.Vector3(),
    desired = new T.Vector3(),
    offset = new T.Vector3();
  const forward = new T.Vector3(),
    right = new T.Vector3();
  const sightline = new T.Vector3();
  let clearance = 0;
  const stick = new T.Vector2();
  const events = new AbortController(),
    { signal } = events;
  const held = new Set<string>();
  const hud = document.createElement("div");
  hud.className = "meadow-roam";
  hud.innerHTML = `
    <div class="roam-dial"><span></span></div>
    <div class="roam-tools">
      <span class="roam-keys"><kbd>WASD</kbd><span></span><kbd>Shift</kbd><span></span></span>
      <button type="button" class="roam-toggle" aria-pressed="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true">
          <circle cx="14" cy="4" r="2"/><path d="M5 13l2-4 5-1 4 5h3M12 8l-2 7 5 3 1 4M10 15l-2 4-4 2"/>
        </svg>
        <span></span>
      </button>
      <div class="roam-actions">
        <button type="button" class="roam-lock"></button>
        <button type="button" class="roam-jump" aria-keyshortcuts="Space"><kbd>Space</kbd><span></span></button>
        <button type="button" class="roam-strike" aria-keyshortcuts="J"><kbd>J</kbd><span></span></button>
        <button type="button" class="roam-kindle" aria-keyshortcuts="K"><kbd>K</kbd><span></span></button>
      </div>
    </div>`;
  const toggle = hud.querySelector("button")!,
    dial = hud.querySelector<HTMLElement>(".roam-dial")!;
  const lock = hud.querySelector<HTMLButtonElement>(".roam-lock")!;
  const leap = hud.querySelector<HTMLButtonElement>(".roam-jump")!;
  const strike = hud.querySelector<HTMLButtonElement>(".roam-strike")!;
  const kindle = hud.querySelector<HTMLButtonElement>(".roam-kindle")!;
  const thumb = dial.querySelector("span")!;
  const labels = hud.querySelectorAll(".roam-keys span");
  const text = toggle.querySelector("span")!;
  let visible = true,
    paused = false,
    onScreen = true,
    pointer: number | undefined;
  const homeYaw = Math.PI - 0.46;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const originalTabIndex = canvas.getAttribute("tabindex");
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;
  meadow.root.add(actor);
  view.append(hud);

  function localize() {
    const zh = document.documentElement.lang.startsWith("zh");
    labels[0].textContent = zh ? "移动" : "Move";
    const looking = lookMode !== "ready";
    labels[1].textContent = zh ? "奔跑" : "Run";
    lock.setAttribute("aria-pressed", String(looking));
    lock.textContent = looking ? (zh ? "Esc 释放鼠标" : "Esc to release")
      : (zh ? "点击画面开始环视" : "Click to look around");
    lock.title = zh
      ? "移动鼠标转向，按 Esc 释放"
      : "Move the mouse to look. Esc to release.";
    leap.querySelector("span")!.textContent = zh ? "跳跃" : "Jump";
    leap.title = zh ? "空格跳跃" : "Space to jump";
    strike.hidden = !arc;

    strike.title = zh
      ? "左键挥击，按住连击"
      : "Left click to slash, hold for combos";
    strike.querySelector("span")!.textContent = zh ? "挥击" : "Slash";
    strike.querySelector("kbd")!.textContent = zh ? "左键 / J" : "LMB / J";
    kindle.querySelector("span")!.textContent = zh ? "点火" : "Ignite";
    kindle.title = zh ? "在前方点燃草地" : "Kindle the grass ahead";
    text.textContent = zh ? "角色" : "Traveler";
    toggle.title = visible
      ? zh
        ? "隐藏角色"
        : "Hide traveler"
      : zh
        ? "显示角色"
        : "Show traveler";
    toggle.setAttribute("aria-pressed", String(visible));
    toggle.setAttribute("aria-label", zh ? "角色漫游" : "Explore on foot");
    dial.title = zh
      ? "拖动行走，推到边缘奔跑"
      : "Drag to walk. Push to the edge to run.";
  }
  const picker = document.createElement("select");
  picker.className = "roam-model";
  picker.add(new Option("SKM_Quinn_Simple", "quinn"));
  picker.add(new Option("Robot", "robot"));
  if (sources.yae) picker.add(new Option("Yae Miko", "yae"));
  picker.value = companion;
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.className = "roam-status";
  toggle.after(picker);
  hud.append(status);
  function updateLanguage() {
    localize();
    const zh = document.documentElement.lang.startsWith("zh");
    picker.setAttribute("aria-label", zh ? "切换角色" : "Choose character");
    picker.options[1].text = zh ? "机器人" : "Robot";
    if (picker.options[2])
      picker.options[2].text = zh ? "八重神子" : "Yae Miko";
    hud.dispatchEvent(new Event("roamchange"));
  }
  picker.addEventListener(
    "change",
    async () => {
      const next = picker.value as Companion;
      const zh = document.documentElement.lang.startsWith("zh");
      picker.disabled = true;
      status.textContent = zh ? "正在加载角色…" : "Loading character…";
      try {
        const replacement = await loadCompanion(
          next,
          url,
          sources,
          meadow.characterLight,
        );
        if (signal.aborted) {
          replacement.dispose();
          return;
        }
        arc?.dispose();
        held.delete("KeyJ");
        look.leave();
        touching = false;
        traveler.dispose();
        traveler = replacement;
        companion = next;
        attachTraveler();
        replacement.pose(
          0,
          velocity.length(),
          uniforms.strength.value,
          uniforms.flow.value,
          jump,
        );
        arc =
          "eclipse" in traveler
            ? flameArc(meadow, actor, traveler.rig, jump, traveler.eclipse)
            : undefined;
        arc?.update(0, false, reduced.matches, clip, velocity.length());
        localize();
        if (!visible) show(true);
        status.textContent = "";
        hud.dispatchEvent(new Event("roamchange"));
        invalidate();
      } catch (error) {
        console.error("Character switch", next, error);
        picker.value = companion;
        status.textContent = zh
          ? "角色加载失败，请重新选择"
          : "Could not load character. Select again to retry.";
      } finally {
        picker.disabled = false;
      }
    },
    { signal },
  );
  const locale = new MutationObserver(updateLanguage);
  locale.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["lang"],
  });
  updateLanguage();
  let touching = false,
    mouseAttack = false;
  const look = mouseLook(
    canvas,
    orbit,
    signal,
    enabled,
    invalidate,
    (down) => {
      mouseAttack = down && !!arc;
      if (mouseAttack) {
        arc?.swing();
        invalidate();
      }
    },
    release,
    (mode) => {
      lookMode = mode;
      localize();
    },
  );
  lock.addEventListener("click", () => {
    if (look.ownsPointer()) release();
    else look.enter();
  }, { signal });
  function requestJump() {
    if (!enabled()) return;
    jump.request();
    invalidate();
  }
  leap.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button === 0) requestJump();
    },
    { signal },
  );
  leap.addEventListener(
    "click",
    (e) => {
      if (!e.detail) requestJump();
    },
    { signal },
  );
  function release() {
    touching = false;
    look.leave();
    jump.cancelInput();
    arc?.cancel();
    held.clear();
    stick.set(0, 0);
    velocity.set(0, 0, 0);
    if (pointer !== undefined && dial.hasPointerCapture(pointer))
      dial.releasePointerCapture(pointer);
    pointer = undefined;
    thumb.style.transform = "";
  }
  function enabled() {
    return (
      visible &&
      !paused &&
      onScreen &&
      !document.hidden &&
      !document.documentElement.hasAttribute("inert") &&
      document.documentElement.dataset.previewSuspended !== "true" &&
      !canvas.closest("[inert]")
    );
  }
  function ignite() {
    if (!enabled()) return;
    const yaw = actor.rotation.y;
    meadow.scars.stamp(
      player.x + Math.sin(yaw) * 1.65,
      player.z + Math.cos(yaw) * 1.65,
      0.39,
      true,
      false,
    );
    invalidate();
  }
  kindle.addEventListener("click", ignite, { signal });
  strike.addEventListener(
    "pointerdown",
    (e) => {
      if (!enabled() || e.button !== 0) return;
      strike.setPointerCapture(e.pointerId);
      touching = true;
      arc?.swing();
      invalidate();
    },
    { signal },
  );
  for (const type of ["pointercancel", "lostpointercapture", "pointerup"])
    strike.addEventListener(
      type,
      () => {
        touching = false;
      },
      { signal },
    );
  strike.addEventListener(
    "click",
    (e) => {
      if (!e.detail && enabled()) {
        arc?.swing();
        invalidate();
      }
    },
    { signal },
  );
  const seen = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (!onScreen) release();
  });
  seen.observe(canvas);
  function writing(target: EventTarget | null) {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        !!target.closest(
          "input,textarea,select,[role=textbox],[role=slider],[role=menu],[role=combobox]",
        ))
    );
  }
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        !enabled() ||
        e.isComposing ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        writing(e.target)
      )
        return;
      const modal =
        e.target instanceof Element &&
        e.target.closest("dialog,[aria-modal=true]");
      if (modal && !modal.contains(canvas)) return;
      const key = e.code;
      if (key === "Escape" && look.ownsPointer()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        release();
        return;
      }
      if (key === "Space") {
        if (
          e.target !== canvas &&
          e.target !== document.body &&
          e.target !== document.documentElement &&
          e.target !== window
        )
          return;
        e.preventDefault();
        if (!e.repeat) requestJump();
        return;
      }
      if (key === "KeyK" || (key === "KeyJ" && arc)) {
        e.preventDefault();
        if (!e.repeat) {
          if (key === "KeyK") ignite();
          else {
            held.add(key);
            arc?.swing();
            invalidate();
          }
        }
        return;
      }
      if (!movement.has(key) && key !== "ShiftLeft" && key !== "ShiftRight")
        return;
      if (e.repeat && !held.has(key)) return;
      if (movement.has(key)) {
        e.preventDefault();
        if (!e.repeat && e.isTrusted && (e.target === canvas || e.target === document.body))
          look.startMoving();
      }
      held.add(key);
    },
    { capture: true, signal },
  );
  window.addEventListener("keyup", (e) => held.delete(e.code), { signal });
  window.addEventListener("blur", release, { signal });
  document.addEventListener(
    "focusin",
    (e) => {
      if (writing(e.target) || (look.ownsPointer() && e.target !== canvas)) release();
    },
    { signal },
  );
  document.addEventListener("visibilitychange", release, { signal });
  document.addEventListener("gallerypreviewvisibility", release, { signal });
  canvas.addEventListener(
    "pointerdown",
    () => canvas.focus({ preventScroll: true }),
    { signal },
  );
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  function steer(e: PointerEvent) {
    const rect = dial.getBoundingClientRect();
    stick
      .set(
        e.clientX - rect.left - rect.width * 0.5,
        e.clientY - rect.top - rect.height * 0.5,
      )
      .multiplyScalar(1 / (rect.width * 0.35))
      .clampLength(0, 1);
    thumb.style.transform =
      "translate(" +
      stick.x * rect.width * 0.31 +
      "px," +
      stick.y * rect.height * 0.31 +
      "px)";
  }
  dial.addEventListener(
    "pointerdown",
    (e) => {
      if (!enabled() || pointer !== undefined) return;
      e.preventDefault();
      pointer = e.pointerId;
      dial.setPointerCapture(pointer);
      steer(e);
    },
    { signal },
  );
  dial.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId === pointer) steer(e);
    },
    { signal },
  );
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    dial.addEventListener(
      event,
      (e) => {
        if (e.pointerId === pointer) {
          pointer = undefined;
          stick.set(0, 0);
          thumb.style.transform = "";
        }
      },
      { signal },
    );
  function plant() {
    for (const t of trail) t.set(player.x, player.z, 0.74, 0);
    trail[0].w = visible ? jump.contact : 0;
  }
  function show(next: boolean) {
    visible = actor.visible = next;
    arc?.show(next);
    if (!next) {
      uniforms.bladeLight.value.w = 0;
      jump.reset();
      player.y = terrainHeight(player.x, player.z);
    }
    hud.classList.toggle("scenery", !visible);
    release();
    plant();
    localize();
    if (visible) {
      offset.subVectors(aim, orbit.target);
      camera.position.add(offset);
      orbit.target.copy(aim);
    }
    invalidate();
  }
  toggle.addEventListener("click", () => show(!visible), { signal });
  function reset() {
    release();
    arc?.restore();
    arc?.reset();
    meadow.scars.reset();
    uniforms.shimmer.value = 0;
    particles.reset();
    wave.w = 0;
    impact = 1;
    jump.reset();
    traveler.reset();
    clearance = 0;
    player.set(0, 0, 0);
    actor.rotation.y = homeYaw;
    traveler.pose(0, 0, uniforms.strength.value, uniforms.flow.value);
    arc?.update(0, false, reduced.matches, clip, velocity.length());
    settleOutfit(0);
    if (!visible) uniforms.bladeLight.value.w = 0;
    particles.update(
      0,
      camera,
      reduced.matches,
      arc?.base ?? player,
      arc?.tip ?? player,
      visible && !!arc,
    );
    aim.copy(meadow.target);
    plant();
  }
  reset();
  // Rendering repacks visible stems by detail tier. Collide in world order.
  function resolveTrees() {
    for (let i = 0; i < trees.count; i++) {
      const tree = trees.stems[i];
      const dx = player.x - tree.base.x,
        dz = player.z - tree.base.z,
        r = 0.36 + tree.height * 0.04;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      const push = r / Math.sqrt(Math.max(d2, 1e-8)) - 1;
      player.x += dx * push;
      player.z += dz * push;
    }
  }
  // Sample the final animated shoulders and arms once per rendered frame.
  function settleOutfit(dt: number) {
    if ("settle" in traveler) {
      traveler.settle(dt, uniforms.strength.value, uniforms.flow.value);
    }
  }
  function advance(dt: number, present = true) {
    const x =
      Number(held.has("KeyD") || held.has("ArrowRight")) -
      Number(held.has("KeyA") || held.has("ArrowLeft")) +
      stick.x;
    const y =
      Number(held.has("KeyW") || held.has("ArrowUp")) -
      Number(held.has("KeyS") || held.has("ArrowDown")) -
      stick.y;
    const running =
      held.has("ShiftLeft") ||
      held.has("ShiftRight") ||
      stick.lengthSq() > 0.79;
    forward.subVectors(orbit.target, camera.position);
    forward.y = 0;
    forward.normalize();
    right.set(-forward.z, 0, forward.x);
    desired
      .copy(forward)
      .multiplyScalar(y)
      .addScaledVector(right, x)
      .clampLength(0, 1);
    desired.multiplyScalar(running ? runSpeed : walkSpeed);
    const response = jump.flying
      ? desired.lengthSq()
        ? 3.8
        : 1.35
      : desired.lengthSq()
        ? 13
        : 20;
    velocity.lerp(desired, 1 - Math.exp(-dt * response));
    if (velocity.lengthSq() < 0.0004) velocity.set(0, 0, 0);
    else {
      const heading = Math.atan2(velocity.x, velocity.z);
      const angle = heading - actor.rotation.y;
      actor.rotation.y +=
        Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 17));
      player.addScaledVector(velocity, dt);
      resolveTrees();
    }
    const floor = terrainHeight(player.x, player.z);
    jump.step(dt, player, floor);
    if (jump.impact > 0) {
      plant();
      if (!reduced.matches) {
        wave.set(player.x, player.z, 0.24, 0);
        impact = 0;
        wavePower = 0.46 * jump.impact;
        particles.debris(player.x, player.z, 3 * jump.impact, 0, 0);
      }
    }
    // Translate camera and target together, leaving orbit bearing, pan and zoom untouched.
    offset.copy(player).add(meadow.target).sub(aim);
    // A distant camera need not follow every centimetre of vertical motion.
    const follow = reduced.matches
      ? 0.12
      : T.MathUtils.lerp(
          0.56,
          0.28,
          T.MathUtils.smoothstep(
            camera.position.distanceTo(orbit.target),
            2.6,
            6,
          ),
        );
    const vertical = offset.y - jump.height * (1 - follow);
    offset.multiplyScalar(1 - Math.exp(-dt * 11));
    offset.y = vertical * (1 - Math.exp(-dt * 7));
    if (offset.lengthSq() > 1e-12) {
      aim.add(offset);
      camera.position.add(offset);
      orbit.target.add(offset);
    }
    const speed = velocity.length();
    if (speed > 0.02) {
      // Pan is available for inspection. On departure ease the player back
      // into view without overriding the user's orbit or wheel zoom.
      offset
        .subVectors(aim, orbit.target)
        .multiplyScalar(1 - Math.exp(-dt * 6));
      camera.position.add(offset);
      orbit.target.add(offset);
    }
    trail[0].set(player.x, player.z, 0.74 + speed * 0.042, jump.contact);
    const pull = 1 - Math.exp((-dt * 6.2) / uniforms.recovery.value);
    for (let i = 1; i < trail.length; i++) {
      const t = trail[i],
        prev = trail[i - 1];
      t.x += (prev.x - t.x) * pull;
      t.y += (prev.y - t.y) * pull;
      t.z = 0.74 - i * 0.085;
      t.w =
        jump.contact *
        (1 - i * 0.27) *
        Math.min(1, Math.hypot(t.x - player.x, t.y - player.z) * 4);
    }
    arc?.restore();
    traveler.pose(
      reduced.matches && speed === 0 ? 0 : dt,
      speed,
      uniforms.strength.value,
      uniforms.flow.value,
      jump,
    );
    arc?.update(
      dt,
      held.has("KeyJ") || touching || mouseAttack,
      reduced.matches,
      clip,
      speed,
      present,
    );
  }
  function followView(dt: number) {
    orbit.minDistance = visible ? 2.45 : inspectionZoom;
    if (!visible) {
      uniforms.sight.value.w = -1;
      return;
    }
    // Carry height correction separately from the orbit. Descending a hill
    // must not permanently steepen the angle on the next flat stretch.
    const eye = camera.position;
    offset.subVectors(eye, orbit.target);
    if (offset.lengthSq() < orbit.minDistance ** 2)
      eye.copy(orbit.target).add(offset.setLength(orbit.minDistance));
    const floor = terrainHeight(eye.x, eye.z) + 0.79;
    const next = Math.max(
      0,
      floor - eye.y + clearance,
      clearance * Math.exp(-dt * 8),
    );
    if (next !== clearance) {
      eye.y += next - clearance;
      clearance = next < 1e-5 ? 0 : next;
      camera.lookAt(orbit.target);
    }
    sightline.subVectors(player, eye);
    sightline.y += 1;
    const distance = sightline.length();
    sightline.normalize();
    uniforms.sight.value.set(sightline.x, sightline.y, sightline.z, distance);
  }
  advance(0);
  return {
    interactionHint: {
      zh: "WASD、方向键或摇杆移动，Shift 奔跑。移动鼠标环视，Esc 释放，点击画面继续。触屏拖动转向，滚轮或双指缩放。",
      en: "Move with WASD, arrows or the stick. Shift to run. Move the mouse to look, Esc to release, click to resume. Drag on touchscreens. Scroll or pinch to zoom.",
    },
    reset,
    hud,
    get companion() {
      return companion;
    },
    get center() {
      return visible ? aim : undefined;
    },
    snapshot() {
      const p = player.clone(),
        yaw = actor.rotation.y,
        focus = aim.clone(),
        path = trail.map((v) => v.clone()),
        restoreScars = meadow.scars.snapshot(),
        restoreJump = jump.snapshot(),
        pose = traveler.snapshot();
      return () => {
        release();
        player.copy(p);
        actor.rotation.y = yaw;
        aim.copy(focus);
        restoreJump();
        restoreScars();
        pose();
        trail.forEach((t, i) => t.copy(path[i]));
      };
    },
    update(dt: number, stop: boolean) {
      meadow.advanceClimate(dt, stop);
      if (paused !== stop) {
        paused = stop;
        hud.classList.toggle("paused", stop);
        if (paused) release();
      }
      const step = stop ? 0 : Math.min(dt, 0.06);
      // Evaluate the skeleton at bounded intervals during a gesture only.
      // Particles, uploads and rendering remain once per presentation frame.
      let distance = 0;
      if (visible && !stop) {
        look.update();
        const n =
          arc?.active || jump.active
            ? Math.max(1, Math.ceil(step * 120 - 1e-6))
            : 1;
        for (let i = 0; i < n; i++) {
          advance(step / n, i === n - 1);
          distance += arc?.travel ?? 0;
        }
        const resting = !velocity.lengthSq() && !arc?.active && !jump.active;
        settleOutfit(reduced.matches && resting ? 0 : step);
      } else if (visible) {
        arc?.syncLight();
      }
      uniforms.shimmer.value = reduced.matches
        ? 0
        : (uniforms.shimmer.value + step) % (Math.PI * 200);
      uniforms.emberColor.value.setHSL(
        uniforms.fireHue.value / 360,
        1,
        0.53,
        T.SRGBColorSpace,
      );
      meadow.scars.update(
        step,
        player,
        meadow.values,
        uniforms.flow.value,
        uniforms.strength.value,
      );
      followView(step);
      if (kicked) camera.lookAt(orbit.target);
      kicked = false;
      if (impact < 0.38) {
        impact = reduced.matches ? 1 : impact + step;
        wave.z = 0.55 + impact * 6.6;
        wave.w = wavePower * (1 - T.MathUtils.smoothstep(impact, 0.025, 0.38));
        if (impact < 0.16 && wavePower === 1) {
          camera.lookAt(orbit.target);
          camera.rotateX(
            0.006 * Math.sin(impact * 48) * (1 - impact / 0.16) ** 2,
          );
          kicked = true;
        }
      }
      particles.update(
        step,
        camera,
        reduced.matches,
        arc?.base ?? player,
        arc?.tip ?? player,
        visible && !!arc,
        distance,
      );
    },
    dispose() {
      events.abort();
      seen.disconnect();
      locale.disconnect();
      release();
      hud.remove();
      if (originalTabIndex === null) canvas.removeAttribute("tabindex");
      else canvas.setAttribute("tabindex", originalTabIndex);
      orbit.minDistance = inspectionZoom;
      arc?.dispose();
      particles.dispose();
      actor.removeFromParent();
      traveler.dispose();
    },
  };
}
