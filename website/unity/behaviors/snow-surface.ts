import * as T from "three";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";
import type { UnityMaterial } from "../../unity-assets/types";

// Sample the same wind deposits under the walker and in the surface shader.
// A static height field keeps the snow anchored while the fine grid follows us.
function windDeposits() {
  const size = 512, field = new Uint8Array(size * size);
  const noise = new ImprovedNoise();
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + .5) / size, z = (j + .5) / size;
      const bank = noise.noise(6 * x, 7 * z, .53);
      const fold = noise.noise(10 * x, 19 * z + 5 * x + 1.8 * bank, 3.2);
      const ripple = noise.noise(24 * x, 46 * z + 17 * x + 2 * fold, 8.4);
      field[j * size + i] = Math.round(255 * T.MathUtils.clamp(.5 + .52 * bank + .27 * fold + .07 * ripple, 0, 1));
    }
  }
  const tex = new T.DataTexture(field, size, size, T.RedFormat);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// The walkable clearing ends four units before the texture border.
export function snowHeightAt(ground: T.ShaderMaterial, x: number, z: number) {
  const {data, width} = ground.uniforms.deposits.value.image as {data: Uint8Array; width: number};
  const u = (.5 - x / 50) * width - .5, v = (.5 + z / 50) * width - .5;
  const i = Math.floor(u), j = Math.floor(v), k = j * width + i;
  const a = T.MathUtils.lerp(data[k], data[k+1], u-i);
  const b = T.MathUtils.lerp(data[k+width], data[k+width+1], u-i);
  const amount = ground.uniforms._Displacement.value;
  const depth = .005 + .72 * (1 - Math.exp(-14 * amount)) + .10 * Math.log1p(amount);
  return depth * (.5 + T.MathUtils.lerp(a,b,v-j) / 255);
}

// Distance to each swept segment in world space. The centre collapses
// between the legs, with extra compression under each weight-bearing foot.
export const sweepHelpers = `
  float clump(vec2 uv) {
    return texture2D(drift, 1. - abs(mod(uv, 2.) - 1.)).r - .5;
  }
  float pressure(vec2 p, vec3 a, vec3 b, float radius, float rough) {
    vec2 axis = b.xz - a.xz;
    float t = clamp(dot(p - a.xz, axis) / max(dot(axis,axis), .000001), 0., 1.);
    vec3 q = mix(a,b,t);
    float d = length(p - q.xz) + rough;
    return q.y * (1. - smoothstep(.05, radius, d));
  }
`;

export const sweepSnow = `
  vec2 p = (uv - .5) * vec2(-50.,50.);
  // Break up the edges with fixed patches of loose snow. Repeated
  // passes through a crossing must sample the same grains.
  float clumps = clump(uv * 11.);
  float grain = clump(uv * 39.);
  float rough = .29 * clumps + .13 * grain;
  float base = pressure(p, startPath, endPath, .63, rough);
  float l = pressure(p, startLeft, endLeft, .39, rough);
  float r = pressure(p, startRight, endRight, .39, rough);
  // A long running stride can land ahead of the previous swept strip.
  // Slump loose snow into the gap only on the side carrying weight.
  float slump = max(pressure(p, endPath, endLeft, .42, rough) * endLeft.y,
                    pressure(p, endPath, endRight, .42, rough) * endRight.y);
  float press = max(max(base,.84 * slump), max(l,r));
  return vec3(press * (1. + .30 * grain + .18 * clumps), 0., 0.);
`;

// The exported FloorShader stripped _SnowTex and subtracts a whole world
// unit for a full mask. Keep its material bindings and the studio output
// transform, but limit compaction to the available depth in this study.
const relief = `
  uniform highp sampler2D _MaskTex, _SnowTex, deposits;
  uniform float _Displacement;
  uniform vec3 walker, leftSole, rightSole;
  float bootContact(vec2 world) {
    float feet = min(length(world-leftSole.xz)+leftSole.y, length(world-rightSole.xz)+rightSole.y);
    return walker.y * (1. - smoothstep(.19,.41,feet));
  }
  float thickness(vec2 uv) {
    // Same depth curve as snowHeightAt, including the thin base at zero.
    float depth = .005 + .72 * (1. - exp(-14. * _Displacement)) + .10 * log(1. + _Displacement);
    return depth * (.5 + textureLod(deposits, uv, 0.).r);
  }
  float profile(float press) {
    float lip = smoothstep(0., .12, press) * (1. - smoothstep(.12, .4, press));
    return .15 * lip - .65 * smoothstep(.16, .98, press) - .24 * press;
  }
`;

