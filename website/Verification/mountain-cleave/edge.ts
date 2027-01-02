import * as T from "three";
import { hz, endFrame, strokes } from "../../animation/mountain-poses";
import { bladeLength } from "../../animation/mountain-cleave";
import type { Performance } from "../../animation/types";

const vec = () => new T.Vector3();
export const rate = 6;
export const gold = new T.Color(0xffae43),
  jade = new T.Color(0x27f6dc);

export function bladePath(actor: Performance) {
  const blade = actor.root.getObjectByName("MountainJian");
  if (!blade) throw Error("Missing jian in sword performance");
  const root: T.Vector3[] = [],
    tip: T.Vector3[] = [];
  let low = Infinity,
    impactFrame = -1;
  for (let i = 0; i <= endFrame * rate; i++) {
    const f = i / rate;
    actor.sample(f / hz);
    root.push(vec().setFromMatrixPosition(blade.matrixWorld));
    const p = vec().set(bladeLength, 0, 0).applyMatrix4(blade.matrixWorld);
    tip.push(p);
    if (f >= strokes[2].peak && f <= 174 && p.y < low) {
      low = p.y;
      impactFrame = f;
    }
  }
  actor.sample(0);
  const land = tip[Math.round(impactFrame * rate)].clone();
  const tmp = vec();
  function sample(f: number, r: number, point: T.Vector3) {
    const k = T.MathUtils.clamp(f * rate, 0, tip.length - 1);
    const i = Math.min(tip.length - 2, Math.floor(k));
    return point.lerpVectors(root[i], root[i + 1], k - i).lerp(tmp.lerpVectors(tip[i], tip[i + 1], k - i), r);
  }
  return { root, tip, land, impactFrame, sample };
}
export type Path = ReturnType<typeof bladePath>;

// Keep the exposure of every blade sample. The texture coordinates follow
// distance travelled rather than time, even during the rapid wrist reversal.
const vertex = /* glsl */ `
  varying vec2 st;
  varying float born;
  attribute float stamp;
  void main(){
    st=uv;
    born=stamp;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

const noise = /* glsl */ `
  float hash(vec2 p){
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise2(vec2 p) {
    vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);
  }
