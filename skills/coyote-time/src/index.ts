import type * as Three from "three";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer: Three.WebGLRenderer;
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  cameraManagedByHost?: boolean;
  localize?: (en: string, zh: string) => string;
};

const edge = -0.48,
  landing = 0.56;
const fixed = 1 / 120;

export function createDemo({
  THREE: T,
  scene,
  camera,
  canvas,
  container,
  cameraManagedByHost = false,
  localize,
}: Host) {
  let speed = 1.76, grav = 8.2, impulse = 3.32;
  const choose = (en: string, zh: string) => localize?.(en, zh) ?? (document.documentElement.lang.startsWith("zh") ? zh : en);
  const oldPos = camera.position.clone(),
    oldQuat = camera.quaternion.clone();
  const root = new T.Group();
  scene.add(root);
  const materials: Three.Material[] = [];
  const geometries: Three.BufferGeometry[] = [];
  function surface(color: number, flat = false) {
    const m = new T.MeshStandardMaterial({
      color,
      roughness: 0.82,
      flatShading: flat,
    });
    materials.push(m);
    return m;
  }
  function keep<G extends Three.BufferGeometry>(geometry: G) {
    geometries.push(geometry);
    return geometry;
  }
  const rock = surface(0x384461, true),
    rock2 = surface(0x73576a, true),
    lip = surface(0x318473),
    sand = surface(0xd7a768);
  const metal = surface(0xf3b844),
    dark = surface(0x263646),
    white = surface(0xffecbe);
  const glow = new T.MeshBasicMaterial({ color: 0x8df3d0 });
  materials.push(glow);
  function box(
    parent: Three.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    m: Three.Material,
  ) {
    const mesh = new T.Mesh(keep(new T.BoxGeometry(w, h, d)), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const fern = surface(0x74ba64, true);
  const leaf = keep(new T.ConeGeometry(1, 1, 4));
  const shard = keep(new T.DodecahedronGeometry(1, 0));
  function mesa(left: number, right: number) {
    const width = right - left,
      center = (left + right) / 2;
    box(root, center, -0.128, 0, width, 0.16, 0.75, lip);
    box(root, center, -0.024, 0, width, 0.048, 0.79, sand);
    box(root, center, -0.29, 0, width * 0.98, 0.19, 0.67, rock2);
    // Recess the stone under the turf. Leave the exact take-off and landing
    // edges unobstructed and keep foliage behind the player's path.
    const n = 7;
    for (let i = 0; i < n; i++) {
      const stone = new T.Mesh(shard, i % 3 === 0 ? rock2 : rock);
      const depth = .2 + .21 * Math.sin(Math.PI * (i + .5) / n) + .04 * Math.sin(i * 2);
      stone.scale.set(width / (n * 1.05), depth, .41);
      stone.position.set(
        left + ((i + 0.8) * width) / (n + .6),
        -.18 - depth,
        0.01,
      );
      stone.rotation.y = 0.42 * i;
      root.add(stone);
      if (i===0 || i===n-1 || i===2) continue;
      const tuft = new T.Mesh(leaf,i%2 ? fern : lip);
      tuft.scale.set(.088,.18+.065*Math.cos(i*3),.084);
      tuft.position.set(stone.position.x,tuft.scale.y*.35,-.29);
      tuft.rotation.z=.47*Math.sin(i*5);
      root.add(tuft);
    }
  }
  mesa(-2.38, edge);
  mesa(landing, 2.46);
  // The mast marks the take-off threshold. The flag marks the landing side.
  box(root, edge - 0.028, 0.22, -0.31, 0.025, 0.44, 0.025, glow);
  box(root, landing + 0.37, 0.34, -0.3, 0.025, 0.68, 0.025, white);
  const flag = keep(new T.BufferGeometry());
  flag.setAttribute(
    "position",
    new T.Float32BufferAttribute([0, 0, 0, 0.27, -0.07, 0, 0, -0.145, 0], 3),
  );
  const flagMat = new T.MeshBasicMaterial({
    color: 0xf58f64,
    side: T.DoubleSide,
  });
  materials.push(flagMat);
  const pennant = new T.Mesh(flag, flagMat);
  pennant.position.set(landing + 0.38, 0.68, -0.3);
  root.add(pennant);
  const routeMat = new T.MeshBasicMaterial({ color: 0x759b91 });
  materials.push(routeMat);
  for (let i = 0; i < 7; i++) {
    const mark = new T.Mesh(keep(new T.SphereGeometry(0.014, 8, 5)), routeMat);
    mark.position.set(edge + 0.1 + i * 0.135, -0.11 - 0.024 * i, -0.28);
    root.add(mark);
  }
  const actor = new T.Group();
  root.add(actor);
  const shade = new T.MeshBasicMaterial({color:0x362332,transparent:true,opacity:.48,depthWrite:false});
  materials.push(shade);
  const shadow = new T.Mesh(keep(new T.CircleGeometry(1,24)),shade);
  shadow.rotation.x=-Math.PI/2;
  root.add(shadow);
  const body = box(actor, 0, 0.17, 0, 0.195, 0.21, 0.15, metal);
  box(actor, 0, 0.3, 0, 0.245, 0.17, 0.193, metal);
  box(actor, 0.05, 0.31, 0.094, 0.147, 0.069, 0.022, dark);
  box(actor, 0.082, 0.313, 0.108, 0.049, 0.025, 0.01, glow);
  box(actor, -0.105, 0.18, -0.014, 0.06, 0.1, 0.13, dark);
  const legs = [
    box(actor, -0.048, 0.042, 0, 0.061, 0.08, 0.098, dark),
    box(actor, 0.056, 0.042, 0, 0.061, 0.08, 0.098, dark),
  ];
  const tail = box(actor, -0.148, 0.241, 0, 0.14, 0.038, 0.075, lip);
  const dustMat = new T.MeshBasicMaterial({
    color: 0xe1be85,
    transparent: true,
    opacity: 0.55,
  });
  materials.push(dustMat);
  const dustGeo = keep(new T.SphereGeometry(0.025, 6, 4));
  const motes = Array.from({ length: 5 }, () => {
    const m = new T.Mesh(dustGeo, dustMat);
    root.add(m);
    return m;
  });
  const panel = document.createElement("div");
  panel.style.cssText =
    "position:absolute;inset-block:var(--demo-hud-inset,auto 9px);left:9px;right:9px;z-index:3;display:flex;gap:6px;align-items:center;flex-wrap:wrap;pointer-events:none;font:600 11px system-ui;color:white";
  function button(action: string) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.action = action;
    b.style.cssText =
      "pointer-events:auto;font:600 12px system-ui;min-height:32px;border:1px solid #cbe0b85c;color:white;border-radius:7px;background:#223a38ed;padding:5px 9px;cursor:pointer";
    panel.append(b);
    return b;
  }
  const jumpButton = button("jump"),
    replayButton = button("replay");
  const badge = document.createElement("output");
  badge.style.cssText =
    "pointer-events:none;background:#17272bdd;border-radius:5px;padding:5px 8px;font-variant-numeric:tabular-nums;line-height:1.3";
  badge.setAttribute("aria-live", "polite");
  panel.append(badge);
  container.append(panel);
  const originalTab = canvas.getAttribute("tabindex");
  canvas.tabIndex = 0;
  const originalTouch = canvas.style.touchAction;
  canvas.style.touchAction = "none";
  let grace = 100,
    delay = 80;
  let x = 0,
    y = 0,
    vy = 0,
    clock = 0,
    leftAt: number | null = null,
    grounded = true,
    canJump = true;
  let auto = true,
    fired = false,
    finished = false,
    hold = 0,
    outcome = "run",
    measured: number | null = null;
  let prev: number | null = null,
    accumulator = 0,
    aspect = 0;
  function restart(replay: boolean) {
    x = -1.75;
    y = 0;
    vy = 0;
    clock = 0;
    leftAt = null;
    grounded = true;
    canJump = true;
    auto = replay;
    fired = false;
    finished = false;
    hold = 0;
    outcome = "run";
    measured = null;
    accumulator = 0;
  }
  function jump(inputTime = clock) {
    if (finished) return;
    const late = leftAt === null ? 0 : (inputTime - leftAt) * 1000;
    if (measured === null) measured = Math.round(late);
    if (!canJump) {
      return;
    }
    if (grounded || (leftAt !== null && late <= grace + 1e-6)) {
      vy = impulse;
      grounded = false;
      canJump = false;
      outcome = "jump";
    } else {
      outcome = "miss";
    }
  }
  function fall(dt: number) {
    y += vy * dt - 0.5 * grav * dt * dt;
    vy -= grav * dt;
  }
  function tick(dt: number) {
    if (finished) {
      hold += dt;
      if (hold > 1.05) restart(auto);
      return;
    }
    clock += dt;
    const lastX = x,
      lastY = y;
    x += speed * dt;
    let airborneStep = dt;
    if (grounded && lastX <= edge && x > edge) {
      grounded = false;
      leftAt = clock - (x - edge) / speed;
      airborneStep = clock - leftAt;
      outcome = "edge";
    }
    if (!grounded) {
      if (
        auto &&
        !fired &&
        leftAt !== null &&
        (clock - leftAt) * 1000 >= delay - 1e-6
      ) {
        // Apply the replay press at its measured event time inside the physics step.
        const inputTime = leftAt + delay / 1000;
        const before = Math.max(
          0,
          Math.min(airborneStep, inputTime - (clock - airborneStep)),
        );
        fall(before);
        fired = true;
        jump(inputTime);
        airborneStep -= before;
      }
      fall(airborneStep);
      const crossing = lastY >= 0 && y <= 0 && vy < 0;
      if (crossing && x >= landing) {
        grounded = true;
        y = 0;
        vy = 0;
        canJump = true;
        outcome = "land";
      }
    }
    if (y < -0.88 || x > 1.66) {
      finished = true;
      hold = 0;
      outcome = y < -0.88 ? "fall" : "land";
    }
  }
  function manualJump() {
    if (finished) {
      restart(false);
      return;
    }
    auto = false;
    jump();
  }
  function doReplay() {
    restart(true);
  }
  let inputEnabled = true;
  function press(e: PointerEvent) {
    if (inputEnabled && e.button === 0) {
      canvas.focus({ preventScroll: true });
      manualJump();
      e.preventDefault();
    }
  }
  function key(e: KeyboardEvent) {
    if (!inputEnabled) return;
    if (e.code === "Space" || e.code === "ArrowUp") {
      e.preventDefault();
      if (!e.repeat) manualJump();
    }
    if (e.code === "KeyR") {
      e.preventDefault();
      doReplay();
    }
  }
  canvas.addEventListener("pointerdown", press);
  canvas.addEventListener("keydown", key);
  jumpButton.addEventListener("click", manualJump);
  replayButton.addEventListener("click", doReplay);
  const labels: Record<string, [string, string]> = {
    run: ["Approaching ledge", "接近边缘"],
    edge: ["Off the ledge", "已离开边缘"],
    jump: ["Jump accepted", "允许起跳"],
    miss: ["Too late", "超出宽限"],
    land: ["Landed", "成功着陆"],
    fall: ["Fell", "坠落"],
  };
  function draw() {
    actor.position.set(x, y, 0);
    const radius = Math.min(.15, Math.max(0,edge-x,x-landing));
    shadow.visible = y>=0 && radius>.001;
    shadow.position.set(x,.002,0);
    shadow.scale.set(radius,.106,1);
    shade.opacity=.48/(1+4*y*y);
    const phase = clock * 17;
    legs[0].rotation.z = grounded ? 0.34 * Math.sin(phase) : 0.28;
    legs[1].rotation.z = grounded ? -0.34 * Math.sin(phase) : -0.4;
    body.rotation.z = grounded ? 0 : -0.08;
    tail.rotation.z = 0.08 * Math.sin(phase * 0.6);
    motes.forEach((m, i) => {
      const u = (clock * 1.7 + i / 5) % 1;
      m.visible = grounded && !finished;
      m.position.set(
        x - 0.1 - u * 0.26,
        0.03 + 0.082 * Math.sin(u * Math.PI),
        0.028 * Math.sin(i * 2),
      );
      m.scale.setScalar(1 - u);
    });
    if (!cameraManagedByHost && camera.aspect !== aspect) {
      aspect = camera.aspect;
      const tangent = Math.tan((camera.fov * Math.PI) / 360);
      const distance = Math.max(
        1.3 / tangent,
        2.27 / (tangent * Math.max(0.35, aspect)),
      );
      camera.position.set(0.04, 0.12 + distance * 0.17, distance);
      camera.lookAt(0, -0.02, 0);
    }
    const line =
      choose(...labels[outcome]) +
      (measured === null ? "" : " · " + measured + " ms");
    if (badge.textContent !== line) badge.textContent = line;
    const texts = [choose("Jump", "跳跃"), choose("Replay late press", "重放晚跳")];
    if (jumpButton.textContent !== texts[0]) {
      jumpButton.textContent = texts[0];
      replayButton.textContent = texts[1];
    }
  }
  restart(true);
  draw();
  return {
    orbitAnchor: body,
    setInputEnabled(enabled: boolean) {
      inputEnabled = enabled;
      jumpButton.disabled = replayButton.disabled = !enabled;
    },
    set(p: Record<string, unknown>) {
      const nextGrace = Math.max(0, Math.min(220, Number(p.graceMs ?? 100)));
      const nextDelay = Math.max(15, Math.min(210, Number(p.delayMs ?? 80)));
      const nextSpeed = Number(p.runSpeed ?? 1.76);
      const nextGravity = Number(p.gravity ?? 8.2);
      const nextImpulse = Number(p.jumpSpeed ?? 3.32);
      if (grace !== nextGrace || delay !== nextDelay || speed !== nextSpeed || grav !== nextGravity || impulse !== nextImpulse) {
        speed = nextSpeed;
        grav = nextGravity;
        impulse = nextImpulse;
        grace = nextGrace;
        delay = nextDelay;
        restart(true);
      }
    },
    update(time: number) {
      const elapsed =
        prev === null ? 0 : Math.max(0, Math.min(0.1, time - prev));
      prev = time;
      accumulator += elapsed;
      while (accumulator >= fixed) {
        accumulator -= fixed;
        tick(fixed);
      }
      draw();
    },
    metrics() {
      if (!inputEnabled) return "";
      return choose("Tap or Space to jump · R to replay", "触摸或空格跳跃 · R 重放");
    },
    dispose() {
      scene.remove(root);
      panel.remove();
      canvas.removeEventListener("keydown", key);
      canvas.removeEventListener("pointerdown", press);
      jumpButton.removeEventListener("click", manualJump);
      replayButton.removeEventListener("click", doReplay);
      if (originalTab === null) canvas.removeAttribute("tabindex");
      else canvas.setAttribute("tabindex", originalTab);
      canvas.style.touchAction = originalTouch;
      camera.position.copy(oldPos);
      camera.quaternion.copy(oldQuat);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
