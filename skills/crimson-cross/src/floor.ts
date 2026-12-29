import * as T from "three";
import { center, dx, dz, noise, RANGE } from "./art";
import { HIT } from "./score";

export const horizon = new T.Color(0.004, 0.005, 0.011);

// A single plane receives the actual animated shadow map. The large-scale
// light pool, fractured surface and blade's reflection all use world space.
export function floor(root: T.Group, frame: { value: number }, tip: T.Vector3, grip: T.Vector3) {
  const footA = new T.Vector3(),
    footB = new T.Vector3();
  const force = { value: 1 },
    span = { value: 1 };
  const material = new T.ShaderMaterial({
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      frame,
      force,
      span,
      horizon: { value: horizon },
      centers: { value: center },
      hand: { value: grip },
      blade: { value: tip },
      fa: { value: footA },
      fb: { value: footB },
    },
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      varying vec3 p;
      void main(){
        vec3 transformedNormal=normalMatrix*normal;
        vec4 worldPosition=modelMatrix*vec4(position,1.);
        vec4 mvPosition=viewMatrix*worldPosition;
        p=worldPosition.xyz;
        gl_Position=projectionMatrix*mvPosition;
        #include <shadowmap_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      varying vec3 p;
      uniform vec2 centers;
      uniform vec3 horizon,hand,blade,fa,fb;
      uniform float frame,force,span;
      ${noise}
      float dist2(vec2 q) { return dot(q,q); }
      float crack(vec2 p) {
        vec2 id=floor(p), f=fract(p)-.5;
        float a=5., b=6.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 cell=vec2(float(i),float(j)), k=id+cell;
          vec2 h=cell+(vec2(hash(k),hash(k+16.))-.5)*.91-f;
          float r=dot(h,h);
          b=min(b,max(a,r));a=min(a,r);
        }
        return sqrt(b)-sqrt(a);
      }
      float contact(vec3 foot) {
        return exp(-dist2(p.xz-foot.xz)*23.)*exp(-5.*max(0.,foot.y-.115));
      }
      void main(){
        vec2 q=p.xz-centers;
        float d=length(q);
        vec2 tile = mat2(.707107,.707107,-.707107,.707107)*p.xz/.843;
        vec2 id=floor(tile), edge=.5-abs(fract(tile)-.5);
        float width=max(.0001,length(fwidth(tile))*.57);
        // Filter the two tile axes independently at the horizon.
        vec2 coverage=smoothstep(vec2(0.),max(.57*fwidth(tile),.0001),edge);
        float checker=mix(.5,mod(id.x+id.y,2.),coverage.x*coverage.y);
        float base=mix(.092,.137,checker*fade(.13,.7,width));
        float v=grain(p.xz*1.94);
        float grit=mix(.5,vn(p.xz*69.),fade(.007,.035,fwidth(d)));
        float rough=(.88+.17*grain(p.xz*7.4)+.07*grit);
        float border=min(edge.x,edge.y);
        vec2 line=abs(mod(tile+2.5,5.)-2.5);
        float seam=fade(.002,.01+width,min(line.x,line.y))*fade(.02,.29,width);
        float grout=fade(.003-width*.5,.007+width,border);
        float bevel=fade(.006,.014+width,border)*(1.-grout);
        float fresnel=pow(1.-normalize(cameraPosition-p).y,3.);
        float tileValue=(.93+.12*hash(id))*(.75+.49*v)*rough;
        float stone=base*tileValue*(1.-.46*grout)+.018*bevel+.034*seam;
        float key=getShadowMask();
        float ao=1.-.58*max(contact(fa),contact(fb));
        float still=smoothstep(64.,101.,frame)*fade(108.,126.,frame);
        float pool=mix(5.9,3.33,still);
        float lit=(.198+.794*exp(-sq(d/pool))+.28*exp(-d*d*.55))*(1.-.26*still);
        vec3 c=stone*lit*mix(vec3(.44,.52,.69),vec3(.97,.89,.92),exp(-d*.17));
        c*=.23+.77*key;
        c+=vec3(.043,.057,.092)*(.13+v)*fresnel;
        c+=vec3(.014,.019,.031)*exp(-sq(q.x/4.)-sq((q.y+4.5)/1.87))*rough*key;
        c*=ao;
        vec3 ab=blade-hand;
        vec3 nearPoint=hand+ab*sat(dot(p-hand,ab)/dot(ab,ab));
        float light=1./(.48+dot(p-nearPoint,p-nearPoint));
        float ramp=exp(-d*.13);
        c+=vec3(.129,.003,.009)*light*rough*(.35+.93*nearPoint.y)*ramp;
        vec3 viewRay=normalize(p-cameraPosition);
        vec3 mirror=vec3(viewRay.x,-viewRay.y,viewRay.z);
        vec3 rd=nearPoint-p;
        float spec=sq(sat(dot(mirror,normalize(rd))));
        c+=vec3(.34,.047,.039)*pow(spec,14.)*rough*light;
        float age=frame-${HIT.toFixed(2)};
        if(age>=0. && age<55.){
          vec2 side=abs(q);
          const vec2 dir=vec2(${dx},${dz});
          float along=dot(side,dir), lateral=dot(side,dir.yx*vec2(1.,-1.));
          float identity=sign(q.x)*102.+sign(q.y)*47.;
          float range=${RANGE.toFixed(1)}*span*(1.-exp(-age*.46));
          float first=(q.x<0. && q.y>0.)?1.:0.;
          float path=mix(d+2.51,abs(d-2.51),first);
          float travel=fade(range-.19,range+.57,along)*smoothstep(-.61,.63,6.8*age-path);
          // The initial split starts at the point, ahead of the expanding
          // cross. Keep it local until the travelling crest takes over.
          float seed=first*fade(.03,.14+min(.94,1.42*age),path)*smoothstep(0.,.09,age);
          travel=max(travel,seed*fade(1.73,2.04,age));
          float wobble=(vn(vec2(along*1.44,identity))-.5)*.405
            +(vn(vec2(along*9.7,identity+42.))-.5)*.152+.097*(grit-.5);
          float offset=abs(lateral+wobble);
          float pulse=exp(-age*.132);
          float blaze=fade(9.,28.,age-d*.46-(v-.5)*5.);
          float decay=fade(14.,32.,age-d*.53-7.*v);
          float poolShade=smoothstep(.65,3.74,d);
          float aw=max(.003,fwidth(d));
          float widthHot=vn(vec2(along*3.89,identity-6.2));
          float main=fade(.011,.053+aw+.047*widthHot,offset)*(.03+1.74*widthHot*widthHot);
          float dust=grain(p.xz*3.75);
          float ember=exp(-5.3*offset)*(.17+1.37*dust);
          float wash=exp(-2.19*offset)*travel;
          float scar=fade(.34,.95,offset-.84*dust+.03);
          float fissure=crack(p.xz*1.28+(v-.5)*.51+(dust-.5)*.17);
          float branch=fade(.0,.032+aw,fissure)*fade(.51,2.23,offset+v*.69);
          float outer=fade(.013,.129+aw,fissure)*fade(.47,1.76,offset+.26*v);
          float strength=travel*decay;
          c*=1.-sat(.94*scar+.99*branch+.34*outer)*strength;
          c+=vec3(1.,.003,.01)*(wash*.076+strength*ember*.41+branch*wash*.73)*blaze*force*(.15+.85*poolShade);
          c+=vec3(4.07,.241,.258)*main*strength*blaze*(pulse+.21)*force*(.084+.916*poolShade);
          c+=vec3(.284,.013,.023)*pulse*exp(-sq(d/3.1))*force*smoothstep(.06,.96,age);
          c+=vec3(.79,.043,.024)*exp(-sq(length(blade.xz-p.xz)/1.28))*pulse*force*smoothstep(.0,.37,age);
          // A brief gold fringe follows the front through the broken tile seams.
          float chase=fade(1.6,12.7,age-.51*along)*smoothstep(.45,1.69,age);
          float fleck=smoothstep(.32,.77,.67*dust+.33*widthHot);
          float gold=branch*(.105+1.47*fleck)*smoothstep(.16,.86,offset);
          c+=vec3(2.26,.43,.022)*gold*chase*strength*poolShade*force;
          // Light follows each travelling crest, leaving a hot trail in the stone.
          float crest=exp(-sq((along-range+.56)/1.34)-sq((lateral+.23)/1.11));
          float head=crest*smoothstep(.33,2.,age)*fade(5.,14.,age);
          c+=vec3(.76,.038,.047)*head*(.39+.87*v+.24*grit)*force;
          float shock=age*1.371;
          c+=vec3(.204,.056,.052)*exp(-abs(d-shock+v*.29)*10.)*(.18+1.36*dust)*exp(-age*.24)*force*smoothstep(.2,1.22,age);
        }
        c=mix(horizon,c,exp(-sq(d*.034)));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), material);
  mesh.receiveShadow = true;
  root.add(mesh);
  return { footA, footB, force, span };
}
