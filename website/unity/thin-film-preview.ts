import * as T from "three";
import type { UnityMaterial } from "../unity-assets/types";
import type { Program } from "./index-types";
import type { Edit } from "./material-inputs";

// The archived materials retain their original presets.
// These values are applied to a single material on the interactive studio stage.
const settings: Record<string, Record<string, number>> = {
  SimpleFilmInterference: { _Distortion: 1.38, _Hue: .03, _Saturation: .40, _Brightness: .55, _Contrast: .46 },
  LaserMatcap: { _Blend: .78, _Distortion: 1.65, _Hue: .02, _Saturation: .56, _Brightness: .54, _Contrast: .47, _FresnelPower: 2.8 },
  LaserPBR: { _Metallic: .28, _Roughness: .39, _Distortion: 1.25, _Hue: .055, _Saturation: .62, _Brightness: .57, _FresnelPower: .30, _LaserBlend: .89, _FresnelAlpha: .96 },
  LaserPBRFilm: { _Metallic: .26, _Roughness: .39, _Tile: 5.9 },
  LaserPBR_Reflect: { _Metallic: .18, _Roughness: .32, _Distortion: 1.50, _LaserPower: .55, _Hue: .19, _Saturation: .55, _Brightness: .57 },
};
const tints: Record<string, Record<string, number[]>> = {
  LaserMatcap: { _MainColor: [.46, .49, .54, 1], _Specular: [.72, .81, .89, 1] },
  LaserPBR: { _DiffuseColor: [.28, .47, .53, 1] },
  LaserPBRFilm: { _DiffuseColor: [.33, .41, .57, 1], _ContrastMask1: [.87, .29, .70, 1], _MaskRgb: [.64, .84, 1, 1], _MainColor: [.34, .10, .46, 1] },
  LaserPBR_Reflect: { _DiffuseColor: [.48, .34, .29, 1] },
};

function satinRamp() {
  // A seamless artist-authored LUT. Luminance varies with hue so folds remain
  // readable in this deliberately unlit, view-angle-only comparison.
  const stops = [
    [52, 33, 97], [83, 75, 177], [43, 172, 194], [126, 215, 190],
    [240, 167, 137], [182, 89, 154], [52, 33, 97],
  ];
  const width = 256, bytes = new Uint8Array(width * 4);
  for (let i = 0; i < width; i++) {
    const u = (i + .5) * (stops.length - 1) / width;
    const k = Math.floor(u), f = T.MathUtils.smoothstep(u - k, 0, 1);
    for (let c = 0; c < 3; c++) bytes[i * 4 + c] = Math.round(T.MathUtils.lerp(stops[k][c], stops[k + 1][c], f));
    bytes[i * 4 + 3] = 255;
  }
  const ramp = new T.DataTexture(bytes, width, 1);
  ramp.name = "Satin iridescence ramp";
  ramp.wrapS = T.RepeatWrapping;
  ramp.magFilter = T.LinearFilter;
  ramp.minFilter = T.LinearMipmapLinearFilter;
  ramp.generateMipmaps = true;
  ramp.needsUpdate = true;
  return ramp;
}

export function tuneFilmPreview(program: Program, descriptor: Partial<UnityMaterial>, maps: Map<string, T.Texture>, owned: T.Texture[]) {
  if (program.group !== "FilmInterference") return;
  const floats = settings[program.name] ?? {}, colors = tints[program.name] ?? {};
  descriptor.floats = [...(descriptor.floats ?? []).filter(p => !(p.name in floats)),
    ...Object.entries(floats).map(([name, value]) => ({ name, value }))];
  descriptor.colors = [...(descriptor.colors ?? []).filter(p => !(p.name in colors)),
    ...Object.entries(colors).map(([name, value]) => ({ name, value }))];
  if (program.name === "SimpleColorRamp") {
    const ramp = satinRamp(), id = "film-preview:satin";
    maps.set(id, ramp);
    owned.push(ramp);
    descriptor.textures = [...(descriptor.textures ?? []).filter(p => p.name !== "_ColorRamp"),
      { name: "_ColorRamp", id, source: "", normal: false, sRGB: false, scale: [.82, 1], offset: [.12, 0] }];
  }
}

// Keep the source lookup, hue rotation, saturation, diffuse term and tinted Phong
// highlight. A soft studio fill makes unlit folds readable when orbiting the coat.
export function finishFilmPreview(program: Program, material: T.ShaderMaterial) {
  if (program.group !== "FilmInterference") return;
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
  return [
    { label: "_Tile", hint: "Ramp cycles", min: .2, max: 3, step: .01, value: st[0],
      set(next) { st[0] = this.value = next; } },
    { label: "_RampOffset", hint: "Ramp offset", min: 0, max: 1, step: .01, value: st[2],
      set(next) { st[2] = this.value = next; } },
  ];
}
