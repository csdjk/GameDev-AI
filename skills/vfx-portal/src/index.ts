import type * as Three from "three";
import {
  funnelFragment, funnelLength, funnelPath, funnelVertex, mouthSlope, portalProjection,
  seamFragment, seamVertex, throatTravel, vortexField,
} from "./vortex";

type Host = {
  THREE: typeof Three;
  scene: Three.Scene;
  camera: Three.PerspectiveCamera;
  renderer?: Three.WebGLRenderer;
  lang?: "zh" | "en";
};
type Values = Record<string, string | number | boolean>;
const clamp = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};


export function createDemo({ THREE: T, scene, camera, lang = "zh" }: Host) {
  const root = new T.Group();
  root.position.y = .05;
  scene.add(root);
  const uniforms = {
    uTime: { value: 0 }, uRadius: { value: 1.15 }, uTwirl: { value: 4 },
    uDissolve: { value: 0 }, uRing: { value: new T.Color("#61e8ff") },
    uPortal: { value: new T.Color("#8264ff") },
    uDepth: { value: 1.2 }, uRefraction: { value: 1 }, uDistanceIn: { value: 0 },
    uSparkScale: { value: 1 }, uInflow: { value: 1 },
    uBackdrop: { value: null as Three.Texture | null },
  };
  // Revolve a flared mouth into a narrow throat, then close the dark end.
  // Each view looks into the concave side through the same planar opening.
  const profile = Array.from({ length: 65 }, (_, i) => {
    const s = i / 64;
    return new T.Vector2(Math.exp(-throatTravel * s), funnelLength * s * (mouthSlope + (1 - mouthSlope) * s));
  });
  profile.push(new T.Vector2(0, funnelLength));
  const funnelGeometry = new T.LatheGeometry(profile, 128).rotateX(-Math.PI / 2);
  // Both the depth and the facing direction are applied in the vertex shader.
  funnelGeometry.boundingSphere = new T.Sphere(new T.Vector3(), Math.hypot(1.55, 2.5 * funnelLength));
  const funnelMaterial = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: true, side: T.BackSide,
    premultipliedAlpha: true, vertexShader: funnelVertex, fragmentShader: funnelFragment,
  });
  const funnel = new T.Mesh(funnelGeometry, funnelMaterial);
  funnel.renderOrder = -1;
  root.add(funnel);
  const plane = new T.PlaneGeometry(5.6, 5.6);
  const refractionCutoff = .1;
  const material = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
    forceSinglePass: true, premultipliedAlpha: true,
    vertexShader: portalProjection + `
      varying vec2 vPoint,vCenter;
      varying float vBaseTop,vCos;
      void main() {
        vec3 eye=localEye();
        vPoint=position.xy*portalBasis(eye).xy;
        vCos=abs(normalize(eye).z);
        vec4 center=projectionMatrix*modelViewMatrix[3];
        vCenter=.5+.5*center.xy/max(.001,center.w);
        // Conservative screen-space upper bound of the pedestal, including the far edge.
        vec4 base=modelViewMatrix*vec4(0.,-1.57,0.,1.);
        float top=base.y+.62*length(vec2(modelViewMatrix[0].y,modelViewMatrix[2].y));
        vBaseTop=.5+.5*projectionMatrix[1].y*top/max(.001,-base.z-.62*sign(top));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: vortexField + `
      uniform float uTime,uRadius,uTwirl,uDissolve,uRefraction;
      uniform sampler2D uBackdrop;
      uniform vec3 uRing,uPortal;
      varying vec2 vPoint,vCenter;
      varying float vBaseTop,vCos;
      void main() {
        vec2 p=vPoint/uRadius;
        float r=length(p);
        if (r<.45 || r>1.78 || uDissolve>=1.) discard;
        float n=vortexCloud(p*4.+vec2(uTime*.17,-uTime*.21));
        float threshold=.09+.66*n+.25*(1.-smoothstep(.5,1.32,r));
        float alive=smoothstep(-.035,.035,threshold-uDissolve)*(1.-smoothstep(.9,1.,uDissolve));
        float edge=1.-smoothstep(.01,.06,abs(threshold-uDissolve));
        float mask=alive*(1.-smoothstep(1.26,1.77,r))*smoothstep(.015,.24,vCos);
        vec3 col=vortex(p,uTime,uTwirl,uRing,uPortal)*smoothstep(.45,.91,r);
        col+=uRing*edge*.9*smoothstep(.72,1.,r)*(1.-smoothstep(1.04,1.38,r));
        gl_FragColor=vec4(col*mask,0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // The backdrop has already been encoded for the current target.
        // Composite it only in the air outside the opaque throat.
        if (uRefraction>0. && r>.99 && r<1.75) {
          vec2 uv=gl_FragCoord.xy/vec2(textureSize(uBackdrop,0));
          vec2 radial=uv-vCenter;
          float a=atan(p.y,p.x);
          float wave=r+.058*sin(5.*a-2.1*uTime)+.115*(n-.5);
          float shell=smoothstep(.99,1.12,r)*(1.-smoothstep(1.42,1.69,wave));
          shell*=smoothstep(-1.3,-1.07,p.y)*smoothstep(${refractionCutoff},.78,vCos);
          float front=wave*32.+3.*a-4.3*uTime;
          float ripple=sin(front);
          float eddy=sin(wave*18.-7.*a+3.1*uTime);
          vec2 bend=radial*(.065*ripple-.053+.042*eddy)
                   +vec2(-radial.y,radial.x)*(.046*eddy+.035*ripple);
          vec2 border=min(uv,1.-uv);
          vec2 offset=bend*uRefraction*shell*smoothstep(.0,.1,min(border.x,border.y));
          shell*=smoothstep(0.,.045,min(uv.y,uv.y+offset.y)-vBaseTop);
          vec2 sampleUV=uv+offset;
          vec3 behind=texture2D(uBackdrop,sampleUV).rgb;
          // Alternating compression and rarefaction make the moving wave
          // fronts legible even against the studio's low-contrast sky.
          float lens=cos(front);
          behind*=1.+(.36*lens-.15*eddy)*min(1.,uRefraction);
          behind+=mix(uPortal,uRing,.5+.5*eddy)*.062*pow(.5+.5*lens,10.)*uRefraction;
          float coverage=shell*mask*min(1.,uRefraction*3.);
          gl_FragColor+=vec4(behind,1.)*coverage;
        }
      }
    `,
  });
  const portal = new T.Mesh(plane, material);
  portal.renderOrder = -2;
  let refraction = 1;
  let backdrop: Three.FramebufferTexture | undefined;
  let resolve: Three.WebGLRenderTarget | undefined;
  const size = new T.Vector2();
  const eye = new T.Vector3();
  portal.onBeforeRender = (renderer, _scene, view) => {
    // Skip the scene copy for secondary cameras and fully faded refraction.
    uniforms.uRefraction.value = 0;
    if (view !== camera || uniforms.uDissolve.value >= 1 || !refraction) return;
    portal.worldToLocal(eye.setFromMatrixPosition(view.matrixWorld)).normalize();
    if (Math.abs(eye.z) <= refractionCutoff) return;
    uniforms.uRefraction.value = refraction;
    const target = renderer.getRenderTarget();
    if (target) size.set(target.width, target.height);
    else renderer.getDrawingBufferSize(size);
    const { x: w, y: h } = size;
    if (target && target.samples > 0) {
      // WebGL2 cannot copy directly from a multisampled render target.
      resolve ??= new T.WebGLRenderTarget(w, h, { type: target.texture.type, depthBuffer: false });
      resolve.setSize(w, h);
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const source = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      renderer.setRenderTarget(resolve);
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        renderer.setRenderTarget(target);
      }
      uniforms.uBackdrop.value = resolve.texture;
    } else {
      const type = target?.texture.type ?? T.UnsignedByteType;
      if (!backdrop || backdrop.image.width !== w || backdrop.image.height !== h || backdrop.type !== type) {
        backdrop?.dispose();
        backdrop = new T.FramebufferTexture(w, h);
        backdrop.type = type;
        backdrop.minFilter = backdrop.magFilter = T.LinearFilter;
      }
      renderer.copyFramebufferToTexture(backdrop);
      uniforms.uBackdrop.value = backdrop;
    }
  };
  root.add(portal);
  const seamGeometry = new T.PlaneGeometry(1, 1);
  const seamMaterial = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: T.DoubleSide,
    forceSinglePass: true, premultipliedAlpha: true,
    vertexShader: seamVertex, fragmentShader: seamFragment,
  });
  const seam = new T.Mesh(seamGeometry, seamMaterial);
  seam.frustumCulled = false;
  seam.renderOrder = 2;
  root.add(seam);
  const maxCount = 1800;
  const particles = new T.BufferGeometry();
  const seed = new Float32Array(maxCount * 4);
  let random = 48271;
  const rnd = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
  for (let i = 0; i < seed.length; i++) seed[i] = rnd();
  particles.setAttribute("position", new T.BufferAttribute(new Float32Array(maxCount * 3), 3));
  particles.setAttribute("aSeed", new T.BufferAttribute(seed, 4));
  particles.setDrawRange(0, 900);
  const sparkMat = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: portalProjection + funnelPath + `
      uniform float uDepth,uDistanceIn,uTwirl,uDissolve,uSparkScale,uInflow;
      attribute vec4 aSeed;
      varying float vFade;
      varying vec2 vAxis;
      varying vec3 vTint;
      uniform vec3 uRing,uPortal;
      void main(){
        vec3 eye=localEye();
        vec3 basis=portalBasis(eye);
        float age, scale;
        float visibility=smoothstep(.005,.14,abs(normalize(eye).z));
        vec3 p;
        vec3 tangent;
        if(aSeed.w<.74){
          age=fract(aSeed.x+uDistanceIn/(travel+.46));
          float z=age*(travel+.46)-.46;
          float s=max(0.,z)/travel;
          float r=exp(-z);
          float angle=aSeed.y*6.283185+uTime*.56+spiral(z,uTwirl);
          vec2 dir=vec2(cos(angle),sin(angle));
          float radius=r*uRadius*(.76+.22*aSeed.z);
          p=vec3(dir*radius,-uDepth*axialDepth(s));
          if(z>0.){
            vec3 gate=aperture(eye*basis,p);
            visibility*=1.-smoothstep(.92,1.,length(gate.xy)/max(.0001,gate.z));
          }
          vec2 rotation=vec2(-dir.y,dir.x)*(.56+uInflow*uTwirl*(.40+.40*z));
          float dz=z<0.?0.:-uDepth*funnelLength*(slope+2.*(1.-slope)*s)/travel;
          tangent=vec3(radius*(rotation-uInflow*dir),dz*uInflow);
          scale=(.45+.65*r)*(.6+aSeed.z*aSeed.z*1.7);
          vTint=mix(uPortal,uRing,.5+.5*sin(angle+z))+.32;
        }else{
          age=fract(aSeed.x+uTime*(.22+aSeed.z*.2));
          float angle=aSeed.y*6.283185+uTime*.4-age*.9;
          float radius=uRadius*(1.+age*age*(.11+aSeed.z*.55));
          tangent=vec3(cos(angle),sin(angle),0.);
          p=vec3(tangent.xy*radius,0.);
          p.y-=age*age*.35;
          scale=.84;
          vTint=uRing;
        }
        p*=basis;
        tangent*=basis;
        vFade=visibility*smoothstep(0.,.16,age)*(1.-smoothstep(.65,1.,age))*(1.-smoothstep(.02,.92,uDissolve));
        vec2 axis=(mat3(modelViewMatrix)*tangent).xy;
        vAxis=axis*inversesqrt(max(.00001,dot(axis,axis)));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        #ifdef WIREFRAME_VIEW
          gl_PointSize=1.;
        #else
          gl_PointSize=clamp(scale*uSparkScale*22./max(.5,-mv.z),1.,22.);
        #endif
      }
    `,
    fragmentShader: `
      varying float vFade;
      varying vec2 vAxis;
      varying vec3 vTint;
      void main(){
        vec2 q=(gl_PointCoord-.5)*vec2(2.,-2.);
        float crossTrack=dot(q,vec2(-vAxis.y,vAxis.x));
        float glow=exp(-dot(q,q)*3.5-crossTrack*29.*crossTrack)*vFade;
        if(glow<.003) discard;
        gl_FragColor=vec4(vTint*1.8,glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  for (const mat of [funnelMaterial, seamMaterial, sparkMat]) mat.userData.previewDeformation = true;
  const sparks = new T.Points(particles, sparkMat);
  sparks.onBeforeRender = (renderer) => {
    const height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
    uniforms.uSparkScale.value = Math.sqrt(height / 675);
  };
  sparks.frustumCulled = false;
  root.add(sparks);
  sparks.renderOrder = 1;
  // Radiance on the floor follows the actual ring color, size and dissolve.
  const spillGeometry = new T.PlaneGeometry(5.6, 3.4);
  const spillMaterial = new T.ShaderMaterial({
    uniforms, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv=uv-.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float uTime,uDissolve,uRadius;
      uniform vec3 uRing,uPortal;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv/max(.65,uRadius);
        float glow=exp(-dot(p,p)*44.)*(.84+.08*sin(uTime*2.1));
        float fade=1.-smoothstep(.18,.85,uDissolve);
        gl_FragColor=vec4(mix(uPortal,uRing,.28)*.38,glow*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const spill = new T.Mesh(spillGeometry,spillMaterial);
  spill.rotation.x=-Math.PI/2;
  spill.position.y=-1.66;
  root.add(spill);
  // Physical base anchors the luminous aperture without competing with its silhouette.
  const baseGeo = new T.CylinderGeometry(.48, .62, .09, 64);
  const baseMat = new T.MeshStandardMaterial({ color: 0x18222e, metalness: .7, roughness: .32 });
  const base = new T.Mesh(baseGeo, baseMat);
  base.position.y = -1.62;
  root.add(base);
  const trimGeometry = new T.RingGeometry(.15, .48, 96);
  const trimMaterial = new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 pos;
      void main(){
        pos=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float uTime,uDissolve;
      uniform vec3 uRing,uPortal;
      varying vec2 pos;
      void main() {
        float d=length(pos), a=atan(pos.y,pos.x);
        float edge=max(fwidth(d),.001);
        float outer=1.-smoothstep(.0,edge+.006,abs(d-.455));
        float inner=1.-smoothstep(.0,edge+.012,abs(d-.36));
        float pulse=.5+.5*sin(4.*a+uTime*1.5);
        float ticks=smoothstep(.1,.3,sin(28.*a-uTime));
        float light=(outer*(.6+.4*pulse)+ticks*inner*pulse)*(1.-smoothstep(.3,.98,uDissolve));
        gl_FragColor=vec4(mix(uRing,uPortal,pulse),light);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const trim = new T.Mesh(trimGeometry,trimMaterial);
  trim.rotation.x=-Math.PI/2;
  trim.position.y=-1.573;
  root.add(trim);
  let speed = .8, last = 0, count = 900;
  return {
    homeOffset: new T.Vector3(.65, .65, 5.65),
    groundY: -1.615,
    set(values: Values) {
      if ("radius" in values) uniforms.uRadius.value = clamp(values.radius, uniforms.uRadius.value, .65, 1.55);
      if ("twirl" in values) uniforms.uTwirl.value = clamp(values.twirl, uniforms.uTwirl.value, 0, 10);
      if ("depth" in values) uniforms.uDepth.value = clamp(values.depth, uniforms.uDepth.value, 0, 2.5);
      if ("refraction" in values) refraction = clamp(values.refraction, refraction, 0, 2);
      if ("speed" in values) speed = clamp(values.speed, speed, 0, 2);
      if ("inflow" in values) uniforms.uInflow.value = clamp(values.inflow, uniforms.uInflow.value, 0, 2);
      if ("dissolve" in values) uniforms.uDissolve.value = clamp(values.dissolve, uniforms.uDissolve.value, 0, 1);
      if ("sparks" in values) {
        count = Math.round(clamp(values.sparks, count, 0, maxCount));
        particles.setDrawRange(0, count);
      }
      for (const [key, uniform] of [["ringColor", uniforms.uRing], ["portalColor", uniforms.uPortal]] as const)
        if (typeof values[key] === "string" && /^#[\da-f]{6}$/i.test(values[key] as string)) uniform.value.set(values[key] as string);
    },
    update(time: number, delta?: number) {
      const dt = Number.isFinite(delta) ? delta! : time - last;
      const seek = time < last || (last === 0 && dt === 0);
      const step = (seek ? time : Math.max(0, dt)) * speed;
      uniforms.uTime.value = (seek ? 0 : uniforms.uTime.value) + step;
      uniforms.uDistanceIn.value = (seek ? 0 : uniforms.uDistanceIn.value) + step * uniforms.uInflow.value;
      last = time;
    },
    metrics() {
      return lang === "zh" ? "星尘与火花 " + count + " · 极坐标扭曲" : count + " dust and spark particles · polar distortion";
    },
    dispose() {
      scene.remove(root);
      backdrop?.dispose(); resolve?.dispose();
      plane.dispose(); material.dispose(); particles.dispose(); sparkMat.dispose();
      funnelGeometry.dispose(); funnelMaterial.dispose();
      seamGeometry.dispose(); seamMaterial.dispose();
      trimGeometry.dispose(); trimMaterial.dispose();
      spillGeometry.dispose(); spillMaterial.dispose();
      baseGeo.dispose(); baseMat.dispose();
    },
  };
}
