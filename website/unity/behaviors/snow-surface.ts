import * as T from "three";
import type { UnityMaterial } from "../../unity-assets/types";

// Inverse of the Unity plane's UV mapping. The projected ankle-to-ball
// vector supplies the local forward axis independently for each shoe.
export const bootStamp = `
  vec2 delta = (uv - .5) * vec2(-50., 50.) - center;
  vec2 p = vec2(dot(delta, vec2(axis.y, -axis.x)) * side, dot(delta, axis)) / radius;
  float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))));
  float arch = exp(-12. * (p.y + .24) * (p.y + .24));
  float width = .41 - .15 * arch;
  float toe = length(vec2(p.x - .08 * arch, max(abs(p.y - .31) - .31, 0.))) - width;
  float heel = length(max(abs(p - vec2(.015, -.635)) - vec2(.17,.14), 0.)) - .19;
  float d = min(toe, heel) + .045 * (noise - .5);
  float bars = abs(fract((p.y - .48 * abs(p.x)) * 4.25) - .5);
  float tread = smoothstep(.19, .40, bars) * (1. - smoothstep(.28,.42,abs(p.x)));
  tread = max(tread, .62 * (1.-smoothstep(.01,.052,abs(abs(p.x)-.236))));
  float press = 1. - smoothstep(-.09, .19, d);
  return vec3(press * (.94 - .18 * tread), 0., 0.);
`;

// The exported FloorShader stripped _SnowTex and subtracts a whole world
// unit for a full mask. Keep its material bindings and the studio output
// transform, but limit compaction to the available depth in this study.
const relief = `
  uniform highp sampler2D _MaskTex, _SnowTex;
  uniform float _Displacement;
  float thickness() {
    return .005 + .54 * (1. - exp(-10. * _Displacement)) + .14 * log(1. + _Displacement);
  }
  float profile(float press) {
    float lip = smoothstep(0., .18, press) * (1. - smoothstep(.18, .52, press));
    return 1. + .30 * lip - .90 * press;
  }
  float drift(vec2 uv) {
    vec2 p = uv * 5.;
    float swell = sin(3.1 * p.x + 2.2 * sin(p.y * 2.7));
    float phase = 9.5 * p.y + 2.6 * p.x + 1.7 * swell + .37 * sin(6. * p.x + 3. * p.y);
    float wind = sin(phase) + .34 * sin(phase * 1.9 + p.x);
    return 1. + .13 * swell + .30 * wind + .046 * sin(phase * 3.4 + 3. * p.x);
  }
`;

