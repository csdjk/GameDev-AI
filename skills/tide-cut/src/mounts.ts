import * as T from "three";
import { PI, cos, sin } from "./motion";
import { iron, dark, brass, silver, finish, type Workshop } from "./forge";

// A three-current crest appears in the habaki and the counterweight.
// The raised lines keep the design legible when the sword turns edge-on.
function emblem(
  work: Workshop,
  center: T.Vector3,
  normal: T.Vector3,
  r: number,
) {
  const orient = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(0, 0, 1),
    normal,
  );
  function place(g: T.BufferGeometry, color: number, mat: number) {
    work.add(
      g.applyQuaternion(orient).translate(center.x, center.y, center.z),
      color,
      mat,
    );
  }
  place(
    new T.CylinderGeometry(r, r, r * 0.063, 36).rotateX(PI / 2),
    dark,
    finish.iron,
  );
  place(
    new T.TorusGeometry(r, r * 0.041, 6, 40).translate(0, 0, r * 0.042),
    brass,
    finish.gold,
  );
  for (let i = 0; i < 3; i++) {
    const comma = new T.Shape();
    comma.moveTo(-0.106, 0.186);
    comma.bezierCurveTo(-0.735, 0.486, -0.173, 1.06, 0.386, 0.753);
    comma.bezierCurveTo(0.696, 0.591, 0.821, 0.236, 0.772, 0.072);
    comma.bezierCurveTo(0.658, 0.365, 0.41, 0.499, 0.234, 0.426);
    comma.bezierCurveTo(0.268, 0.206, 0.127, 0.064, -0.106, 0.186);
    const a = (2 * PI * i) / 3;
    place(
      new T.ExtrudeGeometry(comma, {
        depth: 0.027,
        bevelSize: 0.014,
        bevelThickness: 0.008,
        bevelSegments: 2,
        curveSegments: 15,
      })
        .rotateZ(a)
        .scale(r, r, r)
        .translate(0, 0, 0.034 * r),
      i === 0 ? 0xd5b074 : 0xbf965e,
      finish.gold,
    );
  }
}

function collar(work: Workshop) {
  function ferrule(
    x: number,
    w: number,
    y: number,
    z: number,
    c: number,
    mat: number = finish.silver,
  ) {
    const s = new T.Shape();
    const b = 0.012;
    s.moveTo(-z, -y + b);
    for (const [a, d] of [
      [0, -y],
      [z, -y + b],
      [z, y - b],
      [z - b, y],
      [-z + b, y],
      [-z, y - b],
    ])
      s.lineTo(a, d);
    s.closePath();
    work.add(
      new T.ExtrudeGeometry(s, {
        depth: w,
        bevelThickness: 0.0018,
        bevelSize: 0.0018,
        bevelSegments: 2,
      })
        .rotateY(PI / 2)
        .translate(x, -0.005, 0),
      c,
      mat,
    );
  }
  ferrule(0.034, 0.173, 0.116, 0.041, 0x858991);
  ferrule(0.052, 0.026, 0.124, 0.05, 0x313440, finish.iron);
  ferrule(0.066, 0.005, 0.1242, 0.0503, brass, finish.gold);
  ferrule(0.081, 0.004, 0.119, 0.045, dark, finish.iron);
  ferrule(0.194, 0.008, 0.117, 0.043, 0x616774);
  for (const f of [-1, 1]) {
    const v = (x: number, y: number, z = 0.0429) => new T.Vector3(x, y, z * f);
    // Curving inlaid wave lines on the brushed silver shoulder.
    for (const [k, r] of [
      [0, 0.00152],
      [1, 0.00103],
      [2, 0.00091],
    ]) {
      work.line(
        [
          v(0.089, -0.079 + k * 0.009),
          v(0.119, -0.063 + k * 0.009),
          v(0.157, -0.066 + k * 0.009),
          v(0.191, -0.054 + k * 0.009),
        ],
        r,
        0x343443,
        finish.iron,
      );
      work.line(
        [
          v(0.091, 0.045 + k * 0.009),
          v(0.117, 0.062 + k * 0.009),
          v(0.158, 0.059 + k * 0.009),
          v(0.19, 0.078 + k * 0.009),
        ],
        r,
        0x46404a,
        finish.iron,
      );
    }
    emblem(work, v(0.14, 0.005, 0.044), new T.Vector3(0, 0, f), 0.0276);
    work.sleeve(0.033 * f, 0.146, 0.014, 0x968d7e, 0.65, finish.silver);
    work.sleeve(0.041 * f, 0.143, 0.003, brass, 0.637, finish.gold);
    work.sleeve(0.047 * f, 0.137, 0.009, dark, 0.652);
    work.sleeve(0.052 * f, 0.131, 0.004, 0xbeb6a2, 0.65, finish.silver);
  }
}
function tsuba(work: Workshop) {
  const { sleeve, add, skin, bead } = work;
  sleeve(0, 0.136, 0.058, iron);
  function hoop(
    r: number,
    b: number,
    c: number,
    x = 0,
    m: number = finish.iron,
  ) {
    add(
      new T.TorusGeometry(r, b, 9, 96).rotateY(PI / 2).translate(x, 0, 0),
      c,
      m,
    );
  }
  // A flattened iron rim, with different bevels to pick up cool light
  // from the blade and warmer reflections from the handle side.
  const rim = [
    [0.247, -0.013],
    [0.252, -0.023],
    [0.277, -0.023],
    [0.284, -0.017],
    [0.286, -0.01],
    [0.286, 0.01],
    [0.284, 0.017],
    [0.277, 0.023],
    [0.252, 0.023],
    [0.247, 0.013],
    [0.247, -0.013],
  ];
  add(
    new T.LatheGeometry(
      rim.map(([y, x]) => new T.Vector2(y, x)),
      104,
    ).rotateZ(-PI * 0.5),
    0x1d202b,
  );
  for (const f of [-1, 1]) {
    hoop(0.276, 0.0019, 0x5a5c67, f * 0.0226);
    hoop(0.251, 0.0022, 0x383741, f * 0.0215);
    hoop(0.132, 0.0022, 0x817870, f * 0.029, finish.silver);
    hoop(0.285, 0.0017, 0x545361, f * 0.008);
  }

  // A forged spoke has two flat lands separated by a shallow fuller. Its
  // shoulders flare into the hub and the rim, leaving an open radial window.
  const cross = [
    [-1, 0.012, 0x383b44],
    [-0.94, 0.018, 0x454a53],
    [-0.754, 0.022, 0x1b1d27],
    [-0.28, 0.022, 0x10131b],
    [-0.13, 0.0207, 0x161922],
    [0.13, 0.0207, 0x393d46],
    [0.28, 0.022, 0x20242e],
    [0.754, 0.022, 0x343842],
    [0.94, 0.018, 0x272b31],
    [1, 0.012, 0x12151f],
  ];
  for (let i = 0; i < 16; i++) {
    const a = (2 * PI * i) / 16;
    const cy = cos(a),
      sz = sin(a);
    const spoke = (u: number, z: number, x: number) => {
      const r = 0.117 + u * 0.137;
      z *= 0.0129 + 0.0045 * u + 0.0083 * (1 - u) ** 6 + 0.0101 * u ** 7;
      x *= 0.69 + 0.26 * (2 * u - 1) ** 2;
      return [x, r * cy - z * sz, r * sz + z * cy];
    };
    for (const side of [-1, 1]) {
      for (let j = 0; j < cross.length - 1; j++) {
        skin(
          12,
          1,
          (u, v) => {
            const [z, x] = cross[j + (side > 0 ? v : 1 - v)];
            return spoke(u, z, side * x);
          },
          cross[j][2],
        );
      }
      skin(12, 1, (u, v) => spoke(u, side, side * (0.012 - 0.024 * v)), dark);
      const pin = new T.Vector3(side * 0.0228, 0.264 * cy, 0.264 * sz);
      bead(pin, 0.0032, i % 4 === 0 ? 0x887563 : 0x4e535d, finish.iron, 0.46);
    }
  }
}

