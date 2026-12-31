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
 float elapsed=max(0.,age+.24-.39*p.x);
 float spread=smoothstep(0.,.48,elapsed);
 // A sharp deposit remains inside a broader, slowly spreading wet boundary.
 uv.y=.5+(uv.y-.5)/(1.+.19*spread);
 uv+=(paper.rg-.5)*vec2(.018,.07)*(.32+spread);
 float wash=1.-texture2D(stamp,uv).r;
 float damp=1.-texture2D(stamp,uv+(paper.gb-.5)*.024*spread,3.5).r;
 vec2 fringe=vec2(uv.x,.5+(uv.y-.5)/(1.+.22*spread))+(paper.rg-.5)*.04*spread;
 float halo=(1.-texture2D(stamp,fringe,4.7).r)*spread;
 float bleed=max(damp*(.32+.66*spread),halo*.84)*(.64+.72*paper.r);
 // A loaded brush leaves a continuous spine, then separates into fine
 // strands. Follow the travel direction rather than the screen axes.
 float pressure=smoothstep(.015,.4,p.x)*(1.-smoothstep(.76,1.,p.x));
 float lane=p.y-.47-.075*sin(p.x*7.6+.5)-.085*(paper.r-.5);
 vec2 fibres=texture2D(brush,vec2(.17*p.x+.41*variation,.5+.69*lane)).gb;
 float bristle=lane+.054*(fibres.x-.5)+.027*(paper.g-.5);
 float pen=.016+.093*pressure*(.71+.63*paper.r);
 float split=smoothstep(.48,.72,fibres.y)*dry;
 float loaded=(1.-smoothstep(.36*pen,1.54*pen,abs(bristle)))*pressure;
 float core=max(wash,loaded*(.42+.36*paper.g+.24*fibres.x))*(1.-.94*split);
 float erosion=fade*(.45+.65*paper.g);
 float density=max(core-dry*.19*paper.b,bleed*.61)-erosion;
 float alpha=smoothstep(.025,.34,density)*(.42+.58*smoothstep(.14,.63,density));
 float shade=smoothstep(.035,.63,core*.87+damp*.13);
 vec3 water=mix(vec3(.26,.28,.31),body*.14,moon);
 vec3 mid=mix(vec3(.065,.078,.09),body*.23,moon);
 water=mix(water,edge*1.25,magic);
 mid=mix(mid,accent*.74,magic);
 vec3 pigment=mix(water,mid,smoothstep(0.,.51,shade));
 float contactLight=1.-smoothstep(.0,.095,abs(age));
 pigment+=edge*contactLight*(.08+.32*paper.g)*smoothstep(.08,.45,core)*(1.-.79*moon);
 pigment=mix(pigment,body,smoothstep(.29,.94,shade));
 // Keep silver fibres legible where the pale target catches the key light.
 pigment+=moon*body*(1.2+.94*fibres.y)*smoothstep(.5,.85,core);
 pigment+=edge*.052*spread*max(0.,max(damp,halo)-core);
 float reveal=1.-smoothstep(head-.065,head,p.x+.048*(paper.g-.5));
 float front=1.-smoothstep(.0,.075,abs(head-p.x-.035));
 // A narrow, tapering edge reads through the ink during the swing.
 float line=abs(bristle+pen*1.06+.013*sin(14.*p.x));
 float aa=max(.001,fwidth(line)*.55);
 float edgeWidth=.002+.009*pressure*(.32+1.23*fibres.y);
 float hair=1.-smoothstep(max(0.,edgeWidth-aa),edgeWidth+aa,line);
 float trace=hair*pressure*(1.-split)*smoothstep(.17,.6,paper.g)*(1.-smoothstep(.02,.48,age));
 pigment+=mix(accent*2.1,edge*1.68,.63*front+.27)*trace;
 pigment+=edge*front*core*(.42+magic*.58);
 alpha=max(alpha,trace);
 float border=smoothstep(0.,.035,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
 gl_FragColor=vec4(pigment,alpha*border*reveal*(1.-fade));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function ribbon(i: number, brush: T.Texture, stamp: T.Texture) {
  const geo = new T.PlaneGeometry(1, 1, 144, 8),
    pos = geo.attributes.position,
    uv = geo.attributes.uv;
  const spread = new T.BufferAttribute(new Float32Array(pos.count * 3), 3),
    point = new T.Vector3();
  for (let j = 0; j < pos.count; j++) {
    const u = uv.getX(j),
      v = uv.getY(j) - 0.5;
    path(i, u, point);
    // Brush pressure is radial in the horizontal sweep, normal to the
    // vertical rising arc and narrow across the final straight thrust.
    const width = v * (i===2 ? .126 : i===1 ? .44 : .52);
    const angle=(u-beats[i].contact)*3.42;
    pos.setXYZ(j,point.x,point.y,point.z);
    if(i===0)spread.setXYZ(j,width*point.x,width*(.42+.23*Math.sin(6*u)),width*point.z);
    else if(i===1)spread.setXYZ(j,width*Math.cos(angle),width*Math.sin(angle),width*.19);
    else spread.setXYZ(j,0,width*(1.13-.59*u),width*.2);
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
    mesh.scale.set(s.radius,2.5,s.radius);
    uniforms.width.value =
      s.width *
      (s.style === "moon" ? 1.05 : 1) *
      (0.85 + 0.15 * ease(-b.lead, 0, age));
    uniforms.age.value = age;
    uniforms.head.value =
      strokeProgress(i, age) + 0.045 + 0.045 * ease(0, b.tail, age);
    uniforms.fade.value = ease(
      i === 0 ? 0.24 : 0.12,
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
