import * as T from "three";
import {
  sequence,
  type Host,
  cells,
} from "../../../website/rendering/elemental";

const freezeField = /* glsl */ `
float freezeLevel(){
  float rise=.27*smoothstep(.06,.32,p)+.73*smoothstep(.28,1.07,p);
  return freeze*rise;
}
float frost(vec3 v){
  return freezeLevel()*1.38-(v.y-baseY)/bodyH-.24*fbm(v.xz*6.3+v.y*2.4);
}
float rupture(vec3 v){
  vec3 center=vec3(0.,baseY+bodyH*.61,0.);
  return 2.038+.047*length(v-center)+.015*grain2(v.xy*9.+v.z);
}
`;

// Clip each surface polygon against the same Voronoi planes. A cell can
// straddle several facets, so the render triangles never dictate the break.
function clipFace(face: T.Vector3[], plane: T.Plane) {
  const clipped: T.Vector3[] = [];
  let prev = face[face.length - 1];
  let a = plane.distanceToPoint(prev);
  for (const point of face) {
    const b = plane.distanceToPoint(point);
    if (a <= 0 !== b <= 0) clipped.push(prev.clone().lerp(point, a / (a - b)));
    if (b <= 0) clipped.push(point);
    prev = point;
    a = b;
  }
  return clipped;
}

const shellSites = 59,
  secondarySites = 27,
  sprayCount = 7;
