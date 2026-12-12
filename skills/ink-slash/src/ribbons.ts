import * as T from "three";
import {
  path,
  strokeProgress,
  beats,
  ease,
  styles,
  type BrushSettings as Settings,
} from "./motion";
const vertexShader = `
attribute vec3 spread;
uniform float width;
varying vec2 p;
void main(){
 p=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position+spread*width,1.);
}`;
const fragmentShader = `
uniform sampler2D brush,stamp;
uniform vec3 body,edge,accent;
uniform float head,fade,dry,magic,moon,age,variation;
varying vec2 p;
void main(){
 vec2 uv=vec2(p.x,mix(p.y,1.-p.y,variation));
 vec3 paper=texture2D(brush,uv).rgb;
 float elapsed=max(0.,age+.14-.21*p.x);
 float spread=smoothstep(0.,.48,elapsed);
 // A sharp deposit remains inside a broader, slowly spreading wet boundary.
 uv.y=.5+(uv.y-.5)/(1.+.19*spread);
 uv+=(paper.rg-.5)*vec2(.018,.07)*(.32+spread);
 float core=1.-texture2D(stamp,uv).r;
 float damp=1.-texture2D(stamp,uv+(paper.gb-.5)*.024*spread,3.5).r;
 vec2 fringe=vec2(uv.x,.5+(uv.y-.5)/(1.+.22*spread))+(paper.rg-.5)*.04*spread;
 float halo=(1.-texture2D(stamp,fringe,4.7).r)*spread;
 float bleed=max(damp*(.32+.66*spread),halo*.84)*(.64+.72*paper.r);
 float erosion=fade*(.45+.65*paper.g);
 float density=max(core-dry*.19*paper.b,bleed*.71)-erosion;
 float alpha=smoothstep(.025,.34,density)*(.42+.58*smoothstep(.14,.63,density));
 float shade=smoothstep(.035,.69,core*.87+damp*.13);
 vec3 water=mix(vec3(.48,.48,.45),edge*.93,moon);
 vec3 mid=mix(vec3(.065,.078,.09),edge*.47,moon);
 water=mix(water,edge*1.25,magic);
 mid=mix(mid,accent*.74,magic);
 vec3 pigment=mix(water,mid,smoothstep(0.,.51,shade));
 float contactLight=1.-smoothstep(.0,.095,abs(age));
 pigment+=edge*contactLight*(.24+.76*paper.g)*smoothstep(.08,.45,core);
 pigment=mix(pigment,body,smoothstep(.29,.94,shade));
 pigment+=edge*.14*spread*max(0.,max(damp,halo)-core);
 float reveal=1.-smoothstep(head-.065,head,p.x+.048*(paper.g-.5));
 float front=1.-smoothstep(.0,.075,abs(head-p.x-.035));
 pigment+=edge*front*core*(.22+magic*.65);
 float border=smoothstep(0.,.035,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
 gl_FragColor=vec4(pigment,alpha*border*reveal*(1.-fade));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function ribbon(i: number, brush: T.Texture, stamp: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1, 144, 1),
    pos = geo.attributes.position,
    uv = geo.attributes.uv;
  const spread = new T.BufferAttribute(new Float32Array(pos.count * 3), 3),
    point = new T.Vector3();
  for (let j = 0; j < pos.count; j++) {
    const u = uv.getX(j),
      v = uv.getY(j) - 0.5;
    path(i, u, point);
    const thickness = i === 2 ? 1.65 : 1.32;
    const twist = 0.28 * Math.sin(5 * u + i);
    const dx = i === 1 ? -0.45 : point.x * 0.56,
      dy = i === 2 ? 0.58 * (point.y - 0.37) : i === 1 ? 0.28 : 0.32 + twist,
      dz = i === 2 ? 0.26 + twist : point.z * 0.64;
    pos.setXYZ(j, point.x, point.y, point.z);
    spread.setXYZ(
      j,
      dx * v * thickness,
      dy * v * thickness,
      dz * v * thickness,
    );
  }
  geo.setAttribute("spread", spread);
  const uniforms = {
    brush: { value: brush },
    stamp: { value: stamp },
    width: { value: 1 },
    body: { value: new T.Color() },
    edge: { value: new T.Color() },
    accent: { value: new T.Color() },
    head: { value: 0 },
    fade: { value: 0 },
    dry: { value: 0 },
    variation: { value: i === 1 ? 1 : 0 },
    moon: { value: 0 },
    magic: { value: 0 },

    age: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = i + 1;
  function sample(time: number, s: Settings) {
    const b = beats[i],
      age = time - b.at,
      style = styles[s.style];
    mesh.visible =
      age >= -b.lead && age < (i === 2 ? 0.82 : i === 0 ? 0.94 : 0.74);
    if (!mesh.visible) return;
    mesh.scale.setScalar(s.radius);
    uniforms.width.value =
      s.width *
      (s.style === "moon" ? 1.05 : 1) *
      (0.85 + 0.15 * ease(-b.lead, 0, age));
    uniforms.age.value = age;
    uniforms.head.value =
      strokeProgress(i, age) + 0.045 + 0.045 * ease(0, b.tail, age);
    uniforms.fade.value = ease(
      i === 0 ? 0.38 : 0.06,
      i === 2 ? 0.82 : i === 0 ? 0.94 : 0.74,
      age,
    );
    uniforms.dry.value = s.dry;
    uniforms.body.value.set(s.color);
    uniforms.edge.value.set(style.edge);
    uniforms.accent.value.set(style.accent);
    uniforms.moon.value = Number(s.style === "moon");
    uniforms.magic.value = Number(s.style === "astral");
  }
  return {
    mesh,
    sample,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
