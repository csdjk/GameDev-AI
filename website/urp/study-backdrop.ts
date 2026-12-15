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
          float horizon = .145+.004*sin(tc.x*39.)+.009*sin(tc.x*16.);
          vec3 zenith = vec3(.032,.16,.415);
          vec3 sky = mix(vec3(.83,.765,.66),zenith,smoothstep(.08,.92,tc.y));
          sky += vec3(.46,.27,.108)*exp(-dot((tc-vec2(.19,.62))*vec2(2.,1.),(tc-vec2(.19,.62))*vec2(2.,1.))*7.);
          vec3 distant = mix(vec3(.19,.31,.44),vec3(.47,.54,.6),tc.y/.17);
          gl_FragColor=vec4(mix(distant,sky,smoothstep(horizon-.004,horizon+.005,tc.y)),1.);` : `
          gl_FragColor=vec4(mix(vec3(.36,.39,.44),vec3(.68,.71,.75),tc.y),1.);`}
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
