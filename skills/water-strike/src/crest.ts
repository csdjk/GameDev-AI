import * as T from "three";

// Cross sections are in centimetres. The coloured bands curl around both
// flanks so the crest keeps its volume as the blade turns away from camera.
type Knot = [x: number, y: number, z: number, radius: number, depth?: number];
const ink = 0x021338,
  navy = 0x032592,
  blue = 0x004fd8,
  sea = 0x008cf3;
const cyan = 0x10caff,
  ice = 0x70edff,
  white = new T.Color(1.12, 1.35, 1.5);
const current = [ink, navy, blue, sea, cyan, ice, ink];
const froth = [ink, blue, cyan, ice, white, white, ink];
const glint = [ink, cyan, white, white, white, white, ink];
const tooth = [ink, blue, sea, ice, white, white, ink];
const cut = [-1, -0.84, -0.62, -0.24, 0.25, 0.66, 0.87, 1];
// Extra bands near the top of the ellipse carry colour across the ridge
// between the two sides, particularly when seen from above.
const ridge = [-1, -0.97, -0.88, -0.62, -0.24, 0.19, 0.48, 0.68, 0.86, 0.92, 0.982, 0.997, 1];
const dorsal = [sea, ink, navy, blue, sea, cyan, blue, ink, ice, blue, sea, white];

/** Loft each brushstroke along its spine, batching all the strokes of a moving part. */
function sculpture(material: T.MeshBasicMaterial) {
  const vertices: number[] = [],
    colours: number[] = [],
    indices: number[] = [];
  function sweep(palette: T.ColorRepresentation[], knots: Knot[], middle = false, edges = cut) {
    const spine = new T.CatmullRomCurve3(knots.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const width = new T.CatmullRomCurve3(
      knots.map(([, , , r, d]) => new T.Vector3(r, d ?? r * 0.47, 0)),
      false,
      "catmullrom",
    );
    const steps = (knots.length - 1) * 3;
    const bands = palette.map((c) => new T.Color(c));
    for (const side of middle ? [1] : [1, -1]) {
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          p = spine.getPoint(t),
          dir = spine.getTangent(t);
        const { x: r, y: depth } = width.getPoint(t);
        const length = Math.hypot(dir.x, dir.y);
        const dx = (-dir.y * r) / length,
          dy = (dir.x * r) / length;
        for (const face of [1, -1]) {
          for (let k = 0; k < bands.length; k++) {
            const a = vertices.length / 3;
            for (const u of [edges[k], edges[k + 1]]) {
              const z = p.z + face * depth * Math.sqrt(1 - u * u);
              vertices.push((p.x + u * dx) * 0.01, (p.y + u * dy) * 0.01, side * z * 0.01);
              colours.push(bands[k].r, bands[k].g, bands[k].b);
            }
            if (i) {
              const b = a - 4 * bands.length;
              // Both ends of every stroke taper to a point.
              if (i > 1) indices.push(b, b + 1, a);
              if (i < steps) indices.push(a, b + 1, a + 1);
            }
          }
        }
      }
    }
  }
  function mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
    geo.setIndex(indices);
    return new T.Mesh(geo, material);
  }
  return { sweep, mesh };
}

// The two phase offsets let the ripple travel back from the temples.
// Their amplitude falls to zero at the roots of the foam.
function curlingMane(geometry: T.BufferGeometry) {
  const p = geometry.getAttribute("position");
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [0, Math.PI / 2].map((phase) => {
    const wave = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const amount = T.MathUtils.smoothstep(0.32 - x, 0, 1);
      const a = x * 6.1 + y * 4.6 + z * 2.5 + phase;
      const c = Math.cos(a) * amount, s = Math.sin(a) * amount;
      wave.setXYZ(i, 0.045 * c, 0.088 * s, 0.041 * c);
    }
    return wave;
  });
}

