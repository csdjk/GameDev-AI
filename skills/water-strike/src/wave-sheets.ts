import * as T from "three";
import { clamp, ease, random } from "../../tide-cut/src/motion";
import { paintFoam } from "../../tide-cut/src/brush";
import { fragmentShader, vertexShader } from "./currents";
import { rollBrush } from "./spray";
import { birth, head, type Track, type Wave } from "./wave-paths";
import type { WaterSettings } from "./index";

const { cos, sin, PI, max } = Math;
const V = T.Vector3;

// Shared frame for the inked surface, the painted breakers and the droplet
// emitters. Reconstruct it from the curve, never from a previous draw call.
function movingFrame(track: Track) {
  const p = new V(),
    n = new V(),
    across = new V(),
    forward = new V();
  const next = new V(),
    temp = new V(),
    steel = new V();
  function pointAt(w: Wave, u: number, f: number, point: T.Vector3, rail: T.Vector3) {
    w.shape(u, f, point, rail);
    if (w.anchor !== undefined && f < w.anchor + 3) {
      const attach = 1 - ease(w.anchor, w.anchor + 3, f);
      const t = Math.min(f, birth(w, u));
      point.lerp(track.at(t, "tip", steel), attach);
      rail.lerp(track.axis(t, steel), attach);
    }
  }
  function place(w: Wave, u: number, f: number) {
    pointAt(w, u, f, p, n);
    const du = u < 0.997 ? 0.002 : -0.002;
    pointAt(w, u + du, f, next, temp);
    forward.subVectors(next, p).multiplyScalar(Math.sign(du)).normalize();
    across.crossVectors(forward, n).normalize();
    n.crossVectors(across, forward);
    p.y = max(0.022, p.y);
  }
  return { place, p, n, forward, across };
}

type Section = ReturnType<typeof movingFrame>;
function sheet(w: Wave, layer: number, field: Section, settings: WaterSettings) {
  const count = w.curls >= 15 ? 144 : w.curls < 7 ? 60 : 100;
  const rows = 5;
  const geometry = new T.PlaneGeometry(1, 1, count, rows);
  const pos = geometry.getAttribute("position") as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const uniforms = {
    flow: { value: 0 },
    drain: { value: 0 },
    flash: { value: 0 },
    layer: { value: [0, -0.79, 0.81][layer] },
  };
  const material = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: T.DoubleSide });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Breaking sheet";
  mesh.frustumCulled = false;
  const { p, n, across } = field,
    point = new V();
  function draw(f: number) {
    const end = head(w, f - 0.34 * layer) - 0.021 * layer;
    const start = 0.025 * layer + 0.64 * ease(w.peak - 1, w.end, f);
    mesh.visible = f > w.start && f < w.end && end > start + 0.005;
    if (!mesh.visible) return;
    const age = f - w.start;
    const drain = (uniforms.drain.value = ease(w.fade, w.end, f));
    uniforms.flow.value = age * 0.184;
    uniforms.flash.value = 1 - ease(w.peak - 0.32, w.peak + 6, f);
    for (let i = 0; i <= count; i++) {
      const a = i / count,
        u = start + a * (end - start);
      field.place(w, u, f);
      const taper = max(0, sin(PI * a)) ** 0.44;
      const wave = sin(21 * u - age * 0.28);
      const roll = sin(47 * u - age * 0.39);
      const life = ease(0, 1.9, age) * (1 - 0.47 * drain);
      let width = w.width * settings.waveWidth * (0.93 + 0.09 * wave + 0.046 * roll) * life;
      if (layer) {
        const oscillation = sin(u * 15 - age * 0.19 + 2.4 * layer);
        p.addScaledVector(n, (layer === 1 ? -1 : 1) * width * (0.46 + 0.095 * oscillation));
        p.addScaledVector(across, 0.18 * width * oscillation);
        width *= layer === 1 ? 0.205 : 0.123;
      }
      width *= taper;
      for (let j = 0; j <= rows; j++) {
        const h = 0.5 - j / rows;
        point.copy(p).addScaledVector(n, width * h);
        point.addScaledVector(across, width * (0.24 - 1.15 * h * h) * (0.56 + 0.28 * wave));
        pos.setXYZ(i + j * (count + 1), point.x, max(0.014, point.y), point.z);
      }
    }
    pos.needsUpdate = true;
  }
  return { mesh, draw };
}

