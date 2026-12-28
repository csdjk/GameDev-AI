import * as T from "three";
import { layerGLSL, type LayerValues } from "./pool-layers";

// Pool coordinates follow the imported shader (positive Z reflected from Three).
// A travelling component returns the two horizontal partials and the height.
export const waveGLSL = /* glsl */ `
uniform highp vec4 pBasin; // span, surface Y, depth
uniform highp vec3 pSun;
vec3 poolWave(vec2 x, vec2 k, float a, float t) {
  float phase = dot(x,k) + t;
  return a * vec3(k * cos(phase), sin(phase));
}
vec3 poolWind(vec2 x, float time) {
  float t = time * pSpeed;
  vec2 q = x / pSize;
  // Only broad swells move the mesh. The two original scrolling normal samples
  // supply the fine structure of reflections and refraction.
  vec3 h = poolWave(q,vec2(.77,.56),.008,-1.1*t)
         + poolWave(q,vec2(-1.15,1.4),.004,1.35*t);
  return h * pSwell * pAmp * vec3(1./pSize,1./pSize,1.);
}
vec2 sunSlope(vec3 n) {
  vec3 r = refract(-pSun,n,1./pIndex);
  return r.xz / max(.23,-r.y);
}
`;

export const receiverGLSL = /* glsl */ `
uniform highp sampler2D pFlux;
uniform highp sampler2DShadow bedDepth, bedContact;
float occlusion(highp sampler2DShadow map,vec2 uv,float z,float radius) {
  vec2 d = vec2(radius,0.)/pBasin.xy;
  vec2 e = vec2(0.,radius)/pBasin.xy;
  return 1.-.25*(texture(map,vec3(uv+d,z))+texture(map,vec3(uv-d,z))
                +texture(map,vec3(uv+e,z))+texture(map,vec3(uv-e,z)));
}
uniform vec4 poolSphere;
uniform vec3 poolCubeCenter, poolCubeHalfSize;
float beam(vec3 p) {
  vec2 source = p.xz - (pBasin.z-p.y)*sunSlope(vec3(0.,1.,0.));
  vec2 st = source / pBasin.xy + .5;
  vec2 edge = min(st,1.-st)*pBasin.xy;
  return smoothstep(-.12,.13,min(edge.x,edge.y));
}
float flux(vec2 st, float depth, float footprintSq) {
  // The two channels store the same bundle of rays at two different depths.
  // A shallow step intercepts the light before it reaches the floor's focus.
  float blend = smoothstep(.5,1.,depth);
  // Filter folded rays before thresholding. Combine the projected pixel and
  // artist-defined blur in quadrature, accounting for the width of the taps.
  float radius = sqrt(.42*footprintSq + exp2(2.*(pFocusBlur+.2)));
  float lod = log2(radius);
  vec2 d = .74*radius/vec2(textureSize(pFlux,0));
  vec2 center = textureLod(pFlux,st,lod).rg;
  vec2 diag = vec2(d.x,-d.y);
  vec2 ring = (textureLod(pFlux,st+d,lod).rg + textureLod(pFlux,st-d,lod).rg
             + textureLod(pFlux,st+diag,lod).rg + textureLod(pFlux,st-diag,lod).rg)*.25;
  vec2 weights = 8.*vec2(blend,1.-blend);
  float f = dot(mix(center,ring,.76),weights);
  float cutoff = mix(3.4,1.,pFocusDensity);
  float bright = max(f-1.,0.) * smoothstep(cutoff-.95,cutoff+.95,f);
  float fine = dot(mix(center,ring,.32),weights);
  float core = pFilament * pCore * max(0.,fine-cutoff);
  return pFocusGain * smoothstep(.02,.55,depth) *
    (bright/(1.+.21*bright) + core/(1.+.29*core) + .39*min(f-1.,0.));
}
float shadowAt(vec3 p) {
  vec2 s = -sunSlope(vec3(0.,1.,0.));
  vec3 ray = normalize(vec3(s.x,1.,s.y));
  vec3 toBall = poolSphere.xyz - p;
  float dist = length(toBall - ray * max(0.,dot(toBall,ray))) - poolSphere.w;
  vec3 toBox = poolCubeCenter - p;
  vec2 d = abs(toBox.xz-ray.xz*max(0.,toBox.y/ray.y)) - poolCubeHalfSize.xz
         - abs(ray.xz)*poolCubeHalfSize.y;
  float sdf = min(dist, length(max(d,vec2(0.)))+min(max(d.x,d.y),0.));
  return smoothstep(-.07,.16,sdf);
}
`;

