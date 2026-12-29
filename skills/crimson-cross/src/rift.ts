import * as T from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { center, generator, noise, RANGE, rangeAt, rays } from "./art";
import { FPS, HIT, smooth } from "./score";

export function rupture(
  root: T.Group,
  frame: { value: number },
  span: { value: number },
  force: { value: number },
) {
  const rand = generator(75197);
  const height = { value: 1 };
  // A sharp splinter, a cleaved slab and a piece with chipped corners.
  // Each silhouette also drives the contact height and shadow of its instances.
  const chips = 642;
  const hulls = [
    [
      [-0.28, 1.22, 0.15],
      [0.08, -0.83, -0.08],
      [-0.87, 0.16, -0.51],
      [0.25, 0.29, -1.04],
      [0.94, -0.23, -0.25],
      [0.74, 0.15, 0.67],
      [-0.31, -0.09, 1.07],
      [-1.01, -0.22, 0.32],
    ],
    [
      [-0.95, -0.71, -0.24],
      [-0.72, -0.51, -0.62],
      [0.66, -0.62, -0.64],
      [0.94, -0.56, -0.25],
      [0.41, -0.66, 0.83],
      [-0.93, -0.47, 0.57],
      [-0.86, 0.32, 0.84],
      [-0.88, 0.51, -0.39],
      [0.63, 0.89, -0.42],
      [0.7, 0.74, 0.11],
      [0.13, 0.51, 0.98],
      [1.02, -0.15, 0.33],
      [-0.35, 0.81, -0.62],
      [-0.66, 0.72, 0.29],
    ],
    [
      [-1, 0.07, -0.28],
      [-0.77, -0.34, 0.68],
      [-0.25, -0.72, 0.66],
      [0.36, -0.83, 0.34],
      [0.84, -0.33, -0.34],
      [0.33, -0.69, -0.81],
      [-0.42, -0.61, -0.86],
      [0.3, 0.12, 0.92],
      [0.82, 0.35, 0.59],
      [1, 0.17, -0.07],
      [0.33, 0.84, -0.68],
      [0.74, 0.45, -0.55],
      [-0.36, 1.04, 0.07],
      [-0.72, 0.45, 0.09],
      [-0.74, 0.12, -0.64],
      [-0.13, 0.27, -1.02],
    ],
  ];
  const m = new T.ShaderMaterial({
    uniforms: { frame, force },
    vertexShader: /* glsl */ `
      attribute vec2 data;
      attribute vec3 bary;
      varying vec3 p,local,bc;
      varying vec2 stone;
      void main(){
        local=position;stone=data;bc=bary;
        p=(instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float force,frame;
      varying vec3 p,local,bc;
      varying vec2 stone;
      ${noise}
      void main(){
        vec3 face=normalize(cross(dFdx(p),dFdy(p)));
        vec3 V=normalize(cameraPosition-p);
        vec3 light=normalize(vec3(-.38,.81,.4));
        float k=sat(dot(face,light));
        float rim=pow(sat(1.-abs(dot(face,V))),3.);
        float glint=pow(sat(dot(reflect(-V,face),light)),21.);
        float gleam=sat(dot(face,vec3(.3,-.85,-.3)));
        float c=grain(local.xz*3.8+local.y*6.+stone.x);
        float ember=smoothstep(.49,.96,stone.x)*(.61+.39*sat(dot(face,vec3(.64,.64,-.44))));
        vec3 coal=vec3(.006,.002,.005)*(.48+.94*c)+vec3(.032,.024,.038)*k*k*(1.-.79*ember);
        float heat=fade(14.,39.,frame-${HIT}-stone.y*.33)*force;
        vec3 ruby=vec3(1.,.001,.012)*(.009+gleam*.36+3.47*glint+rim*.49+.11*c+.27*k*k);
        float seam=vn(local.xz*1.94+local.y*vec2(.64,2.4)+stone.y);
        float vein=fade(.0,.043+min(.12,fwidth(seam)),abs(seam-.49))*smoothstep(.83,1.,stone.x)*.29;
        float strata=grain(local.xz*2.81+local.y*vec2(-1.,5.)+stone.y);
        float dist=min(bc.x,min(bc.y,bc.z));
        float edge=fade(0.,.024+min(.045,fwidth(dist)),dist);
        float dark= .24+.76*smoothstep(-.12,.44,p.y);
        vec3 color=coal*(.43+1.14*strata)+vec3(.27,.17,.22)*glint*(.31+strata);
        float hot=fade(7.,26.,frame-${HIT}-stone.y*.41);
        float fromBelow=exp(-max(0.,p.y)*2.7)*(.12+1.21*gleam+.31*edge);
        float broken=smoothstep(.28,.82, vn(local.xz*1.3+vec2(1.,2.31)*local.y+stone.y)*.67+.33*strata);
        float flare=exp(-max(0.,p.y)*2.68)*hot*broken*(.12+1.1*gleam);
        color+=vec3(6.1,.37,.49)*force*flare*(.48+.21*edge+.92*gleam);
        color+=vec3(.69,.005,.011)*heat*fromBelow*(.31+.96*strata*strata);
        color+=heat*(ruby*(.045+.93*ember)+vec3(.18,.003,.003)*edge*(.08+.86*ember)*c+vein*vec3(1.84,.075,.072));
        color+=vec3(.19,.002,.012)*heat*(.54+.46*c)*exp(-abs(p.y)*7.33);
        gl_FragColor=vec4(color*dark,1.);
      }`,
  });
  const variant = (i: number) => (i >= 332 ? 0 : 1 + ((i % 7) % 2));
  const batches = hulls.map((corners, k) => {
    let capacity = 0;
    for (let i = 0; i < chips; i++) if (variant(i) === k) capacity++;
    const g = new ConvexGeometry(corners.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const bary = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) bary[i * 3 + (i % 3)] = 1;
    g.setAttribute("bary", new T.BufferAttribute(bary, 3));
    const info = new T.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    info.setUsage(T.DynamicDrawUsage);
    g.setAttribute("data", info);
    const mesh = new T.InstancedMesh(g, m, capacity);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return { mesh, corners, info };
  });
  const seeds = Array.from({ length: chips }, (_, i) => {
    const [x, z] = rays[i % 4],
      side = rand() < 0.5 ? -1 : 1;
    const d = 1.2 + Math.pow(rand(), 0.88) * (RANGE - 1.2);
    const bed = i < 272,
      block = i < 78,
      large = i > 271 && i < 332;
    const size = block
      ? 0.186 + rand() ** 2 * 0.356
      : bed
        ? 0.072 + rand() ** 2 * 0.248
        : large
          ? 0.127 + rand() ** 2 * 0.296
          : 0.021 + rand() ** 3 * 0.118;
    const ruby = rand() * 0.84 + (large ? 0.16 : 0);
    const heavy = (large && i % 3 === 0) || (block && i % 9 === 1);
    return {
      batch: batches[variant(i)],
      cachedVelocity: -1,
      startHeight: 0,
      contact: 0,
      rest: 0,
      x,
      z,
      d,
      ruby,
      bed,
      size: size * (0.63 + 0.37 * smooth(1, 4, d)),
      side,
      wide: 0.54 + rand() * 0.81,
      tall: (bed ? 0.51 : 1.12) + rand() * (large ? 1.13 : 0.82),
      depth: (large ? 0.748 : 0.34) + rand() * 0.61,
      start: -Math.log(1 - d / (RANGE + 0.17)) / 0.46 + rand() * 0.87,
      t: rand(),
      turn: rand() * 6,
      spin: (rand() - 0.5) * (bed ? 3 : 19),
      roll: rand() * 3,
      off: side * (bed ? 0.16 + rand() * 0.52 : rand() * 0.43),
      vy: bed ? 1.34 + rand() * 2.13 : large ? 4.78 + rand() * 3.21 : 2.1 + rand() * 5.18,
      vx: bed ? 0.07 + rand() * 0.37 : 1.23 + rand() * 4.16,
      vz: bed ? 0.14 + rand() * 0.26 : rand() * 3.74,
      fade: heavy
        ? 51.5 + rand() * 5.1
        : bed
          ? 23 + rand() * 22
          : large
            ? 34 + rand() * 15
            : 20 + rand() * 25,
    };
  });
  const node = new T.Object3D();
  type Stone = (typeof seeds)[number];
  function place(s: Stone, progress: number, size: number) {
    node.scale.set(size * s.wide, size * s.tall, size * s.depth);
    node.rotation.set(s.roll + progress * s.spin, s.turn + 0.5 * progress * s.spin, s.t * 2 + progress * 3.1);
    node.updateMatrix();
    let support = 0;
    const e = node.matrix.elements;
    for (const [x, y, z] of s.batch.corners) support = Math.max(support, -(x * e[1] + y * e[5] + z * e[9]));
    // Keep the slabs along the fault partially buried after they settle.
    return s.bed ? support * 0.26 : support;
  }
  const gravity = 13.72,
    restitution = 0.28,
    friction = 0.41;
  function sizeAt(s: Stone, age: number) {
    return s.size * smooth(0, s.bed ? 2.58 : 1.07, age) * (1 - smooth(s.fade - 14, s.fade, age));
  }
  const step = { progress: 0, y: 0 };
  // Solve the height of the centre at the two contacts. The spin may
  // change the lowest corner in mid-air but never the acceleration.
  function arc(s: Stone, velocity: number, t: number, size: number) {
    const flight = (2 * velocity) / gravity,
      rebound = flight * restitution;
    const after = Math.max(0, t - flight);
    const progress = Math.min(t, flight) + Math.min(after, rebound) * friction;
    if (velocity !== s.cachedVelocity) {
      s.cachedVelocity = velocity;
      s.startHeight = place(s, 0, s.size);
      s.contact = place(s, flight, sizeAt(s, flight * FPS));
      s.rest = place(s, flight + rebound * friction, sizeAt(s, (flight + rebound) * FPS));
    }
    const support = place(s, progress, size);
    const bounce = after > 0;
    const active = bounce ? after : t;
    const lift = active * ((bounce ? velocity * restitution : velocity) - 0.5 * gravity * active);
    let y;
    if (after >= rebound) y = support;
    else {
      const h = bounce
        ? T.MathUtils.lerp(s.contact, s.rest, after / rebound)
        : T.MathUtils.lerp(s.startHeight * smooth(0, s.bed ? 2.58 : 1.07, t * FPS), s.contact, t / flight);
      y = Math.max(support, h + lift);
    }
    step.progress = progress;
    step.y = y;
    return step;
  }

  // Leading edges curve in three dimensions, with the point of the arc
  // projecting out of the ground. Leave the interaction area open in the middle.
  const points: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    dir: number[] = [];
  for (const [x, z] of rays) {
    for (let i = 0; i <= 60; i++) {
      for (let j = 0; j < 2; j++) {
        const a = points.length / 3;
        points.push(x, 0, z);
        uv.push(i / 60, j);
        dir.push(x, z);
        if (i && j) indices.push(a - 3, a - 2, a - 1, a - 2, a, a - 1);
      }
    }
  }
  const bow = new T.BufferGeometry();
  bow.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  bow.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  bow.setAttribute("dir", new T.Float32BufferAttribute(dir, 2));
  bow.setIndex(indices);
  const front = { value: 0 };
  const wave = new T.Mesh(
    bow,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      forceSinglePass: true,
      uniforms: { frame, force, front, center: { value: center } },
      vertexShader: `
      uniform float front,frame;
      uniform vec2 center;
      attribute vec2 dir;
      varying vec2 st;
      flat varying float phase;
      void main(){
        float age=frame-${HIT};
        float r=uv.x*2.-1.;
        float open=smoothstep(.02,2.85,age);
        float span=(.38+1.44*open)*(1.-.48*smoothstep(5.,16.,age));
        float dist=front+.24 - span*.684*r*r+(uv.y-1.)*(1.97+1.63*(1.-r*r));
        vec2 across=vec2(-dir.y,dir.x)*sign(dir.x)*.53;
        vec3 p=vec3(0.);
        p.xz=center+max(.01,dist)*dir+across*span*r;
        p.y=.075+span*(.98-r*.91-.06*r*r)*(.72+.28*uv.y);
        st=uv;
        phase=dot(dir,vec2(.884,.51));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying vec2 st;
      flat varying float phase;
      uniform float frame,force;
      ${noise}
      void main(){
        float age=frame-${HIT};
        // Covered MSAA samples can lie inside very thin triangles whose
        // pixel centers are outside them. Keep the crest energy nonnegative.
        float t=sat(st.x), d=sat(1.-st.y);
        float k=max(0.,sin(3.14159*t));
        vec2 flow=vec2(t*31.+d*1.7,d*7.+age*.38);
        float n=grain(flow);
        float flash=smoothstep(.27,1.4,age)*fade(4.,15.,age);
        float line=fade(.0,.009+.154*flash*k*(.77+.69*n),d);
        float scuff=fade(.0,.009+.018*k,abs(d-.061-.164*k+(n-.5)*.055))*(.11+.93*n);
        float fringe=exp(-d*8.)*k;
        float bend=t+.09*d*sin(age*.26+6.*t)+.08*d*(n-.5);
        float fibre=grain(vec2(bend*27.,d*4.7+age*.34));
        float strand=pow(smoothstep(.37,.86,fibre),2.)*fade(.015,.54,d)*k;
        float comet=exp(-abs(t-.74-.116*sin(d*2.6)-.05*(n-.5))*25.)*fade(.02,.54,d);
        comet+=exp(-abs(t-.44+.14*d+.05*(n-.5))*41.)*fade(.03,.84,d);
        vec3 col=vec3(17.,6.8,6.34)*line+vec3(4.82,.015,.048)*fringe+vec3(5.,.79,.65)*scuff;
        col+=vec3(8.56,.98,1.01)*(strand+comet*.78)*(1.56*n+.26);
        // Gilt trims cling to the crest and taper as the tail breaks up.
        float wake=.5+.5*sin(age*.36+6.*t+phase);
        float stem=.044+k*(.21+.042*wake)+.012*k*(n-.5);
        float trim=filament(d-stem,.009*k)*(.49+.94*n)
                  +filament(d-.76*stem,.004*k)*.71;
        // Start on the inner seam. Each ray sheds its own threads, with
        // a continuous root and progressively shorter flecks near the end.
        float q=d-.21;
        float flutter=.027*q*sin(.52*age+phase*5.+q*11.);
        float hair=t-.28-.093*phase+q*(.47-.59*q)-.025*sin(q*9.+phase*4.)+flutter;
        float flick=t-.67+.072*phase-q*(.86-1.29*q)+.024*sin(q*8.-phase*6.)-flutter;
        float ends=fade(.26,.77+.09*phase,d);
        float tuft=filament(hair,.008*k*ends)+filament(flick,.008*k*fade(.27,.74-.12*phase,d));
        float grainTip=vn(vec2(41.*t+phase*19.,8.*d+.31*age));
        float glint=smoothstep(.14,.23,d)*mix(1.,smoothstep(.31,.74,grainTip),smoothstep(.25,.48,d));
        col+=vec3(5.73,1.57,.094)*(trim*(.36+.89*fibre)+1.54*tuft*glint*(.62+.53*grainTip));
        gl_FragColor=vec4(col*flash*k*force,1.);
      }`,
    }),
  );
  wave.frustumCulled = false;
  wave.renderOrder = 10;
  root.add(wave);
  function update(f: number) {
    const age = f - HIT;
    front.value = rangeAt(age) * span.value;
    wave.visible = age > 0 && age < 17;
    const visible = age > 0 && age < 69;
    for (const { mesh } of batches) {
      mesh.count = 0;
      mesh.visible = visible;
    }
    if (!visible) return;
    for (const s of seeds) {
      const a = age - s.start,
        t = a / FPS;
      if (a <= 0 || a >= s.fade) continue;
      const size = sizeAt(s, a);
      if (size < 0.0003) continue;
      const clearance = s.x < 0 && s.z > 0 ? 1 - smooth(2.66, 4.5, s.d * span.value) : 0;
      const v = s.vy * height.value * (s.side < 0 ? 1 - 0.58 * clearance : 1);
      const { progress, y } = arc(s, v, t, size);
      const distance = s.d * span.value + s.vx * progress;
      // Kick chips on the striking ray to either side of the embedded
      // blade. The opening closes naturally as the debris travels out.
      const lateral = s.off + s.side * (s.vz * progress + clearance * (0.34 + 1.43 * s.size));
      node.matrix.setPosition(
        center.x + s.x * distance - s.z * lateral,
        y,
        center.y + s.z * distance + s.x * lateral,
      );
      const { mesh, info } = s.batch;
      mesh.setMatrixAt(mesh.count, node.matrix);
      info.setXY(mesh.count++, s.ruby, s.d);
    }
    for (const { mesh, info } of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      info.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { update, height };
}
