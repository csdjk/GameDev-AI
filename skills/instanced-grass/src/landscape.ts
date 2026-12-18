import * as T from "three";
import { field, burnGLSL, travelerShadow } from "./wind";

export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Periodic, seeded noise. One small texture feeds the clouds, hill shadows
 * and wind. No external panorama or per-frame CPU texture upload. */
export function weatherMap() {
  const size = 256,
    random = randomStream(881),
    pixels = new Uint8Array(size * size * 4);
  const values = new Float32Array(size * size);
  const fade = (x: number) => x * x * (3 - 2 * x);
  for (let channel = 0; channel < 3; channel++) {
    values.fill(0);
    for (let cells = 4, amp = 0.57; cells <= 128; cells *= 2, amp *= 0.51) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      for (let y = 0; y < size; y++) {
        const v = (y * cells) / size,
          j = Math.floor(v),
          b = fade(v - j);
        const row = j * cells,
          next = ((j + 1) % cells) * cells;
        for (let x = 0; x < size; x++) {
          const u = (x * cells) / size,
            i = Math.floor(u),
            a = fade(u - i),
            right = (i + 1) % cells;
          const lo = grid[row + i] * (1 - a) + grid[row + right] * a;
          const hi = grid[next + i] * (1 - a) + grid[next + right] * a;
          values[y * size + x] += amp * ((1 - b) * lo + b * hi - 0.5);
        }
      }
    }
    for (let i = 0; i < values.length; i++)
      pixels[4 * i + channel] = Math.max(
        0,
        Math.min(255, 128 + values[i] * 269),
      );
  }
  const map = new T.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipMapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function terrainHeight(x: number, z: number) {
  const t = T.MathUtils.smoothstep(Math.hypot(x, z), 4, 27);
  return (
    (2.6 * Math.sin(0.087 * x + 0.036 * z + 0.4) * Math.sin(0.113 * z - 0.4) +
      1.45 * Math.sin(0.092 * z - 0.05 * x - 0.3) +
      0.57 * Math.sin(0.156 * x + 0.194 * z)) *
    t
  );
}

type Uniforms = Record<string, T.IUniform>;

