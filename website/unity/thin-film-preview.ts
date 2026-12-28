import * as T from "three";
import type { UnityMaterial } from "../unity-assets/types";
import type { Program } from "./index-types";
import type { Edit } from "./material-inputs";
import { glazeFinishes } from "./glaze-finishes";
import { createSurfacePresets } from "../catalog/surface-presets";

// The archived materials retain their original presets.
// These values are applied to a single material on the interactive studio stage.
const settings: Record<string, Record<string, number>> = {
  SimpleFilmInterference: { _Distortion: 1.38, _Hue: .03, _Saturation: .40, _Brightness: .55, _Contrast: .46 },
  LaserMatcap: { _Blend: .91, _Distortion: 1.48, _Hue: .046, _Saturation: .71, _Brightness: .59, _Contrast: .54, _FresnelPower: 2.24 },
  LaserPBR: { _Metallic: .32, _Roughness: .43, _Distortion: 1.34, _Hue: .09, _Saturation: .68, _Brightness: .57, _FresnelPower: .30, _LaserBlend: .89, _FresnelAlpha: .96 },
  LaserPBRFilm: { _Metallic: .33, _Roughness: .38, _Tile: 3.55 },
  LaserPBR_Reflect: { _Metallic: .31, _Roughness: .37, _Distortion: 1.27, _LaserPower: .72, _Hue: .19, _Saturation: .55, _Brightness: .57 },
};
const tints: Record<string, Record<string, number[]>> = {
  LaserMatcap: { _MainColor: [.48, .56, .65, 1], _Specular: [.72, .81, .89, 1] },
  LaserPBR: { _DiffuseColor: [.28, .47, .53, 1] },
  LaserPBRFilm: { _DiffuseColor: [.33, .41, .57, 1], _ContrastMask1: [.88, .57, .68, 1], _MaskRgb: [.44, .98, 1, 1], _MainColor: [.54, .21, .63, 1] },
  LaserPBR_Reflect: { _DiffuseColor: [.48, .34, .29, 1] },
};

function glazeRamp(colors: string[]) {
  const stops = colors.map(hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)));
  const width = 256, bytes = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const u = (i + .5) * stops.length / width;
    const k = Math.floor(u), f = u - k;
    const next = stops[(k + 1) % stops.length];
    for (let c = 0; c < 3; c++) bytes[i * 4 + c] = Math.round(T.MathUtils.lerp(stops[k][c], next[c], f));
    bytes[i * 4 + 3] = 255;
  }
  return bytes;
}

const ramps = glazeFinishes.map(finish => glazeRamp(finish.colors));

function glazeTexture() {
  const ramp = new T.DataTexture(ramps[0], ramps[0].length / 4, 1);
  ramp.name = "Iridescent glaze ramp";
  ramp.wrapS = T.RepeatWrapping;
  ramp.magFilter = T.LinearFilter;
  ramp.minFilter = T.LinearMipmapLinearFilter;
  ramp.generateMipmaps = true;
  ramp.needsUpdate = true;
  return ramp;
}

export function createGlazePresets(material: T.ShaderMaterial) {
  // Update the original LUT in place so an uploaded replacement stays bound
  // and restoring it always reveals the most recently selected finish.
  const ramp: T.DataTexture = material.uniforms._ColorRamp.value;
  return createSurfacePresets(glazeFinishes, index => {
    ramp.image.data = ramps[index];
    ramp.needsUpdate = true;
    material.uniforms._Sheen.value = glazeFinishes[index].sheen;
  });
}