const vertex = `
  precision highp float;
  in vec3 position, normal;
  uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
  #define varying out
  #define USE_SHADOWMAP
  #include <shadowmap_pars_vertex>
  out vec2 st;
  out vec3 eye;
  ${relief}
  void main() {
    // 330 intervals across the source plane. Snap the dense patch to a
    // fixed world lattice so the track don't swim under motion.
    vec2 anchor = clamp(round(walker.xz * 25.) / 25., -18.4, 18.4);
    vec2 grid = position.xz / 5.;
    vec2 outer = max((abs(grid) - .72) / .28, 0.);
    vec2 world = anchor + grid * 6.6 + outer * outer * outer * (sign(grid) * 18.4 - anchor);
    st = .5 + world / vec2(-50.,50.);
    vec2 edge = min(st, 1. - st) * 50.;
    float depth = thickness(st);
    // Loose snow presses against the boot until it lifts, revealing the
    // compacted floor of the trail. Keep the persistent mask untouched.
    float impression = profile(textureLod(_MaskTex, st, 0.).r);
    depth += min(.2, depth * .76) * impression * (1. - .84 * bootContact(world));
    depth *= smoothstep(0., 1.2, min(edge.x,edge.y));
    vec4 displaced = vec4(vec3(world.x / 5., position.y, world.y / 5.) + normal * depth, 1.);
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
  uniform sampler2D canopy;
  out vec4 SV_Target0;
  ${relief}
  void main() {
    vec2 p = st * 5.;
    float press = texture(_MaskTex, st).r;
    vec2 world = (st - .5) * vec2(-50.,50.);
    float contact = bootContact(world);
    float packedSnow = smoothstep(.19,.9,press) * (1. - .84 * contact);
    vec3 snow = texture(_SnowTex, p * .83).rgb;
    vec3 crust = texture(_FloorTex, mat2(.8,.6,-.6,.8)*p*1.28).rgb;
    vec2 dust = mat2(.6,-.8,.8,.6) * p * 2.7;
    float powder = texture(_SnowTex, dust).r;
    float depth = thickness(st);
    // Filter the broad drifts and the finer boot edges at their own
    // physical scales. Screen-space derivatives quantize on shallow hills.
    vec2 span = vec2(.12 / 50., 0.);
    vec2 slope = vec2(thickness(st - span.xy) - thickness(st + span.xy),
                      thickness(st + span.yx) - thickness(st - span.yx)) / .24;
    vec2 texel = 1. / vec2(textureSize(_MaskTex, 0));
    vec2 gap = vec2(1.45,1.8) * texel;
    float left = profile(texture(_MaskTex, st - vec2(gap.x,0.)).r);
    float right = profile(texture(_MaskTex, st + vec2(gap.x,0.)).r);
    float back = profile(texture(_MaskTex, st - vec2(0.,gap.y)).r);
    float front = profile(texture(_MaskTex, st + vec2(0.,gap.y)).r);
    slope += min(.2, depth * .76) * (1. - .84 * contact) * vec2(left - right, front - back) / (2. * gap * 50.);
    vec2 flecks = vec2(texture(_SnowTex, dust + vec2(.004,0.)).r,
                       texture(_SnowTex, dust + vec2(0.,.004)).r) - powder;
    vec3 n = normalize(vec3(-slope.x, 1., -slope.y) + .78 * vec3(flecks.x,0.,flecks.y));
    vec3 light = normalize(_WorldSpaceLightPos0.xyz * vec3(1.,.44,-1.));
    vec3 view = normalize(eye * mat3(viewMatrix));
    float diffuse = smoothstep(.18, .65, dot(n,light));
    float sheen = pow(1. - clamp(dot(n,view),0.,1.), 3.);
    vec3 sky = vec3(.54,.68,.88);
    vec3 sun = vec3(1.06,1.025,.96) * _LightColor0.rgb;
    vec3 fresh = _SnowColor.rgb * (.67 + .15 * snow + .1 * crust + .08 * powder);
    vec3 compact = mix(fresh * vec3(.90,.96,1.), _FloorColor.rgb * crust, .08 + .10 * smoothstep(.78,.98,press));
    // Cool skylight fills the recessed trail while loose grains along
    // the crest catch warm light and a faint, view-dependent sparkle.
    float cavity = clamp(.25 * (left+right+back+front) - profile(press), 0.,1.);
    float scatter = smoothstep(.0,.22,press) * (1. - packedSnow);
    vec3 irradiance = mix(sky,sun,mix(diffuse,.58,.47 * scatter) * (1. - .58 * packedSnow));
    vec3 color = mix(fresh,compact,packedSnow) * irradiance * (1. - .43 * cavity);
    vec3 grain = fract(floor(st.xyx * 5600.) * vec3(.1031,.1030,.0973));
    grain += dot(grain,grain.yzx + 33.33);
    vec2 tilt = fract((grain.xx + grain.yz) * grain.zy) - .5;
    vec3 facet = normalize(n + vec3(tilt.x,0.,tilt.y)*1.35);
    float glint = pow(max(0.,dot(normalize(view+light),facet)),360.);
    float nearField = 1. - smoothstep(6.,16.,length(eye));
    color += (1. - packedSnow) * (.06 * sheen + (diffuse * glint * .55 + tilt.x * .08) * nearField);
    float visibility = 1.;
    #if NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow sunShadow = directionalLightShadows[0];
      visibility = getShadow(directionalShadowMap[0], sunShadow.shadowMapSize,
        sunShadow.shadowIntensity, sunShadow.shadowBias, sunShadow.shadowRadius, vDirectionalShadowCoord[0]);
    #endif
    float shade = max(texture(canopy,st).r, max(.40 * contact, (1. - visibility) * walker.y));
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
  tessellation.value = 33;
  const deposits = windDeposits();
  material.uniforms.deposits = { value: deposits };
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
    for (const key of ["walker","leftSole","rightSole","canopy","deposits"]) delete material.uniforms[key];
    material.needsUpdate = true;
    map.dispose();
    deposits.dispose();
  };
}
