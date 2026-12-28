import * as T from "three";
import { installHbao } from "./hbao";
import { bindCanvasTap } from "../ui/canvas-tap";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { UrpEntry, UrpKernel } from "./catalog";
import type { Controls } from "./surfaces";

const bodies: Partial<Record<UrpKernel, string>> = {
  green: `if (VARIANT == 0) outC = vec3(0., src.g * amount, 0.);
  else outC = mix(src, vec3(0., src.g, 0.), amount);`,
  tint: `vec3 stained=src*tint;
    vec3 weights=vec3(.2126,.7152,.0722);
    float ratio=dot(src,weights)/max(.0001,dot(stained,weights));
    vec3 balanced=stained*mix(1.,min(4.,ratio),preserveLuma);
    outC=mix(src,balanced*filterGain,amount);`,
  gamma:
    "outC=mix(src,pow(max(src,vec3(.0)),vec3(amount<.5?gammaPower:1./gammaPower)),abs(amount-.5)*2.);",
  heavy: `vec3 c=src;for(int i=0;i<36;i++){c=.5+.5*cos(vec3(0.,2.1,4.2)+c.yzx*3.+float(i)*.12);}outC=mix(src,c,amount*.075);`,
  chromatic: `vec2 d=uv-opticalCenter;
    vec2 radial=d*pixel.yx/max(pixel.x,pixel.y);
    float aberration=pow(dot(radial,radial),fringeFalloff)*amount*.35;
    // A narrow spectral band per channel suppresses doubled edges. Fade the
    // offset at the frame boundary so exterior texels cannot turn into bars.
    vec2 limit=min(uv,1.-uv);
    vec2 off=clamp(d*aberration,-.65*limit,.65*limit);
    vec2 span=off*fringeSoftness*.63;
    vec2 red=uv+off, blue=uv-off;
    vec3 dispersion=vec3(texture2D(beauty,red).r,src.g,texture2D(beauty,blue).b);
    vec3 sides=vec3(texture2D(beauty,red-span).r+texture2D(beauty,red+span).r,
                    texture2D(beauty,uv-span).g+texture2D(beauty,uv+span).g,
                    texture2D(beauty,blue-span).b+texture2D(beauty,blue+span).b);
    outC=.5*dispersion+.25*sides;`,
  blur: `vec3 sum=src;
  float weights=1.;
  vec2 stride=axis*vec2(blurAspect,blurVertical)*pixel*amount*2.;
  for (int i=-4;i<=4;++i) {
    if(i==0)continue;
    float weight=exp(-.5*float(i*i)/(blurSigma*blurSigma));
    vec2 tapUV=clamp(uv+stride*float(i),0.,1.);
    vec3 tap=texture2D(beauty,tapUV).rgb;
    #if VARIANT == 1
      // Keep edges between equally bright but differently colored pixels.
      vec3 diff=src-tap;
      float delta=dot(diff*diff,vec3(.27,.57,.16));
      weight*=exp(-.5*delta/(colorTolerance*colorTolerance));
    #endif
    sum+=tap*weight;
    weights+=weight;
  }
  outC=sum/weights;`,
  depth: `if (depth < .99999) outC = vec3(fract(-pointAt(uv).z * amount * .1));`,
  coords: `if(depth<.99999){
   vec3 eye=pointAt(uv),pos=eye;
   if(VARIANT==0)pos=(invModel*invV*vec4(eye,1.)).xyz;
   if(VARIANT==1)pos=vec3(eye.x,eye.y,-eye.z);
   if(VARIANT==2)pos=(invVP*vec4(uv*2.-1.,depth*2.-1.,1.)).xyz/(invVP*vec4(uv*2.-1.,depth*2.-1.,1.)).w;
   if(VARIANT==3){vec3 ray=mix(mix(corner[0],corner[1],uv.x),mix(corner[2],corner[3],uv.x),uv.y);pos=invV[3].xyz-ray*eye.z;}
   if(VARIANT==4){vec2 ndc=uv*2.-1.;vec3 ray=normalize(vec3(ndc.x/proj[0][0],ndc.y/proj[1][1],-1.));pos=invV[3].xyz+mat3(invV)*ray*eye.z/ray.z;}
   if(VARIANT==5){vec3 surface=(invV*vec4(eye,1.)).xyz;vec3 toEye=invV[3].xyz-surface;float clipW=(proj*vec4(eye,1.)).w;pos=invV[3].xyz+eye.z*toEye/max(.00001,clipW);}
   // Unity view depth points forward; the studio reflects world Z into Three.js space.
   if (VARIANT != 1) pos.z = -pos.z;
   outC = mix(src, max(pos, vec3(0.)), amount);
 }`,
  decal: `if(depth<.99999){
    vec3 w=(invV*vec4(pointAt(uv),1.)).xyz;
    vec3 pin=transpose(decalBasis)*(w-decalCenter)/decalScale;
    vec2 a=pin.xz+vec2(.17,.06)*pin.y;
    float rot=radians(stampRotation);
    a=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*a;
    float r=length(a);
    float aa=clamp(fwidth(r),.001,.019);
    float ring=1.-smoothstep(.009,.009+aa,abs(r-.44));
    float theta=atan(a.y,a.x+.000001);
    float ticks=smoothstep(.24,.58,cos(theta*36.))*(1.-smoothstep(.016,.016+aa,abs(r-.396)));
    float fill=1.-smoothstep(.298,.33,r);
    float stripe=smoothstep(-.15,.15,cos((a.x+a.y)*42.*stripeDensity));
    float ink=max(max(ring,ticks),(.23+.77*stripe)*fill);
    float axis=1.-smoothstep(.012,.012+aa,min(abs(a.x),abs(a.y)));
    float mark=axis*smoothstep(.28,.35,r)*(1.-smoothstep(.485,.49+aa,r));
    vec3 pigment=mix(vec3(.012,1.84,1.44),vec3(2.55,1.4,.41),mark);
    float reach=1.-smoothstep(.75,.85,abs(pin.y));
    outC=mix(src,pigment+.16*src,amount*reach*max(ink,mark));
  }`,
  rim: `if (rimMask > .5) outC = vec3(0.);
  if (depth < .99999) {
    vec3 eye = pointAt(uv);
    vec3 local = (invModel*invV*vec4(eye,1.)).xyz;
    // Restrict the depth test to the knot, excluding the studio floor.
    if (length(local.xy)<1.15 && abs(local.z)<.58) {
      vec2 dir = VARIANT == 0 ? normalAt(uv).xy : vec2(cos(radians(rimAngle)),sin(radians(rimAngle)));
      vec2 offset = dir * vec2(pixel.x/pixel.y, 1.) * .013 * amount;
      float delta = eye.z - pointAt(clamp(uv+offset,0.,1.)).z;
      float shaped = (pow(max(delta/farPlane,.000001),.015)-.82)*12.5;
      float edge = VARIANT == 0 ? smoothstep(.12,.28,delta)
        : smoothstep(.92,1.14,shaped) * smoothstep(.0,.28,dot(normalAt(uv).xy,dir));
      // A second, shorter sample separates the luminous lip from the wide falloff.
      float nearDelta = eye.z - pointAt(clamp(uv+offset*.42,0.,1.)).z;
      float core = smoothstep(.12,.28,nearDelta);
      edge*=mix(1.,.4+.86*core,rimFalloff);
      vec3 tint = VARIANT == 0 ? vec3(.1,1.65,2.4) : vec3(2.5,.92,.27);
      tint+=rimFalloff*core*vec3(.8,1.,1.17);
      outC = mix(src + tint*edge*rimGain, vec3(edge*rimGain), rimMask);
    }
  }`,
  ssr: `if(depth<.99999){vec3 p=pointAt(uv),n=normalAt(uv);if(VARIANT==1){outC=mix(src,n*.5+.5,amount);}else{vec3 world=(invV*vec4(p,1.)).xyz;vec3 wn=mat3(invV)*n;if(wn.y>.75&&world.y<-.39){if(SHOW_RAW==1)outC=mix(src,vec3(.025),amount);vec3 ray=reflect(normalize(p),n);vec3 hit=p+n*.055;for(int i=0;i<64;i++){hit+=ray*.041;vec4 cp=proj*vec4(hit,1.);vec2 dst=cp.xy/cp.w*.5+.5;if(any(lessThan(dst,vec2(.001)))||any(greaterThan(dst,vec2(.999))))break;float dz=pointAt(dst).z-hit.z;if(dz>.02&&dz<.18){float fade=smoothstep(0.,.09,min(min(dst.x,1.-dst.x),min(dst.y,1.-dst.y)));vec3 reflection=texture2D(beauty,dst).rgb;float fres=.22+.78*pow(1.-abs(dot(n,normalize(-p))),3.);outC=mix(outC,reflection,amount*fade*(VARIANT==2?fres:.93));break;}}}}}`,
  shafts: `
    // Only the projected emitter can contribute. Redistribute taps over
    // the visible disc instead of undersampling it on long rays.
    vec2 ray=uv-lightUV;
    float radius=length(ray/max(lightRadius,vec2(.00001)));
    float span=1./max(1.,radius);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float decay=pow(rayDecay,30.*(1.-span));
    float attenuation=pow(rayDecay,30.*span/18.);
    float illumination=0.;
    for(int j=0;j<18;j++){
      float t=span*(1.-(float(j)+jitter)/18.);
      vec2 tap=lightUV+ray*t;
      float lum=dot(texture2D(beauty,tap).rgb,vec3(.2126,.7152,.0722));
      float emitter=1.-smoothstep(.72,1.,radius*t);
      float visible=step(lightFront,texture2D(depthMap,tap).x);
      illumination+=max(0.,lum-rayThreshold)*emitter*visible*decay;
      decay*=attenuation;
    }
    float falloff=(1.-smoothstep(2.,12.,radius))*span;
    outC=src+vec3(1.,.66,.31)*(illumination/8.)*amount*falloff;`,
  taa: `if(historyReady>.5&&depth<.99999) {
    vec4 old=previousVP*invV*vec4(pointAt(uv),1.);
    vec2 oldUV=old.xy/old.w*.5+.5;
    if(old.w>0.&&all(greaterThan(oldUV,vec2(0)))&&all(lessThan(oldUV,vec2(1)))) {
      vec3 lo=src,hi=src;
      for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
        vec3 t=texture2D(beauty,uv+pixel*vec2(float(x),float(y))).rgb;
        lo=min(lo,t);hi=max(hi,t);
      }
      vec3 history=texture2D(aux,oldUV).rgb;
      vec3 clipped=clamp(history,lo-clipMargin,hi+clipMargin);
      // Reject colors no longer represented in the current neighborhood.
      // Static subpixel edges inside its range retain their long history.
      float mismatch=length(history-clipped)/max(.065,length(src)+length(history));
      float trust=1.-taaRejection*smoothstep(.04,.52,mismatch);
      outC=mix(src,clipped,.94*amount*trust);
    }
  }`,
};
export function isPost(kernel: UrpKernel) {
  return kernel === "hbao" || kernel === "sspr" || kernel in bodies;
}
export function installPost(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  item: UrpEntry,
  u: Controls,
  subject: T.Object3D,
  register: (fn?: StudioPostEffect) => void,
) {
  if (item.kernel === "hbao") {
    return {
      ...installHbao(renderer, camera, u.amount, register),
      tick() {}, setTint(_color: string) {}, rememberPlacement() { return () => {}; },
    };
  }
  const targetOptions = {
    type: renderer.extensions.has("EXT_color_buffer_float")
      ? T.HalfFloatType
      : T.UnsignedByteType,
    depthBuffer: false,
    generateMipmaps: false,
  };
  const out = new T.WebGLRenderTarget(1, 1, targetOptions),
    history = item.kernel === "taa" ? out.clone() : null;
  const scratch =
    item.kernel === "blur" ? out.clone() : null;
  let target = out,
    prev = history;
  const attrs = {
    ...u,
    beauty: { value: null as T.Texture | null },
    depthMap: { value: null as T.Texture | null },
    aux: { value: null as T.Texture | null },
    pixel: { value: new T.Vector2() },
    axis: { value: new T.Vector2() },
    invVP: { value: new T.Matrix4() },
    corner: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
    invP: { value: camera.projectionMatrixInverse },
    proj: { value: camera.projectionMatrix },
    invV: { value: camera.matrixWorld },
    invModel: { value: new T.Matrix4() },
    previousVP: { value: new T.Matrix4() },
    historyReady: { value: 0 },
    tint: { value: new T.Color(0.55, 0.8, 0.62) },
    farPlane: { value: camera.far },
    lightUV: { value: new T.Vector2() },
    lightRadius: { value: new T.Vector2() },
    lightFront: { value: 0 },
    opticalCenter: { value: new T.Vector2(.5, .5) },
    decalCenter: { value: new T.Vector3(.03, .05, 0) },
    decalBasis: { value: new T.Matrix3() },
  };
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: attrs,
      defines: {
        VARIANT: item.variant,
        SHOW_RAW: Number(
          item.kernel === "ssr" && item.variant === 0 && item.kind !== "scene",
        ),
      },
      depthTest: false,
      depthWrite: false,
      vertexShader:
        "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `uniform sampler2D beauty,depthMap,aux;uniform float amount,clock,historyReady,farPlane,lightFront;
 uniform vec2 lightRadius;
 uniform float blurSigma,colorTolerance,fringeSoftness,preserveLuma;
 uniform float rimFalloff,stampRotation,taaRejection;
 uniform float blurAspect,blurVertical,fringeFalloff,rayDecay,rayThreshold,decalScale,stripeDensity,gammaPower,clipMargin,rimGain,rimAngle,rimMask,filterGain;uniform vec2 pixel,lightUV,axis,opticalCenter;uniform vec3 decalCenter;uniform mat3 decalBasis;uniform vec3 corner[4];uniform vec3 tint;uniform mat4 invP,proj,invV,invModel,previousVP,invVP;varying vec2 vUv;
 vec3 pointAt(vec2 uv){vec4 v=invP*vec4(uv*2.-1.,texture2D(depthMap,uv).r*2.-1.,1.);return v.xyz/v.w;}
 vec3 normalAt(vec2 uv){vec3 p=pointAt(uv);vec3 r=pointAt(uv+vec2(pixel.x,0.))-p,l=p-pointAt(uv-vec2(pixel.x,0.));vec3 t=pointAt(uv+vec2(0.,pixel.y))-p,b=p-pointAt(uv-vec2(0.,pixel.y));return normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b)+vec3(.0000001));}
 void main(){vec2 uv=vUv;float depth=texture2D(depthMap,uv).x;vec3 src=texture2D(beauty,uv).rgb,outC=src;${bodies[item.kernel]}gl_FragColor=vec4(max(outC,0.),1.);}`,
    }),
  );
  const screen = new T.Scene(),
    cam = new T.Camera();
  screen.add(quad);
  const subjects = subject.parent;
  const sun = item.kernel === "shafts" ? subjects?.getObjectByName("Shaft light source") as T.Mesh<T.SphereGeometry> : undefined;
  const picker = new T.Raycaster();
  const point = new T.Vector3(), normal = new T.Vector3(), axis = new T.Vector3(), across = new T.Vector3();
  const plane = new T.Plane();
  const basis = new T.Matrix4();
  const removeTap = ["chromatic", "decal", "shafts"].includes(item.kernel)
    ? bindCanvasTap(renderer.domElement, ({ x, y }) => {
      if (item.kernel === "chromatic") {
        attrs.opticalCenter.value.set(x, y);
        return;
      }
      if (!subjects) return;
      camera.updateWorldMatrix(true, false);
      picker.setFromCamera(new T.Vector2(2 * x - 1, 2 * y - 1), camera);
      if (sun) {
        // Preserve source depth, including occlusion by the foreground slats.
        sun.getWorldPosition(point);
        plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(normal), point);
        if (picker.ray.intersectPlane(plane, point)) sun.position.copy(subjects.worldToLocal(point));
      } else if (item.kernel === "decal") {
        const floor = subjects.parent?.userData.studioBackdrop?.[0];
        const receivers = floor ? [...subjects.children, floor] : subjects.children;
        const hit = picker.intersectObjects(receivers)[0];
        if (!hit?.face) return;
        normal.copy(hit.face.normal).applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld));
        axis.set(1, 0, 0);
        if (Math.abs(axis.dot(normal)) > .9) axis.set(0, 0, 1);
        axis.addScaledVector(normal, -axis.dot(normal)).normalize();
        across.crossVectors(axis, normal);
        attrs.decalBasis.value.setFromMatrix4(basis.makeBasis(axis, normal, across));
        attrs.decalCenter.value.copy(hit.point);
      }
    })
    : undefined;
  const clip = new T.Vector3();
  const lastViewProjection = new T.Matrix4();
  let historyTime: number | undefined, jitterTime: number | undefined;
  let frame = 0,
    w0 = 1,
    h0 = 1,
    dx = 0,
    dy = 0;
  const jitter = (n: number, base: number) => {
    let f = 1,
      value = 0;
    while (n) {
      f /= base;
      value += f * (n % base);
      n = Math.floor(n / base);
    }
    return value - 0.5;
  };
  const resetJitter = () => {
    if (dx || dy) {
      camera.projectionMatrix.elements[8] -= dx;
      camera.projectionMatrix.elements[9] -= dy;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      dx = dy = 0;
    }
  };
  register((color, depth, w, h) => {
    const before = renderer.getRenderTarget();
    const oldAuto = renderer.autoClear;
    attrs.beauty.value = color;
    attrs.depthMap.value = depth;
    attrs.invModel.value.copy(subject.matrixWorld).invert();
    attrs.pixel.value.set(1 / w, 1 / h);
    attrs.invVP.value.multiplyMatrices(
      camera.matrixWorld,
      camera.projectionMatrixInverse,
    );
    if (item.kernel === "coords" && item.variant === 3)
      attrs.corner.value.forEach((v, i) => {
        v.set(i % 2 ? 1 : -1, i >= 2 ? 1 : -1, 1).applyMatrix4(
          camera.projectionMatrixInverse,
        );
        v.multiplyScalar(-1 / v.z).applyMatrix3(
          new T.Matrix3().setFromMatrix4(camera.matrixWorld),
        );
      });
    w0 = w;
    h0 = h;
    if (sun) {
      sun.getWorldPosition(clip).applyMatrix4(camera.matrixWorldInverse);
      const radius = sun.geometry.parameters.radius * sun.matrixWorld.getMaxScaleOnAxis();
      const projection = camera.projectionMatrix.elements;
      const depth = -clip.z;
      attrs.lightRadius.value.set(projection[0], projection[5]).multiplyScalar(.5 * radius / Math.max(camera.near, depth));
      // Compare depths in the same projection as the scene depth buffer.
      const front = Math.max(camera.near, depth - radius);
      attrs.lightFront.value = depth <= 0 ? 2 : .5 * (1 - projection[10] + projection[14] / front) - .000001;
      clip.applyMatrix4(camera.projectionMatrix);
      attrs.lightUV.value.set(clip.x * .5 + .5, clip.y * .5 + .5);
    }
    if (out.width !== w || out.height !== h) {
      out.setSize(w, h);
      history?.setSize(w, h);
      scratch?.setSize(w, h);
      historyTime = undefined;
      attrs.historyReady.value = 0;
    }
    if (history) {
      const time = u.clock.value;
      if (historyTime === undefined || time < historyTime) attrs.historyReady.value = 0;
      else if (time !== historyTime) {
        // A paused redraw uses the same previous frame and jitter.
        prev = target;
        target = target === out ? history : out;
        attrs.previousVP.value.copy(lastViewProjection);
        attrs.historyReady.value = 1;
      }
      historyTime = time;
    }
    try {
      attrs.aux.value = prev?.texture ?? color;
      if (scratch) {
        attrs.axis.value.set(1, 0);
        renderer.setRenderTarget(scratch);
        renderer.render(screen, cam);
        attrs.beauty.value = scratch.texture;
        attrs.axis.value.set(0, 1);
      }
      renderer.setRenderTarget(target);
      renderer.autoClear = false;
      renderer.render(screen, cam);
    } finally {
      renderer.autoClear = oldAuto;
      renderer.setRenderTarget(before);
    }
    const result = target.texture;
    if (history) {
      lastViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      resetJitter();
    }
    return result;
  });
  return {
    rememberPlacement() {
      const optical = attrs.opticalCenter.value.clone(), decal = attrs.decalCenter.value.clone();
      const basis = attrs.decalBasis.value.clone(), light = sun?.position.clone();
      return () => {
        attrs.opticalCenter.value.copy(optical);
        attrs.decalCenter.value.copy(decal);
        attrs.decalBasis.value.copy(basis);
        if (light && sun) sun.position.copy(light);
      };
    },
    setTint: (c: string) => attrs.tint.value.set(c),
    tick: () => {
      if (history) {
        resetJitter();
        if (jitterTime !== u.clock.value) {
          if (w0 > 1 && h0 > 1) frame = (frame % 8) + 1;
          jitterTime = u.clock.value;
        }
        if (!frame) return;
        dx = (2 * jitter(frame, 2)) / w0;
        dy = (2 * jitter(frame, 3)) / h0;
        camera.projectionMatrix.elements[8] += dx;
        camera.projectionMatrix.elements[9] += dy;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
    },
    dispose: () => {
      register();
      removeTap?.();
      resetJitter();
      quad.geometry.dispose();
      quad.material.dispose();
      out.dispose();
      history?.dispose();
      scratch?.dispose();
    },
  };
}
