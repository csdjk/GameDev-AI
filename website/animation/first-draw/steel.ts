import * as THREE from "three";
import { arcAt, length, radius } from "./arc.ts";

// Ring stations are measured from the mouth. The grip is straight behind it.
function point(s: number, y: number, z: number) {
  if (s <= 0) return new THREE.Vector3(s, y, z);
  const p = arcAt(s, new THREE.Vector3());
  return p.set(p.x - y * Math.sin(s / radius), p.y + y * Math.cos(s / radius), z);
}

type Vertex = [THREE.Vector3, number];
type Ring = [s: number, y: number, z: number, color: number];

// Batch the turned parts and the woven strips by finish, with shared seam normals.
class Surface {
  private positions: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  grid(rows: number, cols: number, vertex: (r: number, c: number) => Vertex, closed = false, flip = false) {
    const tint = new THREE.Color();
    let last: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const row: number[] = [];
      for (let c = 0; c <= cols; c++) {
        if (closed && c === cols) {
          row.push(row[0]);
          continue;
        }
        const [p, color] = vertex(r, c);
        const prev = row[c - 1] * 3;
        // A whole ring can converge at a cap or the point of the blade.
        if (
          c &&
          p.x === this.positions[prev] &&
          p.y === this.positions[prev + 1] &&
          p.z === this.positions[prev + 2]
        ) {
          row.push(row[c - 1]);
          continue;
        }
        row.push(this.positions.length / 3);
        this.positions.push(p.x, p.y, p.z);
        tint.setHex(color);
        this.colors.push(tint.r, tint.g, tint.b);
      }
      if (r)
        for (let i = 0; i < cols; i++) {
          const a = last[i],
            b = last[i + 1],
            c = row[i],
            d = row[i + 1];
          if (a !== b) this.indices.push(a, flip ? c : b, flip ? b : c);
          if (c !== d) this.indices.push(b, flip ? c : d, flip ? d : c);
        }
      last = row;
    }
  }

  turn(...rings: Ring[]) {
    this.grid(
      rings.length - 1,
      32,
      (r, c) => {
        const [s, y, z, color] = rings[r],
          a = (Math.PI * c) / 16;
        return [point(s, y * Math.cos(a), z * Math.sin(a)), color];
      },
      true,
    );
  }

  mesh(metalness: number, roughness: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness }));
  }
}

function blade() {
  const steel = new Surface();
  // Follow the grind all the way to the point. The temper line lies on the
  // same bevel as its neighbours, so it cannot float off the moving edge.
  for (const side of [-1, 1]) {
    steel.grid(
      160,
      10,
      (r, c) => {
        const u = r / 160,
          s = length * u;
        const tip = Math.max(0, (u - 0.88) / 0.12);
        const width = 0.029 - 0.006 * u;
        const edge = -width * (1 - tip ** 1.36);
        const back = width * (1 - u ** 9);
        const line = 0.24 + 0.038 * Math.sin(86 * s + Math.sin(23 * s)) + 0.019 * Math.sin(159 * s);
        const profile = [
          [0, 0, 0xffffff],
          [0.063, 0.0023, 0xf7ffff],
          [0.087, 0.0027, 0xb7cedb],
          [line - 0.045, 0.002 + 0.008 * (line - 0.045), 0xc6dce8],
          [line, 0.002 + 0.008 * line, 0xf3fcff],
          [line + 0.03, 0.002 + 0.008 * (line + 0.03), 0x7c99ae],
          [0.66, 0.00728, 0xb2cad9],
          [0.71, 0.00768, 0xe5f6ff],
          [0.733, 0.00755, 0x57718a],
          [0.93, 0.0048, 0x76889e],
          [1, 0, 0xf1f9ff],
        ];
        const [t, h, color] = profile[c];
        return [point(s, edge + (back - edge) * t, side * h * (1 - 0.22 * u) * (1 - tip)), color];
      },
      false,
      side > 0,
    );
  }
  const metal = steel.mesh(0.53, 0.26);
  metal.material.emissive.setHex(0x546f84);
  return metal;
}

const gold = 0xd5a15c,
  brass = 0x986138,
  patina = 0x432b21,
  ink = 0x13262a;

function guard(fittings: Surface) {
  const shape = new THREE.Shape();
  const rim = Array.from({ length: 72 }, (_, i) => {
    const a = (Math.PI * i) / 36,
      k = 1 - 0.054 * Math.cos(4 * a);
    return new THREE.Vector2(0.066 * k * Math.cos(a), 0.076 * k * Math.sin(a));
  });
  shape.setFromPoints(rim);
  for (const side of [-1, 1]) {
    fittings.grid(
      2,
      rim.length,
      (r, i) => {
        const k = 0.91 + r * 0.021,
          p = rim[i];
        const x = -0.014 + side * (r === 1 ? 0.0068 : 0.0058);
        return [point(x, k * p.y, -k * p.x), r === 1 ? gold : brass];
      },
      true,
      side > 0,
    );
  }
  for (let i = 0; i < 4; i++) {
    const petal = new THREE.Path(),
      a = (i * Math.PI) / 2;
    petal.absellipse(0.042 * Math.sin(a), 0.049 * Math.cos(a), 0.021, 0.009, 0, Math.PI * 2, true, -a);
    shape.holes.push(petal);
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelThickness: 0.0015,
    bevelSize: 0.0016,
    bevelSegments: 2,
    curveSegments: 8,
  });
  g.rotateY(Math.PI / 2).translate(-0.0185, 0, 0);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x885432, metalness: 0.76, roughness: 0.38 }));
}

