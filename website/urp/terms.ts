const concepts: Record<string, string[]> = {
  stocking: ["view-direction", "fresnel-rim"],
  cloudshell: ["noise-mask", "alpha-clip"],
  volume: ["noise-mask", "view-direction"],
  decal: ["uv-mapping"],
  coords: ["uv-mapping"],
  diamond: ["view-direction", "surface-normal"],
  fire: ["noise-mask", "uv-advection"],
  glint: ["view-direction", "surface-normal"],
  crack: ["noise-mask"],
  fur: ["alpha-clip", "surface-normal"],
  grass: ["gpu-instancing", "draw-call", "alpha-clip"],
  tree: ["gpu-instancing", "draw-call"],
  hbao: ["ambient-occlusion", "view-space-normal"],
  hex: ["uv-mapping", "texture-stretch"],
  ice: ["view-direction", "surface-normal"],
  lightning: ["noise-mask"],
  oit: ["draw-call"],
  outline: ["surface-normal", "view-space-normal"],
  parallax: ["view-direction", "uv-mapping"],
  planar: ["view-direction"],
  polar: ["uv-mapping"],
  rain: ["uv-advection"],
  wet: ["surface-normal"],
  flow: ["flow-map", "uv-advection"],
  rim: ["fresnel-rim", "view-direction"],
  aniso: ["surface-normal", "view-direction"],
  ssr: ["view-direction", "view-space-normal"],
  ripple: ["surface-normal"],
  vat: ["gpu-instancing"],
  heavy: ["frame-time"],
  pbr: ["surface-normal", "view-direction"],
};

const indexedTerms = new Set(Object.values(concepts).flat());

export function hasRelatedUrpTerm(slug: string) {
  return indexedTerms.has(slug);
}

export function relatedTerms(kernel: string) {
  return concepts[kernel] ?? [];
}
