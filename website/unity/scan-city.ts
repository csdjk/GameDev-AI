import * as T from "three";

export function scanCityFrame(city: T.Group, aspect: number) {
  const camera = new T.PerspectiveCamera(48, aspect, 0.12, 160);
  const target = new T.Vector3(0, 1.1, 0);
  const zoomOut = T.MathUtils.clamp(1.25 / aspect, 1, 1.55);
  camera.position.set(9, 12.5, 16).multiplyScalar(zoomOut).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const bounds = new T.Box3(
    new T.Vector3(-13, 0, -13),
    new T.Vector3(13, 9, 13),
  );
  return {
    camera,
    target,
    bounds,
    focusBounds: bounds,
    objects: city.children as T.Mesh[],
    distance: camera.position.distanceTo(target),
  };
}

// Each batch shares a surface shader. Local coordinates keep windows and edge
// trims aligned on buildings of different sizes, even under camera motion.
const vertexShader = `
attribute vec3 facade;
varying vec3 world, face, style;
varying vec2 panel, span;
varying float eyeDepth;
void main(){
  vec4 p = instanceMatrix * vec4(position,1.);
  world = p.xyz;
  style = facade;
  vec3 scale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  face = normalize(mat3(instanceMatrix)*(normal/(scale*scale)));
  span = abs(normal.y)>.5 ? scale.xz : vec2(abs(normal.x)>.5 ? scale.z : scale.x,scale.y);
  panel = uv * span;
  vec4 eye = viewMatrix*p;
  eyeDepth = -eye.z;
  gl_Position = projectionMatrix*eye;
}`;

