import * as T from "three";

const vertexShader = /* glsl */ `
  varying vec2 screenUV;
  void main() { screenUV = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;
const exposureFragment = /* glsl */ `
  uniform sampler2D source, history;
  uniform float blend;
  uniform bool initialized;
  void main() {
    float total = 0., mass = 0.;
    // Stratified, center-weighted geometric mean of scene-linear luminance.
    for (int y=0; y<12; ++y) for (int x=0; x<12; ++x) {
      vec2 p = (vec2(float(x),float(y)) + .5) / 12.;
      vec3 c = texture2D(source,p).rgb;
      float lum = dot(c, vec3(.2126,.7152,.0722));
      if (!(lum >= 0.) || isinf(lum)) continue;
      float weight = 1. - dot(p-.5,p-.5);
      total += log2(clamp(lum, .00098, 1024.)) * weight;
      mass += weight;
    }
    float targetEV = clamp(log2(.18) - total / max(mass, .001), -4., 4.);
    float previousEV = texture2D(history,vec2(.5)).r * 8. - 4.;
    float adaptedEV = initialized ? mix(previousEV, targetEV, blend) : targetEV;
    gl_FragColor = vec4((adaptedEV + 4.) / 8., 0., 0., 1.);
  }
`;
const visibilityFragment = /* glsl */ `
  uniform sampler2D source, sourceDepth;
  uniform vec2 lightUV, radiusUV;
  uniform float frontDepth;
  void main() {
    vec3 light = vec3(0.);
    // A low-discrepancy disk avoids visible steps as the sun clears a roof.
    vec2 direction = vec2(1.,0.);
    for (int i=0; i<48; ++i) {
      float r = sqrt((float(i)+.5)/48.);
      direction = mat2(-.737369,.67549,-.67549,-.737369)*direction;
      vec2 p = lightUV + direction*r*radiusUV*.96;
      if (any(lessThan(p,vec2(0.))) || any(greaterThan(p,vec2(1.)))) continue;
      if (texture2D(sourceDepth,p).r + .000015 < frontDepth) continue;
      vec3 c = texture2D(source,p).rgb;
      float peak = max(c.r,max(c.g,c.b));
      if (!(peak > .65) || isinf(peak)) continue;
      light += c * min(peak - .65, 6.) / peak;
    }
    gl_FragColor = vec4(light / 48., 1.);
  }
`;
export const opticsResolveGLSL = /* glsl */ `
  uniform bool useAutoExposure;
  uniform sampler2D adaptedExposure, flareRadiance;
  uniform vec2 projectedLight;
  uniform float flareAmount;

  float studioAutoExposure() {
    return useAutoExposure ? exp2(texture2D(adaptedExposure,vec2(.5)).r * 8. - 4.) : 1.;
  }
  float aperture(vec2 v) {
    vec2 u = abs(v);
    return max(u.x, .5*u.x + .8660254*u.y);
  }
  vec3 studioLensFlare(vec2 p, float aspect) {
    if (flareAmount <= 0.) return vec3(0.);
    vec3 light = texture2D(flareRadiance,vec2(.5)).rgb;
    vec2 scale=vec2(aspect,1.);
    vec2 axis=(projectedLight-.5)*scale, q=(p-.5)*scale;
    vec2 sun=q-axis;
    float radius=length(sun);
    // Radiance and occlusion modulate the entire lens train, including streaks.
    float energy=dot(light,vec3(.2126,.7152,.0722));
    vec3 rays = light*(.165*exp(-radius*12.) + .029*exp(-radius*3.8));
    float streak=exp(-abs(sun.y)*255.)*exp(-abs(sun.x)*3.7);
    float star=min(abs(sun.y),abs(.8660254*abs(sun.x)-.5*abs(sun.y)));
    rays+=light*(.36*streak+.33*exp(-star*290.-radius*11.));
    vec2 a=q+.64*axis, b=q+1.32*axis, c=q-.30*axis;
    float iris=aperture(a);
    float g1=(1.-smoothstep(.047,.055,iris))*(.08+iris*1.4);
    float g2=1.-smoothstep(.014,.021,length(b));
    float ring=exp(-220.*abs(length(b)-.062));
    float g3=exp(-90.*length(c));
    vec3 ghosts=(g1+.054*exp(-430.*abs(iris-.052)))*vec3(.15,.68,1.);
    ghosts+=g2*.42*vec3(.99,.42,.13)+g3*.36*vec3(.34,1.,.67);
    ghosts+=ring*.13*vec3(1.,.43,.11)+exp(-300.*abs(length(b)-.068))*.072*vec3(.06,.5,1.);
    float violet=aperture(q+.91*axis);
    ghosts+=vec3(.043,.014,.098)*(.4+7.*violet)*(1.-smoothstep(.058,.085,violet));
    ghosts+=vec3(.055,.31,.36)*(1.-smoothstep(.006,.01,aperture(q-.46*axis)));
    return flareAmount*(rays + .84*energy*ghosts*smoothstep(.01,.17,length(axis)));
  }