function hilt() {
  const cord = new Surface(),
    fittings = new Surface();
  const tsuba = guard(fittings);
  cord.turn([-0.34, 0.026, 0.021, 0x8b381d], [-0.04, 0.026, 0.021, 0xb34f29]);
  // Opposite windings alternate over and under twice per revolution.
  const black = [0x29232a, 0x39343c, 0x25232a, 0x0b090b];
  const red = [0x7c211c, 0x972d26, 0x5e191b, 0x270e11];
  for (const sign of [-1, 1])
    for (const start of [0, Math.PI]) {
      cord.grid(192, 6, (r, c) => {
        const t = r / 192,
          v = c / 3 - 1;
        const phase = sign * t * Math.PI * 8 + start;
        const a = phase + 0.72 * v;
        const lift =
          Math.abs(v) === 1 ? -0.0002 : 0.00025 + 0.0011 * (1 + sign * Math.cos(2 * phase)) + 0.0011 * (1 - v * v);
        return [
          point(-0.34 + 0.3 * t, (0.026 + lift) * Math.cos(a), (0.021 + lift) * Math.sin(a)),
          (sign > 0 ? red : black)[Math.abs(c - 3)],
        ];
      });
    }
  fittings.turn(
    [-0.36, 0, 0, patina],
    [-0.36, 0.019, 0.015, brass],
    [-0.356, 0.027, 0.023, gold],
    [-0.352, 0.03, 0.025, patina],
    [-0.34, 0.03, 0.025, brass],
    [-0.337, 0.03, 0.025, gold],
    [-0.335, 0.025, 0.02, patina],
  );
  fittings.turn(
    [-0.044, 0.025, 0.02, patina],
    [-0.043, 0.03, 0.025, gold],
    [-0.041, 0.03, 0.025, brass],
    [-0.027, 0.031, 0.026, patina],
    [-0.025, 0.034, 0.028, gold],
    [-0.02, 0.034, 0.028, brass],
  );
  fittings.turn(
    [-0.008, 0.037, 0.029, brass],
    [-0.006, 0.037, 0.029, gold],
    [-0.001, 0.036, 0.028, brass],
    [0, 0.032, 0.014, gold],
    [0.033, 0.0315, 0.013, brass],
    [0.037, 0.0315, 0.013, gold],
    [0.037, 0, 0, brass],
  );
  return [cord.mesh(0.05, 0.84), fittings.mesh(0.7, 0.33), tsuba];
}

function scabbard() {
  const tube = new Surface(),
    trim = new Surface();
  // Round stock under the left palm, blending out to the oval lacquered shell.
  const outer: Ring[] = [
    [0, 0.04, 0.032, ink],
    [0.022, 0.04, 0.032, ink],
    [0.032, 0.038, 0.0355, ink],
  ];
  for (let i = 0; i <= 6; i++) outer.push([0.04 + 0.03 * i, 0.03695, 0.03695, ink]);
  outer.push([0.25, 0.038, 0.0355, ink], [0.28, 0.039, 0.032, ink]);
  const inner: Ring[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    inner.push([(length + 0.008) * t, 0.035, 0.022, 0x080706]);
  }
  for (let i = 1; i <= 18; i++) {
    const t = i / 18;
    outer.push([0.28 + (length + 0.012 - 0.28) * t, 0.039 - 0.001 * t, 0.032 - 0.004 * t, ink]);
  }
  // Outer skin, solid end, inward-facing bore, then the annular mouth.
  tube.turn(...outer, [length + 0.012, 0, 0, ink]);
  tube.turn([length + 0.008, 0, 0, ink], ...inner.reverse());
  trim.turn(
    [0, 0.035, 0.022, brass],
    [0, 0.04, 0.032, gold],
    [0.003, 0.041, 0.033, gold],
    [0.006, 0.041, 0.033, brass],
    [0.019, 0.041, 0.033, patina],
    [0.022, 0.041, 0.033, gold],
    [0.024, 0.039, 0.031, brass],
  );
  trim.turn(
    [0.28, 0.038, 0.031, brass],
    [0.281, 0.0395, 0.0325, gold],
    [0.284, 0.0395, 0.0325, brass],
    [0.285, 0.038, 0.031, brass],
  );
  trim.turn(
    [1.009, 0.037, 0.027, patina],
    [1.011, 0.039, 0.029, gold],
    [1.014, 0.039, 0.029, brass],
    [1.017, 0.039, 0.029, patina],
    [1.043, 0.039, 0.029, brass],
    [1.047, 0.038, 0.028, gold],
    [1.057, 0.027, 0.02, brass],
    [1.062, 0, 0, patina],
  );
  return [tube.mesh(0.23, 0.24), trim.mesh(0.72, 0.41)];
}

export function createSteel() {
  const sword = new THREE.Group(),
    saya = new THREE.Group();
  const swordParts = [blade(), ...hilt()],
    sayaParts = scabbard();
  const meshes = [...swordParts, ...sayaParts];
  for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = true;
  sword.add(...swordParts);
  saya.add(...sayaParts);
  return {
    sword,
    saya,
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
