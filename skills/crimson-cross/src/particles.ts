import * as T from "three";
import { center, generator, RANGE, rangeAt, rays } from "./art";
import { beats, HIT, smooth } from "./score";
import type { sweeps } from "./sweeps";

export function sparks(
  root: T.Group,
  frame: { value: number },
  { hit, stream }: ReturnType<typeof sweeps>,
  force: { value: number },
  span: { value: number },
) {
  const coords: number[] = [],
    cl: number[] = [],
    uv: number[] = [],
    speed: number[] = [],
    index: number[] = [],
    state: number[] = [];
  const rand = generator(66850);
  function ray(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    at: number,
    life: number,
    w: number,
    length: number,
    lum: number,
    white: number,
    mode = 0,
  ) {
    for (let i = 0; i < 4; i++) {
      const k = coords.length / 3;
      coords.push(x, y, z);
      uv.push(i % 2, i >> 1);
      speed.push(vx, vy, vz);
      state.push(at, life, w, length);
      cl.push(lum, white, mode);
      if (i === 3) index.push(k - 3, k - 2, k - 1, k - 2, k, k - 1);
    }
  }
  hit.forEach((p, i) => {
    const f = beats[i],
      load = i === 2 ? 0.57 : i === 3 ? 1.71 : 1.39;
    const burst = i === 3 ? 162 : i === 2 ? 19 : 66;
    for (let j = 0; j < burst; j++) {
      const a = rand() * Math.PI * 2,
        length = (1 + rand() ** 2 * 11) * load;
      ray(
        p.x,
        p.y + 0.06,
        p.z,
        Math.sin(a) * length,
        (rand() - 0.25) * 10 * load,
        Math.cos(a) * length,
        f - 0.145 + rand() ** 2 * 0.97,
        4 + rand() * 11,
        0.013 + rand() ** 2 * 0.026,
        0.027 + rand() * 0.069,
        2.45 + rand() * 10,
        rand(),
      );
    }
    // Hot flecks are long at contact, then separate into fading sparks.
    const line = i === 1 ? 0.69 : 0.83;
    if (i !== 2)
      for (let j = 0; j < (i === 3 ? 23 : 12); j++) {
        const s = j % 2 ? 1 : -1;
        const a = 0.38 + rand() * 1.79,
          r = 10 + rand() * 14;
        const x = Math.cos(a) * r * s,
          y = -Math.sin(a) * r * s,
          z = (rand() - 0.41) * r;
        ray(
          p.x,
          p.y + 0.072,
          p.z,
          x,
          y,
          z,
          f - 0.144 + rand() * 0.72,
          3.4 + rand() * 5.1,
          0.026 + rand() ** 3 * 0.074,
          0.021 + rand() * 0.053,
          6.2 + rand() * 8.4,
          rand() * 0.75 + 0.18,
        );
      }
    if (i !== 2) {
      for (const sign of [-1, 1]) {
        ray(p.x, p.y + 0.035, p.z, sign, -line * sign, 0.24 * sign, f - 0.21, 3.24, 0.081, 1.38, 14, 0.72, 1);
        ray(
          p.x,
          p.y + 0.046,
          p.z,
          0.54 * sign,
          1.04 * sign,
          -0.46 * sign,
          f - 0.105,
          2.65,
          0.033,
          0.49,
          6.28,
          0.48,
          1,
        );
        ray(p.x, p.y + 0.05, p.z, sign, -line * sign, 0.15 * sign, f - 0.14, 3.39, 0.146, 0.88, 3.56, 0.1, 1);
        ray(p.x, p.y + 0.09, p.z, sign, -line * sign, 0.15 * sign, f - 0.22, 4.63, 0.273, 0.43, 5.65, 0.5, 1);
      }
    }
  });
  for (const { position: p, tangent: t, at } of stream) {
    const w = rand() ** 3;
    const v = 1.12 + rand() * 6.75;
    ray(
      p.x,
      p.y,
      p.z,
      t.x * v + (rand() - 0.5) * 2,
      t.y * v + rand() * 3.1,
      t.z * v + (rand() - 0.5) * 2,
      at,
      3.96 + rand() * 7.32,
      0.007 + w * 0.019,
      0.023 + rand() * 0.064,
      2.2 + w * 6.7,
      rand() * 0.69,
    );
  }
  for (let j = 0; j < 700; j++) {
    const [x, z] = rays[j % 4],
      along = rand() * (RANGE - 0.4) + 0.32;
    const side = (rand() - 0.5) * 1.21;
    const born = HIT - Math.log(1 - along / (RANGE + 0.12)) / 0.46 + rand() ** 2 * 9;
    const speed = rand() * 10;
    ray(
      center.x + x * along - z * side,
      0.16,
      center.y + z * along + x * side,
      x * speed - z * side * 5,
      rand() ** 3 * 9 + 1.2,
      z * speed + x * side * 5,
      born,
      6 + rand() ** 2 * 21,
      0.01 + rand() ** 2 * 0.042,
      0.011 + rand() ** 3 * 0.113,
      2 + rand() * 8.7,
      rand(),
      3,
    );
  }
  for (let j = 0; j < 235; j++) {
    const r = rand() * Math.PI * 2,
      d = rand() ** 0.52 * 10.5;
    ray(
      Math.cos(r) * d,
      rand() ** 3 * 3.5,
      Math.sin(r) * d,
      rand() - 0.5,
      0.38 + rand(),
      rand() - 0.5,
      HIT + rand() * 16,
      8 + rand() * 32,
      0.009 + rand() * 0.024,
      0.008,
      1.13 + rand() * 3.5,
      rand(),
      2,
    );
  }
  // Streaks tear off behind each wave front. Later jets are shorter
  // as the wave decelerates, with the fastest cinders breaking free.
  for (const [x, z] of rays)
    for (let j = 0; j < 23; j++) {
      const lag = 1.24 + rand() ** 1.7 * 6.54,
        d = rangeAt(lag) - 1.62 - rand() * 0.85;
      const side = (j % 2 ? 1 : -1) * (0.26 + 0.84 * rand());
      const speed = 10 + 24 * Math.exp(-0.23 * lag) + rand() * 6.84,
        drift = side * (2.6 + 7 * rand());
      ray(
        center.x + x * d - z * side,
        0.31 + rand() * 0.8,
        center.y + z * d + x * side,
        x * speed - z * drift,
        1.36 + rand() * 4.2,
        z * speed + x * drift,
        HIT + lag,
        4.2 + rand() * 5.39,
        0.019 + rand() ** 3 * 0.078,
        0.047 + rand() * 0.064,
        5.3 + rand() * 6.42,
        0.1 + rand() ** 2 * 0.86,
        3,
      );
    }
  // Short secondary jets escape from gaps between the heaving slabs,
  // trailing the leading edge as it runs out of energy.
  for (const [x, z] of rays) {
    for (let j = 0; j < 37; j++) {
      const lag = 3.1 + rand() * 14.6;
      const along = 1.66 + rand() ** 0.79 * (rangeAt(lag) - 3.1);
      const side = (rand() - 0.5) * 0.94;
      const fast = j < 13;
      const speed = fast ? 10 + rand() * 14 : 2.5 + rand() * 6.5;
      const drift = side * (1.9 + 4.33 * rand());
      const scale = 1 - smooth(7, 22, lag) * 0.73;
      ray(
        center.x + x * along - z * side,
        0.118 + rand() * 0.52,
        center.y + z * along + x * side,
        x * speed - z * drift,
        0.81 + rand() * (fast ? 1.42 : 5.35),
        z * speed + x * drift,
        HIT + lag,
        4.92 + rand() * 6.7,
        (0.033 + rand() ** 1.41 * (fast ? 0.108 : 0.085)) * scale,
        fast ? 0.084 + rand() * 0.067 : 0.024 + rand() * 0.04,
        (9.1 + rand() * 13.5) * scale,
        0.43 + 0.57 * rand(),
        3,
      );
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute("velocity", new T.Float32BufferAttribute(speed, 3));
  geo.setAttribute("state", new T.Float32BufferAttribute(state, 4));
  geo.setAttribute("tint", new T.Float32BufferAttribute(cl, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { frame, force, span, origin: { value: center } },
    vertexShader: `
      uniform float frame,span;
      uniform vec2 origin;
      attribute vec4 state;
      attribute vec3 tint,velocity;
      centroid varying vec2 st; varying vec3 color; varying float flash;
      vec3 motion(float t){
        vec3 p=position+velocity*t;
        if(tint.z==3.)p.xz+=(position.xz-origin)*(span-1.);
        if(tint.z==0.||tint.z==3.){
          p.y-=7.52*t*t;
          if(p.y<.005){
            float speed=sqrt(max(0.,velocity.y*velocity.y+30.08*(position.y-.005)));
            float hit=(velocity.y+speed)/15.04;
            float after=max(0.,t-hit);
            p.y=.005+max(0.,(.26*speed-7.52*after)*after);
            p.xz-=velocity.xz*(.71*after);
          }
        }
        return p;
      }
      void main(){
        float age=frame-state.x;
        float t=age/state.y;
        if(t<=0.||t>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float life=(1.-smoothstep(.14,1.,t))*smoothstep(0.,.08,t);
        float time=age/30.;
        vec3 start=motion(max(0.,time-state.w*(1.-t*t)));
        vec3 end=motion(time);
        if(tint.z==1.) {start=position;end=start+velocity*state.w*(.47+.57*sin(t*3.1415926));}
        vec3 a=(modelViewMatrix*vec4(start,1.)).xyz;
        vec3 b=(modelViewMatrix*vec4(end,1.)).xyz;
        vec2 dir=normalize(b.xy-a.xy+vec2(.00001));
        vec3 q=mix(a,b,uv.x);
        float scale=state.z*(.55+.45*life);
        flash=tint.z==1.?(state.z>.2?2.:1.):0.;
        q.xy+=((uv.x-.5)*dir*max(0.,1.-flash)+(uv.y-.5)*vec2(-dir.y,dir.x))*2.*scale;
        st=2.*uv-1.;
        color=mix(vec3(1.,.021,.012),vec3(1.,.734,.655),tint.y*tint.y)*tint.x*life;
        gl_Position=projectionMatrix*vec4(q,1.);
      }`,
    fragmentShader: `
      centroid varying vec2 st;
      varying vec3 color; varying float flash;
      uniform float force;
      // Integral of a triangular profile. A subpixel spark retains a
      // continuous tail even when its axis passes between two pixels.
      float integrated(float y,float k){
        float z=max(0.,k-abs(y));
        return .5*sign(y)*(k*k-z*z);
      }
      void main(){
        float k=max(0.,1.-abs(st.x));
        float h=max(.001,.5*fwidth(st.y));
        float shape=max(0.,integrated(st.y+h,k)-integrated(st.y-h,k))/(2.*h);
        if(flash>.5){
          // Meet both halves of the glint at the strike, with a soft
          // cross section and a single continuous point of maximum light.
          float u=clamp(.5+.5*st.x,0.,1.);
          float v=abs(st.y)/max(.026,1.-.975*u);
          shape=(1.-smoothstep(.03,1.,u))*(1.-smoothstep(.0,.96,v));
          if(flash>1.5)shape=exp(-5.7*(u*u+st.y*st.y));
        }
        gl_FragColor=vec4(color*shape*force,1.);
      }`,
  });
  const particles = new T.Mesh(geo, material);
  particles.frustumCulled = false;
  particles.renderOrder = 15;
  root.add(particles);
}