function iceHull(
  bounds: T.Box3,
  center: T.Vector3,
  radius: T.Vector2,
  impacts: T.InstancedBufferAttribute,
) {
  const size = bounds.getSize(new T.Vector3());
  bounds.getCenter(center);
  const rx = Math.max(0.49, size.x * 0.56);
  const rz = Math.max(0.36, size.z * 0.56);
  radius.set(rx, rz);
  const layers = [0, 0.18, 0.39, 0.61, 0.79, 0.95, 1.055];
  const sides = 12;
  const rings = layers.map((h, row) =>
    Array.from({ length: sides }, (_, i) => {
      const a =
        ((i + 0.26) * Math.PI * 2) / sides +
        0.085 * Math.sin(i * 21 + row * 3.5);
      const taper =
        size.x < size.y * 0.72
          ? [0.88, 0.87, 0.96, 1.02, 1, 0.78, 0.57][row]
          : 1;
      const r = taper * (1 + 0.055 * Math.cos(i * 3.7 + row * 2.37));
      const rise =
        row === 0
          ? 0
          : row === 6
            ? 0.052 * Math.cos(a + 0.53) + 0.029 * Math.sin(3 * a)
            : 0.057 * Math.sin(5 * i + row * 1.35);
      return new T.Vector3(
        center.x + rx * r * Math.cos(a),
        bounds.min.y + size.y * (h + rise),
        center.z + rz * r * Math.sin(a),
      );
    }),
  );
  const faces: T.Vector3[][] = [];
  const tip = new T.Vector3(
    center.x + rx * 0.24,
    bounds.max.y + size.y * 0.117,
    center.z - rz * 0.2,
  );
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1][i],
        b = rings[k][i],
        c = rings[k][j],
        d = rings[k - 1][j];
      if ((i + k) % 2) faces.push([a, b, c], [a, c, d]);
      else faces.push([a, b, d], [d, b, c]);
    }
    const last = rings[rings.length - 1];
    faces.push([last[i], tip, last[j]]);
  }

  const seeds: T.Vector3[] = [];
  const rand = (n: number) =>
    T.MathUtils.euclideanModulo(Math.sin(n * 73.19 + 17.2) * 43758.54, 1);
  for (let i = 0; i < shellSites; i++) {
    const phase = i * 2.39996 + 1.24 * (rand(i) - 0.5);
    const h = (i + 0.5) / shellSites;
    const scale = 1 - 0.46 * T.MathUtils.smoothstep(h, 0.73, 1);
    seeds.push(
      new T.Vector3(
        center.x + rx * scale * Math.cos(phase),
        bounds.min.y + size.y * (1.11 * h + 0.083 * (rand(i + 91) - 0.5)),
        center.z + rz * scale * Math.sin(phase),
      ),
    );
  }
  // Local clusters of short cracks leave a few large unbroken plates.
  for (let i = 0; i < secondarySites; i++) {
    const parent = seeds[Math.floor(rand(i + 318) * shellSites)];
    seeds.push(
      parent
        .clone()
        .add(
          new T.Vector3(
            0.18 * (rand(i + 401) - 0.5),
            0.24 * (rand(i + 441) - 0.5),
            0.2 * (rand(i + 521) - 0.5),
          ),
        ),
    );
  }
  const vertices: number[] = [],
    surfaceData: number[] = [];
  const blocks: {
    start: number;
    end: number;
    pivot: T.Vector3;
    mass: number;
    spin: number;
    release: number;
    bias: number;
  }[] = [];
  const floor = new T.Plane(new T.Vector3(0, -1, 0), bounds.min.y);
  for (const [index, seed] of seeds.entries()) {
    const planes = seeds
      .filter((v) => v !== seed)
      .map((v) =>
        new T.Plane().setFromNormalAndCoplanarPoint(
          v.clone().sub(seed).normalize(),
          seed.clone().lerp(v, 0.5),
        ),
      );
    const polygons: T.Vector3[][] = [];
    const hub = new T.Vector3(),
      tri = new T.Triangle();
    let area = 0;
    for (let face of faces) {
      for (const plane of planes) {
        face = clipFace(face, plane);
        if (face.length < 3) break;
      }
      if (face.length < 3) continue;
      polygons.push(face);
      for (let i = 2; i < face.length; i++) {
        tri.set(face[0], face[i - 1], face[i]);
        const weight = tri.getArea();
        hub.addScaledVector(tri.getMidpoint(new T.Vector3()), weight);
        area += weight;
      }
    }
    if (area < 1e-9) continue;
    hub.divideScalar(area);
    const mass = T.MathUtils.smoothstep(area, 0.021, 0.117);
    const inward = center.clone().sub(hub);
    inward.y *= hub.y > bounds.max.y * 0.94 ? 1 : 0.079;
    inward
      .normalize()
      .multiplyScalar(0.08 + 0.137 * mass + 0.041 * rand(index + 49));
    const pivot = hub.clone().addScaledVector(inward, 0.47);
    const start = vertices.length / 3;
    const spin = rand(index + 151);
    const release =
      0.005 +
      0.041 * mass +
      0.041 * Math.abs(pivot.y - center.y) +
      0.063 * spin;
    // Edge weight marks fracture boundaries only. Backs and chipped side
    // walls have their own material mask. There are no interior diagonals.
    const emit = (v: T.Vector3, cut: number, edge = 0) => {
      vertices.push(v.x, v.y, v.z);
      surfaceData.push(cut, edge, 2.06 + release);
    };
    planes.push(floor);
    for (const face of polygons) {
      const inner = face.map((v) => {
        const chip = 0.5 + 0.5 * Math.sin(v.x * 47 + v.y * 26 + v.z * 19);
        return v
          .clone()
          .lerp(hub, 0.11 + 0.15 * chip)
          .addScaledVector(inward, 0.64 + 0.52 * chip);
      });
      const mid = face
        .reduce((acc, v) => acc.add(v), new T.Vector3())
        .divideScalar(face.length);
      for (let i = 0; i < face.length; i++) {
        const j = (i + 1) % face.length,
          a = face[i],
          b = face[j],
          c = inner[j],
          d = inner[i];
        const boundary = planes.some(
          (plane) =>
            Math.abs(plane.distanceToPoint(a)) < 1e-6 &&
            Math.abs(plane.distanceToPoint(b)) < 1e-6,
        );
        emit(a, 0, +boundary);
        emit(b, 0, +boundary);
        emit(mid, 0);
        if (!boundary) continue;
        const lipA = a.clone().lerp(d, 0.19).lerp(hub, 0.047);
        const lipB = b.clone().lerp(c, 0.19).lerp(hub, 0.047);
        emit(b, 1, 1);
        emit(a, 1, 1);
        emit(lipA, 1);
        emit(b, 1, 1);
        emit(lipA, 1);
        emit(lipB, 1);
        emit(lipB, 0.76);
        emit(lipA, 0.76);
        emit(d, 0.76);
        emit(lipB, 0.76);
        emit(d, 0.76);
        emit(c, 0.76);
      }
      for (let i = 2; i < inner.length; i++) {
        emit(inner[0], 0.52);
        emit(inner[i], 0.52);
        emit(inner[i - 1], 0.52);
      }
    }
    blocks.push({
      start,
      end: vertices.length / 3,
      pivot,
      mass,
      spin,
      release,
      bias: rand(index + 203),
    });
  }
  impacts.array.fill(0);
  const geometry = new T.BufferGeometry();
  const rest = new T.Float32BufferAttribute(vertices, 3);
  const position = rest.clone().setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("rest", rest);
  geometry.setAttribute(
    "cutEdge",
    new T.Float32BufferAttribute(surfaceData, 3),
  );

  // Solve from absolute time, including the lowest rotated corner. Seeking
  // and replaying therefore give the same contact without flattening a block.
  const point = new T.Vector3(),
    target = new T.Vector3(),
    stretch = new T.Vector3();
  const turn = new T.Quaternion(),
    axis = new T.Vector3(),
    transform = new T.Matrix4();
  let lastTime = -1,
    lastDepth = -1,
    lastForce = -1;
  function update(time: number, depth: number, force: number) {
    const phase = Math.max(0, time - 2.06);
    if (phase === lastTime && lastDepth === depth && lastForce === force)
      return;
    stretch.set(
      1 + (0.099 + 0.227 * depth) / rx,
      1,
      1 + (0.09 + 0.189 * depth) / rz,
    );
    const recomputeImpacts = lastDepth !== depth || lastForce !== force;
    let impactIndex = 0;
    for (const { start, end, pivot, mass, spin, release, bias } of blocks) {
      target.copy(pivot).sub(center).multiply(stretch);
      const angle = Math.atan2(target.z, target.x) + 1.35 * (bias - 0.5);
      const age = Math.max(0, phase - release);
      const reach = force * (3.42 - 1.71 * mass) * (0.73 + 0.58 * bias);
      const top = pivot.y - bounds.min.y;
      const launch =
        (2.02 - 1.45 * mass) * force * (0.37 + spin) + 0.31 * target.y;
      const hit =
        (launch + Math.sqrt(launch * launch + 30 * Math.max(0, top - 0.16))) /
        15;
      const air = Math.min(age, hit),
        land = age - air;
      const slide = air + 0.095 * (1 - Math.exp(-land * 7));
      const distance = reach * (slide + 0.172 * (1 - Math.exp(-11 * slide)));
      target.add(center);
      const directionX = Math.cos(angle) + 0.48 * Math.sign(Math.cos(angle)),
        directionZ = Math.sin(angle);
      if (recomputeImpacts) {
        const range = reach * (hit + 0.172 * (1 - Math.exp(-11 * hit)));
        impacts.setXYZW(
          impactIndex++,
          target.x + directionX * range,
          target.z + directionZ * range,
          2.06 + release + hit,
          top,
        );
      }
      target.x += distance * directionX;
      target.z += distance * directionZ;
      target.y += air * (launch - 7.5 * air);
      const bounce = Math.max(0, land * (1.35 - 0.59 * mass - 7.5 * land));
      axis.set(Math.sin(angle), spin - 0.47, -Math.cos(angle)).normalize();
      turn.setFromAxisAngle(axis, (2.8 + 6 * spin) * (1 - 0.52 * mass) * slide);
      const scale =
        (1 - (0.42 - 0.22 * mass) * T.MathUtils.smoothstep(age, 0, 0.168)) *
        (1 -
          T.MathUtils.smoothstep(
            land,
            0.042 + 0.17 * mass * spin,
            0.25 + 0.13 * bias + 0.103 * mass,
          ));
      transform.compose(
        target,
        turn,
        point.copy(stretch).multiplyScalar(scale),
      );
      let low = Infinity;
      for (let i = start; i < end; i++) {
        point.fromBufferAttribute(rest, i).sub(pivot).applyMatrix4(transform);
        low = Math.min(low, point.y);
        position.setXYZ(i, point.x, point.y, point.z);
      }
      const contact = bounds.min.y + 0.006 - low;
      const correction =
        age === 0
          ? 0.006
          : Math.max(0, contact) +
            Math.min(0, contact) * T.MathUtils.smoothstep(land, 0, 0.055) +
            bounce;
      if (correction !== 0)
        for (let i = start; i < end; i++)
          position.setY(i, position.getY(i) + correction);
    }
    if (recomputeImpacts) impacts.needsUpdate = true;
    lastTime = phase;
    lastDepth = depth;
    lastForce = force;
    position.needsUpdate = true;
  }
  return { geometry, update };
}

