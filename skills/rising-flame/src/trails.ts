import * as T from "three";
import { random } from "../../tide-cut/src/motion";
import { centerY, planeZ, radius, type FireSettings } from "./fire";

// Every stroke has a birth, a flight and a finite tail. In particular, a
// backward seek never needs the positions from the previous rendered frame.
export function makeTrails() {
  const rand = random(7526);
  const instances: number[] = [];
  const form: number[] = [];
  function add(
    floor: boolean,
    birth: number,
    life: number,
    angle: number,
    arc: number,
    spread: number,
    size: number,
    depth: number,
  ) {
    instances.push(birth, life, angle, floor ? 1 : 0);
    form.push(arc, spread, size, depth);
  }

  // The first strokes skim the blade's low point. The second group opens
  // with the rolling crest. Later strokes lift off at staggered positions.
  for (let i = 0; i < 18; i++) {
    add(
      true,
      39.75 + rand() * 4.2,
      12 + rand() * 16,
      rand() * 6.28,
      0.55 + rand() * 1.55,
      0.78 + rand() * 1.36,
      0.008 + rand() ** 2 * 0.037,
      rand(),
    );
  }
  for (let i = 0; i < 62; i++) {
    const early = i < 14;
    const angle = early ? 0.12 + rand() * 1.52 : rand() * 6.28;
    const start = early ? 40.4 + 1.92 * angle : 45 + 1.2 * angle + rand() * 40;
    const thin = i % 3 !== 0;
    add(
      false,
      start,
      (early ? 12 : 16) + rand() * 16,
      angle,
      (thin ? 0.36 : 0.25) + rand() * (early ? 1.45 : 0.96),
      0.19 + rand() * 0.64,
      thin ? 0.006 + rand() * 0.012 : 0.029 + rand() * 0.045,
      rand() - 0.5,
    );
  }
  const base = new T.PlaneGeometry(1, 1, 56, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(base.index);
  geometry.setAttribute("position", base.attributes.position);
  geometry.setAttribute("stroke", new T.InstancedBufferAttribute(new Float32Array(instances), 4));
  geometry.setAttribute("form", new T.InstancedBufferAttribute(new Float32Array(form), 4));
  geometry.instanceCount = instances.length / 4;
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
      attribute vec4 stroke, form;
      uniform float frame, trailLength, width, curl;
      varying vec4 ink;
      void main() {
        float age = (frame-stroke.x)/stroke.y;
        if(age<=0. || age>=1.) { gl_Position=vec4(2.,2.,2.,1.); return; }
        float u = position.x+.5, edge = position.y*2.;
        float p = age*(2.-age);
        float life = smoothstep(0.,.19,age)*(1.-smoothstep(.47,1.,age));
        float size = form.z * life * (.64+.36*width);
        float body = sin(3.14159265*u)*(.47+.78*u);
        float phase = stroke.z + 5.9*age;
        float hook = sin(8.*u+phase) + .31*sin(15.*u-1.8*phase);
        float tail = (1.-u)*form.x*trailLength*life;
        float a = stroke.z + p*(.63+form.x) - tail;
        // Preserve fractional coverage at distance. Fading subpixel lines
        // by area avoids a necklace of disconnected bright pixels.
        float band = size * body;
        float halfSpan = max(.009,band);
        float coverage = band/halfSpan;
        vec3 point;
        if(stroke.w>.5){
          float r = .12 + form.y*p - tail*.13 + edge*max(.03,band);
          coverage = min(1.,band/.03);
          point = vec3(-.62-r*sin(a)*1.32,.017+.023*form.w+.018*age, .3-r*.81*cos(a));
        }else{
          // A long stroke cannot wrap behind the caster before ignition.
          if(stroke.x<44.) a = max(-.22,a);
          float thick = smoothstep(.018,.065,form.z);
          float fold = (.018+.072*thick)*hook*curl;
          // A hot tongue curls back at its tip. The very fine strokes
          // carry the longer, smoother lines of the cut.
          a -= thick*.052*smoothstep(.74,1.,u)*curl*trailLength*life;
          vec2 normal = vec2(-sin(a),-cos(a));
          float reach = (form.y*p + fold*body + .13*(u-.5)*life);
          float cap = 1.-.66*smoothstep(.42,1.,abs(normal.y));
          float r = ${radius}+.072*width+reach*cap + edge*halfSpan*(1.25+.34*hook);
          point = vec3(r*normal, ${planeZ} + form.w*(.5+p) + .084*sin(4.*a+phase));
          point.y += ${centerY} + .12*age*age;
          point.y = max(.02,point.y);
        }
        ink = vec4(edge,life*coverage,form.z,u);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(point,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 ink;
      void main(){
        float x = ink.x, d = abs(x);
        float wide = smoothstep(.018,.05,ink.z);
        float aa = min(.45,fwidth(x)*.5);
        float band = 1.-smoothstep(.69-aa,.73+aa,d);
        float line = 1.-smoothstep(.13,.32+aa,abs(x-.46));
        float mask = (1.-smoothstep(.8-aa,1.,d))*ink.y;
        vec3 hot = mix(vec3(2.5,.39,.014),vec3(2.4,1.36,.19),ink.w);
        vec3 c = mix(vec3(.36,.006,.001),hot,band);
        float core = 1.-smoothstep(.16,.26+aa,abs(x+.14+.14*sin(ink.w*7.)));
        c = mix(c,mix(vec3(1.28,.05,.001),hot,core),wide*band);
        c += vec3(2.5,1.38,.54)*line*wide;
        gl_FragColor = vec4(c,mask);
        #include <colorspace_fragment>
        gl_FragColor.rgb *= mask;
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Sheared flame tips";
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    draw(f: number, settings: FireSettings) {
      frame.value = f;
      width.value = settings.flameWidth;
      curl.value = settings.curl;
      trailLength.value = settings.trails;
      mesh.visible = settings.trails > 0 && f > 36 && f < 125;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