`;
const fragment = /* glsl */ `
  uniform float frame, life, heavy, layer;
  uniform vec3 dye;
  varying vec2 st;
  varying float born;
  ${noise}
  void main(){
    float t=frame-born;
    if(t<-.001 || t>life)discard;
    float u=st.x, v=st.y, k=clamp(t/life,0.,1.);
    float fade=(1.-smoothstep(.12,1.,k))*smoothstep(0.,.17,u)*(1.-smoothstep(.91,1.,u));
    float stream=noise2(vec2(u*7.-k*.83,v*43.));
    float dry=noise2(vec2(u*11.-k*1.2,v*135.+stream*3.));
    float tide=.032*sin(u*12.+.2*heavy)+.021*sin(u*27.+.8*k)+.016*stream;
    float edge=.988+tide-.093*k*k;
    float d=edge-v;
    fade*=1.-smoothstep(1.115,1.265,v);
    fade*=smoothstep(0.,.23+.95*smoothstep(-.02,.20,abs(d)),t);
    float fullness=pow(max(.001,sin(u*3.14159)),.58);
    float breadth=(.34+.13*heavy)*(.16+.84*fullness)*(.97-.70*k);
    float x=d/breadth;
    float brush=1.-smoothstep(.51,1.03,x+(.41-stream)*.45+(.56-dry)*.28);
    float mask=smoothstep(-.06,.06,x)*brush;
    float line=exp(-abs(d)*103.);
    float twin=exp(-abs(d-.036-.016*cos(u*17.))*171.);
    float scratch=exp(-abs(d-.130*fullness-.063*sin(u*13.))*200.);
    float foil=exp(-abs(d+.10*fullness+.035*sin(u*14.))*230.);
    vec3 white=vec3(1.,1.,.91);
    if(layer<.5) {
      // Teal lacquer underpainting keeps the outside edge distinct from the floor.
      float shape=mask*(.55+.32*stream+.15*dry);
      vec3 colour=mix(vec3(.003,.012,.02),dye*.35,1.-smoothstep(.1,.94,x));
      gl_FragColor=vec4(colour,fade*shape*.87);
    } else {
      float strands=pow(max(0.,dry*.54+stream*.72-.26),3.);
      float body=mask*(.23+1.65*strands)*exp(-1.6*max(x,0.));
      float wash=exp(-abs(d)*14.)*.58;
      vec3 c=dye*(body+wash)+mix(dye,white,.66)*(.76*twin+4.*line);
      c+=vec3(1.,.77,.33)*(.82*foil+1.24*scratch)*smoothstep(.19,.6,dry);
      c+=white*mask*pow(1.-k,5.)*.31;
      gl_FragColor=vec4(c,fade*(1.+.46*heavy));
    }
  }`;

export function afterimage(parent: T.Group, path: Path, index: number) {
  const { start, end } = strokes[index],
    heavy = index === 2;
  const n = (end - start) * rate;
  const a = start * rate;
  const travel = [0],
    points: number[] = [],
    channels: number[] = [],
    stamps: number[] = [],
    tri: number[] = [];
  for (let i = 1; i <= n; i++) travel.push(travel[i - 1] + path.tip[a + i].distanceTo(path.tip[a + i - 1]));
  const steps = 10;
  const v = vec();
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= steps; j++) {
      const r = 0.18 + (1.1 * j) / steps;
      v.lerpVectors(path.root[a + i], path.tip[a + i], r);
      points.push(v.x, v.y, v.z);
      channels.push(travel[i] / travel[n], r);
      stamps.push(start + i / rate);
      const k = i * (steps + 1) + j;
      if (i && j) tri.push(k - steps - 2, k - 1, k, k - steps - 2, k, k - steps - 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(channels, 2));
  geometry.setAttribute("stamp", new T.Float32BufferAttribute(stamps, 1));
  geometry.setIndex(tri);
  const frame = { value: 0 },
    life = heavy ? 17 : index === 1 ? 14 : 11;
  const dye = heavy ? gold : index === 1 ? new T.Color(0x39cfff) : jade;
  const layers = [0, 1].map((layer) => {
    const material = new T.ShaderMaterial({
      uniforms: {
        frame,
        life: { value: life },
        heavy: { value: +heavy },
        layer: { value: layer },
        dye: { value: dye },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true,
      blending: layer ? T.AdditiveBlending : T.NormalBlending,
      toneMapped: false,
      forceSinglePass: true,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = 3 + layer;
    parent.add(mesh);
    return mesh;
  });
  return (f: number) => {
    frame.value = f;
    for (const mesh of layers) mesh.visible = f > start && f < end + life;
  };
}

export function glow(parent: T.Group) {
  const color = { value: new T.Color() },
    power = { value: 0 };
  const light = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { color, power },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      vertexShader: /* glsl */ `
      varying vec2 st;
      void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float power;
      varying vec2 st;
      void main(){
        float r=length(st);
        float shine=exp(-r*7.)+.34*exp(-abs(st.y)*110.-abs(st.x)*3.1)+.48*exp(-abs(st.x+.33*st.y)*124.-abs(st.y)*7.);
        gl_FragColor=vec4(color*shine+vec3(1.)*exp(-r*34.),power*(1.-smoothstep(.61,1.,r)));
      }`,
    }),
  );
  parent.add(light);
  light.renderOrder = 9;
  return (position: T.Vector3, camera: T.Camera, size: number, tint: T.Color, energy: number) => {
    light.visible = energy > 0.005;
    if (!light.visible) return;
    light.quaternion.copy(camera.quaternion);
    light.position.copy(position);
    light.scale.setScalar(size);
    color.value.copy(tint);
    power.value = energy;
  };
}

// A narrow core, two drifting filaments and a fan of gathering hairlines.
// Their paths are evaluated in a moving frame built from the actual edge.
export function charge(parent: T.Group, path: Path) {
  const count = 12,
    segments = 48;
  const geo = new T.BufferGeometry(),
    indices: number[] = [],
    uvs: number[] = [];
  const positions = new T.BufferAttribute(new Float32Array(count * (segments + 1) * 6), 3);
  positions.setUsage(T.DynamicDrawUsage);
  for (let strand = 0; strand < count; strand++)
    for (let i = 0; i <= segments; i++) {
      uvs.push(i / segments, 0, i / segments, 1);
      const k = (strand * (segments + 1) + i) * 2;
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  geo.setAttribute("position", positions);
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const gain = { value: 0 },
    tint = { value: gold.clone() };
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { gain, tint },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: /* glsl */ `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: /* glsl */ `
      uniform float gain;uniform vec3 tint;varying vec2 st;
      void main(){
        float w=abs(st.y-.5);
        float t=smoothstep(.0,.3,st.x)*(1.-smoothstep(.85,1.,st.x));
        vec3 light=tint*(exp(-w*8.)+.15)+vec3(.95,.85,.6)*exp(-w*26.);
        gl_FragColor=vec4(light,t*gain*(1.-smoothstep(.28,.50,w)));
      }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  parent.add(mesh);
  const a = vec(),
    b = vec(),
    dir = vec(),
    across = vec(),
    up = vec(),
    side = vec(),
    p = vec(),
    facing = vec();
  const glint = glow(parent);
  return (f: number, camera: T.Camera) => {
    const ease = T.MathUtils.smoothstep;
    const rise = ease(f, 100, 145),
      close = ease(f, 145, 157);
    let burst = 0;
    for (const s of strokes)
      burst = Math.max(burst, ease(f, s.start - 6, s.start + 5) * (1 - ease(f, s.end, s.end + 7)));
    const amount = rise * (1 - ease(f, 162, 179));
    const power = amount + burst * 0.7;
    mesh.visible = power > 0.001;
    tint.value.copy(f > 94 ? gold : jade);
    gain.value = power;
    path.sample(f, 0.07 + 0.91 * ease(f, 112, 145), p);
    glint(p, camera, 0.66 + 1.04 * amount, tint.value, amount * (0.8 + 1.95 * Math.exp(-(((f - 145) / 4) ** 2))));
    if (!mesh.visible) return;
    path.sample(f, 0, a);
    path.sample(f, 1, b);
    dir.subVectors(b, a).normalize();
    camera.getWorldDirection(facing);
    side.crossVectors(dir, facing).normalize();
    up.crossVectors(side, dir).normalize();
    for (let s = 0; s < count; s++)
      for (let i = 0; i <= segments; i++) {
        const t = i / segments,
          k = (s * (segments + 1) + i) * 2;
        let w: number;
        if (s < 3) {
          const phase = t * 11 + f * 0.18 + s * Math.PI;
          const radius = s === 0 ? 0 : (0.034 + 0.026 * amount) * Math.sin(Math.PI * t) * (1 - 0.8 * close);
          p.lerpVectors(a, b, t);
          p.addScaledVector(up, Math.cos(phase) * radius).addScaledVector(side, Math.sin(phase) * radius);
          w = s === 0 ? 0.063 : 0.019;
        } else {
          const run = (f * 0.032 + s * 0.618) % 1;
          const phi = s * 2.4 + t * 2.65 + f * 0.085;
          const u = run * 0.86 + t * 0.47 - 0.24;
          const radius =
            (1.15 - 0.82 * run) * (0.16 + 0.88 * (1 - t)) * (1 - 0.78 * rise) * (0.7 + 0.3 * Math.sin(s + f * 0.11));
          p.lerpVectors(a, b, u);
          p.addScaledVector(up, Math.cos(phi) * radius).addScaledVector(side, Math.sin(phi) * radius);
          w = 0.019 * ease(f, 100, 122) * (1 - close) * Math.sin(Math.PI * run);
        }
        across.copy(side).multiplyScalar(w);
        positions.setXYZ(k, p.x - across.x, p.y - across.y, p.z - across.z);
        positions.setXYZ(k + 1, p.x + across.x, p.y + across.y, p.z + across.z);
      }
    positions.needsUpdate = true;
  };
}
