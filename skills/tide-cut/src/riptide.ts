import * as T from "three";
import { aboveLake, lakePlane } from "./surface";
import { sin, cos, PI, ease, random } from "./motion";
import { brine } from "./brine";
import { type Plane, flowFrame, current, section } from "./river-path";
import { beads } from "./breaker";
import type { Options } from "./torrent";

// Fold the central sheet back against the current. Smaller sheets break
// along its sides with fine streaks in the spray.
const sheetsProfile = [
  [0, 1.32, 0.89, 0.12],
  [1.07, 0.81, 0.82, 0.13],
  [-1.12, 0.77, 0.85, 0.14],
  [2.37, 0.39, 0.91, 0.23],
  [-2.06, 0.45, 0.91, 0.26],
  [0.32, 0.148, 1.38, 0.31],
  [-0.44, 0.13, 1.53, 0.29],
  [1.6, 0.137, 1.22, 0.37],
  [-1.59, 0.157, 1.22, 0.43],
  [2.38, 0.069, 1.25, 0.27],
  [-2.48, 0.071, 1.29, 0.19],
];
const cols = 192;
export function riptide(time: T.IUniform<number>) {
  const group = new T.Group();
  const travel = { value: new T.Vector2() };
  const sheets = sheetsProfile.map((_, index) => {
    const loose = index >= 5;
    const rows = loose ? 1 : 10;
    const geo = new T.PlaneGeometry(1, 1, cols, rows);
    (geo.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time, layer: { value: index }, travel },
      vertexShader: `
        varying vec2 st;
        varying float waterline;
        void main(){
          vec3 world=(modelMatrix*vec4(position,1.)).xyz;
          waterline=${lakePlane};
          st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        uniform vec2 travel;
        uniform float time,layer;
        varying vec2 st;
        varying float waterline;
        ${brine}
        void main(){
          float u=mix(travel.x,travel.y,st.x)-time*.63;
          float v=st.y;
          float k=layer*4.79;
          float pulse=.5+.5*sin(23.*u+k+1.5*sin(11.*u));
          float foam=noise(vec2(31.*u+k,v*3.7+.71*pulse));
          float ice=ridge(vec2(u*46.+k,v*4.29+1.12*foam),time);
          float film=waterline+.178*(foam-.5)+.138*(1.-smoothstep(4.29,4.56,time));
          float wet=ice+.39*v-.26*pulse+.21*foam;
          float thin=1.-smoothstep(0.,.13,st.x)+smoothstep(.86,.989,st.x);
          float churn=.5+.5*cos(19.6*u+k+.771*foam);
          float air=.244*thin+.172*(1.-pulse)+.51*smoothstep(5.104,5.398,time);
          air+=.167*smoothstep(.09,.64,churn);
          vec3 c;
          float missing;
          if(layer<4.99){
            float tip=v+.64*ice-.18*foam;
            missing=max(tip+air-1.16,wet+air-.924);
            c=mix(navy,lake,cut(v+.19*foam,.242));
            c=mix(c,ink,line(v-.316-.11*foam,.026+.018*pulse));
            c=mix(c,glass,line(v-.247-.13*foam,.047));
            float border=.416*v+.55*foam+.21*ice+.128*pulse;
            c=mix(c,rim,cut(border,.689));
            c=mix(c,pearl,cut(border,.763));
            c=mix(c,pearl,cut(tip+.22*pulse,.89));
            c=mix(c,glass,cut(ice+.19*v,.697)*.76);
            c=mix(c,navy,line(ice+.19*v-.725,.018)*.84);
            c=mix(c,ink,max(cut(tip+air,1.122),cut(wet+air,.891)));
            c=mix(c,pearl,cut(wet+air,.906));
          }else{
            missing=.279*thin+.121+foam+.479*(1.-pulse)+.166*churn-.946;
            c=mix(blue,rim,cut(v+.26*ice,.42));
            c=mix(c,pearl,cut(v-.18*foam,.39));
            c=mix(c,ink,line(v,.112));
          }
          float retreat=(1.-smoothstep(3.34,3.589,mix(travel.x,travel.y,st.x)))*smoothstep(3.61,3.92,time);
          c=mix(c,c*vec3(.417,.582,.743)+vec3(.045,.066,.088),retreat);
          if(film<-.012||missing>.0)discard;
          gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        }`,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { geo, rows, loose };
  });
  const v = new T.Vector3();
  const rand = random(70137);
  const samples = Array.from({ length: 916 }, () => ({
    at: 3.184 + rand() * 2.151,
    life: 0.219 + 0.473 * rand(),
    a: (rand() - 0.5) * PI * 1.47,
    rate: 0.174 + 0.88 * rand(),
    along: rand(),
    size: 0.004 + 0.036 * rand() ** 2.8,
  }));
  // A few detached pearls continue down as the ribbon lifts behind the tip.
  const drain = Array.from({ length: 113 }, () => ({
    at: 3.826 + 0.62 * rand(),
    a: 2 * PI * rand(),
    r: 0.006 + 0.028 * rand() ** 2.36,
    width: 0.076 + 0.153 * rand(),
    pace: 0.156 + 0.249 * rand(),
  }));
  const spray = beads(samples.length + drain.length);
  group.add(spray);
  const pellet = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    emitter = section();
  function draw(t: number, planes: Plane[], params: Options) {
    const tail = planes[0].s,
      lead = planes[cols].s;
    travel.value.set(tail, lead);
    for (let i = 0; i <= cols; i++) {
      const { s, r, up, across, p, forward } = planes[i];
      const u = i / cols;
      const fade = ease(0, 0.14, u) * (1 - ease(0.916, 1, u));
      for (let k = 0; k < sheets.length; k++) {
        const [a, height, root, wrinkle] = sheetsProfile[k];
        const { geo, loose, rows } = sheets[k];
        const pos = geo.attributes.position;
        const phase = (s - t * 0.622) * 19.2 + 3.864 * k;
        const fold = 0.61 * sin(phase) + 0.39 * cos(phase * 2.16);
        const theta = a + wrinkle * fold + 0.23 * cos(8 * s - 3 * t + k);
        const ridge = loose
          ? 0.52 + 0.24 * fold
          : 0.64 + 0.36 * sin(phase) + 0.21 * cos(2.17 * phase);
        const scale =
          height *
          fade *
          ridge *
          params.foam *
          (1 - 0.74 * ease(0.67, 0.862, u));
        for (let j = 0; j <= rows; j++) {
          const b = 1 - j / rows;
          const az =
            theta +
            (0.653 * sin(phase * 0.86) + 0.212 * fold + 0.047) * b * height;
          const turn = ease(3.984, 4.38, s) * (1 - ease(4.531, 4.807, s));
          const d =
            r *
            (root + b * scale + (loose ? 0.153 * cos(phase * 0.74) : 0)) *
            (1 - (loose ? 0.51 : 0.17) * turn);
          v.copy(p)
            .addScaledVector(up, d * cos(az))
            .addScaledVector(across, d * sin(az));
          if (!loose)
            v.addScaledVector(
              forward,
              -r * (0.357 + 0.34 * b + 0.282 * fold) * b * fade,
            );
          pos.setXYZ(i + j * (cols + 1), v.x, v.y, v.z);
        }
      }
    }
    for (const { geo } of sheets) geo.attributes.position.needsUpdate = true;
    let count = 0;
    for (const a of samples) {
      const dt = t - a.at;
      if (dt < 0 || dt >= a.life) continue;
      const root = current(a.at, params.linger);
      const pos = root.tail + (0.06 + 0.84 * a.along) * (root.lead - root.tail);
      flowFrame(pos, a.at, emitter);
      const r =
        a.size *
        ease(0.0, 0.072, dt) *
        (1 - ease(0.19, 1, dt / a.life)) *
        ease(0, 0.26, a.along);
      const extent = 0.447 * params.width + dt * a.rate * 3.17 * params.spray;
      v.copy(emitter.up)
        .multiplyScalar(cos(a.a))
        .addScaledVector(emitter.across, sin(a.a));
      pellet.position
        .copy(emitter.p)
        .addScaledVector(v, extent)
        .addScaledVector(emitter.forward, dt * (0.61 + 1.53 * a.rate));
      pellet.position.y -= 3.436 * dt * dt;
      if (aboveLake(pellet.position.y, pellet.position.z) < 0) continue;
      v.addScaledVector(emitter.forward, 0.71);
      v.y -= 2.1 * dt;
      pellet.quaternion.setFromUnitVectors(up, v.normalize());
      pellet.scale.set(r, r * (1.24 + 1.79 * a.rate), r);
      pellet.updateMatrix();
      spray.setMatrixAt(count++, pellet.matrix);
    }
    for (const f of drain) {
      const dt = t - f.at;
      if (dt <= 0 || dt >= f.pace) continue;
      const birth = current(f.at, params.linger).tail;
      flowFrame(birth + 0.036, f.at, emitter);
      const u = dt / f.pace;
      const w = f.width * (1 + 2.18 * dt * params.spray);
      pellet.position
        .copy(emitter.p)
        .addScaledVector(emitter.up, cos(f.a) * w)
        .addScaledVector(emitter.across, sin(f.a) * w);
      pellet.position.y -= 2.98 * dt * dt;
      if (aboveLake(pellet.position.y, pellet.position.z) < 0) continue;
      const size = f.r * ease(0, 0.216, u) * (1 - ease(0.255, 1, u));
      pellet.scale.set(size, size * (1.11 + 2 * u), size);
      pellet.quaternion.setFromUnitVectors(
        up,
        v.set(0.25 * cos(f.a), -1, 0.24 * sin(f.a)).normalize(),
      );
      pellet.updateMatrix();
      spray.setMatrixAt(count++, pellet.matrix);
    }
    spray.count = count;
    spray.instanceMatrix.needsUpdate = true;
  }
  return { group, draw, dispose: () => spray.dispose() };
}
