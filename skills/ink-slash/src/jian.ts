import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { beats, cloudProgress, cloudStart, ease } from "./motion";

// Each side of the ridge has its own reflection. Keep the bevels sharp
// all the way to the point, including when the wrist rolls the blade over.
function bladeGeometry() {
  const sections = [
    [0, 0.048, 0.016],
    [0.31, 0.043, 0.014],
    [1.18, 0.033, 0.011],
    [1.34, 0.024, 0.008],
    [1.45, 0, 0],
  ];
  const facets = [
    [-1, 0, 0xbfcfdf],
    [-0.73, 0.46, 0x324455],
    [-0.12, 0.97, 0xffffff],
    [0.12, 0.97, 0x91a9bf],
    [0.77, 0.39, 0xf5faff],
    [1, 0, 0],
  ];
  const positions: number[] = [],
    colors: number[] = [];
  const color = new T.Color();
  for (const side of [1, -1]) {
    function vertex(i: number, j: number) {
      const [x, width, depth] = sections[i];
      positions.push(x, side * width * facets[j][0], side * depth * facets[j][1]);
      colors.push(color.r, color.g, color.b);
    }
    for (let j = 0; j < facets.length - 1; j++) {
      color.setHex(facets[j][2]);
      if (j === 2) color.multiplyScalar(1.75);
      for (let i = 1; i < sections.length; i++) {
        vertex(i - 1, j);
        vertex(i, j);
        vertex(i - 1, j + 1);
        if (i === sections.length - 1) continue;
        vertex(i - 1, j + 1);
        vertex(i, j);
        vertex(i, j + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function hiltGeometry() {
  const gold = 0xe5b366,
    jade = 0x154448,
    red = 0xcb291d;
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, hex: number) {
    const color = new T.Color(hex);
    const attr = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < attr.count; i++) attr.setXYZ(i, color.r, color.g, color.b);
    g.setAttribute("color", attr);
    if (!g.index) g.setIndex(Array.from({ length: attr.count }, (_, i) => i));
    parts.push(g);
  }
  function ring(x: number, width: number, radius: number, color: number) {
    add(
      new T.CylinderGeometry(radius, radius, width, 12).rotateZ(Math.PI / 2).translate(x, 0, 0),
      color,
    );
  }
  ring(-0.17, 0.34, 0.029, 0x131d25);
  const wrap = Array.from({ length: 129 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    return new T.Vector3(-0.322 + i * 0.0022, 0.029 * Math.cos(a), 0.029 * Math.sin(a));
  });
  add(new T.TubeGeometry(new T.CatmullRomCurve3(wrap), 128, 0.005, 5), 0x416366);
  ring(-0.055, 0.021, 0.04, gold);
  ring(-0.31, 0.012, 0.038, gold);
  ring(-0.343, 0.038, 0.052, jade);
  ring(-0.363, 0.012, 0.055, gold);
  ring(-0.376, 0.019, 0.026, red);

  // Twin cloud-shaped quillons with a raised blue-green enamel centre.
  const shape = new T.Shape();
  shape.moveTo(-0.047, 0);
  shape.quadraticCurveTo(-0.036, 0.097, 0.04, 0.14);
  shape.quadraticCurveTo(0.064, 0.136, 0.046, 0.107);
  shape.quadraticCurveTo(0.009, 0.067, 0.108, 0);
  shape.quadraticCurveTo(0.009, -0.067, 0.046, -0.107);
  shape.quadraticCurveTo(0.064, -0.136, 0.04, -0.14);
  shape.quadraticCurveTo(-0.036, -0.097, -0.047, 0);
  function guard(scale: number, depth: number, color: number) {
    add(
      new T.ExtrudeGeometry(shape, {
        depth,
        bevelSize: 0.006,
        bevelThickness: 0.009,
        bevelSegments: 1,
        curveSegments: 5,
      })
        .scale(scale, scale, 1)
        .translate(0, 0, -depth / 2),
      color,
    );
  }
  guard(1, 0.047, gold);
  guard(0.76, 0.061, jade);
  add(new T.OctahedronGeometry(1).scale(0.048, 0.037, 0.066).translate(0.012, 0, 0), gold);
  return mergeGeometries(parts);
}

function silkTassel() {
  const sides = 6,
    steps = 12;
  const strands = [0xf52a15, 0x9f0f0a, 0xd91a0b].map((red, i) => ({
    red,
    p: new T.Vector3(),
    length: 0.038 - i * 0.003,
    x: Math.cos((i * 2 * Math.PI) / 3),
    z: Math.sin((i * 2 * Math.PI) / 3),
  }));
  const ring = Array.from({ length: sides }, (_, j) => {
    const angle = (j * 2 * Math.PI) / sides;
    return new T.Vector2(Math.cos(angle), Math.sin(angle));
  });
  const geometry = new T.BufferGeometry();
  const position = new T.BufferAttribute(
    new Float32Array(strands.length * sides * (steps + 1) * 3),
    3,
  );
  position.setUsage(T.DynamicDrawUsage);
  const colors: number[] = [],
    indices: number[] = [];
  const color = new T.Color();
  for (const strand of strands) {
    for (let i = 0; i <= steps; i++) {
      color.setHex(i === 2 ? 0xffb84e : strand.red);
      for (let j = 0; j < sides; j++) {
        const a = colors.length / 3,
          b = j === sides - 1 ? a - j : a + 1;
        const shade = 0.9 + 0.31 * ring[j].x;
        colors.push(color.r * shade, color.g * shade, color.b * shade);
        if (i < steps) indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 0.49);
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true }));
  mesh.position.x = -0.383;
  const tangent = new T.Vector3(),
    right = new T.Vector3(),
    back = new T.Vector3();
  const [sweep, lift, thrust] = beats;
  const pulse = (x: number, w: number) => Math.exp(-((x / w) ** 2));
  function update(t: number) {
    // Cancel hand roll at the knot. Sample the acceleration of each cut
    // with increasing delay down the silk so seeking needs no frame history.
    mesh.parent!.getWorldQuaternion(mesh.quaternion).invert();
    const motion = ease(0, cloudStart, t) * (1 - ease(0.9, 1.5, t - thrust.at));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        age = t - 0.155 * u;
      const phase = Math.PI * cloudProgress(age);
      const cloud = 1.65 * Math.sin(phase);
      const x =
        cloud * Math.cos(2 * phase) +
        0.82 * pulse(age - lift.at - 0.04, 0.2) -
        2.5 * pulse(age - thrust.at, 0.17) +
        0.73 * pulse(age - thrust.at - 0.33, 0.21);
      const z =
        cloud * Math.sin(2 * phase) -
        2.1 * pulse(age - sweep.at, 0.17) +
        1.1 * pulse(age - sweep.at - 0.33, 0.17) -
        0.62 * pulse(age - 2.5, 0.28);
      const spread = 0.071 + 0.16 * u * u;
      const r = i < 2 ? 0.004 : i === 2 ? 0.012 : 0.011 * (1 - u ** 4);
      for (let s = 0; s < strands.length; s++) {
        const strand = strands[s],
          p = strand.p;
        let k = (s * (steps + 1) + i) * sides;
        tangent.set(x * motion + spread * strand.x, -1, z * motion + spread * strand.z).normalize();
        right.set(-tangent.y, tangent.x, 0).normalize();
        back.crossVectors(tangent, right);
        if (i) p.addScaledVector(tangent, strand.length);
        else p.set(0, 0, 0);
        for (let j = 0; j < sides; j++) {
          const a = r * ring[j].x,
            b = r * ring[j].y;
          position.setXYZ(
            k++,
            p.x + right.x * a + back.x * b,
            p.y + right.y * a + back.y * b,
            p.z + back.z * b,
          );
        }
      }
    }
    position.needsUpdate = true;
  }
  return { mesh, update };
}

export function createJian() {
  const group = new T.Group();
  const steel = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.48,
    roughness: 0.22,
  });
  const blade = new T.Mesh(bladeGeometry(), steel);
  const hilt = new T.Mesh(
    hiltGeometry(),
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.41, roughness: 0.34 }),
  );
  const tassel = silkTassel();
  blade.castShadow = hilt.castShadow = true;
  group.add(blade, hilt, tassel.mesh);
  function update(t: number, accentColor: number, glow: number) {
    steel.emissive
      .setHex(accentColor)
      .multiplyScalar(glow * 0.14)
      .addScalar(0.026);
    tassel.update(t);
  }
  function dispose() {
    group.removeFromParent();
    for (const mesh of [blade, hilt, tassel.mesh]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return { group, update, dispose };
}
