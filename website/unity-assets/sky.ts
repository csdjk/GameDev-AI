import * as T from "three";

/** Unity uses a perspective sky pass even when its scene camera is orthographic. */
export function addOrthographicSky(
  scene: T.Scene,
  texture: T.Texture,
  fov: number,
) {
  const geo = new T.BufferGeometry();
  geo.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    uniforms: {
      visibleSky: { value: true },
      sky: { value: texture },
      orientation: { value: new T.Matrix3() },
      halfTan: { value: Math.tan(T.MathUtils.degToRad(fov * 0.5)) },
      aspect: { value: 16 / 9 },
    },
    vertexShader:
      "varying vec2 ndc; void main(){ndc=position.xy;gl_Position=vec4(ndc,.999999,1.);}",
    fragmentShader: `varying vec2 ndc; uniform mat3 orientation; uniform float halfTan,aspect; uniform sampler2D sky;uniform bool visibleSky;
    void main(){if(!visibleSky)discard;vec3 ray=normalize(orientation*vec3(ndc.x*aspect*halfTan,ndc.y*halfTan,-1.));
    vec2 uv=vec2(atan(ray.z,ray.x)*0.15915494309+0.5,asin(clamp(ray.y,-1.,1.))*0.31830988618+0.5);
    gl_FragColor=texture2D(sky,uv);
    #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "Unity orthographic sky";
  mesh.userData.displayOnlySky = true;
  mesh.raycast = () => {};
  mesh.renderOrder = -Infinity;
  mesh.frustumCulled = false;
  mesh.layers.test = () => true;
  mesh.onBeforeRender = (_, __, camera) => {
    mat.uniforms.visibleSky.value =
      (camera.userData.unity?.camera?.clear ?? "Skybox") === "Skybox";
    mat.uniforms.orientation.value.setFromMatrix4(camera.matrixWorld);
    if (camera instanceof T.OrthographicCamera)
      mat.uniforms.aspect.value =
        (camera.right - camera.left) / (camera.top - camera.bottom);
    else if (camera instanceof T.PerspectiveCamera)
      mat.uniforms.aspect.value = camera.aspect;
  };
  scene.background = new T.Color(0);
  scene.add(mesh);
  return () => {
    mesh.removeFromParent();
    geo.dispose();
    mat.dispose();
  };
}