function fittings(work: Workshop) {
  const { sleeve, line } = work;
  const coils = [
    // Continuous base sleeves. Each trim stands proud of its seat.
    [-0.1015, 0.11, 0.099, iron],
    [-0.066, 0.112, 0.004, brass],
    [-0.078, 0.112, 0.003, silver],
    [-0.139, 0.112, 0.005, brass],
    [-0.147, 0.1115, 0.009, 0x454653],
    [-1.535, 0.11, 0.117, 0x242532],
    [-1.497, 0.112, 0.004, brass],
    [-1.483, 0.1115, 0.007, 0x424350],
    [-1.58, 0.1115, 0.006, 0x858290],
    [-1.585, 0.103, 0.02, 0x7c7f8a],
    [-1.586, 0.096, 0.022, iron],
  ];
  for (const [x, r, w, col] of coils)
    sleeve(
      x,
      r,
      w,
      col,
      0.799,
      col === brass
        ? finish.gold
        : col > 0x606070
          ? finish.silver
          : finish.iron,
    );
  emblem(work, new T.Vector3(-1.5994, 0, 0), new T.Vector3(-1, 0, 0), 0.044);
  // Scalloped seigaiha engraving follows the elliptical caps.
  for (const x of [-0.109, -1.538]) {
    for (let i = 0; i < 12; i++) {
      const a = (2 * PI * i) / 12;
      for (const k of [0, 1]) {
        const arc = [];
        for (let j = 0; j <= 8; j++) {
          const v = PI * (j / 8 - 0.5),
            u = a + sin(v) * (0.248 - 0.073 * k);
          arc.push(
            new T.Vector3(
              x + 0.009 - (0.027 - 0.0081 * k) * cos(v),
              0.11065 * sin(u),
              0.08841 * cos(u),
            ),
          );
        }
        line(
          arc,
          0.00135,
          i % 3 === 0 && !k ? 0x8e6c45 : 0x464453,
          i % 3 === 0 && !k ? finish.gold : finish.silver,
          10,
        );
      }
    }
  }
}
export function mounts(work: Workshop) {
  tsuba(work);
  collar(work);
  fittings(work);
}
