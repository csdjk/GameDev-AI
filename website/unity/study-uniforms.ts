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
      "u_xlat1.yz = u_xlat0.xy + vec2(-0.5, -0.5);","u_xlat1.yz = (u_xlat0.xy - .5) / diskRadius;");
    bind("corona","Corona radiance","日冕亮度",1,0,3,.05,
      "vec3(0.800000012, 0.649999976, 0.300000012)","(corona*vec3(.8,.65,.3))");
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
    bind("fogSpread","Volume spread","雾团扩展范围",1.7,.3,3,.05,
      "vec2(1.70000005, 1.70000005)","vec2(fogSpread)");
    bind("fogScatter","Scattering gain","雾光散射",1.5,0,4,.05,
      "u_xlat2.xyz * vec3(1.5, 1.5, 1.5)","u_xlat2.xyz * fogScatter");
  } else if (lesson==="ScreenCapture") {
    bind("captureWave","Surface displacement","采集面起伏",.2,0,.6,.01,
      "u_xlat0.x * 0.200000003;","u_xlat0.x * captureWave;");
    bind("captureFrequency","Surface frequency","采集面波纹频率",2,0,10,.1,
      "u_xlat0.x * 2.0 + _Time.z","u_xlat0.x * captureFrequency + _Time.z");
  }
  return fields;
}