// Bake a seamless height field once. RG stores tangent slopes, B the
// frost deposit and A the eroded grooves. Mips filter the tiny pits at range.
function frostNormalMap() {
  const n = 512,
    data = new Uint8Array(n * n * 4),
    height = new Float32Array(n * n);
  const noise = new Float32Array(n * n);
  let seed = 918267;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[i] = seed / 4294967296;
  }
  function sample(u: number, v: number, cols: number, rows = cols) {
    const x = u * cols,
      y = v * rows,
      ix = Math.floor(x),
      iy = Math.floor(y);
    const x0 = ix & (cols - 1),
      x1 = (ix + 1) & (cols - 1),
      y0 = (iy & (rows - 1)) * n,
      y1 = ((iy + 1) & (rows - 1)) * n;
    const a = (x - ix) ** 2 * (3 - 2 * (x - ix)),
      b = (y - iy) ** 2 * (3 - 2 * (y - iy));
    return T.MathUtils.lerp(
      T.MathUtils.lerp(noise[x0 + y0], noise[x1 + y0], a),
      T.MathUtils.lerp(noise[x0 + y1], noise[x1 + y1], a),
      b,
    );
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        u = x / n,
        v = y / n;
      const warp = sample(u, v, 8) * 0.042 + sample(u, v, 32) * 0.006;
      const flake =
        sample(u + warp, v, 32) * 0.57 +
        sample(u, v, 64) * 0.28 +
        sample(u, v, 128) * 0.15;
      const pits = T.MathUtils.smoothstep(sample(u, v, 128), 0.63, 0.97);
      const groove =
        1 -
        T.MathUtils.smoothstep(
          Math.abs(sample(u, v - u + warp, 8, 64) - 0.52),
          0,
          0.138,
        );
      const frost = T.MathUtils.smoothstep(flake, 0.42, 0.82);
      height[i] =
        sample(u, v + warp, 16) * 2.5 +
        flake * 1.56 -
        pits * 0.4 -
        groove * (0.11 + frost * 0.38) +
        noise[i] * 0.086;
      data[4 * i + 2] = Math.round(frost * 255);
      data[4 * i + 3] = Math.round(groove * 255);
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx =
        height[y * n + ((x + n - 1) % n)] - height[y * n + ((x + 1) % n)];
      const dy = height[(i + n * n - n) % (n * n)] - height[(i + n) % (n * n)];
      data[4 * i] = T.MathUtils.clamp(Math.round(128 + dx * 139), 0, 255);
      data[4 * i + 1] = T.MathUtils.clamp(Math.round(128 + dy * 139), 0, 255);
    }
  const texture = new T.DataTexture(data, n, n);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// The optical shell and the pillars use Three's opaque-scene transmission
