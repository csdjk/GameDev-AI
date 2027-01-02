import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import { waterForms, type WaterForm } from "./forms";
import type { Track } from "./wave-paths";
import type { WaterSettings } from "./index";

type Wake = {
  start: number;
  life: number;
  point: T.Vector3;
  reach: number;
  breadth: number;
  lift: number;
  angle: number;
  swirl: number;
  pool: number;
};

// Sample the moving sword and the actual support toes. Once released, the
// crests stay at the point of contact even when the next step changes side.
function contacts(form: WaterForm, track: Track) {
  const { hits, peak } = waterForms[form];
  const marks: Wake[] = [];
  const hip = (f: number) => track.at(f, "hip");
  const tip = (f: number) => track.at(f, "tip");
  function wake(
    start: number,
    life: number,
    point: T.Vector3,
    reach: number,
    breadth: number,
    lift: number,
    angle = 0,
    swirl = 0,
    pool = 0,
  ) {
    marks.push({ start, life, point, reach, breadth, lift, angle, swirl, pool });
  }
  function skim(f: number, reach: number, depth: number) {
    const a = tip(f - 2),
      b = tip(f + 2);
    const center = tip(f).lerp(hip(f), 0.17);
    wake(f - 1, 23, center, reach, depth, 0.6, -Math.atan2(b.z - a.z, b.x - a.x));
  }
  switch (form) {
    case "surface":
      skim(peak, 2.24, 0.48);
      break;
    case "wheel":
      wake(62, 30, hip(64).add(new T.Vector3(0.8, 0, 0)), 2.1, 1.5, 1.25);
      break;
    case "lateral":
      wake(peak - 3, 24, hip(peak), 3.27, 2.88, 0.44, 0, 1);
      break;
    case "dance":
      hits.forEach((f, i) => wake(f - 3, 23, hip(f), 1.75, 0.7, 0.52, i === 1 ? -0.64 : 0.64));
      break;
    case "tide":
      hits.forEach((f, i) => skim(f, 1.55 + i * 0.31, 0.68));
      break;
    case "rain":
    case "calm": {
      const calm = form === "calm";
      const center = hip(peak);
      wake(
        calm ? 26 : 45,
        calm ? 87 : 63,
        center,
        calm ? 4.42 : 3.65,
        calm ? 4.42 : 3.1,
        0.18,
        0,
        0,
        calm ? 1 : 0.64,
      );
      for (const [i, side] of (["left", "right"] as const).entries()) {
        wake((calm ? 41 : 61) + i * 7, 34, track.at(peak, side), 1.38, 1.38, 0.27);
      }
      break;
    }
    case "whirlpool":
      wake(31, 67, hip(48), 3.88, 3.88, 0.97, 0, 1);
      break;
    case "combine":
      wake(33, 40, hip(43), 2.65, 2.65, 0.82, 0, 1);
      wake(62, 42, hip(72), 2.96, 2.96, 0.95, 0, -1);
      break;
    case "thrust":
    case "curve":
      hits.forEach((f, i) => {
        const axis = track.axis(f);
        wake(f, 22, tip(f).addScaledVector(axis, 0.76), 1.4, 0.54, 0.5, -Math.atan2(axis.z, axis.x));
      });
      break;
    case "basin":
      wake(58, 43, tip(peak), 3.55, 3.55, 1.8);
      break;
    case "splash":
      hits
        .slice(0, -1)
        .forEach((f, i) =>
          wake(f, 26, track.at(f, i % 2 ? "right" : "left"), 1.19, 0.93, 0.86, i % 2 ? 0.5 : -0.5),
        );
      skim(peak, 1.7, 0.63);
      break;
    case "flux":
      throw Error("Constant Flux uses its own blade wake");
  }
  return marks;
}

