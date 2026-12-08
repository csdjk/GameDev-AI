import * as THREE from "three";

export type DemoContext = {
  THREE?: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
};
export type Parameters = Record<string, string | number | boolean>;

/** Three monochromatic samples of a free-standing, non-absorbing air/film/air layer.
 * The surface shading and exposure are artistic; the material does not trace transmission.
 */
export function createFilmMaterial() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: 500 },
      uIOR: { value: 1.33 },
      uVariation: { value: 0.55 },
      uRamp: { value: false },
    },
    vertexShader: `varying vec3 vLocal,vWorld,vWN;
      void main(){
        vLocal=position; vWorld=(modelMatrix*vec4(position,1.)).xyz;
        vWN=(vec4(normalMatrix*normal,0.)*viewMatrix).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float uThickness,uIOR,uVariation; uniform bool uRamp;
      varying vec3 vLocal,vWorld,vWN;
      vec3 layerPower(float interfaceR,vec3 sinSq){
        float r2=interfaceR*interfaceR;
        vec3 contrast=4.*r2*sinSq;
        return contrast/max(vec3(.00001),(1.-r2)*(1.-r2)+contrast);
      }
      void main(){
        vec3 n=normalize(vWN), eye=normalize(cameraPosition-vWorld);
        float cv=clamp(dot(n,eye),.001,1.);
        // Smooth thickness gradients wrap around the sample without a UV seam.
        float bend=1.5*sin(2.6*vLocal.x+.9*vLocal.z+.65*sin(2.1*vLocal.y))
                  +.85*sin(3.4*vLocal.z-1.5*vLocal.y);
        float lane=4.8*vLocal.y+1.55*bend+.6*vLocal.x;
        float flow=.66*sin(lane)+.24*sin(1.7*lane+1.8*vLocal.x)
                  +.10*sin(2.65*lane-.85*bend);
        float d=uThickness*(1.+.39*uVariation*flow);
        vec3 reflected;
        if(uRamp){
          // Preserve the original lookup for saved ramp settings and embedded materials.
          float oldFlow=sin(6.*vLocal.y+2.*sin(3.*vLocal.x-2.*vLocal.z))+
                        .45*sin(12.*vLocal.y+2.4*vLocal.z+sin(4.*vLocal.x));
          float lookup=(1.-cv)*.92+uThickness*(1.+uVariation*.23*oldFlow)*.0016;
          reflected=.13+.11*cos(6.2831853*(lookup+vec3(.02,.36,.69)));
        }else{
          float ct=sqrt(max(0.,1.-(1.-cv*cv)/(uIOR*uIOR)));
          float rs=(cv-uIOR*ct)/(cv+uIOR*ct);
          float rp=(uIOR*cv-ct)/(uIOR*cv+ct);
          vec3 phase=6.2831853*uIOR*d*ct/vec3(650.,535.,460.);
          vec3 s=sin(phase);
          reflected=.5*(layerPower(rs,s*s)+layerPower(rp,s*s));
        }
        vec3 r=reflect(-eye,n);
        float key=pow(max(0.,dot(r,normalize(vec3(-.48,.68,.55)))),15.);
        float fill=pow(max(0.,dot(r,normalize(vec3(.75,.35,-.42)))),7.);
        float strip=exp(-pow((r.x+.26*r.y-.27)/.10,2.))*smoothstep(-.42,.42,r.y);
        float sky=smoothstep(-.72,.85,r.y);
        // Light remains neutral so the film response supplies the hue.
        vec3 film=mix(reflected,vec3(dot(reflected,vec3(.2126,.7152,.0722))),.16);
        vec3 color=vec3(.014,.018,.024)+film*(.95+1.45*sky+2.4*key+.95*fill)
                   + vec3(.96,.98,1.)*(.36*key+.12*strip+.055*fill);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return {
    material,
    set(p: Parameters) {
      if (p.model !== undefined)
        material.uniforms.uRamp.value = p.model === "ramp";
      if (p.thickness !== undefined)
        material.uniforms.uThickness.value = Number(p.thickness);
      if (p.ior !== undefined) material.uniforms.uIOR.value = Number(p.ior);
      if (p.variation !== undefined)
        material.uniforms.uVariation.value = Number(p.variation);
    },
    dispose() {
      material.dispose();
    },
  };
}

export function createDemo({ scene }: DemoContext) {
  const effect = createFilmMaterial();
  const geo = new THREE.SphereGeometry(1, 96, 72);
  const sample = new THREE.Mesh(geo, effect.material);
  sample.name = "Thin-film optical sample";
  sample.castShadow = true;
  scene.add(sample);
  return {
    set: effect.set,
    update(_seconds: number) {},
    dispose() {
      scene.remove(sample);
      geo.dispose();
      effect.dispose();
    },
  };
}