export function landscape(uniforms: Uniforms) {
  // A denser grid around the camera, grading out into the aerial haze.
  const ground = new T.PlaneGeometry(2, 2, 160, 160);
  const points = ground.getAttribute("position");
  const stretch = (p: number) => p * (26 + 136 * p * p);
  for (let i = 0; i < points.count; i++)
    points.setXYZ(i, stretch(points.getX(i)), 0, -stretch(points.getY(i)));
  const mat = new T.ShaderMaterial({
    lights: true,
    uniforms: { ...uniforms, ...T.UniformsUtils.clone(T.UniformsLib.lights) },
    vertexShader:
      field +
      /* glsl */ `
    #include <shadowmap_pars_vertex>
    varying vec2 fieldUV, rootXZ;
    varying float grainFade;
    void main(){
      vec2 p=position.xz + cameraPosition.xz;
      float dist=length(cameraPosition.xz-p);
      float elevation=terrain(p);
      vec4 air=windAt(p,clock,elevation);
      float wind=air.x*strength;
      vec3 world=vec3(p.x,elevation,p.y);
      world.y+=smoothstep(21.,84.,dist)*(.18-.046*wind)*grassHeight;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(world,1.);
      #endif
      float hill=clamp(.52+.082*elevation,0.,1.);
      float farField=smoothstep(4.,38.,dist);
      vec3 c=meadowColor(air,.57,.23+.35*farField,.21+.36*wind+.32*hill);
      c*=.87+.36*hill+.16*air.y*strength;
      radiance=aerial(c*footShade(p),world);
      rootXZ=p;
      // Warp the ground grain in the vertex stage. The fragment can then
      // sample grain and char independently without a dependent texture read.
      fieldUV=p+flow*wind*.18+vec2(.88,-.62)*air.w;
      grainFade=.8*smoothstep(32.,69.,dist);
      // Heat haze belongs to the background, not the surface carrying the burn map.
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
    fragmentShader: /* glsl */ `
      ${travelerShadow}
      varying vec2 fieldUV, rootXZ;
      varying float grainFade;
      varying vec3 radiance;
      uniform sampler2D landscapeNoise;
      #define GROUND_SCARS
      float groundCoal;
      ${burnGLSL}
      void main(){
        // Trade repeating fine strokes for two broader, differently oriented
        // samples as the last tufts fade. Keep the original char coordinates.
        groundCoal=texture2D(landscapeNoise,rootXZ*.072).b;
        vec2 grain=mat2(.81,.59,-.59,.81)*fieldUV;
        float strokes=texture2D(landscapeNoise,grain*vec2(1.43,.64)).b;
        float patches=texture2D(landscapeNoise,grain*vec2(.057,.043)).g;
        vec4 scar=scarsAt(rootXZ);
        vec3 color=scorch(radiance*travelerVisibility(),rootXZ,scar,.05);
        float detail=mix(strokes,groundCoal,grainFade);
        float surface=mix(.38+.72*detail+.52*patches,.71+.65*groundCoal,scar.g);
        gl_FragColor=vec4(color*surface,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const hills = new T.Mesh(ground, mat);
  hills.frustumCulled = false;
  hills.renderOrder = 4;

  // Draw last at far depth. Occluded pixels don't have to shade the sky.
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: /* glsl */ `
      varying vec3 look;
      void main(){
        look=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
      fragmentShader: /* glsl */ `
      varying vec3 look;
      uniform vec3 sun, solarTint;
      uniform vec2 daylight;
      uniform sampler2D landscapeNoise;
      uniform float clock;
      vec3 rangeColor(vec2 d,float alt,float shift,float height,vec3 light,vec3 shade,vec3 behind) {
        vec2 uv=d*.71+shift;
        float ridge=texture2D(landscapeNoise,uv).b;
        float crags=texture2D(landscapeNoise,uv*5.3).r;
        float line=height*(.23+.78*ridge+.28*(crags-.5));
        float slope=texture2D(landscapeNoise,uv*3.7+vec2(alt*2.9,-alt*1.7)).g;
        float lightSide=smoothstep(.41,.75,slope+.24*(crags-.5))*.66+.23*ridge;
        vec3 rock=mix(shade,light,lightSide);
        rock=mix(rock,behind,.33*(1.-smoothstep(.0,.11,alt)));
        return mix(behind,rock,1.-smoothstep(line-.001,line+.0014,alt));
      }
      void main(){
        vec3 ray=normalize(look);
        vec2 dir=normalize(ray.xz+vec2(.00001));
        float alt=ray.y;
        float solar=max(dot(ray,sun),0.);
        float heat=pow(max(0.,dot(dir,normalize(sun.xz))),6.);
        vec3 horizon=mix(vec3(.246,.514,.72),vec3(1.38,.84,.39),heat);
        vec3 c=mix(horizon,vec3(.008,.154,.46),smoothstep(.0,.348,alt));
        // Look in a high cloud deck, not screen UVs; orbit and pan keep the
        // horizon continuous all the way around the camera.
        vec2 uv=ray.xz/(max(0.,alt)+.12)*.245+vec2(-clock*.0028,clock*.0006);
        vec3 cloud=texture2D(landscapeNoise,uv).rgb;
        float noise=cloud.r+.315*texture2D(landscapeNoise,uv*3.8).g;
        float veil=smoothstep(.60,.78,noise)*smoothstep(.035,.15,alt);
        vec3 silver=mix(vec3(.81,1.,1.23),vec3(2.5,1.92,1.23),heat);
        c=mix(c,silver*(1.34-.59*cloud.g)*(1.-.4*smoothstep(.81,1.08,noise)),veil);
        c*=daylight.y;
        c+=solarTint*vec3(2.1,1.26,.43)*(pow(solar,32.)*.29+.91*pow(solar,390.)+7.*smoothstep(.99969,.99981,solar))*daylight.x;
        vec3 haze=horizon*daylight.y;
        vec3 warm=vec3(.51,.29,.12)*heat*daylight.x;
        c=rangeColor(dir,alt,.76,.19,haze*.81,haze*.43+vec3(.0,.02,.09)*daylight.y,c);
        c=rangeColor(dir,alt,.21,.133,vec3(.15,.34,.47)*daylight.y+warm,vec3(.084,.183,.32)*daylight.y+warm,c);
        c=rangeColor(dir,alt,1.91,.085,vec3(.073,.22,.24)*daylight.y+warm,vec3(.033,.10,.15)*daylight.y+warm*.55,c);
        c=mix(haze,c,smoothstep(-.035,.01,alt));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 5;
  sky.userData.displayOnlySky = true;
  return [hills, sky];
}