function crests(waves: Wave[], field: Section, settings: WaterSettings) {
  const root = new T.Group(),
    rand = random(72);
  const geometry = new T.PlaneGeometry(1, 1, 12, 6);
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i) + 0.31;
    pos.setXYZ(i, x, y - 0.38 * x * x, 0.18 * y * y);
  }
  const marks = waves.flatMap(w =>
    Array.from({ length: w.curls }, (_, j) => {
      const u = (j + 0.25 + 0.49 * rand()) / w.curls;
      const brush = j % 5 === 2 ? 0 : j % 6 === 4 ? 1 : 2;
      const big = brush !== 2;
      return {
        w,
        u,
        brush,
        big,
        inner: j % 6 === 3,
        rise: 0.24 + 0.51 * rand(),
        size: (0.57 + 0.54 * rand()) * (big ? 1.47 : 1),
      };
    }),
  );
  // Each brush is shared across the technique. Vertices bow around the
  // moving section; each instanced curl retains its own tilt and phase.
  const batches = [0, 1, 2].map(style => {
    const map = style === 0 ? rollBrush() : paintFoam(style - 1);
    const mat = new T.MeshBasicMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.43,
      alphaToCoverage: true,
      color: new T.Color(1.38, 1.56, 1.8),
    });
    const mesh = new T.InstancedMesh(geometry, mat, marks.filter(m => m.brush === style).length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  });
  const basis = new T.Matrix4(),
    obj = new T.Object3D();
  const { p, n, forward, across } = field;
  function draw(f: number) {
    for (const batch of batches) batch.count = 0;
    for (const mark of marks) {
      const { w, u, inner, brush, rise, big } = mark;
      const age = f - birth(w, u);
      const life = ease(0.08, 2.2, age) * (1 - ease(w.fade - 1 + u * 3, w.end - 4 + u * 4, f));
      if (life < 0.005 || f >= w.end) continue;
      field.place(w, Math.min(1, u + 0.036 * ease(0, 9, age)), f);
      if (inner) n.negate();
      obj.position
        .copy(p)
        .addScaledVector(n, w.width * settings.waveWidth * (0.28 + 0.052 * cos(age * 0.4 + 14 * u)));
      n.y += rise;
      across.crossVectors(forward, n).normalize();
      n.crossVectors(across, forward);
      obj.quaternion.setFromRotationMatrix(basis.makeBasis(forward, n, across));
      obj.rotateZ(0.14 * sin(age * 0.26 + 18 * u));
      const scale = life * mark.size * T.MathUtils.clamp(w.width, 0.29, 1.26);
      obj.scale.set(
        scale,
        scale * settings.foamHeight * (big ? 0.76 : 0.59 + 0.13 * sin(age * 0.36)),
        scale * 0.63,
      );
      obj.updateMatrix();
      // Ground the lowest corner as a wheel or a curling breaker hits the floor.
      // The same transform is used by the floor reflection.
      const m = obj.matrix.elements;
      const support = 0.5 * Math.abs(m[1]) + (m[5] > 0 ? 0.29 : 0.81) * Math.abs(m[5]) + 0.105 * Math.abs(m[9]);
      m[13] = max(support + 0.008, m[13]);
      const batch = batches[brush];
      batch.setMatrixAt(batch.count++, obj.matrix);
    }
    for (const batch of batches) {
      batch.visible = batch.count !== 0;
      if (batch.visible) batch.instanceMatrix.needsUpdate = true;
    }
  }
  return { root, draw };
}