// Analytic gradients of radial kernels on a triangular lattice. Sample in world
// space, independent of the view's normal map, so only touch waves are shared.
const focusGLSL = /* glsl */ `
vec2 kernelSlope(vec2 cell, vec2 d) {
  vec3 h = fract(cell.xyx * vec3(.1031,.1030,.0973));
  h += dot(h,h.yzx+33.33);
  float angle = 6.2831853 * fract((h.x+h.y)*h.z);
  vec2 g = vec2(cos(angle),sin(angle));
  float w = max(.5-dot(d,d),0.);
  return w*w*w * (w*g-8.*dot(g,d)*d);
}
vec2 noiseSlope(vec2 q) {
  const float skew = .3660254, unskew = .21132487;
  vec2 i = floor(q + (q.x+q.y)*skew);
  vec2 d = q-i+(i.x+i.y)*unskew;
  vec2 side = d.x > d.y ? vec2(1.,0.) : vec2(0.,1.);
  return 70. * (kernelSlope(i,d) + kernelSlope(i+side,d-side+unskew)
              + kernelSlope(i+1.,d-1.+2.*unskew));
}
vec2 focusSlope(vec2 world, float time) {
  float t = time*pFocusSpeed;
  vec2 q = world / pFocusScale;
  // A slower current bends and stretches whole patches of light.
  q += .1 * pFlow * noiseSlope(q*.32 + vec2(2.7-.06*t,5.8+.035*t));
  mat2 turn = mat2(.8,.6,-.6,.8);
  vec2 a = noiseSlope(q + vec2(.16,-.09)*t);
  vec2 bend = noiseSlope(q*.79 + vec2(4.1+.1*t,7.8-.13*t));
  vec2 b = noiseSlope(turn*q*1.43 + vec2(8.7+.08*t,2.1+.21*t) + .047*pFlow*bend);
  // Compensate for the spacing of the rays when changing pattern size.
  return min(pFocusScale,2.7) * (.063*a + .026*(b*turn) + .011*bend);
}
`;

