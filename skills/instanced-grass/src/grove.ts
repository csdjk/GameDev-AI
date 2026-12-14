import * as T from "three";
import { canopyImpostor } from "./canopy-impostor";
import { treeFade, treeLighting } from "./tree-light";
import { field } from "./wind";
import { maxTrees } from "./field-controls";
import { treeGeometry } from "./tree-geometry";
import type { Woodland } from "./woodland";

const vertex =
  field +
  /* glsl */ `
  attribute vec4 traits;
  attribute vec4 leafUV;
  attribute vec4 life;
  varying float fade;
  uniform float canopyFill, treeSway;
  ${treeLighting}
  uniform vec4 sight;
  varying vec4 obstruction, surface;
  varying float residual;
  void main(){
    vec3 root=instanceMatrix[3].xyz;
    fade=life.z;
    float h=max(0.,position.y);
    float type=traits.x, seed=life.y;
    bool leaf=type>1.5;
    vec3 pivot=vec3(traits.z,leafUV.z,traits.w);
    float level=type<.5 ? h : pivot.y;
    // Branch, leaves and the tips of those leaves share a burn clock.
    float phase=dot(pivot,vec3(12.1,5.4,7.1));
    float burn=life.x*1.83-level*.89;
    if(type>.5)burn-=.083+.08*sin(phase);
    float coal=smoothstep(.01,.32,burn);
    float heat=smoothstep(-.04,.19,burn)*(1.-smoothstep(.25,.65,burn))*smoothstep(0.,.07,life.x);
    float size=instanceMatrix[1].y;
    vec3 point=position;
    float wind=strength*treeSway;
    float tip=0.;
    if(type>.5){
      float scale=canopyFill*(1.-smoothstep(.26,.57,burn));
      vec3 offset=(point-pivot)*scale;
      float flex=wind*.092*sin(clock*2.7+phase+seed*17.);
      offset.y+=flex*offset.x;
      if(leaf){
        tip=wind*leafUV.y*leafUV.y*sin(clock*5.7+phase*3.+traits.y*18.+seed*7.);
        offset.y+=tip*.008*scale;
      }
      point=pivot+offset;
    }
    vec3 world=(instanceMatrix*vec4(point,1.)).xyz;
    vec3 n=normalize(mat3(instanceMatrix)*normal+vec3(0.,tip*.17,0.));
    float gust=textureLod(landscapeNoise,root.xz*.022-flow*clock*.051,1.).g;
    float sway=.29+.54*sin(clock*1.74-seed*8.)+(gust-.5)*3.4;
    world.xz+=flow*sway*.048*wind*size*point.y*point.y;
    float nl=dot(n,sun), sky=clamp(.49+.46*n.y,0.,1.);
    float side=clamp(.49+.45*nl+.15*n.y,0.,1.);
    float rim=pow(max(0.,dot(normalize(world-cameraPosition),sun)),3.);
    float bark=leaf?0.:(type==0. && traits.y==1.?2.:1.);
    vec3 c=treeLight(h,sky,side,rim,seed,traits.y,bark);
    if(leaf){
      float exposure=leafUV.w;
      float lit=clamp(.18+1.08*exposure,.19,1.18);
      c*=mix(vec3(.38,.75,.96),vec3(.96,1.02,.87),exposure)*lit*(.47+.78*leafUV.y);
      c*=mix(vec3(.46,.87,1.23),vec3(1.25,1.,.66),traits.y);
      float highlight=smoothstep(.57,.96,nl)*exposure;
      c+=vec3(.25,.27,.071)*highlight*highlight*daylight.x;
      vec3 transmit=mix(vec3(.37,.49,.065),vec3(.79,.27,.027),seasonMix);
      c+=transmit*(.5+.5*leafUV.y)*max(0.,-nl)*(.17+.53*rim)*daylight.x*exposure;
    }
    c=mix(c,vec3(.031,.020,.018)*(.46+side),coal);
    c+=emberColor*fireLight*heat*(.29+.57*side);
    vec3 ray=world-cameraPosition;
    float along=dot(ray,sight.xyz);
    obstruction=vec4(ray-along*sight.xyz,sight.w<0.?-1.:sight.w-along);
    surface=vec4(leafUV.xy,type,heat);
    residual=coal*(1.-smoothstep(.65,1.,life.x));
    radiance=aerial(c,world);
    projectField(world);
  }`;