const fragmentShader = `
varying vec3 world, face, style;
varying vec2 panel, span;
varying float eyeDepth;
float hash(vec2 p){
  vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
  v += dot(v, v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
void main(){
  vec2 border = min(panel,span-panel);
  float rim = min(border.x,border.y);
  vec2 pixel = max(fwidth(panel),vec2(.001));
  float aa = min(pixel.x,pixel.y);
  float edge = 1.-smoothstep(.008,.016+aa,rim);
  float top = max(0.,face.y);
  float light = .65+.33*face.z-.27*face.x+top*.8;
  vec3 ice = vec3(.12,.53,1.);
  vec3 amber = vec3(1.,.25,.045);
  vec3 accent = mix(ice,amber,step(.62,style.y));
  vec3 c = vec3(.017,.036,.076)*light*style.z;
  if(style.x<.5){
    // Street grid, dashed center lines and curb lights.
    vec2 a = abs(mod(world.xz+3.,6.)-3.);
    float lane = min(a.x,a.y);
    float along = a.x<a.y ? world.z : world.x;
    float stripe = 1.-smoothstep(.012,.012+aa,abs(lane-.69));
    float dash = (1.-smoothstep(.01,.01+aa,abs(lane-.32))) * step(.55,fract(along*1.7));
    c *= .36+.4*smoothstep(.7,.75,lane);
    c += (stripe*.19+dash*.24)*vec3(.48,.61,.78);
    c += amber*.26*stripe*step(.72,fract(along*.65));
    c += vec3(.008,.04,.09)*exp(-.38*dot(world.xz,world.xz));
  } else if(style.x<1.5){
    // Broken strips of warm and cool rooms, recessed between dark mullions.
    vec2 cells = panel*vec2(5.,4.8);
    float lit = hash(floor(cells)+style.y*73.);
    float row = hash(vec2(floor(cells.y),style.y));
    vec2 window = abs(fract(cells)-.5);
    vec2 mask = 1.-smoothstep(vec2(.32,.11),vec2(.46,.26),window);
    float fade = 1.-smoothstep(.045,.16,max(pixel.x,pixel.y));
    float rooms = mask.x*mask.y*step(.71,lit+.23*row)*fade;
    float rails = 1.-smoothstep(.012,.02+pixel.y,abs(border.y-.105));
    float corner = 1.-smoothstep(.01,.03+pixel.x,abs(border.x-.07));
    float side = 1.-abs(face.y);
    c *= .46+.55*smoothstep(0.,3.,world.y);
    c += side*(rooms*(.07+.35*lit)*mix(ice,accent,step(.45,row))
           +accent*(rails*.17+corner*.1*step(.45,style.y)));
    c += edge*vec3(.025,.043,.087);
  } else if(style.x<2.5){
    c += edge*vec3(.045,.078,.13);
  } else if(style.x<3.5) {
    c = accent*style.z;
  } else {
    c = mix(vec3(.003,.031,.13),vec3(.03,1.8,3.),clamp(.38+face.y-.34*face.x,0.,1.));
  }
  float haze = max(eyeDepth-19.,0.)*.048;
  c = mix(vec3(.03,.056,.13),c,exp(-haze*haze));
  gl_FragColor = vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function addScanCity(scene: T.Scene) {
  const city = new T.Group();
  scene.userData.scanCity = city;
  scene.background = new T.Color(0x435e84);
  scene.add(city);
  const material = new T.ShaderMaterial({ vertexShader, fragmentShader });
  const batches: T.InstancedMesh[] = [];
  function batch(geometry: T.BufferGeometry) {
    const transforms: T.Matrix4[] = [],
      styles: number[] = [];
    function add(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      kind: number,
      hue = 0,
      power = 1,
      yaw = 0,
    ) {
      transforms.push(
        new T.Matrix4()
          .makeRotationY(yaw)
          .scale(new T.Vector3(w, h, d))
          .setPosition(x, y, z),
      );
      styles.push(kind, hue, power);
    }
    function finish() {
      geometry.setAttribute(
        "facade",
        new T.InstancedBufferAttribute(new Float32Array(styles), 3),
      );
      const mesh = new T.InstancedMesh(geometry, material, transforms.length);
      transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
      city.add(mesh);
      batches.push(mesh);
    }
    return { add, finish };
  }
  const boxes = batch(new T.BoxGeometry()),
    box = boxes.add;
  const drums = batch(new T.CylinderGeometry(0.5, 0.5, 1, 64));
  const road = 0,
    tower = 1,
    metal = 2,
    lamp = 3,
    gem = 4;
  let seed = 572;
  const random = () =>
    (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  box(0, -0.12, 0, 140, 0.24, 140, road);
  for (let i = -7; i < 7; i++)
    for (let j = -7; j < 7; j++) {
      const x = i * 6 + 3,
        z = j * 6 + 3;
      const r = Math.hypot(x, z);
      const near = r < 19;
      const front = x * 0.49 + z * 0.87;
      box(x, 0.075, z, 4.4, 0.15, 4.4, metal, 0, 0.8);
      const count = near ? 4 : 1;
      for (let k = 0; k < count; k++) {
        const bx = x + (near ? (k % 2 ? 1.04 : -1.04) : 0);
        const bz = z + (near ? (k < 2 ? -1.04 : 1.04) : 0);
        const distance = Math.hypot(bx, bz);
        if (distance < 3.9 || (near && Math.abs(bz + 6) < 1.95)) continue;
        const w = near ? 1.12 + random() * 0.75 : 2.3 + random() * 1.7;
        const d = near ? 1.15 + random() * 0.7 : 2.6 + random() * 1.45;
        const hue = random(),
          variation = 0.55 + random() * 0.95;
        const maxHeight = near ? (front > 1 ? 2.3 : 6.8) : 14;
        const height =
          0.55 + random() ** 1.55 * maxHeight * Math.min(1, distance / 8);
        box(bx, 0.15 + height * 0.5, bz, w, height, d, tower, hue, variation);
        if (!near) continue;
        const y = height + 0.15;
        box(bx, y + 0.045, bz, w + 0.05, 0.09, d + 0.05, metal, hue, 1.4);
        if (hue > 0.28)
          box(
            bx - 0.1,
            y + 0.17,
            bz,
            w * 0.6,
            0.18,
            d * 0.72,
            metal,
            hue,
            0.62,
          );
        else
          for (let v = -1; v <= 1; v++)
            box(
              bx + v * w * 0.23,
              y + 0.14,
              bz,
              w * 0.16,
              0.1,
              d * 0.58,
              metal,
              hue,
              0.58,
            );
        if (height > 2.4) {
          box(bx, y + 0.6, bz, 0.05, 1, 0.05, metal);
          box(bx, y + 1.13, bz, 0.075, 0.09, 0.075, lamp, 1, 1.9);
        }
      }
    }
  // Twin viaducts flank an open crossing, with gaps under the decks.
  for (const z of [-6, 6]) {
    const y = z < 0 ? 2.25 : 0.83;
    box(0, y, z, 44, 0.22, 1.44, metal);
    for (const side of [-1, 1]) {
      box(0, y + 0.14, z + side * 0.71, 44, 0.14, 0.065, metal);
      box(0, y + 0.13, z + side * 0.75, 44, 0.032, 0.02, lamp, 1, 0.96);
      for (let i = -8; i <= 8; i++) {
        box(
          i * 2.5,
          y + 0.12,
          z + side * 0.28,
          1.1,
          0.02,
          0.022,
          lamp,
          0,
          0.38,
        );
        box(
          i * 2.5,
          y + 0.23,
          z + side * 0.71,
          0.12,
          0.055,
          0.07,
          lamp,
          1,
          1.8,
        );
      }
    }
    for (let i = -5; i <= 5; i++)
      box(i * 4 + 0.8, y * 0.5, z, 0.32, y, 1.05, metal);
  }
  for (const [width, y, h, kind, power] of [
    [5.1, 0.16, 0.32, metal, 1],
    [4.55, 0.34, 0.06, lamp, 1.8],
    [4.4, 0.43, 0.14, metal, 1.3],
    [3.35, 0.53, 0.07, lamp, 0.65],
    [3.22, 0.59, 0.12, metal, 0.55],
    [1.85, 0.73, 0.23, metal, 1.5],
    [1.52, 0.87, 0.05, lamp, 3],
    [1.35, 0.98, 0.2, metal, 0.6],
    [0.84, 1.11, 0.08, lamp, 4],
  ])
    drums.add(0, y, 0, width, h, width, kind, 0, power);
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      x = Math.sin(a),
      z = Math.cos(a);
    box(
      x * 1.94,
      0.515,
      z * 1.94,
      0.045,
      0.03,
      i % 4 ? 0.15 : 0.32,
      lamp,
      i % 4 ? 0 : 1,
      0.78,
      a,
    );
    if (i % 6 === 0) {
      box(x * 2.37, 0.49, z * 2.37, 0.41, 0.39, 0.41, metal, 0, 1.15, a);
      box(x * 2.37, 0.7, z * 2.37, 0.27, 0.035, 0.18, lamp, 1, 1.85, a);
    }
  }
  const crystal = batch(new T.OctahedronGeometry(1));
  crystal.add(0, 2.07, 0, 0.53, 0.83, 0.53, gem);
  boxes.finish();
  drums.finish();
  crystal.finish();
  return () => {
    scene.remove(city);
    delete scene.userData.scanCity;
    for (const mesh of batches) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
  };
}
