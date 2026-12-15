import * as T from "three";
import type { Controls } from "./surfaces";
import tailMesh from "./assets/fire-tail.json";

const urls = import.meta.glob<string>("./assets/*.webp", { eager: true, query: "?url", import: "default" });
const studioYaw = Math.atan2(2.6, 3.4);
async function maps(names: string[]) {
  const loader = new T.TextureLoader();
  const loaded: T.Texture[] = [];
  try {
    for (const name of names) {
      const texture = await loader.loadAsync(urls["./assets/" + name + ".webp"]);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.colorSpace = name === "tail-ramp" || name === "crack-stars" ? T.SRGBColorSpace : T.NoColorSpace;
      loaded.push(texture);
    }
    return loaded;
  } catch (error) {
    loaded.forEach(texture => texture.dispose());
    throw error;
  }
}

const vertex = `
  varying vec2 tc;
  varying vec3 viewWS, normalVS;
  void main() {
    tc = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.);
    viewWS = cameraPosition - worldPosition.xyz;
    normalVS = normalMatrix * normal;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export async function fireTrail(u: Controls) {
  const textures = await maps(["tail-core", "tail-mist", "tail-distortion", "tail-alpha", "tail-ramp"]);
  const [core, mist, distortion, alphaNoise, ramp] = textures;
  const material = (smoke: boolean) => new T.ShaderMaterial({
    vertexShader: vertex, transparent: true, side: T.DoubleSide, depthWrite: false,
    forceSinglePass: true, defines: smoke ? { MIST: 1 } : {},
    uniforms: {...u, fireMap: {value: smoke ? mist : core}, distMap: {value: distortion},
      alphaMap: {value: alphaNoise}, rampMap: {value: ramp}},
    fragmentShader: `
      varying vec2 tc; varying vec3 viewWS, normalVS;
      uniform float clock, amount, heatWarp, flameGain, rainbowRamp;
      uniform sampler2D fireMap, distMap, alphaMap, rampMap;
      void main() {
        #ifdef MIST
          float dist = .020;
          vec2 noiseUV = tc * 5. + vec2(0., clock);
        #else
          float dist = .016 * mix(2., .5, tc.y);
          vec2 noiseUV = tc * 3. + vec2(0., clock);
        #endif
        float warp = (2. * texture2D(distMap, noiseUV).r - 1.) * dist * heatWarp * amount / .7;
        vec3 fire = texture2D(fireMap, tc + warp).rgb;
        float opacity = fire.g * texture2D(fireMap, tc).b;
        #ifdef MIST
          vec3 color = mix(vec3(.43947,.11681,.99057), vec3(1.,.04,.53), clamp((fire.r-.1)/.2,0.,1.));
          color = mix(color, vec3(1.,.47507,0.), clamp((fire.r-.3)/.2,0.,1.));
          color = mix(color, vec3(0.,.36,1.), clamp((fire.r-.5)/.2,0.,1.));
          color = mix(color, vec3(0.,1.,.6), clamp((fire.r-.7)/.3,0.,1.));
          vec3 viewVS = normalize((viewMatrix * vec4(viewWS,0.)).xyz);
          opacity *= .352 * pow(abs(dot(viewVS,normalize(normalVS))),3.);
        #else
          vec3 color = texture2D(rampMap,vec2(fire.r,.5)).rgb * 2.42;
          opacity *= texture2D(alphaMap, tc * 2. + vec2(0.,clock*.5)).r;
        #endif
        #ifdef MIST
          vec3 thermal = mix(vec3(.084,.053,.05),vec3(1.32,.13,.017),smoothstep(.25,.87,fire.r));
        #else
          vec3 thermal = mix(vec3(1.6,.041,.002),vec3(3.4,.62,.018),smoothstep(.08,.48,fire.r));
          thermal = mix(thermal,vec3(4.6,3.3,.76),smoothstep(.5,.84,fire.r));
        #endif
        color = mix(thermal,color,rainbowRamp);
        gl_FragColor = vec4(color * flameGain * .60, clamp(opacity * amount / .7,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(tailMesh.position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(tailMesh.normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(tailMesh.uv, 2));
  for (const group of tailMesh.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  const object = new T.Mesh(geometry, [material(false), material(true)]);
  // FBX-to-Unity axis conversion and the authored -82.275 degree prefab heading.
  object.rotation.y = studioYaw + Math.PI + T.MathUtils.degToRad(82.275);
  object.scale.setScalar(.81);
  return {object, dispose: () => textures.forEach(t => t.dispose())};
}

export async function starfieldCrack(u: Controls) {
  const textures = await maps(["crack-stars", "crack-noise"]);
  const material = new T.ShaderMaterial({
    vertexShader: vertex, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    uniforms: {...u, stars: {value: textures[0]}, noiseMap: {value: textures[1]},
      studioToSource: {value: new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(-studioYaw))}},
    fragmentShader: `
      varying vec2 tc; varying vec3 viewWS;
      uniform float clock, amount, heatWarp, flameGain, edgeWidth, starGain;
      uniform mat3 studioToSource;
      uniform sampler2D stars, noiseMap;
      void main() {
        vec3 view = normalize(studioToSource * viewWS);
        view.z = -view.z;
        vec3 w = pow(abs(view),vec3(10.));
        w /= max(w.x+w.y+w.z, .0001);
        vec3 galaxy = (texture2D(stars,view.yz).rgb*w.x + texture2D(stars,view.xz).rgb*w.y +
          texture2D(stars,view.xy).rgb*w.z) * vec3(.39517,1.78557,2.79544);
        vec2 uv = tc - .5;
        vec2 polar = vec2(2.*length(uv),atan(uv.x,uv.y)/6.283185) * vec2(.5,3.);
        float distortion = (texture2D(noiseMap,polar + vec2(-.3*clock,0.)).r*2.-1.) * .043 * amount/.7;
        float rock = texture2D(noiseMap,tc*vec2(2.,5.)).r;
        float chips = texture2D(noiseMap,tc*11.).r;
        float d = length((uv + distortion) / vec2(.8,.3)) + .11*(rock-.5)+.05*(chips-.5);
        float px = clamp(fwidth(d),.002,.022);
        float width = edgeWidth*.011*amount/.7;
        float smoke = texture2D(noiseMap,tc*1.6+vec2(clock*.032,-.06*clock)).r;
        float veil = smoothstep(.31,.8,smoke+.21*sin(view.x*9.+view.y*4.+clock*.36));
        galaxy += vec3(.095,.013,.38)*veil*veil + vec3(.0,.11,.24)*pow(1.-smoke,4.);
        vec2 dust = (tc+view.xy*.09)*vec2(130.,89.);
        float seed = fract(sin(dot(floor(dust),vec2(37.,51.73)))*43758.5453);
        vec2 point = fract(dust)-.5;
        galaxy += starGain*vec3(.87,.92,1.)*pow(seed,12.)*exp(-dot(point,point)*44.)
          *(.84+.48*sin(clock*1.7+seed*415.));
        float inner = 1.-smoothstep(.5-px-width,.5+px-width,d);
        float outer = 1.-smoothstep(.5-px+width,.5+px+width,d);
        vec3 hue=mix(vec3(.16,.87,1.),vec3(.49,.18,1.),smoothstep(.12,.85,smoke));
        float distanceToLip = abs(d-.5);
        vec3 rim = hue*3.1*max(0.,outer-inner);
        galaxy += hue*(.55*exp(-distanceToLip*16.)+.25*veil)*amount;
        vec2 slabs=tc*vec2(9.,14.) + .23*rock;
        vec2 cell=floor(slabs), loc=fract(slabs);
        float near=3., second=3.;
        for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) {
          vec2 offset=vec2(float(x),float(y));
          vec2 seed=fract(sin(vec2(dot(cell+offset,vec2(41.,372.)),dot(cell+offset,vec2(79.,136.))))*7823.);
          float dist=length(offset+.18+.64*seed-loc);
          second=min(second,max(near,dist));near=min(near,dist);
        }
        float strata = smoothstep(.37,.83,rock+.19*chips);
        vec3 slate=mix(vec3(.018,.023,.04),vec3(.136,.15,.21),strata);
        slate *= (.61+.31*chips+.41*clamp(dFdy(rock)*28.,-1.,1.))
          *mix(.16,1.,smoothstep(.012,.109,second-near));
        slate += hue * .43 * exp(-distanceToLip*23.) * amount;
        gl_FragColor = vec4(rim + galaxy*inner + slate*(1.-outer),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // Fit the camera to the rift, not to the discarded top and bottom thirds.
  const geometry = new T.PlaneGeometry(3.32,1.66);
  const uv = geometry.getAttribute("uv");
  for (let i=0; i<uv.count; i++) uv.setY(i,uv.getY(i)*.5+.25);
  const object = new T.Mesh(geometry,material);
  object.rotation.y = studioYaw + .21;
  return {object, dispose: () => textures.forEach(t => t.dispose())};
}