const fragment = /* glsl */ `
  ${treeFade}
  varying float fade;
  uniform sampler2D landscapeNoise;
  uniform vec3 emberColor;
  uniform float fireLight;
  varying vec3 radiance;
  varying float residual;
  varying vec4 obstruction, surface;
  void main(){
    vec2 uvSpan=fwidth(surface.xy);
    if(fade!=0.) {
      float threshold=coveragePattern();
      if(fade>0. ? threshold<fade : threshold>=-fade)discard;
    }
    if(obstruction.w>.04){
      vec3 d=obstruction.xyz*vec3(1.,.63,1.);
      float fade=(1.-smoothstep(.34,1.26,dot(d,d)))*smoothstep(.04,.46,obstruction.w);
      float pattern=coveragePattern();
      if(fade>pattern)discard;
    }
    vec3 rgb=radiance;
    if(surface.z>1.5){
      // Use the actual leaf coordinates for the vein, not a repeated
      // cutout texture. Filter it away below a pixel.
      float u=abs(surface.x),v=surface.y;
      float pixel=max(uvSpan.x,.003);
      float edge=3.75*v*(1.-v)*(1.18-.45*v);
      if(u>edge)discard;
      float vein=(1.-smoothstep(.0,.045+pixel,u))*(1.-smoothstep(.05,.22,pixel));
      float veins=abs(fract((v-.205*u-.06*u*u)*6.)-.5);
      float rib=(1.-smoothstep(.01,.11,veins))*(1.-smoothstep(.015,.055,uvSpan.y));
      rgb*=.92+.1*u+(.36*vein+.105*rib)*(1.-v)+.21*smoothstep(.81,1.,u/max(edge,.01));
    }else{
      vec2 uv=vec2(surface.x, surface.y*.4);
      vec3 grain=texture2D(landscapeNoise,uv).rgb;
      float grooves=smoothstep(.32,.68,grain.g*.65+grain.r*.35);
      rgb*=.55+.88*grooves;
      rgb+=surface.w*fireLight*emberColor*smoothstep(.54,.78,grain.b)*1.85;
      rgb+=emberColor*fireLight*residual*1.85*smoothstep(.57,.76,grain.r)*smoothstep(.46,.62,grain.b);
    }
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createGrove(
  trees: Woodland,
  uniforms: Record<string, T.IUniform>,
  weather: T.DataTexture,
  renderer: T.WebGLRenderer,
) {
  const low = new T.Color(),
    high = new T.Color();
  const material = new T.ShaderMaterial({
    uniforms: {
      ...uniforms,
      greenLow: { value: low },
      greenHigh: { value: high },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide,
  });
  material.userData.previewDeformation = true;
  const shapes = [0, 1, 2].map((i) => treeGeometry(i, true));
  const distant = canopyImpostor(renderer, shapes, material.uniforms);
  // Three near meshes, three reduced branch meshes and one shared card.
  // The cropped octagon encloses the largest rotated silhouette.
  const impostor = 6;
  const batches = Array.from({ length: impostor + 1 }, (_, i) => {
    const geo =
      i === impostor
        ? new T.CircleGeometry(0.47, 8)
        : i < 3
          ? shapes[i]
          : treeGeometry(i - 3, false);
    const life = new T.InstancedBufferAttribute(
      new Float32Array(maxTrees * 4),
      4,
    );
    life.setUsage(T.DynamicDrawUsage);
    geo.setAttribute("life", life);
    const mesh = new T.InstancedMesh(
      geo,
      i === impostor ? distant.material : material,
      maxTrees,
    );
    mesh.name = i === impostor ? "Distant canopy" : "Tree LOD " + i;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    trees.add(mesh);
    return { mesh, life };
  });
  const obj = new T.Object3D(),
    bounds = new T.Sphere();
  const texels = weather.image.data as Uint8Array;
  const width = weather.image.width;
  const shade = new Uint8Array(maxTrees);
  let previousCount = -1,
    previousFill = -1;

  function shadows(fill: number) {
    for (let j = 3; j < texels.length; j += 4) texels[j] = 0;
    for (let i = 0; i < trees.count; i++) {
      const {
        base: { x, z },
        height: size,
        species,
      } = trees.stems[i];
      if (!shade[i] || Math.abs(x) > 41 || Math.abs(z) > 31) continue;
      const cx = (x - size * 0.31) * 0.012 * width,
        cz = (z + size * 0.75) * 0.016 * width;
      const radius = size * (species === 1 ? 1.47 : 1.98) * fill;
      for (
        let py = Math.floor(cz - radius * 1.48);
        py <= cz + radius * 1.48;
        py++
      )
        for (let px = Math.floor(cx - radius); px <= cx + radius; px++) {
          // Do not let distant groves tile their shadows back into the meadow.
          if (Math.abs(px) >= width * 0.5 || Math.abs(py) >= width * 0.5)
            continue;
          const dx = (px - cx) / radius,
            dz = (py - cz) / radius;
          const d = Math.sqrt((dx + 0.37 * dz) ** 2 + (dz * 0.68) ** 2);
          const j =
            (((py + width) % width) * width + ((px + width) % width)) * 4 + 3;
          texels[j] = Math.max(
            texels[j],
            shade[i] * 13 * (1 - T.MathUtils.smoothstep(d, 0.23, 1)),
          );
        }
    }
    weather.needsUpdate = true;
  }

  // A positive fade hides the low end of the pattern, a negative one
  // hides the high end. Only the short transition band draws two tiers.
  function submit(index: number, t: Woodland["stems"][number], fade: number) {
    const { mesh, life } = batches[index];
    life.setXYZW(mesh.count, t.phase, t.seed, fade, t.species);
    mesh.setMatrixAt(mesh.count++, obj.matrix);
  }

  function update(camera: T.Camera, frustum: T.Frustum, compact: boolean) {
    const projection =
      camera.projectionMatrix.elements[5] * (compact ? 0.42 : 0.5);
    const season = uniforms.seasonMix.value,
      hue = uniforms.leafHue.value / 360;
    low
      .setRGB(
        0.016 + 0.37 * season,
        0.158 - 0.09 * season,
        0.069 - 0.058 * season,
      )
      .offsetHSL(hue, 0, 0);
    high
      .setRGB(0.285 + 0.79 * season, 0.505 - 0.094 * season, 0.048)
      .offsetHSL(hue, 0, 0);
    const scale = uniforms.treeScale.value,
      fill = uniforms.canopyFill.value;
    let dirty =
      previousCount !== trees.count ||
      previousFill !== fill ||
      trees.scaleFactor !== scale;
    previousCount = trees.count;
    previousFill = fill;
    trees.scaleFactor = scale;
    for (const { mesh } of batches) mesh.count = 0;
    for (let i = 0; i < trees.count; i++) {
      const t = trees.stems[i],
        size = (t.height = t.size * scale);
      const cover = Math.round(
        16 * (1 - T.MathUtils.smoothstep(t.phase, 0.36, 0.83)),
      );
      if (shade[i] !== cover) {
        shade[i] = cover;
        dirty = true;
      }
      bounds.center.copy(t.base);
      bounds.center.y += size * 0.55;
      bounds.radius = size * (0.61 + 0.21 * fill);
      if (!frustum.intersectsSphere(bounds)) continue;
      // Project crown height onto the current viewport. Using view depth
      // includes the camera zoom and avoids losing detail on tall trees.
      const depth = -bounds.center.applyMatrix4(camera.matrixWorldInverse).z;
      const ratio = (size * projection) / Math.max(0.01, depth);
      // As ignition begins, hand the instance back to live geometry
      // before its individual branch clusters begin to char and fall.
      const far =
        (1 - T.MathUtils.smoothstep(ratio, 0.148, 0.206)) *
        (1 - T.MathUtils.smoothstep(t.phase, 0, 0.09));
      obj.position.copy(t.base);
      obj.rotation.y = t.rotation;
      obj.scale.set(size * t.girth, size, size);
      obj.updateMatrix();
      if (far > 0) submit(impostor, t, far);
      if (far < 1) {
        const near = T.MathUtils.smoothstep(ratio, 0.45, 0.52);
        if (near < 1) submit(t.species + 3, t, far + near);
        if (near > 0) submit(t.species, t, near === 1 ? 0 : -near);
      }
    }
    for (const { mesh, life } of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const stream of [mesh.instanceMatrix, life]) {
        stream.clearUpdateRanges();
        stream.addUpdateRange(0, mesh.count * stream.itemSize);
        stream.needsUpdate = true;
      }
    }
    if (dirty) shadows(fill);
  }
  return {
    update,
    dispose() {
      distant.dispose();
    },
  };
}
