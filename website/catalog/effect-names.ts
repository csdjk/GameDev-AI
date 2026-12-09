import filmMethods from "../content/film-methods.json" with { type: "json" };

// Source asset names are stable identifiers and can include Unity tutorial numbers or typos.
const unityNames: Record<string, string> = {
  Cloth: "Cloth Simulation",
  cloth: "Cloth Surface Shading",
  MassSpringSystem: "Mass–Spring Simulation",
  Anisotropy: "Anisotropic Specular Reflection",
  Character: "Character Shading",
  SimpleCharacter: "Character Surface Shading",
  SimpleCharacterHair: "Character Hair Shading",
  BlurryRefraction: "Blurred Refraction",
  CommandBuffer1: "Command Buffer Material Override",
  CommandBuffer2: "Command Buffer Object Capture",
  CommandBufferBakeTexture: "Command Buffer Texture Baking",
  CommandBufferDepthFiled: "Depth of Field (DOF)",
  CommandBufferOutline: "Command Buffer Outlines",
  CommandBufferStencil: "Command Buffer Stencil Masking",
  DrawMesh: "Scripted Mesh Drawing",
  FixIlsandEdges: "UV Island Edge Padding",
  FixIlsandEdges2: "UV Island Edge Padding with Background Mask",
  CommandPostShader: "Stencil-Masked Pixelation",
  GlassWithoutGrab: "Render Texture Glass Refraction",
  FirstComputeShader: "Bitwise AND Texture Generation",
  Particle: "GPU Particle Simulation",
  ParticleCS: "Compute Particle Simulation",
  ParticleShader: "GPU Particle Rendering",
  DepthSelf: "Object Depth Visualization",
  DepthTexture: "Camera Depth Texture",
  DepthScan: "Depth-Based Scan Wave",
  DepthReconstructWorldCoordinates: "World Position Reconstruction from Depth",
  DepthReconstructWorldCoordinates2: "World Position Reconstruction from Depth II",
  ReconstructPositionInvMatrix: "Inverse-Matrix Position Reconstruction",
  ReconstructPositionViewPortRay: "View-Ray Position Reconstruction",
  ReconstructPositionViewPortRay2: "View-Ray Position Reconstruction II",
  ASE: "World Position Reconstruction in Amplify Shader Editor",
  DepthIntersectionHighlight: "Depth Intersection Highlight",
  FilmInterference: "Iridescence Method Comparison",
  GpuInstanceExample: "GPU Instancing with a Position Buffer",
  GpuInstanceExample2: "GPU Instancing with Per-Instance Color",
  GpuInstanceExample3: "GPU Instancing on a Sphere",
  GpuInstanceExample4: "GPU Instancing with a Transform Buffer",
  Grass: "GPU-Instanced Grass",
  Grass2: "GPU-Instanced Grass II",
  Grass3: "GPU-Instanced Grass III",
  GeometryShader: "Geometry Shader Primitives",
  Geometry: "Geometry Shader Surface Emission",
  GeometryShader1: "Geometry Shader Point Pass-Through",
  GeometryShader2: "Geometry Shader Line Pass-Through",
  GeometryShader3: "Geometry Shader Face Displacement",
  GeometryShader4: "Geometry Shader Pyramid Extrusion",
  Geometry_hair: "Geometry Shader Hair Strands",
  Geometry_particl: "Geometry Shader Surface Particles",
  BezierMesh: "Bézier Curve Mesh",
  DrawGraph: "Function Graph Plotting",
  RandomTriangle: "Random Triangle Generation",
  Rasterize: "Triangle Rasterization",
  RayCrossTriangle: "Ray–Triangle Intersection",
  TriangleLerp: "Triangle Attribute Interpolation",
  InteriorMapping2DAtlas: "Texture Atlas Interior Mapping",
  InteriorMappingCubeMap: "Cubemap Interior Mapping",
  learnShader1: "Diffuse and Specular Lighting",
  Board: "Camera-Facing Billboards",
  ImageSquenceAnim: "Flipbook Animation",
  imageSquenceAnimation: "Flipbook Animation",
  BrightnessSaturationAndContrast: "Brightness, Saturation and Contrast",
  GaussBlur: "Gaussian Blur",
  gaussBlur: "Gaussian Blur",
  Refraction_Reflection_Fresnel: "Fresnel Reflection and Refraction",
  Diffuse_vertex: "Per-Vertex Diffuse Lighting",
  Diffuse_fargment: "Per-Pixel Diffuse Lighting",
  Diffuse_fargment_half: "Half-Lambert Diffuse Lighting",
  Specular_vertex: "Per-Vertex Specular Lighting",
  Specular_fargment: "Per-Pixel Specular Lighting",
  Specular_fargment_BlinnPhong: "Blinn–Phong Specular Shading",
  rampTexture: "Ramp Texture Shading",
  rampTextureMask: "Normal Mapping with a Specular Mask",
  alphaBlend: "Alpha Blending",
  alphaBlendBothSided: "Double-Sided Alpha Blending",
  alphaBlendZWriteMat: "Alpha Blending with a Depth Prepass",
  alphaTest: "Alpha Testing",
  alphaTestBothSided: "Double-Sided Alpha Testing",
  AlphaTestWithShadow: "Alpha-Tested Shadow Casting",
  billboard: "Camera-Facing Billboards",
  Scrolling: "UV Scrolling",
  river: "Scrolling River Surface",
  EdgeDetectionAdd: "Edge Detection Composite",
  FastVolumeLight: "Volumetric Light Beams",
  "FastVolumeLight-ObjectSpace": "Object-Space Volumetric Light Beams",
  "FastVolumeLight-WorldSpace": "World-Space Volumetric Light Beams",
  LightMap: "Baked Lightmapping",
  ShadeSH9: "Spherical Harmonic Lighting (SH9)",
  UnityStand: "Unity Standard Shading",
  PointLight: "Point Light Attenuation",
  PointLight2: "Specular Point Lighting",
  PointLight3: "Diffuse and Specular Point Lighting",
  SphereMask: "Spherical Mask",
  UniversalMask2D: "2D Masking",
  Matcap: "Material Capture (MatCap)",
  SimpleMatcap: "Material Capture (MatCap)",
  MatcapReflection: "MatCap Reflections",
  SimpleWindow: "MatCap Window Shading",
  Noise: "Procedural Noise",
  Dissolve: "Noise Dissolve",
  Dithering: "Dithered Transparency",
  FlipBook: "Two-Sided Page Curl",
  flipBook: "Two-Sided Page Curl",
  Fresnel: "Fresnel Rim Lighting",
  Fresnel1: "Fresnel Rim Shading",
  GaussianBlur_qianmo: "Separable Gaussian Blur",
  Mirror: "Planar Mirror Reflection",
  Glass: "Glass Reflection and Refraction",
  Ghost: "Ghost Afterimages",
  GuiPaiQiGong: "Energy Beam",
  RotationVertex: "Vertex Rotation",
  screenCaptrue: "Screen Capture",
  SpaceWarps: "Space Distortion",
  UvAnimation: "UV Scrolling",
  uvAnimation: "UV Scrolling",
  WaterBottle: "Liquid in a Bottle",
  DissolveEdgeColor: "Colored Dissolve Edge",
  DissolveEdgeColorBlend: "Two-Color Dissolve Edge",
  DissolveEdgeColorBlend1: "Two-Color Dissolve Edge II",
  DissolveEdgeColorBlendAlphaParticle: "Particle Alpha Dissolve",
  DissolveEdgeColorBlendFromPoint: "Point-Origin Dissolve",
  energyBallCenter: "Energy Orb Core",
  energyBallSurface: "Energy Orb Surface",
  energyBallBack: "Energy Orb Back Faces",
  energyColumn: "Energy Beam",
  energyColumnBlack: "Dark Energy Beam",
  energyColumnCenter: "Energy Beam Core",
  energyColumnWhite: "White Energy Beam",
  airflow: "Animated Airflow",
  wave: "Wave UV Distortion",
  Rotation: "Axis-Angle Vertex Rotation",
  halfSphere: "Hemisphere Shading",
  MirrorGroundStencil: "Stencil-Masked Planar Reflection",
  PerlinNoiseMirror: "Perlin Noise Reflection Distortion",
  uvScaleShader: "UV Scaling",
  uvShader: "UV Visualization",
  vertexAndUvAnim: "Vertex and UV Animation",
  vertexAnim: "Vertex Animation",
  OutLine_EdgeDetection: "Edge Detection Outlines",
  OutLine_Fresnel: "Fresnel Outlines",
  Outline_Fresnel: "Fresnel Outlines",
  Fresnel_Shield: "Fresnel Shield",
  Outline_Fresnel_Shield: "Fresnel Shield Outline",
  XRay: "Occluded X-Ray Shading",
  Outline_NormalExpansion: "Normal Extrusion Outlines",
  Outline_NormalExpansion2: "Normal Extrusion Outlines II",
  NormalExpansion_Shield: "Normal Extrusion Shield",
  Outline_NormalExpansion_Shield: "Normal Extrusion Shield Outlines",
  OutLine: "Screen-Space Outlines",
  OutLine_PostProcess: "Screen-Space Outlines",
  OutLine_c: "Outline Compositing",
  OutLine_DepthShield: "Depth Intersection Shield",
  OutlineShader: "Depth Shield Outline Composite",
  ObjectDepth: "Object Depth Pass",
  PBR_Anisotropy: "Anisotropic PBR Shading",
  PBR_Custom: "Physically Based Rendering (PBR)",
  PBR_Custom_Reflect_Cube: "Cubemap Reflections in PBR",
  PBR_SSS: "Subsurface Scattering (SSS) in PBR",
  PrefabPainter: "Scene Prefab Painting",
  Decal: "Projected Decals",
  ProjectorEffect: "Projective Texture Mapping",
  CornellBox: "Cornell Box Lighting",
  part1: "Ray-Traced Direct Lighting and Shadows",
  RayTracingShaderPart1: "Ray-Traced Direct Lighting and Shadows",
  part2: "Progressive Sphere Path Tracing",
  RayTracingShaderPart2: "Progressive Sphere Path Tracing",
  part3: "Progressive Mesh Path Tracing",
  RayTracingShaderPart3: "Progressive Mesh Path Tracing",
  RayTracingShader: "Mesh Ray Tracing",
  AddShader: "Progressive Sample Accumulation",
  ReflectionLocal: "Local Cubemap Reflections",
  ReflectionLocalCubemap: "Local Cubemap Reflections",
  ReflectionUnity: "Unity Reflection Probes",
  RenderDoc: "RenderDoc Frame Debugging",
  SDF: "Signed Distance Field (SDF)",
  TextureToSDF: "Texture to Signed Distance Field (SDF)",
  JFAComputeShader: "SDF Generation with the Jump Flooding Algorithm (JFA)",
  JFAVisualize: "SDF Jump Flooding Visualization (JFA)",
  SDFComputeShader: "Compute-Based SDF Generation",
  TextureSDF: "Signed Distance Field Texture (SDF)",
  sdfgenerate_rt: "Render Texture SDF Generation",
  GlitchArt: "Digital Glitch",
  CoverDissolve: "Screen Dissolve Transition",
  Mask: "Screen-Space Masking",
  Mask1: "Soft Screen-Space Masking",
  MaskEffect: "Screen Mask Composite",
  MaskEffect1: "Soft Radial Screen Mask",
  MaskEffect2: "Layered Screen Mask",
  MaskEffect3: "Texture Mask Composite",
  clickWave: "Click-Driven Screen Ripples",
  waterWave: "Screen-Space Water Ripples",
  waterWave_L: "Screen-Space Ripple Distortion",
  Zoom: "Screen Zoom",
  BloomMobile: "Mobile Bloom",
  Color: "Sprite Color Shading",
  Distortion: "Sprite UV Distortion",
  DistortionSelf: "Sprite Self-Distortion",
  Fire: "Sprite Flame Animation",
  fire: "Sprite Flame Animation",
  Fog: "Sprite Fog",
  playerShadow: "Sprite Shadow Projection",
  outLine: "Sprite Outlines",
  outline: "Sprite Outlines",
  RotateUV: "UV Rotation",
  "UI-Disolve": "UI Dissolve",
  "UI-OldPhoto": "Vintage Photo Color Grading",
  HSV: "Hue, Saturation and Value (HSV)",
  HSVInPolarCoordinate: "Polar HSV Color Mapping",
  ShaderGUI: "Custom Shader Inspector",
  "ShaderGUI_Built-in": "Built-In Shader Inspector Controls",
  ShaderLcLGUI: "Custom Material Inspector",
  LcLShaderGUI: "Custom Shader Inspector",
  LcLShaderGUI2: "Custom Shader Inspector II",
  ShaderOptimization: "Shader Performance Comparison",
  sea: "Procedural Ocean",
  sun: "Procedural Sun",
  ShadowMap: "Shadow Mapping",
  PlanarShadow: "Planar Projected Shadows",
  PlaneShadow: "Planar Projected Shadows",
  UnityShadow: "Real-Time Shadow Casting",
  ShadowMapCreator: "Shadow Map Generation",
  ShieldOutline: "Stencil Shield Outlines",
  MaskCard: "Stencil Card Mask",
  MaskObject: "Stencil-Masked Objects",
  Obstacle: "Stencil Occluder",
  OutlineObject: "Stencil Object Outlines",
  StencilPost: "Stencil Post-Processing",
  FastSubfaceScattering: "Fast Subsurface Scattering (SSS)",
  FastSubfaceScattering1: "Backlit Subsurface Scattering (SSS)",
  FastSubfaceScattering2: "Two-Sided Subsurface Scattering (SSS)",
  FastSubfaceScattering3: "Rim-Lit Subsurface Scattering (SSS)",
  FastSSSTutorial: "Thickness-Map Subsurface Scattering (SSS)",
  ScreenSpaceSSS: "Screen-Space Subsurface Scattering (SSS)",
  HeadStand: "Skin Shading with a Thickness Map",
  DistanceBasedTessell: "Distance-Based Tessellation",
  TessellDemo1: "Surface Tessellation",
  SnowGround: "Tessellated Snow Deformation",
  DrawTexture: "Snow Displacement Mask",
  FloorShader: "Snow Surface Shading",
  SnowFall: "Snow Accumulation",
  PathDrawing: "Snow Track Painting",
  Player: "Snow Contact Object Shading",
  ColorSpace: "Color Space Comparison",
  lod: "Level of Detail (LOD)",
  DrawCall: "Draw Call Comparison",
  Owerdraw: "Overdraw Visualization",
  TestScene: "Rendering Test Scene",
  InterleavedGradientNoise: "Interleaved Gradient Noise (IGN)",
  rand: "Pseudorandom Noise",
  PainterBaseUV: "UV-Space Texture Painting",
  PainterBaseWorldPos: "World-Space Texture Painting",
  PaintTest: "Texture Painting",
  DrawShaderUV: "UV-Space Brush Painting",
  BrushShader: "Texture Painting Brush",
  DrawShaderWorldPos: "World-Space Brush Painting",
  MarkIlsands: "UV Island Mask",
  TextureSamplerState: "Texture Filtering and Addressing",
  ACES: "ACES Filmic Tone Mapping",
  MobileACES: "Mobile ACES Filmic Tone Mapping",
  ColorGradation: "Color Quantization",
  SimpleColorGradation: "Color Quantization",
  NPR: "Non-Photorealistic Rendering (NPR)",
  SimpleToon: "Toon Shading",
  ToonShader: "Toon Surface Shading",
  ToonShader2: "Toon Surface Shading II",
  ToonBody: "Toon Body Shading",
  ToonFace: "Toon Face Shading",
  ToonHair: "Toon Hair Shading",
  YuanShen_Body: "Genshin-Style Body Shading",
  YuanShen_Face: "Genshin-Style Face Shading",
  YuanShen_Hair: "Genshin-Style Hair Shading",
  ViewSampleTexture: "View-Space Texture Sampling",
  Water: "Reflective and Refractive Water",
  Water2: "Wave-Displaced Water",
  Water_InteractionParticle: "Particle-Driven Water Ripples",
  Water_InteractionParticle2: "Water Surface and Ripple Normals",
  WaterRing: "Water Ripple Normal Generation",
  WaterRing2: "Water Ripple Normal Blending",
  CalculateNormal: "Surface Normals from Screen-Space Derivatives",
  edge_ddxddy: "Derivative-Based Edge Detection",
  mipmap_ddxddy: "Texture LOD from UV Derivatives",
  Billboard: "Camera-Facing Billboards",
  Billboard2: "Billboarding with Vertical Constraints",
  OutlineTools: "Editor Object Outlines",
  ConvertColorSpace: "Color Space Conversion",
  Debugger: "Shader Debug Visualization",
  PaintShader: "Texture Painting",
  NewSurfaceShader: "Standard Character Surface Shading",
  BumpedDiffuse: "Normal-Mapped Diffuse Shading",
  BumpedSpecular: "Normal-Mapped Specular Shading",
  FrameTest: "Frame Timing Visualization",
  LcLStandardPBR: "Standard PBR Shading",
  NormalMapTangentSpace: "Tangent-Space Normal Mapping",
  NormalMapWorldSpace: "World-Space Normal Mapping",
  PureColor: "Solid Color Shading",
  SkyCubemapBlur: "Sky Cubemap Blur",
};

