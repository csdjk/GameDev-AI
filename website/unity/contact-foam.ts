import * as T from "three";
import type { SceneResources } from "./viewer";

// A depth difference alone misses the contact on the viewer-facing side of
// a floating prop. Intersect the water plane with its moving silhouette too.
export function contactFoam(data:SceneResources) {
  const nodes = ["Log","Cube","Sphere"].map(name=>data.nodes[data.manifest.nodes.findIndex(n=>n.name===name)]);
  const material = [...data.materials.values()].find(m=>m instanceof T.ShaderMaterial && m.uniforms._FoamDistance);
  if (!(material instanceof T.ShaderMaterial)) throw Error("Missing CartoonWater foam pass");
  const bounds = new T.Box3();
  const centers=nodes.map(()=>new T.Vector3()), radii=nodes.map(()=>new T.Vector3());
  Object.assign(material.uniforms,{foamCenter:{value:centers},foamRadius:{value:radii}});
  material.uniforms._ShallowColor.value.set([.12,.91,.91]);
  material.uniforms._DeepColor.value.set([.045,.38,.74]);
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
      u_xlat1.rgb=mix(u_xlat1.rgb,_FoamColor.rgb,foam*.94);
      u_xlat1.a=max(u_xlat1.a,foam*_FoamColor.a);
      SV_Target0 = u_xlat1;`);
}
