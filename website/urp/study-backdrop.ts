import * as T from "three";

/** Use the studio sky's orientation, and let an explicitly selected panorama
 * take over. The study background stays out of subject bounds and reflections. */
export function studyBackdrop(scene: T.Scene, clouds: boolean) {
  const [floor, sky] = scene.userData.studioBackdrop as [T.Mesh, T.Mesh<T.PlaneGeometry,T.ShaderMaterial>];
  const wasVisible = floor.visible;
  floor.visible = false;
  const material = new T.ShaderMaterial({
    uniforms: { studioBackdropEnvironment: sky.material.uniforms.studioBackdropEnvironment },
    depthTest: false, depthWrite: false,
    vertexShader: `varying vec2 tc;
      void main(){tc=uv; gl_Position=vec4(position.xy,.9999,1.);}`,
    fragmentShader: `varying vec2 tc; uniform bool studioBackdropEnvironment;
      void main(){
        if(studioBackdropEnvironment)discard;
        ${clouds ? `
          vec3 zenith=vec3(.018,.091,.33);
          vec3 sky=mix(vec3(1.14,.654,.346),vec3(.31,.501,.83),smoothstep(.12,.46,tc.y));
          sky=mix(sky,zenith,smoothstep(.38,1.,tc.y));
          float aspect=abs(dFdy(tc.y))/max(.000001,abs(dFdx(tc.x)));
          vec2 sunlight=(tc-vec2(.155,.724))*vec2(aspect,1.);
          float radius=length(sunlight);
          sky+=vec3(.72,.38,.18)*exp(-radius*5.1);
          sky+=vec3(1.9,1.32,.74)*(1.-smoothstep(.031,.035,radius));
          float x=(tc.x-.5)*aspect;
          for (int layer=0;layer<3;layer++){
            float k=float(layer);
            float p=x*(7.8+k*1.9)+k*13.52;
            float ridge=.159-k*.053+.035*sin(p)+.013*sin(3.14*p+1.3)
              +.009*cos(7.76*p)+.004*sin(16.*p);
            vec3 rock=mix(vec3(.375,.427,.587),vec3(.037,.086,.198),k*.45);
            float haze=.52*exp(-24.*max(0.,ridge-tc.y))+.21*exp(-4.*radius);
            rock=mix(rock,vec3(.787,.626,.613),haze);
            sky=mix(sky,rock,1.-smoothstep(ridge-.002,ridge+.002,tc.y));
          }
          gl_FragColor=vec4(sky,1.);` : `
          vec2 p=(tc-vec2(.48,.57))*vec2(1.,.72);
          vec3 paper=mix(vec3(.29,.35,.45),vec3(.83,.787,.72),exp(-5.2*dot(p,p)));
          gl_FragColor=vec4(paper,1.);`}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sweep = new T.Mesh(sky.geometry, material);
  sweep.renderOrder=sky.renderOrder+1;
  sweep.frustumCulled=false;
  sky.add(sweep);
  return () => { sweep.removeFromParent(); material.dispose(); floor.visible=wasVisible; };
}