// pass. The suit stays opaque behind the shell so it is actually refracted.
function frozenMaterial(
  header: string,
  inputs: Record<string, T.IUniform>,
  pillar: boolean,
) {
  const mat = new T.MeshPhysicalMaterial({
    color: 0xb1e5ff,
    metalness: 0,
    roughness: 0.16,
    envMapIntensity: 0.49,
    ior: 1.31,
    transmission: 1,
    thickness: 1,
    attenuationColor: pillar ? 0x137cea : 0x8ce6ff,
    attenuationDistance: 0.26,
    clearcoat: 1,
    clearcoatRoughness: 0.067,
    flatShading: true,
  });
  mat.customProgramCacheKey = () => (pillar ? "frost-prism" : "frost-shell");
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, inputs);
    const shared =
      (pillar ? "#define ICE_PILLAR\n" : "") +
      header +
      freezeField +
      `
 uniform sampler2D iceNormals;
 varying vec3 icePoint;
 varying float vIceU;
 varying vec2 icy; // path length (pillar) or separation (shell), and height
 #ifndef ICE_PILLAR
 varying vec3 radialPoint;
 varying float fault;
 #endif
 `;
    shader.vertexShader =
      shared +
      (pillar
        ? ""
        : "attribute vec3 rest; attribute vec3 cutEdge; uniform vec3 hullCenter; uniform vec2 hullRadius;\n") +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        pillar
          ? `
 float index=float(gl_InstanceID);
 float a=index*2.39996+.18*sin(index*7.);
 float k=hash(vec2(index,91.)),j=hash(vec2(index,17.));
 float height=position.y+.5;
 float onset=.11+.31*j;
 float u=smoothstep(onset,onset+.32+.27*k,p)*sat(freeze*1.3);
 float age=max(0.,p-2.075-.07*j);
 float scale=u*(1.-smoothstep(.02,.36,age));
 float width=(.064+.138*k)*scale;
 float front=smoothstep(-.18,.85,dot(polar(a),normalize(vec2(.46,1.))));
 float lengthNow=(.24+1.16*sq(k))*(1.-.58*front)*spire;
 vec3 transformed=position;
 float cap=smoothstep(.61,1.,height);
 transformed.xz*=width*(1.04-.88*cap);
 transformed.y=scale*lengthNow*(height+cap*.105*position.x);
 transformed.xz+=scale*vec2(.046,-.021)*cap;
 transformed.xy=spin(-.15-j*.57-age*2.)*transformed.xy;
 transformed.xz=spin(a)*transformed.xz+polar(a)*(.42+.46*j+age*scatter*1.6);
 transformed.y=max(baseY+.007,baseY+.012+transformed.y+age*(1.7-5.*age));
 vIceU=uv.x;
 icy=vec2(width*1.83*(1.-.76*cap),height);
 icePoint=transformed;
 `
          : `
 vec3 transformed=position;
 float y=(rest.y-baseY)/bodyH;
 radialPoint=vec3((rest.xz-hullCenter.xz)/hullRadius,(y-.56)*1.18).xzy;
 icePoint=rest;
 fault=cutEdge.y;
 vIceU=cutEdge.x;
 icy=vec2(smoothstep(cutEdge.z,cutEdge.z+.14,p),y);
`,
      );
    // Vary the optical path without replacing Three's attenuation or scene sampling.
    const transmission = T.ShaderChunk.transmission_fragment.replace(
      "material.thickness = thickness;",
      "material.thickness = opticalPath;",
    );
    shader.fragmentShader =
      shared +
      cells +
      "\n" +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
 #include <roughnessmap_fragment>
 #ifndef ICE_PILLAR
 float arrival=frost(icePoint);
 if(arrival<-.018 || (vIceU>0. && icy.x<=0.))discard;
 #endif
 vec3 loc=icePoint;
 // Follow the dominant plane of each facet, including side and cap faces.
 vec3 plane=abs(cross(dFdx(loc),dFdy(loc)));
 vec3 axis=plane.y>max(plane.x,plane.z)?vec3(0.,1.,0.):(plane.x>plane.z?vec3(1.,0.,0.):vec3(0.,0.,1.));
 vec3 tangentU=vec3(1.-axis.x,0.,axis.x);
 vec3 tangentV=vec3(0.,1.-axis.y,axis.y);
 vec2 projected=vec2(dot(tangentU,loc),dot(tangentV,loc));
 float fog=fbm(projected*vec2(8.,6.)+vec2(-loc.z*1.9,loc.z*.86));
 float scratches=grain2(projected*vec2(123.,58.));
 float rime=smoothstep(.51,.81,fog+.22*(scratches-.5));
 float melt=grain2(projected*vec2(36.,8.)+vec2(0.,p*1.27));
 float film=wetness*smoothstep(.33,.68,1.-fog+.19*melt);
 vec4 grainMap=texture2D(iceNormals,projected*.89);
 vec4 smallMap=texture2D(iceNormals,spin(1.16)*projected*2.64+vec2(.43,.24));
 float deposit=grainMap.b*.72+smallMap.b*.28;
 float furrow=grainMap.a*(.24+.76*deposit);
 #ifdef ICE_PILLAR
 float abrasion=.55;
 #else
 float abrasion=max(vIceU,max(icy.x*.46,smoothstep(.46,.98,length(cross(radialPoint,normalize(cameraPosition-vWorldPosition))))));
 #endif
 float bumpStrength=normalDetail*(.2+.21*abrasion+.31*deposit+.17*furrow);
 float granular=normalDetail*(deposit*.72+furrow*.28)*(.47+.53*abrasion);
 film*=1.-.67*sat(granular);
 #ifdef ICE_PILLAR
 roughnessFactor=clamp(.048+.53*(1.-polish)+.21*rime-.08*film+.19*granular,.045,.83);
 #else
 roughnessFactor=clamp(.028+.54*sq(1.-polish)+.045*rime-.025*film+.118*granular,.025,.68);
 #endif
 `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
 #include <normal_fragment_maps>
 // Derivatives of the rest-space UVs keep the texture glued to tumbling blocks.
 vec3 dpX=dFdx(-vViewPosition),dpY=dFdy(-vViewPosition);
 vec3 perpY=cross(dpY,normal),perpX=cross(normal,dpX);
 vec3 tanU=perpY*dFdx(projected.x)+perpX*dFdy(projected.x);
 vec3 tanV=perpY*dFdx(projected.y)+perpX*dFdy(projected.y);
 float invScale=inversesqrt(max(1e-14,max(dot(tanU,tanU),dot(tanV,tanV))));
 vec2 slopes=(grainMap.xy-.502)*2.+spin(-1.16)*(smallMap.xy-.502)*.83;
 vec3 bump=(tanU*slopes.x+tanV*slopes.y)*invScale;
 normal=normalize(normal+bump*bumpStrength);
 vec3 normalWS=transformNormalByInverseViewMatrix(normal,viewMatrix);
 vec3 eye=normalize(cameraPosition-vWorldPosition);
 float facing=clamp(dot(normalWS,eye),0.,1.);
 float fresnel=pow(1.-facing,4.);
 #ifdef ICE_PILLAR
 float border=1.;
 float opticalPath=iceDepth*icy.x*(1.46-.58*facing);
 #else
 float border=max(max(1.-smoothstep(.24,.91,facing),smoothstep(.89,1.1,icy.y)),
                  max(1.-smoothstep(.02,.23,icy.y),max(icy.x*.74,vIceU)));
 float rim=smoothstep(.56,.99,length(cross(radialPoint,eye)));
 border=max(border*(.45+.55*max(rim,icy.x)),rim*.78);
 float opticalPath=iceDepth*(.038+.27*border+.027*rime);
 #endif
 vec3 ray=refract(-eye,normalWS,1./ior);
 vec3 farPoint=loc+ray*(opticalPath+.12*(1.-border))*parallax;
 vec2 deep=vec2(dot(tangentU,farPoint),dot(tangentV,farPoint))*grain;
 vec2 broken=spin(-.75)*deep*vec2(.76,1.12)+vec2(.56,.19)*fbm(deep*1.3);
 broken+=.067*grain2(deep*7.2);
 vec2 vein=cell(broken);
 float split=1.-smoothstep(.001,.012+min(.042,fwidth(vein.x)*.64),vein.x);
 float growth=smoothstep(1.77,2.014,p);
 float front=smoothstep(1.78,2.038,p)*1.78-length(loc-vec3(0.,baseY+.64*bodyH,0.));
 growth*=smoothstep(-.085,.095,front);
 float flaw=split*smoothstep(.24,.86,vein.y+growth*.56);
 vec2 fleck=deep*8.1;
 vec2 pocket=fract(fleck)-.5;
 float air=step(.946,hash(floor(fleck)));
 float resolved=1.-smoothstep(.19,.49,max(fwidth(fleck.x),fwidth(fleck.y)));
 float bubbles=air*mix(bell(length(pocket),.14),
    .57*bell(length(pocket)-.157,.047)+bell(length(pocket-vec2(-.053,.072)),.071),resolved);
 float depthBand=fbm(deep*vec2(1.2,2.2)+vein.y*.59);
 float milk=.12+rime*.41+.25*smoothstep(.4,.73,depthBand);
 // A second, shallower plane of fine, broken-up mineral inclusions.
 vec2 mid=mix(projected*grain,deep,.32);
 float thread=grain2(mid*vec2(3.5,6.));
 vec2 hairline=cell(spin(.47)*mid*2.6+thread*.19);
 float hair=(1.-smoothstep(.004,.039,hairline.x))*smoothstep(.47,.76,thread)*(.14+.62*hairline.y);
 float internal=bell(vein.x-.064,.063)*sat(.19+vein.y-depthBand);

 #ifdef ICE_PILLAR
 float bevel=smoothstep(.435,.499,abs(fract(vIceU*6.)-.5));
 diffuseColor.rgb=mix(vec3(.17,.54,.87),vec3(.82,.96,1.),milk*.66);
 #else
 float cut=(1.-fault)/max(fwidth(fault),.0001);
 float bevel=1.-smoothstep(.16,1.34,cut);
 bevel*=.041+.19*border*sq(1.-fog+.23)+growth*.52;
 diffuseColor.rgb=mix(vec3(.94,.985,1.),vec3(.13,.54,.92),max(border*.87,.68*sq(1.-clarity)));
 #endif
 `,
        )
        .replace(
          "#include <clearcoat_normal_fragment_begin>",
          `
 #include <clearcoat_normal_fragment_begin>
 clearcoatNormal=normalize(mix(nonPerturbedNormal,normal,.78));
 `,
        )
        .replace(
          "#include <lights_physical_fragment>",
          `
 #include <lights_physical_fragment>
 material.clearcoat=film;
 #ifndef ICE_PILLAR
 material.clearcoat*=.27+.73*border;
 #endif
 material.clearcoatRoughness=.043+.16*(1.-polish)+.2*granular;
 `,
        )
        .replace(
          "#include <transmission_fragment>",
          transmission.replace(
            "material.transmission = transmission;",
            pillar
              ? "material.transmission = clarity*(1.-.44*milk);"
              : "material.transmission = (1.-sq(1.-clarity))*(1.-milk*(.022+.46*border));",
          ) +
            `
 // Thin, backlit regions have a broader, softer light lobe. This is a
 // local scattering approximation, not a screen-space diffusion pass.
 vec3 lightDir=normalize(vec3(-.56,.73,-.44));
 float wrap=sat((dot(normalWS,lightDir)+.48)/1.48);
 float back=sq(sat(dot(eye,-lightDir-normalWS*.21)));
 float softLight=scattering*(.112+.57*wrap+.86*back)*exp(-opticalPath*2.2);
 vec3 frostLight=mix(tint,vec3(.78,.97,1.),milk*.72);
 #ifdef ICE_PILLAR
 totalDiffuse*=mix(vec3(.27,.5,.79),vec3(.54,.82,.96),clarity)*(.78+.32*vein.y);
 totalDiffuse+=frostLight*softLight*(.24+milk*.96+internal*.51);
 #else
 totalSpecular*=.22+.69*border;
 totalEmissiveRadiance+=tint*icy.x*vIceU*(.03+.21*granular+.072*rime);
 totalDiffuse*=mix(vec3(1.),vec3(.26,.58,.79),icy.x*(1.-vIceU));
 totalDiffuse*=mix(vec3(1.),vec3(.17,.53,.93),.83*border);
 float stripe=dot(loc,vec3(.64,-.87,.24))+dot(eye,vec3(.56,.19,.35))+.037*(melt-.5);
 float sheen=bell(stripe+.69,.048)+.54*bell(stripe+.78,.014)+.39*bell(stripe+.44,.18);
 totalEmissiveRadiance+=mix(tint,vec3(.8,1.,1.),.41)*(.008+.11*sq(rim)+sheen*(.036+.15*film)+.058*milk);
 totalEmissiveRadiance+=vec3(.014,.31,.74)*(.036+.3*rim)*bell(depthBand-.55,.059);
 totalDiffuse+=frostLight*softLight*(.026+border*(.48+milk+.42*internal));
 #endif
 vec3 reflected=reflect(-eye,normalWS);
 float width=.012+.075*roughnessFactor+.013*granular;
 float streak=bell(dot(reflected,normalize(vec3(.8,-.45,.24)))-.34+.095*film*(melt-.5),width)*smoothstep(-.41,.46,reflected.y);
 float key=bell(reflected.y-.67+.063*film*(melt-.5),width*1.2)*smoothstep(-.13,.52,reflected.x);
 vec3 sparkle=vec3(.83,.96,1.12)*(key+streak)*(.09+.95*film+.34*polish);
 float chips=pow(sat(dot(normalWS,normalize(vec3(-.24,.53,.82)))),32.);
 totalEmissiveRadiance+=vec3(.61,.89,1.)*granular*(.12+.73*chips+.31*furrow);
 float seam=flaw*(.17+.14*milk+growth*.49)+.66*bubbles+hair*(.46+growth)+.24*rime*scratches;
 float stress=pulse(1.91,2.03,2.08,2.21);
 float relief=.13+.87*border;
 totalEmissiveRadiance+=sparkle*(.18+.63*border)+frostLight*(.046*relief+.8*fresnel+.82*bevel)+vec3(.05,.42,.77)*internal*.48*relief;
 seam*=max(.19+.81*border,growth);
 #ifndef ICE_PILLAR
 seam*=1.-.93*icy.x;
 totalDiffuse*=1.-.46*pulse(1.91,2.01,2.039,2.08);
 totalEmissiveRadiance+=vec3(.18,.79,1.21)*bevel*stress*1.63;
 stress*=1.-icy.x;
 #endif
 // Grazing facets reflect a cool arc between the two crack planes.
 float arc=bell(reflected.y+.33*reflected.x+.23,.044+.22*roughnessFactor);
 float glint=arc*relief*(.28+.69*depthBand)*(.45+.55*film);
 totalEmissiveRadiance+=vec3(.16,.56,.94)*glint;
 totalEmissiveRadiance+=vec3(.66,.92,1.12)*(seam+flaw*(stress*1.34+bell(front,.095)*1.49));
 totalEmissiveRadiance+=tint*stress*hair*bell(front-.12,.23)*2.14;
 #ifdef ICE_PILLAR
 totalEmissiveRadiance+=tint*(.037+.36*sq(icy.y))*bell(depthBand-.53,.094);
 #else
 totalEmissiveRadiance+=vec3(.4,.87,1.3)*bell(arrival,.019)*pulse(.04,.21,.91,1.15);
 #endif
 `,
        );
  };
  return mat;
}

