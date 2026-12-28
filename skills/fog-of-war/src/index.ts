import type * as Three from "three";
import { clearSegment, indexOf, isWalkable, reveal, clearExploration, findPath, packExploration, unpackExploration, type Cell } from "./visibility";
import { cellSize, columns, createExpedition, destinationAt, enemies as enemyCells, obstacles, patrol, rows, start, travelPath } from "./expedition";
import { expeditionScenery, landscapeTexture } from "./scenery";
import { surveyFragment } from "./survey";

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
  const width = columns * cellSize, depth = rows * cellSize;
  const grid = createExpedition();
  const total = grid.blocked.reduce((free, value) => free + (value ? 0 : 1), 0);
  const geometries = new Set<Three.BufferGeometry>();
  const materials = new Set<Three.Material>();
  function makeMesh<G extends Three.BufferGeometry, M extends Three.Material>(geometry: G, material: M, parent: Three.Object3D = root) {
    geometries.add(geometry); materials.add(material);
    const mesh = new T.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  const world = (cell: Cell) => new T.Vector3((cell.x + .5) * cellSize - width / 2, 0, (cell.y + .5) * cellSize - depth / 2);
  const toCell = (x: number, z: number): Cell => ({ x: Math.floor((x + width / 2) / cellSize), y: Math.floor((z + depth / 2) / cellSize) });
  const frame = makeMesh(new T.BoxGeometry(width + .12, .16, depth + .12),
    new T.MeshStandardMaterial({ color: 0x202a36, metalness: .45, roughness: .6 }));
  frame.position.y = -.1;
  const data = new Uint8Array(columns * rows * 4);
  const texture = new T.DataTexture(data, columns, rows, T.RGBAFormat);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  // Shader distances use world units on both axes, including portrait canvases.
  const landscape = landscapeTexture(T);
  const uniforms = {
    uVisibility: { value: texture }, uLandscape: { value: landscape }, uTexel: { value: cellSize },
    uSpan: { value: new T.Vector2(width,depth) },
    uWalls: { value: obstacles.map(r => new T.Vector4(r.x, r.y, r.x+r.w, r.y+r.h).multiplyScalar(cellSize)) },
    uOcclusion: { value: true },
    uTime: { value: 0 }, uScout: { value: new T.Vector2() }, uRadius: { value: 2.1 },
    uHover: { value: new T.Vector2(-1, -1) }, uGoal: { value: new T.Vector2(-1, -1) },
    uSoftness: { value: .8 }, uMemory: { value: 1 }, uDebug: { value: 0 },
  };
  const terrain = makeMesh(new T.PlaneGeometry(width, depth),
    new T.ShaderMaterial({
      uniforms,
      defines: { WALL_COUNT: obstacles.length },
      vertexShader: `
        varying vec2 vUv;
        void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
      `,
      fragmentShader: surveyFragment,
      side: T.DoubleSide,
    }));
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = .001;

  const scenery = expeditionScenery(T,texture,uniforms.uMemory);
  makeMesh(scenery.geometry,scenery.material);
  const sections = obstacles.flatMap(r => {
    // One visibility sample across each wall section keeps its roof and sides
    // together. Adjacent free cells alone determine what can be seen.
    const horizontal = r.w > r.h;
    const length = Math.max(r.w, r.h), width = Math.min(r.w, r.h);
    const cellAt = (along: number, across: number) => horizontal
      ? indexOf(grid, r.x + along, r.y + across)
      : indexOf(grid, r.x + across, r.y + along);
    return Array.from({length}, (_, i) => {
      const adjacent = [cellAt(i,-1), cellAt(i,width)];
      if (i === 0 || i === length-1) {
        for (let j = -1; j <= width; j++) adjacent.push(cellAt(i === 0 ? -1 : length,j));
      }
      return { offset: cellAt(i,0)*4 + 2, adjacent: adjacent.filter(index => index >= 0) };
    });
  });

  const scout = new T.Group();
  scout.name = "Scout";
  scout.scale.setScalar(1.15);
  root.add(scout);
  const scoutMaterial = new T.MeshStandardMaterial({ color: 0x98fff0, emissive: 0x0ad6aa, emissiveIntensity: .58,
    metalness: .35, roughness: .25, transparent: true });
  const body = makeMesh(new T.OctahedronGeometry(.145, 0), scoutMaterial, scout);
  body.scale.y = 1.42;
  body.position.y = .26;
  const arrow = makeMesh(new T.ConeGeometry(.07, .22, 3), scoutMaterial, scout);
  arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, .08, -.245);
  // The dark centre needs to sit above bridge decks as well as the ground.
  const base = makeMesh(new T.CircleGeometry(.184,48),
    new T.MeshBasicMaterial({color:0x092431, transparent:true, opacity:.94}),scout);
  base.rotation.x = -Math.PI/2;
  base.position.y = .024;
  base.renderOrder = -1;
  const scoutRing = makeMesh(new T.RingGeometry(.18, .205, 48),
    new T.MeshBasicMaterial({ color: 0x6fffd0, transparent: true, opacity: .9, side: T.DoubleSide }), scout);
  scoutRing.rotation.x = -Math.PI / 2; scoutRing.position.y = .025;
  const pulse = makeMesh(new T.RingGeometry(.21, .23, 64),
    new T.MeshBasicMaterial({ color: 0x57eac4, transparent: true, opacity: .5, side: T.DoubleSide }), scout);
  pulse.rotation.x = -Math.PI / 2; pulse.position.y = .018;
  const goal = makeMesh(new T.RingGeometry(.105, .125, 32),
    new T.MeshBasicMaterial({ color: 0xa1ffde, transparent: true, opacity: .75, side: T.DoubleSide }));
  goal.rotation.x = -Math.PI / 2; goal.position.y = .022; goal.visible = false;
  // Keep orders and the scout readable along a wall in the fixed play view.
  scout.renderOrder = 1;
  goal.renderOrder = 1;
  body.renderOrder = 2;
  arrow.renderOrder = 1;
  function setMarkerDepth(inspecting: boolean) {
    for (const material of [scoutMaterial, base.material, scoutRing.material, goal.material]) material.depthTest = inspecting;
  }
  setMarkerDepth(false);

  const enemies = enemyCells.map(cell => {
    const group = new T.Group();
    group.position.copy(world(cell));
    group.scale.setScalar(1.1);
    root.add(group);
    const material = new T.MeshStandardMaterial({ color: 0xff4429, emissive: 0xf9230a, emissiveIntensity: .8, roughness: .3 });
    const crystal = makeMesh(new T.OctahedronGeometry(.14, 0), material, group);
    crystal.position.y = .24;
    const ring = makeMesh(new T.RingGeometry(.17, .19, 40),
      new T.MeshBasicMaterial({ color: 0xe84b29, side: T.DoubleSide }), group);
    ring.rotation.x = -Math.PI / 2; ring.position.y = .015;
    group.visible = false;
    return { cell, group, crystal, ring };
  });

  const hud = document.createElement("div");
  hud.dataset.fogHud = "";
  hud.style.cssText = "position:absolute;left:12px;inset-block:var(--demo-hud-inset,12px auto);z-index:3;pointer-events:none;display:flex;flex-wrap:wrap;gap:10px;padding:7px 10px;max-width:calc(100% - 72px);box-sizing:border-box;border:1px solid #82989d30;border-radius:8px;background:#0c1626d9;color:#d3dce4;font:500 10px/1.4 system-ui";
  const legends = ["#020406", "#51718a", "#70e3b1"].map(color => {
    const item = document.createElement("span");
    item.style.cssText = "display:flex;align-items:center;gap:5px;white-space:nowrap";
    const dot = document.createElement("i");
    dot.style.cssText = "width:6px;height:6px;border-radius:50%;box-shadow:0 0 0 1px #ffffff40;background:" + color;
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
  let patrolIndex = 0, path: Cell[] = [], pathIndex = 0;
  let simTime = 0, previousTime: number | undefined;
  let lastCell = -1;
  const position = new T.Vector3();
  const trailGeometry = new T.CircleGeometry(.064,16);
  const trailMaterial = new T.MeshBasicMaterial({color:0xffec80,transparent:true,depthTest:false,depthWrite:false});
  trailMaterial.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 trailUV;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntrailUV=uv-.5;");
    shader.fragmentShader = "varying vec2 trailUV;\n" + shader.fragmentShader
      .replace("#include <opaque_fragment>", `
        outgoingLight = mix(outgoingLight,vec3(.023,.031,.014),smoothstep(.28,.42,length(trailUV)));
        #include <opaque_fragment>
      `);
  };
  const trail = new T.InstancedMesh(trailGeometry,trailMaterial,256);
  trail.name = "Manual route";
  trail.frustumCulled = false;
  trail.instanceMatrix.setUsage(T.DynamicDrawUsage);
  trail.count = 0;
  root.add(trail);
  const dot = new T.Matrix4().makeRotationX(-Math.PI/2);
  const routePoint = new T.Vector3(), segmentEnd = new T.Vector3();
  function updateTrail() {
    trail.count = 0;
    trail.visible = goal.visible && inputEnabled;
    if (!trail.visible) return;
    const spacing = .205;
    let cursor = .18+(simTime*.36)%spacing;
    let x=scout.position.x, z=scout.position.z;
    for (let i=pathIndex;i<path.length;i++) {
      segmentEnd.set((path[i].x+.5)*cellSize-width/2,0,(path[i].y+.5)*cellSize-depth/2);
      const dx=segmentEnd.x-x, dz=segmentEnd.z-z, length=Math.hypot(dx,dz);
      while (cursor<length && trail.count<trail.instanceMatrix.count) {
        routePoint.set(x+dx*cursor/length,.08,z+dz*cursor/length);
        const cell=toCell(routePoint.x,routePoint.z);
        const index=indexOf(grid,cell.x,cell.y);
        if (grid.visible[index] || (memory && grid.explored[index]))
          trail.setMatrixAt(trail.count++,dot.setPosition(routePoint));
        cursor+=spacing;
      }
      cursor-=length;
      x=segmentEnd.x; z=segmentEnd.z;
    }
    trail.instanceMatrix.needsUpdate = true;
  }
  function syncMap() {
    updateTrail();
    uniforms.uTime.value = simTime;
    uniforms.uScout.value.set(scout.position.x + width / 2, scout.position.z + depth / 2);
    if (goal.visible) uniforms.uGoal.value.set(goal.position.x + width / 2, goal.position.z + depth / 2);
    else uniforms.uGoal.value.set(-1, -1);
  }
  let visibleCount = 0, exploredCount = 0, enemyCount = 0;
  function clearFromPosition(x:number,z:number,cell:Cell,to:Cell) {
    return clearSegment(grid,cell,to,true,(x+width/2)/cellSize-cell.x-.5,(z+depth/2)/cellSize-cell.y-.5);
  }
  function sendTo(destination: Cell) {
    const current = toCell(scout.position.x, scout.position.z);
    if (!isWalkable(grid, destination.x, destination.y)) return false;
    path = travelPath(grid, current, destination);
    if (path.length && !clearFromPosition(scout.position.x,scout.position.z,current,path[0])) path.unshift(current);
    pathIndex = 0;
    goal.visible = false;
    if (path.length) {
      goal.position.copy(world(destination)); goal.position.y = .022;
      goal.visible = !automatic;
    }
    return path.length > 0 || (current.x === destination.x && current.y === destination.y);
  }
  function refreshFog() {
    const viewer = toCell(scout.position.x, scout.position.z);
    lastCell = indexOf(grid, viewer.x, viewer.y);
    reveal(grid, viewer, radius / cellSize, occlusion);
    syncMap();
    visibleCount = 0; exploredCount = 0;
    for (let i = 0; i < grid.visible.length; i++) {
      visibleCount += grid.visible[i]; exploredCount += grid.explored[i];
      data[i * 4] = grid.visible[i] * 255;
      data[i * 4 + 1] = grid.explored[i] * 255;
    }
    // Walls reveal only after adjacent free cells are seen. Remembered walls
    // remain dim; objects such as enemies use strictly CURRENT visibility.
    for (const { offset, adjacent } of sections) {
      let current = 0, known = 0;
      for (const index of adjacent) {
        current |= grid.visible[index];
        known |= grid.explored[index];
      }
      data[offset] = current * 255;
      data[offset + 1] = known * 255;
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
    goal.visible = false; simTime = 0;
    releasePointer();
    if (automatic) sendTo(patrol[patrolIndex++]);
    refreshFog();
  }
  reset.addEventListener("click", restart);
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let pointer: number | undefined, targetCell = -1;
  function releasePointer() {
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = undefined;
    targetCell = -1;
    uniforms.uHover.value.set(-1, -1);
    requestDraw();
  }
  function onPointer(event: PointerEvent) {
    if (!inputEnabled || !event.isPrimary) return;
    const down = event.type === "pointerdown";
    if (down && event.button !== 0) return;
    if (!down && event.buttons && pointer !== event.pointerId) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateMatrixWorld(); terrain.updateWorldMatrix(true, false);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(terrain, false)[0];
    if (!hit) {
      uniforms.uHover.value.set(-1, -1);
      requestDraw();
      return;
    }
    uniforms.uHover.value.set(hit.point.x + width / 2, hit.point.z + depth / 2);
    requestDraw();
    if (!down && event.pointerId !== pointer) return;
    const destination = destinationAt(grid, toCell(hit.point.x, hit.point.z));
    if (!destination) return;
    const cell = indexOf(grid, destination.x, destination.y);
    if (cell === targetCell) return;
    if (down) {
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
    }
    targetCell = cell;
    automatic = false;
    sendTo(destination);
    syncMap();
    canvas.dataset.fogMode = "manual";
    event.preventDefault();
  }
  const events = new AbortController();
  canvas.addEventListener("pointerdown", onPointer, { signal: events.signal });
  canvas.addEventListener("pointermove", onPointer, { signal: events.signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"] as const) {
    canvas.addEventListener(type, event => {
      if (pointer !== undefined && event.pointerId !== pointer) return;
      if (type === "pointerup" && event.pointerId === pointer) onPointer(event);
      releasePointer();
    }, { signal: events.signal });
  }
  window.addEventListener("blur", releasePointer, { signal: events.signal });
  canvas.style.touchAction = "none"; canvas.style.cursor = "crosshair";
  localize(); restart();
  // Enter partway through a patrol. Replay actual line-of-sight checks from
  // the approach so explored cells never leak through a wall. Reset clears it.
  const approach = [{x:17,y:38},{x:30,y:83},{x:61,y:82},start];
  for (let j=1;j<approach.length;j++) {
    const cells = findPath(grid,approach[j-1],approach[j]);
    for (let i=0;i<cells.length;i+=3) reveal(grid,cells[i],radius/cellSize,occlusion);
  }
  refreshFog();
  function interactionView(aspect: number) {
    const halfX = (width+.12)/2, halfZ = (depth+.12)/2, fov = 20, tilt = .52;
    const sin = Math.sin(tilt), cos = Math.cos(tilt), tan = Math.tan(T.MathUtils.degToRad(fov / 2));
    // Fit all four corners. The front edge is closer by half * sin(tilt).
    // On a square canvas the legend and playback controls share the map's
    // width. A landscape canvas can use the space on either side instead.
    const wide = T.MathUtils.smoothstep(aspect, 1.08, 1.62);
    const fill = T.MathUtils.lerp(.725, .89, wide);
    const distance = Math.max(halfZ * cos / (tan * fill), halfX / (tan * Math.max(.05, aspect) * .94) + halfZ * sin);
    const lift = .14 * wide;
    const target = new T.Vector3(0, 0, halfZ * halfZ * sin / distance + lift);
    const eye = new T.Vector3(0, cos, sin).multiplyScalar(distance - target.z * sin).add(target);
    return { target, eye, fov };
  }
  const home = interactionView(camera.aspect);
  const oldFov = camera.fov;
  if (!cameraManagedByHost) {
    camera.fov = home.fov;
    camera.updateProjectionMatrix();
    camera.position.copy(home.eye);
    camera.lookAt(home.target);
  }
  function number(value: unknown, fallback: number, low: number, high: number) {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? Math.min(high, Math.max(low, parsed)) : fallback;
  }
  return {
    homeOffset: home.eye.clone().sub(home.target),
    interactionView,
    groundY: -.185,
    interactionState: {
      snapshot() {
        return JSON.stringify([scout.position.x, scout.position.z, scout.rotation.y, simTime,
          automatic ? patrolIndex % patrol.length : -1, 2,
          path.slice(pathIndex).map(c=>indexOf(grid,c.x,c.y)), packExploration(grid.explored)]);
      },
      restore(value: string) {
        if (value.length > 32000) return;
        let state: unknown;
        try { state = JSON.parse(value); } catch { return; }
        if (!Array.isArray(state) || state.length !== 8 || !state.slice(0,6).every(Number.isFinite)) return;
        const [px,pz,heading,elapsed,route,versionOrNext,steps,encoded] = state;
        const legacy = Number.isInteger(steps);
        const x = px - (legacy ? (columns-96)*cellSize/2 : 0);
        const z = pz - (legacy ? (rows-96)*cellSize/2 : 0);
        const current = toCell(x,z);
        if (!isWalkable(grid,current.x,current.y) || Math.abs(heading)>Math.PI ||
            elapsed<0 || elapsed>86400 || typeof encoded!=="string" ||
            !Number.isInteger(route) || !Number.isInteger(versionOrNext) || route < -1 || route >= patrol.length) return;
        const remaining: Cell[] = [];
        const explored = unpackExploration(encoded,legacy ? 96*96 : grid.explored.length);
        if (!explored) return;
        if (legacy) {
          // Old links have two scalar waypoints and a 96-column exploration bitmap.
          const decode = (i:number) => ({x:i%96,y:Math.floor(i/96)});
          const origin=versionOrNext;
          if (origin!==-1 || steps!==-1) {
            const first=decode(origin), last=decode(steps);
            if (origin<0 || origin>=9216 || steps<0 || steps>=9216 ||
                Math.abs(first.x-current.x)+Math.abs(first.y-current.y)>1 ||
                !isWalkable(grid,first.x,first.y) || !isWalkable(grid,last.x,last.y)) return;
            remaining.push(first,...findPath(grid,first,last));
          }
          if (explored.some((bit,i)=>bit && grid.blocked[(i%96)+Math.floor(i/96)*columns])) return;
          grid.explored.fill(0);
          for(let y=0;y<96;y++) grid.explored.set(explored.subarray(y*96,y*96+96),y*columns);
        } else {
          if (versionOrNext!==2 || !Array.isArray(steps) || steps.length>512 || explored.some((bit,i)=>bit && grid.blocked[i])) return;
          const decode = (i:number) => ({x:i%columns,y:Math.floor(i/columns)});
          let from=current;
          for(const i of steps) {
            if (!Number.isInteger(i)) return;
            const to=decode(i);
            if (remaining.length ? !clearSegment(grid,from,to,true) : !clearFromPosition(x,z,current,to)) return;
            remaining.push(to);
            from=to;
          }
          grid.explored.set(explored);
        }
        scout.position.set(x, 0, z); scout.rotation.y = heading; simTime = elapsed;
        automatic = route >= 0; patrolIndex = Math.max(0, route);
        path = remaining; pathIndex = 0;
        goal.visible = !automatic && path.length > 0;
        if (goal.visible) { goal.position.copy(world(path[path.length - 1])); goal.position.y = .022; }
        refreshFog();
      },
    },
    setInputEnabled(enabled: boolean) {
      inputEnabled = enabled;
      setMarkerDepth(!enabled);
      if (!enabled) releasePointer();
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
      uniforms.uRadius.value = radius;
      uniforms.uSoftness.value = softness;
      uniforms.uOcclusion.value = occlusion;
      uniforms.uMemory.value = memory ? 1 : 0;
      uniforms.uDebug.value = params.view === "mask" ? 1 : 0;
      refreshFog();
    },
    update(time: number, delta?: number) {
      const dt = Math.min(.05, Math.max(0, delta ?? (previousTime === undefined ? 0 : time - previousTime)));
      previousTime = time; simTime += dt;
      let remaining = speed * dt;
      while (remaining > 0 && pathIndex < path.length) {
        const cell = path[pathIndex];
        const offset = position.set((cell.x + .5) * cellSize - width / 2, 0, (cell.y + .5) * cellSize - depth / 2).sub(scout.position);
        const distance = offset.length();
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
      body.rotation.y = simTime * 1.15;
      const phase = (simTime * .7) % 1;
      pulse.scale.setScalar(1 + phase * 1.8);
      pulse.material.opacity = (1 - phase) * .42;
      for (const enemy of enemies) {
        enemy.ring.scale.setScalar(1.065+.105*Math.sin(simTime*3.2));
        enemy.crystal.rotation.y = simTime * .7;
        enemy.crystal.position.y = .24 + Math.sin(simTime * 2.5) * .025;
      }
      const viewer = toCell(scout.position.x, scout.position.z);
      if (indexOf(grid, viewer.x, viewer.y) !== lastCell) refreshFog();
      else syncMap();
      localize();
    },
    metrics() {
      const visible = Math.round(visibleCount / total * 100);
      const explored = Math.round(exploredCount / total * 100);
      return choose(
        visible + "% visible · " + explored + "% explored · " + enemyCount + " hostiles · " + (automatic ? "Auto patrol" : "Click ground to move"),
        "可见 " + visible + "% · 已探索 " + explored + "% · 敌方 " + enemyCount + " · " + (automatic ? "自动巡逻" : "点击地面移动"),
      );
    },
    resetInteraction() {
      const saved = { simTime, position: scout.position.clone(), rotation: scout.rotation.y, memory: grid.explored.slice(), path: path.slice(), pathIndex, patrolIndex, automatic, goalPosition: goal.position.clone(), goalVisible: goal.visible };
      restart();
      return () => {
        simTime = saved.simTime;
        scout.position.copy(saved.position); scout.rotation.y = saved.rotation;
        grid.explored.set(saved.memory); path = saved.path; pathIndex = saved.pathIndex;
        patrolIndex = saved.patrolIndex; automatic = saved.automatic;
        goal.position.copy(saved.goalPosition); goal.visible = saved.goalVisible;
        refreshFog();
      };
    },
    dispose() {
      reset.removeEventListener("click", restart);
      events.abort();
      releasePointer();
      hud.remove(); reset.remove();
      canvas.style.cursor = oldCursor; canvas.style.touchAction = oldTouch;
      for (const name of ["fogVisible", "fogExplored", "fogEnemies", "fogMode", "fogScout"]) delete canvas.dataset[name];
      scene.remove(root);
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      trail.dispose(); trailGeometry.dispose(); trailMaterial.dispose();
      texture.dispose(); landscape.dispose();
      if (!cameraManagedByHost) {
        camera.position.copy(oldPosition); camera.quaternion.copy(oldQuaternion);
        camera.fov = oldFov; camera.updateProjectionMatrix();
      }
    },
  };
}
