import * as T from "three";
import { shrineX } from "./shore";
import { ridges } from "./mountain";
import { impacts as solo } from "../src/breaker";
import type { shot } from "./shot";
import { cycle, ease, length } from "../src/motion";
import { section, flowFrame, current } from "../src/river-path";
import { aboveLake } from "../src/surface";

// Composite the cut and its reflection from the same MSAA render. Coarse
// mip levels spread just the brightest ink and specular accents into the mist.
export function valley(
  gl: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  timed = false,
) {
  const rt = new T.WebGLRenderTarget(1, 1, {
    samples: 4,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  });
  const terrain = { value: null as T.CanvasTexture | null };
  const quad = new T.PlaneGeometry(2, 2);
  const screen = new T.Scene(),
    cam = new T.Camera();
  const impacts = timed ? solo : [];
  const hits = impacts.map(() => new T.Vector4());
  const projected = new T.Vector3();
  const lip = section();
  const uniforms = {
    contacts: { value: hits },
    reflection: { value: new T.Vector4() },
    tangent: { value: new T.Vector2() },
    extent: { value: new T.Vector2() },
    cut: { value: rt.texture },
    hills: terrain,
    frame: { value: new T.Vector2() },
    time: { value: 0 },
    seconds: { value: 0 },
    push: { value: new T.Vector2() },
    zoom: { value: 0 },
    look: { value: new T.Vector2() },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D hills,cut;
      uniform vec2 frame,look,extent,push;
      #if ${impacts.length} > 0
      uniform vec4 contacts[${impacts.length}];
      #endif
      uniform vec4 reflection;
      uniform vec2 tangent;
      uniform float time,zoom,seconds;
      float hash(vec2 p){
        vec3 n=fract(p.xyx*vec3(.1031,.103,.0973));
        n+=dot(n,n.yzx+19.19);
        return fract((n.x+n.y)*n.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      float fbm(vec2 p){
        float a=.5,v=0.;
        for(int i=0;i<5;i++){
          v+=noise(p)*a;
          p=mat2(1.76,-1.1,1.1,1.76)*p+7.26;
          a*=.5;
        }
        return v;
      }
      float sq(float x){return x*x;}
      const float gate=${shrineX};
      vec3 torch(vec2 q) {
        float r=length(q);
        return vec3(1.,.36,.088)*(.117*exp(-61.*r)+.56*exp(-156.*r))+
         vec3(.94,.715,.43)*exp(-384.*r);
      }
      vec3 range(vec2 p,vec2 drift,vec2 moonCentre){
        vec2 m=p-moonCentre;
        float r=length(m);
        // Extend the dark, wooded banks into panoramic aspect ratios.
        // Keep the farthest leaf inside the canvas texture.
        float margin=exp(-max(abs(p.x)-1.123,0.)*7.7);
        float nearX=sign(p.x)*(min(abs(p.x),1.123)+.13*(1.-margin));
        vec3 sky=texture2D(hills,vec2(.5+nearX/2.56,p.y/.96)).rgb;
        sky=mix(vec3(.00132,.0034,.0091),sky,smoothstep(.021,.893,margin));
        float stars=hash(floor(p*312.));
        float size=length(fract(p*312.)-.5);
        float openSky=smoothstep(.021,.071,sky.b);
        sky+=vec3(.45,.71,1.)*openSky*step(.992,stars)*(1.-smoothstep(.03,.36,size))*smoothstep(.24,.55,p.y);
        float mask=smoothstep(.025,.31,sky.b)*smoothstep(.06,.14,p.y);
        sky*=mix(vec3(.87,.88,1.),vec3(.66,.895,1.1),smoothstep(.14,.44,p.y));
        sky+=vec3(.086,.196,.323)*exp(-r*6.34)*mask;
        sky+=vec3(.068,.021,.068)*exp(-sq((p.y-.121)/.114))*exp(-sq((p.x+.18)*1.9))*openSky;
        sky+=vec3(.017,.023,.029)*exp(-abs(r-.136)*84.)*openSky;
        sky+=vec3(.44,.79,.91)*exp(-abs(r-.046)*44.)*.185;
        float crater=fbm(m*vec2(52.,48.));
        crater+=.072*(noise(m*316.)-.48)+.093*noise(m*108.);
        vec3 moon=vec3(.781,.912,.97)-vec3(.221,.176,.145)*smoothstep(.424,.794,crater);
        moon+=vec3(.26,.182,.12)*smoothstep(.039,.046,r);
        sky=mix(sky,moon,1.-smoothstep(.046,.0476,r));
        float clouds=fbm(p*vec2(3.4,18.)+drift*.24);
        float veil=smoothstep(.47,.72,clouds);
        sky=mix(sky,vec3(.044,.099,.171)+.11*exp(-r*10.),openSky*veil*.833*smoothstep(.14,.27,p.y));
        float haze=fbm(p*vec2(5.,49.)-drift*.08);
        sky+=vec3(.032,.077,.115)*smoothstep(.29,.83,haze)*(.36+.64*exp(-sq(p.x*2.4)))*exp(-sq((p.y-.061)/.093));
        vec2 lantern=vec2(abs(p.x-gate)-.055,p.y-.02);
        sky+=torch(lantern)*(.94+.06*cos(4.*time+sign(p.x-gate)*1.54));
        return sky;
      }
      void main(){
        float portrait=1.-smoothstep(.53,1.17,frame.x/frame.y);
        vec2 film=frame/min(frame.y,frame.x*(.5625+.37*portrait));
        vec2 p=(st-.5)*film;
        float dist=1.+.095*zoom;
        vec2 view=p*dist+.036*look+vec2(0.,.17);
        vec2 drift=vec2(cos(time),sin(time));
        float d=max(0.,-view.y);
        float rip=0.,rough=0.;
        vec3 splash=vec3(0.);
        float slope=0.;
        vec2 uv=view;
        if(d>0.){
          float debris=0.,flare=0.;
          vec3 reflected=vec3(0.);
          vec2 w=vec2(view.x*10./(.52+2.*d),log(.08+d)*76.);
          rip=noise(w+drift*1.9)-.5;
          rip+=(noise(w*vec2(.45,.31)-drift*.83)-.5)*.64;
          rip+=(noise(w*vec2(3.,2.11)+drift*2.)-.5)*.276;
          float foam=clamp(.71+.91*rip,.13,1.);
          #if ${impacts.length} > 0
          for(int i=0;i<${impacts.length};i++){
            vec4 hit=contacts[i];
            float s=hit.w;
            float t=hit.z;
            if(t<=0. || t>=1.74) continue;
            vec2 offset=(st-hit.xy)*extent;
            vec2 q=offset*vec2(1.,5.85);
            q.y+=rip*.34+.045*sin(q.x*7.+t*3.);
            q.x+=.082*rip;
            float r=length(q);
            float wave=sqrt(t+.017)*3.16*s-.24;
            float x=r-wave;
            float born=smoothstep(.0,.08,t);
            float life=born*(1.-smoothstep(.11,1.67,t))*exp(-t*.71);
            float ann=exp(-sq(x*3.31));
            float area=r/(.09+s*sqrt(t)*2.78);
            if(area<2.2){
              float pools=noise(q*vec2(7.6,1.97)-.45*t);
              float grit=noise(q*vec2(21.,10.)+drift*.86);
              float water=life*(1.-smoothstep(.46,1.53,area));
              float aerate=grit*.37+pools*.44+foam*.19;
              debris+=water*smoothstep(.539,.81,aerate)*(.89+.27*min(s,1.7));
              flare+=water*(.11+.73*foam)*exp(-t*3.41);
              vec2 mirrored=vec2(st.x+rip*.013,2.*hit.y-st.y+rip*.028);
              reflected+=textureLod(cut,mirrored,2.6+2.*abs(rip)).rgb*water*
                smoothstep(-.07,.09,-offset.y)*(.287+.67*rip);
            }
            float fall=sin(x*13.4)*exp(-abs(x)*1.34);
            float micro=sin(16.*x+cos(x*3.))*sin(2.4*x);
            float cap=exp(-sq((x+.18)*21.))+.67*exp(-sq((x+.64)*31.));
            slope+=life*(ann*.48+fall*.49+micro*.055*exp(-abs(x)));
            splash+=life*foam*(vec3(.013,.119,.198)*ann+vec3(.29,.86,1.)*cap)*(.19+1.22*smoothstep(-.04,.24,rip));
            splash+=vec3(.027,.193,.32)*exp(-r*.84)*born*exp(-t*3.6);
          }
          #endif
          float horizon=smoothstep(.002,.049,d);
          rip+=slope*horizon*.72;
          splash+=vec3(.099,.612,.778)*debris+vec3(.58,.83,.943)*smoothstep(.32,.91,debris);
          splash+=vec3(.071,.343,.636)*flare+reflected*vec3(.42,.911,1.);
          splash*=horizon;
          rough=noise(vec2(w.x*1.98+5.*rip,w.y*1.77+drift.y*1.56)-drift*.8)-.47;
          rough+=.41*(noise(w*vec2(2.379,3.61)+1.14*drift)-.5);
          rip+=rough*(.061+.22*smoothstep(.041,.279,d));
          uv.y=d*1.26+rip*(.043+.607*d)+rough*(.044+.184*d);
          uv.x+=rip*(.011+.231*d)+rough*.094*d;
        }
        // Place the moon in the open sky above the return stroke. The
        // glints under it must follow the same point as the frame narrows.
        vec2 moonCentre=mix(vec2(${timed ? "-.353,.577" : "-.475,.536"}),vec2(-.312,.721),portrait);
        vec3 c=range(uv,drift,moonCentre);
        if(d>0.){
          float light=pow(max(0.,1.-abs(uv.x-moonCentre.x)/(.055+.42*d)),2.);
          float ridge=smoothstep(.08,.12,rip)*(1.-smoothstep(.122,.16,rip));
          c=c*vec3(.47,.61,.72)*exp(-d*3.)+vec3(.003,.016,.028);
          float trail=exp(-abs(uv.x-moonCentre.x)*18./(.63+d*2.793));
          float notch=sin(rip*13.2+1.32*noise(uv*20.7));
          c+=vec3(.073,.157,.241)*light*(.141+.72*ridge);
          c+=vec3(.198,.374,.43)*trail*smoothstep(.803,.967,notch)
            *smoothstep(.19,.786,noise(uv*vec2(26.,43.)))*exp(-d*.52)*smoothstep(.0,.031,d);
          c+=vec3(.02,.038,.057)*ridge*exp(-d*3.)*noise(uv*27.);
          vec2 refl=vec2(st.x+rip*.031,.5+(d*1.33-.18+rip*(.19+d*.3))/film.y);
          c+=textureLod(cut,refl,2.2+3.*d).rgb*vec3(.163,.318,.455)*max(.0,.76+rip);
          // Project the leading lip onto the lake to light the near water.
          if(reflection.w>.0001){
            vec2 up=vec2(-tangent.y,tangent.x);
            vec2 delta=(st-reflection.xy)*extent;
            float along=dot(tangent,delta);
            float below=-dot(up,delta);
            float breadth=exp(-sq(along*.409));
            float pool=reflection.w*breadth*smoothstep(.017,.091,d);
            float contact=exp(-sq(below*2.57));
            float wav=rip+.44*rough;
            float shine=smoothstep(-.261,.406,wav);
            float energy=reflection.z;
            c+=vec3(.004,.107,.214)*pool*(.22+.78*shine)*contact*energy;
            if(below>.003&&below<2.7&&pool>.007){
              float z=(.33+below*.52);
              vec2 shift=tangent*((.53*rip+.18*rough)*z)
                        +up*(1.91*below+z*(1.42*rip+.62*rough));
              vec2 mirror=st+shift/extent;
              vec3 reflected=textureLod(cut,mirror,1.43+1.29*below+abs(.29*rip)).rgb;
              float glimmer=1.-smoothstep(.048,.24,abs(wav+.112));
              float feather=smoothstep(.0,.122,below)*(1.-smoothstep(.472,2.35,below));
              vec3 silver=vec3(.183,.516,.737)*(.116+.628*shine+.39*glimmer);
              c+=reflected*silver*feather*pool*(.45+.55*energy);
            }
          }
          float amber=exp(-abs(abs(uv.x-gate)-.055)*109./(1.+d*6.));
          c+=vec3(.468,.166,.051)*amber*(.119+1.358*ridge+.21*smoothstep(.77,.954,notch))*exp(-d*11.7);
          c+=splash;
        }
        c*=vec3(.525,.579,.679);
        // Fine wind strokes only in the fast part of a cut. Dark gaps
        // between marks preserve the silhouette of the blade.
        float impulse=push.x, speed=push.y;
        if(speed>.003||impulse>.002) {
          vec2 q=p-vec2(.062*cos(2.3*seconds),-.042);
          float angle=atan(q.y,q.x);
          float r=length(q);
          float u=angle*110.+.63*seconds;
          float id=floor(u);
          float f=fract(u);
          float seed=hash(vec2(id,71.932));
          float run=fract(seed*117.43+2.*seconds);
          float alpha=(1.-smoothstep(.0,.096+.34*fwidth(u),abs(f-.51)))*smoothstep(.68,.961,seed);
          float fade=smoothstep(.21,.66,r)*smoothstep(.03,.32,run)*(1.-smoothstep(.69,1.,run));
          float dash=exp(-sq((r-.293-.71*run)/(.166+.29*seed)));
          dash*=1.-portrait*smoothstep(.24,.69,abs(q.y))*.94;
          c+=vec3(.045,.131,.226)*alpha*fade*dash*(speed*.82+impulse);
          c*=1.-(.24*impulse+.24*speed)*smoothstep(.22,.831,r);
        }
        c*=1.-.68*smoothstep(.41,1.05,length(p*vec2(.94,1.27)));
        vec4 layer=texture2D(cut,st);
        float blur=clamp(log2(1.+frame.y*.007),1.,6.);
        vec3 narrow=textureLod(cut,st,blur).rgb;
        vec3 wide=textureLod(cut,st,blur+2.65).rgb;
        c=mix(c,vec3(.08,.37,.65),min(1.,dot(wide,vec3(.033,.117,.18))));
        c=c*(1.-layer.a)+layer.rgb;
        vec3 halo=textureLod(cut,st,blur+1.41).rgb;
        c+=(narrow*.103+halo*vec3(.034,.071,.1)+wide*vec3(.065,.135,.218))*(1.-.85*layer.a);
        c+=vec3(.057,.22,.371)*(1.+.821*speed)*impulse*(.543*wide+.744*narrow);
        c+=vec3(.007,.019,.032)*impulse;
        // Soft shoulder for the overlapping whitecaps. Leave the ink and
        // the dark of the valley untouched.
        vec3 bright=max(c-.51,vec3(0.));
        c=min(c,vec3(.51))+bright/(1.+.33*bright);
        c*=1.-.117*speed*(1.-layer.a);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=.014*(hash(gl_FragCoord.xy)-.5);
      }`,
  });
  const mesh = new T.Mesh(quad, material);
  mesh.frustumCulled = false;
  screen.add(mesh);
  function prepare() {
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(null);
    const background = gl.compileAsync(screen, cam);
    gl.setRenderTarget(rt);
    try {
      const subject = gl.compileAsync(scene, camera);
      gl.getContext().flush();
      return Promise.all([background, subject]);
    } finally {
      gl.setRenderTarget(previous);
    }
  }
  // The driver can work on both passes while the CPU paints the trees.
  const initial = prepare();
  const hills = (terrain.value = ridges());
  function draw(
    t: number,
    width: number,
    yaw: number,
    pitch: number,
    shotPoint: ReturnType<typeof shot>,
    blade?: T.Object3D,
  ) {
    const frame = gl.getDrawingBufferSize(uniforms.frame.value);
    rt.setSize(frame.x, frame.y);
    uniforms.time.value = (t * 2 * Math.PI) / cycle;
    uniforms.seconds.value = t;
    uniforms.zoom.value = (width - 6.36) / 7.92 + (shotPoint.zoom - 1) * 1.68;
    uniforms.look.value.set(
      Math.sin(yaw) + 0.37 * shotPoint.x,
      Math.sin(pitch) + 0.5 * shotPoint.y,
    );
    uniforms.push.value.set(shotPoint.strength, shotPoint.speed);
    camera.updateMatrixWorld();
    uniforms.extent.value.set(
      2 / camera.projectionMatrix.elements[0],
      2 / camera.projectionMatrix.elements[5],
    );
    const light = uniforms.reflection.value;
    light.w = blade
      ? 0.57 * ease(1.355, 1.563, t) * (1 - ease(4.447, 4.96, t))
      : ease(3.452, 3.722, t) * (1 - ease(5.117, 5.335, t));
    if (light.w > 0) {
      if (blade)
        projected
          .set(length, 0.264, 0)
          .applyQuaternion(blade.quaternion)
          .add(blade.position);
      else {
        const { lead } = current(t);
        flowFrame(lead - 0.088, t, lip, true);
        projected.copy(lip.p);
      }
      const h = aboveLake(projected.y, projected.z);
      projected.y -= h;
      projected.project(camera);
      light.set(
        0.5 + 0.5 * projected.x,
        0.5 + 0.5 * projected.y,
        1 - ease(0.139, 3.146, h),
        light.w,
      );
      const mv = camera.matrixWorldInverse.elements;
      uniforms.tangent.value.set(mv[0], mv[1]).normalize();
      if (Math.abs(mv[2]) > 0.84)
        light.w *= 1 - ease(0.84, 0.98, Math.abs(mv[2]));
    }
    impacts.forEach(({ origin, at, size }, i) => {
      projected.copy(origin).project(camera);
      hits[i].set(
        0.5 + 0.5 * projected.x,
        0.5 + 0.5 * projected.y,
        t - at,
        size,
      );
    });
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(rt);
    try {
      gl.render(scene, camera);
    } finally {
      gl.setRenderTarget(previous);
    }
    gl.render(screen, cam);
  }
  return {
    draw,
    initial,
    prepare,
    dispose() {
      rt.dispose();
      hills.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
