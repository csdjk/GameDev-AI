import * as T from "three";
import { lotusTransmission } from "../catalog/lotus-bowl";
import { dissolveSurface } from "./dissolve-surface";
import { glassRuler } from "./glass-ruler";
import { slider } from "./behaviors/types";
import { reflectionRoom, windowFrame, interiorCubemap, interiorAtlas } from "./study-room";
import type { Item } from "./index-types";

function bitmap(width:number, height:number, sample:(u:number,v:number)=>number[]) {
  const pixels = new Uint8Array(width*height*4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const rgb = sample((x+.5)/width, (y+.5)/height);
    const start = (y*width+x)*4;
    for (let c=0; c<3; c++) pixels[start+c] = Math.round(255 * T.MathUtils.clamp(rgb[c],0,1));
    pixels[start+3]=Math.round(255*(rgb[3] ?? 1));
  }
  const map = new T.DataTexture(pixels,width,height);
  map.wrapS = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// Periodic value noise stays attached to the animated mesh's UVs.
// Bake the scales once so the original Unity pass still needs just one lookup.
function erosionNoise() {
  let seed = 173;
  const random = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  const levels = [12, 24, 48, 96, 192].map(n => {
    const values = Float32Array.from({length:n*n}, () => random()-.5);
    return (u:number,v:number) => {
      const x = u*n, y = v*n, i = Math.floor(x), j = Math.floor(y);
      const sx = T.MathUtils.smoothstep(x-i,0,1), sy = T.MathUtils.smoothstep(y-j,0,1);
      const a = j*n, b = ((j+1)%n)*n, k = (i+1)%n;
      return T.MathUtils.lerp(T.MathUtils.lerp(values[a+i],values[a+k],sx),
        T.MathUtils.lerp(values[b+i],values[b+k],sx),sy);
    };
  });
  return (u:number,v:number) => {
    const f = .5 + .43*levels[0](u,v) + .34*levels[1](u,v) + .28*levels[2](u,v)
      + .22*levels[3](u,v) + .17*levels[4](u,v);
    return [f,f,f];
  };
}

function setInputs(material:T.ShaderMaterial, values:Record<string,number|number[]|T.Texture>) {
  for (const [key, value] of Object.entries(values)) {
    const u = material.uniforms[key];
    if (!u) continue;
    if (Array.isArray(value)) u.value.set(value.slice(0,u.value.length));
    else u.value = value;
  }
}

function pointFill(material:T.ShaderMaterial) {
  // This lesson reads Unity's packed four-light arrays directly in the base
  // fragment pass. The gallery's ordinary forward-add pass never populates them.
  const u = material.uniforms;
  const move = (x:number) => u.unity_4LightPosX0.value[0]=x;
  const power = (k:number) => u.unity_LightColor.value.set([k,.42*k,.12*k,1]);
  u.unity_4LightPosY0.value[0] = 1.14;
  u.unity_4LightPosZ0.value[0] = -1.28;
  u.unity_4LightAtten0.value[0] = 3.6;
  move(.57); power(.65);
  material.userData.studyFields = [
    slider("Point light position X","点光横向位置",.57,-2,2,.01,move),
    slider("Point light intensity","点光强度",.65,0,1.5,.01,power),
  ];
}

export function toonPalette(item:Item) {
  if (!/^(NPR|ToonOutline|ToonShader2)$/.test(item.name)) return;
  return (bone:string) => {
    if (/head|spine_0[45]|calf/.test(bone)) return [1,1,1];
    if (/lowerarm|clavicle/.test(bone)) return [1,.63,.32];
    if (/thigh|upperarm|spine_03/.test(bone)) return [.58,.72,.85];
    return [.27,.37,.51];
  };
}

function toonSurface(mat:T.ShaderMaterial) {
  if (!mat.fragmentShader.includes("texture(_MainTex,")) return;
  // Quinn ships as a single draw. Reconstruct independent color regions
  // from the dominant bone once, so they follow the animation without sliding.
  mat.vertexShader = mat.vertexShader.replace(/void main\(\)\s*\{/,
    "in highp vec4 color;\nout highp vec3 surfaceTint;\nvoid main(){\nsurfaceTint=color.rgb;");
  const tint = mat.uniforms._FaceSDFTex
    ? "surfaceTint*mix(vec3(.48,.61,.82),vec3(1.),smoothstep(-.1,.04,dot(normalize(vs_TEXCOORD1.xyz),_WorldSpaceLightPos0.xyz)))"
    : "surfaceTint";
  mat.fragmentShader = mat.fragmentShader.replace("void main()", "in highp vec3 surfaceTint;\nvoid main()")
    .replace(/texture\(_MainTex, vs_TEXCOORD0.xy\)/g, "(texture(_MainTex, vs_TEXCOORD0.xy)*vec4(sqrt("+tint+"),1.))");
}

// Shade the silhouette in the same view space on skinned and static
// surfaces. The exported light ramps still determine the interior bands.
function toonAccent(mat:T.ShaderMaterial, sketch=false, sharedWeight?:T.IUniform<number>) {
  const out=mat.fragmentShader.match(/\bout \w+ vec4 (SV_Target0);/i)?.[1];
  if (!out || !mat.vertexShader.includes("vec3 normal;") || !/return;\s*\}\s*$/.test(mat.fragmentShader))
    throw new Error("Unexpected cartoon surface pass for "+mat.name);
  const weight=mat.uniforms.inkWeight=sharedWeight ?? {value:sketch?.68:.38};
  if (!sharedWeight) mat.userData.studyFields=[
    slider(sketch?"Pencil pressure":"Rim intensity",sketch?"笔触力度":"轮廓光强度",weight.value,0,1,.01,v=>weight.value=v),
  ];
  mat.vertexShader = mat.vertexShader.replace(/void main\(\)\s*\{/,`
    uniform highp mat3 normalMatrix;
    out highp vec3 toonNormal;
    void main() {
      toonNormal=normalMatrix*normal;`);
  mat.fragmentShader = mat.fragmentShader
    .replace("void main()", "in highp vec3 toonNormal;\nuniform highp float inkWeight;\nvoid main()")
    .replace(/return;\s*\}\s*$/, `
      vec3 N=normalize(toonNormal);
      float facing=abs(N.z);
      float aa=max(.012, fwidth(facing)*.75);
      ${sketch ? `
        float lead=1.-smoothstep(.16-aa,.16+aa,facing);
        float pressure=inkWeight*(1.-smoothstep(-.65,.81,dot(N,vec3(-.83,.42,.36))));
        vec3 ink=vec3(.13,.116,.16);
        vec3 paper=vec3(1.,.968,.90);
        float grey=dot(${out}.rgb,vec3(.299,.587,.114));
        ${out}.rgb=mix(ink,paper,pow(clamp(grey,0.,1.),1.+3.1*pressure)
           *(1.-.75*inkWeight*lead)*(1.-.28*pressure));
      ` : `
        float grazing=1.-smoothstep(.32-aa,.32+aa,facing);
        float side=smoothstep(-.28,.83,N.x+.35*N.y);
        vec3 rim=mix(vec3(.24,.48,.72),vec3(1.,.74,.33),side);
        ${out}.rgb+=rim*inkWeight*(.75*grazing+.33*pow(1.-facing,2.))*(.45+.62*side);
      `}
      return;
    }`);
}

// The two source color passes are unlit texture lookups. Model-space
// textures keep controlling their original masks, with a grazing highlight
// to make the visible side of the rotating mesh readable.
function surfaceLight(material:T.ShaderMaterial) {
  material.vertexShader = material.vertexShader.replace(/void main\(\)\s*\{/, `
    in highp vec3 normal;
    uniform highp mat3 normalMatrix;
    out highp vec3 previewNormal;
    void main() {
      previewNormal = normalMatrix * normal;`);
  material.fragmentShader = material.fragmentShader
    .replace("void main()", "in highp vec3 previewNormal;\nvoid main()")
    .replace(/SV_Target0 = (u_xlat\d);/, `
      highp vec3 n = normalize(previewNormal);
      highp float sky = .5 + .5*n.y;
      highp float lit = max(0.,dot(n,vec3(-.59,.58,.56)));
      highp float spec = pow(max(0.,dot(n,vec3(-.33,.32,.887))),36.);
      highp float rim = pow(1.-abs(n.z),2.);
      SV_Target0 = $1;
      SV_Target0.rgb *= mix(vec3(.19,.23,.36),vec3(.48,.59,.72),sky) + .55*lit;
      SV_Target0.rgb += vec3(.48,.73,1.)*rim*.44 + vec3(.45,.39,.28)*spec;`);
}

export function prepareMaterialStudy(scene:T.Scene, item:Item, materials:T.ShaderMaterial[], root:T.Group) {
  const textures:T.Texture[] = [];
  const source = materials[0];
  let room:(()=>void)|undefined;
  let frame:ReturnType<typeof windowFrame>|undefined;
  function texture(...args:Parameters<typeof bitmap>) {
    const tex = bitmap(...args);
    textures.push(tex);
    return tex;
  }
  function light(x:number,y:number,z:number,power:number) {
    const key = new T.DirectionalLight(0xffffff,power);
    key.position.set(x,y,z);
    scene.userData.unityPreviewLights = [key];
    return key;
  }
  if (item.name==="PlanarShadow") {
    const sun=light(1.05,1.38,.59,1.13);
    scene.userData.showcaseDirection=new T.Vector3(.42,.66,1);
    setInputs(source,{_Height:.004,_Falloff:.19,_ShadowColor:[.028,.046,.11,.9]});
    source.userData.studyFields=[
      slider("Light direction","光源方向",29,-180,180,1,degrees=>{
        const phi=T.MathUtils.degToRad(degrees);
        sun.position.set(1.2*Math.cos(phi),1.38,1.2*Math.sin(phi));
      }),
    ];
  } else if (item.name==="XRay") {
    scene.userData.showcaseDirection = new T.Vector3(.16,.09,1);
    const albedo = texture(1,1,()=>[.89,.94,.97]);
    source.uniforms._MainTex = {value:albedo};
    source.userData.preparePreviewPass = surfaceLight;
    source.fragmentShader = source.fragmentShader.replace("u_xlat0 = u_xlat0.xxxx * _Color;",
      "u_xlat0 = (.25 + .75*sqrt(clamp(u_xlat0.x,0.,1.))) * _Color;");
    setInputs(source,{ _Color:[.12,1,.88,1] });
  } else if (item.name==="Dithering") {
    scene.userData.showcaseDirection = new T.Vector3(.10,.17,1);
    surfaceLight(source);
    // Make coverage change along the knot, with a regular Bayer grid in
    // screen pixels. Pinning the pixel test to UVs distorts it at every bend.
    const fade = texture(512,64,(u,v)=>{
      const a = Math.cos(2*Math.PI*(u-.29)+.37*Math.sin(2*Math.PI*v));
      return [.38+.24*a,.72+.13*a,.98,T.MathUtils.smoothstep(a,-1,.54)*.91+.05];
    });
    fade.wrapT=T.RepeatWrapping;
    setInputs(source,{_MainTex:fade,_DitherSize:2});
    source.fragmentShader = source.fragmentShader.replace(
      "u_xlat0.xy = u_xlat0.xy * _ScreenParams.xy;", "u_xlat0.xy = gl_FragCoord.xy / max(_DitherSize, .5);");
  } else if (item.name==="Fresnel") {
    scene.userData.showcaseDirection = new T.Vector3(.23,.26,1);
    setInputs(source,{_Power:1.08,_Color:[1,.62,.22,1]});
  } else if (item.group==="OutLine") {
    light(-.69,.83,.53,item.name==="OutLine_Fresnel"?1.26:1.62);
    scene.userData.showcaseDirection = new T.Vector3(.12,.085,1);
  } else if (item.name==="DissolveEdgeColorBlendFromPoint") {
    dissolveSurface(source);
    light(-.82,.7,.55,1.26);
    scene.userData.showcaseDirection = new T.Vector3(.41,.07,1);
    const base = texture(1,1,()=>[.65,.65,.68]);
    const ramp = texture(256,1,u=>[1-.84*u**3,(1-u)**3,(1-u)**11]);
    ramp.wrapS = T.ClampToEdgeWrapping;
    setInputs(source,{
      _StartPoint:[-.48,.56,-.12,0], _MaxDistance:2.22, _DistanceEffect:.66,
      _MainTex:base, _RampTex:ramp, _NoiseTex:texture(512,512,erosionNoise()),
      _Gloss:56, _Specular:[.14,.14,.14,1],
    });
  } else if (item.name==="Glass") {
    room=glassRuler(scene,materials,texture);
    setInputs(source,{_RefractColor:[.36,.8,.96,1],_RefractIntensity:.87});
  } else if (/^(PBR_Custom_Reflect_Cube|ReflectionLocal|003_reflection|004_refraction)$/.test(item.name)) {
    room = reflectionRoom(scene,root,item.name,source,texture);
    // These two unlit environment passes add ambient directly, including at
    // 100% reflection. Use the room's dark unlit areas for its ambient floor.
    if (item.name==="003_reflection" || item.name==="004_refraction") {
      scene.userData.unity = {...scene.userData.unity,
        environment:{...scene.userData.unity?.environment,ambientMode:"Flat",ambient:[.044,.053,.074]}};
    }
    scene.userData.showcaseDirection = new T.Vector3(.17,item.name==="004_refraction"?-.064:.135,1);
    setInputs(source,{_Metallic:.94,_Roughness:.15,_RefractRatio:.47,_ReflectAmount:.98,_RefractAmount:.92,_Color:[.45,.64,.8,1]});
  } else if (/^InteriorMapping/.test(item.name)) {
    scene.userData.showcaseDirection = new T.Vector3(.38,.10,1);
    frame = windowFrame(root);
    setInputs(source,{_Tilling:1,_Angle:0});
    if (item.name==="InteriorMappingCubeMap") interiorCubemap(source,texture);
    for (const mat of materials) {
      if (mat.userData.unity?.name==="InteriorMapping_2DAtlas") interiorAtlas(mat,texture);
    }
  } else if (item.name==="LaserMatcap") {
    scene.userData.showcaseDirection = new T.Vector3(-.26,.22,1);
  } else if (item.name==="SimpleMatcap") {
    scene.userData.showcaseDirection = new T.Vector3(.22,.38,1);
    const cap = texture(256,256,(u,v)=>{
      const x=2*u-1,y=2*v-1, z=Math.sqrt(Math.max(0,1-x*x-y*y));
      const rim = (1-z)**2;
      const sheen = Math.exp(-((x+.38+.18*y)**2*89+(y-.42)**2*5));
      const warm = Math.exp(-((x-.72)**2*245+(y+.18)**2*7));
      const tone = .49+.16*y+.23*Math.tanh((y-.12)*17)+.1*Math.cos(8*x+4*z);
      const strip = Math.exp(-((x+.80-.08*y)**2*160+(y+.18)**2*3));
      return [tone*.5+.62*rim+sheen+warm+.5*strip,tone+.75*rim+sheen+.62*warm+strip,
        tone*1.36+.81*rim+sheen+.22*warm+strip];
    });
    cap.wrapS=T.ClampToEdgeWrapping;
    setInputs(source,{_MatcapTex:cap,_Color:[1,1,1,1]});
  } else if (item.name==="PBR_Anisotropy") {
    scene.userData.showcaseDirection=new T.Vector3(.18,.29,1);
    light(-.76,.61,.24,1.19);
    setInputs(source,{_DiffuseColor:[.12,.54,.68,1],_Metallic:.30,_Roughness:.42,_Anisotropy:.91});
    const angle = source.uniforms.fiberAngle = {value:0};
    source.vertexShader = source.vertexShader.replace(/in_TANGENT0\.([xyz]{3})/g, "fiber.$1")
      .replace(/void main\(\)\s*\{/, "uniform float fiberAngle;\nvoid main(){\nvec3 fiber = in_TANGENT0.xyz*cos(fiberAngle)+cross(in_NORMAL0.xyz,in_TANGENT0.xyz)*in_TANGENT0.w*sin(fiberAngle);");
    source.userData.studyFields = [slider("Fiber angle","纤维方向（度）",0,-90,90,1,v=>angle.value=v*Math.PI/180)];
  } else if (item.name==="PBR_Custom" || item.name==="LcLStandardPBR") {
    setInputs(source,{_DiffuseColor:[.95,.57,.31,1],_Metallic:.94,_Roughness:item.name==="PBR_Custom"?.72:.39});
    light(-.67,.8,.62,.88);
  } else if (item.name==="BumpedSpecular") {
    const normal=texture(512,256,(u,v)=>{
      const a = 2*Math.PI*(18*u+.46*Math.sin(8*Math.PI*v));
      const relief = .115*Math.sin(a)+.024*Math.sin(4*a);
      return [.5+relief,.5+relief*Math.cos(8*Math.PI*v),1];
    });
    light(-1,.33,.53,1.1);
    setInputs(source,{_BumpMap:normal,_BumpMap_ST:[1,1,0,0],_Gloss:54,_Color:[.29,.60,.67,1],_Specular:[.95,.84,.67,1]});
  } else if (item.name==="SkyCubemapBlur") {
    // The sky shader expects a sphere at the origin. Preview surfaces rest
    // on y=0, which displaces the pole into the visible front hemisphere.
    source.vertexShader=source.vertexShader.replace("vs_TEXCOORD0.xyz = in_POSITION0.xyz;", "vs_TEXCOORD0.xyz = in_POSITION0.xyz - vec3(0.,1.2,0.);");
    source.side=T.FrontSide;
    source.depthWrite=true;
    source.uniforms._Tex.value.wrapS=T.RepeatWrapping;
    source.uniforms._Tex.value.needsUpdate=true;
    setInputs(source,{_Blur:.7,_Exposure:1.04,_Rotation:24});
  } else if (item.group==="SubsurfaceScattering" || item.name==="PBR_SSS") {
    scene.userData.showcaseDirection = new T.Vector3(.24,.41,1);
    if (item.name==="PBR_SSS") light(-.86,.61,.71,1.46);
    else light(-.55,.38,-1,1.04);
    const red = item.name==="PBR_SSS" || item.name==="FastSubfaceScattering" && item.kind==="shader";
    const albedo = texture(256,128, (u,v) => {
      const a = u*Math.PI*2;
      const veins = Math.sin(4*a+18*v+1.5*Math.sin(8*a-12*v)) + .45*Math.cos(13*a+45*v);
      const grain = Math.sin(27*a+31*v+2.7*veins);
      const depth = lotusTransmission(u,v);
      const val = (red ? .82 : .67) + .095*veins + .026*grain + .31*depth;
      if (red) return [val,val*.94,val*.85];
      return [val*.91,val,val+.13*depth];
    });
    materials.forEach((mat,i) => {
      const wax = red || i===1;
      setInputs(mat, {
        _MainTex:albedo, _MainTex_ST:[1,1,0,0],
        _BaseColor:wax?[.86,.25,.08,1]:[.24,.68,.55,1],
        _Specular:[.44,.48,.46,1], _Gloss:86,
        _ScatterColor:wax?[1,.26,.06,1]:[.26,.94,.71,1],
        _ThicknessPower:1.52, _WrapValue:.74, _DistortionBack:.27, _PowerBack:1.55, _ScaleBack:.92,
        _InteriorColor:wax?[.98,.29,.07,1]:[.14,.72,.59,1], _InteriorColorPower:3.25,
        _RimPower:1.48, _ScaleFont:.5, _DistortionFont:.26, _PowerFont:2, _FrontSssIntensity:.6,
        _DiffuseColor:[.97,.51,.28,1], _SpecularColor:[.48,.44,.38,1],
        _ScatterAmt:[.62,.18,.074,1], _Roughness:.43, _ScatterPower:3.1, _Metallic:0,
      });
      if (item.name==="PBR_SSS") {
        // The imported lighting contains a single direct light. Add the
        // sky-side scattering through the thin rim of the shared lotus bowl.
        mat.uniforms.lotusLight={value:texture(256,128,(u,v)=>[lotusTransmission(u,v),0,0])};
        mat.fragmentShader = mat.fragmentShader.replace("void main()", "uniform sampler2D lotusLight;\nvoid main()")
          .replace("SV_TARGET0 = u_xlat4;", `
            float thin = texture(lotusLight, vs_TEXCOORD0.xy).r;
            vec3 transmit = vec3(1.)-exp(-max(_ScatterAmt,vec3(0.))*max(_ScatterPower,0.)*thin);
            u_xlat4.rgb += vec3(.49,.56,.59)*transmit + vec3(.06,.063,.08);
            SV_TARGET0 = u_xlat4;`);
      }
      if (mat.uniforms._ThicknessTex) {
        mat.uniforms._ThicknessTex.value = texture(256,128,(u,v) => {
          const weight = lotusTransmission(u,v);
          return [weight,weight,weight];
        });
      }
      if (item.name==="FastSubfaceScattering3") pointFill(mat);
    });
  } else if (item.name==="PencilSketch") {
    light(-.85,.45,.49,1.02);
    scene.userData.showcaseDirection=new T.Vector3(-.38,.045,1);
    for (const mat of materials) toonAccent(mat,true);
  } else if (/^(NPR|SimpleToon|ToonOutline|SimpleColorGradation|ToonShader2?)$/.test(item.name)) {
    const warm=item.name==="SimpleToon" || item.name==="SimpleColorGradation";
    scene.userData.showcaseDirection=new T.Vector3(warm?-.34:.38,.063,1);
    light(-1,.67,.51,item.name==="NPR"?1.18:.93);
    for (const mat of materials) {
      if (item.name==="ToonShader2") {
        const desc = mat.userData.unity;
        mat.userData.unity = {...desc, keywords:[...new Set([...desc.keywords, "_USE_SECOND_LEVELS_ON"])]};
      }
      if (toonPalette(item)) {
        toonSurface(mat);
        mat.userData.preparePreviewPass = (pass:T.ShaderMaterial) => {
          toonSurface(pass);
          // The face preset draws the outline first, then shades the surface.
          // Both passes belong to one inspector and share its rim setting.
          if (pass.fragmentShader.includes("texture(_FaceSDFTex,")) {
            toonAccent(pass, false, mat.uniforms.inkWeight);
          }
        };
      }
      toonAccent(mat);
      setInputs(mat,{
        _LineColor:[.065,.10,.18,1], _OutlinePower:.006, _Metallic:0, _Roughness:.57,
        _Color:[.92,.94,.97,1], _ShadowColor:[.42,.55,.77,1],
        _DiffuseColor:[.70,.81,.97,1], _DiffuseSmooth:.35, _FillLightingScale:.48,
        _FillLightingPower:1.32, _SSSScale:.15, _SSSColor:[.37,.55,.71,1],
        _DiffuseColorHigh:[1,.85,.59,1], _DiffuseColorMid:[.81,.46,.26,1], _DiffuseColorLow:[.38,.18,.22,1],
        _ShadowThreshold1:item.name==="SimpleColorGradation"?.76:.42, _ShadowThreshold2:warm?.52:.72,
        _ShadowSmoothness:.028, _ShadowColor1:item.name==="ToonShader2"?[.56,.64,.82,1]:[.34,.47,.67,1],
        _ShadowColor2:[.19,.28,.49,1], _SpecularPower:27, _SpecularThreshold:.68,
        _SpecularSmoothness:.1, _SpecularColor:[.28,.32,.36,1], _SpecBlend:.5,
        _TintHighColor:[1,.90,.69,1], _TintMedColor:[.73,.52,.54,1], _TintLowColor:[.48,.52,.77,1],
        _TintHighOffset:0, _TintMedOffset:0, _TintLowOffset:0,
      });
      if (item.name==="SimpleToon") {
        // The shader samples high, middle and shadow weights from R, G, B.
        const ramp = texture(128,32,(u,v)=>[
          T.MathUtils.smoothstep(u,.59,.69),
          1-T.MathUtils.smoothstep(u,.56+.16*v,.62+.16*v),
          1-T.MathUtils.smoothstep(u,.19+.22*v,.24+.22*v),
        ]);
        ramp.wrapS=T.ClampToEdgeWrapping;
        mat.uniforms._DiffuseRamp.value = ramp;
      } else if (item.name==="ToonOutline" && mat.uniforms._ShadowRamp) {
        const ramp = texture(128,1,u=>u<.29?[.24,.33,.55]:u<.58?[.54,.65,.81]:[1,.97,.86]);
        ramp.wrapS=T.ClampToEdgeWrapping;
        // Packed red selects soft, hard or metallic highlights in the source
        // pass. A constant mask bypasses all three controls on the mannequin.
        const lightMap = texture(128,1,u=>[u<.34?.5:u<.7?.76:1,.42,.72]);
        const metal = texture(128,1,u=>{
          const band = .5+.5*Math.cos(2*Math.PI*(u-.18));
          return [band*band,0,0];
        });
        const cool = mat.userData.unity?.name === "PrintBody";
        // The second and third bands multiply. PrintBody shipped with both
        // widths at zero, which hid its hard highlight even while editing it.
        if (cool) setInputs(mat,{ _StepSpecularWidth2:.17, _StepSpecularWidth3:.026 });
        setInputs(mat,{ _ShadowRamp:ramp, _LightMap:lightMap, _MetalMap:metal, _TestMode:0,
          _MainTex:texture(1,1,()=>cool?[.57,.85,.99]:[.95,.80,.65]), _RampLerp:1, _RampOffset:0,
          _LightThreshold:.22, _ShadowRampLerp:1, _MetalMapV:.52, _MetalMapIntensity:.14,
          _EmissionColor:[.015,.019,.04,1], _OutlinePower:.009 });
      }
    }
  }
  // A reference draw shares every live uniform except the one under test.
  // It has no inspector or additional passes of its own.
  const overrides = item.name==="PBR_SSS" ? {_ScatterAmt:new Float32Array([.0001,.0001,.0001])}
    : item.name==="PBR_Custom" ? {_Roughness:.13}
    : item.name==="LcLStandardPBR" ? {_Metallic:0}
    : item.name==="BumpedSpecular" ? {_BumpMap:texture(1,1,()=>[.5,.5,1])}
    : item.name==="SkyCubemapBlur" ? {_Blur:0} : undefined;
  let reference:T.RawShaderMaterial | undefined;
  if (overrides && Object.keys(overrides).every(k=>source.uniforms[k])) {
    scene.userData.pairedSamples=true;
    const uniforms = {...source.uniforms};
    for (const [key,value] of Object.entries(overrides)) uniforms[key]={value};
    reference = new T.RawShaderMaterial({uniforms, glslVersion:source.glslVersion, side:source.side,
      vertexShader:source.vertexShader, fragmentShader:source.fragmentShader, toneMapped:false});
    reference.onBeforeCompile = source.onBeforeCompile;
    reference.userData.referenceShader = source.userData.unity?.shaderPath;
    reference.onBeforeRender = source.onBeforeRender;
    reference.defaultAttributeValues = source.defaultAttributeValues;
  }
  return {reference,frame, dispose(){room?.();frame?.dispose();reference?.dispose();for(const map of textures)map.dispose();}};
}
