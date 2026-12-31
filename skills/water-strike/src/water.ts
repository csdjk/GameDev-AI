import * as T from "three";
import { ease } from "../../tide-cut/src/motion";
import { brine } from "../../tide-cut/src/brine";
import { bladeSamples, energy, front, makeEdge, makeFan, makeStream, section, sweeps, V } from "./currents";
import { breakers, spray, upwelling } from "./spray";
import { createCrest } from "./crest";
import type { createFighter } from "./fighter";
import type { WaterSettings } from "./index";

// An edge seen end-on should still read as a blade. Expand the curved spine in
// view space so its highlight remains narrow as the wrist rolls over.
function bladeLight(sword: T.Object3D) {
  const power = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { power },
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 st;
      void main(){
        st=uv;
        float t=uv.x;
        vec4 p=modelViewMatrix*vec4(t*4.12,.021+t*t*.203,0.,1.);
        vec3 tangent=mat3(modelViewMatrix)*vec3(4.12,t*.406,.001);
        vec2 side=normalize(vec2(-tangent.y,tangent.x)+.00001);
        p.xy+=side*position.y*.59;
        p.z+=.033;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float power;
      void main(){
        float k=smoothstep(0.,.2,st.x);
        float d=abs(st.y-.5);
        float edge=1.-smoothstep(.021,.081,d/(1.-.8*pow(st.x,12.)));
        float glow=exp(-11.*d);
        vec3 pigment=vec3(.015,.38,1.25)*glow+vec3(1.21,2.52,3.55)*edge;
        gl_FragColor=vec4(pigment*k*(1.-smoothstep(.96,1.,st.x)),power);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 24, 1), material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(f: number) {
      mesh.matrix.copy(sword.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
      power.value = ease(28, 31, f) * (1 - ease(92, 101, f)) * (0.81 + 0.13 * Math.sin(f * 0.31));
      mesh.visible = power.value > 0;
    },
  };
}

function gathering() {
  const age = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { age },
    transparent: true,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec2 st;
      uniform float age;
      ${brine}
      void main(){
        vec2 q=st*2.-1.;
        float a=atan(q.y,q.x);
        float r=length(q);
        float arc=3.*a+.88*age-6.7*r;
        float swirl=sin(arc)+.32*sin(2.*arc)+.14*sin(6.*arc);
        float scatter=noise(19.*q+.7*age);
        float d=r-.67-.083*swirl+.049*(scatter-.5);
        float wash=noise(q*4.7+age*.42);
        float width=.041+.078*wash+.034*swirl;
        float lip=width-abs(d)-.4*smoothstep(3.5,9.,age)*(.98-wash);
        vec3 c=mix(navy,lake,cut(lip,.012));
        c=mix(c,glass,cut(d,.02));
        c=mix(c,pearl,cut(d+.17*scatter,.13));
        c=mix(c,rim,line(d+.028,.011));
        float flash=exp(-sq(age-1.47)*.61);
        float rays=exp(-abs(q.y)*48.)*exp(-abs(q.x)*2.37);
        float glint=(exp(-r*3.)+rays)*flash*5.*(1.-smoothstep(.65,1.,r));
        float coverage=cut(lip,0.)+line(d+.19,.006)*cut(wash,.54);
        float fade=1.-smoothstep(5.,9.,age);
        gl_FragColor=vec4(c*c*1.31+glint*vec3(.51,1.67,3.),min(1.,max(coverage*fade,glint))*(1.-smoothstep(.95,1.,r)));
      }
    `,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.position.set(-0.57, 1.14, 0.23);
  mesh.rotation.x = -0.47;
  return {
    mesh,
    draw(f: number) {
      const a = f - 28;
      mesh.visible = a > 0 && a < 9;
      mesh.scale.setScalar(1.05 + 1.48 * ease(0, 5.9, a));
      age.value = a;
    },
  };
}

export function createWater(
  fighter: ReturnType<typeof createFighter>,
  glow: T.IUniform<number>,
  settings: WaterSettings,
) {
  const root = new T.Group(),
    blade = bladeSamples(fighter);
  const effects = [
    gathering(),
    bladeLight(fighter.sword),
    makeEdge(blade),
    makeFan(blade),
    pressure(),
    upwelling(settings),
    spray(blade, settings),
    ...sweeps.flatMap((_, i) => [0, 1, 2].map((layer) => makeStream(blade, i, settings, layer))),
  ];
  const foam = breakers(blade, settings),
    crest = createCrest();
  root.add(...effects.map((effect) => effect.mesh), foam.root, crest.root);
  const x = new V(),
    y = new V(),
    z = new V(),
    q = new V(),
    basis = new T.Matrix4();
  const s = sweeps[2];
  function draw(f: number) {
    root.visible = settings.water;
    if (!settings.water) {
      glow.value = 0;
      return;
    }
    for (const e of effects) e.draw(f);
    foam.draw(f);
    const drawBlade = ease(28, 30, f) * (1 - ease(92, 102, f));
    const attack = energy(f, 0) + energy(f, 1) + energy(f, 2);
    glow.value = drawBlade * (1.04 + attack * 1.24 + 3.6 * (1 - ease(29, 34, f)));
    const head = crest.root;
    head.visible = f > 82.95 && f < 102;
    if (head.visible) {
      const u = front(2, f);
      section(blade, 2, u, f, head.position, y);
      section(blade, 2, u - 0.012, f, q, z);
      x.subVectors(head.position, q).normalize();
      x.lerp(q.set(-0.035, -0.99, 0.11), 0.46 * ease(83, 88, f)).normalize();
      z.crossVectors(x, y).normalize();
      y.crossVectors(z, x).normalize();
      head.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
      head.position.addScaledVector(x, -0.23 + 0.45 * ease(93, 101, f));
      head.scale.setScalar(2.12 * settings.dragonScale * ease(82.95, 85.9, f));
      crest.update((f - s.start) / 30);
    }
  }
  return {
    root,
    draw,
    dispose() {
      for (const { mesh } of effects) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      foam.dispose();
      crest.dispose();
      root.removeFromParent();
    },
  };
}

// Fine aerated meniscus on the outside of the three strokes. Its plane
// follows the turn, and the last one rotates up with the rising cut.
function pressure() {
  const power = { value: 0 },
    phase = { value: 0 };
  const geometry = new T.RingGeometry(0.81, 1.06, 138);
  const material = new T.ShaderMaterial({
    uniforms: { power, phase },
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 q;
      void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      uniform float power,phase;
      varying vec2 q;
      void main(){
        float a=atan(q.y,q.x);
        float wobble=sin(3.*a+phase);
        float r=length(q)-.965-.004*wobble;
        float trace=exp(-abs(r)*175.)+.23*exp(-abs(r+.044)*290.);
        float mist=exp(-abs(r+.018)*26.);
        float spray=pow(max(0.,sin(a*4.+phase+.6*sin(11.*a))),4.);
        gl_FragColor=vec4(vec3(.31,.75,1.)*(.52*trace+.27*mist),(.13+.55*spray+.25*wobble*wobble)*power);
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  function draw(f: number) {
    const i = sweeps.findIndex((s) => f > s.launch && f < s.launch + 12);
    mesh.visible = i !== -1;
    if (!mesh.visible) return;
    const a = f - sweeps[i].launch;
    power.value = ease(0, 2, a) * (1 - ease(2, 12, a));
    phase.value = a * 0.27;
    const r = 3.17 + 2.4 * (1 - Math.exp(-0.38 * a));
    if (i === 2) {
      mesh.rotation.set(-0.22, 0.18, 0);
      mesh.position.set(0, 2.88, -0.45);
      mesh.scale.set(1.13 * r, 0.94 * r, 1);
    } else {
      mesh.rotation.set(-Math.PI / 2 + (i === 0 ? 0.15 : -0.18), 0, 0);
      mesh.position.set(-0.27, 1.25, 0.07);
      mesh.scale.setScalar(r);
    }
  }
  return { mesh, draw };
}
