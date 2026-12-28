import { Color } from "three";

// A sweep is lit in world space, so the shoulder of the light moves behind
// the subject during an orbit. The stage and its far wall share a palette.
const palettes = {
  porcelain: [0x1e2536, 0x526781, 0xbb8668],
  marine:    [0x071122, 0x16405e, 0x269eae],
  amber:     [0x100e20, 0x283f64, 0xcd6131],
  indigo:    [0x0c0a20, 0x393069, 0x498ac6],
  graphite:  [0x0b111d, 0x26364a, 0x8f798c],
  jade:      [0x091622, 0x22545a, 0xf3b980],
  ink:       [0x50495b, 0xaba8b5, 0xffdea3],
};

const sweeps: Record<string, keyof typeof palettes> = {
  DissolveEdgeColorBlendFromPoint: "amber", Dithering: "indigo", Fresnel: "amber",
  OutLine_EdgeDetection: "graphite", OutLine_Fresnel: "marine", Fresnel_Shield: "marine",
  NormalExpansion_Shield: "indigo", OutLine: "graphite", OutLine_PostProcess: "marine",
  OutLine_DepthShield: "indigo", ShieldOutline: "marine", XRay: "marine",
  GeometryShader2: "indigo", GeometryShader3: "amber", Geometry_hair: "graphite", Geometry_particl: "marine",
  NPR: "porcelain", PencilSketch: "ink", SimpleToon: "jade", ToonOutline: "porcelain",
  SimpleColorGradation: "marine", ToonShader: "amber", ToonShader2: "porcelain",
  PBR_Custom_Reflect_Cube: "porcelain", ReflectionLocal: "graphite",
  "003_reflection": "graphite", "004_refraction": "graphite",
  PBR_Anisotropy: "marine", PBR_SSS: "amber", PBR_Custom: "graphite", BumpedSpecular: "marine",
  LcLStandardPBR: "porcelain", SkyCubemapBlur: "porcelain", SimpleMatcap: "jade", cloth: "porcelain",
  LaserMatcap: "indigo", LaserPBR: "graphite", LaserPBRFilm: "marine", LaserPBR_Reflect: "graphite",
  FastSubfaceScattering: "jade", FastSubfaceScattering2: "marine", FastSubfaceScattering3: "jade",
  InteriorMappingCubeMap: "indigo", InteriorMapping2DAtlas: "marine", Mirror: "porcelain",
  outLine: "marine", DistortionSelf: "indigo",
  GlassWithoutGrab: "graphite", SeparableBlur: "marine", "004_MotionBlur": "indigo",
  Bloom: "amber", ACES: "graphite",
  Glass: "marine", ShadowMap: "porcelain", PlanarShadow: "porcelain", OutlineTools: "graphite",
  energyBallCenter: "marine", energyColumnWhite: "indigo", airflow: "marine", fire: "amber",
  ImageSquenceAnim: "amber", SnowFall: "porcelain", WaterRing2: "marine",
  stocking: "porcelain", ice: "marine", glint: "indigo", outline: "graphite",
  aniso: "porcelain", rim: "indigo", graph: "jade", cubeblur: "porcelain",
  planar: "graphite", ssr: "marine", sspr: "graphite", shafts: "amber", taa: "indigo",
  lightning: "indigo", crack: "indigo", rain: "marine",
  paintcan: "porcelain", decal: "graphite", workshop: "amber",
};

export function studioSweep(subject: string) {
  const palette = sweeps[subject];
  if (!palette) return;
  const [top, wash, kicker] = palettes[palette];
  return {
    sweepTop: { value: new Color(top) },
    sweepWash: { value: new Color(wash) },
    sweepKicker: { value: new Color(kicker) },
  };
}

export const sweepLighting = /* glsl */ `
  uniform vec3 sweepTop, sweepWash, sweepKicker;
  vec3 softSweep(vec3 ray) {
    float elevation = (ray.y + .087 + .086*ray.x) * 3.8;
    float shoulder = max(0., dot(ray, vec3(-.45,-.12,-.885)));
    float strip = max(0., dot(ray, vec3(.77,.05,-.635)));
    float fill = .12 + .68*pow(shoulder, 5.);
    vec3 horizon = mix(sweepTop, sweepWash, fill);
    return (mix(sweepTop, horizon, exp(-elevation*elevation))
        + sweepKicker*(.14*pow(strip, 12.))) * sqrt(stageBrightness);
  }
`;
