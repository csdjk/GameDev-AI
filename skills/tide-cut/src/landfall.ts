import * as T from "three";
import { aboveLake, landing } from "./surface";
import { brine } from "./brine";
import { beads } from "./breaker";
import { rain } from "./rain";
import { PI, cos, sin, ease, random, clamp } from "./motion";
import type { Options } from "./torrent";

// On the last hit water is displaced up and out in three directions.
// A low sheet runs back across the surface after the high fan has fallen.
// birth, seconds, ink map, side, reach, width, height, depth, tip shear
const jets = [
  [5.096, 0.531, 1, 1, 1.449, 2.81, 2.141, 5.132, 0.316],
  [5.111, 0.482, 3, -1, 0.44, 4.63, 2.908, 5.736, 0.377],
  [5.161, 0.603, 2, -1, 1.744, 4.215, 1.66, 6.124, -0.29],
  [5.242, 0.916, 1, -1, 2.721, 4.536, 0.794, 6.576, -0.32],
  [5.274, 0.848, 3, 1, 1.143, 3.995, 0.914, 6.881, 0.247],
];
// The same moving surface supplies the launch positions and velocities
// of the droplets. Adjacent tongues receive different portions of the impulse.
function fanPoint(
  k: number,
  age: number,
  u: number,
  y: number,
  foam: number,
  out: T.Vector3,
) {
  const [, , , side, reach, width, height, z, shear] = jets[k];
  const crest = ease(0.17, 0.88, y);
  const phase = k * 2.187 + u * 11.139;
  const surge =
    sin(phase) + 0.49 * cos(phase * 2.225 + 3.13) + 0.235 * sin(phase * 4.027);
  const lag = (0.5 + 0.43 * cos(phase * 0.732 + 1.72)) * crest * 0.103;
  const local = clamp((age - lag) / (1 - lag));
  const run = 1 - (1 - age) ** 2.82;
  const pulse = sin(PI * Math.pow(local, 0.693 + 0.108 * sin(phase * 1.57)));
  const spread = ease(0.0, 0.59, age);
  const h = y - 0.194,
    base = ease(0.09, 0.341, y),
    x = u - 0.5;
  const curl =
    sin(k * 2.5 + age * 5 + 6 * u + 9 * y) +
    0.47 * cos(15 * y + 11 * u - age * 7);
  const fan = x * width * (0.491 + 0.438 * spread + 0.39 * y) * side;
  // A lifted lobe rolls back on itself as the air penetrates the rim.
  const turn = sin(phase * 0.412 + 2.87 * k - 0.65);
  const hook =
    turn *
    height *
    crest *
    (0.096 + 0.158 * ease(0.34, 0.88, y)) *
    (ease(0.084, 0.498, local) - 0.574 * ease(0.55, 0.89, local));
  const dx =
    fan +
    height * h * shear * y +
    run * y * y * (0.28 + 0.207 * curl + 0.093 * surge);
  const depth =
    z +
    0.761 * y * y * sin(k * 2.129 + u * 4.8 + local * 0.5) +
    0.437 * run +
    0.087 * curl +
    crest * surge * 0.187;
  const top =
    height *
    foam *
    h *
    pulse *
    base *
    (1 - 0.576 * ease(0.389, 0.842, age)) *
    (1 + crest * (0.069 * surge - 0.024));
  return out.set(
    4.266 +
      run * side * reach +
      dx * (0.3 + 0.7 * run) +
      0.094 * y * curl +
      hook,
    -aboveLake(0, depth) +
      0.059 -
      0.119 * run +
      top +
      0.095 * curl * pulse * base -
      0.07 * x * x,
    depth,
  );
}

// Pick the narrow tips in the painted crest. Each releases a leader and
// a few smaller beads at slightly different times, before the skin folds.
const tips = [
  [0, 416, 46],
  [0, 299, 99],
  [0, 229, 143],
  [1, 98, 91],
  [1, 206, 65],
  [1, 292, 63],
  [1, 349, 77],
  [1, 421, 76],
  [2, 119, 133],
  [2, 222, 78],
  [2, 315, 79],
  [2, 392, 103],
  [3, 405, 65],
  [3, 292, 104],
  [4, 106, 97],
  [4, 222, 59],
];

