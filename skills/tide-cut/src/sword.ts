import * as T from "three";
import { forge } from "./forge";
import { blade } from "./blade";
import { mounts } from "./mounts";
import { braid } from "./braid";
import { cycle, length } from "./motion";
import { lakePlane } from "./surface";
export { profile } from "./blade";
export { finish } from "./forge";

export function makeSword(time: T.IUniform<number>, linked = false, studio = false) {
  const work = forge();
  blade(work);
  mounts(work);
  braid(work);
  const geo = work.result();
  const uniforms = { second: time, air: { value: linked }, loop: { value: cycle } };
  const attributes = `
      uniform float second;
      uniform bool air;
      varying float through;
      attribute vec4 lacquer;
      varying vec4 coat;
      varying vec3 N,local;
      varying vec2 weave;
      varying float waterline;`;
  const readSurface = `
        vec3 world=(modelMatrix*vec4(position,1.)).xyz;
        waterline=${studio ? "world.y" : lakePlane};
        coat=lacquer;
        N=normalMatrix*normal;
        local=position;
        weave=uv;
        through=air ? smoothstep(3.32,3.404,second)*(1.-smoothstep(3.518,3.61,second))
          *smoothstep(.74,.96,viewMatrix[2][2]) : 0.;`;
  const finish = `
      varying vec4 coat;
      varying vec3 N,local;
      varying vec2 weave;
      varying float waterline;
      varying float through;
      uniform float second,loop;
      float hash(vec2 p){
        vec3 n=fract(p.xyx*vec3(.1031,.1030,.0973));
        n+=dot(n,n.yzx+19.19);
        return fract((n.x+n.y)*n.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      float sq(float v){return v*v;}
      float band(float d,float w){return exp(-sq(d/w));}
      float fine(float phase){
        return sin(phase)*(1.-smoothstep(1.25,3.1,fwidth(phase)));
      }
      vec3 paintedFinish(){
        vec3 n=normalize(N);
        if(n.z<0.) n=-n;
        float t=second;
        float phase=6.2831853*t/loop;
        float x=local.x,y=local.y,z=local.z;
        float l=dot(n,normalize(vec3(.21,.85,.74)));
        float nv=abs(n.z);
        vec3 c=coat.rgb;
        float footprint=min(length(dFdx(local)),length(dFdy(local)));
        float distant=smoothstep(.0021,.011,footprint);
        vec3 bounce=vec3(.031,.45,.92);
        float wash=smoothstep(.38,1.37,t)*(1.-smoothstep(2.54,3.19,t))
                  +smoothstep(2.8,3.44,t)*(1.-smoothstep(4.43,5.59,t));
        float fresnel=pow(max(1.-nv,0.),3.6);
        vec3 key=vec3(.72,.869,1.);
        float edge=dot(n,normalize(vec3(-.164,.486,.91)));
        if(coat.a>1.5){
          float u=clamp(x/${length},0.,1.);
          float tip=max(0.,(u-.924)/.076);
          float back=.096+.168*u*u;
          float height=max(.001,(.207-.047*u)*(1.-pow(tip,1.81)));
          float v=clamp((back-y)/height,0.,1.);
          float razor=smoothstep(.949,.992,v);
          float lower=smoothstep(.52,.93,v);
          float facet=noise(vec2(1.7*x,12.*v));
          float wave=sin(13.42*x+.73*sin(29.*x))*.61+.33*sin(21.8*x);
          float flow=v+.033*wave+.039*sin(4.1*x+v*5.)+.021*facet;
          float pattern=noise(vec2(6.6*x,flow*24.));
          float grain=noise(vec2(x*36.,135.*v+2.5*facet));
          float metal=.821+.268*pattern+.124*grain;
          // Long, faint striations in the ji curve back on themselves as
          // they approach the point. Filter the pattern by its own frequency.
          float burl=noise(vec2(4.71*x,9.38*flow+.76*pattern));
          float wood=flow*118.+5.1*burl+1.28*pattern+.62*sin(28.*x);
          float wavelet=.53*fine(wood)+.27*fine(wood*2.287)+.2*fine(wood*3.77);
          float grainEdge=(.52+.48*wavelet)*(.37+.63*pattern);
          float ji=smoothstep(.255,.297,v)*(1.-smoothstep(.674,.769,v));
          metal+=wavelet*.093*ji;
          vec2 polishCoord=vec2(82.*x,v*685.+4.5*pattern);
          float polish=noise(polishCoord);
          float grainFade=1.-smoothstep(.67,2.8,fwidth(polishCoord.y));
          metal+=.17*(polish-.5)*grainFade;
          // Light boxes resolve as swept, tapered facets on black steel.
          float s=1.64*x-2.3*y+.74*n.y+.83*n.x+1.27*sin(phase*2.)+.35*tip;
          float sun=.5+.5*cos(s*1.64);
          float lamp=pow(sun,19.);
          float gleam=pow(sun,154.);
          float darken=.66+.35*smoothstep(.02,.45,sun)+.19*smoothstep(.78,.84,sun);
          // Break the reflection at the ridge. The black flat stays quiet
          // between the two glints, even under a full water reflection.
          float spine=1.-smoothstep(.228,.25,v);
          float reflected=.5+.5*cos(s*1.64+1.3+.92*v);
          float steel=.045*smoothstep(.82,.853,reflected)+.18*pow(reflected,18.);
          float reflection=lamp*.124+gleam*.079+smoothstep(.65,.68,sun)*.009+fresnel*.149;
          reflection=mix(reflection,steel,spine);
          c*=darken*metal*(.89+1.21*lamp);
          c+=key*reflection*(.37+.58*lower+.25*tip+.21*grain)*(1.-.36*ji);
          c+=vec3(.002,.004,.007)*smoothstep(.482,.57,pattern)*metal;
          c+=vec3(.002,.004,.007)*ji*(.26+.74*grainEdge)*(.41+.49*lamp+.51*sun);
          c+=vec3(.004,.006,.009)*smoothstep(.391,.512,grainEdge)*ji*(1.-distant);
          c+=vec3(.047,.068,.085)*band(v-.25,.006)*(1.-.57*distant);
          // Tiny reflective crystals collect along the hardened edge.
          float hamon=.767+.047*sin(10.3*x+.8*cos(3.2*x))
            +.024*sin(x*31.+.38*cos(22.*x))+.009*cos(56.*x)+.007*sin(89.*x)
            -.084*smoothstep(.923,.996,u);
          float margin=v-hamon;
          float haze=band(margin-.009,.032+.017*facet);
          float crystal=noise(vec2(233.*x,v*103.+pattern*5.));
          float crystalFade=1.-smoothstep(.48,1.93,max(fwidth(x)*233.,fwidth(v)*103.));
          float spray=band(margin+.01,.073)*smoothstep(.713,.892,crystal)*crystalFade;
          float fog=noise(vec2(66.3*x,31.*margin+pattern*2.5));
          float temper=band(margin-.019*(fog-.5),.011+.027*fog);
          c+=vec3(.049,.071,.091)*temper*(.131+.64*fog+.16*sun)*(1.-.675*distant);
          c+=vec3(.117,.16,.202)*(.12*haze+spray)*(.63+smoothstep(.56,.963,sun));
          c+=key*.042*band(margin+.013,.006)*(1.-grainFade*.22);
          // Polishing on the fan of the kissaki turns away from the
          // straight grain beyond the yokote. Match the geometric seam.
          float yokote=u-.918-.022*(1.-v);
          float point=smoothstep(-.0003,.0003,yokote);
          float fan=sin(9.8*tip-5.1*v+3.6*n.y+phase*2.);
          float facetGlint=smoothstep(.36,.4,fan)*.023+band(fan-1.,.161)*.086;
          float striae=fine(422.*tip-672.*v);
          c+=point*key*facetGlint*(.82+.17*striae)*(.13+.87*lower);
          c+=band(yokote,.00039)*(.065+.052*lamp)*key;
          // A fine reflection travels from the ferrule to the tip during
          // the draw. The wash kisses the cutting bevel, leaving the spine black.
          float shine=band(u-.057-.917*smoothstep(.24,1.12,t)+.039*(v-.86),.042);
          shine*=smoothstep(.15,.4,t)*(1.-smoothstep(.91,1.34,t));
          float ripple=sin(11.*x+second*6.+3.1*flow+.49*sin(x*27.-second*4.));
          float echo=.21+.61*pow(.5+.5*ripple,3.);
          c+=vec3(.54,.83,1.)*shine*(.043+.831*lower+.41*razor);
          float draw=smoothstep(1.39,1.61,t)*(1.-smoothstep(2.48,2.736,t));
          draw+=smoothstep(2.99,3.256,t)*(1.-smoothstep(5.169,5.706,t));
          float glint=draw*(.53+.33*cos(12.03*u-16.17*t)+.131*sin(41.*u+23.3*t));
          c+=vec3(.107,.511,.82)*glint*(.111*lower+1.36*razor);
          float drawout=smoothstep(1.465,1.835,t);
          float arc=smoothstep(3.182,3.863,t);
          float skim=smoothstep(4.42,5.065,t);
          float catchLight=band(u-1.276*drawout+.137,.146)*sin(3.141593*drawout)
                         +band(u-1.31*arc+.12,.18)*sin(3.141593*arc)
                         +band(u+1.34*skim-1.17,.157)*sin(3.141593*skim);
          c+=vec3(.338,.746,.946)*max(0.,catchLight)*(.077+.29*lower+.722*razor);
          float wetLine=.888+.038*sin(8.7*x-10.*t)+.027*wave;
          float wet=band(v-wetLine,.014+.017*pattern)*smoothstep(.08,.42,u);
          c+=bounce*wash*(.006+.135*lower+.39*razor+.074*tip+.33*wet)*echo;
          c+=key*razor*(.31+.57*wash+lamp);
          c+=through*vec3(.17,.69,.96)*(.063+.22*lower+.95*razor+.12*pattern);
          c+=vec3(.018,.023,.032)*smoothstep(.96,1.,u)*(.46+facet);
          c*=.51+.49*smoothstep(.18,.292,x);
          // A narrow moving meniscus on the steel meets the same plane
          // as the spray. The submerged tip is hidden by the lake.
          float level=waterline+.011*sin(x*71.+t*33.)+.007*wavelet;
          c=mix(vec3(.028,.356,.584),c,smoothstep(-.022,.061,level));
          c+=vec3(.42,.84,1.)*band(level-.015,.012+.009*pattern);
          if(level<-.018)discard;
        }else if(coat.a<.11){
          // Silk fibres follow the actual winding, including its half twist.
          float f=min(weave.y*28./22.,(1.-weave.y)*28./6.);
          float u=cos(3.14159265*f);
          float thread=fine(65.2*u+sin(weave.x*188.));
          float angle=weave.x*163.36281798;
          float yarn=fine(angle*14.+sin(58.*u)*2.);
          float crossThread=fine(angle*7.-12.*u);
          float ribs=fine(18.85*u+1.5708);
          float fibre=fine(weave.x*1738.+7.*u);
          float spec=pow(max(0.,edge),17.);
          float rim=pow(max(0.,n.y*.79-n.x*.53),7.);
          float silk=noise(vec2(53.*weave.x,217.*weave.y+1.1*thread));
          float bundle=fine(244.*u+2.73*silk+sin(7.2*angle));
          float stitch=fine(88.*u+angle*3.)*fine(88.*u-angle*3.);
          float satin=.89+.143*ribs+.145*thread+.093*fibre+.094*yarn+.078*crossThread;
          satin+=(.13*(silk-.5)+.158*bundle+.22*stitch)*(1.-distant);
          float shadow=.42+.58*smoothstep(.084,.103,length(local.yz*vec2(1.,1.18)));
          float roll=smoothstep(.66,.98,abs(u))*(1.-distant);
          c*=satin*(.52+1.01*max(0.,l)+.22*smoothstep(.18,.8,l))*shadow;
          c+=key*satin*(.038*spec+.063*rim+.012*fresnel+.009*roll)*shadow;
          c+=bounce*wash*.017*(.24+.76*max(0.,-n.y));
        }else if(coat.a<.4){
          float pebbles=noise(local.xy*vec2(600.,685.));
          float light=.52+.39*max(0.,l)+.23*smoothstep(.4,.8,l);
          float inset=smoothstep(.018,.061,abs(y));
          float dx=abs(fract((x+.148)/.1675+.5)-.5)*.1675;
          float contact=1.-smoothstep(.037,.061,dx+.735*abs(y));
          c*=light*(.88+.161*pebbles)*(.516+.484*contact);
          c+=vec3(1.,.516,.357)*.072*pow(max(0.,edge),36.);
          c=mix(c,vec3(.006,.003,.008),inset*.94);
        }else{
          float gilt=smoothstep(1.05,1.23,coat.a);
          float silver=smoothstep(.82,.98,coat.a)*(1.-gilt);
          float facet=noise(vec2((y+z*.86)*166.,x*128.));
          float stain=noise(vec2((z-y)*48.,x*46.+y*16.));
          float keyLight=.32+.54*max(0.,l)+.21*smoothstep(.22,.36,l);
          float spec=pow(max(0.,edge),44.);
          float reflect=sin(17.*x+4.82*n.y+7.21*n.x+phase+5.4*y);
          float strip=smoothstep(.85,.951,reflect);
          float sharpen=.034*facet+.066*stain;
          c*=(keyLight+.51*strip)*(.81+sharpen*2.61);
          vec3 shine=mix(key,vec3(1.,.782,.383),gilt);
          c+=shine*((.257+.164*gilt)*fresnel+.5*spec+strip*(.071+.18*silver+.213*gilt));
          float radial=length(local.yz);
          float returnLight=smoothstep(.97,1.,sin(49.*x+11.*(y-z)+phase+5.*n.y));
          c+=shine*returnLight*(.032+.054*gilt+.037*silver);
          // Subpixel wires on the guard share a softer reflection in a wide shot.
          float metal=clamp(gilt+silver,.0,1.);
          vec3 average=coat.rgb*(.663-.246*gilt)+key*.022+vec3(.014,.016,.024);
          c=mix(c,average,distant*(.39+.29*metal));
          float ao=1.-smoothstep(.112,.154,radial);
          if(abs(x)<.032)c*=1.-.496*ao;
          if(x>.083 && x<.129)c*=.47+.53*smoothstep(.083,.127,x);
          // Blackened iron carries a narrow edge reflection. Separate the
          // punched windows from the bright shoulder at the base of the blade.
          if(abs(x)<.032 && radial>.126){
            float chamfer=smoothstep(.007,.012,abs(x))*(1.-smoothstep(.013,.016,abs(x)));
            float fireScale=noise(local.yz*vec2(144.,162.));
            c*=.67+.18*fireScale;
            c+=key*.051*chamfer*(.26+.74*spec);
          }
          // A tucked menuki catches only a sliver of light under the braid.
          if(x<-.18 && x>-1.4 && gilt>.5){
            float occlusion=smoothstep(.009,.03,abs(y));
            c*=.72-.36*occlusion;
          }
          c+=bounce*wash*.071*(.24+max(0.,-n.y));
          if(x>.088 && x<.194){
            float nicks=noise(vec2(210.*x,1363.*y));
            c*=.89+.14*nicks+.08*fine(1366.*y+7.*x);
          }
        }
        return c;
      }`;
  const mat = studio
    ? new T.MeshStandardMaterial({ side: T.DoubleSide })
    : new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms,
        vertexShader: `${attributes}
          void main(){
            ${readSurface}
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            // Keep the edge visible through the curl in the orthographic shot.
            gl_Position.z+=projectionMatrix[2][2]*9.26*through;
          }`,
        fragmentShader: `${finish}
          void main(){
            gl_FragColor=vec4(paintedFinish(),1.);
            #include <colorspace_fragment>
          }`,
      });
  if (mat instanceof T.MeshStandardMaterial) {
    // Keep the etched pattern and the moving wet edge. Light the steel, brass
    // and silk separately with the host's direct lights, shadow maps and PMREM.
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = attributes + "\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         ${readSurface}`,
      ).replace(
        "#include <project_vertex>",
        `#include <project_vertex>
         // The perspective equivalent of the lake shot's brief depth bias.
         // Leave the reflected camera and the physical shadow untouched.
         gl_Position.z += projectionMatrix[3][2] * 1.5 * through * smoothstep(.0,.10,viewMatrix[1][2]);`,
      );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          ${finish}`)
        .replace("#include <metalnessmap_fragment>", `
          vec3 painted = paintedFinish();
          float metalnessFactor = coat.a > 1.5 ? .68 : (coat.a > .4 ? .82 : .04);
          roughnessFactor = coat.a > 1.5 ? .29 : (coat.a > .4 ? .38 : .78);
          diffuseColor.rgb = mix(coat.rgb, painted, .64);
          totalEmissiveRadiance += painted * (coat.a > 1.5 ? .72 : .19);
        `);
    };
  }
  const group = new T.Group(),
    mesh = new T.Mesh(geo, mat);
  mesh.name = "Nichirin";
  group.add(mesh);
  return group;
}
