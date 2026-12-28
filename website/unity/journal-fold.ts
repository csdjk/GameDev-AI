import * as T from "three";

// The exported vertex stages both hinge at -5. Twist the free corner after
// evaluating the original wavelength, keeping the spine and resting poses flat.
const curl = /* glsl */ `
    float reach = smoothstep(0.,10.,u_xlat0.y);
    float tip = u_xlat2.x * reach * (.6+.4*_WaveLength);
    u_xlat0.z += tip*(.105*position.z-.54*reach);
`;
const shade = /* glsl */ `
    vec3 normal = normalize(cross(dFdx(leafPosition),dFdy(leafPosition)));
    float facing = abs(dot(normal,normalize(vec3(-.52,1.,.24))));
    float along = leafUV.x;
    float hinge = .83+.17*smoothstep(0.,.087,along);
    float edge = min(min(along,1.-along),min(leafUV.y,1.-leafUV.y));
    float gloss = pow(max(0.,facing),8.);
    SV_Target0.rgb *= hinge*(.76+.24*facing);
    SV_Target0.rgb += vec3(1.,.86,.58)*(.065*gloss+.12*(1.-smoothstep(0.,.004,edge)));
`;
function bend(material: T.ShaderMaterial) {
  material.vertexShader=material.vertexShader
    .replace("void main()", "out highp vec3 leafPosition;\nout highp vec2 leafUV;\nvoid main()")
    .replace("u_xlat1.y = dot(u_xlat2.xy, u_xlat0.yz);",curl+"$&")
    .replace("u_xlat1.z = in_POSITION0.z;","$&\n    leafPosition = u_xlat1.xyz; leafUV = uv;");
  material.fragmentShader=material.fragmentShader
    .replace("void main()", "in highp vec3 leafPosition;\nin highp vec2 leafUV;\nvoid main()")
    .replace("SV_Target0 = u_xlat0 * _Color;","$&"+shade);
}

export function foldJournal(leaf:T.ShaderMaterial) {
  const {vertexShader,fragmentShader}=leaf;
  const preview=leaf.userData.preparePreviewPass;
  bend(leaf);
  leaf.userData.preparePreviewPass=(pass:T.ShaderMaterial,index:number)=>{
    preview?.(pass,index);
    if (index===1) bend(pass);
  };
  return () => {
    leaf.userData.preparePreviewPass=preview;
    leaf.vertexShader=vertexShader;
    leaf.fragmentShader=fragmentShader;
  };
}

// Project the curled edge onto each flat spread. Near the spine the leaf
// contacts the page. The penumbra broadens as the paper rises.
export function receivePageShadow(material:T.MeshBasicMaterial, side:number, leaf:T.ShaderMaterial) {
  material.customProgramCacheKey=()=>"journal-"+side;
  material.onBeforeCompile=shader=>{
    shader.uniforms.turnAngle=leaf.uniforms._Angle;
    shader.uniforms.wavelength=leaf.uniforms._WaveLength;
    shader.fragmentShader="uniform float turnAngle, wavelength;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", /* glsl */ `
        #include <map_fragment>
        float theta=radians(turnAngle);
        float s=sin(theta), c=cos(theta);
        float wave=s*(sin(10.*wavelength)+(.6+.4*wavelength)*(1.47*(.5-vMapUv.y)-.54));
        float edge=10.*(c+.5*s)+wave*(.5*c-s);
        float height=max(0.,10.*s+wave*c);
        float x=(.5-vMapUv.x)*10.+${(side*5).toFixed(2)};
        float width=.13+.16*height;
        float shade=smoothstep(min(edge,0.)-width,min(edge,0.)+width,x)
          *(1.-smoothstep(max(0.,edge)-width,max(0.,edge)+width,x));
        float seam=exp(-1.8*abs(x));
        diffuseColor.rgb *= 1.-vec3(.49,.55,.58)*shade*(1.-.035*height)-.18*seam;
      `);
  };
}
