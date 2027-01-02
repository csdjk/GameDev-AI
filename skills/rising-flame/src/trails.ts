import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import type { Section } from "./path";
import type { FireSettings } from "./fire";

// Each lick lifts from a previously lit section. The origin and the first
// tangent are shared with the main crest, including the bank behind Quinn.
export function makeTrails(path: Section[]) {
  const rand = random(7526);
  const stroke: number[] = [],
    form: number[] = [],
    origins: number[] = [];
  function emit(s: Section, start: number, life: number, broad: boolean) {
    const angle = Math.atan2(-s.dir.x, -s.dir.y);
    origins.push(s.tip.x, s.tip.y, s.tip.z);
    stroke.push(start, life, angle, rand() * Math.PI * 2);
    form.push(
      0.54 + rand() * 0.95,
      0.17 + 0.48 * rand(),
      broad ? 0.028 + rand() * 0.058 : 0.004 + rand() * 0.01,
      rand() - 0.5,
    );
  }
  for (let i = 0; i < 67; i++) {
    const progress = (i + rand()) / 67;
    const sample = path.find((s) => s.progress >= progress)!;
    const first = i % 3 === 0;
    const start = first
      ? sample.f + 0.15 + rand() * 1.7
      : T.MathUtils.lerp(sample.f + 2, sample.expires, rand());
    emit(sample, start, first ? 9 + rand() * 7 : 13 + rand() * 13, !first && i % 4 === 1);
  }
  const base = new T.PlaneGeometry(1, 1, 36, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(base.index);
  geometry.setAttribute("position", base.attributes.position);
  geometry.setAttribute("stroke", new T.InstancedBufferAttribute(new Float32Array(stroke), 4));
  geometry.setAttribute("form", new T.InstancedBufferAttribute(new Float32Array(form), 4));
  geometry.setAttribute("origin", new T.InstancedBufferAttribute(new Float32Array(origins), 3));
  geometry.instanceCount = stroke.length / 4;
  base.dispose();

  const frame = { value: 0 },
    trailLength = { value: 1 },
    width = { value: 1 },
    curl = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { frame, trailLength, width, curl },
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec3 origin;
      attribute vec4 stroke, form;
      uniform float frame, trailLength, width, curl;
      varying vec4 ink;
      void main() {
        float age=(frame-stroke.x)/stroke.y;
        if(age<=0. || age>=1.) {gl_Position=vec4(2.,2.,2.,1.);return;}
        float u=position.x+.5, side=position.y*2.;
        float head=age*(2.-age);
        float life=smoothstep(0.,.1,age)*(1.-smoothstep(.4,1.,age));
        float flown=max(0.,head-(1.-u)*min(head,.61*trailLength));
        float size=form.z*life*(.76+.24*width);
        float band=size*sin(3.14159*u)*(.44+u);
        float halfSpan=max(.008,band);
        float phase=stroke.w+age*5.;
        float bend=sin(10.*u+phase)+.31*sin(16.*u-1.8*phase);
        float thick=smoothstep(.017,.042,form.z);
        float arc=flown*form.x;
        float a=stroke.z+arc;
        vec2 normal=vec2(-sin(a),-cos(a));
        vec2 start=vec2(-sin(stroke.z),-cos(stroke.z));
        float drift=form.y*head*head*life+.1*head;
        float ripple=(.01+.043*thick)*bend*curl*life;
        float spread=(drift+ripple)*(.98-.55*abs(normal.y));
        vec3 p=origin;
        p.xy+=1.44*(normal-start)+normal*(spread+side*halfSpan);
        p.y=max(.022,p.y+.16*age*age);
        p.z+=form.w*(.15+head)+.085*sin(arc+phase);
        ink=vec4(side,life*band/halfSpan,thick,u);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 ink;
      void main(){
        float x=ink.x, d=abs(x);
        float aa=min(.45,fwidth(x)*.5);
        float band=1.-smoothstep(.69-aa,.73+aa,d);
        float line=1.-smoothstep(.13,.32+aa,abs(x-.46));
        float opacity=(1.-smoothstep(.8-aa,1.,d))*ink.y;
        vec3 hot=mix(vec3(2.3,.19,.005),vec3(3.1,1.51,.26),ink.w);
        vec3 c=mix(vec3(.34,.002,.001),hot,band);
        float core=1.-smoothstep(.16,.26+aa,abs(x+.14+.14*sin(ink.w*7.)));
        c=mix(c,mix(vec3(1.28,.039,.001),hot,core),ink.z*band);
        c+=vec3(2.5,1.38,.54)*line*ink.z;
        gl_FragColor=vec4(c,opacity);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=opacity;
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Sheared flame tips";
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return {
    mesh,
    draw(f: number, settings: FireSettings) {
      frame.value = f;
      width.value = settings.flameWidth;
      curl.value = settings.curl;
      trailLength.value = settings.trails;
      mesh.visible = settings.trails > 0 && f > path[0].f && f < 125;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
