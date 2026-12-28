import type { ShaderMaterial } from "three";
import { slider } from "./behaviors/types";
import type { Edit } from "./material-inputs";

// These examples have literals instead of Properties. Promote only the
// authored coefficients at their use sites, not the exported source asset.
export function studyUniforms(material: ShaderMaterial, lesson:string) {
  const fields: Edit[]=[];
  const stage = lesson === "ScreenCapture" ? "vertexShader" : "fragmentShader";
  function bind(key:string, en:string, zh:string, initial:number, lo:number, hi:number, step:number,
    expression:string, replacement:string) {
    const source=material[stage];
    if (!source.includes(expression) || !source.includes("void main()"))
      throw new Error("Unrecognized "+lesson+" shader input: "+key);
    const uniform = {value:initial};
    material.uniforms[key]=uniform;
    material[stage]=source.replaceAll(expression,replacement)
      .replace("void main()", "uniform highp float "+key+";\nvoid main()");
    fields.push(slider(en,zh,initial,lo,hi,step,v=>{uniform.value=v;}));
  }
  if (lesson==="sun") {
    bind("diskRadius","Solar radius","日轮半径",1,.4,1.5,.01,
      "u_xlat1.yz = u_xlat0.xy + vec2(-0.5, -0.5);","u_xlat1.yz = (u_xlat0.xy - .5) / (diskRadius * min(1.,.96*_ScreenParams.x/_ScreenParams.y));");
    bind("corona","Corona radiance","日冕亮度",1,0,3,.05,
      "vec3(0.800000012, 0.649999976, 0.300000012)","(corona*vec3(.8,.65,.3))");
    // Sample the source disk before its noise warp, while the radius and
    // angular coverage still refer to the same projected sphere.
    bind("limbDarkening","Limb darkening","日面边缘暗化",.72,0,1,.01,
      "u_xlatb21 = u_xlat2.z<u_xlat3.x;", `
      float solarR=u_xlat2.z/max(.001,u_xlat3.x);
      float mu=sqrt(max(0.,1.-solarR*solarR));
      float photosphere=1.-limbDarkening*(1.-mu);
      u_xlatb21 = u_xlat2.z<u_xlat3.x;`);
    bind("granulation","Solar granulation","日面颗粒",.74,0,1.5,.01,
      "SV_Target0.xyz = u_xlat0.xyz;", `
      vec3 solar=max(u_xlat0.xyz,vec3(0.));
      vec2 p=(vs_TEXCOORD0.xy/vs_TEXCOORD0.w-.5)*_ScreenParams.xy/_ScreenParams.y/(diskRadius*min(1.,.96*_ScreenParams.x/_ScreenParams.y));
      float angle=atan(p.y,p.x+.000001);
      vec2 cell=p*2.7+vec2(.027,-.011)*_Time.y;
      vec2 warp=texture(iChannel0,cell*.61).rg;
      float grain=texture(iChannel0,1.89*cell+.085*warp).r;
      float streak=sin(17.*angle+.39*_Time.y+3.6*sin(9.*angle-_Time.y*.21));
      float prominence=pow(.5+.5*streak,4.)*exp(-abs(solarR-1.025)*18.);
      float limb=1.-smoothstep(.978,1.012,solarR);
      vec3 disc=solar*vec3(.99,.69,.38)*(.55+.54*photosphere);
      disc*=1.+granulation*(grain-.52)*.68;
      disc+=vec3(.21,.079,.017)*exp(-abs(solarR-.99)*31.);
      vec3 air=solar*vec3(.82,.69,.51)*(.24+.76*exp(-max(.0,solarR-1.)*3.8));
      air+=vec3(.88,.27,.052)*corona*prominence;
      air+=vec3(.012,.015,.037);
      vec3 hdr=mix(air,disc,limb);
      SV_Target0.xyz = hdr/(1.+.22*hdr);`);
  } else if (lesson==="sea") {
    // Separate the source camera's roll from the wave clock.
    bind("seaRoll","Horizon roll","地平线倾角",.035,0,1,.005,
      "u_xlat11.x = u_xlat2.x * 0.200000003 + 0.300000012;",
      "u_xlat11.x = seaRoll * (u_xlat2.x * .2 + .3);");
    // Apply the same frequency and amplitude to marching AND normal samples.
    bind("seaFrequency","Wave frequency","海浪频率",.16,.05,.4,.005,"0.159999996","seaFrequency");
    bind("seaHeight","Wave amplitude","海浪振幅",.6,.1,1.2,.01,"0.600000024","seaHeight");
    bind("seaSpeed","Wave speed","海浪速度",.8,0,2,.05,"_Time.y * 0.800000012","_Time.y * seaSpeed");
  } else if (lesson==="fog") {
    // Keep the lit opening in the portrait crop. The vignette still uses
    // the unshifted screen coordinates in zw.
    material.fragmentShader=material.fragmentShader.replace(
      "u_xlat0 = u_xlat0 / _ScreenParams.yyxy;", `
        u_xlat0 = u_xlat0 / _ScreenParams.yyxy;
        float narrow=1.-smoothstep(.41,1.64,_ScreenParams.x/_ScreenParams.y);
        u_xlat0.xy *= 1.+.44*narrow;
        u_xlat0.x += .47*narrow;`);
    bind("fogSpread","Volume spread","雾团扩展范围",1.7,.3,3,.05,
      "vec2(1.70000005, 1.70000005)","vec2(fogSpread)");
    bind("fogScatter","Scattering gain","雾光散射",1.5,0,4,.05,
      "u_xlat2.xyz * vec3(1.5, 1.5, 1.5)","u_xlat2.xyz * fogScatter");
    bind("mistContrast","Mist contrast","雾层对比",1.28,.5,2,.01,
      "u_xlat1.xyz = clamp(u_xlat1.xyz, 0.0, 1.0);", `
      u_xlat1.xyz = max(vec3(.00001),(u_xlat1.xyz-.11)*mistContrast+.11);
      u_xlat1.xyz /= 1.+.15*u_xlat1.xyz;`);
    bind("mistTint","Twilight tint","暮色浓度",.86,0,1,.01,
      "SV_Target0.xyz = u_xlat0.xyz;", `
      vec3 radiance=u_xlat0.xyz;
      float mist=dot(radiance,vec3(.31,.56,.13));
      vec3 night=mix(vec3(.025,.032,.13),vec3(.064,.35,.51),smoothstep(.04,.33,mist));
      vec3 blue=mix(night,vec3(.48,.72,.79),smoothstep(.26,.59,mist));
      vec3 warm=mix(blue,vec3(1.19,.75,.43),smoothstep(.48,.83,mist));
      float glow=smoothstep(.69,1.18,mist);
      vec3 silver=mix(warm,vec3(1.28,1.18,.87),glow);
      silver+=.45*(radiance-mist);
      SV_Target0.xyz=mix(radiance,silver,mistTint);`);
  } else if (lesson==="ScreenCapture") {
    bind("captureWave","Surface displacement","采集面起伏",.2,0,.6,.01,
      "u_xlat0.x * 0.200000003;","u_xlat0.x * captureWave;");
    bind("captureFrequency","Surface frequency","采集面波纹频率",2,0,10,.1,
      "u_xlat0.x * 2.0 + _Time.z","u_xlat0.x * captureFrequency + _Time.z");
  }
  return fields;
}
