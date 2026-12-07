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
        float flow=sin(6.*vLocal.y+2.*sin(3.*vLocal.x-2.*vLocal.z))+
                   .45*sin(12.*vLocal.y+2.4*vLocal.z+sin(4.*vLocal.x));
        float d=max(1.,uThickness*(1.+uVariation*.23*flow));
        vec3 reflected;
        if(uRamp){
          float lookup=(1.-cv)*.92+d*.0016;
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
        float softbox=pow(max(0.,dot(r,normalize(vec3(-.40,.68,.58)))),20.);
        float strip=exp(-pow((r.x+.32*r.y-.15)/.075,2.)) *
                    smoothstep(-.35,.38,r.y);
        float rim=pow(1.-cv,3.);
        vec3 color=vec3(.026,.040,.060)+reflected*(1.5+1.1*max(0.,n.y))+
                   vec3(.70,.85,.95)*(softbox*.7+strip*.36+rim*.10);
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
  const group = new THREE.Group();
  const hero = new THREE.Mesh(geo, effect.material);
  hero.scale.setScalar(0.84);
  hero.position.set(-0.14, 0.03, 0);
  const small = new THREE.Mesh(geo, effect.material);
  small.scale.setScalar(0.35);
  small.position.set(0.69, -0.43, 0.19);
  group.add(hero, small);
  scene.add(group);
  return {
    set: effect.set,
    update(_seconds: number) {},
    dispose() {
      scene.remove(group);
      geo.dispose();
      effect.dispose();
    },
  };
}
