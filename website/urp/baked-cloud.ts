import * as T from "three";
import type { Controls } from "./surfaces";

// The original Texture3D has 64 horizontal slices. Interpolate between slices
// explicitly to keep the red distance, green density and blue light channels.
export async function bakedCloud(u: Controls) {
  const texture = await new T.TextureLoader().loadAsync(new URL("./assets/cloud-pig.webp", import.meta.url).href);
  texture.colorSpace = T.NoColorSpace;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  u.dataMap.value = texture;
  const material = new T.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec3 point, eye;
      void main(){point=position;eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D dataMap;uniform float amount,scatterGain;varying vec3 point,eye;
      vec3 sliceAt(vec2 xy,float z) {
        return texture2D(dataMap,(vec2(z*64.,0.)+xy*63.+.5)/vec2(4096.,64.)).rgb;
      }
      vec3 volumeAt(vec3 p){
        vec3 uvw=clamp(vec3(p.xy,-p.z)+.5,0.,1.);
        float z=uvw.z*63.;
        return mix(sliceAt(uvw.xy,floor(z)),sliceAt(uvw.xy,min(63.,floor(z)+1.)),fract(z));
      }
      float phaseHG(float c,float g){
        return (1.-g*g)/(12.56637*pow(max(.001,1.+g*g-2.*g*c),1.5));
      }
      void main(){
        vec3 ray=normalize(point-eye),p=point+ray*.0001;
        float c=dot(ray,normalize(vec3(-.58,.78,.5)));
        float phase=mix(phaseHG(c,.162),phaseHG(c,-.341),.199);
        float trans=1.,density=0.,light=0.;
        for(int i=0;i<100;++i){
          if(any(greaterThan(abs(p),vec3(.501)))||trans<.02)break;
          vec3 cloud=volumeAt(p);
          float sampleDensity=cloud.g*amount*5.64;
          if(sampleDensity>.002){
            density+=sampleDensity;
            light+=density*trans*mix(.335,1.,cloud.b)*phase;
            trans*=exp(-density*.062);
          }
          // Cover the whole browser proxy even when the native distance channel is zero.
          p+=ray*max(cloud.r/15.402226,1./96.);
        }
        float alpha=1.-trans;if(alpha<.002)discard;
        gl_FragColor=vec4(vec3(light*scatterGain)/max(alpha,.001),alpha);
      }`,
  });
  const group = new T.Group();
  const box = new T.Mesh(new T.BoxGeometry(1,1,1),material);
  box.scale.setScalar(2.20);
  const sphere = new T.Mesh(new T.SphereGeometry(0.73,48,32),new T.MeshStandardMaterial({ color: 0xc9c5ae, roughness: .85 }));
  // Original sphere position relative to the 15.402-unit volume.
  sphere.position.set(-.973,-.351,.437);
  group.add(box,sphere);
  // Show the same side as the authoring camera from the gallery's initial orbit.
  group.rotation.y = Math.PI;
  return group;
}
