import * as T from "three";
import { makeSword, profile } from "../../tide-cut/src/sword";
import { length as stockLength } from "../../tide-cut/src/motion";

// Both group origins sit at the guard. Dimensions here and in the hand
// solver are in stage units, independent of the scale of Quinn's skeleton.
export const BLADE = 1.04;
export const GRIP = 0.115;
const scale = BLADE / stockLength;
const shoulder = profile(0);
const offset = shoulder.back - 0.5 * shoulder.width;

// Centre of the blade at the mouth as the sword is drawn. The small
// asymmetric shoulder blends into the centre of the guard at u = 0.
export function spineY(u: number) {
  const { back, width } = profile(u);
  return (back - 0.5 * width - offset * (1 - u)) * scale;
}

// The cutting edge is the outermost station of the forged blade (v = 1).
// The scabbard solver uses the centre line instead.
export function edgePoint(u: number) {
  const { back, width } = profile(u);
  return new T.Vector3(BLADE * u, (back - width) * scale, 0);
}

export function scabbard() {
  const pos: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  const segments = 24,
    color = new T.Color();
  const ink = 0x0b1220,
    lacquer = 0x14233e,
    blue = 0x243c5b;
  const bronze = 0x9b6e38,
    gold = 0xe1b972,
    glint = 0xffe6a9;
  // Follow the smooth belly beneath the bevel. The sheath stays round
  // past the kissaki rather than turning up sharply with the cutting edge.
  const centre = (x: number) => scale * (0.168 * (x / BLADE) ** 2 + (0.016 * x) / BLADE);
  function ring(x: number, ry: number, rz: number, tint: number) {
    const base = pos.length / 3;
    color.setHex(tint);
    for (let i = 0; i < segments; ++i) {
      const a = (i * 2 * Math.PI) / segments;
      const y = Math.cos(a),
        z = Math.sin(a);
      // Rounded flats give the lacquer two long, narrow moving highlights.
      pos.push(x, centre(x) + ry * Math.cbrt(y * Math.abs(y)), rz * Math.cbrt(z * Math.abs(z)));
      colors.push(color.r, color.g, color.b);
      if (base) {
        const p = base + i,
          q = base + ((i + 1) % segments);
        index.push(p - segments, q - segments, p, p, q - segments, q);
      }
    }
  }

  // One continuous shell, inside first, then around the hollow brass lip.
  for (let i = 24; i >= 0; --i) {
    const u = i / 24;
    ring(0.014 + 1.036 * u, 0.0375 - 0.0085 * u, 0.0195 - 0.0095 * u, ink);
  }
  ring(0.014, 0.041, 0.024, gold);
  ring(0.016, 0.043, 0.027, glint);
  ring(0.02, 0.043, 0.027, gold);
  ring(0.029, 0.042, 0.026, bronze);
  ring(0.031, 0.042, 0.026, glint);
  ring(0.033, 0.04, 0.024, ink);
  ring(0.042, 0.04, 0.024, blue);
  ring(0.045, 0.04, 0.024, gold);
  ring(0.048, 0.04, 0.024, bronze);
  ring(0.05, 0.039, 0.023, ink);
  ring(0.054, 0.039, 0.023, lacquer);
  ring(0.165, 0.038, 0.022, lacquer);
  ring(0.17, 0.038, 0.022, ink);
  ring(0.172, 0.04, 0.024, gold);
  ring(0.177, 0.04, 0.024, bronze);
  ring(0.179, 0.038, 0.022, ink);
  ring(0.186, 0.038, 0.022, blue);
  ring(0.19, 0.038, 0.022, gold);
  ring(0.193, 0.038, 0.022, lacquer);
  for (let i = 0; i <= 20; ++i) {
    const u = i / 20;
    ring(0.2 + u * 0.795, 0.038 - u * 0.005, 0.022 - u * 0.005, lacquer);
  }
  ring(1, 0.033, 0.017, gold);
  ring(1.004, 0.033, 0.017, bronze);
  ring(1.006, 0.033, 0.017, blue);
  ring(1.019, 0.033, 0.017, ink);
  ring(1.021, 0.035, 0.019, glint);
  ring(1.028, 0.035, 0.019, gold);
  ring(1.03, 0.034, 0.018, bronze);
  ring(1.033, 0.034, 0.018, blue);
  ring(1.051, 0.034, 0.018, ink);
  ring(1.055, 0.033, 0.017, gold);
  ring(1.059, 0.03, 0.014, glint);
  ring(1.061, 0.025, 0.011, bronze);
  const end = pos.length / 3 - segments;
  for (let i = 1; i < segments - 1; ++i) {
    index.push(0, i + 1, i, end, end + i, end + i + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.46, roughness: 0.29 });
  const shell = new T.Mesh(geometry, material);
  shell.castShadow = shell.receiveShadow = true;
  const sheath = new T.Group();
  sheath.add(shell);
  return sheath;
}

export function makeKatana(clock: T.IUniform<number>) {
  const blade = makeSword(clock, false, true),
    sheath = scabbard();
  blade.name = "Katana";
  sheath.name = "Scabbard";
  const v = new T.Vector3();
  blade.traverse(node => {
    if (!(node instanceof T.Mesh)) return;
    node.castShadow = node.receiveShadow = true;
    node.scale.setScalar(scale);
    // Fit the stock two-handed braid to a single hand without shortening
    // the blade or distorting the fittings on the guard.
    const { position, normal } = node.geometry.attributes;
    const collar = -0.055,
      ratio = 0.76;
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i);
      if (x >= collar) continue;
      position.setX(i, collar + (x - collar) * ratio);
      v.fromBufferAttribute(normal, i);
      v.x /= ratio;
      v.normalize();
      normal.setXYZ(i, v.x, v.y, v.z);
    }
  });
  return {
    blade,
    sheath,
    dispose() {
      for (const root of [blade, sheath]) {
        root.removeFromParent();
        root.traverse(node => {
          if (!(node instanceof T.Mesh)) return;
          node.geometry.dispose();
          node.material.dispose();
        });
      }
    },
  };
}