// Bake small periodic height differences once. Mip filtering attenuates the
// slopes at a distance and keeps the clear-coat glints stable during a turn.
function glazeSlopes() {
  const size = 64, height = new Float32Array(size * size);
  let seed = 173;
  for (let i = 0; i < height.length; ++i) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    height[i] = seed / 4294967296;
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + (x + size) % size];
  const pixels = new Uint8Array(height.length * 2);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 2;
    pixels[i] = Math.round(127.5 + 127 * (at(x + 1, y) - at(x - 1, y)));
    pixels[i + 1] = Math.round(127.5 + 127 * (at(x, y + 1) - at(x, y - 1)));
  }
  const texture = new T.DataTexture(pixels, size, size, T.RGFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function tuneFilmPreview(program: Program, descriptor: Partial<UnityMaterial>, maps: Map<string, T.Texture>, owned: T.Texture[]) {
  if (program.group !== "FilmInterference") return;
  const floats = settings[program.name] ?? {}, colors = tints[program.name] ?? {};
  descriptor.floats = [...(descriptor.floats ?? []).filter(p => !(p.name in floats)),
    ...Object.entries(floats).map(([name, value]) => ({ name, value }))];
  descriptor.colors = [...(descriptor.colors ?? []).filter(p => !(p.name in colors)),
    ...Object.entries(colors).map(([name, value]) => ({ name, value }))];
  if (program.name === "SimpleColorRamp") {
    const ramp = glazeTexture(), id = "film-preview:glaze";
    maps.set(id, ramp);
    owned.push(ramp);
    descriptor.textures = [...(descriptor.textures ?? []).filter(p => p.name !== "_ColorRamp"),
      { name: "_ColorRamp", id, source: "", normal: false, sRGB: false, scale: [.77, 1], offset: [.10, 0] }];
  }
}

export function finishFilmPreview(program: Program, material: T.ShaderMaterial, owned: T.Texture[]) {
  if (program.group !== "FilmInterference") return;
  if (program.name === "SimpleColorRamp") {
    material.uniforms._WorldSpaceLightPos0 = { value: new T.Vector4() };
    material.uniforms._LightColor0 = { value: new T.Vector4() };
    material.uniforms._Glaze = { value: 1 };
    material.uniforms._Roughness = { value: .27 };
    material.uniforms._Relief = { value: .28 };
    material.uniforms._Sheen = { value: glazeFinishes[0].sheen };
    const slopes = glazeSlopes();
    owned.push(slopes);
    material.uniforms._GlazeSlopes = { value: slopes };
    material.fragmentShader = `
      precision highp float;
      in highp vec2 vs_TEXCOORD0;
      in highp vec3 vs_NORMAL0, vs_TEXCOORD1, vs_TEXCOORD2;
      uniform sampler2D _MainTex, _ColorRamp, _GlazeSlopes;
      uniform vec4 _Color, _ColorRamp_ST, _WorldSpaceLightPos0, _LightColor0;
      uniform float _Glaze, _Roughness, _Relief, _Sheen;
      layout(location=0) out mediump vec4 SV_Target0;

      // A vertical softbox seen in the reflection of the clear glaze.
      float strip(vec3 r, vec2 axis, float width) {
        float d = abs(dot(r.xz, vec2(-axis.y, axis.x)));
        float blur = .018 + .34 * _Roughness * _Roughness + fwidth(d);
        float core = 1. - smoothstep(width - blur, width + blur, d);
        float halo = 1. - smoothstep(0., width * 2.8 + blur, d);
        return mix(core, halo, .26 + _Sheen * .45)
          * smoothstep(.18, .54, dot(r.xz, axis)) * (1. - smoothstep(.46, .89, abs(r.y + .1)));
      }
      void main() {
        vec3 n = normalize(vs_NORMAL0), v = normalize(vs_TEXCOORD2);
        vec3 l = normalize(_WorldSpaceLightPos0.xyz - vs_TEXCOORD1 * _WorldSpaceLightPos0.w);
        float nv = clamp(dot(n, v), 0., 1.);
        vec2 uv = nv * _ColorRamp_ST.xy + _ColorRamp_ST.zw;
        vec3 base = texture(_MainTex, vs_TEXCOORD0).rgb * _Color.rgb * texture(_ColorRamp, uv).rgb;
        // The pigment follows the underlying form. Only the clear coat
        // reflects the fine unevenness of the fired surface.
        vec2 slope = texture(_GlazeSlopes, vs_TEXCOORD0 * vec2(10., 10.)).rg * 2. - 1.;
        vec3 tangent = normalize(cross(abs(n.y) < .999 ? vec3(0,1,0) : vec3(1,0,0), n));
        vec3 coat = normalize(n + .085 * _Relief * (slope.x * tangent + slope.y * cross(n, tangent)));
        vec3 r = reflect(-v, coat);
        float key = max(dot(n, l), 0.);
        float sky = smoothstep(-.55, .8, r.y);
        float rim = pow(1. - nv, 5.);
        vec3 direct = sqrt(max(_LightColor0.rgb, vec3(0.)));
        vec3 body = base * (.53 + .12 * n.y + .31 * key * direct + .16 * sky + .39 * rim);
        float broad = pow(max(0., dot(reflect(-v, n), l)), 8.);
        body += _Sheen * mix(base, vec3(1., .94, .85), .36) * (.32 + .75 * broad * direct);
        body += vec3(.075, .105, .14) * smoothstep(.6, 1., -r.y);
        float gloss = 1. - _Roughness;
        vec3 lights = vec3(1., .94, .84) * strip(r, vec2(-.8, -.6), .115)
                    + vec3(.65, .84, 1.) * strip(r, vec2(.96, .28), .055)
                    + direct * pow(max(dot(r, l), 0.), 12. + 320. * gloss * gloss);
        vec3 surface = lights * (.15 + .75 * gloss * gloss) * (.85 + .55 * rim);
        // Roll off bright pearl reflections without dimming the darker pigment.
        vec3 excess = max(body + surface - .82, 0.);
        vec3 glazed = min(body + surface, .82) + excess / (1. + 4. * excess);
        SV_Target0 = vec4(mix(base, glazed, _Glaze), 1.);
      }`;
    return;
  }
  if (program.name === "LaserPBRFilm") {
    // Leave a strip of the same base material visible on either side. The
    // original color lookup, RGB mask and PBR highlights remain live.
    material.fragmentShader = material.fragmentShader.replace(
      "u_xlat16_3.xyz = u_xlat16_3.xyz * u_xlat1.xyz;",
      `float strip = abs(vs_TEXCOORD0.y - .53 - .13*sin(6.2831853*vs_TEXCOORD0.x));
    float coat = 1. - smoothstep(.103,.111,strip) + .9*(smoothstep(.124,.129,strip)-smoothstep(.141,.146,strip));
    u_xlat16_3.xyz = mix(vec3(.38),u_xlat16_3.xyz*1.5,coat)*u_xlat1.xyz;`);
    return;
  }
  if (program.name === "LaserPBR_Reflect") {
    // The exported pass takes R.x from the normalized reflection, then
    // broadcasts it into dot(vec3(R.x), -V). This can exceed [-1, 1] and
    // feed a negative value to log2 as the camera turns. Use the directional
    // projection itself for this one-dimensional secondary LUT.
    material.fragmentShader = material.fragmentShader.replace(
      "dot(vec3(u_xlat31), (-vs_TEXCOORD3.xyz))", "clamp(u_xlat31, -1.0, 1.0)");
    return;
  }
  if (program.name !== "SimpleFilmInterference") return;
  material.fragmentShader = `
    precision highp float;
    in highp vec4 vs_TEXCOORD0;
    in highp vec3 vs_NORMAL0, vs_TEXCOORD1, vs_TEXCOORD2;
    uniform sampler2D _NoiseTex, _ColorRamp;
    uniform vec4 _WorldSpaceLightPos0, _ColorRamp_ST;
    uniform float _Distortion, _Hue, _Saturation, _Brightness, _Contrast;
    layout(location=0) out mediump vec4 SV_Target0;
    void main() {
      vec3 n = normalize(vs_NORMAL0), v = normalize(vs_TEXCOORD2);
      vec3 l = normalize(_WorldSpaceLightPos0.xyz - vs_TEXCOORD1 * _WorldSpaceLightPos0.w);
      float nv = clamp(dot(n, v), 0., 1.);
      float noise = texture(_NoiseTex, vs_TEXCOORD0.xy).r;
      vec2 uv = (nv * _ColorRamp_ST.xy + _ColorRamp_ST.zw) * (_Distortion * noise);
      vec3 rgb = texture(_ColorRamp, uv).rgb;
      vec3 axis = vec3(.577350269);
      float angle = _Hue * 6.283185307;
      rgb = rgb * cos(angle) + cross(axis, rgb) * sin(angle) + axis * dot(axis, rgb) * (1. - cos(angle));
      rgb = (rgb - .5) * (2. * _Contrast) + .5 + (2. * _Brightness - 1.);
      rgb = max(mix(vec3(dot(rgb, vec3(.39, .59, .11))), rgb, 2. * _Saturation), 0.);
      float sky = .22 + .18 * (n.y * .5 + .5);
      float nl = max(dot(n, l), 0.);
      float spec = pow(max(dot(reflect(-l, n), v), 0.), 56.);
      vec3 shadow = vec3(dot(rgb, vec3(.3, .59, .11)));
      rgb = mix(shadow,rgb,.48+.52*smoothstep(.0,.56,nl));
      SV_Target0 = vec4(rgb * (sky + .55 * nl) + vec3(.91,.95,1.) * spec * .95, 1.);
    }`;
}

export function filmRampFields(material: T.ShaderMaterial): Edit[] {
  const st = material.uniforms._ColorRamp_ST?.value as Float32Array | undefined;
  if (!st) return [];
  function glazeField(label: string): Edit {
    const uniform = material.uniforms[label];
    return { label, min: 0, max: 1, step: .01, value: uniform.value,
      set(next) { uniform.value = this.value = next; } };
  }
  return [
    { label: "_Tile · Ramp cycles", hint: "Ramp cycles", min: .2, max: 3, step: .01, value: Number(st[0].toFixed(2)),
      set(next) { st[0] = this.value = next; } },
    { label: "_RampOffset", hint: "Ramp offset", min: 0, max: 1, step: .01, value: Number(st[2].toFixed(2)),
      set(next) { st[2] = this.value = next; } },
    glazeField("_Glaze"),
    glazeField("_Roughness"),
    glazeField("_Relief"),
  ];
}
