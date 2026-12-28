import * as T from "three";
import { dressPond } from "./pond-bank";
import { slider } from "./behaviors/types";
import type { SceneResources } from "./viewer";

// A depth difference alone misses the contact on the viewer-facing side of
// a floating prop. Intersect the water plane with its moving silhouette too.
export function contactFoam(data:SceneResources) {
  const nodes = ["Log","Cube","Sphere"].map(name=>data.nodes[data.manifest.nodes.findIndex(n=>n.name===name)]);
  const material = [...data.materials.values()].find(m=>m instanceof T.ShaderMaterial && m.uniforms._FoamDistance);
  if (!(material instanceof T.ShaderMaterial)) throw Error("Missing CartoonWater foam pass");
  // Reveal the grain below the painted log and the sand below the beach tint.
  // The depth pass must still see both surfaces when a tint is transparent.
  for (const surface of data.materials.values()) {
    if (!(surface instanceof T.ShaderMaterial)) continue;
    if (surface.userData.unity?.name === "Log") {
      surface.fragmentShader = surface.fragmentShader.replace("u_xlat0 = u_xlat0 * _Color;", `
        float grain = dot(u_xlat0.rgb, vec3(.2126,.7152,.0722));
        u_xlat0.rgb = mix(vec3(grain), u_xlat0.rgb * _Color.rgb, _Color.a);`);
    } else if (surface.userData.unity?.name === "Shoreline") {
      surface.fragmentShader = surface.fragmentShader.replaceAll("* _DiffuseColor",
        "* mix(vec4(1.),_DiffuseColor,_DiffuseColor.a)");
    }
  }
  const bounds = new T.Box3();
  const centers=nodes.map(()=>new T.Vector3()), radii=nodes.map(()=>new T.Vector3());
  Object.assign(material.uniforms,{foamCenter:{value:centers},foamRadius:{value:radii}});
  const focus=material.uniforms.sunFocus={value:.83};
  material.userData.studyFields=[
    slider("Pool caustics","池底焦散",focus.value,0,1.6,.01,v=>focus.value=v),
  ];
  material.uniforms._ShallowColor.value.set([.21,.88,.74]);
  material.uniforms._DeepColor.value.set([.045,.37,.60]);
  material.uniforms._DepthMaxDistance.value=.43;
  material.uniforms._WaterAlpha.value=.66;
  const render=material.onBeforeRender;
  material.onBeforeRender=function(...args) {
    render.apply(this,args);
    for (let i=0;i<nodes.length;i++) {
      bounds.setFromObject(nodes[i]);
      bounds.getCenter(centers[i]);
      bounds.getSize(radii[i]).multiplyScalar(.5);
    }
  };
  material.vertexShader=material.vertexShader.replace("void main()", "out highp vec3 pondPoint;\nvoid main()")
    .replace("u_xlat1 = u_xlat0.yyyy", "pondPoint=u_xlat0.xyz*vec3(1.,1.,-1.);\n    u_xlat1 = u_xlat0.yyyy");
  material.fragmentShader=material.fragmentShader.replace("void main()", `
    in highp vec3 pondPoint;
    uniform vec3 foamCenter[3],foamRadius[3];
    uniform highp float sunFocus;
    float foldedSun(vec2 st) {
      vec2 q=st+.75*sin(st.yx*1.31+_Time.y*.86)+.44*cos(st.xy*1.82-_Time.y);
      float d=sin(q.x)+cos(q.y)+.61*sin(q.x*1.16-q.y*.92+.44*_Time.y);
      return 1.-smoothstep(.01,.27,abs(d));
    }
    float contactDistance() {
      vec3 logAxis = abs(pondPoint - foamCenter[0]), r = foamRadius[0];
      vec2 logEdge = r.x>r.z
        ? vec2(logAxis.x-r.x,length(logAxis.yz)-r.z)
        : vec2(logAxis.z-r.z,length(logAxis.xy)-r.x);
      vec3 block = abs(pondPoint - foamCenter[1]) - foamRadius[1];
      float ball = length(pondPoint - foamCenter[2])-foamRadius[2].x;
      return min(min(length(max(logEdge,0.)),length(max(block,0.))),abs(ball));
    }
    void main()`)
    .replace("SV_Target0 = u_xlat1;", `
      float gap = contactDistance();
      float span = max(.001,_FoamDistance*5.);
      float pattern = texture(_SurfaceNoise,vs_TEXCOORD3*1.6+_Time.y*_SurfaceNoiseScroll).r;
      float wave = .58+.44*sin(pondPoint.x*13.+pondPoint.z*7.+_Time.y*2.1);
      float foam = 1.-smoothstep(.55,.90,gap/span + wave - pattern);
      foam *= smoothstep(.12,.53,pattern);
      foam *= 1.-smoothstep(1.,1.35,gap/span);
      vec2 bed=pondPoint.xz+.061*vec2(wave,pattern);
      float focus=.75*foldedSun(bed*3.5)+.25*foldedSun(bed*6.9+4.);
      float swash=.5+.5*cos(bed.x*2.3+1.5*sin(bed.y*1.7)+.75*_Time.y);
      float glint=1.-smoothstep(.03,.18,abs(gap/span-1.61-wave*.51));
      vec3 clearWater=u_xlat3.xyz*(.87+.13*swash)+vec3(.07,.23,.19)*focus*sunFocus;
      clearWater+=vec3(.04,.085,.065)*swash;
      clearWater*=1.-.25*exp(-2.2*gap);
      float crest=clamp(foam+.79*glint*smoothstep(.38,.71,pattern)+u_xlat0.x,0.,1.);
      u_xlat1.rgb=mix(clearWater,_FoamColor.rgb,crest*.97);
      u_xlat1.a=max(u_xlat1.a,foam*_FoamColor.a);
      SV_Target0 = u_xlat1;`);
  return dressPond(data.scene,nodes);
}
