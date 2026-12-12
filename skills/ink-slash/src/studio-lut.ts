import * as T from "three";

type Look = "identity" | "print" | "cool";
const resolution = 16;
const range = 16;
const shaper = Math.log2(range + 1);

// Both axes of the table use the same logarithmic encoding of scene-linear sRGB.
// 16 lattice points also make every identity knot exactly representable in UNORM8.
function makeLook(look: Look) {
  const bytes = new Uint8Array(resolution**3 * 4);
  const encode = (linear: number) => Math.log2(1 + Math.min(range, Math.max(0,linear))) / shaper;
  const decode = (i: number) => 2**(shaper*i/(resolution-1))-1;
  let p = 0;
  for (let b=0;b<resolution;b++) for (let g=0;g<resolution;g++) for (let r=0;r<resolution;r++) {
    const red=decode(r), green=decode(g), blue=decode(b);
    const y=.2126*red+.7152*green+.0722*blue;
    const toe=.02*Math.exp(-2*y);
    let output=[red,green,blue];
    if (look === "print") output=[
      1.16*red+.10*green-.022*blue+toe,
      .89*green+.07*red+.02*blue+toe*.85,
      .74*blue+.095*green+.012+toe,
    ];
    if (look === "cool") output=[
      .76*red+.09*green+.02*blue+toe*.30,
      1.04*green+.055*blue+toe*.85,
      1.14*blue+.10*green+toe,
    ];
    for (const c of output) bytes[p++]=Math.round(255*encode(c));
    bytes[p++]=255;
  }
  const texture=new T.Data3DTexture(bytes,resolution,resolution,resolution);
  texture.name=look+" scene-linear grading cube";
  texture.format=T.RGBAFormat;
  texture.type=T.UnsignedByteType;
  texture.colorSpace=T.NoColorSpace;
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return texture;
}

export const studioLutGLSL = /* glsl */ `
  uniform highp sampler3D studioLutCube;
  uniform float studioLutMix;
  vec3 studioGradeLut(vec3 inputColor) {
    if (studioLutMix <= 0.) return inputColor;
    vec3 base = clamp(inputColor,0.,16.);
    vec3 shaped = log2(1.+base)/log2(17.);
    vec3 mapped = texture(studioLutCube,(shaped*15.+.5)/16.).rgb;
    vec3 linear = exp2(mapped*log2(17.))-1.;
    return mix(inputColor,linear+(inputColor-base),studioLutMix);
  }
`;

export function createStudioLut() {
  const looks = ["print","cool","identity"] as const;
  const cache = new Map<Look,T.Data3DTexture>();
  const uniforms = {
    studioLutCube: { value: null as T.Data3DTexture | null },
    studioLutMix: { value: 0 },
  };
  let mode = 0, amount = 1;
  function sync() {
    const look = looks[mode-1];
    uniforms.studioLutMix.value = look ? amount : 0;
    if (!look || amount <= 0) return;
    let texture = cache.get(look);
    if (!texture) {
      texture = makeLook(look);
      cache.set(look,texture);
    }
    uniforms.studioLutCube.value = texture;
  }
  const controls = {
    lut: { initial: 0, apply(index: number) { mode=index; sync(); } },
    lutStrength: { initial: 1, apply(value: number) { amount=value; sync(); } },
  };
  return {
    uniforms, controls,
    active: () => uniforms.studioLutMix.value > 0,
    dispose() {
      for (const texture of cache.values()) texture.dispose();
      cache.clear();
    },
  };
}
