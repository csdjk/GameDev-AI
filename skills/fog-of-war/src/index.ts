import type * as Three from "three";
import { createFogGrid, indexOf, isWalkable, reveal, clearExploration, findPath, type Cell } from "./visibility";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer: Three.WebGLRenderer;
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  cameraManagedByHost?: boolean;
  requestDraw?: () => void;
  localize?: (en: string, zh: string) => string;
};

export function createDemo({ THREE: T, scene, camera, canvas, container, cameraManagedByHost = false, requestDraw = () => {}, localize: translateText }: Host) {
  const choose = (en: string, zh: string) => translateText?.(en, zh) ?? (document.documentElement.lang.startsWith("zh") ? zh : en);
  const root = new T.Group();
  root.name = "Fog of war tactical map";
  scene.add(root);
  const oldPosition = camera.position.clone(), oldQuaternion = camera.quaternion.clone();
  const oldCursor = canvas.style.cursor, oldTouch = canvas.style.touchAction;
  const size = 6.4, count = 96, cellSize = size / count;
  const grid = createFogGrid(count, count);
  const geometries = new Set<Three.BufferGeometry>();
  const materials = new Set<Three.Material>();
  function makeMesh<G extends Three.BufferGeometry, M extends Three.Material>(geometry: G, material: M, parent: Three.Object3D = root) {
    geometries.add(geometry); materials.add(material);
    const mesh = new T.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  const world = (cell: Cell) => new T.Vector3((cell.x + .5) * cellSize - size / 2, 0, (cell.y + .5) * cellSize - size / 2);
  const toCell = (x: number, z: number): Cell => ({ x: Math.floor((x + size / 2) / cellSize), y: Math.floor((z + size / 2) / cellSize) });
  const wallRects = [
    { x: 20, y: 12, w: 3, h: 22, height: .46 },
    { x: 30, y: 28, w: 12, h: 3, height: .34 },
    { x: 5, y: 8, w: 9, h: 3, height: .38 },
  ].map(r => ({ ...r, x: r.x * 2, y: r.y * 2, w: r.w * 2, h: r.h * 2 }));
  for (const r of wallRects)
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) grid.blocked[indexOf(grid, x, y)] = 1;
  const frame = makeMesh(new T.BoxGeometry(size + .12, .16, size + .12),
    new T.MeshStandardMaterial({ color: 0x202a36, metalness: .45, roughness: .6 }));
  frame.position.y = -.1;
  const data = new Uint8Array(count * count * 4);
  const texture = new T.DataTexture(data, count, count, T.RGBAFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  const uniforms = {
    uVisibility: { value: texture }, uTexel: { value: 2 / count },
    uSoftness: { value: .8 }, uMemory: { value: 1 }, uDebug: { value: 0 },
  };
  const terrain = makeMesh(new T.PlaneGeometry(size, size),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D uVisibility;
        uniform float uTexel, uSoftness, uMemory, uDebug;
        void main() {
          vec2 p = vec2(vUv.x, 1. - vUv.y);
          vec2 state = texture2D(uVisibility, p).rg;
          vec2 delta = vec2(uTexel * uSoftness);
          vec2 smoothState = state * .4;
          smoothState += texture2D(uVisibility, p + vec2(delta.x,0.)).rg * .15;
          smoothState += texture2D(uVisibility, p - vec2(delta.x,0.)).rg * .15;
          smoothState += texture2D(uVisibility, p + vec2(0.,delta.y)).rg * .15;
          smoothState += texture2D(uVisibility, p - vec2(0.,delta.y)).rg * .15;
          vec2 fog = mix(state, smoothState, min(1.,uSoftness));
          float current = clamp(fog.r, 0., 1.);
          float memory = clamp(fog.g, 0., 1.) * uMemory;
          vec2 edge=min(p,1.-p);
          vec2 grid=abs(fract(p*16.-.5)-.5);
          vec2 aa=max(fwidth(p)*16.,vec2(.001));
          vec2 lines=1.-smoothstep(vec2(0.),aa,grid);
          float tile=max(lines.x,lines.y);
          // A neutral survey grid is safe in unexplored cells. Terrain,
          // contours and roads are only revealed through the visibility mask.
          vec3 unknown=vec3(.009,.018,.041)+tile*vec3(.007,.013,.022);
          float elevation=sin(18.*p.x+2.*sin(11.*p.y))+cos(20.*p.y+sin(25.*p.x));
          float level=2.3*elevation+.6*sin(49.*p.x+28.*p.y);
          float isoline=1.-smoothstep(.015,.04+fwidth(level),abs(fract(level)-.5));
          vec3 land=mix(vec3(.025,.135,.148),vec3(.18,.37,.235),.5+.25*elevation);
          land+=vec3(.043,.092,.056)*(isoline+.32*tile);
          float road=min(abs(edge.x-.20),abs(edge.y-.20));
          float paint=1.-smoothstep(.001,.004,abs(road-.021));
          land=mix(land,vec3(.08,.14,.156)+paint*vec3(.48,.33,.14),1.-smoothstep(.025,.029,road));
          vec3 remembered=land*vec3(.24,.31,.53)+vec3(.006,.017,.04);
          vec3 color=mix(mix(unknown,remembered,memory),land,current);
          color+=vec3(.035,.29,.19)*4.*current*(1.-current);
          float border=1.-smoothstep(.002,.006,abs(min(edge.x,edge.y)-.012));
          color+=border*vec3(.045,.18,.18);
          if(uDebug > .5) color = mix(mix(vec3(.009,.014,.027),vec3(.10,.22,.44),memory),vec3(.06,.70,.44),current);
          gl_FragColor = vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: T.DoubleSide,
    }));
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = .001;

  const walls = wallRects.map(r => {
    const material = new T.MeshStandardMaterial({ color: 0x67848b, metalness: .28, roughness: .55, transparent: true });
    material.onBeforeCompile = shader => {
      shader.uniforms.fogVisibility = uniforms.uVisibility;
      shader.uniforms.fogMemory = uniforms.uMemory;
      shader.vertexShader = "varying vec2 fogWorldXZ;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfogWorldXZ=(modelMatrix*vec4(transformed,1.)).xz;");
      shader.fragmentShader = "varying vec2 fogWorldXZ; uniform sampler2D fogVisibility; uniform float fogMemory;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
        vec2 mapUV = (fogWorldXZ + 3.2) / 6.4;
        vec2 wallFog = texture2D(fogVisibility,mapUV).rg;
        float offset = 2.0/48.0;
        wallFog = max(wallFog,texture2D(fogVisibility,mapUV+vec2(offset,0.)).rg);
        wallFog = max(wallFog,texture2D(fogVisibility,mapUV-vec2(offset,0.)).rg);
        wallFog = max(wallFog,texture2D(fogVisibility,mapUV+vec2(0.,offset)).rg);
        wallFog = max(wallFog,texture2D(fogVisibility,mapUV-vec2(0.,offset)).rg);
        if(max(wallFog.r,wallFog.g*fogMemory) < .05) discard;
        vec2 panels=abs(fract(mapUV*16.-.5)-.5);
        float joint=1.-smoothstep(.015,.055,min(panels.x,panels.y));
        outgoingLight *= mix(.16,1.,wallFog.r)*(1.-.48*joint);
        #include <opaque_fragment>
      `);
    };
    const body = makeMesh(new T.BoxGeometry(r.w * cellSize - .015, r.height, r.h * cellSize - .015), material);
    body.position.set((r.x + r.w / 2) * cellSize - size / 2, r.height / 2, (r.y + r.h / 2) * cellSize - size / 2);
    body.castShadow = false; body.receiveShadow = false;
    return { rect: r, body, material };
  });

  const scout = new T.Group();
  scout.name = "Scout";
  root.add(scout);
  const scoutMaterial = new T.MeshStandardMaterial({ color: 0xb5fff0, emissive: 0x21b99b, emissiveIntensity: .85, metalness: .35, roughness: .25 });
  const body = makeMesh(new T.OctahedronGeometry(.14, 0), scoutMaterial, scout);
  body.position.y = .26;
  const arrow = makeMesh(new T.ConeGeometry(.07, .22, 3), scoutMaterial, scout);
  arrow.rotation.x = Math.PI / 2; arrow.position.set(0, .11, -.15);
  const scoutRing = makeMesh(new T.RingGeometry(.18, .205, 48),
    new T.MeshBasicMaterial({ color: 0x6fffd0, transparent: true, opacity: .9, side: T.DoubleSide }), scout);
  scoutRing.rotation.x = -Math.PI / 2; scoutRing.position.y = .025;
  const pulse = makeMesh(new T.RingGeometry(.21, .23, 64),
    new T.MeshBasicMaterial({ color: 0x57eac4, transparent: true, opacity: .5, side: T.DoubleSide }), scout);
  pulse.rotation.x = -Math.PI / 2; pulse.position.y = .018;
  const goal = makeMesh(new T.RingGeometry(.105, .125, 32),
    new T.MeshBasicMaterial({ color: 0xa1ffde, transparent: true, opacity: .75, side: T.DoubleSide }));
  goal.rotation.x = -Math.PI / 2; goal.position.y = .022; goal.visible = false;

  const enemyCells: Cell[] = [{ x: 20, y: 34 }, { x: 66, y: 30 }, { x: 76, y: 72 }, { x: 52, y: 14 }];
  const enemies = enemyCells.map(cell => {
    const group = new T.Group();
    group.position.copy(world(cell));
    root.add(group);
    const material = new T.MeshStandardMaterial({ color: 0xff9a72, emissive: 0xd23b26, emissiveIntensity: .65, roughness: .3 });
    const crystal = makeMesh(new T.OctahedronGeometry(.14, 0), material, group);
    crystal.position.y = .24;
    const ring = makeMesh(new T.RingGeometry(.17, .19, 40),
      new T.MeshBasicMaterial({ color: 0xf57759, side: T.DoubleSide }), group);
    ring.rotation.x = -Math.PI / 2; ring.position.y = .015;
    group.visible = false;
    return { cell, group, crystal };
  });

  const hud = document.createElement("div");
  hud.dataset.fogHud = "";
  hud.style.cssText = "position:absolute;left:12px;inset-block:var(--demo-hud-inset,12px auto);z-index:3;pointer-events:none;display:flex;flex-wrap:wrap;gap:10px;padding:7px 10px;max-width:calc(100% - 72px);box-sizing:border-box;border:1px solid #82989d30;border-radius:8px;background:#0c1626d9;color:#d3dce4;font:500 10px/1.4 system-ui";
  const legends = ["#26344b", "#6387b8", "#70e3b1"].map(color => {
    const item = document.createElement("span");
    item.style.cssText = "display:flex;align-items:center;gap:5px;white-space:nowrap";
    const dot = document.createElement("i");
    dot.style.cssText = "width:6px;height:6px;border-radius:50%;background:" + color;
    const label = document.createElement("span"); item.append(dot, label); hud.append(item);
    return label;
  });
  const reset = document.createElement("button");
  reset.type = "button"; reset.dataset.fogReset = "";
  reset.style.cssText = "position:absolute;right:12px;inset-block:var(--demo-hud-inset,12px auto);z-index:3;width:36px;height:36px;display:grid;place-items:center;padding:0;background:#132532e8;color:#b8ebdb;border:1px solid #83b3a54d;border-radius:9px;cursor:pointer;pointer-events:auto";
  reset.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.4 7.2M4 4v6h6"/></svg>';
  container.append(hud, reset);
  let language = "";
  function localize() {
    const next = document.documentElement.lang.startsWith("zh") ? "zh" : "en";
    if (language === next) return;
    language = next;
    const labels = [choose("Unknown", "未探索"), choose("Explored", "已探索"), choose("Visible", "当前可见")];
    legends.forEach((label, i) => label.textContent = labels[i]);
    reset.title = reset.ariaLabel = choose("Clear exploration and restart patrol", "清除探索并重新巡逻");
  }
  let radius = 2.1, softness = .8, memory = true, occlusion = true, speed = 1.25;
  let autoSetting = true, automatic = true, inputEnabled = true;
  const start = { x: 35, y: 58 };
  const patrol: Cell[] = [
    { x: 51, y: 52 }, { x: 76, y: 72 }, { x: 76, y: 18 }, { x: 20, y: 10 }, start,
  ];
  let patrolIndex = 0, path: Cell[] = [], pathIndex = 0;
  let simTime = 0, previousTime: number | undefined, accumulator = 0;
  let visibleCount = 0, exploredCount = 0, enemyCount = 0;
  function sendTo(destination: Cell) {
    const current = toCell(scout.position.x, scout.position.z);
    if (!isWalkable(grid, destination.x, destination.y)) return false;
    path = findPath(grid, current, destination);
    pathIndex = 0;
    if (path.length) {
      goal.position.copy(world(destination)); goal.position.y = .022;
      goal.visible = !automatic;
    }
    return path.length > 0 || (current.x === destination.x && current.y === destination.y);
  }
  function refreshFog() {
    const viewer = toCell(scout.position.x, scout.position.z);
    reveal(grid, viewer, radius / cellSize, occlusion);
    visibleCount = 0; exploredCount = 0;
    for (let i = 0; i < grid.visible.length; i++) {
      visibleCount += grid.visible[i]; exploredCount += grid.explored[i];
      data[i * 4] = grid.visible[i] * 255;
      data[i * 4 + 1] = grid.explored[i] * 255;
      data[i * 4 + 2] = 0; data[i * 4 + 3] = 255;
    }
    // Walls reveal only after adjacent free cells are seen. Remembered walls
    // remain dim; objects such as enemies use strictly CURRENT visibility.
    for (const wall of walls) {
      const { rect: r } = wall;
      let current = false, known = false;
      for (let y = r.y - 1; y <= r.y + r.h; y++)
        for (let x = r.x - 1; x <= r.x + r.w; x++) {
          if (x > r.x - 1 && x < r.x + r.w && y > r.y - 1 && y < r.y + r.h) continue;
          const index = indexOf(grid, x, y);
          if (index >= 0) { current ||= grid.visible[index] === 1; known ||= grid.explored[index] === 1; }
        }
      wall.body.visible = current || (memory && known);
      // The material samples visibility per fragment, including long walls.
    }
    enemyCount = 0;
    for (const enemy of enemies) {
      enemy.group.visible = grid.visible[indexOf(grid, enemy.cell.x, enemy.cell.y)] === 1;
      if (enemy.group.visible) enemyCount++;
    }
    texture.needsUpdate = true;
    canvas.dataset.fogVisible = String(visibleCount);
    canvas.dataset.fogExplored = String(exploredCount);
    canvas.dataset.fogEnemies = String(enemyCount);
    canvas.dataset.fogMode = automatic ? "patrol" : "manual";
    canvas.dataset.fogScout = viewer.x + "," + viewer.y;
    requestDraw();
  }
  function restart() {
    clearExploration(grid);
    scout.position.copy(world(start));
    scout.rotation.y = 0;
    automatic = autoSetting; patrolIndex = 0; path = []; pathIndex = 0;
    goal.visible = false; accumulator = 0;
    if (automatic) sendTo(patrol[patrolIndex++]);
    refreshFog();
  }
  reset.addEventListener("click", restart);
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function onPointer(event: PointerEvent) {
    if (!inputEnabled || event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateMatrixWorld(); terrain.updateWorldMatrix(true, false);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(terrain, false)[0];
    if (!hit) return;
    const destination = toCell(hit.point.x, hit.point.z);
    if (!isWalkable(grid, destination.x, destination.y)) return;
    automatic = false;
    sendTo(destination);
    refreshFog();
    event.preventDefault();
  }
  canvas.addEventListener("pointerdown", onPointer);
  canvas.style.touchAction = "none"; canvas.style.cursor = "crosshair";
  localize(); restart();
  // Enter partway through a patrol. Replay actual line-of-sight checks from
  // the approach so explored cells never leak through a wall. Reset clears it.
  const approach = findPath(grid,{x:20,y:34},start);
  for (let i=0;i<approach.length;i+=3) reveal(grid,approach[i],radius/cellSize,occlusion);
  refreshFog();
  const homeOffset = new T.Vector3(.24, 9.3, 5.24);
  if (!cameraManagedByHost) { camera.position.copy(homeOffset); camera.lookAt(0, 0, 0); }
  function number(value: unknown, fallback: number, low: number, high: number) {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? Math.min(high, Math.max(low, parsed)) : fallback;
  }
  return {
    homeOffset,
    groundY: -.185,
    setInputEnabled(enabled: boolean) {
      inputEnabled = enabled;
      reset.disabled = !enabled;
      canvas.style.cursor = enabled ? "crosshair" : "";
    },
    set(params: Record<string, unknown>) {
      radius = number(params.radius ?? radius, radius, .8, 3.6);
      softness = number(params.softness ?? softness, softness, 0, 1.5);
      speed = number(params.speed ?? speed, speed, .3, 2.5);
      if (typeof params.memory === "boolean") memory = params.memory;
      if (typeof params.occlusion === "boolean") occlusion = params.occlusion;
      if (typeof params.patrol === "boolean" && params.patrol !== autoSetting) {
        autoSetting = params.patrol; automatic = autoSetting;
        if (automatic) { goal.visible = false; sendTo(patrol[patrolIndex++ % patrol.length]); }
        else { path = []; pathIndex = 0; goal.visible = false; }
      }
      uniforms.uSoftness.value = softness;
      uniforms.uMemory.value = memory ? 1 : 0;
      uniforms.uDebug.value = params.view === "mask" ? 1 : 0;
      refreshFog();
    },
    update(time: number, delta?: number) {
      const dt = Math.min(.05, Math.max(0, delta ?? (previousTime === undefined ? 0 : time - previousTime)));
      previousTime = time; simTime += dt;
      let remaining = speed * dt;
      while (remaining > 0 && pathIndex < path.length) {
        const target = world(path[pathIndex]);
        const offset = target.sub(scout.position), distance = offset.length();
        if (distance < .0001) { pathIndex++; continue; }
        const step = Math.min(distance, remaining);
        scout.position.addScaledVector(offset, step / distance);
        scout.rotation.y = Math.atan2(-offset.x, -offset.z);
        remaining -= step;
        if (step >= distance) pathIndex++;
      }
      if (pathIndex >= path.length) {
        goal.visible = false;
        if (automatic) sendTo(patrol[patrolIndex++ % patrol.length]);
      }
      body.position.y = .26 + Math.sin(simTime * 3) * .025;
      const phase = (simTime * .7) % 1;
      pulse.scale.setScalar(1 + phase * 1.8);
      pulse.material.opacity = (1 - phase) * .42;
      for (const enemy of enemies) {
        enemy.crystal.rotation.y = simTime * .7;
        enemy.crystal.position.y = .24 + Math.sin(simTime * 2.5) * .025;
      }
      accumulator += dt;
      if (accumulator >= .05) { accumulator %= .05; refreshFog(); }
      localize();
    },
    metrics() {
      const total = grid.blocked.reduce((free, value) => free + (value ? 0 : 1), 0);
      const visible = Math.round(visibleCount / total * 100);
      const explored = Math.round(exploredCount / total * 100);
      return choose(
        visible + "% visible · " + explored + "% explored · " + enemyCount + " hostiles · " + (automatic ? "Auto patrol" : "Click ground to move"),
        "可见 " + visible + "% · 已探索 " + explored + "% · 敌方 " + enemyCount + " · " + (automatic ? "自动巡逻" : "点击地面移动"),
      );
    },
    resetInteraction() {
      const saved = { position: scout.position.clone(), rotation: scout.rotation.y, memory: grid.explored.slice(), path: path.slice(), pathIndex, patrolIndex, automatic, goalPosition: goal.position.clone(), goalVisible: goal.visible };
      restart();
      return () => {
        scout.position.copy(saved.position); scout.rotation.y = saved.rotation;
        grid.explored.set(saved.memory); path = saved.path; pathIndex = saved.pathIndex;
        patrolIndex = saved.patrolIndex; automatic = saved.automatic;
        goal.position.copy(saved.goalPosition); goal.visible = saved.goalVisible;
        refreshFog();
      };
    },
    dispose() {
      reset.removeEventListener("click", restart);
      canvas.removeEventListener("pointerdown", onPointer);
      hud.remove(); reset.remove();
      canvas.style.cursor = oldCursor; canvas.style.touchAction = oldTouch;
      for (const name of ["fogVisible", "fogExplored", "fogEnemies", "fogMode", "fogScout"]) delete canvas.dataset[name];
      scene.remove(root);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      texture.dispose();
      if (!cameraManagedByHost) { camera.position.copy(oldPosition); camera.quaternion.copy(oldQuaternion); }
    },
  };
}
