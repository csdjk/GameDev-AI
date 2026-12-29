import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BLADE_LENGTH } from "./choreography";

// +Y is the blade axis of the original Quinn grip. Loft a hollow-ground
// blade and repeat the same dark facets on both sides of the quillons.
export function weapon(socket: T.Group, heat: { value: number }) {
  const fittings: T.BufferGeometry[] = [],
    inlays: T.BufferGeometry[] = [];
  const steel = new T.MeshStandardMaterial({
    color: 0x392632,
    metalness: 0.47,
    roughness: 0.31,
  });
  const brass = new T.MeshStandardMaterial({
    color: 0xd69561,
    metalness: 0.61,
    roughness: 0.27,
    emissive: 0x39120b,
  });
  const light = new T.MeshBasicMaterial({
    color: new T.Color(5, 0.095, 0.036),
  });
  const sides = 32;
  fittings.push(new T.CylinderGeometry(0.0187, 0.0187, 0.435, sides).translate(0, -0.054, 0));
  // Keep the grip round as it rolls in the palm. Pitch the seams along
  // the shaft, with both edges of each band turning back into the core.
  const slant = new T.Matrix4().makeShear(Math.tan(0.16), 0, 0, 0, 0, 0);
  const profile = [
    new T.Vector2(0.0185, -0.007),
    new T.Vector2(0.0191, -0.0068),
    new T.Vector2(0.0193, -0.0061),
    new T.Vector2(0.0193, 0.0061),
    new T.Vector2(0.0191, 0.0068),
    new T.Vector2(0.0185, 0.007),
  ];
  for (let j = 0; j < 13; j++) {
    const g = new T.LatheGeometry(profile, sides)
      .applyMatrix4(slant)
      .translate(0, -0.238 + 0.028 * j, 0);
    (j % 4 === 0 ? inlays : fittings).push(g);
  }
  for (const h of [-0.256, -0.215, 0.092, 0.113, 0.182])
    inlays.push(new T.CylinderGeometry(0.039, 0.038, 0.016, 12).translate(0, h, 0));
  fittings.push(new T.OctahedronGeometry(1).scale(0.051, 0.089, 0.051).translate(0, -0.301, 0));
  const main = new T.Mesh(new T.OctahedronGeometry(0.034).scale(1, 1.41, 1), light);
  main.name = "Pommel";
  main.position.y = -0.294;
  socket.add(main);
  const lit: T.BufferGeometry[] = [];
  function plate(points: number[][], depth: number, offset = 0) {
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    return new T.ExtrudeGeometry(shape, {
      depth,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
    }).translate(0, 0, -depth * 0.5 + offset);
  }
  for (const s of [-1, 1]) {
    fittings.push(
      plate(
        [
          [0, 0.123],
          [s * 0.156, 0.096],
          [s * 0.258, 0.159],
          [s * 0.314, 0.316],
          [s * 0.153, 0.198],
          [s * 0.086, 0.231],
          [0, 0.212],
        ],
        0.058,
      ),
    );
    inlays.push(
      plate(
        [
          [0, 0.14],
          [s * 0.176, 0.128],
          [s * 0.246, 0.18],
          [s * 0.307, 0.305],
          [s * 0.171, 0.163],
          [0, 0.168],
        ],
        0.066,
      ),
    );
    fittings.push(
      plate(
        [
          [s * 0.023, 0.179],
          [s * 0.101, 0.191],
          [s * 0.125, 0.365],
          [s * 0.05, 0.294],
        ],
        0.074,
      ),
    );
    for (const face of [-1, 1]) {
      lit.push(
        plate(
          [
            [s * 0.036, 0.19],
            [s * 0.079, 0.225],
            [s * 0.11, 0.317],
            [s * 0.052, 0.246],
          ],
          0.004,
          face * 0.044,
        ),
      );
      inlays.push(
        plate(
          [
            [0, 0.09],
            [s * 0.079, 0.169],
            [0, 0.348],
          ],
          0.022,
          face * 0.048,
        ),
      );
    }
    lit.push(new T.OctahedronGeometry(1).scale(0.032, 0.068, 0.021).translate(0, 0.188, s * 0.064));
  }
  for (const [group, material, name] of [
    [fittings, steel, "Guard"],
    [inlays, brass, "Inlay"],
    [lit, light, "Gems"],
  ] as const) {
    const geo = mergeGeometries(group.map((g) => (g.index ? g.toNonIndexed() : g)));
    if (!geo) throw Error("Sword fittings");
    const mesh = new T.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = true;
    socket.add(mesh);
    group.forEach((g) => g.dispose());
  }
  const coords: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const rows = [
    [0.19, 0.07, 0.035],
    [0.32, 0.096, 0.035],
    [0.48, 0.088, 0.029],
    [1.08, 0.074, 0.026],
    [1.51, 0.055, 0.019],
    [BLADE_LENGTH, 0, 0],
  ];
  for (const face of [-1, 1]) {
    const base = coords.length / 3;
    for (let i = 0; i < rows.length; i++) {
      const [y, w, h] = rows[i];
      const tip = i === rows.length - 1;
      for (let j = 0; j <= 8; j++) {
        // Each of the final eight facets converges to a single tip.
        if (tip && !j) continue;
        const s = (j - (tip ? 0.5 : 0)) / 4 - 1,
          k = coords.length / 3;
        coords.push(w * s, y, face * h * (1 - Math.pow(Math.abs(s), 1.31)));
        uv.push(s, y);
        if (i && j) {
          const a = base + (i - 1) * 9 + j - 1;
          if (face === 1) idx.push(a, a + 1, k);
          else idx.push(a, k, a + 1);
          if (!tip) {
            if (face === 1) idx.push(a, k, k - 1);
            else idx.push(a, k - 1, k);
          }
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new T.ShaderMaterial({
    uniforms: { heat },
    side: T.DoubleSide,
    vertexShader: `
    varying vec2 st;
    void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
    fragmentShader: `
    uniform float heat;
    varying vec2 st;
    void main(){
      float x=abs(st.x), y=st.y;
      float edge=smoothstep(.55,.89,x);
      float polish=.5+.5*sin(9.*y+st.x);
      float rune=(1.-smoothstep(.014,.047,abs(abs(st.x)-.12-.12*sin(41.*y))))*(1.-smoothstep(.32,.69,y));
      float inlay=1.-smoothstep(.032,.11,abs(st.x));
      vec3 col=mix(vec3(.125,.003,.022),vec3(3.28,.072,.136),.22+.36*polish+.33*x);
      col+=vec3(5.,2.8,3.35)*edge+vec3(4.,1.75,2.12)*(rune+inlay)+vec3(1.,.33,.18)*smoothstep(1.15,1.79,y);
      col+=vec3(3.19,1.02,1.14)*smoothstep(.25,.52,y)*(1.-smoothstep(.10,.83,x));
      gl_FragColor=vec4(col*heat,1.);
    }
  `,
  });
  const sword = new T.Mesh(geo, mat);
  sword.name = "Blade";
  sword.castShadow = true;
  socket.add(sword);
}
