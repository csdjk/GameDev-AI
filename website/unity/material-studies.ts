import * as T from "three";
import { lotusTransmission } from "../catalog/lotus-bowl";
import { glassRuler } from "./glass-ruler";
import { slider } from "./behaviors/types";
import { reflectionRoom, windowFrame, interiorCubemap } from "./study-room";
import type { Item } from "./index-types";

function bitmap(width:number, height:number, sample:(u:number,v:number)=>number[]) {
  const pixels = new Uint8Array(width*height*4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const rgb = sample((x+.5)/width, (y+.5)/height);
    const start = (y*width+x)*4;
    for (let c=0; c<3; c++) pixels[start+c] = Math.round(255 * T.MathUtils.clamp(rgb[c],0,1));
    pixels[start+3]=255;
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

// Quantize only the exported lighting terms. Keep the original albedo, UVs,
// dissolve mask and ember ramp, including when switching preview meshes.
function quinnDissolveSurface(mat:T.ShaderMaterial) {
  const base = "u_xlat1.xyz = texture(_MainTex, vs_TEXCOORD0.xy).xyz;";
  if (!mat.fragmentShader.includes(base)) throw new Error("Point dissolve surface pass has changed");
  mat.uniforms.quinnCel = {value:false};
  mat.fragmentShader = mat.fragmentShader.replace("void main()", "uniform bool quinnCel;\nvoid main()")
    .replace(base, base + `
    if (quinnCel) {
      float light = u_xlat4.x;
      float aa = max(.015, .5 * fwidth(light));
      u_xlat4.x = .38 + .28 * smoothstep(.54-aa, .54+aa, light)
                      + .29 * smoothstep(.80-aa, .80+aa, light);
      u_xlat8 = .64 * smoothstep(.42, .55, u_xlat8);
    }`);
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
  }
  if (item.name==="DissolveEdgeColorBlendFromPoint") {
    quinnDissolveSurface(source);
    scene.userData.showcaseDirection = new T.Vector3(.32,.08,1);
    const base = texture(1,1,()=>[.65,.65,.68]);
    const ramp = texture(256,1,u=>[1-.84*u**3,.084+.9*(1-u)**3,.012+.59*(1-u)**10]);
    ramp.wrapS = T.ClampToEdgeWrapping;
    setInputs(source,{
      _StartPoint:[-.5,.375,-.125,0], _MaxDistance:2, _DistanceEffect:.74,
      _MainTex:base, _RampTex:ramp, _NoiseTex:texture(512,512,erosionNoise()),
      _Gloss:56, _Specular:[.14,.14,.14,1],
    });
  } else if (item.name==="Glass") {
    room=glassRuler(scene,materials,texture);
  } else if (/^(PBR_Custom_Reflect_Cube|ReflectionLocal|003_reflection|004_refraction)$/.test(item.name)) {
    room = reflectionRoom(scene,root,item.name,source,texture);
    scene.userData.showcaseDirection = new T.Vector3(.08,.10,1);
    setInputs(source,{_Metallic:.94,_Roughness:.10,_RefractRatio:.65,_ReflectAmount:.94,_RefractAmount:.96});
  } else if (/^InteriorMapping/.test(item.name)) {
    scene.userData.showcaseDirection = new T.Vector3(.38,.10,1);
    frame = windowFrame(root);
    setInputs(source,{_Tilling:1,_Angle:0});
    if (item.name==="InteriorMappingCubeMap") interiorCubemap(source,texture);
  } else if (item.name==="LaserMatcap") {
    scene.userData.showcaseDirection = new T.Vector3(-.26,.22,1);
  } else if (item.name==="SimpleMatcap") {
    scene.userData.showcaseDirection = new T.Vector3(.1,.32,1);
    const cap = texture(256,256,(u,v)=>{
      const x=2*u-1,y=2*v-1, z=Math.sqrt(Math.max(0,1-x*x-y*y));
      const rim = (1-z)**2;
      const sheen = Math.exp(-((x+.38+.18*y)**2*89+(y-.42)**2*5));
      const warm = Math.exp(-((x-.72)**2*245+(y+.18)**2*7));
      const tone = .49+.08*y+.15*Math.tanh((y-.12)*14);
      return [tone*.71+.6*rim+sheen+warm,tone+.63*rim+sheen+.51*warm,tone*1.31+.62*rim+sheen+.16*warm];
    });
    cap.wrapS=T.ClampToEdgeWrapping;
    setInputs(source,{_MatcapTex:cap,_Color:[1,1,1,1]});
  } else if (item.name==="PBR_Anisotropy") {
    light(-.76,.61,.24,1.24);
    setInputs(source,{_DiffuseColor:[.12,.54,.68,1],_Metallic:.30,_Roughness:.42,_Anisotropy:.91});
    const angle = source.uniforms.fiberAngle = {value:0};
    source.vertexShader = source.vertexShader.replace(/in_TANGENT0\.([xyz]{3})/g, "fiber.$1")
      .replace(/void main\(\)\s*\{/, "uniform float fiberAngle;\nvoid main(){\nvec3 fiber = in_TANGENT0.xyz*cos(fiberAngle)+cross(in_NORMAL0.xyz,in_TANGENT0.xyz)*in_TANGENT0.w*sin(fiberAngle);");
    source.userData.studyFields = [slider("Fiber angle","纤维方向（度）",0,-90,90,1,v=>angle.value=v*Math.PI/180)];
  } else if (item.name==="PBR_Custom" || item.name==="LcLStandardPBR") {
    setInputs(source,{_DiffuseColor:[.98,.61,.35,1],_Metallic:.95,_Roughness:item.name==="PBR_Custom"?.68:.32});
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
    setInputs(source,{_Blur:.79,_Exposure:.95,_Rotation:0});
  } else if (item.group==="SubsurfaceScattering" || item.name==="PBR_SSS") {
    scene.userData.showcaseDirection = new T.Vector3(.10,.32,1);
    if (item.name==="PBR_SSS") light(-1,.31,.60,1.55);
    else light(-.55,.38,-1,1.04);
    const red = item.name==="PBR_SSS" || item.name==="FastSubfaceScattering" && item.kind==="shader";
    const albedo = texture(256,128, (u,v) => {
      const a = u*Math.PI*2;
      const veins = Math.sin(4*a+18*v+1.5*Math.sin(8*a-12*v)) + .45*Math.cos(13*a+45*v);
      const val = red ? .97 : .87+.07*veins;
      return [val,val,val];
    });
    materials.forEach((mat,i) => {
      const wax = red || i===1;
      setInputs(mat, {
        _MainTex:albedo, _MainTex_ST:[1,1,0,0],
        _BaseColor:wax?[.83,.19,.08,1]:[.34,.85,.67,1],
        _Specular:[.44,.48,.46,1], _Gloss:86,
        _ScatterColor:wax?[1,.26,.06,1]:[.26,.94,.71,1],
        _ThicknessPower:1.52, _WrapValue:.74, _DistortionBack:.27, _PowerBack:1.55, _ScaleBack:.92,
        _InteriorColor:wax?[.98,.24,.06,1]:[.13,.82,.58,1], _InteriorColorPower:3.8,
        _RimPower:1.48, _ScaleFont:.5, _DistortionFont:.26, _PowerFont:2, _FrontSssIntensity:.6,
        _DiffuseColor:[1,.31,.16,1], _SpecularColor:[.43,.4,.35,1],
        _ScatterAmt:[.92,.065,.03,1], _Roughness:.55, _ScatterPower:3.8, _Metallic:0,
      });
      if (mat.uniforms._ThicknessTex) {
        mat.uniforms._ThicknessTex.value = texture(256,128,(u,v) => {
          const weight = lotusTransmission(u,v);
          return [weight,weight,weight];
        });
      }
      if (item.name==="FastSubfaceScattering3") pointFill(mat);
    });
  } else if (/^(NPR|SimpleToon|ToonOutline|SimpleColorGradation|ToonShader2?)$/.test(item.name)) {
    light(-1,.54,.47,.96);
    for (const mat of materials) {
      if (item.name==="ToonShader2") {
        const desc = mat.userData.unity;
        mat.userData.unity = {...desc, keywords:[...new Set([...desc.keywords, "_USE_SECOND_LEVELS_ON"])]};
      }
      if (toonPalette(item)) {
        toonSurface(mat);
        mat.userData.preparePreviewPass = toonSurface;
      }
      setInputs(mat,{
        _LineColor:[.065,.10,.18,1], _OutlinePower:.0045, _Metallic:0, _Roughness:.57,
        _Color:[.92,.94,.97,1], _ShadowColor:[.42,.55,.77,1],
        _DiffuseColor:[.70,.81,.97,1], _DiffuseSmooth:.35, _FillLightingScale:.32,
        _FillLightingPower:1.32, _SSSScale:.15, _SSSColor:[.37,.55,.71,1],
        _DiffuseColorHigh:[1,.85,.59,1], _DiffuseColorMid:[.81,.46,.26,1], _DiffuseColorLow:[.38,.18,.22,1],
        _ShadowThreshold1:item.name==="SimpleColorGradation"?.68:.37, _ShadowThreshold2:.66,
        _ShadowSmoothness:.028, _ShadowColor1:item.name==="ToonShader2"?[.56,.64,.82,1]:[.34,.47,.67,1],
        _ShadowColor2:[.25,.35,.53,1], _SpecularPower:23, _SpecularThreshold:.68,
        _SpecularSmoothness:.1, _SpecularColor:[.28,.32,.36,1], _SpecBlend:.5,
        _TintHighColor:[1,.90,.69,1], _TintMedColor:[.73,.52,.54,1], _TintLowColor:[.48,.52,.77,1],
        _TintHighOffset:0, _TintMedOffset:0, _TintLowOffset:0,
      });
      if (item.name==="SimpleToon") {
        const ramp = texture(128,32,(u,v)=>[1,1-T.MathUtils.smoothstep(u,.56+.16*v,.62+.16*v),
          1-T.MathUtils.smoothstep(u,.19+.22*v,.24+.22*v)]);
        ramp.wrapS=T.ClampToEdgeWrapping;
        mat.uniforms._DiffuseRamp.value = ramp;
      } else if (item.name==="ToonOutline" && mat.uniforms._ShadowRamp) {
        const ramp = texture(128,1,u=>u<.29?[.24,.33,.55]:u<.58?[.54,.65,.81]:[1,.97,.86]);
        ramp.wrapS=T.ClampToEdgeWrapping;
        setInputs(mat,{ _ShadowRamp:ramp, _LightMap:texture(1,1,()=>[.36,.42,.72]),
          _MainTex:texture(1,1,()=>[.95,.80,.65]), _RampLerp:1, _RampOffset:0,
          _LightThreshold:.22, _ShadowRampLerp:1, _MetalMapIntensity:.05,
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