// Each patch has a moving height field, so the silhouette and highlights
// follow the pressure front even at a low viewing angle.
export function formFloor(form: WaterForm, track: Track, settings: WaterSettings) {
  const root = new T.Group();
  root.name = "Water contact";
  const geometry = new T.PlaneGeometry(2, 2, 92, 92).rotateX(-Math.PI / 2);
  const patches = contacts(form, track).map((m, i) => {
    const time = { value: 0 },
      strength = { value: 0 };
    const material = new T.ShaderMaterial({
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      uniforms: { time, strength, swirl: { value: m.swirl }, pool: { value: m.pool }, life: { value: m.life } },
      vertexShader: `
        uniform float time,strength,swirl,pool,life;
        varying vec2 q;
        varying vec3 world;
        varying float high;
        float bump(float d,float w){return exp(-d*d*w);}
        void main() {
          q=position.xz;
          float a=atan(q.y,q.x+.00001);
          float r=length(q);
          float age=time/life;
          float run=1.-exp(-age*3.);
          float spin=cos(4.*a+swirl*(10.*r-.31*time));
          float phase=r+.022*sin(a*9.+.23*time)+.016*cos(a*17.-time*.31);
          float rings=bump(phase-run*.88,555.)+.55*bump(phase-run*.88+.135,875.);
          high=mix(rings, (.25+.75*pow(.5+.5*spin,3.))*smoothstep(.18,.82,r),abs(swirl));
          high*=strength*smoothstep(0.,.08,age)*(1.-smoothstep(.3,1.,age))*(1.-smoothstep(.78,1.,r));
          vec3 p=position;
          p.y+=.096*high;
          world=(modelMatrix*vec4(p,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        uniform float time,swirl,pool,life;
        varying vec2 q;
        varying vec3 world;
        varying float high;
        ${brine}
        void main(){
          float age=time/life, r=length(q);
          float a=atan(q.y,q.x+.00001);
          float noiseA=noise(q*6.7+time*.028);
          float flow=noise(q*19.+vec2(-time*.036,noiseA));
          float calm=step(.01,pool);
          float moving=max(calm,abs(swirl));
          float spread=mix(1.-exp(-age*3.),smoothstep(0.,.28,age),moving);
          float shore=.918+.036*sin(5.*a+.033*time)+.019*sin(11.*a-.088*time)
                      +.058*(noiseA-.5)+.024*(flow-.5);
          float bound=mix(.955-.13*(1.-noiseA),shore,calm)*spread;
          float band=r-bound;
          float mask=1.-smoothstep(-.105,.012,band);
          float fading=smoothstep(0.,.074,age)*(1.-smoothstep(.64,1.,age));
          float alive=fading*mask;
          if(r>1.02)discard;
          float streak=4.*a+swirl*(10.*r-.31*time);
          float signature=sin(streak+.52*flow);
          float wash=.24*noiseA+.16*flow+.58*high;
          float curl=abs(swirl)*smoothstep(.05,.78,r)*smoothstep(.35,.93,signature);
          vec3 n=normalize(cross(dFdx(world),dFdy(world)));
          vec3 view=normalize(cameraPosition-world);
          float glint=pow(1.-abs(dot(view,n)),3.);
          float wave=high+curl*.33;
          vec3 hue=mix(navy,blue,cut(wash,.27));
          hue=mix(hue,lake,cut(wave,.25));
          hue=mix(hue,glass,cut(wave,.49));
          float foam=line(wave-.54,.04)*smoothstep(.14,.6,flow);
          foam+=line(band+.058,.007)*smoothstep(.40,.69,flow);
          foam+=line(signature-.8,.03)*curl;
          vec3 col=hue*hue+vec3(.07,.35,.55)*glint;
          float alpha=.23+.23*clamp(wave,0.,1.);
          if(pool>.0){
            // A film of still water shows the underlying studio reflection.
            vec2 p=q*vec2(1.,1.16);
            float undulation=noise(vec2(p.x*4.,p.y*36.-time*.12));
            float lakeLight=.43-.49*p.y+.13*undulation+.045*sin(28.*p.y+noiseA*3.+time*.09);
            col=mix(vec3(.002,.029,.089),vec3(.054,.35,.67),clamp(lakeLight,0.,1.));
            float reflection=exp(-18.*sq(p.x-.22+.09*undulation+.05*sin(16.*p.y)));
            col+=reflection*cut(undulation,.55)*vec3(.085,.22,.28)*smoothstep(-.75,.6,p.y);
            alpha=.67*pool;
            float rain=0.;
            for(int i=0;i<11;i++){
              float k=float(i);
              float t=fract((time*.05+k*.19)*(1.2-.36*pool));
              vec2 c=vec2(cos(k*2.4),sin(k*2.4))*(.19+.064*k);
              float d=length(q-c)-.112*t;
              rain+=line(d,.0024)*sin(t*3.14159)*(1.-.67*pool);
            }
            // The runoff leaves a broken, moving boundary around a quiet centre.
            float lip=band+.072+.017*(flow-.5);
            float outer=cut(lip,-.038)*cut(-lip,-.046);
            col=mix(col,vec3(.02,.21,.63),outer*.72);
            foam=(line(lip,.006)+.45*line(lip+.031,.003))*cut(flow,.42)+rain*.67;
            foam+=.46*outer*cut(undulation+.42*noiseA,.81);
            float ring=r-.26-.16*sin(time*.05)+.004*(flow-.5);
            foam+=.31*line(ring,.003)+.11*line(ring+.032,.002);
            alive*=smoothstep(0.,.28,noiseA*.5+.5*(1.-r));
          }
          col+=vec3(.15,.56,.88)*.35*line(band+.06,.018)*(1.-calm);
          gl_FragColor=vec4(col*alpha+vec3(.55,.91,1.18)*foam,alpha)*alive;
        }`,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "Wake " + i;
    mesh.rotation.y = m.angle;
    mesh.position.set(m.point.x, 0.009 + i * 0.001, m.point.z);
    mesh.renderOrder = m.pool ? -4 : -3;
    root.add(mesh);
    return { mesh, m, time, strength };
  });
  return {
    root,
    draw(f: number) {
      root.visible = settings.water;
      for (const { mesh, m, time, strength } of patches) {
        const t = f - m.start;
        mesh.visible = t > 0 && t < m.life;
        if (!mesh.visible) continue;
        time.value = t;
        strength.value = m.lift * settings.foamHeight;
        const width = 0.72 + 0.28 * settings.waveWidth;
        mesh.scale.set(m.reach * width, 1, m.breadth * width);
      }
    },
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      for (const { mesh } of patches) mesh.material.dispose();
    },
  };
}
