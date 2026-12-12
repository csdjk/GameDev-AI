const skillNames: Record<string, string> = {
  "Flow map": "Flow Map Animation",
  "Fresnel rim light": "Fresnel Rim Lighting",
  "Instanced Grass": "GPU-Instanced Grass",
  "MatCap lookdev": "Material Capture (MatCap)",
  "Mesh Texture Painter": "Mesh Texture Painting",
  "Noise dissolve": "Noise Dissolve",
  "Thin-film interference": "Thin-Film Interference",
  "Triplanar mapping": "Triplanar Mapping",
};

export function skillEnglishName(name: string) {
  return skillNames[name] ?? name;
}

// Search only expands techniques actually named by this effect. For example,
// a depth reconstruction pass within the SSR folder need not implement SSR.
const abbreviations: Record<string, string[]> = {
  AO: ["Ambient Occlusion"],
  HBAO: ["Horizon-Based Ambient Occlusion"],
  SSAO: ["Screen-Space Ambient Occlusion"],
  SSR: ["Screen-Space Reflections", "Screen Space Reflection"],
  SSPR: ["Screen-Space Planar Reflections", "Screen Space Planar Reflection"],
  LUT: ["3D Color Lookup Table", "3D LUT Color Grading"],
  FXAA: ["Fast Approximate Anti-Aliasing", "Fast Approximate Antialiasing"],
  MSAA: ["Multisample Anti-Aliasing", "Multisample Antialiasing"],
  SMAA: ["Subpixel Morphological Anti-Aliasing", "Subpixel Morphological Antialiasing"],
  TAA: ["Temporal Anti-Aliasing", "Temporal Antialiasing", "Temporal AA"],
  OIT: ["Order-Independent Transparency", "Order Independent Transparency"],
  POM: ["Parallax Occlusion Mapping"],
  PBR: ["Physically Based Rendering", "Physically Based Shading"],
  SSS: ["Subsurface Scattering"],
  SDF: ["Signed Distance Field", "Signed-Distance Field"],
  JFA: ["Jump Flooding Algorithm", "Jump Flood Algorithm"],
  VAT: ["Vertex Animation Textures", "Vertex Animation Texture"],
  LOD: ["Level of Detail"],
  DOF: ["Depth of Field"],
  IGN: ["Interleaved Gradient Noise"],
  SH: ["Spherical Harmonics", "Spherical Harmonic Lighting"],
  SH9: ["Nine-Coefficient Spherical Harmonics"],
  NPR: ["Non-Photorealistic Rendering", "Nonphotorealistic Rendering"],
  MatCap: ["Material Capture", "Lit Sphere"],
  HSV: ["Hue Saturation Value"],
  ACES: ["Academy Color Encoding System"],
  GPU: ["Graphics Processing Unit"],
  UV: ["Texture Coordinates"],
};
const parentTechniques: Record<string, string> = { HBAO: "AO", SSAO: "AO", SH9: "SH" };
const techniqueSpelling = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\s\p{Pd}]+/gu, "");
const techniqueQueries = new Map<string, string>();
for (const [short, names] of Object.entries(abbreviations)) {
  for (const name of [short, ...names]) {
    techniqueQueries.set(techniqueSpelling(name), short);
    techniqueQueries.set(techniqueSpelling(name + " (" + short + ")"), short);
  }
}

// Keep unambiguous Chinese technique names on the same precise search path as their acronyms.
const chineseTechniques: Record<string, string[]> = {
  HBAO: ["地平线环境遮蔽", "地平线环境光遮蔽", "基于地平线的环境光遮蔽"],
  SSAO: ["屏幕空间环境遮蔽", "屏幕空间环境光遮蔽"],
  SSR: ["屏幕空间反射"],
  SSPR: ["屏幕空间平面反射"],
  LUT: ["三维查找表调色", "三维 LUT"],
  FXAA: ["快速近似抗锯齿"],
  MSAA: ["多重采样抗锯齿"],
  SMAA: ["亚像素形态抗锯齿", "增强型亚像素形态抗锯齿"],
  TAA: ["时间抗锯齿", "时域抗锯齿"],
  OIT: ["顺序无关透明", "顺序无关透明度", "顺序无关透明渲染"],
};
for (const [short, names] of Object.entries(chineseTechniques)) {
  for (const name of names) techniqueQueries.set(techniqueSpelling(name), short);
}

const titleTechniques = new Map<string, Set<string>>();
function techniquesInTitle(title: string) {
  const cached = titleTechniques.get(title);
  if (cached) return cached;
  const techniques = new Set<string>();
  // Recognize a full technical title or a whole acronym within a variant name.
  // Source folders, summaries and substrings such as “vat” in “derivative” are
  // intentionally excluded from precise technical searches.
  for (const part of [title, ...(title.match(/[a-z][a-z0-9]*/gi) ?? [])]) {
    const technique = techniqueQueries.get(techniqueSpelling(part));
    if (technique) {
      techniques.add(technique);
      if (parentTechniques[technique]) techniques.add(parentTechniques[technique]);
    }
  }
  titleTechniques.set(title, techniques);
  return techniques;
}

export function effectNameAliases(englishName: string): string[] {
  return [...techniquesInTitle(englishName)].flatMap(short => [short, ...abbreviations[short]]);
}

// An input event tests the same technique against the entire inventory.
let lastTechniqueQuery: string | undefined, technique: string | undefined;
/** Undefined lets ordinary descriptive queries continue through fuzzy search. */
export function techniqueScore(englishName: string, query: string): number | undefined {
  if (query !== lastTechniqueQuery) {
    lastTechniqueQuery = query;
    technique = techniqueQueries.get(techniqueSpelling(query));
  }
  if (technique === undefined) return undefined;
  return techniquesInTitle(englishName).has(technique) ? 100 : 0;
}
