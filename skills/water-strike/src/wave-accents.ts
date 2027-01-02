import * as T from "three";
import { ease, random } from "../../tide-cut/src/motion";
import { brine } from "../../tide-cut/src/brine";
import { waterForms, type WaterForm } from "./forms";
import type { WaterSettings } from "./index";
import { impactRing, ringStage, type Track } from "./wave-paths";

const V = T.Vector3,
  Z = new V(0, 0, 1);

// Concentric, translucent pressure fronts. Rotate the rippled volume with
// the blade; the flared face and the thin shells separate when seen in orbit.
function bore(track: Track, settings: WaterSettings, form: "thrust" | "curve") {
  const root = new T.Group();
  const rings = waterForms[form].hits.map(frame => {
    const ring = impactRing(track, form, frame);
    const age = { value: 0 },
      width = { value: 1 },
      height = { value: 1 };
    const mesh = new T.Mesh(
      new T.RingGeometry(0.04, 1.06, 156, 20),
      new T.ShaderMaterial({
        uniforms: { age, width, height },
        side: T.DoubleSide,
        forceSinglePass: true,
        transparent: true,
        depthWrite: false,
        vertexShader: `
        varying vec2 st;
        varying float level;
        uniform float age;
        void main(){
          st=position.xy;
          float r=length(st),a=atan(st.y,st.x);
          vec3 p=position;
          p.z=.07*sin(19.*r-age*.69)*r-.26*(1.-r*r);
          p.z+=.015*cos(a*8.+age*.46);
          level=(modelMatrix*vec4(p,1.)).y;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
        fragmentShader: `
        varying vec2 st;
        varying float level;
        uniform float age,width,height;
        ${brine}
        void main(){
          if(level<.014)discard;
          float a=atan(st.y,st.x);
          float r=length(st);
          vec2 unit=st/max(.01,r);
          float wash=noise(unit*5.7+age*.23+r*3.7);
          float foam=noise(unit*21.-age*.33+r*3.);
          float q=r+.013*sin(3.*a-age*.25)+.012*(wash-.5);
          float k=q-.88+.017*sin(5.*a+.8*age);
          float lip=height*(.063*foam+.02*wash);
          float edge=.112*width;
          float rimA=line(k,edge);
          float travel=fract((q-age*.031)*3.79+wash*.063);
          float band=smoothstep(.54,.75,travel)*(1.-smoothstep(.81,.99,travel));
          vec3 c=mix(vec3(.006,.047,.4),vec3(.006,.49,1.39),smoothstep(.41,.63,wash+.4*band));
          c=mix(c,vec3(.034,.91,1.58),cut(travel,.77));
          c=mix(c,ink,line(travel-.71,.031));
          c=mix(c,pearl,line(travel-.98,.04)*cut(foam,.38));
          vec3 body=mix(vec3(.004,.025,.29),vec3(.006,.27,1.2),cut(k,-.055));
          body=mix(body,vec3(.014,.88,1.4),cut(k,.004+wash*.021));
          body=mix(body,navy,line(k-edge+.033,.013));
          body=mix(body,pearl,cut(k+lip,edge-.004));
          body=mix(body,rim,line(k+.051,.008));
          c=mix(c,body,rimA);
          float flake=cut(foam,.64)*line(k-edge,.021+.03*wash)*height;
          c+=vec3(.96,1.44,1.6)*flake;
          float fill=smoothstep(.06,.23,q)*(1.-smoothstep(.74,.89,q));
          float alpha=max(fill*(.24+.58*band+.16*wash),max(flake,.96*rimA));
          gl_FragColor=vec4(c,alpha*(1.-smoothstep(6.,16.,age))*smoothstep(.014,.12,level));
        }`,
      }),
    );
    mesh.quaternion.copy(ring.rotation);
    root.add(mesh);
    return (f: number) => {
      const t = (age.value = f - frame + 4);
      mesh.visible = t > 0 && t < 16;
      if (!mesh.visible) return;
      width.value = settings.waveWidth;
      height.value = settings.foamHeight;
      mesh.scale.setScalar(ring.radius * ringStage(t));
      mesh.position.copy(ring.center).addScaledVector(ring.advance, 0.08 + 0.052 * t);
      mesh.position.y += 0.18 * ringStage(t);
    };
  });
  return {
    root,
    draw(f: number) {
      for (const r of rings) r(f);
    },
  };
}

// Small, blade-centred marks interrupt the still surface in succession.
// Each facet disappears before the following parry changes direction.
function parries(track: Track, settings: WaterSettings) {
  const root = new T.Group();
  const marks = waterForms.calm.hits.map((f, i) => {
    const origin = track.at(f, "tip");
    const dir = new V().subVectors(track.at(f + 0.8, "tip"), track.at(f - 0.8, "tip")).normalize();
    if (origin.y < 0.38) dir.setY(0).normalize();
    const y = new V().crossVectors(Z, dir).normalize();
    const z = new V().crossVectors(dir, y);
    const geometry = new T.PlaneGeometry(2, 2, 48, 2);
    const t = { value: 0 },
      size = { value: 1 };
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      uniforms: { t, size },
      vertexShader: `
        varying vec2 st;
        uniform float size;
        void main(){
          st=position.xy;
          vec3 p=position;
          p.x*=1.82;
          p.y=.23*p.y*size+.24*st.x*st.x;
          p.z=.28*st.x*st.x;
          vec4 q=modelMatrix*vec4(p,1.);
          q.y=max(.013,q.y);
          gl_Position=projectionMatrix*viewMatrix*q;
        }`,
      fragmentShader: `
        varying vec2 st;
        uniform float t;
        void main(){
          float d=abs(st.y);
          float tip=1.-smoothstep(.2,1.,abs(st.x));
          float a=exp(-d*19.)+.32*exp(-d*3.7);
          float cut=smoothstep(-.08,.0,t-st.x*.18)*(1.-smoothstep(.06,1.,t));
          gl_FragColor=vec4(vec3(.45,1.86,3.3),a*tip*cut);
        }`,
    });
    const mesh = new T.Mesh(geometry, mat);
    mesh.position.copy(origin);
    mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(dir, y, z));
    root.add(mesh);
    return (frame: number) => {
      t.value = (frame - f + 0.9) / 7;
      size.value = settings.waveWidth;
      mesh.visible = t.value > -0.27 && t.value < 1;
      mesh.scale.setScalar(0.92 + 0.085 * i);
    };
  });
  return {
    root,
    draw(f: number) {
      for (const update of marks) update(f);
    },
  };
}

// Separated shafts of mist behind the fine descending cut. Their lower
// ends break into falling droplets instead of a solid waterfall silhouette.
function shower(track: Track, settings: WaterSettings) {
  const root = new T.Group(),
    rand = random(127),
    origin = track.at(waterForms.rain.peak, "hip");
  const f = { value: 0 },
    crest = { value: 1 };
  const geometry = new T.PlaneGeometry(1, 1, 2, 12);
  const mat = new T.ShaderMaterial({
    uniforms: { f, crest },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      uniform float crest;
      void main(){
        st=uv;
        vec3 p=position;
        p.x+=.39*p.y;
        p.y*=.9+.1*crest;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float f;
      void main(){
        float reach=1.-smoothstep(.03,.49,abs(st.x-.5));
        float light=sin(f*.18+3.*st.y);
        float a=reach*reach*smoothstep(0.,.38,st.y)*(1.-smoothstep(.47,1.,st.y));
        float gate=smoothstep(43.,62.,f)*(1.-smoothstep(68.,94.,f));
        gl_FragColor=vec4(vec3(.37,.74,.81),a*gate*(.16+.08*light));
      }`,
  });
  const mesh = new T.InstancedMesh(geometry, mat, 22),
    obj = new T.Object3D();
  for (let i = 0; i < mesh.count; i++) {
    obj.position.set(origin.x + (rand() - 0.47) * 6, 2.9 + rand() * 0.43, -1 - rand() * 2);
    obj.scale.set(0.28 + rand() ** 2 * 1.52, 4.9 + rand() * 0.6, 1);
    obj.rotation.y = rand() * 0.93 - 0.42;
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
  }
  root.add(mesh);
  return {
    root,
    draw(frame: number) {
      mesh.visible = frame > 43 && frame < 94;
      f.value = frame;
      crest.value = settings.foamHeight;
    },
  };
}

// Draw a downward water curtain as a widening sheet. The bottom lip reaches
// the blade's impact first; the water above it keeps arriving during the break.
function cataract(track: Track, settings: WaterSettings) {
  const root = new T.Group();
  const bed = track.at(waterForms.basin.peak, "tip");
  const f = { value: 0 },
    wide = { value: 1 },
    crest = { value: 1 };
  const geometry = new T.PlaneGeometry(1, 1, 84, 28);
  const material = new T.ShaderMaterial({
    uniforms: { f, wide, crest },
    side: T.DoubleSide,
    vertexShader: `
      uniform float f,wide;
      varying vec2 st;
      void main(){
        st=uv;
        float x=uv.x*2.-1.,age=f-48.;
        float side=abs(x);
        float drop=sin(x*10.+.23);
        float delay=.94*side+1.18*drop*drop;
        float progress=smoothstep(47.7,60.5,f-delay);
        float close=smoothstep(62.,74.,f);
        float run=mix(close,progress,1.-uv.y);
        float ripple=.21*sin(x*12.+age*.22)+.08*cos(15.*x+age*.18);
        float top=5.58-.76*x*x+ripple;
        float spread=smoothstep(.01,.58,run);
        vec3 p;
        p.y=.013+top*(1.-run);
        p.x=.16-1.32*pow(1.-run,3.)+x*(.72+.58*spread+.97*pow(run,7.))*wide;
        p.x+=.19*sin(run*7.+age*.22+2.*x)+.12*sin(x*4.)*run;
        p.x+=(.39+.49*run)*max(0.,-x);
        p.z=-1.04+.72*run+.6*x*x+.21*sin(13.*x-age*.16)+.57*pow(run,9.);
        p.z-=1.26*max(0.,-x)*run;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float f,crest;
      ${brine}
      void main(){
        float age=f-48.;
        float x=st.x,y=st.y;
        float flow=y+.094*age;
        float fibre=noise(vec2(68.*x,flow*4.));
        float column=noise(vec2(x*18.+.51*sin(flow*2.1),flow*.94));
        float stream=sin(x*154.+.55*sin(flow*11.));
        float streak=.68*column+.21*fibre+.11*stream;
        float cutout=smoothstep(62.,74.,f);
        float margin=abs(x-.5)*2.;
        float split=pow(abs(sin(x*22.+.43*sin(flow*3.))),9.);
        float d=min(min(x,1.-x)-.019-.05*fibre-.045*split-.03*cos(flow*5.),
                    min(y,1.-y)-.012-.073*fibre-.094*split);
        d=min(d,.48-.43*split-.17*margin+.2*smoothstep(58.,62.,f));
        d=min(d,.33+streak-.89*cutout);
        if(d<0.)discard;
        vec3 body=mix(vec3(.003,.03,.32),vec3(.003,.17,1.),cut(streak,.27));
        body=mix(body,vec3(.005,.62,1.61),cut(streak,.49));
        body=mix(body,vec3(.14,1.05,1.79),cut(streak,.71));
        body=mix(body,ink,line(streak-.49,.028));
        body=mix(body,pearl,cut(streak,.78));
        float bubbles=noise(vec2(x*13.,flow*7.));
        float surge=crest*smoothstep(54.,61.,f)*(.075+.21*bubbles+.04*fibre);
        float froth=max(surge-y,.132+.068*bubbles-(1.-y));
        body=mix(body,navy,cut(froth,-.016));
        body=mix(body,vec3(.25,.85,1.5),cut(froth,.0));
        body=mix(body,vec3(1.2,1.64,1.85),cut(froth,.038));
        body=mix(ink,body,cut(d,.008));
        gl_FragColor=vec4(body,1.);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(bed.x, 0, bed.z);
  mesh.frustumCulled = false;
  root.add(mesh);
  return {
    root,
    draw(frame: number) {
      f.value = frame;
      wide.value = settings.waveWidth;
      crest.value = settings.foamHeight;
      mesh.visible = frame > 48 && frame < 74;
    },
  };
}

export function specialWater(form: WaterForm, track: Track, settings: WaterSettings) {
  if (form === "thrust" || form === "curve") return bore(track, settings, form);
  if (form === "calm") return parries(track, settings);
  if (form === "rain") return shower(track, settings);
  if (form === "basin") return cataract(track, settings);
}