const vertex = `
  precision highp float;
  in vec3 position, normal;
  in vec2 uv;
  uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
  #define varying out
  #define USE_SHADOWMAP
  #include <shadowmap_pars_vertex>
  out vec2 st;
  out vec3 eye;
  ${relief}
  void main() {
    st = uv;
    vec2 edge = min(uv, 1. - uv) * 50.;
    float depth = thickness() * drift(uv) * profile(textureLod(_MaskTex, uv, 0.).r);
    depth *= smoothstep(0., 1.2, min(edge.x,edge.y));
    vec4 displaced = vec4(position + normal * depth, 1.);
    #if NUM_DIR_LIGHT_SHADOWS > 0
      vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * modelMatrix * displaced;
    #endif
    vec4 view = modelViewMatrix * displaced;
    eye = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragment = `
  precision highp float;
  precision highp sampler2DShadow;
  precision highp samplerCubeShadow;
  #define varying in
  #define USE_SHADOWMAP
  #define SHADOWMAP_TYPE_PCF
  #include <common>
  #include <shadowmap_pars_fragment>
  in vec2 st;
  in vec3 eye;
  uniform sampler2D _FloorTex;
  uniform vec4 _SnowColor, _FloorColor, _WorldSpaceLightPos0, _LightColor0;
  uniform mat4 viewMatrix;
  uniform vec3 walker, leftSole, rightSole;
  uniform sampler2D canopy;
  out vec4 SV_Target0;
  ${relief}
  void main() {
    vec2 p = st * 5.;
    float press = texture(_MaskTex, st).r;
    float packedSnow = smoothstep(.12,.92,press);
    vec3 snow = texture(_SnowTex, p).rgb;
    vec3 crust = texture(_FloorTex, p * 1.7).rgb;
    float powder = texture(_SnowTex, p * 4.3).r;
    float depth = thickness() * drift(st);
    float h = depth;
    // Reconstruct the slope of the continuous height field, including
    // tread grooves narrower than a triangle of the tessellated plane.
    h += .012 * (crust.r - .75) + .009 * (powder - .90);
    vec2 dx = dFdx(st) * vec2(-50.,50.), dy = dFdy(st) * vec2(-50.,50.);
    float det = dx.x * dy.y - dx.y * dy.x;
    vec2 slope = (dFdx(h) * vec2(dy.y,-dy.x) + dFdy(h) * vec2(-dx.y,dx.x))
      * sign(det) / max(abs(det), 1.e-9);
    vec2 texel = 1. / vec2(textureSize(_MaskTex, 0));
    vec2 gap = vec2(1.4,2.3) * texel;
    float left = profile(texture(_MaskTex, st - vec2(gap.x,0.)).r);
    float right = profile(texture(_MaskTex, st + vec2(gap.x,0.)).r);
    float back = profile(texture(_MaskTex, st - vec2(0.,gap.y)).r);
    float front = profile(texture(_MaskTex, st + vec2(0.,gap.y)).r);
    slope += depth * vec2(left - right, front - back) / (2. * gap * 50.);
    vec3 n = normalize(vec3(-slope.x, 1., -slope.y));
    vec3 light = normalize(_WorldSpaceLightPos0.xyz * vec3(1.,.23,1.));
    vec3 view = normalize(eye * mat3(viewMatrix));
    float diffuse = smoothstep(-.18, .60, dot(n,light));
    float sheen = pow(1. - max(0.,dot(n,view)), 4.);
    vec3 sky = vec3(.48,.64,.84);
    vec3 sun = vec3(1.06,1.04,1.) * _LightColor0.rgb;
    vec3 irradiance = mix(sky, sun, diffuse * (1. - .25 * smoothstep(.04,.28,press)));
    vec3 fresh = _SnowColor.rgb * (.48 + .38 * snow + .18 * crust);
    vec3 base = _FloorColor.rgb * crust;
    vec3 compact = mix(fresh * vec3(.76,.86,.99), base, .19 + .29 * smoothstep(.74,.98,press));
    vec3 color = mix(fresh, compact, packedSnow) * irradiance;
    vec3 facet = normalize(n + vec3(crust.r - .74, 0., powder - .91) * 3.);
    float glint = pow(max(0., dot(normalize(view + light), facet)), 128.);
    color += (1. - packedSnow) * (.08 * sheen + glint * .24);
    color *= 1. - .35 * max(0., .25 * (left+right+back+front) - profile(press));
    vec2 world = (st - .5) * vec2(-50.,50.);
    float feet = min(length(world-leftSole.xz)+leftSole.y, length(world-rightSole.xz)+rightSole.y);
    float contact = .50 * (1. - smoothstep(.04,.34,feet));
    float visibility = 1.;
    #if NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow sunShadow = directionalLightShadows[0];
      visibility = getShadow(directionalShadowMap[0], sunShadow.shadowMapSize,
        sunShadow.shadowIntensity, sunShadow.shadowBias, sunShadow.shadowRadius, vDirectionalShadowCoord[0]);
    #endif
    float shade = max(texture(canopy,st).r, max(contact,1. - visibility) * walker.y);
    color *= mix(vec3(1.),vec3(.34,.54,.79),shade);
    SV_Target0 = vec4(color, 1.);
  }
`;

export function prepareSnowSurface(material: T.ShaderMaterial, textures: Map<string, T.Texture>) {
  const source: UnityMaterial = material.userData.unity;
  const slot = source.textures.find(t => t.name === "_SnowTex");
  const snow = slot && textures.get(slot.id);
  if (!snow) throw new Error("Missing snow texture for FloorShader");
  const map = snow.clone();
  map.colorSpace = T.NoColorSpace;
  map.needsUpdate = true;
  const { vertexShader, fragmentShader, lights } = material;
  const lightUniforms = T.UniformsUtils.clone(T.UniformsLib.lights);
  Object.assign(material.uniforms, lightUniforms);
  material.lights = true;
  // Keep the raised rims visible at boot scale.
  const tessellation = material.uniforms._TessellationFactors;
  const segments = tessellation.value;
  tessellation.value = 17;
  material.uniforms._SnowTex = { value: map };
  material.uniforms.walker = { value: new T.Vector3() };
  material.uniforms.leftSole = { value: new T.Vector3() };
  material.uniforms.rightSole = { value: new T.Vector3() };
  material.uniforms.canopy = { value: null };
  material.vertexShader = vertex;
  material.fragmentShader = fragment;
  material.needsUpdate = true;
  return () => {
    tessellation.value = segments;
    material.vertexShader = vertexShader;
    material.fragmentShader = fragmentShader;
    material.lights = lights;
    for (const key of Object.keys(lightUniforms)) delete material.uniforms[key];
    delete material.uniforms._SnowTex;
    for (const key of ["walker","leftSole","rightSole","canopy"]) delete material.uniforms[key];
    material.needsUpdate = true;
    map.dispose();
  };
}