// URP inventory titles already distinguish individual passes. Only replace titles
// that have an established technical name, nonessential provenance, or ambiguous wording.
const urpNames: Record<string, string> = {
  "Horizon-based ambient occlusion": "Horizon-Based Ambient Occlusion (HBAO)",
  "Screen-space ray trace": "Screen-Space Reflection Ray Marching (SSR)",
  "Screen-space reflection composite": "Screen-Space Reflection Composite (SSR)",
  "Planar screen-space projection": "Screen-Space Planar Reflection Projection (SSPR)",
  "Rain ripple normal graph": "Rain Ripple Normals in Shader Graph",
  "Planar screen-space resolve": "Screen-Space Planar Reflection Resolve (SSPR)",
  "Temporal antialiasing": "Temporal Anti-Aliasing (TAA)",
  "Depth peel compositing": "Depth Peeling Composite (OIT)",
  "Nearest depth peel": "Depth Peeling Layer Extraction (OIT)",
  "Weighted transparency": "Weighted Blended OIT Accumulation",
  "Weighted revealage": "Weighted Blended OIT Revealage",
  "Weighted transparency resolve": "Weighted Blended OIT Resolve",
  "Parallax occlusion mapping": "Parallax Occlusion Mapping (POM)",
  "Height offset in a visual graph": "Parallax Offset in Amplify Shader Editor",
  "Graph parallax sampling": "Parallax Sampling in Shader Graph",
  "SDF face shadow": "SDF Face Shadows",
  "Signed-distance mask display": "Signed Distance Field (SDF) Mask",
  "Generate mask distance field": "Mask-to-SDF Generation",
  "Surfel-to-SH light probe": "Surfel Projection into Spherical Harmonics (SH)",
  "Spherical harmonic irradiance": "Spherical Harmonic Irradiance (SH)",
  "Shell fur layers": "Shell-Based Fur Rendering",
  "Instanced shell fur": "GPU-Instanced Shell Fur",
  "Inverted-hull outline": "Inverted Hull Outlines",
  "Occluded radial light shafts": "Screen-Space Radial Light Shafts",
  "Radial chromatic distortion": "Radial Chromatic Aberration",
  "Rigid VAT 2 position and rotation": "Rigid-Body Vertex Animation Textures (VAT 2)",
  "Soft-body VAT 2": "Soft-Body Vertex Animation Textures (VAT 2)",
  "Pivot-packed rigid VAT 3": "Pivot-Packed Rigid-Body VAT 3",
  "Rigid body texture playback": "Rigid-Body VAT Playback",
  "Minimal rigid VAT playback": "Simple Rigid-Body VAT Playback",
  "Kajiya–Kay highlight": "Kajiya–Kay Anisotropic Highlights",
  "Mirrored-camera reflection": "Mirrored-Camera Planar Reflections",
  "Microfacet PBR study": "Microfacet Physically Based Rendering (PBR)",
  "Single radial wave": "Radial Water Ripple",
  "Tiled expanding ripples": "Tiled Expanding Water Ripples",
  "Depth-derived view normals": "View-Space Normal Reconstruction from Depth",
  "Bayer gradient dithering": "Bayer Ordered Dithering",
  "Reflection staging · template 3": "Reflection Staging",
  "Lighting staging · template 4": "Lighting Staging",
  "Animated paint can · bundled URP sample": "Animated Paint Can",
  "Workshop lighting · bundled URP sample": "Workshop Lighting",
  "3D Worley slices · bundled noise example": "3D Worley Noise Slices",
};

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

