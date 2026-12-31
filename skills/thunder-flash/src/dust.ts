import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { random } from "../../tide-cut/src/motion";
import { FPS } from "./pose";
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
  for (let i = 0; i < 11; i++) {
    const f = 18 + i * 1.36;
    performer.sample(f / FPS);
    head.getWorldPosition(point);
    puff(
      point.x - 0.126,
      point.y - 0.1,
      point.z + 0.052,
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
  quad.setAttribute("origin", new T.InstancedBufferAttribute(new Float32Array(origin), 4));
  quad.setAttribute("flight", new T.InstancedBufferAttribute(new Float32Array(flight), 4));
  quad.setAttribute("life", new T.InstancedBufferAttribute(new Float32Array(life), 4));
  quad.setAttribute("pigment", new T.InstancedBufferAttribute(new Float32Array(colour), 2));
  quad.instanceCount = life.length / 4;
  const frame = { value: 0 },
    amount = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, amount },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 origin,flight,life;
      attribute vec2 pigment;
      uniform float frame,amount;
      varying vec2 uvCarried;
      varying vec4 cloud;
      varying float height;
      void main(){
        float age=(frame-life.x)/life.y;
        if(age<=0.||age>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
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
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  mesh.name = "Breath and dust";
  return {
    mesh,
    draw(f: number) {
      mesh.visible = f > 12 && f < 105;
      frame.value = f;
      amount.value = settings.dust;
    },
    dispose() {
      quad.dispose();
      plane.dispose();
      material.dispose();
    },
  };
}
