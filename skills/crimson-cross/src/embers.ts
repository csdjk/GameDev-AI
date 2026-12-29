import * as T from "three";
import { center, generator, rangeAt, rays } from "./art";
import { FPS, HIT } from "./score";
import type { sweeps } from "./sweeps";

// Folded, tapering slivers peel off the edge of a stroke and then fan
// out from the cracks. Sample the launch once, independent of playback rate.
export function embers(
  root: T.Group,
  frame: { value: number },
  { stream, power }: ReturnType<typeof sweeps>,
  span: { value: number },
) {
  const rand = generator(7449);
  const origins: number[] = [], velocities: number[] = [], sizes: number[] = [], styles: number[] = [];
  let start = Infinity, end = -Infinity;
  function emit(p: T.Vector3, velocity: T.Vector3, birth: number, scale: number, ground: boolean) {
    const length = (0.047 + 0.22 * rand() ** 2) * scale;
    origins.push(p.x, p.y, p.z);
    velocities.push(velocity.x, velocity.y, velocity.z);
    const life = (ground ? 11 : 6) + rand() * 10;
    start = Math.min(start, birth);
    end = Math.max(end, birth + life);
    sizes.push(birth, life, length, length * (0.065 + rand() * 0.13));
    styles.push(rand(), rand(), Number(ground));
  }
  const v = new T.Vector3(), p = new T.Vector3();
  for (const { position, tangent, axis, at } of stream) {
    const spray = rand() < 0.22;
    for (let j = 0; j < (spray ? 4 : 1); j++) {
      const speed = 1.5 + 5.5 * rand();
      v.copy(tangent).multiplyScalar(speed).addScaledVector(axis, 1.6 + 7.1 * rand());
      v.y += (rand() - 0.34) * 5.4;
      emit(position, v, at, j === 0 ? 1.12 : 0.46, false);
    }
  }
  for (const [x, z] of rays) {
    for (let j = 0; j < 65; j++) {
      const age = 0.7 + 8 * rand() ** 2;
      const along = rangeAt(age) * (0.53 + 0.43 * rand());
      const side = (j % 2 ? 1 : -1) * (0.3 + rand() * 0.61);
      const thrust = 2.1 + 14 * rand() * Math.exp(-0.14 * age);
      p.set(center.x + x * along - z * side, 0.18, center.y + z * along + x * side);
      v.set(x * thrust - z * side * 6, 2.5 + rand() ** 2 * 9.4, z * thrust + x * side * 6);
      emit(p, v, HIT + age, 0.72 + rand() ** 2 * 1.34, true);
    }
  }

  const sheet = new T.PlaneGeometry(1, 1, 6, 2);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(sheet.index);
  geometry.setAttribute("position", sheet.attributes.position);
  geometry.setAttribute("source", new T.InstancedBufferAttribute(new Float32Array(origins), 3));
  geometry.setAttribute("launch", new T.InstancedBufferAttribute(new Float32Array(velocities), 3));
  geometry.setAttribute("shape", new T.InstancedBufferAttribute(new Float32Array(sizes), 4));
  geometry.setAttribute("style", new T.InstancedBufferAttribute(new Float32Array(styles), 3));
  geometry.instanceCount = origins.length / 3;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
    uniforms: { frame, power, span, origin: { value: center } },
    vertexShader: /* glsl */ `
      attribute vec3 source, launch, style;
      attribute vec4 shape;
      uniform float frame, span;
      uniform vec2 origin;
      centroid varying vec2 st;
      flat varying vec3 energy;
      void main(){
        float age=frame-shape.x;
        float t=age/shape.y;
        if(t<=0. || t>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float time=age/${FPS.toFixed(1)};
        float drag=3.1;
        float stride=(1.-exp(-drag*time))/drag;
        vec3 gravity=vec3(0.,-15.04,0.)/drag;
        vec3 p=source+(launch-gravity)*stride+gravity*time;
        p.xz+=style.z*(source.xz-origin)*(span-1.);
        vec3 heading=normalize(mix(launch,gravity,stride*drag));
        vec3 side=normalize(cross(heading,vec3(.21,1.,.13)));
        vec3 up=cross(side,heading);
        float spin=style.x*6.283+time*(12.+9.*style.y);
        vec3 across=side*cos(spin)+up*sin(spin);
        vec3 normal=cross(heading,across);
        st=vec2(position.x+.5,position.y*2.);
        float opening=smoothstep(.0,.12,t)*(1.-smoothstep(.34,1.,t));
        float width=sin(3.14159*st.x)*shape.w;
        float lift=width*(.62-abs(st.y)*.46);
        // Fade the entire sliver before its lowest edge hits the floor.
        float extent=.5*abs(heading.y)*shape.z+(1.4*abs(across.y)+.62*abs(normal.y))*shape.w;
        float shine=smoothstep(.0,.16,p.y-opening*extent);
        p+=opening*(heading*shape.z*position.x+across*(st.y*width+shape.w*st.x*st.x)+normal*lift);
        energy=mix(vec3(4.3,.19,.022),vec3(6.2,2.65,.24),style.y)*opening*shine;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      centroid varying vec2 st;
      flat varying vec3 energy;
      uniform float power;
      void main(){
        // MSAA sample centers can miss a sliver that is almost edge-on.
        vec2 uv=clamp(st,vec2(0.,-1.),vec2(1.));
        float ridge=1.-smoothstep(.0,.65,abs(uv.y));
        float edge=.53+.31*uv.y+.48*ridge;
        gl_FragColor=vec4(energy*(.12+.94*uv.x)*edge*power,1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 14;
  root.add(mesh);
  return (f: number) => {
    mesh.visible = f > start && f < end;
  };
}