`;

type Pass = (material: T.ShaderMaterial, target: T.WebGLRenderTarget) => void;

export function createStudioOptics(type: T.TextureDataType) {
  const onePixel = () => new T.WebGLRenderTarget(1, 1, {
    type, depthBuffer:false, minFilter:T.NearestFilter, magFilter:T.NearestFilter,
  });
  const meter = [onePixel(), onePixel()], visibility = onePixel();
  const meterUniforms = {
    source: {value: null as T.Texture | null}, history: {value:meter[0].texture},
    initialized: {value:false}, blend: {value:1},
  };
  const visibleUniforms = {
    source: {value:null as T.Texture | null}, sourceDepth: {value:null as T.DepthTexture | null},
    lightUV: {value:new T.Vector2()}, radiusUV: {value:new T.Vector2()}, frontDepth: {value:0},
  };
  const material = (fragmentShader: string, uniforms: Record<string,T.IUniform>) =>
    new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false});
  const meterPass = material(exposureFragment, meterUniforms);
  const visibilityPass = material(visibilityFragment, visibleUniforms);
  const uniforms = {
    useAutoExposure: {value:false}, adaptedExposure: {value:meter[0].texture},
    flareRadiance: {value:visibility.texture}, projectedLight: visibleUniforms.lightUV, flareAmount: {value:0},
  };
  let speed = 1.5, activeMeter = 0, previousTime: number | undefined, flare = 0;
  const view = new T.Vector3(), worldScale = new T.Vector3(), projected = new T.Vector3();
  return {
    uniforms,
    exposureControls: {
      autoExposure: {initial:0, apply(value: number) { uniforms.useAutoExposure.value = !!value; previousTime = undefined; }},
      adaptationSpeed: {initial:1.5, apply(value: number) { speed = value; }},
    },
    flareControl: {initial:0, apply(value: number) { flare = value; }},
    update(color:T.Texture, depth:T.DepthTexture, time:number, camera:T.PerspectiveCamera, emitter:T.Object3D | undefined, pass:Pass) {
      if (uniforms.useAutoExposure.value && time !== previousTime) {
        const dt = previousTime === undefined ? 0 : time - previousTime;
        meterUniforms.source.value = color;
        meterUniforms.history.value = meter[activeMeter].texture;
        meterUniforms.initialized.value = previousTime !== undefined && dt >= 0;
        meterUniforms.blend.value = 1. - Math.exp(-speed * Math.max(0, dt));
        activeMeter = 1 - activeMeter;
        pass(meterPass,meter[activeMeter]);
        uniforms.adaptedExposure.value = meter[activeMeter].texture;
        previousTime = time;
      }
      uniforms.flareAmount.value = 0;
      if (!flare || !emitter) return;
      for (let object:T.Object3D | null=emitter; object; object=object.parent) if (!object.visible) return;
      emitter.getWorldPosition(view).applyMatrix4(camera.matrixWorldInverse);
      if (-view.z <= camera.near || -view.z >= camera.far) return;
      projected.copy(view).applyMatrix4(camera.projectionMatrix);
      if (Math.abs(projected.x)>=1. || Math.abs(projected.y)>=1.) return;
      const edge = 1 - Math.max(Math.abs(projected.x), Math.abs(projected.y));
      const scale = emitter.getWorldScale(worldScale);
      const radius = (emitter.userData.flareRadius ?? .08) * Math.max(scale.x,scale.y,scale.z);
      const projectedRadius = .5 * camera.projectionMatrix.elements[5] * radius / Math.max(-view.z,camera.near);
      visibleUniforms.lightUV.value.set(.5 + .5*projected.x, .5 + .5*projected.y);
      visibleUniforms.radiusUV.value.set(projectedRadius / camera.aspect, projectedRadius);
      projected.copy(view);
      projected.z = Math.min(-camera.near,view.z + radius*1.1);
      visibleUniforms.frontDepth.value = .5+.5*projected.applyMatrix4(camera.projectionMatrix).z;
      visibleUniforms.source.value = color;
      visibleUniforms.sourceDepth.value = depth;
      pass(visibilityPass,visibility);
      uniforms.flareAmount.value = flare * Math.min(1, 24 * edge);
    },
    dispose() {
      for (const target of meter) target.dispose();
      visibility.dispose();
      meterPass.dispose(); visibilityPass.dispose();
    },
  };
}
