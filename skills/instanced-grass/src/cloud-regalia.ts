import * as T from "three";
import type { createMeadow } from "./meadow";

type Meadow = ReturnType<typeof createMeadow>;
type Point = [number, number, number];
type XY = [number, number];
const SILVER = 0,
  GLINT = 1,
  INDIGO = 2,
  GOLD = 3,
  INK = 4,
  JADE = 5,
  RED = 6,
  VEIN = 7,
  BRAID = 8;

// 赤霄·流云. Bake the silhouette, relief and inlays together once; the surface
// index is constant across each triangle. No per-ornament meshes or decals.
function regaliaGeometry() {
  const positions: number[] = [],
    surfaces: number[] = [];
  function tri(id: number, a: Point, b: Point, c: Point) {
    positions.push(...a, ...b, ...c);
    surfaces.push(id, id, id);
  }
  function quad(id: number, a: Point, b: Point, c: Point, d: Point) {
    tri(id, a, b, c);
    tri(id, a, c, d);
  }

  // Progressively narrower satin facets. Dark blue channels between the
  // long silver planes keep the profile legible against a bright sky.
  const stations: Point[] = [
    [0.165, 0.055, 1],
    [0.27, 0.053, 1],
    [0.39, 0.044, 0.94],
    [0.82, 0.035, 0.72],
    [0.978, 0.029, 0.56],
    [1.08, 0.019, 0.36],
    [1.16, 0, 0],
  ];
  const facets: Point[] = [
    [0, 0.02, VEIN],
    [0.055, 0.019, INDIGO],
    [0.17, 0.018, GOLD],
    [0.205, 0.019, SILVER],
    [0.68, 0.012, GLINT],
    [0.95, 0.002, SILVER],
    [1, 0, 0],
  ];
  for (const face of [-1, 1])
    for (const side of [-1, 1]) {
      const at = (i: number, j: number): Point => {
        const [y, width, relief] = stations[i],
          [x, z] = facets[j];
        return [side * width * x, y, face * relief * z];
      };
      for (let i = 1; i < stations.length; i++)
        for (let j = 1; j < facets.length; j++) {
          const id = facets[j - 1][2];
          const a = at(i - 1, j - 1),
            b = at(i - 1, j),
            c = at(i, j);
          tri(id, a, b, c);
          if (i < stations.length - 1) tri(id, a, c, at(i, j - 1));
        }
    }

  // A section is [height, radius, finish to next ring].
  function rings(profile: Point[]) {
    function point(i: number, j: number): Point {
      const [y, r] = profile[i],
        a = (j * Math.PI) / 10;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    }
    for (let i = 1; i < profile.length; i++)
      for (let j = 0; j < 20; j++)
        quad(profile[i - 1][2], point(i - 1, j), point(i, j), point(i, j + 1), point(i - 1, j + 1));
  }
  rings([
    [-0.252, 0.004, GOLD],
    [-0.246, 0.014, RED],
    [-0.232, 0.015, GOLD],
    [-0.226, 0.012, GOLD],
    [-0.212, 0.034, INK],
    [-0.189, 0.039, GOLD],
    [-0.182, 0.038, GOLD],
    [-0.163, 0.024, INK],
    [-0.15, 0.023, GOLD],
    [-0.145, 0.026, GOLD],
    [-0.137, 0.023, BRAID],
    [0.091, 0.023, GOLD],
    [0.096, 0.026, GOLD],
    [0.106, 0.026, INK],
    [0.115, 0.03, GOLD],
    [0.127, 0.035, INK],
    [0.17, 0.04, INK],
  ]);

  // Layered bevels on both faces, including solid rims visible in profile.
  function relief(contour: XY[], cx: number, cy: number, z: number, bevel: number, id: number) {
    const z0 = z - bevel,
      outline = contour.map(([x, y]) => new T.Vector2(x, y));
    const triangles = T.ShapeUtils.triangulateShape(outline, []);
    const point = (i: number, face: number, inner: boolean): Point => {
      const [x, y] = contour[i];
      return inner ? [cx + (x - cx) * 0.84, cy + (y - cy) * 0.84, face * z] : [x, y, face * z0];
    };
    for (let i = 0; i < contour.length; i++) {
      const j = (i + 1) % contour.length;
      quad(GOLD, point(i, -1, false), point(j, -1, false), point(j, 1, false), point(i, 1, false));
      for (const f of [-1, 1])
        quad(GOLD, point(i, f, false), point(j, f, false), point(j, f, true), point(i, f, true));
    }
    for (const f of [-1, 1])
      for (const [a, b, c] of triangles) tri(id, point(a, f, true), point(b, f, true), point(c, f, true));
  }

  // Raised, tapering brush lines, mirrored about the central seal.
  function scroll(path: XY[], z: number, width: number, id = GOLD) {
    const curve = new T.CatmullRomCurve3(path.map(([x, y]) => new T.Vector3(x, y, 0)));
    const steps = 3 * path.length;
    const line = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return {
        p: curve.getPoint(t),
        v: curve.getTangent(t),
        w: width * (0.13 + 0.87 * Math.sin(Math.PI * Math.pow(t, 0.72))),
      };
    });
    for (const side of [-1, 1])
      for (const face of [-1, 1]) {
        let previous: [Point, Point] | undefined;
        for (const { p, v, w } of line) {
          const c: Point = [side * (p.x - v.y * w), p.y + v.x * w, face * z];
          const d: Point = [side * (p.x + v.y * w), p.y - v.x * w, face * z];
          if (previous) quad(id, previous[0], previous[1], d, c);
          previous = [c, d];
        }
      }
  }
  const wing: XY[] = [
    [0.018, 0.124],
    [0.053, 0.116],
    [0.075, 0.119],
    [0.091, 0.13],
    [0.099, 0.146],
    [0.122, 0.151],
    [0.14, 0.158],
    [0.156, 0.17],
    [0.171, 0.184],
    [0.182, 0.205],
    [0.193, 0.232],
    [0.164, 0.213],
    [0.146, 0.206],
    [0.133, 0.204],
    [0.101, 0.207],
    [0.087, 0.205],
    [0.076, 0.2],
    [0.053, 0.182],
    [0.021, 0.196],
  ];
  for (const side of [-1, 1]) {
    relief(
      wing.map(([x, y]) => [side * x, y]),
      side * 0.093,
      0.166,
      0.032,
      0.011,
      INK,
    );
    relief(
      [
        [side * 0.047, 0.135],
        [side * 0.073, 0.113],
        [side * 0.096, 0.102],
        [side * 0.115, 0.104],
        [side * 0.138, 0.115],
        [side * 0.157, 0.128],
        [side * 0.129, 0.124],
        [side * 0.109, 0.128],
        [side * 0.097, 0.148],
      ],
      side * 0.1,
      0.13,
      0.018,
      0.007,
      INDIGO,
    );
  }
  scroll(
    [
      [0.04, 0.161],
      [0.066, 0.161],
      [0.086, 0.18],
      [0.106, 0.19],
      [0.128, 0.19],
      [0.161, 0.202],
    ],
    0.033,
    0.0045,
  );
  scroll(
    [
      [0.048, 0.134],
      [0.071, 0.135],
      [0.085, 0.15],
      [0.08, 0.165],
      [0.065, 0.167],
      [0.06, 0.156],
      [0.069, 0.15],
      [0.073, 0.156],
    ],
    0.034,
    0.004,
  );
  scroll(
    [
      [0.094, 0.16],
      [0.108, 0.177],
      [0.134, 0.181],
      [0.158, 0.195],
    ],
    0.033,
    0.003,
    JADE,
  );
  scroll(
    [
      [0.085, 0.121],
      [0.102, 0.116],
      [0.111, 0.12],
      [0.105, 0.124],
      [0.1, 0.122],
    ],
    0.019,
    0.0025,
  );
  // Lotus calyx and paired cloud wisps climbing the silver planes.
  relief(
    [
      [0, 0.094],
      [0.061, 0.149],
      [0.055, 0.21],
      [0.039, 0.241],
      [0.028, 0.29],
      [0, 0.345],
      [-0.028, 0.29],
      [-0.039, 0.241],
      [-0.055, 0.21],
      [-0.061, 0.149],
    ],
    0,
    0.187,
    0.037,
    0.014,
    INDIGO,
  );
  scroll(
    [
      [0.008, 0.18],
      [0.037, 0.203],
      [0.039, 0.226],
      [0.024, 0.24],
      [0.014, 0.231],
      [0.018, 0.222],
      [0.025, 0.225],
    ],
    0.038,
    0.004,
  );
  scroll(
    [
      [0.004, 0.314],
      [0.009, 0.271],
      [0.029, 0.247],
      [0.041, 0.222],
    ],
    0.038,
    0.0035,
  );
  scroll(
    [
      [0.003, 0.3],
      [0.028, 0.328],
      [0.029, 0.357],
      [0.015, 0.37],
      [0.015, 0.39],
      [0.022, 0.394],
      [0.025, 0.387],
    ],
    0.021,
    0.0028,
    INDIGO,
  );
  scroll(
    [
      [0.024, 0.349],
      [0.012, 0.365],
      [0.006, 0.386],
      [0.012, 0.409],
      [0.014, 0.439],
    ],
    0.0215,
    0.002,
  );
  function jewel(y: number, width: number, height: number, z: number, id: number) {
    const rim: XY[] = [
      [0, y - height],
      [width, y],
      [0, y + height],
      [-width, y],
    ];
    relief(rim, 0, y, z, Math.min(0.01, width * 0.4), INK);
    for (const f of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const corner = (j: number): Point => [rim[j][0] * 0.67, y + (rim[j][1] - y) * 0.67, z * f];
        tri(id, corner(i), corner((i + 1) % 4), [0, y, f * (z + width * 0.42)]);
      }
  }
  jewel(0.172, 0.043, 0.071, 0.048, JADE);
  jewel(-0.194, 0.031, 0.042, 0.041, JADE);
  jewel(0.265, 0.011, 0.028, 0.039, RED);
  jewel(0.457, 0.013, 0.046, 0.02, VEIN);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("surface", new T.Float32BufferAttribute(surfaces, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function cloudRegalia(meadow: Meadow) {
  const { uniforms: u, characterLight } = meadow;
  const pulse = { value: 0 },
    rush = { value: 0 };
  const mat = new T.ShaderMaterial({
    uniforms: {
      sun: u.sun,
      solarTint: u.solarTint,
      daylight: characterLight.daylight,
      color: u.emberColor,
      weather: u.landscapeNoise,
      power: u.swordFlame,
      glow: u.swordGlow,
      pulse,
      rush,
    },
    side: T.DoubleSide,
    vertexShader: `
      attribute float surface;
      varying vec3 local, world, N;
      varying float finish;
      void main() {
        finish = surface;
        local = position;
        world = (modelMatrix*vec4(position,1.)).xyz;
        N = mat3(modelMatrix)*normal;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec3 local, world, N;
      varying float finish;
      uniform float power, glow, pulse, rush;
      uniform sampler2D weather;
      uniform vec3 sun, solarTint, color;
      uniform vec2 daylight;
      void main() {
        vec3 v = normalize(cameraPosition-world);
        vec3 n = faceforward(normalize(N),-v,N);
        vec3 r = reflect(-v,n);
        float y = local.y;
        float sky = smoothstep(-.38,.45,r.y);
        float grazing = pow(1.-clamp(dot(n,v),0.,1.),4.);
        // Analytic meadow horizon and long soft reflections, no cube capture.
        float band = dot(r,vec3(.61,.67,-.42))+1.52*y-.66;
        float sheen = exp2(-84.*(band-.32)*(band-.32))+.63*exp2(-50.*(band+.51)*(band+.51));
        vec3 env = mix(vec3(.12,.17,.19),vec3(.56,.71,.88),sky);
        env += vec3(1.,.94,.81)*(sheen*1.5+.52*exp2(-13.*abs(r.y+.06)));
        float rough = .29;
        float gloss = .93;
        vec3 albedo = vec3(.44,.59,.74);
        if(finish < 1.5) {
          if(finish > .5) {albedo=vec3(.97,1.,1.);rough=.18;}
          float wave = y*38.+local.x*127.+sin(y*72.)+1.7*sin(local.x*68.);
          float aa = 1.-smoothstep(.6,2.5,fwidth(wave));
          albedo *= 1.-.19*aa*pow(abs(sin(wave)),7.);
        } else if(finish < 2.5) {
          albedo=vec3(.016,.058,.116);rough=.35;
        } else if(finish < 3.5) {
          albedo=vec3(.84,.364,.069);rough=.26;
        } else if(finish < 4.5) {
          albedo=vec3(.005,.022,.031);gloss=.44;rough=.19;
        } else if(finish < 5.5) {
          float light = smoothstep(-.72,.86,n.y+.45*n.x+.25*sin(y*95.));
          albedo=mix(vec3(.003,.088,.095),vec3(.055,.966,.656),light);
          gloss=.55;rough=.16;
        } else if(finish < 6.5) {
          albedo=vec3(.48,.021,.006);gloss=.3;
        } else if(finish < 7.5) {
          albedo=vec3(.76,.177,.027);
        } else {
          // Crossed vermilion threads over black lacquer, filtered at distance.
          float a=atan(local.x,local.z)*3.;
          float aa=min(1.,fwidth(y)*64.+.44*fwidth(a));
          float knot=max(abs(cos(a+102.*y)),abs(cos(a-102.*y)));
          float silk=mix(smoothstep(.68,.82,knot),.52,aa);
          albedo=mix(vec3(.012,.016,.024),vec3(.31,.013,.006)*(.5+.5*knot),silk);
          albedo+=vec3(.86,.46,.11)*(1.-aa)*smoothstep(1.86,2.,abs(cos(a)+cos(204.*y)));
          gloss=.24;rough=.53;
        }
        float key=max(0.,dot(n,sun));
        float highlight=pow(max(0.,dot(r,sun)),2./(rough*rough));
        // Raking light catches the recessed lacquer and the outer gold bevels differently.
        if (finish>2.5 && finish<4.5) {
          float crest=.5+.5*sin(35.*y+abs(local.x)*19.+dot(r,sun)*2.);
          albedo*=.59+.55*crest;
        }
        vec3 lit=albedo*(daylight.y*(.26+env*gloss)+daylight.x*solarTint*(.18+.45*key));
        lit+=daylight.x*solarTint*highlight*mix(vec3(.55),2.6*albedo,gloss);
        lit+=daylight.y*(.06+.57*grazing)*env*(1.-gloss*.74);
        // Shoulder compression preserves hue and relief in direct sun.
        lit = lit/(1.+.42*lit);
        // Replace cool reflected light as the panels heat up. Adding red
        // on top of bright silver would turn the whole surface pastel pink.
        float energy = clamp(power*glow,0.,2.);
        if(energy>0. && y>.21) {
          float edge = step(.5,finish)*step(finish,1.5);
          float vein = step(6.5,finish)*step(finish,7.5);
          float gold = step(2.5,finish)*step(finish,3.5);
          float channel = step(1.5,finish)*step(finish,2.5);
          float surfaceHeat = max(1.-step(1.5,finish),smoothstep(.26,.35,y));
          vec2 uv=vec2(6.4*local.x,.98*y-.44*pulse);
          vec3 swirl=texture2D(weather,uv).rgb-.5;
          vec2 streaks=texture2D(weather,uv*vec2(2.8,1.9)+swirl.gb*.28).rg;
          float flux=smoothstep(.27,.76,streaks.r+swirl.r+.25*swirl.b);
          float peak=smoothstep(.44,.82,streaks.g+swirl.g);
          float fire=.20+.66*flux+.23*rush+.24*(energy-1.);
          vec3 red=pow(color,vec3(2.12));
          vec3 molten=red*(.38+.68*fire)+color*(.01+.16*fire*fire);
          molten+=vec3(.14,.012,.004)*lit+color*peak*.39;
          molten=mix(molten,red*(.29+.29*flux)+.08*color,channel);
          molten=mix(molten,color*(.83+.28*flux)+vec3(.18,.28,.018)*(.16+peak+.42*rush),edge);
          molten=mix(molten,1.26*color+vec3(.58,.55,.16)*(.52+flux+.3*rush),max(vein,gold));
          lit=mix(lit,molten,surfaceHeat*smoothstep(0.,.83,energy));
        }
        gl_FragColor=vec4(lit,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(regaliaGeometry(), mat);
  mesh.name = "Sunshard";
  return { mesh, pulse, rush };
}

// Two weighted silk ends in one dynamic strip buffer. The pinned particles
// follow the actual prop, including between rendered animation samples.
export function cloudSilk(meadow: Meadow) {
  const count = 12,
    stride = count + 1;
  const points = Array.from({ length: 2 * stride }, () => new T.Vector3());
  const old = points.map(() => new T.Vector3());
  const pos = new T.BufferAttribute(new Float32Array(6 * points.length), 3).setUsage(T.DynamicDrawUsage);
  const uv: number[] = [],
    index: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const k = i % stride,
      j = i * 2;
    uv.push(-1, k / count, 1, k / count);
    if (k) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
  }
  const g = new T.BufferGeometry();
  g.setIndex(index);
  g.setAttribute("position", pos);
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const mat = new T.ShaderMaterial({
    uniforms: { daylight: meadow.characterLight.daylight },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      void main(){ st=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec2 st;
      uniform vec2 daylight;
      void main(){
        float s=abs(st.x), t=st.y;
        float line=min(abs(s-.79)*.09,abs(t-.84));
        float aa=clamp(fwidth(line),.001,.045);
        float gold=1.-smoothstep(.003,.009+aa,line);
        vec3 c=mix(vec3(.22,.003,.009),vec3(.94,.038,.012),.52+.32*cos(t*17.+s*1.9)+.16*s);
        c=mix(c,vec3(1.,.54,.128),gold*(1.-aa*15.));
        gl_FragColor=vec4(c*dot(daylight,vec2(.34,.66)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.name = "Cloud silk";
  mesh.frustumCulled = false;
  const pin = new T.Vector3(),
    last = new T.Vector3(),
    delta = new T.Vector3(),
    width = new T.Vector3();
  const segment = (i: number) => (i < stride ? 0.026 : 0.021);
  let ready = false,
    stepTime = 0;
  function update(prop: T.Object3D, dt: number, time: number, reduced: boolean, present: boolean) {
    pin.set(0, -0.247, 0).applyQuaternion(prop.quaternion).add(prop.position);
    if (!ready || last.distanceToSquared(pin) > 0.49 || dt > 0.12) {
      ready = true;
      last.copy(pin);
      stepTime = 0;
      for (let i = 0; i < points.length; i++)
        old[i].copy(
          points[i]
            .copy(pin)
            .addScaledVector(
              delta.set(0.003, -0.021, i < stride ? 0.006 : -0.006).setLength(segment(i)),
              i % stride,
            ),
        );
    }
    const wind = meadow.uniforms.flow.value;
    const gust = reduced ? 0 : Math.min(1.6, meadow.uniforms.strength.value);
    const h = 1 / 120;
    stepTime += Math.min(0.1, dt);
    while (stepTime >= h) {
      stepTime -= h;
      for (let i = 0; i < points.length; i++) {
        const k = i % stride,
          p = points[i],
          side = i < stride ? 1 : -1;
        if (!k) {
          p.lerpVectors(last, pin, 1 - stepTime / dt);
          continue;
        }
        delta.subVectors(p, old[i]).multiplyScalar(0.945);
        old[i].copy(p);
        p.add(delta);
        p.y -= 13 * h * h;
        p.x += h * h * (wind.x * gust * 7 + side * 2.5);
        p.z += h * h * (wind.y * gust * 7 + side * 3.5 + gust * 3 * Math.sin(8 * time - k * 0.49));
      }
      for (let pass = 0; pass < 3; pass++)
        for (let i = 1; i < points.length; i++) {
          if (i === stride) continue;
          delta.subVectors(points[i], points[i - 1]);
          const correction = 1 - segment(i) / Math.max(0.00001, delta.length());
          // Relax in both directions, then project once from the pin outwards.
          // Sharing the final correction would stretch the first links on fast turns.
          const share = pass === 2 || i % stride === 1 ? 0 : 0.37;
          points[i - 1].addScaledVector(delta, share * correction);
          points[i].addScaledVector(delta, (share - 1) * correction);
        }
    }
    last.copy(pin);
    if (!present) return;
    // A fractional simulation step may remain. Carry the entire rendered
    // strip to the current pin without feeding that displacement into Verlet.
    const offset = pin.sub(points[0]);
    for (let i = 0; i < points.length; i++) {
      const k = i % stride,
        p = points[i],
        side = i < stride ? 1 : -1;
      const a = side * (0.7 + k * 0.105) + gust * 0.36 * Math.sin(k * 0.41 - time * 4);
      width.set(Math.cos(a), 0, Math.sin(a));
      delta.subVectors(points[k < count ? i + 1 : i], points[k ? i - 1 : i]).normalize();
      width
        .addScaledVector(delta, -width.dot(delta))
        .setLength((0.012 + 0.004 * Math.sin(0.34 * k)) * (k === count ? 0.19 : 1));
      delta.addVectors(p, offset);
      pos.setXYZ(i * 2, delta.x - width.x, delta.y - width.y, delta.z - width.z);
      pos.setXYZ(i * 2 + 1, delta.x + width.x, delta.y + width.y, delta.z + width.z);
    }
    pos.needsUpdate = true;
  }
  return {
    mesh,
    update,
    reset() {
      ready = false;
    },
  };
}