export function splitName(name: string) {
  return name
    .replace(/^_+|^\d+_/g, "")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
}

const smallWords = new Set(["a", "an", "and", "at", "by", "for", "from", "in", "into", "of", "on", "the", "to", "with"]);
function titleCase(title: string) {
  return title.replace(/\b[a-z][a-z]*\b/g, (word, offset) =>
    offset && smallWords.has(word) ? word : word[0].toUpperCase() + word.slice(1),
  );
}

export function effectEnglishName(collection: "unity" | "urp" | "skills", sourceName: string, sourcePath = ""): string {
  if (collection === "skills") return skillNames[sourceName] ?? sourceName;
  if (collection === "urp") {
    // A scene covers the complete effect while its shaders can be individual passes.
    if (sourcePath.endsWith("/SSR/SSR.unity")) return "Screen-Space Reflections (SSR)";
    if (sourcePath.endsWith("/SSPR/SSPR.unity")) return "Screen-Space Planar Reflections (SSPR)";
    if (sourcePath.endsWith("/OIT/OIT.unity")) return "Depth Peeling Order-Independent Transparency (OIT)";
    return urpNames[sourceName] ?? titleCase(sourceName);
  }
  const raw = sourceName.replace(/^_+|^\d+_/g, "");
  const film = filmMethods.find(method => method.name === raw);
  if (film) return film.title.en;
  if (sourcePath.endsWith("/Bloom/Bloom.shader")) return "Multi-Pass Bloom Shader";
  if (sourcePath.endsWith("/004_MotionBlur.shader")) return "Accumulation Buffer Motion Blur";
  if (sourcePath.endsWith("/ComputeShader/Particle.compute")) return "Bitwise AND Texture Generation";
  if (raw === "RayTracing" && sourcePath.includes("/RayTracingMesh/")) return "Mesh Ray Tracing";
  if (raw === "Test") {
    if (sourcePath.includes("/Depth/")) return "Depth Reconstruction Test";
    if (sourcePath.includes("/DrawcallTest/")) return "Draw Call Comparison";
    return "Rendering Test Scene";
  }
  if (raw === "fog") return sourcePath.includes("/ShaderToy/") ? "Procedural Fog" : "Sprite Fog";
  return unityNames[raw] ?? titleCase(splitName(raw));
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
  for (const name of names) techniqueQueries.set(name, short);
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

/** Undefined lets ordinary descriptive queries continue through fuzzy search. */
export function techniqueScore(englishName: string, query: string): number | undefined {
  const technique = techniqueQueries.get(techniqueSpelling(query));
  if (technique === undefined) return undefined;
  return techniquesInTitle(englishName).has(technique) ? 100 : 0;
}
