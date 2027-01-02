import * as T from "three";
import { brine } from "../../tide-cut/src/brine";
import type { WaterSettings } from "./index";

// Shared with the jets emitted along the rising cut.
export const shore = new T.Vector3(0.15, 0.012, 2.37);
export const run = new T.Vector3(6.25, 0, -4.17);

export function createImpact(settings: Pick<WaterSettings, "water" | "waveWidth">) {
  const frame = { value: 0 }, width = { value: 1 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Keep the wet film above the floor at grazing angles without drawing
    // through the fighter or the spray in front of it.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    premultipliedAlpha: true,
    uniforms: { frame, width, lengthXZ: { value: run.length() } },
    vertexShader: `
      uniform float frame, width, lengthXZ;
      varying vec2 trace;
      varying vec3 world, normalWS;
      varying float crest;

      // The cut opens quickly. Successive bow waves travel more slowly,
      // each reaching the sides a little later than the centre.
      float pulse(float t) { return exp(-t*t); }
      float surface(vec2 p) {
        float x=p.x/lengthXZ+.5;
        float z=p.y/width;
        float t=frame-79.2;
        float bend=sqrt(z*z+.016)-.126;
        float bow=bend*(1.6+3.1*bend)+z*.57*sin(14.*x-.27*t);
        bow+=.12*sin(17.*x+8.*z-.46*t)+.14*sin(24.*x-9.*z-.71*t);
        float leading=pulse((t-1.-9.*x-2.*x*x-bow)*1.39);
        float second=pulse((t-6.2-13.7*x-.83*bow)*1.12);
        float last=pulse((t-12.2-16.*x-1.12*bow)*.94);
        float trailing=.5+.5*cos(3.3*(t-14.7*x-1.27*bow));
        float radiating=.5+.5*sin(29.*bend+12.*x-1.11*t+z*2.);
        float wake=leading+.8*second+.52*last;
        wake+=(.135+.10*wake)*trailing+.145*radiating;
        return wake*(1.-smoothstep(.33,.56,bend))*smoothstep(0.,2.,t-3.*x)
          *(1.-smoothstep(16.,25.,t-11.*x));
      }
      void main(){
        trace=vec2(uv.x,position.z);
        vec2 p=position.xz;
        crest=surface(p);
        vec2 dx=vec2(.032,0.);
        float sx=surface(p+dx)-surface(p-dx);
        float sz=surface(p+dx.yx)-surface(p-dx.yx);
        const float lift=.069;
        normalWS=mat3(modelMatrix)*vec3(-lift*sx,.064,-lift*sz);
        vec3 lifted=position+vec3(0.,lift*crest,0.);
        world=(modelMatrix*vec4(lifted,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader: `
      varying vec2 trace;
      varying vec3 world, normalWS;
      varying float crest;
      uniform float frame,width;
      ${brine}
      void main(){
        float x=trace.x;
        float t=frame-79.2;
        float age=t-3.*x;
        float ends=smoothstep(0.,.17,x)*(1.-smoothstep(.77,1.,x));
        float rise=smoothstep(0.,8.,age);
        vec2 uv=vec2(13.*x-.12*age,trace.y*5.);
        float flow=noise(uv);
        float spray=noise(uv*vec2(3.2,1.8)+flow+age*.027);
        float z=trace.y+ends*(.04*(flow-.5)+.015*sin(x*28.+age*.28));
        float across=abs(z);
        float span=width*ends*(.11+.43*rise);
        float edge=across-span*(.75+.33*flow+.17*spray);
        float film=1.-smoothstep(-.04,.04,edge);

        // Drain in the direction of travel. The edges split into small
        // patches first while the deeper part of the slit is still moving.
        float tail=t-11.*x;
        float recede=smoothstep(14.,26.,tail);
        float depth=.32+.41*flow+.31*spray-.42*across/max(.06,span);
        depth+=.16*(noise(vec2(x*32.,z*7.)+flow)-.5);
        float wet=1.-smoothstep(depth-.11,depth+.11,1.16*recede);
        float life=smoothstep(0.,1.1,age)*(1.-recede*recede)*smoothstep(0.,.48,ends);

        vec3 n=normalize(normalWS);
        vec3 eye=normalize(cameraPosition-world);
        float slope=1.-clamp(dot(n,eye),0.,1.);
        float reflected=reflect(-eye,n).y;
        float ripple=crest+.13*(spray-.5);
        float bright=smoothstep(.36,.89,ripple);
        float foam=line(ripple-.52,.038)*smoothstep(.28,.7,spray);
        float rimLight=line(edge,.013)*smoothstep(.5,.78,spray)*rise;
        float glint=pow(slope,4.)*smoothstep(.06,.38,crest)*(.5+.75*spray);

        // Small wavelets radiate from the steel and slip downstream through
        // the larger folds. They break up before the underlying film dries.
        float drift=t-12.4*x;
        float rip=across/width+.058*(flow-.5)+.025*sin(24.*x+7.*z-.72*t);
        float lobes=sin(22.*rip-1.1*drift+1.3*flow+.91*crest);
        float thread=smoothstep(.865,.997,lobes)*smoothstep(.36,.75,spray);
        float afterglow=smoothstep(.025,.22,rip)*rise*(1.-smoothstep(15.,22.,drift));
        vec3 water=mix(vec3(.001,.034,.104),vec3(.008,.258,.53),
          smoothstep(.05,.85,.36*flow+.54*reflected+.32*ripple+.095*lobes));
        float alpha=film*(.37+.16*bright-.09*spray);
        float blade=exp(-across*24.)*(1.18+.54*flow)*(1.-smoothstep(5.,18.,age));
        vec3 shine=vec3(.024,.38,.68)*(film*(.39*bright+.47*foam)+.46*rimLight);
        shine+=vec3(.069,.64,.93)*(film*thread*afterglow*.53);
        shine+=vec3(.48,.91,1.12)*(film*glint*.78+.91*blade);
        gl_FragColor=vec4(water*alpha+shine,alpha)*wet*life;
      }
    `,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(run.length(), 1.9, 128, 48).rotateX(-Math.PI / 2), material);
  mesh.position.copy(shore).addScaledVector(run, 0.5);
  mesh.position.y = 0.006;
  mesh.rotation.y = -Math.atan2(run.z, run.x);
  mesh.renderOrder = -2;
  return {
    mesh,
    update(f: number) {
      mesh.visible = settings.water && f > 79.2 && f < 116.2;
      if (!mesh.visible) return;
      frame.value = f;
      width.value = 0.67 + 0.33 * settings.waveWidth;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