function peel() {
  const seed = random(12461),
    point = new T.Vector3();
  const stream = tips.flatMap(([k, x, y], i) =>
    Array.from({ length: 5 }, (_, j) => {
      const age = 0.071 + 0.132 * seed() + 0.027 * j + 0.013 * (i % 3);
      const u = x / 512 + 0.018 * (seed() - 0.5),
        v = 1 - y / 384 + 0.038 * (seed() - 0.5);
      const [at, duration] = jets[k];
      const origin = fanPoint(k, age, u, v, 1, new T.Vector3());
      const restY = fanPoint(k, age, u, v, 0, point).y;
      const velocity = fanPoint(k, age + 0.002, u, v, 1, new T.Vector3())
        .sub(fanPoint(k, age - 0.002, u, v, 1, point))
        .multiplyScalar(1 / (duration * 0.004));
      velocity.x = 3.4 * Math.tanh(velocity.x / 4) + (seed() - 0.5) * 3.9;
      velocity.y = 2.733 + 4.48 * Math.tanh(velocity.y / 6.19) + 2.843 * seed();
      velocity.z += (seed() - 0.5) * 4.7;
      return {
        origin,
        restY,
        velocity,
        birth: at + age * duration,
        gravity: 25 + 8.5 * seed(),
        radius: j === 0 ? 0.032 + 0.017 * seed() : 0.011 + 0.019 * seed() ** 2,
      };
    }),
  );
  return stream;
}
export function landfall(art: T.Texture[]) {
  const group = new T.Group();
  const columns = 46,
    rows = 33;
  const fans = jets.map((j, i) => {
    const mat = new T.ShaderMaterial({
      uniforms: {
        map: { value: art[j[2]] },
        age: { value: 0 },
        seed: { value: 1.49 * i },
      },
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true,
      forceSinglePass: true,
      vertexShader: `
        varying vec2 st;
        void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        varying vec2 st;
        uniform sampler2D map;
        uniform float age,seed;
        ${brine}
        void main(){
          vec2 q=vec2(st.x*13.+seed,st.y*7.-age*2.9);
          float f=ridge(q,age+seed);
          float micro=noise(q*3.76+1.61*f);
          vec2 p=st+vec2(f-.5,micro-.5)*vec2(.043,.026);
          vec4 c=texture2D(map,p);
          float tear=smoothstep(.153,.46,age)*smoothstep(.425,.781,st.y);
          float thread=noise(st*vec2(28.2,5.6)+seed+vec2(f,1.23*f-age*3.8));
          float hole=smoothstep(.512,.775,.65*thread+.35*micro)*tear;
          float neck=1.-smoothstep(.016,.094,abs(p.y-.683-.105*(f-.5)-.039*sin(18.85*p.x+seed+age*6.)));
          float wear=f*.64+.231*micro+.128*thread+.397*hole+tear*(.114+neck*.249)+.65*smoothstep(.23,.937,age*(.735+.489*st.y)+.072*(micro-.5))
                     +.329*(1.-smoothstep(0.,.229,age))+.08*p.y;
          float edge=cut(wear,.833);
          float vein=cut(thread+.21*f-.22*p.y,.688);
          c.rgb=mix(c.rgb,c.rgb*vec3(.071,.581,.824),vein*.891);
          c.rgb=mix(c.rgb,vec3(.004,.025,.071),edge*.78);
          c.rgb*=vec3(.539,.787,.971)+vec3(.529,.258,.113)*smoothstep(.18,.553,p.y);
          c.rgb+=vec3(.046,.202,.212)*smoothstep(.62,.716,f);
          if(c.a<.077||st.y<.061||wear>.862)discard;
          gl_FragColor=vec4(c.rgb,c.a*smoothstep(.007,.087,age));
        }`,
    });
    const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, columns, rows), mat);
    // Keep the near rim just above each corresponding receding wave.
    mesh.renderOrder = 12.25 + i;
    mesh.frustumCulled = false;
    (mesh.geometry.attributes.position as T.BufferAttribute).setUsage(
      T.DynamicDrawUsage,
    );
    group.add(mesh);
    return mesh;
  });
  const rand = random(3019);
  const spray = Array.from({ length: 534 }, () => {
    const a = rand() * PI * 2;
    const speed = 0.6 + rand() * 2.76;
    const sideways = sin(a) * speed;
    return {
      delay: 0.06 + rand() * 0.368,
      y: 1.17 + 4.66 * rand() + 1.481 * rand() ** 3,
      x: sideways * 1.83 - 1.91,
      z: cos(a) * speed,
      r: 0.008 + 0.042 * rand() ** 3.4,
      drag: 0.49 + rand() * 0.397,
    };
  });
  const lace = peel();
  const rings = rain(lace.length);
  group.add(rings.mesh);
  const drops = beads(spray.length + lace.length);
  group.add(drops);
  const bead = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    velocity = new T.Vector3(),
    tip = new T.Vector3();
  function draw(t: number, params: Options) {
    group.visible = t > 5.087 && t < 6.93;
    if (!group.visible) return;
    jets.forEach(([at, duration], k) => {
      const age = (t - at) / duration,
        m = fans[k];
      m.visible = age > 0 && age < 1;
      if (!m.visible) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = (i % (columns + 1)) / columns,
          y = 1 - Math.floor(i / (columns + 1)) / rows;
        fanPoint(k, age, u, y, params.foam, tip);
        p.setXYZ(i, tip.x, tip.y, tip.z);
      }
      p.needsUpdate = true;
      m.material.uniforms.age.value = age;
    });
    let n = 0;
    for (const f of spray) {
      const age = t - 5.065 - f.delay;
      if (age <= 0 || age >= f.drag) continue;
      const r =
        f.r * ease(0.014, 0.148, age) * (1 - ease(f.drag * 0.54, f.drag, age));
      const g = 9.7;
      velocity.set(f.x * params.spray, f.y * params.foam, f.z * params.spray);
      bead.position
        .set(4.248, -2.27, 5.725)
        .addScaledVector(velocity, age + 0.092);
      bead.position.y -= g * age * age;
      if (aboveLake(bead.position.y, bead.position.z) < 0) continue;
      velocity.y -= g * age * 2;
      bead.scale.set(r, r * (1.388 + 0.217 * velocity.length()), r);
      bead.quaternion.setFromUnitVectors(up, velocity.normalize());
      bead.updateMatrix();
      drops.setMatrixAt(n++, bead.matrix);
    }
    for (const { origin, restY, velocity: v, birth, gravity, radius } of lace) {
      const dt = t - birth;
      if (dt <= 0) continue;
      const py = restY + (origin.y - restY) * params.foam;
      velocity.set(
        v.x * params.spray,
        v.y * Math.sqrt(params.foam),
        v.z * params.spray,
      );
      const hit = landing(py, origin.z, velocity.y, velocity.z, gravity);
      if (hit <= 0) continue;
      if (dt >= hit) {
        rings.add(
          origin.x + velocity.x * hit,
          origin.z + velocity.z * hit,
          dt - hit,
          radius,
        );
        continue;
      }
      const r =
        radius * ease(0, 0.041, dt) * (1 - 0.55 * ease(0.37, 1, dt / hit));
      bead.position.set(origin.x, py, origin.z).addScaledVector(velocity, dt);
      bead.position.y -= 0.5 * gravity * dt * dt;
      if (aboveLake(bead.position.y, bead.position.z) < 0) continue;
      velocity.y -= gravity * dt;
      bead.scale.set(r, r * (1 + 0.151 * velocity.length()), r);
      bead.quaternion.setFromUnitVectors(up, velocity.normalize());
      bead.updateMatrix();
      drops.setMatrixAt(n++, bead.matrix);
    }
    rings.finish();
    drops.count = n;
    drops.visible = n > 0;
    if (n) drops.instanceMatrix.needsUpdate = true;
  }
  return {
    group,
    draw,
    dispose() {
      drops.dispose();
      rings.mesh.dispose();
    },
  };
}
