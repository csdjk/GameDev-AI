import * as T from "three";
import { brine } from "./brine";
import { sin, cos, pose, ease, random, clamp, PI } from "./motion";
import { edgeAt } from "./river-path";
import { lakePlane } from "./surface";
import type { Options } from "./torrent";

// The two intake knots, the overrun on the outside of each turn and the
// last beads torn from the steel. Start, peak, end, heel-to-tip travel,
// runout in seconds, scale, and angle relative to the edge.
const jets = [
  [0.246, 0.621, 1.302, 0.407, 0.96, 0.015, 1.098, -0.64],
  [0.404, 0.814, 1.332, 0.131, 0.67, 0.024, 1.271, 0.369],
  [0.759, 1.069, 1.571, 0.66, 0.994, 0.038, 1.305, 0.116],
  [1.322, 1.581, 1.763, 0.473, 0.827, 0.064, 1.39, 0.219],
  [1.638, 1.768, 1.992, 0.691, 0.988, 0.226, 1.74, -0.527],
  [1.756, 1.862, 2.224, 0.312, 0.91, 0.156, 1.25, 0.689],
  [1.836, 2.079, 2.561, 0.659, 0.958, 0.296, 1.253, -0.426],
  [2.188, 2.432, 2.697, 0.317, 0.832, 0.156, 1.03, 0.102],
  [2.411, 2.619, 2.94, 0.528, 0.964, 0.24, 1.05, -0.543],
  [2.757, 3.032, 3.328, 0.34, 0.938, 0.089, 1.66, 0.174],
  [2.88, 3.116, 3.463, 0.125, 0.721, 0.057, 1.27, -0.369],
  [2.965, 3.256, 3.631, 0.813, 1, 0.202, 1.917, 0.479],
  [3.164, 3.357, 3.68, 0.299, 0.932, 0.167, 1.82, -0.73],
  [3.294, 3.526, 3.869, 0.674, 0.995, 0.283, 1.76, 0.436],
  [3.415, 3.63, 3.841, 0.138, 0.563, 0.146, 1.054, -0.337],
  [3.641, 3.802, 4.142, 0.576, 0.948, 0.299, 1.514, 0.708],
  [3.735, 3.983, 4.308, 0.732, 1, 0.313, 2.161, -0.514],
  [3.831, 4.056, 4.509, 0.523, 0.997, 0.244, 2.219, 0.736],
  [3.914, 4.211, 4.486, 0.706, 0.967, 0.349, 2.03, -0.318],
  [4.123, 4.374, 4.707, 0.158, 0.641, 0.175, 1.082, 0.525],
  [4.279, 4.583, 4.931, 0.483, 0.967, 0.329, 1.765, -0.066],
  [4.427, 4.691, 5.064, 0.709, 0.954, 0.157, 1.493, 0.827],
  [4.59, 4.809, 5.084, 0.19, 0.766, 0.165, 1.284, -0.34],
  [4.731, 4.949, 5.267, 0.562, 0.922, 0.101, 1.594, -0.809],
  [4.87, 5.168, 5.452, 0.159, 0.775, 0.15, 1.293, 0.439],
  [5.186, 5.39, 5.656, 0.51, 0.949, 0.165, 1.02, 0.268],
  [4.627, 4.863, 5.086, 0.839, 0.993, 0.056, 0.947, 0.777],
  [4.782, 5.009, 5.236, 0.951, 1, 0.043, 1.073, 0.502],
  [2.127, 2.368, 2.59, 0.884, 0.965, 0.043, 0.693, 0.38],
];
const vert = `
  varying vec2 st;
  varying float height;
  uniform float seed, age;
  void main(){
    vec2 p=uv-.5;
    float a=age*5.13+seed;
    float wave=sin(6.17*p.x+a);
    vec3 v=position;
    v.y+=p.x*p.x*(.53+.17*wave)+.046*wave+.023*cos(11.*p.y+a);
    v.x+=.19*p.y*(wave+sin(a))+.037*cos(13.*p.x+a);
    v.z=.176*(1.-4.*p.x*p.x)*cos(p.y*4.+a*.48)+.29*p.y;
    vec3 world=(modelMatrix*vec4(v,1.)).xyz;
    height=${lakePlane};
    st=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;
const frag = `
  varying vec2 st;
  varying float height;
  uniform float seed, age, decay;
  ${brine}
  float weld(float a,float b,float w){
    float x=max(0.,w-abs(a-b))/w;
    return min(a,b)-.25*w*x*x;
  }
  void main(){
    vec2 uv=st;
    vec2 curl=vec2(seed+.396*age,-1.083*age);
    float bend=sin(uv.x*7.+seed+.74*age);
    float foam=ridge(uv*vec2(8.36,5.6)+curl,age*.953);
    float speck=noise(uv*vec2(29.,21.)+curl*1.26+1.7*foam);
    float dust=noise(uv*vec2(81.,51.)-curl*2.2+speck);
    vec2 p=uv+vec2(.062*(foam-.5)+.032*(speck-.5),.106*(foam-.5)+.024*(dust-.51));
    p.y+=.052*bend+.092*(uv.x-.48);
    float base=length((p-vec2(.516,.427))*vec2(.47,1.))-.119;
    float pocket=1.;
    for(int k=0;k<6;k++){
      vec2 key=vec2(float(k),seed);
      float n=hash(key);
      float a=hash(key+.37);
      float x=.196+.113*float(k)+.044*n;
      float h=.46+.205*n+.049*sin(7.148*a+3.5*age);
      float r=.043+.034*a;
      float y=p.y-h;
      float shift=.21*y+.018*sin(19.*y+a*6.)+.056*(n-.5);
      vec2 loc=vec2(p.x-x-shift,y);
      float hook=length(loc*vec2(1.,.909))-r;
      float body=length((loc+vec2(-.021,.128))*vec2(1.,.59))-1.12*r;
      float point=length((loc+vec2(.051,-.042))*vec2(.897,.958))-.541*r;
      float finger=weld(weld(hook,body,.042),point,.019);
      float hole=length((loc-vec2(.067,-.114))*vec2(1.,.782))-.019-.022*a;
      float seedling=length((loc-vec2(.009,.113+.055*a))*vec2(.946,.73))-.311*r;
      float flake=length((loc-vec2(-.119,-.309))*vec2(.78,1.))-.24*r;
      pocket=min(pocket,hole);
      base=weld(base,min(finger,min(seedling,flake)),.017);
    }
    float skin=.028*(speck-.498)+.016*(dust-.5);
    float d=max(base,-pocket+.023*(foam-.5))+skin;
    float split=.61*foam+.25*speck+.14*dust+.47*decay;
    d=max(d,.319*(split-.827));
    d=max(d,.019+.03*speck-min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
    float aa=clamp(.67*fwidth(d),.00027,.018);
    float border=clamp(.49*fwidth(d),.0056,.012);
    float m=1.-smoothstep(-aa,aa,d);
    float shadow=p.y+.17*foam+.123*speck+.087*bend+.237*d;
    vec3 c=mix(navy,lake,cut(shadow,.354));
    c=mix(c,glass,cut(shadow,.395));
    c=mix(c,vec3(.599,.811,.911),cut(shadow,.442));
    c=mix(c,pearl,cut(shadow,.497));
    c=mix(c,pearl,cut(d+.062*speck+.064*dust,.015));
    c=mix(c,vec3(.207,.552,.738),line(shadow-.446,.009));
    c=mix(c,ink,cut(d,-border));
    if(m<.021||height<-.061)discard;
    gl_FragColor=vec4(pow(c,vec3(2.2)),m);
  }
`;
const sword = new T.Group(),
  p = new T.Vector3(),
  a = new T.Vector3(),
  b = new T.Vector3(),
  n = new T.Vector3(),
  tangent = new T.Vector3();
function seat(s: number, u: number, point: T.Vector3) {
  pose(s, sword);
  return edgeAt(sword, u, point);
}
export function splashPatch(
  i: number,
  geometry = new T.PlaneGeometry(1, 1, 22, 13),
) {
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    uniforms: {
      seed: { value: 3.191 * i + 0.772 },
      age: { value: 0 },
      decay: { value: 0 },
    },
    vertexShader: vert,
    fragmentShader: frag,
  });
  const mesh = new T.Mesh(geometry, material);
  // The last curling wave (21) passes in front of the thin flying edge.
  mesh.renderOrder = 20.5;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
export function lace() {
  const geometry = new T.PlaneGeometry(1, 1, 22, 13);
  const group = new T.Group();
  const rotation = new T.Matrix4();
  const patches = jets.map((_, i) => {
    const mesh = splashPatch(i, geometry);
    group.add(mesh);
    return mesh;
  });
  function draw(
    tick: number,
    options: Options,
    arcs?: { first: number; second: number },
  ) {
    let showing = false;
    patches.forEach((mesh, i) => {
      const [start, peak, end, from, to, delay, scale, angle] = jets[i];
      const t = !arcs
        ? tick
        : peak < 2.8
          ? arcs.second
          : peak < 5.11
            ? arcs.first
            : tick;
      const weight = !arcs
        ? 1
        : peak < 2.8
          ? ease(2.996, 3.147, tick) * (1 - ease(4.57, 4.67, tick))
          : peak < 5.11
            ? ease(1.017, 1.186, tick) * (1 - ease(2.769, 2.913, tick))
            : 0;
      mesh.visible = weight > 0.001 && t > start && t < end;
      if (!mesh.visible) return;
      showing = true;
      const age = clamp((t - start) / (end - start));
      const lift = ease(start, peak, t),
        drain = ease(peak, end, t);
      const life = lift * (1 - drain) * weight;
      const lag = delay * (0.048 + 0.952 * age);
      const u = from + (to - from) * (0.483 * lift + 0.517 * drain);
      seat(t - lag, u, p);
      a.set(1, 0, 0).applyQuaternion(sword.quaternion);
      n.set(0, 0, 1).applyQuaternion(sword.quaternion);
      // The root trails the blade, while the outer fingers keep their
      // forward momentum. Keep the actual sword silhouette legible.
      tangent.subVectors(p, seat(t - lag - 0.006, u, b));
      tangent.normalize();
      p.addScaledVector(tangent, lag * 0.47);
      p.y += 0.155 * life - 1.45 * lag * lag;
      p.z += 0.139 + 0.347 * life;
      a.z *= 0.78;
      b.set(-a.y, a.x, 0.089 * n.x).normalize();
      a.addScaledVector(tangent, 0.27).normalize();
      const theta = angle + 0.218 * sin(6.3 * t + i) - 0.32 * drain;
      const w = scale * Math.pow(life, 0.413) * (0.417 + 0.583 * options.foam);
      const m = mesh.matrix;
      n.crossVectors(a, b).normalize();
      b.crossVectors(n, a).normalize();
      m.makeBasis(a, b, n).multiply(rotation.makeRotationZ(theta));
      m.scale(b.set(w, w * (0.773 + 0.168 * sin(5 * age + i)), w * 0.71));
      m.setPosition(p);
      mesh.matrixWorldNeedsUpdate = true;
      mesh.material.uniforms.age.value = age;
      mesh.material.uniforms.decay.value = 0.69 * (1 - life) + 0.19 * drain;
    });
    group.visible = showing;
  }
  return { group, draw };
}

// Fixed ejection times, in groups. The large drop leads, smaller drops
// peel away from it with nearby speed and direction.
export function burstDrops() {
  const rand = random(345738);
  const events = [];
  const outward = new T.Vector3(),
    side = new T.Vector3();
  for (const [on, peak, end, from, to, delay, scale] of jets) {
    const count = Math.floor(21 * scale);
    for (let j = 0; j < count; j++) {
      const x = rand();
      const birth = on + 0.034 + (peak - on) * x + (end - peak) * 0.56 * rand();
      const age = clamp((birth - on) / (end - on));
      const u = clamp(from + (to - from) * age + 0.18 * (rand() - 0.47));
      const time = birth - delay * 0.45 * age;
      seat(time - 0.004, u, a);
      seat(time, u, p);
      tangent.subVectors(p, a).multiplyScalar(250);
      outward.set(1, 0, 0).applyQuaternion(sword.quaternion);
      side.set(0, 0, 1).applyQuaternion(sword.quaternion);
      const r = rand() * 2 * PI;
      const fast = 0.64 + rand() * 3.41;
      const v = tangent
        .clone()
        .multiplyScalar(
          Math.min(0.346, 5.1 / (0.001 + tangent.length())) *
            (0.54 + 0.72 * rand()),
        );
      v.addScaledVector(outward, fast * sin(r)).addScaledVector(
        side,
        fast * cos(r),
      );
      v.y += 1.13 + 2.19 * rand();
      const size = 0.006 + 0.036 * rand() ** 2.19;
      const life = 0.21 + 0.319 * rand();
      const siblings = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < siblings; k++) {
        events.push({
          t: birth + 0.008 * k,
          p: p.clone(),
          v: v
            .clone()
            .multiplyScalar(1 - 0.134 * k)
            .addScaledVector(side, 0.491 * k * (rand() - 0.51)),
          width: size / (1 + 0.874 * k),
          life: life - 0.027 * k,
        });
      }
    }
  }
  return events;
}
