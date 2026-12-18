import { climates, fieldControls, type FieldValues, type FieldKey } from "./field-controls";
import * as T from "three";
import { burnField } from "./burn-field";
import {
  landscape,
  randomStream,
  terrainHeight,
  weatherMap,
} from "./landscape";
import { bladeFragment, bladeVertex } from "./wind";
import { woodland } from "./woodland";
import { createGrove } from "./grove";

export type Season = "spring" | "grove" | "gold" | "overdraw";
type MeadowOptions = {
  renderer: T.WebGLRenderer;
  camera: T.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  season: Season;
  daylight: T.Vector2;
  source?: T.ShaderMaterial;
  placements?: Float32Array;
  collider?: T.Object3D;
  radius?: number;
  push?: number;
  benchmark?: boolean;
};

const tileSize = 4;
const counts = [2720, 600, 196];
const compactTufts = 128;
const seed = 314159;

/** Each batch instances entire tiles. All three levels start with exactly
 * the same anchors, with fewer stems and segments at a distance. */
function blades(
  level: number,
  {
    cutout = false,
    bloom = false,
    placements,
    clump = false,
  }: {
    cutout?: boolean;
    bloom?: boolean;
    placements?: Float32Array;
    clump?: boolean;
  },
) {
  const random = randomStream(bloom ? 694 : seed);
  const xyz: number[] = [],
    shape: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const count = clump ? 29 : bloom ? 28 : counts[level];
  const width = clump ? 0.52 : tileSize;
  for (let i = 0; i < count; i++) {
    const anchor = placements ? (i * 3) % placements.length : 0;
    const x = (placements ? placements[anchor] : random() - 0.5) * width;
    const z = (placements ? placements[anchor + 1] : random() - 0.5) * width;
    const yaw = placements ? placements[anchor + 2] : random() * Math.PI * 2,
      tint = random();
    const height = bloom
      ? 0.69 + random() * 0.32
      : (0.28 + random() * 0.38) * (0.86 + 0.3 * tint);
    const first = xyz.length / 3;
    function point(side: number, weight: number) {
      xyz.push(x, height, z);
      shape.push(side, weight, yaw, tint);
      // Tier 0 survives at every distance; 2 is near-only.
      uv.push(i < compactTufts ? 0 : i < counts[2] ? .25 : i < counts[1] ? 1 : 2, weight);
    }
    if (bloom) {
      point(-0.26, 0);
      point(0.26, 0);
      point(0, 0.98);
      indices.push(first, first + 1, first + 2);
      for (let petal = 0; petal < 5; petal++) {
        const j = xyz.length / 3;
        const a = petal * Math.PI * 0.4 + yaw;
        point(0, 0.94);
        point(1.56 * Math.cos(a - 0.47), 0.94 + 0.041 * Math.sin(a - 0.47));
        point(1.56 * Math.cos(a + 0.47), 0.94 + 0.041 * Math.sin(a + 0.47));
        point(2.1 * Math.cos(a), 0.94 + 0.055 * Math.sin(a));
        indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
      }
      continue;
    }
    const bladeWidth = level === 2 ? 1.24 : level === 1 ? 1.14 : 1;
    point(-bladeWidth, 0);
    point(bladeWidth, 0);
    if (level === 0) {
      point(-0.62, 0.56);
      point(0.62, 0.56);
      indices.push(
        first,
        first + 1,
        first + 2,
        first + 2,
        first + 1,
        first + 3,
      );
    }
    const row = first + (level === 0 ? 2 : 0);
    point(cutout ? -0.02 : 0, 1);
    indices.push(row, row + 1, row + 2);
    if (cutout) {
      point(0.02, 1);
      indices.push(row + 2, row + 1, row + 3);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("shape", new T.Float32BufferAttribute(shape, 4));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return g;
}

export function benchmarkClump() {
  return blades(0, { clump: true });
}

export function createMeadow(options: MeadowOptions) {
  const { camera, canvas, season, source, daylight } = options;
  const initial = season === "overdraw" ? {...climates.spring, showBall:1, flowerCount:0} : climates[season];
  const values = {...initial};
  const collider = options.collider ?? new T.Mesh(
    new T.SphereGeometry(.46,32,20), new T.MeshStandardMaterial({color:0xfcf0d8, roughness:.26, metalness:.14}));
  if (!options.collider) collider.position.set(1.45,.4,1.25);
  const root = new T.Group();
  root.name = "Wind meadow";
  const travelerRoot = new T.Group();
  travelerRoot.name = "Meadow traveler";
  const grove = season === "grove";
  const target = new T.Vector3(0, grove ? 1.58 : 1.25, 0);
  const eye = new T.Vector3(
    0,
    grove ? 2.95 : season === "overdraw" ? 3.05 : 2.5,
    6.8,
  );
  const weather = weatherMap();
  const trees = woodland(values.treeCount);
  const scars = burnField(trees);
  const reach = new T.Vector3();
  const settings = Object.fromEntries(fieldControls.map(([key]) => [key, { value: values[key] }])) as Record<FieldKey, { value: number }>;
  const {strength: windBend, speed: windSpeed, ...shaderSettings} = settings;
  const uniforms = {
    ...shaderSettings,
    scarMap: { value: scars.map },
    cutWave: {value: new T.Vector4(0,0,0,0)},
    scarWindow: { value: scars.window },
    emberColor: { value: new T.Color(1,.16,.01) },
    bladeLight: { value: new T.Vector4(0,0,0,0) },
    fireCenter: { value: scars.warmth },
    shimmer: { value: 0 },
    clock: { value: 0 },
    strength: { value: 0.7 },
    flow: { value: new T.Vector2(0.87, -0.5) },
    reach: { value: reach },
    compactField: { value: 0 },
    daylight: { value: daylight.clone() },
    rootColor: {value:new T.Color()}, tipColor: {value:new T.Color()},
    dryRoot: {value:new T.Color()}, dryTip: {value:new T.Color()},
    solarTint: {value:new T.Color()},
    landscapeNoise: { value: weather },
    sun: { value: new T.Vector3(0.43, 0.195, -1).normalize() },
    sight: { value: new T.Vector4(0, 0, 0, -1) },
    trail: {
      value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 0)),
    },
    sphereContact: { value: new T.Vector4(0,0,0,0) },
  };
  const forest = createGrove(trees, uniforms, weather, options.renderer);
  root.add(...landscape(uniforms), trees, collider);
  const batches: T.InstancedMesh[] = [];
  const desktop = [9, 20, 76],
    mobile = [6, 14, 76];
  for (let level = 0; level < 4; level++) {
    const bloom = level === 3;
    const material = new T.ShaderMaterial({
      name: bloom ? "Meadow flowers" : "Wind-swept blades",
      side: T.DoubleSide,
      lights: level !== 2,
      uniforms: { ...uniforms, ...(level !== 2 && T.UniformsUtils.clone(T.UniformsLib.lights)) },
      defines: {
        ...(level < 2 || bloom ? { INTERACTIVE: 1 } : {}),
        ...(level === 2 ? { DISTANT_TUFT: 1 } : {}),
        ...(source && !bloom && level !== 2 ? { CUTOUT: 1 } : {}),
        ...(bloom ? { BLOSSOM: 1 } : {}),
      },
      vertexShader: bladeVertex,
      fragmentShader: bladeFragment,
    });
    if (source && !bloom) {
      // Link, don't copy: changing a map or the Unity inspector values
      // must affect near and distant blades in the very next draw.
      for (const name of [
        "_Wind",
        "_WindNoiseStrength",
        "_Color",
        "_NoiseMap",
        "_MainTex",
        "_Cutoff",
      ])
        material.uniforms[name] = source.uniforms[name];
      material.userData.unity = source.userData.unity;
    }
    const radius = Math.ceil((desktop[bloom ? 1 : level] * 1.2 + 4) / tileSize);
    const patch = new T.InstancedMesh(
      blades(level, {
        cutout: !!source && level !== 2,
        bloom,
        placements: options.placements,
      }),
      material,
      (2 * radius + 1) ** 2,
    );
    patch.frustumCulled = false;
    patch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    patch.count = 0;
    patch.renderOrder = level;
    batches.push(patch);
    root.add(patch);
  }
  // These meshes store roots or flat coordinates. Geometry diagnostics must
  // run the live vertex program, not draw their untransformed buffers.
  for (const mesh of root.children) {
    if (mesh instanceof T.Mesh && !mesh.userData.displayOnlySky)
      mesh.material.userData.previewDeformation = true;
  }
  const matrix = new T.Matrix4(),
    vp = new T.Matrix4(),
    previous = new T.Matrix4();
  const frustum = new T.Frustum(),
    bounds = new T.Box3();
  const coarse = matchMedia("(pointer:coarse)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const openingX = collider.position.x;
  let compact = false,
    ready = false;

  // A tile's rotation depends only on its integer coordinates. Keep unchanged
  // slots intact, including active data not yet uploaded by a hidden batch.
  const dirtyStart = batches.map(() => Infinity), dirtyEnd = batches.map(() => 0);
  const written = batches.map(() => 0);
  function placeTile(tier: number, i: number, j: number, x: number, z: number) {
    const batch = batches[tier], slot = batch.count++, data = batch.instanceMatrix.array;
    if (slot < written[tier] && data[16*slot+12] === x && data[16*slot+14] === z) return;
    const cell = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
    const turn = Math.imul(cell ^ (cell >>> 16), 0x7feb352d) >>> 30;
    matrix.makeRotationY(turn * Math.PI * 0.5).setPosition(x, 0, z);
    batch.setMatrixAt(slot, matrix);
    written[tier] = Math.max(written[tier], slot+1);
    dirtyStart[tier] = Math.min(dirtyStart[tier], slot);
    dirtyEnd[tier] = slot+1;
  }
  function place() {
    // Right-drag can move the orbit centre below the hillside.
    const floor = terrainHeight(camera.position.x, camera.position.z) + 0.78;
    camera.position.y = Math.max(floor, camera.position.y);
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const small = canvas.clientWidth <= 720 || coarse.matches;
    if (ready && vp.equals(previous) && compact === small) return;
    ready = true;
    previous.copy(vp);
    compact = small;
    reach.fromArray(compact ? mobile : desktop);
    reach.z *= settings.grassRange.value;
    // Mobile keeps the full horizon, but fewer tuft anchors survive.
    uniforms.compactField.value = compact ? 1 : 0;
    batches[2].geometry.setDrawRange(0, (compact ? compactTufts : counts[2]) * 3);
    batches[0].geometry.setDrawRange(
      0,
      Math.floor((compact ? .62 : 1) * counts[0] * settings.grassDensity.value) *
        (source ? 12 : 9),
    );
    frustum.setFromProjectionMatrix(vp);
    for (const batch of batches) batch.count = 0;
    const { x, z } = camera.position;
    const ix = Math.round(x / tileSize),
      iz = Math.round(z / tileSize);
    const radius = Math.ceil((reach.z + 3) / tileSize);
    for (let i = ix - radius; i <= ix + radius; i++)
      for (let j = iz - radius; j <= iz + radius; j++) {
        if (options.benchmark && Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
        const cx = i * tileSize,
          cz = j * tileSize;
        const dx = cx - x,
          dz = cz - z,
          distance = Math.sqrt(dx * dx + dz * dz);
        if (distance > reach.z + 3) continue;
        const y = terrainHeight(cx, cz);
        bounds.min.set(cx - 3, y - 2.6, cz - 3);
        bounds.max.set(cx + 3, y + 3.6, cz + 3);
        if (!frustum.intersectsBox(bounds)) continue;
        // The margin keeps a tile in the finer tier until its last extra
        // blades have shrunk to zero at the far side of the transition.
        const tier =
          distance < reach.x + 4 ? 0 : distance < reach.y + 4 ? 1 : 2;
        placeTile(tier, i, j, cx, cz);
        if (batches[3] && distance < reach.y + 4 && (i * 17 + j * 3) % 5 !== 0)
          placeTile(3, i, j, cx, cz);
      }
    for (let tier = 0; tier < batches.length; tier++) {
      const start = dirtyStart[tier], end = dirtyEnd[tier];
      if (start >= end) continue;
      const attribute = batches[tier].instanceMatrix;
      attribute.addUpdateRange(start*16, (end-start)*16);
      attribute.needsUpdate = true;
      dirtyStart[tier] = Infinity;
      dirtyEnd[tier] = 0;
    }
  }

  let clock = 0;
  function snapshot() {
    const savedClock = clock, savedWindTime = uniforms.clock.value;
    return () => {
      clock = savedClock;
      uniforms.clock.value = savedWindTime;
    };
  }
  const axis = new T.Vector3(0,1,0);
  let colorDirty = true;
  // Sample the same scrolling cloud field and canopy mask as windAt().
  // The cloud and canopy contribution only needs one CPU sample per actor.
  const characterLight = {
    fireCenter:uniforms.fireCenter, bladeLight:uniforms.bladeLight,
    emberColor:uniforms.emberColor, fireLight:uniforms.fireLight,
    sun:uniforms.sun, solarTint:uniforms.solarTint, daylight:{value:new T.Vector2()},
  };
  const {width,height} = weather.image;
  const data = weather.image.data!;
  function sample(u:number,v:number,channel:number) {
    const x=(u-Math.floor(u))*width-.5, y=(v-Math.floor(v))*height-.5;
    const i=Math.floor(x), j=Math.floor(y);
    const x0=(i+width)%width, x1=(i+1)%width;
    const y0=(j+height)%height*width, y1=(j+1)%height*width;
    const mix=T.MathUtils.lerp;
    return mix(
      mix(data[4*(y0+x0)+channel],data[4*(y0+x1)+channel],x-i),
      mix(data[4*(y1+x0)+channel],data[4*(y1+x1)+channel],x-i),y-j,
    ) / 255;
  }
  function shadeTraveler() {
    const foot=uniforms.trail.value[0], light=characterLight.daylight.value;
    light.copy(uniforms.daylight.value);
    if (uniforms.sight.value.w < 0) return;
    const u=foot.x*.012, v=foot.y*.016, t=uniforms.clock.value*.036;
    const wind=uniforms.flow.value;
    const noise=T.MathUtils.lerp(sample(u,v,0),sample(u-t*wind.x,v-t*wind.y,0),.42*Math.min(1,uniforms.strength.value));
    const cloud=T.MathUtils.lerp(.52,T.MathUtils.smoothstep(noise,.31,.76),settings.cloudShade.value);
    const cover=sample(u,v,3)*settings.canopyShade.value*
      (1-T.MathUtils.smoothstep(Math.max(Math.abs(foot.x),Math.abs(foot.y)),31,41));
    light.x *= T.MathUtils.clamp(.84+.26*cloud-.76*cover,.1,1.1);
    light.y *= 1-.17*cover;
  }
  function lighting() {
    const {sun, solarTint, rootColor, tipColor, dryRoot, dryTip} = uniforms;
    if (colorDirty) {
      const mix = settings.seasonMix.value;
      const rootHue = settings.rootHue.value / 360, tipHue = settings.tipHue.value / 360;
      rootColor.value.setRGB(.006+.028*mix,.043+.007*mix,.031-.023*mix).offsetHSL(rootHue,0,0);
      tipColor.value.setRGB(.026+.364*mix,.27+.105*mix,.086-.054*mix).offsetHSL(tipHue,0,0);
      dryRoot.value.setRGB(.03+.095*mix,.072-.025*mix,.014-.01*mix).offsetHSL(rootHue,0,0);
      dryTip.value.setRGB(.41+.66*mix,.52-.035*mix,.034+.045*mix).offsetHSL(tipHue,0,0);
      const warmth = settings.sunWarmth.value;
      solarTint.value.setRGB(1+.32*warmth,1-.07*Math.abs(warmth),1-.55*warmth);
      colorDirty = false;
    }
    const x = Math.min(.43, camera.aspect * .33);
    const elevation = Math.atan2(compact ? .136 : .195, Math.hypot(1,x)) + settings.sunTilt.value*T.MathUtils.DEG2RAD;
    sun.value.set(x,0,-1).normalize().applyAxisAngle(axis, settings.sunHeading.value*T.MathUtils.DEG2RAD);
    sun.value.y = Math.tan(elevation);
    sun.value.normalize();
    uniforms.daylight.value.set(daylight.x*settings.sunPower.value, daylight.y*settings.skyPower.value);
  }
  function update(time: number, wind = windBend.value) {
    collider.visible = values.showBall > .5;
    trees.count = values.treeCount;
    batches[3].geometry.setDrawRange(0, values.flowerCount * 33);
    // Wind can stop or change speed without freezing footprints or jumping phase.
    if (time < clock) uniforms.clock.value = time * windSpeed.value;
    else uniforms.clock.value += (time - clock) * windSpeed.value;
    clock = time;
    if (source) {
      const [x, y, z, power] = source.uniforms._Wind.value;
      const horizontal = Math.hypot(x, z);
      const ratio = horizontal / Math.max(0.001, Math.hypot(horizontal, y));
      uniforms.flow.value
        .set(x, -z)
        .normalize()
        .multiplyScalar(Math.sign(power));
      wind =
        ratio * (windBend.value / initial.strength) *
        Math.min(
          1.7,
          (Math.abs(power) / 30) *
            (0.34 + 0.037 * source.uniforms._WindNoiseStrength.value),
        );
    }
    // Retain the direction and timing of the study without sweeping the
    // entire viewport at full amplitude when reduced motion is requested.
    uniforms.strength.value = reduced.matches ? wind * 0.28 : wind;
    if (collider.visible) {
      collider.position.x = openingX * Math.min(1, camera.aspect);
      const r = options.radius ?? 1;
      uniforms.sphereContact.value.set(
        collider.position.x,
        collider.position.z,
        r * r,
        (options.push ?? 40) * 0.023,
      );
    } else uniforms.sphereContact.value.w = 0;
    if (!source) uniforms.flow.value.set(.87, -.5);
    const a = settings.windAngle.value * Math.PI / 180;
    const flow = uniforms.flow.value, x = flow.x, y = flow.y;
    flow.set(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));
    place();
    lighting();
    forest.update(camera, frustum, compact);
    shadeTraveler();
  }
  // The inspector stores the destination; only the GPU-facing values blend.
  // Never restart the transition on unrelated inspector redraws.
  let blend: { start: FieldValues; elapsed: number } | undefined;
  const eventsChanged = new EventTarget();
  function configure(key: FieldKey, value: number) {
    if (values[key] === value) return;
    values[key] = value;
    if (!blend) settings[key].value = value;
    if (key === "grassDensity" || key === "grassRange") ready = false;
    colorDirty = true;
    eventsChanged.dispatchEvent(new Event("change"));
  }
  function transition() {
    const start = {...values};
    for (const [key] of fieldControls) start[key] = settings[key].value;
    blend = {start,elapsed:0};
  }
  function advanceClimate(dt:number, paused:boolean) {
    if (!blend) return;
    blend.elapsed += dt;
    const t = paused || reduced.matches ? 1 : T.MathUtils.smoothstep(blend.elapsed, 0, .36);
    for (const [key] of fieldControls) {
      const value = T.MathUtils.lerp(blend.start[key], values[key], t);
      if ((key === "grassDensity" || key === "grassRange") && value !== settings[key].value) ready = false;
      settings[key].value = value;
    }
    colorDirty = true;
    if (t === 1) blend = undefined;
  }
  function dispose() {
    root.removeFromParent();
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.dispose();
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    forest.dispose();
    scars.map.dispose();
    weather.dispose();
  }
  return { root, travelerRoot, eye, target, trees, scars, uniforms, characterLight, initial, values, eventsChanged, transition, advanceClimate, configure, update, snapshot, dispose };
}
