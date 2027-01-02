import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import { FPS } from "./pose";
import type { FlashSettings, Performer } from "./index";

// Seed the particles once. Stretch each projected shard along its own
// instantaneous velocity, including the fall after the initial impulse.
export function spray(
  performer: Performer,
  settings: FlashSettings,
  trailAt: (x: number, p: T.Vector3) => T.Vector3,
) {
  const rand = random(1011),
    pos = new T.Vector3();
  const parts: number[][] = [];
  const raised = new Map<number[], T.Vector3>();
  function add(
    start: number,
    life: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    stretch: number,
    style: number,
  ) {
    parts.push([pos.x, pos.y, pos.z, start, vx, vy, vz, life, r, stretch, style, rand()]);
  }
  for (const f of [35.5, 46, 53, 57.4, 111.4]) {
    performer.sampleDraw(f / FPS);
    const mouth = performer.sheath.position.clone();
    performer.sample(f / FPS);
    pos.copy(performer.sheath.position);
    for (let i = 0; i < (f === 57.4 ? 60 : 21); i++) {
      const a = rand() * 6.28,
        speed = 1.3 + rand() * 5;
      add(
        f + rand() * 1.4,
        3 + rand() * 8,
        Math.cos(a) * speed,
        1.9 + Math.sin(a) * speed,
        rand() * 6 - 3,
        0.008 + rand() ** 2 * 0.012,
        0.16,
        rand() > 0.23 ? 1 : 0,
      );
      raised.set(parts[parts.length - 1], mouth);
    }
  }
  // A sheared fan of gold cinders and chips at the launch and landing.
  for (const [start, x, z] of [
    [57, 3.78, -0.18],
    [65.3, -6.2, 0.09],
  ]) {
    for (let i = 0; i < 182; i++) {
      const dark = i % 4 === 0;
      pos.set(x + rand() * 0.33, 0.025 + rand() * 0.12, z + rand() * 0.26);
      add(
        start + rand() * 4,
        9 + rand() * 19,
        (x > 0 ? 1.7 : 3.5) + (rand() - 0.42) * 9,
        1.6 + rand() ** 1.65 * 7.9,
        rand() * 8 - 4,
        dark ? 0.012 + rand() ** 2 * 0.044 : 0.006 + rand() ** 2 * 0.022,
        dark ? 0.07 : 0.254,
        dark ? 2 : rand() > 0.16 ? 1 : 0,
      );
    }
  }
  for (let i = 0; i < 262; i++) {
    const u = rand(),
      t = 57.6 + u * 7.2,
      floor = rand() < 0.51;
    pos.set(3.59 - u * 8.86, floor ? 0.025 : 0.46 + 1.4 * rand(), -0.3 + u * 0.6 + (rand() - 0.5) * 0.55);
    add(
      t + rand() * 4.7,
      6 + rand() * 15,
      1.6 + rand() * 9.7,
      floor ? 0.61 + rand() * 3.28 : rand() * 6.1 - 1.6,
      rand() * 6.2 - 3.1,
      0.004 + rand() ** 2 * 0.019,
      0.085 + rand() * 0.26,
      rand() > 0.33 ? 1 : 0,
    );
  }
  for (let i = 0; i < 62; i++) {
    const u = rand();
    trailAt(4.1 - 10.88 * u, pos);
    pos.y -= 0.05 * rand();
    add(
      71 + rand() * 10,
      4 + rand() * 11,
      0.41 + rand() * 3.4,
      rand() * 3 - 0.7,
      rand() * 1.4 - 0.63,
      0.009 + 0.012 * rand(),
      0.13,
      1,
    );
  }
  performer.sample(0);
  for (let i = parts.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [parts[i], parts[k]] = [parts[k], parts[i]];
  }
  const quad = new T.InstancedBufferGeometry(),
    plane = new T.PlaneGeometry(2, 2);
  quad.setAttribute("position", plane.getAttribute("position"));
  quad.setIndex(plane.index);
  // Keep the shuffled order, particle lifetimes and velocities identical.
  const classic = new Float32Array(parts.flat());
  const coiled = classic.slice();
  parts.forEach((part, i) => raised.get(part)?.toArray(coiled, i * 12));
  const buffer = new T.InstancedInterleavedBuffer(classic, 12);
  for (const [i, key] of ["origin", "flight", "size"].entries()) {
    quad.setAttribute(key, new T.InterleavedBufferAttribute(buffer, 4, i * 4));
  }
  const frame = { value: 0 }, brakeOnly = { value: false };
  const material = new T.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    uniforms: { frame, brakeOnly },
    vertexShader: `
      attribute vec4 origin,flight,size;
      uniform float frame;
      uniform bool brakeOnly;
      varying vec2 st;
      varying vec3 vPaint;
      void main(){
        float t=(frame-origin.w)/30.;
        float life=(frame-origin.w)/flight.w;
        float gravity=size.z>1.5?11.:7.4;
        vec3 p=origin.xyz+t*(flight.xyz-vec3(0.,gravity*t,0.));
        if(life<0.||life>=1.||p.y<.001||(brakeOnly&&origin.x>0.)){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec4 eye=modelViewMatrix*vec4(p,1.);
        vec2 v=(modelViewMatrix*vec4(flight.xyz-vec3(0.,2.*gravity*t,0.),0.)).xy;
        vec2 h=normalize(v+vec2(.0001));
        float end=1.-smoothstep(.35,1.,life);
        end*=1.-smoothstep(4.57,5.17,p.x);
        end*=1.-smoothstep(2.54,3.23,p.y);
        st=position.xy;
        vec2 side=vec2(-h.y,h.x);
        eye.xy+=size.x*(.45+.55*end)*(side*st.y+h*st.x*(1.+size.y*length(v)*2.15));
        gl_Position=projectionMatrix*eye;
        vPaint=vec3(size.z,end,size.w);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 vPaint;
      void main(){
        float shape=abs(st.x+.28*st.y)+abs(st.y);
        if(shape>1.)discard;
        vec3 c=mix(vec3(.26,1.62,3.2),vec3(3.9,1.23,.042),step(.5,vPaint.x));
        c+=vec3(.94,.85,.52)*(1.-smoothstep(.05,.59,shape));
        if(vPaint.x>1.5)c=mix(vec3(.021,.018,.026),vec3(.44,.26,.093),step(.26,st.y-.21*st.x));
        gl_FragColor=vec4(c,1.)*vPaint.y;
      }`,
  });
  const mesh = new T.Mesh(quad, material);
  mesh.frustumCulled = false;
  mesh.name = "Cinders";
  mesh.renderOrder = 6;
  return {
    mesh,
    draw(f: number, stopping = false, loaded = false) {
      const data = loaded ? coiled : classic;
      if (buffer.array !== data) {
        buffer.array = data;
        buffer.needsUpdate = true;
      }
      brakeOnly.value = stopping;
      quad.instanceCount = Math.floor((parts.length * settings.sparks) / 1.6);
      mesh.visible = quad.instanceCount > 0 && f > 35 && f < 125;
      frame.value = f;
    },
    dispose() {
      quad.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}
