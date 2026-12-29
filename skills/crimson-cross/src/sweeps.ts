import * as T from "three";
import type { choreography } from "./choreography";
import { noise } from "./art";
import { beats, smooth } from "./score";
import { BLADE_LENGTH } from "./choreography";

type Rig = ReturnType<typeof choreography>;
const vertex = /* glsl */ `
uniform float frame;
attribute float born;
attribute vec3 flight;
varying vec2 st;
varying float age;
void main(){
  st=uv;
  age=frame-born;
  vec3 p=position+flight*(1.-exp(-.18*max(0.,age)));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragment = /* glsl */ `
uniform float life, width, power, taper;
varying float age;
varying vec2 st;
${noise}
void main(){
  float t=age/(life*(1.-taper*fade(.16,.59,st.x)));
  float u=st.x;
  float v=(st.y-.77)/width;
  float behind=smoothstep(-.042,.088,t)*fade(.55,1.,t);
  float n=grain(vec2(u*15.+.1*age,v*8.));
  float grainy=vn(vec2(u*24.+.107*age,st.y*47.));
  float s=max(0.,sin(3.14159265*clamp(u,0.,1.)));
  float pen=( .011+1.04*pow(s,.8))*( .136+.96*pow(max(0.,sin(3.14159*sat(t+.166))),1.13));
  float arc=behind*smoothstep(.0,.058,u)*fade(.925,1.,u);
  arc*=smoothstep(0.,.28,st.y)*fade(.826,1.,st.y);
  float x=v+.015*(n-.5)+.017*sin(9.*u+3.);
  float d=abs(x), aa=max(.001,fwidth(x)*.55);
  float line=.054*pen*(.79+.41*n);
  float core=fade(line*.47-aa,line+aa,d);
  float skirt=exp(-d*22./(.09+pen));
  float detail=smoothstep(.36,.75,n*.31+grainy*.69);
  float torn=smoothstep(t*.91-.48,t*.91-.01,n);
  float body=smoothstep(min(-.063,-.56*pen-.05),-.06,x)*fade(.01,.12,x)*torn;
  float stroke=fade(.0,.017+aa,abs(x+.108*pen+.027*sin(u*12.)))*detail;
  stroke+=fade(.0,.009+aa,abs(x-.083*pen-.006*sin(u*18.)))*(.12+.55*n);
  float fibre=pow(grainy,5.)*smoothstep(min(-.123,-.55*pen-.10),-.12,x)*fade(-.10,.0,x)*detail;
  float bristle=sin(34.*u-4.*vn(vec2(16.*u,.36*age))+7.*v);
  float nick=smoothstep(.38,.79,n)*fade(.0,.01+aa,abs(x+.21*pen+.019*bristle));
  float ripple=fade(.0,.005+aa,abs(x+.173*pen-.041*bristle))*.37*smoothstep(.29,.86,grainy);
  
  float lobe=fade(.0,.1,abs(x+.27*pen))*(.16+.59*n+.49*detail);
  float shell=body*sat(.74*skirt+fibre*2.5+lobe*.3);
  float energy=arc*(.36+.86*pen)*mix(1.,torn,pow(sat(t),2.));
  vec3 c=vec3(6.3,3.32,3.16)*core + vec3(4.3,.021,.071)*skirt + vec3(3.52,.26,.31)*stroke;
  c+=vec3(.62,.002,.009)*shell+vec3(2.3,.022,.045)*fibre+vec3(3.15,.447,.375)*(nick+ripple);
  c+=vec3( .006,.0001,.001)*body;
  // The gilt strands separate from the ridge as the cut travels. Their
  // taper follows the blade, even when a user scrubs or widens the trail.
  float unfurl=smoothstep(.0,.29,t);
  float fold=.5+.5*sin(u*13.-2.1*t+1.4);
  float sweep=pen*(.53+.47*unfurl);
  float outer=st.y-.77-min(width,1.16)*(.028+sweep*(.102+.051*fold));
  float inner=x+sweep*(.26+.18*fold)+.014*bristle;
  float vane=smoothstep(.07,.25,u)*fade(.67,.99,u);
  float grainGold=.56+.44*detail;
  float thread=filament(outer,.0068*sweep)*(.51+.85*fold);
  float split=filament(outer-.027*sweep,.0026*sweep)*vane;
  float gleam=filament(inner,.007*pen)*smoothstep(.38,.77,n)*(.3+.7*fold);
  float gilt=(thread+.79*split+1.36*gleam)*grainGold;
  c+=vec3(4.8,1.24,.102)*gilt;
  c+=vec3(.49,.075,.006)*exp(-abs(outer)*64.)*sweep;
  float a=sat((1.28*body+.92*skirt+.44*stroke+.4*core)*arc+.49*arc*body);
  // The outer stroke slips free as the cut sheds speed. Keep gaps in
  // the secondary glints so the white edge always reads as one blade.
  float air=behind*smoothstep(.02,.31,t)*pow(s,.76);
  float spread=.5-.5*cos(12.*u+1.46*t-.48);
  float wave=sin(9.*u+1.5*t);
  float brush=pen*(.36+.64*spread);
  float lift=.048+.107*pen+(.036+.091*spread)*air;
  float strand=st.y-.77-min(width,1.06)*(lift-.018*wave);
  float cut=filament(strand,.004+.009*brush);
  float wing=filament(strand-.053*brush,.002+.002*fold);
  float cord=filament(strand+.043*brush*wave,.002+.002*pen);
  vec3 plume=vec3(3.45,.038,.059)*(cut+.27*exp(-abs(strand)*51.))
            +vec3(4.92,1.16,.095)*(.97*wing+1.36*cord)*(.21+.92*detail);
  plume*=air*(.26+.74*spread)*fade(1.14,1.24,st.y)*mix(1.,torn,sat(t));
  gl_FragColor=vec4((c*energy+plume)*power,a);
}`;

// Capture the complete sub-frame path once. Sampling by birth time keeps
// the sweep stable on a dropped frame, when scrubbing backwards or in slow motion.
export function sweeps(root: T.Group, rig: Rig, frame: { value: number }) {
  const width = { value: 1 },
    power = { value: 1 };
  const strikes = [
    [3.39, 9.04, 7.11],
    [13.62, 20.12, 7.95],
    [38.19, 45.91, 8.5],
    [49.7, 52.86, 7.8],
  ];
  const hit: T.Vector3[] = [];
  const stream: { position: T.Vector3; tangent: T.Vector3; axis: T.Vector3; at: number }[] = [];
  const layers = strikes.map(([start, end, life], i) => {
    const a: number[] = [],
      uv: number[] = [],
      birth: number[] = [],
      drift: number[] = [],
      index: number[] = [];
    const segments = 218,
      inner = 1.94,
      outer = 0.58;
    const ridge = inner / (inner + outer);
    const columns = [0, 0.32, 0.55, 0.68, 0.73, ridge, 0.808, 0.854, 0.928, 1, 1.12, 1.24];
    const path: { p: T.Vector3; axis: T.Vector3; f: number; arc: number }[] = [];
    const offset = new T.Vector3(),
      driftPerPoint = new T.Vector3(),
      radial = new T.Vector3();
    let length = 0;
    for (let j = 0; j <= segments; j++) {
      const f = start + ((end - start) * j) / segments;
      rig.pose(f);
      const p = rig.tip.clone();
      const axis = p
        .clone()
        .sub(rig.grip)
        .multiplyScalar(1 / BLADE_LENGTH);
      if (j) length += path[j - 1].p.distanceTo(p);
      path.push({ p, axis, f, arc: length });
      if (j % 5 === 3 && j < segments - 5) {
        const tangent = p
          .clone()
          .sub(path[j - 1].p)
          .normalize();
        stream.push({ position: p.clone(), tangent, axis: axis.clone(), at: f });
      }
    }
    for (let j = 0; j <= segments; j++) {
      const { p, axis, f, arc } = path[j];
      // Keep the hot ridge on the real tip. Give it lateral momentum
      // after emission while the sword returns behind the shoulder.
      // The return cut starts just before the tip reverses. Ease in the
      // ink along this folded section without moving the ridge or its clock.
      const distance = (0.19 * j) / segments + (0.81 * arc) / length;
      const u = i === 1 ? distance * smooth(0.022, 0.105, distance) : distance;
      const vx = i === 0 ? 0.58 : i === 1 ? 0.91 : 0.02;
      driftPerPoint.set(axis.x * vx, axis.y * 0.03, axis.z * vx);
      if (i === 2) {
        radial.copy(p).sub(offset.set(0, 2.62, 0.16));
        const curl = smooth(41.4, 46.2, f);
        const angle = Math.atan2(radial.y, (radial.z - radial.x) * Math.SQRT1_2) + 0.54 * curl;
        driftPerPoint
          .set(-0.71 * Math.cos(angle), Math.sin(angle), 0.704 * Math.cos(angle))
          .multiplyScalar(3.21 - 0.28 * curl)
          .sub(radial)
          .multiplyScalar(1.69);
        axis.lerp(radial.normalize(), smooth(39.2, 40.96, f) * 0.43).normalize();
      }
      for (let k = 0; k < columns.length; k++) {
        const n = birth.length,
          v = columns[k];
        offset
          .copy(p)
          .addScaledVector(axis, v * (inner + outer) - inner)
          .toArray(a, a.length);
        uv.push(u, v);
        birth.push(f);
        driftPerPoint.toArray(drift, drift.length);
        if (j && k) {
          const m = n - columns.length;
          index.push(m - 1, m, n - 1, m, n, n - 1);
        }
      }
    }
    const geom = new T.BufferGeometry();
    geom.setAttribute("position", new T.Float32BufferAttribute(a, 3));
    geom.setAttribute("flight", new T.Float32BufferAttribute(drift, 3));
    geom.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geom.setAttribute("born", new T.Float32BufferAttribute(birth, 1));
    geom.setIndex(index);
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      uniforms: {
        frame,
        life: { value: life },
        taper: { value: i === 0 ? 0.51 : i === 1 ? 0.18 : 0 },
        width,
        power,
      },
      vertexShader: vertex,
      fragmentShader: fragment,
    });
    const mesh = new T.Mesh(geom, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4 + i;
    root.add(mesh);
    return { mesh, start, end, life };
  });
  for (const f of beats) {
    rig.pose(f);
    hit.push(rig.tip.clone());
  }
  return {
    hit,
    stream,
    width,
    power,
    update(f: number) {
      for (const l of layers) l.mesh.visible = f >= l.start - 0.3 && f <= l.end + l.life;
    },
  };
}