// Forward-project a grid through the light field. Store irradiance
// in a plane perpendicular to Y, sheared along the unperturbed ray. The inverse
// area ratio recovers local focusing. Additive blending also covers folded rays.
export function poolSun(scene: T.Scene, material: T.RawShaderMaterial,
  layers: LayerValues, field: string, bed: T.Scene) {
  const coarse = matchMedia("(pointer:coarse)").matches;
  const shadowSize = coarse ? 384 : 768;
  const size = coarse ? 768 : 1536;
  const target = new T.WebGLRenderTarget(size, size, {
    depthBuffer: false, format: T.RGFormat, type: T.UnsignedByteType, generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter,
  });
  target.texture.name = "Pool incident irradiance";
  // One projected depth map for sunlight and one vertical map for contact.
  // Only the submerged props participate. Moving the camera or tapping the
  // surface does not invalidate either map.
  function depthMap() {
    const depthTexture = new T.DepthTexture(shadowSize,shadowSize);
    depthTexture.compareFunction = T.LessEqualCompare;
    depthTexture.minFilter = depthTexture.magFilter = T.LinearFilter;
    return new T.WebGLRenderTarget(shadowSize,shadowSize,{depthTexture,format:T.RedFormat});
  }
  const shadow = depthMap(), contact = depthMap();
  const u = material.uniforms;
  const shared = {
    ...layers, pBasin: u.pBasin, pSun: { value: new T.Vector3() }, pFlux: { value: target.texture },
    poolSphere: u.poolSphere, poolCubeCenter: u.poolCubeCenter, poolCubeHalfSize: u.poolCubeHalfSize,
    poolAbsorption: u.poolAbsorption,
    bedDepth: {value:shadow.depthTexture}, bedContact: {value:contact.depthTexture},
  };
  Object.assign(u, { pSun: shared.pSun, pFlux: shared.pFlux });
  const vertical = { value: 0 };
  const depthPass = new T.ShaderMaterial({
    uniforms: { ...u, vertical }, side:T.DoubleSide, colorWrite:false,
    vertexShader:layerGLSL + waveGLSL + `
      uniform float vertical;
      void main() {
        vec3 pt = (modelMatrix*vec4(position,1.)).xyz*vec3(1.,1.,-1.);
        float depth = pBasin.z-pt.y;
        vec2 xy = pt.xz - (1.-vertical)*depth*sunSlope(vec3(0.,1.,0.));
        gl_Position=vec4(2.*xy/pBasin.xy,2.*depth/pBasin.w-1.,1.);
      }`,
    fragmentShader:"void main(){gl_FragColor=vec4(1.);}",
  });
  const pass = new T.ShaderMaterial({
    uniforms: u, side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending,
    depthWrite: false, depthTest: false,
    vertexShader: layerGLSL + waveGLSL + focusGLSL + `
      uniform float contactTime, _RingPower;
      ` + field + `
      varying vec2 original;
      flat varying vec2 channel;
      void main() {
        original = vec2(.5)-uv;
        channel = gl_InstanceID == 0 ? vec2(1.,0.) : vec2(0.,1.);
        vec3 touch = contactField(uv,contactTime) * pTouch * clamp(_RingPower,0.,2.);
        vec2 slope = focusSlope(original*pBasin.xy,contactTime) + clamp(touch.xy*.34,vec2(-.35),vec2(.35));
        vec2 ray = sunSlope(normalize(vec3(-slope.x,1.,-slope.y)));
        float lift = .024*clamp(touch.z,-1.5,1.5);
        float depth = pBasin.w*(1.-.5*channel.y);
        vec2 shift = ray*(depth+lift) - sunSlope(vec3(0.,1.,0.))*depth;
        gl_Position = vec4(2.*(original+shift/pBasin.xy),0.,1.);
      }`,
    fragmentShader: `
      varying vec2 original;
      flat varying vec2 channel;
      void main() {
        vec2 a = dFdx(original), b = dFdy(original);
        float density = abs(a.x*b.y-a.y*b.x)*${size * size}.;
        gl_FragColor = vec4(channel*min(density*.125,.91),0.,1.);
      }`,
  });
  // The projected area changes much faster than the surface height. Subdivide
  // only the UV sheet that casts light, leaving the interactive mesh untouched.
  const segments = coarse ? 224 : 416;
  const sheet = new T.InstancedMesh(new T.PlaneGeometry(1,1,segments,segments), pass, 2);
  sheet.frustumCulled = false;
  const camera = new T.Camera();
  const receivers = new Map<T.MeshStandardMaterial, () => void>();
  scene.traverse(object => {
    if (!(object instanceof T.Mesh) || !(object.material instanceof T.MeshStandardMaterial)) return;
    const prop = object.name === "Cube" || object.name === "Sphere";
    if (!prop && !object.userData.poolBed && !/^Pool (tiled floor|inner )/.test(object.name)) return;
    const mat: T.MeshStandardMaterial = object.material;
    if (receivers.has(mat)) return;
    const before = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => "pool-light-" + prop;
    mat.onBeforeCompile = function(shader, renderer) {
      before.call(this, shader, renderer);
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = "varying vec3 poolPoint;\n" + shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n poolPoint=(modelMatrix*vec4(transformed,1.)).xyz*vec3(1.,1.,-1.);");
      shader.fragmentShader = layerGLSL + waveGLSL + receiverGLSL +
        "uniform float poolAbsorption; varying vec3 poolPoint;\n" + shader.fragmentShader
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          float depth = pBasin.z - poolPoint.y;
          float wet = pWet * (1.-smoothstep(0.,pWetWidth,abs(depth)));
          roughnessFactor *= 1.-.62*wet;
          diffuseColor.rgb *= 1.-.19*wet;`)
        .replace("#include <opaque_fragment>", `
          vec2 dir = sunSlope(vec3(0.,1.,0.));
          vec2 lightUV = (poolPoint.xz-depth*dir)/pBasin.xy+.5;
          vec2 texel = lightUV*vec2(textureSize(pFlux,0));
          vec2 dx = dFdx(texel), dy = dFdy(texel);
          float footprintSq = max(dot(dx,dx),dot(dy,dy));
          if (depth > 0.) {
            float lit = beam(poolPoint);
            float visible = ${prop ? "1." : "shadowAt(poolPoint)"};
            float blocker = 0., ao = 0.;
            if (pCast > 0.) {
              blocker = pCastGain*occlusion(bedDepth,lightUV,(depth-.038)/pBasin.w,.019);
            }
            if (pContactShade > 0. && depth > pBasin.w-.04) {
              vec2 st = poolPoint.xz/pBasin.xy+.5;
              ao = pContactGain*occlusion(bedContact,st,(depth-.05)/pBasin.w,.055);
            }
            float shade = pShadow*pShade*(1.-lit*visible);
            float focus = pFocus > 0. ? flux(lightUV,depth/pBasin.w,footprintSq)*lit*visible*(1.-blocker) : 0.;
            float path = depth*length(vec3(dir,1.));
            vec3 trans = exp(-vec3(.44,.115,.06)*poolAbsorption*pAbsorb*path);
            vec3 wn = inverseTransformDirection(normal,viewMatrix)*vec3(1.,1.,-1.);
            float nl = max(0.,dot(wn,normalize(vec3(-dir.x,1.,-dir.y))));
            vec3 sun = diffuseColor.rgb * nl * trans;
            outgoingLight *= (1.-shade)*mix(vec3(1.),trans,pLighting*.5);
            outgoingLight += sun * pLighting * lit * visible * .39*pPower;
            outgoingLight *= (1.-blocker)*(1.-ao);
            outgoingLight = max(vec3(0.),outgoingLight + sun * .8 * focus*(1.-ao));
            if (pView == 2.) outgoingLight = vec3(.04+.52*max(0.,focus));
          }
          #include <opaque_fragment>`);
    };
    mat.needsUpdate = true;
    receivers.set(mat, () => { mat.onBeforeCompile = before; mat.customProgramCacheKey = key; mat.needsUpdate = true; });
  });
  const clear = new T.Color();
  const lastSun = new T.Vector3();
  let lastIndex = -1, shadowDirty = true, contactDirty = true;
  return {
    render(renderer: T.WebGLRenderer, bedChanged: boolean) {
      const phi = T.MathUtils.degToRad(layers.pAngle.value);
      const elev = T.MathUtils.degToRad(layers.pAltitude.value);
      shared.pSun.value.set(Math.cos(phi)*Math.cos(elev), Math.sin(elev), Math.sin(phi)*Math.cos(elev));
      shadowDirty ||= bedChanged || !lastSun.equals(shared.pSun.value) || lastIndex !== layers.pIndex.value;
      contactDirty ||= bedChanged;
      const needsFlux = layers.pFocus.value || layers.pRays.value;
      if (!needsFlux && !(shadowDirty && layers.pCast.value) && !(contactDirty && layers.pContactShade.value)) return;
      const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const auto = renderer.autoClear, xr = renderer.xr.enabled, alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      try {
        renderer.xr.enabled = false;
        renderer.autoClear = false;
        if (needsFlux) {
          renderer.setRenderTarget(target);
          renderer.setClearColor(0, 0);
          renderer.clear(true,false,false);
          renderer.render(sheet,camera);
        }
        bed.overrideMaterial = depthPass;
        if (shadowDirty && layers.pCast.value) {
          vertical.value = 0;
          renderer.setRenderTarget(shadow);
          renderer.clear(false,true,false);
          renderer.render(bed,camera);
          lastSun.copy(shared.pSun.value);
          lastIndex = layers.pIndex.value;
          shadowDirty = false;
        }
        if (contactDirty && layers.pContactShade.value) {
          vertical.value = 1;
          renderer.setRenderTarget(contact);
          renderer.clear(false,true,false);
          renderer.render(bed,camera);
          contactDirty = false;
        }
      } finally {
        bed.overrideMaterial = null;
        renderer.setRenderTarget(previous,face,mip);
        renderer.setClearColor(clear,alpha);
        renderer.autoClear = auto;
        renderer.xr.enabled = xr;
      }
    },
    dispose() {
      for (const restore of receivers.values()) restore();
      pass.dispose(); target.dispose(); sheet.geometry.dispose(); sheet.dispose();
      depthPass.dispose(); shadow.dispose(); contact.dispose();
      delete u.pSun;
      delete u.pFlux;
    },
  };
}
