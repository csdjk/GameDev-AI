import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { random } from "../../tide-cut/src/motion";
import { BRAKE, FPS, LAUNCH, laneZ } from "./pose";
import type { FlashSettings, Performer } from "./index";

// Radial tufts rise after the foot has pushed off. A second, lower curl
// chases the braking heel. Every parcel is a function of its birth frame.
export function clouds(performer: Performer, settings: FlashSettings) {
  const rand = random(240716);
  const origin: number[] = [],
    flight: number[] = [],
    life: number[] = [],
    colour: number[] = [];
  function puff(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    f: number,
    length: number,
    radius: number,
    aspect: number,
    heat: number,
    alpha: number,
  ) {
    origin.push(x, y, z, rand() * 6.28);
    flight.push(dx, dy, dz, aspect);
    life.push(f, length, radius, 0.8 + rand() * 0.55);
    colour.push(heat, alpha);
  }
  // Dust under the stepping toe and the single controlled breath.
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    puff(
      3.75 + 0.13 * u,
      0.025,
      -0.15 + 0.16 * rand(),
      0.3 + 0.55 * rand(),
      0.12 * rand(),
      rand() * 0.22,
      12.4 + 2 * u,
      10 + rand() * 7,
      0.084 + rand() * 0.1,
      2.1,
      0,
      0.48,
    );
  }

  const head = performer.actor.getObjectByName("head")!;
  const point = new T.Vector3();
  const offset = new T.Vector3(-0.126, -0.1, 0.052);
  const breath = origin.length;
  const raised: T.Vector3[] = [];
  for (let i = 0; i < 11; i++) {
    const f = 18 + i * 1.36;
    performer.sampleDraw(f / FPS);
    raised.push(head.getWorldPosition(new T.Vector3()).add(offset));
    performer.sample(f / FPS);
    head.getWorldPosition(point).add(offset);
    puff(
      point.x,
      point.y,
      point.z,
      -0.29 - 0.14 * rand(),
      0.13 + rand() * 0.066,
      0.03 + rand() * 0.075,
      f,
      9 + rand() * 6,
      0.042 + rand() * 0.043,
      1.6,
      -1,
      0.34,
    );
  }
  performer.sample(0);
  // The two flanks of the wake separate as the initial pressure reaches the floor.
  for (let i = 0; i < 21; i++) {
    const side = i % 2 === 0 ? 1 : -1,
      k = rand();
    puff(
      3.41 + 0.49 * rand(),
      0.015,
      -0.11 + 0.05 * side,
      0.39 + rand() * 0.61,
      0.31 + 1.69 * k,
      side * (0.16 + rand() * 0.81),
      57 + rand() * 3.1,
      15 + rand() * 11,
      0.35 + 0.55 * k,
      0.99 + rand() * 0.32,
      1,
      0.82,
    );
  }
  for (let i = 0; i < 33; i++) {
    const u = i / 32,
      side = i % 2 === 0 ? 1 : -1;
    puff(
      3.73 - 8.94 * u,
      0.029,
      -0.26 + 0.68 * u + 0.08 * side,
      0.12 + rand() * 0.68,
      0.13 + 0.42 * rand(),
      side * (0.28 + 0.73 * rand()),
      58 + u * 7.8 + rand() * 2,
      13 + 7 * rand(),
      0.14 + 0.32 * rand(),
      1.68 + rand() * 0.55,
      0.73,
      0.58,
    );
  }
  // Flaring dust fans have a thin leading edge and a rolling crown.
  for (let i = 0; i < 21; i++) {
    const u = i / 20,
      spin = u * 3.51;
    const height = 0.71 * (1 - Math.cos(spin));
    puff(
      -5.99 + u * 1.96,
      0.026,
      0.27 + (rand() - 0.41) * 0.6,
      0.66 + u * 0.94 + 1.21 * Math.sin(spin),
      0.09 + height + 0.18 * rand(),
      0.27 * rand(),
      65.72 + 8.8 * u,
      14 + rand() * 12,
      0.176 + 0.485 * u,
      1.35 - 0.22 * u,
      0.36,
      0.75,
    );
  }
  for (let i = 0; i < 13; i++) {
    const u = i / 12;
    puff(
      -6.06 + 0.53 * rand(),
      0.036,
      0.16 + rand() * 0.37,
      0.37 + u * 1.51,
      0.05 + rand() * 0.33,
      0.73 * rand(),
      65 + rand() * 3,
      11 + rand() * 15,
      0.17 + rand() * 0.156,
      1.97,
      0.28,
      0.67,
    );
  }
  const quad = new T.InstancedBufferGeometry(),
    plane = new T.PlaneGeometry(2, 2);
  quad.setIndex(plane.index);
  quad.setAttribute("position", plane.getAttribute("position"));
  const classic = new Float32Array(origin);
  const coiled = classic.slice();
  raised.forEach((mouth, i) => mouth.toArray(coiled, breath + i * 4));
  const origins = new T.InstancedBufferAttribute(classic, 4);
  quad.setAttribute("origin", origins);
  quad.setAttribute("flight", new T.InstancedBufferAttribute(new Float32Array(flight), 4));
  quad.setAttribute("life", new T.InstancedBufferAttribute(new Float32Array(life), 4));
  quad.setAttribute("pigment", new T.InstancedBufferAttribute(new Float32Array(colour), 2));
  quad.instanceCount = life.length / 4;
  const brakeOnly = { value: false }, frame = { value: 0 },
    amount = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, amount, brakeOnly },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 origin,flight,life;
      attribute vec2 pigment;
      uniform float frame,amount;
      uniform bool brakeOnly;
      varying vec2 uvCarried;
      varying vec4 cloud;
      varying float height;
      void main(){
        float age=(frame-life.x)/life.y;
        if(age<=0.||age>=1.||(brakeOnly&&origin.x>0.)){gl_Position=vec4(2.,2.,2.,1.);return;}
        float m=pigment.x<0.?1.:amount;
        float s=1.-pow(1.-age,2.3);
        vec3 p=origin.xyz+flight.xyz*s*(.66+.34*m);
        float a=origin.w+age*life.w*2.3;
        p.x+=.19*life.z*(cos(a)-cos(origin.w));
        p.y+=.14*age*life.z*sin(a);
        vec2 expand=vec2(flight.w,1.)*life.z*(.17+.88*sqrt(s))*m;
        uvCarried=position.xy;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.xy+=position.xy*expand;
        height=p.y+position.y*expand.y;
        cloud=vec4(origin.w,age,pigment.x,pigment.y*min(m,1.));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 uvCarried;
      varying vec4 cloud;
      varying float height;
      ${brine}
      void main(){
        vec2 v=uvCarried;
        float t=cloud.y;
        float a=cloud.x+t*(.45+.63*length(v));
        vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*v;
        float r=length(q);
        float n=noise(q*3.+cloud.x+t*.91);
        float b=noise(q*7.1+vec2(-t,t)+2.*n);
        float d=.64+.37*(n-.5)+.19*(b-.51)-r;
        float w=smoothstep(-.089,.143,d);
        float shade=smoothstep(-.56,.63,n*.49+v.y*.74-v.x*.34-.18);
        vec3 c=mix(vec3(.046,.036,.051),vec3(.46,.317,.207),shade);
        c=mix(c,vec3(.74,.68,.62),.09+.24*cut(n+.23*v.y,.69));
        c+=vec3(.76,.35,.064)*max(0.,cloud.z)*(1.-smoothstep(.0,.48,t))*shade;
        c+=vec3(.17,.135,.089)*line(d-.04,.032)*smoothstep(.03,.49,v.y);
        if(cloud.z<0.)c=vec3(.81,.91,1.04);
        float opacity=w*cloud.w*smoothstep(0.,.093,t)*(1.-smoothstep(.16,1.,t));
        opacity*=smoothstep(-.01,.054,height);
        gl_FragColor=vec4(c,opacity);
      }`,
  });
  const mesh = new T.Mesh(quad, material);
  let waves: ReturnType<typeof dustWaves> | undefined;
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.name = "Breath and dust";
  return {
    mesh,
    draw(f: number, stopping = false, loaded = false) {
      const data = loaded ? coiled : classic;
      if (origins.array !== data) {
        origins.array = data;
        origins.needsUpdate = true;
      }
      brakeOnly.value = stopping;
      const rolling = !stopping && settings.style === "beam" && f >= LAUNCH;
      mesh.visible = rolling ? settings.dust > 0 && f < BRAKE + 27 : f > 12 && f < 105;
      const sheets = rolling && mesh.visible ? (waves ??= dustWaves(plane, frame, amount)) : undefined;
      mesh.geometry = sheets?.geometry ?? quad;
      mesh.material = sheets?.material ?? material;
      frame.value = f;
      amount.value = settings.dust;
    },
    dispose() {
      waves?.geometry.dispose();
      waves?.material.dispose();
      quad.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}

// Each sheet has a low skirt carried along the floor and a crest that
// overturns as it rises. All motion is evaluated at the requested frame.
function dustWaves(plane: T.PlaneGeometry, frame: { value: number }, amount: { value: number }) {
  const origin: number[] = [], drift: number[] = [], shape: number[] = [];
  function wave(birth: number, duration: number, x: number, depth: number,
    travel: number, lift: number, width: number, height: number, curl: number, opacity: number) {
    origin.push(x, laneZ(x) + depth, birth, duration);
    drift.push(travel, lift, width, height);
    shape.push(curl, opacity, origin.length * 0.81);
  }
  // Push-off fan, then broken strips of grit chasing the blade. Leave
  // the gap around the struck capsule clear even at maximum density.
  wave(LAUNCH, 18, 3.57, -0.35, 1.08, 1.09, 1.01, 1.44, 0.85, 0.76);
  wave(LAUNCH + 0.7, 15, 3.72, -0.13, 1.41, 0.27, 1.52, 0.49, 0.32, 0.68);
  wave(LAUNCH + 1.6, 19, 3.49, 0.06, 0.35, 0.63, 0.77, 0.87, 0.68, 0.68);
  wave(61, 14, 3.25, -0.3, -1.56, 0.13, 1.73, 0.32, 0.18, 0.48);
  wave(62.6, 12, 2.53, 0.31, -1.95, 0.08, 1.21, 0.19, 0.08, 0.53);
  wave(64, 13, -2.24, -0.3, -1.03, 0.14, 1.25, 0.29, 0.24, 0.44);
  // A broad crest outruns the smaller eddies at the heel. Its base
  // stays behind the fighter while the low foreground sheet spreads.
  wave(BRAKE, 27, -5.16, -0.53, 2.42, 1.07, 1.18, 1.52, 1, 0.79);
  wave(BRAKE + 2.2, 21, -4.91, -0.29, 1.36, 0.57, 0.83, 0.94, 0.83, 0.75);
  wave(BRAKE + 0.4, 18, -5.53, -0.14, 1.08, 0.26, 0.64, 0.49, 0.69, 0.72);
  wave(BRAKE, 22, -5.36, 0.06, 1.63, 0.14, 2.26, 0.41, 0.19, 0.64);
  wave(BRAKE + 3.6, 16, -4.81, 0.31, 1.24, 0.08, 1.62, 0.19, 0.07, 0.49);
  wave(BRAKE + 1, 24, -5.25, -0.42, 2.23, 0.51, 1.51, 0.83, 0.28, 0.6);
  wave(BRAKE + 3, 20, -4.75, -0.31, 1.49, 1.15, 1.18, 0.94, 0.52, 0.54);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.getAttribute("position"));
  geometry.setAttribute("origin", new T.InstancedBufferAttribute(new Float32Array(origin), 4));
  geometry.setAttribute("drift", new T.InstancedBufferAttribute(new Float32Array(drift), 4));
  geometry.setAttribute("shape", new T.InstancedBufferAttribute(new Float32Array(shape), 3));
  geometry.instanceCount = origin.length / 4;
  const material = new T.ShaderMaterial({
    uniforms: { frame, amount },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 origin,drift;
      attribute vec3 shape;
      uniform float frame,amount;
      varying vec3 dust;
      varying vec4 roll;
      void main(){
        float t=(frame-origin.z)/origin.w;
        if(t<=0.||t>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float travel=1.-pow(1.-t,3.);
        float rise=mix(travel,smoothstep(0.,.62,t),shape.x*.61);
        float size=sqrt(amount);
        vec3 p=vec3(origin.x+drift.x*travel,drift.y*rise*size,origin.y);
        vec2 extent=drift.zw*vec2(.13+.87*travel,.06+.94*rise)*size;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        eye.xy+=position.xy*extent;
        dust=vec3(position.xy,p.y+position.y*extent.y);
        float alpha=shape.y*smoothstep(0.,.105,t)*(1.-smoothstep(.42,1.,t))*min(amount,1.2);
        roll=vec4(shape.x,alpha,shape.z,t);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 dust;
      varying vec4 roll;
      ${brine}
      void main(){
        vec2 v=dust.xy;
        float t=roll.w;
        // Unwind the inner lip more than the outer skirt. Carry the
        // pigment along with it so the folds turn with the silhouette.
        float r=length(v);
        float a=roll.x*(1.25+3.3*t)*sq(max(0.,1.-r));
        vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*v;
        float n=noise(q*3.6+roll.z-vec2(.42,t)*t);
        float b=noise(q*8.9+n*1.63+roll.z);
        float grain=.36*(n-.5)+.19*(b-.5);
        q.x-=roll.x*(.36-.83*q.y*q.y);
        float skirt=roll.x*smoothstep(.11,.74,-v.y);
        float d=.75-length(q*vec2(1.+.96*roll.x-.95*skirt,1.-.08*skirt))+grain;
        float edge=smoothstep(-.095,.074,d)*(1.-smoothstep(.87,1.,r));
        float light=.46+.36*v.y-.19*q.x+.57*(n-.5)+.18*(b-.5);
        vec3 color=mix(vec3(.145,.084,.061),vec3(.49,.303,.188),smoothstep(.1,.68,light));
        color+=vec3(.19,.168,.135)*cut(light,.59);
        color+=vec3(.16,.118,.082)*line(d-.05,.026)*smoothstep(.19,.61,light);
        gl_FragColor=vec4(color,edge*roll.y*smoothstep(-.012,.06,dust.z));
      }`,
  });
  return { geometry, material };
}