// Sharp-edged beads travel under gravity from their actual release sections.
// Gentle forms replace the throw with thin rain or nearly suspended drops.
function droplets(waves: Wave[], field: Section, settings: WaterSettings, style: "rain" | "calm" | "spray") {
  const rand = random(2781),
    data: number[][] = [];
  const { p, n, forward, across } = field;
  const speed = new V(),
    start = new V();
  for (const w of waves) {
    const groups = Math.max(7, w.curls * 3);
    for (let i = 0; i < groups; i++) {
      const u = (i + rand()) / groups;
      const f = birth(w, u) + 0.35 + rand() * (w.fade - w.peak) * 0.66;
      field.place(w, u, f);
      start.copy(p).addScaledVector(n, w.width * 0.35);
      const s = 0.49 + 0.51 * clamp(w.width);
      speed
        .copy(forward)
        .multiplyScalar(s * (1.4 + 3.8 * rand()))
        .addScaledVector(n, 1.8 * rand())
        .addScaledVector(across, rand() - 0.5);
      speed.y += 2.14 * s;
      const count = i % 4 === 1 ? 17 : 6;
      for (let j = 0; j < count; j++) {
        data.push([
          start.x + (rand() - 0.5) * 0.14,
          start.y + (rand() - 0.5) * 0.14,
          start.z + (rand() - 0.5) * 0.14,
          speed.x + (rand() - 0.5) * 2.63,
          speed.y + (rand() - 0.35) * 3.2,
          speed.z + (rand() - 0.5) * 2.63,
          f + rand() * 2,
          0.041 * s * (0.22 + rand() ** 3),
          0.18 + 0.52 * rand(),
          rand(),
          14.6,
          1,
        ]);
      }
    }
  }
  if (style === "rain" || style === "calm") {
    const quiet = style === "calm";
    for (let i = 0; i < (quiet ? 220 : 680); i++) {
      const a = TAU * rand(),
        r = 1.25 + 3.2 * rand();
      data.push([
        r * cos(a),
        quiet ? 0.15 + rand() * 2.95 : 3.5 + rand() * 2.6,
        r * sin(a),
        quiet ? 0 : -0.45,
        quiet ? 0.38 : -7.5 - rand() * 3.5,
        quiet ? 0 : 0.17,
        quiet ? 32 + rand() * 32 : 44 + rand() * 37,
        0.011 + rand() ** 3 * 0.025,
        quiet ? 1.05 : 0.65,
        rand(),
        quiet ? 3.5 : 1.8,
        quiet ? 1 : 4.1,
      ]);
    }
  }
  let first = Infinity,
    last = 0;
  for (const drop of data) {
    first = Math.min(first, drop[6]);
    last = Math.max(last, drop[6] + 30 * drop[8]);
  }
  for (let i = data.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [data[i], data[j]] = [data[j], data[i]];
  }
  const geom = new T.InstancedBufferGeometry(),
    quad = new T.PlaneGeometry(2, 2);
  geom.setIndex(quad.index);
  geom.setAttribute("position", quad.attributes.position);
  const buf = new T.InstancedInterleavedBuffer(new Float32Array(data.flat()), 12);
  for (const [key, length, offset] of [
    ["origin", 3, 0],
    ["velocity", 3, 3],
    ["birth", 4, 6],
    ["force", 2, 10],
  ] as const) {
    geom.setAttribute(key, new T.InterleavedBufferAttribute(buf, length, offset));
  }
  const frame = { value: 0 };
  const mat = new T.ShaderMaterial({
    uniforms: { frame },
    vertexShader: `
      attribute vec3 origin,velocity;
      attribute vec4 birth;
      attribute vec2 force;
      uniform float frame;
      varying vec2 st;
      varying float tone;
      void main(){
        float t=(frame-birth.x)/30.;
        vec3 p=origin+velocity*t-vec3(0.,.5*force.x*t*t,0.);
        st=position.xy; tone=birth.w;
        if(t<=0.||t>birth.z||p.y<0.){
          gl_Position=vec4(2.,2.,2.,1.); return;
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        vec2 a=(modelViewMatrix*vec4(velocity-vec3(0.,force.x*t,0.),0.)).xy;
        float r=birth.y*(1.-smoothstep(.53,1.,t/birth.z));
        vec2 d=normalize(a+vec2(.001));
        v.xy+=r*(vec2(d.y,-d.x)*st.x+d*st.y*force.y*(1.+.21*length(a)));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying vec2 st;
      varying float tone;
      void main(){
        vec2 v=vec2(st.x*(1.29-.48*st.y)+.17*st.y*st.y,st.y);
        float d=dot(v,v); if(d>1.)discard;
        vec3 c=mix(vec3(.024,.41,1.2),vec3(1.65,2.,2.34),step(-.4,v.x+tone*.59));
        gl_FragColor=vec4(mix(c,vec3(.002,.011,.036),smoothstep(.52,.89,d)),1.);
      }`,
  });
  const mesh = new T.Mesh(geom, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number) {
      frame.value = f;
      geom.instanceCount = Math.floor((data.length * settings.spray) / 1.5);
      mesh.visible = f > first && f < last;
    },
  };
}
const TAU = PI * 2;

export function breakingWater(
  waves: Wave[],
  track: Track,
  settings: WaterSettings,
  style: "rain" | "calm" | "spray",
) {
  const field = movingFrame(track);
  const sheets = waves.flatMap(w => Array.from({ length: w.layers }, (_, i) => sheet(w, i, field, settings)));
  const foam = crests(waves, field, settings),
    drops = droplets(waves, field, settings, style);
  const root = new T.Group();
  root.add(...sheets.map(s => s.mesh), foam.root, drops.mesh);
  return {
    root,
    draw(f: number) {
      for (const s of sheets) s.draw(f);
      foam.draw(f);
      drops.draw(f);
    },
  };
}