export function createDemo(host: Host) {
  const body = host.previewModel;
  if (!body) throw new Error("Frost Shatter requires a surface model");
  const fx = sequence(host, {
    duration: 3.6,
    releasePose: 0.84,
    frame: [2.86, 2.7, 1.1],
    view: [0.46, 0.18, 1],
    extent: 3,
    fields: [
      "freeze",
      "grain",
      "spire",
      "scatter",
      "iceDepth",
      "clarity",
      "scattering",
      "parallax",
      "polish",
      "wetness",
      "normalDetail",
    ],
  });
  // Keep the mannequin opaque in the transmission pass throughout the freeze.
  const suit = fx.layer(
    body.geometry,
    `
 float jolt=max(0.,p-2.064);
 float recoil=sin(26.*jolt)*exp(-12.*jolt)*scatter*freeze;
 pos.z-=.095*recoil*sq((position.y-baseY)/bodyH);
 pos.y-=.022*recoil*(position.y-baseY);
 `,
    `
 vec3 n=surfaceNormal;
 float light=sat(dot(n,normalize(vec3(-.44,.69,.59))));
 float edge=pow(1.-abs(n.z),3.);
 vec3 alloy=mix(vec3(.019,.024,.046),vec3(.69,.68,.67),sq(light));
 float bounce=sq(sat(dot(n,normalize(vec3(.82,-.54,.12)))));
 alloy+=vec3(.39,.14,.034)*bounce;
 float gloss=pow(sat(dot(n,normalize(vec3(-.31,.46,1.)))),24.);
 if(!isQuinn) col=alloy+vec3(.69,.55,.38)*gloss+edge*vec3(.27,.37,.54);
 col+=tint*pulse(2.017,2.058,2.09,2.28)*(.16+1.18*edge)*freeze;
 `,
    "solid",
  );
  const iceNormals = frostNormalMap();
  suit.material.uniforms.iceNormals = { value: iceNormals };
  const hullCenter = new T.Vector3();
  const hullRadius = new T.Vector2();
  let hullVersion = body.version;
  const impacts = new T.InstancedBufferAttribute(
    new Float32Array((shellSites + secondarySites) * 4),
    4,
    false,
    sprayCount,
  );
  let hull = iceHull(body.bounds, hullCenter, hullRadius, impacts);
  const shell = new T.Mesh(
    hull.geometry,
    frozenMaterial(
      fx.header,
      {
        ...suit.material.uniforms,
        hullCenter: { value: hullCenter },
        hullRadius: { value: hullRadius },
      },
      false,
    ),
  );
  const hex = new T.CylinderGeometry(1, 1, 1, 6, 5, false);
  const prism = new T.InstancedBufferGeometry();
  prism.index = hex.index;
  for (const [name, attr] of Object.entries(hex.attributes))
    prism.setAttribute(name, attr);
  prism.instanceCount = 26;
  const crown = new T.Mesh(
    prism,
    frozenMaterial(fx.header, suit.material.uniforms, true),
  );
  shell.frustumCulled = crown.frustumCulled = false;
  suit.add(shell, crown);
  // The launch is staggered from the chest outwards. Solve the first ground
  // contact analytically so paused scrubbing and normal playback agree.
  const shard = fx.layer(
    new T.DodecahedronGeometry(1),
    `
 float h=(.008+.033*pow(seed.z,3.))*spire;
 float start=rupture(anchor);
 float age=max(0.,p-start);
 float top=anchor.y-baseY;
 float lift=(.8+2.65*seed.y)*scatter;
 float hit=(lift+sqrt(lift*lift+16.*max(0.,top)))/8.;
 float bounce=max(0.,age-hit);
 float flight=min(age,hit);
 float visible=smoothstep(-.02,.11,frost(anchor))*(1.-smoothstep(.32+.25*seed.x,.68+.28*seed.x,age));
 float size=visible*smoothstep(0.,.019,age);
 vec2 dir=normalize(anchor.xz+.28*polar(seed.x*tau));
 float distanceNow=.2+scatter*(1.05+1.47*seed.x)*(1.-exp(-flight*5.9)+.14*bounce);
 vec3 center=anchor;
 center.xz+=dir*distanceNow;
 center.y=baseY+max(.012,top+flight*(lift-4.*flight)+max(0.,bounce*(1.1-4.8*bounce)));
 pos*=vec3(.007+.017*seed.y,h,.011+.009*seed.x)*size;
 pos.xy=spin((seed.x-.5)*1.53+age*(13.+23.*seed.z))*pos.xy;
 pos.yz=spin(seed.y-.5+age*(7.+14.*seed.x))*pos.yz;
 pos.xz=spin(id+age*(1.+6.*seed.y))*pos.xz;
 pos+=center;
 pos.y=max(pos.y,baseY+.008);
 `,
    `
 vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
 vec3 v=normalize(cameraPosition-point3);
 float edge=1.-abs(dot(n,v));
 float glintLight=bell(reflect(-v,n).y-.47,.13);
 col=tint*(.17+.39*seed.z+edge)+vec3(.84,.98,1.1)*(glintLight+sq(edge)*.33);
 opacity=.29+.49*edge+.14*glintLight;
 `,
    "glass",
    154,
    freezeField,
  );
  fx.attach(shard);
  // Debris hits the floor in waves. Each impact drives a low puff and
  // six short, fast jets. Attribute divisors share the block's landing data.
  const spray = fx.flare(
    `
 float age=p-impact.z;
 float puff=step(mod(id,${sprayCount}.),.5);
 float u=sat(age*mix(4.4+seed.y,3.15,puff));
 float power=sat(impact.w/bodyH);
 float cover=smoothstep(-.02,.07,frost(vec3(0.,baseY+impact.w,0.)));
 vec2 shift=polar(seed.x*tau)*(.025+u*(.1+.33*seed.z))*(1.-puff);
 pos=vec3(impact.x+shift.x,baseY+.012+u*(1.-u)*(.33+.68*power)*(.39+seed.y),impact.y+shift.y);
 radius=mix(vec2(.006+.014*seed.y),vec2(.45,.17)*(.33+u),puff);
 radius*=sin(sqrt(u)*3.14159)*(.38+.94*power)*cover;
 `,
    `
 float puff=step(mod(id,${sprayCount}.),.5);
 col=tint+.38;
 opacity=bell(r,.56)*mix(.89,.37*fbm(q*3.2+id),puff);
 `,
    (shellSites + secondarySites) * sprayCount,
    freezeField +
      `
 #ifdef IS_VERTEX
 attribute vec4 impact;
 #endif
 `,
  );
  spray.geometry.setAttribute("impact", impacts);
  fx.disk(
    `pos=pos*1.6+vec3(0.,baseY+.014,0.);`,
    `
 float age=smoothstep(.11,.71,p);
 float noise=fbm(q*6.);
 float radius=.87*age+.21*(noise-.5);
 vec2 v=q*vec2(4.,4.6)+.41*noise;
 float gap=cell(v).x;
 float frostEdge=bell(r-radius,.075);
 float crack=bell(gap,.022)*smoothstep(.18,.68,noise);
 float shock=sat((p-2.055)*2.4);
 float wave=bell(r-.94*(1.-sq(1.-shock)),.032)*pulse(2.05,2.12,2.23,2.52);
 col=tint*(.052+.3*noise+.28*frostEdge+wave)+vec3(.62,.95,1.)*(crack*.68+wave*.62);
 opacity=pulse(.08,.32,2.41,3.36)*(.43+.39*noise)*(1.-smoothstep(radius-.23,radius+.03,r));
 `,
    1,
    "glow",
    cells,
  );
  // Two curling waves of powdered frost, one at the freeze, one on rupture.
  fx.flare(
    `
 float burst=step(.5,mod(id,2.));
 float age=sat((p-mix(.12,2.06,burst)-.09*seed.x)*mix(.57,1.39,burst));
 float a=seed.y*tau+.31*age;
 pos=vec3(cos(a),0.,sin(a))*(.19+(.46+seed.z*.74)*(1.-sq(1.-age)));
 pos.y=baseY+.054+age*(.24+.45*seed.x)+burst*bodyH*(.23+.54*seed.z);
 pos.xz*=1.+burst*.46;
 radius=vec2(.53,.29)*(1.+.53*burst)*sin(3.14159*age)*(.46+.85*seed.z)*sat(freeze*1.7);
 `,
    `
 float mist=fbm(q*2.94+vec2(id,t*-.62));
 col=tint*.62+.21;opacity=.19*bell(r,.53)*smoothstep(.16,.63,mist);
 `,
    54,
  );
  fx.flare(
    `
 float age=sat((p-2.038-.04*seed.x)*1.1);
 float a=seed.y*tau+.24*t;
 pos=vec3(polar(a)*(.32+seed.z*.61+age*scatter),0.).xzy;
 pos.y=baseY+.12+seed.x*bodyH+.12*sin(t*3.+id)+age*(.98-2.39*age);
 pos.y=max(baseY+.026,pos.y);
 radius=vec2(.011+.08*pow(seed.z,7.))*pulse(.21,1.05,2.27,3.11)*freeze;
 `,
    `col=tint*1.37+.54;opacity=glint(spin(.12*t+id)*q)*sq(sin(id+t*3.));`,
    94,
  );
  fx.flare(
    `
 pos=vec3(0.,baseY+bodyH*.62,0.)+vec3(0.,0.,1.1)*mat3(modelViewMatrix);
 radius=vec2(1.74,1.03);
 `,
    `
 col=tint*1.27+.6;
 opacity=(glint(spin(.17)*q)*1.48+.48*bell(r,.31))*pulse(2.009,2.044,2.073,2.186)*freeze;
 `,
  );
  fx.flare(
    `
 float elapsed=sat((p-2.049-.048*seed.x)*(1.02+seed.z*.54));
 float a=seed.y*tau;
 vec2 v=polar(a)*(.07+scatter*(1.-sq(1.-elapsed))*(.19+seed.z*1.13));
 pos=vec3(v.x,baseY+(.16+seed.x*.76)*bodyH+elapsed*(1.4-elapsed*2.9),v.y);
 pos.y=max(pos.y,baseY+.013);
 radius=vec2(.003+.012*seed.x)*sin(3.14*sqrt(elapsed))*freeze;
 `,
    `col=tint*1.53+.58;opacity=bell(r,.49);`,
    212,
  );
  // A short, expanding pressure front in the same plane as the flash.
  fx.flare(
    `
 float wave=1.-sq(1.-sat((p-2.064)*3.68));
 pos=vec3(0.,baseY+bodyH*.62,0.)+vec3(0.,0.,1.06)*mat3(modelViewMatrix);
 radius=vec2(2.43,2.06)*wave*(.6+.4*scatter);
 `,
    `
 float powder=fbm(q*6.41);
 float shell=r-.58+.064*(powder-.5);
 col=tint*1.87+.21;
 opacity=(bell(shell,.009)*.91+bell(shell+.049,.075)*.57)*powder*pulse(2.062,2.089,2.113,2.315)*freeze;
 `,
  );
  fx.strip(
    112,
    4,
    `
 float age=sat((p-2.045-seed.z*.046)*(2.9+1.6*seed.y));
 float a=seed.x*tau;
 float d=(1.-sq(1.-age))*scatter*(.51+1.1*seed.y);
 vec2 v=vec2(d*(.24+.52*age+(.76-.52*age)*uv.x),sin(uv.x*3.14159)*(uv.y-.5)*(.003+.016*sq(seed.z))*(1.-age));
 pos=vec3(spin(a)*v,(seed.z-.5)*d+.91)*mat3(modelViewMatrix);
 pos.y+=baseY+.62*bodyH-.21*age*age;
 `,
    `col=tint*1.6+.41;opacity=pulse(2.04,2.093,2.134,2.35)*st.x*freeze;`,
  );
  const demo = fx.finish((time) => {
    const phase = time % 3.6;
    return phase < 0.84 ? phase : Math.max(0.84, phase - 1.39);
  });
  return {
    ...demo,
    update(time: number) {
      demo.update(time);
      const phase = time % 3.6;
      shell.visible = phase > 0.061 && phase < 3.59;
      if (body.version !== hullVersion) {
        shell.geometry.dispose();
        hull = iceHull(body.bounds, hullCenter, hullRadius, impacts);
        shell.geometry = hull.geometry;
        hullVersion = body.version;
      }
      if (shell.visible)
        hull.update(
          phase,
          suit.material.uniforms.iceDepth.value,
          suit.material.uniforms.scatter.value,
        );
      spray.visible = phase > 2.08;
      crown.visible = phase > 0.11 && phase < 2.52;
    },
    dispose() {
      iceNormals.dispose();
      shell.material.dispose();
      shell.geometry.dispose();
      crown.material.dispose();
      prism.dispose();
      demo.dispose();
    },
  };
}