export function createCrest() {
  const root = new T.Group();
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  // The jaw, whiskers and mane share the same field in world space. Cut the
  // silhouette into falling streams without shrinking the face into a bead.
  const recede = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.recede = recede;
    const varyings = "uniform float recede; varying vec3 crestPoint;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace("#include <project_vertex>", `
      crestPoint = (modelMatrix * vec4(transformed, 1.)).xyz;
      transformed.x += recede * (.13 + .11 * sin(10.*crestPoint.x + crestPoint.z));
      #include <project_vertex>`);
    shader.fragmentShader = varyings + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec3 p = crestPoint;
      if (p.y < .015) discard;
      if (recede > .0) {
        float a = p.x * 9. + p.z * .46 + .73 * sin(p.y * 2.6 + recede * 3.);
        float b = p.y * 4.2 + 7.5 * recede;
        float wash = .37 + .21*sin(a+b*.19) + .09*cos(2.3*a+b)
                   + .08*sin(a*4.7+1.2*b) + .034*cos(11.*a-1.5*b) + .076*(p.y-2.);
        if (wash < recede) discard;
        float line = 1.-smoothstep(.0,.053,wash-recede);
        vec3 current = mix(vec3(.003,.042,.43), vec3(.01,.48,1.12), smoothstep(.33,.76,wash));
        diffuseColor.rgb = mix(diffuseColor.rgb, current+.6*line, .84*smoothstep(.05,.43,recede));
      }`);
  };
  const head = sculpture(material),
    mane = sculpture(material),
    jaw = sculpture(material),
    feelers = sculpture(material);
  const stroke = head.sweep;

  // Broad forehead, pinched bridge and raised muzzle.
  stroke(dorsal, [[-50,3,0,0], [-12,2,0,27,16], [13,1,0,35,24], [37,5,0,32,25],
    [56,8,0,24,21], [70,9,0,15,15], [93,8,0,11,13],
    [110,12,0,13,16], [119,12,0,11,12], [125,9,0,0]], true, ridge);
  stroke([ink,navy,ink,ink,navy,blue,ink], [[28,-1,0,0], [50,-10,0,13,16],
    [63,-16,0,12,11], [73,-22,0,8,6], [85,-27,0,0]], true);
  stroke(froth, [[-35,17,0,0], [-9,30,0,9,13], [15,38,0,8,11],
    [37,37,0,6,9], [58,30,0,4,6], [85,17,0,0]], true);
  stroke(current, [[-21,32,9,0], [4,38,10,6], [24,39,12,4], [47,33,13,0]]);
  stroke(glint, [[-15,32,3,0], [-5,41,6,5], [5,49,8,4], [14,47,9,3], [10,44,10,0]]);
  stroke(current, [[52,30,9,0], [71,23,8,4], [88,19,8,2.5], [112,24,7,0]]);

  // Forked antlers and whitewater sweeping back from the temple.
  stroke(current, [[42,25,15,0], [32,34,18,7], [14,44,20,6], [-9,49,26,4.5], [-40,64,31,0]]);
  stroke(froth, [[23,39,23,0], [13,47,24,5], [4,63,26,0]]);
  stroke(froth, [[18,43,24,0], [-8,50,29,2.6], [-25,55,32,0]]);
  const curl = mane.sweep;
  function breaker(start: Knot, cx: number, cy: number, radius: number, angle: number) {
    const path = [start];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const a = angle + 1.82 * Math.PI * t;
      const r = radius * (1 - .79 * t);
      const width = radius * (.38 - .17 * t) * (i === 9 ? 0 : 1);
      path.push([cx + r * Math.cos(a), cy + .88 * r * Math.sin(a), start[2] + 4 * t, width]);
    }
    curl(glint, path);
  }
  curl(current, [[-69,17,7,0], [-40,28,10,9], [-16,38,12,10], [10,34,13,8], [26,25,16,0]]);
  breaker([-68,17,20,0], -41, 39, 11, -1.2);
  curl(glint, [[-15,29,23,0], [-26,38,24,5], [-23,47,23,5], [-12,53,22,0]]);
  curl(current, [[-60,4,18,0], [-22,8,20,10], [-6,20,21,12], [13,26,24,8], [35,21,24,0]]);
  curl(froth, [[-56,8,23,0], [-30,17,24,4], [-9,29,24,7], [15,22,26,3], [29,23,28,0]]);
  curl(froth, [[-59,-30,16,0], [-34,-9,20,7], [-5,-6,22,10], [22,6,24,9], [39,10,25,0]]);
  curl(current, [[-39,-39,12,0], [-22,-25,18,5], [5,-17,20,12], [26,-6,24,9], [40,-3,26,0]]);
  curl(froth, [[-47,-37,16,0], [-23,-40,16,5], [8,-30,20,9], [33,-15,22,7], [53,-9,22,0]]);
  breaker([23,-8,27,0], -4, -18, 11, 1.53);
  breaker([-15,-7,24,0], -44, -14, 12, 1.73);
  curl(glint, [[-29,2,26,0], [-24,13,26,4], [-14,15,26,4], [-9,23,26,0]]);
  curl(current, [[-21,-5,27,0], [3,8,29,6], [19,17,28,5], [34,17,28,0]]);
  breaker([29,12,30,0], 5, 15, 10, 1.72);
  curl(glint, [[-15,-34,25,0], [-3,-41,26,5], [9,-37,26,5], [9,-31,26,3], [4,-33,26,0]]);

  // Sharp orbital socket, luminous eye, heavy eyebrow and a flared nostril.
  const dark = Array<number>(7).fill(ink);
  const jade = new T.Color(0, .92, .68);
  const spark = Array<T.Color>(7).fill(new T.Color(2.35, 3.5, 3.75));
  stroke(dark, [[14,29,24,0], [35,20,26,12], [50,15,25,14], [62,12,23,10], [75,7,17,0]]);
  stroke([ink, 0x0060bc, 0x00b19e, jade, 0x00bb9c, 0x017095, ink],
    [[24,25,31,0], [41,18,33,7], [52,15,33,9.4], [63,11,29,5.6], [72,8,22,0]]);
  stroke(dark, [[51,6,36,0], [53,12,39,2.9], [54,18,39,3], [56,23,36,0]]);
  stroke(spark, [[45,20,39,0], [48,21,40,2.7], [52,23,40,0]]);
  stroke(spark, [[55,10,40,0], [57,11,40,1.5], [59,12,39,0]]);
  stroke(froth, [[-2,39,24,0], [18,38,27,6], [35,34,29,9], [56,26,31,6], [74,8,21,0]]);
  stroke(glint, [[11,48,24,0], [31,38,30,4], [50,30,32,0]]);
  stroke(current, [[6,-7,29,0], [24,6,30,7], [37,3,29,5], [53,-1,26,0]]);
  stroke(glint, [[16,-16,27,0], [32,-5,28,5], [48,-4,27,3], [68,4,21,0]]);
  stroke(froth, [[58,29,15,0], [72,19,15,5], [87,15,14,3], [108,22,14,4], [120,19,12,0]]);
  stroke(dark, [[99,12,17,0], [109,15,18,4], [117,14,15,0]]);
  stroke(glint, [[98,14,18,0], [108,20,18,3], [116,18,17,0]]);
  stroke(current, [[57,1,23,0], [78,10,18,5], [94,10,15,3], [105,13,14,0]]);
  stroke(glint, [[39,-11,24,0], [54,-7,22,5], [73,0,17,4], [95,1,16,4], [112,5,17,4], [124,6,10,0]]);

  // Curved fangs alternate with shorter teeth on the lower jaw.
  for (const [x,h] of [[59,15], [68,16], [77,12], [86,13], [96,11], [105,14], [116,24]]) {
    stroke(tooth, [[x-6,2,14,0], [x,-2,14,4.9], [x-1,-h*.58,13,h*.20], [x-7,-h,12,0]]);
  }
  jaw.sweep(dorsal, [[30,-12,0,0], [47,-21,0,12,18], [66,-32,0,9,14],
    [88,-38,0,9,12], [104,-36,0,7,11], [116,-29,0,0]], true, ridge);
  jaw.sweep(froth, [[18,-20,23,0], [42,-23,22,7], [67,-37,17,7], [92,-42,13,6], [116,-29,9,0]]);
  jaw.sweep(current, [[10,-35,19,0], [34,-28,23,7], [55,-35,22,6], [75,-44,19,4], [96,-44,15,0]]);
  jaw.sweep(glint, [[4,-42,17,0], [28,-35,23,5], [54,-40,21,4], [71,-50,20,0]]);
  jaw.sweep(glint, [[34,-36,23,0], [43,-42,22,5], [51,-47,22,3.5], [55,-43,22,2], [51,-42,22,0]]);
  jaw.sweep(glint, [[64,-31,16,0], [83,-35,16,3], [99,-32,15,3], [111,-29,11,0]]);
  for (const [x,y,h] of [[58,-22,10], [67,-27,10], [76,-30,10], [85,-33,11], [95,-33,12], [106,-32,18]]) {
    jaw.sweep(tooth, [[x-5,y-5,13,0], [x,y-2,13,4], [x-1,y+h*.4,13,h*.19], [x-6,y+h,12,0]]);
  }
  // Long paired whiskers unroll later than the jaw.
  feelers.sweep(glint, [[102,10,18,0], [114,6,23,2.7], [124,-6,27,2.4],
    [119,-28,35,2.1], [103,-49,40,1.9], [82,-61,41,1.64], [54,-58,39,1.41],
    [20,-47,37,1.24], [-8,-51,35,1], [-37,-66,34,.73], [-56,-61,35,0]]);
  feelers.sweep(froth, [[112,6,22,0], [118,7,25,2], [127,14,27,1.5], [132,24,29,0]]);

  const skull = head.mesh(),
    chin = jaw.mesh(),
    whiskers = feelers.mesh(),
    foam = mane.mesh();
  curlingMane(foam.geometry);
  foam.updateMorphTargets();
  chin.geometry.translate(-0.37, 0.14, 0);
  chin.position.set(0.37, -0.14, 0);
  whiskers.geometry.translate(-1.1, -0.08, 0);
  whiskers.position.set(1.1, 0.08, 0);
  root.add(skull, chin, whiskers, foam);
  return {
    root,
    update(age: number) {
      recede.value = T.MathUtils.smoothstep(age, .5, .79);
      // The mouth opens through the dive and closes as the crest breaks.
      const bite = T.MathUtils.smoothstep(age, .17, .38) - T.MathUtils.smoothstep(age, .445, .62);
      chin.rotation.z = .125 - .29 * bite;
      whiskers.rotation.z = .046 * Math.sin(age * 15) + .012 * bite;
      whiskers.rotation.x = .12 * Math.sin(age * 12);
      foam.morphTargetInfluences![0] = -Math.sin(age * 16);
      foam.morphTargetInfluences![1] = Math.cos(age * 16);
    },
    dispose() {
      root.removeFromParent();
      skull.geometry.dispose();
      chin.geometry.dispose();
      whiskers.geometry.dispose();
      foam.geometry.dispose();
      material.dispose();
    },
  };
}
