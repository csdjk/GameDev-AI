import * as T from "three";
import { bindCanvasTap } from "../ui/canvas-tap";
import type { StudioPostEffect } from "../catalog/studio-post";
import type { UrpEntry, UrpKernel } from "./catalog";
import type { Controls } from "./surfaces";

const bodies: Partial<Record<UrpKernel, string>> = {
  green: `if (VARIANT == 0) outC = vec3(0., src.g * amount, 0.);
  else outC = mix(src, vec3(0., src.g, 0.), amount);`,
  tint: "outC=mix(src,src*tint,amount);",
  gamma:
    "outC=mix(src,pow(max(src,vec3(.00001)),vec3(amount<.5?2.2:.45)),abs(amount-.5)*2.);",
  heavy: `vec3 c=src;for(int i=0;i<36;i++){c=.5+.5*cos(vec3(0.,2.1,4.2)+c.yzx*3.+float(i)*.12);}outC=mix(src,c,amount*.075);`,
  chromatic: `vec2 d=uv-opticalCenter;vec2 off=d*dot(d,d)*amount*.22;outC=vec3(texture2D(beauty,clamp(uv+off,.001,.999)).r,src.g,texture2D(beauty,clamp(uv-off,.001,.999)).b);`,
  blur: `vec3 sum = src * .4026;
  float weights = .4026;
  for (int i = -2; i <= 2; ++i) {
    if (i == 0) continue;
    float weight = abs(i) == 1 ? .2442 : .0545;
    vec2 tapUV = clamp(uv + axis * pixel * float(i) * amount * 3., 0., 1.);
    vec3 tap = texture2D(beauty, tapUV).rgb;
    if (VARIANT == 1) {
      float luminanceDelta = abs(dot(src - tap, vec3(.2126,.7152,.0722)));
      weight *= smoothstep(.8, 1., 1.-luminanceDelta);
    }
    sum += tap * weight;
    weights += weight;
  }
  outC = sum / weights;`,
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
  decal: `if(depth<.99999){vec3 w=(invV*vec4(pointAt(uv),1.)).xyz;vec3 pin=transpose(decalBasis)*(w-decalCenter);if(all(lessThan(abs(pin),vec3(.67,.85,.65)))){vec2 a=pin.xz+vec2(.17,.06)*pin.y;float r=length(a);float ring=1.-smoothstep(.005,.025,abs(r-.44));float stripe=step(.74,fract((a.x+a.y)*8.));float ink=max(ring,.8*stripe*(1.-smoothstep(.32,.40,r)));outC=mix(src,vec3(1.2,.34,.028),amount*ink);}}`,
  rim: `if (depth < .99999) {
    vec3 eye = pointAt(uv);
    vec3 wp = (invV * vec4(eye,1.)).xyz;
    bool normalSubject = all(lessThanEqual(abs((invModel*vec4(wp,1.)).xyz), vec3(.501)));
    bool mask = all(lessThanEqual(abs((invMaskModel*vec4(wp,1.)).xyz), vec3(.501)));
    if (normalSubject || mask) {
      // DepthRim uses projected normals; the second cube in the scene outputs its raw directional mask.
      if (VARIANT == 0 && !mask) {
        vec2 offset = normalAt(uv).xy * (.005 * amount);
        float delta = eye.z - pointAt(clamp(uv+offset, 0., 1.)).z;
        // The source uses dark gray albedo on the diffuse PBR body.
        outC = src * .075 + vec3(step(.5, delta));
      } else {
        vec2 offset = vec2(.0371 * amount / (-eye.z + 3.), 0.);
        float relativeDepth = (eye.z-pointAt(clamp(uv+offset,0.,1.)).z) / farPlane;
        float shaped = (pow(max(relativeDepth, .000001), .015) - .82) * 12.5;
        outC = vec3(smoothstep(.975,1.,shaped));
      }
    }
  }`,
  hbao: `if(depth<.99999){vec3 p=pointAt(uv),n=normalAt(uv);float occ=0.;for(int i=0;i<8;i++){float angle=float(i)*.785398;vec2 dir=vec2(cos(angle),sin(angle));float horizon=0.;for(int j=1;j<=5;j++){vec3 v=pointAt(uv+pixel*dir*float(j)*(1.4+2.*amount))-p;float dist=length(v);horizon=max(horizon,max(0.,dot(n,v/max(.001,dist))-.07)*exp(-dist*2.));}occ+=horizon;}outC=src*(1.-min(.82,occ*.19*amount));}`,
  ssr: `if(depth<.99999){vec3 p=pointAt(uv),n=normalAt(uv);if(VARIANT==1){outC=mix(src,n*.5+.5,amount);}else{vec3 world=(invV*vec4(p,1.)).xyz;vec3 wn=mat3(invV)*n;if(wn.y>.75&&world.y<-.39){if(SHOW_RAW==1)outC=mix(src,vec3(.025),amount);vec3 ray=reflect(normalize(p),n);vec3 hit=p+n*.055;for(int i=0;i<64;i++){hit+=ray*.041;vec4 cp=proj*vec4(hit,1.);vec2 dst=cp.xy/cp.w*.5+.5;if(any(lessThan(dst,vec2(.001)))||any(greaterThan(dst,vec2(.999))))break;float dz=pointAt(dst).z-hit.z;if(dz>.02&&dz<.18){float fade=smoothstep(0.,.09,min(min(dst.x,1.-dst.x),min(dst.y,1.-dst.y)));vec3 reflection=texture2D(beauty,dst).rgb;float fres=.22+.78*pow(1.-abs(dot(n,normalize(-p))),3.);outC=mix(outC,reflection,amount*fade*(VARIANT==2?fres:.93));break;}}}}}`,
  sspr: `if(depth<.99999){vec3 w=(invV*vec4(pointAt(uv),1.)).xyz;if(w.y<mirrorY+.065){vec4 reflected=texture2D(aux,uv);if(VARIANT==1&&reflected.a<.1){for(int i=1;i<=3;i++){vec4 b=texture2D(aux,uv+vec2(0.,float(i))*pixel*1.7);if(b.a>reflected.a)reflected=b;}}outC=VARIANT==0?mix(src,reflected.rgb,amount):mix(src,reflected.rgb,clamp(reflected.a,0.,1.)*amount*.82);}}`,
  shafts: `vec2 ray=(lightUV-uv)/30.;vec2 sampleUV=uv;float illumination=0.,decay=1.;for(int j=0;j<30;j++){sampleUV+=ray*.9;float d=texture2D(depthMap,sampleUV).x;float lum=dot(texture2D(beauty,sampleUV).rgb,vec3(.2126,.7152,.0722));illumination+=max(0.,lum-.58)*decay*(d>.9999?.5:1.);decay*=.95;}outC=src+vec3(1.,.82,.48)*(illumination/12.)*amount;`,
  taa: `if(historyReady>.5&&depth<.99999){vec4 old=previousVP*invV*vec4(pointAt(uv),1.);vec2 oldUV=old.xy/old.w*.5+.5;if(all(greaterThan(oldUV,vec2(0)))&&all(lessThan(oldUV,vec2(1)))){vec3 lo=src,hi=src;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec3 t=texture2D(beauty,uv+pixel*vec2(float(x),float(y))).rgb;lo=min(lo,t);hi=max(hi,t);}outC=mix(src,clamp(texture2D(aux,oldUV).rgb,lo,hi),.94*amount);}}`,
};
export function isPost(kernel: UrpKernel) {
  return kernel in bodies;
}
export function installPost(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  item: UrpEntry,
  u: Controls,
  subject: T.Object3D,
  register: (fn?: StudioPostEffect) => void,
  maskSubject?: T.Object3D,
) {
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
  const mirror =
    item.kernel === "sspr"
      ? new T.WebGLRenderTarget(1, 1, { ...targetOptions, depthBuffer: true })
      : null;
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
    invMaskModel: { value: new T.Matrix4() },
    previousVP: { value: new T.Matrix4() },
    historyReady: { value: 0 },
    tint: { value: new T.Color(0.55, 0.8, 0.62) },
    farPlane: { value: camera.far },
    mirrorY: { value: -0.69 },
    lightUV: { value: new T.Vector2() },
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
      fragmentShader: `uniform sampler2D beauty,depthMap,aux;uniform float amount,clock,historyReady,mirrorY,farPlane;uniform vec2 pixel,lightUV,axis,opticalCenter;uniform vec3 decalCenter;uniform mat3 decalBasis;uniform vec3 corner[4];uniform vec3 tint;uniform mat4 invP,proj,invV,invModel,invMaskModel,previousVP,invVP;varying vec2 vUv;
 vec3 pointAt(vec2 uv){vec4 v=invP*vec4(uv*2.-1.,texture2D(depthMap,uv).r*2.-1.,1.);return v.xyz/v.w;}
 vec3 normalAt(vec2 uv){vec3 p=pointAt(uv);vec3 r=pointAt(uv+vec2(pixel.x,0.))-p,l=p-pointAt(uv-vec2(pixel.x,0.));vec3 t=pointAt(uv+vec2(0.,pixel.y))-p,b=p-pointAt(uv-vec2(0.,pixel.y));return normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b)+vec3(.0000001));}
 void main(){vec2 uv=vUv;float depth=texture2D(depthMap,uv).x;vec3 src=texture2D(beauty,uv).rgb,outC=src;${bodies[item.kernel]}gl_FragColor=vec4(max(outC,0.),1.);}`,
    }),
  );
  const screen = new T.Scene(),
    cam = new T.Camera();
  screen.add(quad);
  const subjects = subject.parent;
  const sun = item.kernel === "shafts" ? subjects?.getObjectByName("Shaft light source") : undefined;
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
  let cloud: T.Points | undefined;
  const clear = new T.Color(),
    clip = new T.Vector3();
  if (mirror) {
    const g = new T.BufferGeometry();
    const width = 384,
      height = 248;
    const a = new Float32Array(width * height * 3);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let i = (y * width + x) * 3;
        a[i] = (x + 0.5) / width;
        a[i + 1] = (y + 0.5) / height;
      }
    g.setAttribute("position", new T.BufferAttribute(a, 3));
    const mat = new T.ShaderMaterial({
      uniforms: attrs,
      vertexShader: `uniform sampler2D beauty,depthMap;uniform mat4 invP,invV,proj;uniform float mirrorY;varying vec3 c;void main(){vec2 p=position.xy;vec4 v=invP*vec4(p*2.-1.,texture2D(depthMap,p).r*2.-1.,1.);vec4 w=invV*vec4(v.xyz/v.w,1.);if(w.y<mirrorY+.04||w.y>2.1||length(w.xz)>2.3){gl_Position=vec4(3.,3.,3.,1.);return;}w.y=2.*mirrorY-w.y;gl_Position=proj*inverse(invV)*w;gl_PointSize=3.;c=texture2D(beauty,p).rgb;}`,
      fragmentShader: "varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}",
    });
    cloud = new T.Points(g, mat);
    cloud.frustumCulled = false;
  }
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
    if (maskSubject) attrs.invMaskModel.value.copy(maskSubject.matrixWorld).invert();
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
      sun.getWorldPosition(clip).project(camera);
      attrs.lightUV.value.set(clip.x * .5 + .5, clip.y * .5 + .5);
    }
    if (out.width !== w || out.height !== h) {
      out.setSize(w, h);
      history?.setSize(w, h);
      mirror?.setSize(w, h);
      scratch?.setSize(w, h);
      attrs.historyReady.value = 0;
    }
    try {
      if (mirror && cloud) {
        const alpha = renderer.getClearAlpha();
        renderer.getClearColor(clear);
        renderer.setClearColor(0, 0);
        renderer.setRenderTarget(mirror);
        renderer.clear(true, true, false);
        renderer.autoClear = false;
        renderer.render(cloud, cam);
        renderer.setClearColor(clear, alpha);
        attrs.aux.value = mirror.texture;
      } else attrs.aux.value = prev?.texture ?? color;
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
      attrs.previousVP.value.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      attrs.historyReady.value = 1;
      prev = target;
      target = target === out ? history : out;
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
        frame = (frame % 8) + 1;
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
      if (cloud) {
        cloud.geometry.dispose();
        (cloud.material as T.Material).dispose();
      }
      out.dispose();
      history?.dispose();
      mirror?.dispose();
      scratch?.dispose();
    },
  };
}
