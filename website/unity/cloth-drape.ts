import { clothContacts } from "../catalog/cloth-contacts.ts";
import * as T from "three";
import { textileGLSL } from "../catalog/textile.ts";

// Reuse the imported dye, texture and UV transform. The yarn direction follows
// the moving mesh and the hem stays attached to its untiled UV perimeter.
export function shadeDrape(material: T.ShaderMaterial) {
  material.side = T.DoubleSide;
  Object.assign(material.uniforms, {
    weaveScale: { value: 1.65 }, fiberRoughness: { value: .67 }, clothSheen: { value: .68 },
  });
  material.vertexShader = `
    precision highp float;
    uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
    in vec3 position, normal;
    in vec2 uv;
    out vec3 world, N;
    out vec2 tc;
    void main() {
      tc = uv;
      world = (modelMatrix * vec4(position, 1.)).xyz;
      N = transpose(inverse(mat3(modelMatrix))) * normal;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }`;
  material.fragmentShader = `
    precision highp float;
    uniform vec3 cameraPosition;
    uniform vec4 _Diffuse, _MainTex_ST, _WorldSpaceLightPos0, _LightColor0;
    uniform sampler2D _MainTex;
    in vec3 world, N;
    in vec2 tc;
    out vec4 SV_TARGET0;
    ${textileGLSL}
    void main() {
      vec3 n = normalize(gl_FrontFacing ? N : -N);
      vec3 yarn = dFdx(world)*dFdy(tc.y) - dFdy(world)*dFdx(tc.y);
      yarn = normalize(yarn - n * dot(yarn,n));
      vec3 dye = texture(_MainTex,tc*_MainTex_ST.xy+_MainTex_ST.zw).rgb;
      vec2 edge = min(tc, 1.-tc);
      float d = min(edge.x, edge.y);
      float aa = max(.0004, .55*fwidth(d));
      float hem = 1. - smoothstep(.027-aa, .027+aa, d);
      float thread = 1.-smoothstep(.001-aa,.001+aa,abs(d-.017));
      dye = mix(dye, vec3(.55,.065,.09), hem);
      dye = mix(dye, vec3(1.,.83,.56), thread * min(1.,.0015/aa)) * _Diffuse.rgb;
      vec3 key = normalize(_WorldSpaceLightPos0.xyz * vec3(1.,1.,-1.) - world*_WorldSpaceLightPos0.w);
      vec3 light = fabricLight(dye*dye,tc,n,yarn,normalize(cameraPosition-world),key,0.,.15,0.);
      light *= .42 + .36 * _LightColor0.rgb;
      SV_TARGET0 = vec4(sqrt(max(light,0.)),1.);
    }`;
}

type Link = { a: number; b: number; len: number };

export function createDrape(n: number, spacing: number, pos: Float32Array, velocity: Float32Array,
    links: Link[], center: T.Vector3, radius: number) {
  const previous = new Float32Array(pos.length);
  const contacts = clothContacts(spacing, pos, previous,
    (u,v) => v-u <= n+1 && Math.abs(v%n-u%n) <= 1);
  const step = 1 / 120, contact = radius + spacing * spacing / radius + .002;
  let elapsed = 0, remainder = 0;
  const grab = { index: -1, target: new T.Vector3() };
  function reset() {
    grab.index = -1;
    velocity.fill(0);
    elapsed = remainder = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = (i * n + j) * 3;
      const x = (i - (n-1)*.5) * spacing, z = (j - (n-1)*.5) * spacing;
      pos[k] = center.x + x;
      pos[k+1] = center.y + radius + .24 + .034*x - .023*z + .008*Math.sin(15*x + 6*z);
      pos[k+2] = center.z + z - radius*.21;
    }
  }
  reset();

  function collide() {
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i] - center.x, y = pos[i+1] - center.y, z = pos[i+2] - center.z;
      const d2 = x*x + y*y + z*z;
      if (d2 < contact*contact) {
        const d = Math.sqrt(d2);
        const nx = d ? x/d : 0, ny = d ? y/d : 1, nz = d ? z/d : 0;
        const dx = pos[i] - previous[i], dy = pos[i+1] - previous[i+1], dz = pos[i+2] - previous[i+2];
        const normal = dx*nx + dy*ny + dz*nz;
        const tx = dx - normal*nx, ty = dy - normal*ny, tz = dz - normal*nz;
        const depth = contact - d;
        // Cancel tangential displacement up to the static friction limit.
        const friction = Math.min(1, .86 * depth / Math.sqrt(tx*tx + ty*ty + tz*tz + 1e-14));
        pos[i] += nx*depth - tx*friction;
        pos[i+1] += ny*depth - ty*friction;
        pos[i+2] += nz*depth - tz*friction;
      }
      const ground = center.y - radius + .005;
      if (pos[i+1] < ground) {
        pos[i+1] = ground;
        pos[i] = previous[i] + .4*(pos[i]-previous[i]);
        pos[i+2] = previous[i+2] + .4*(pos[i+2]-previous[i+2]);
      }
    }
  }
  function advance(dt: number, gravity: number, stiffness: number, wind: number, resistance: number, bend: number) {
    remainder += dt;
    const decay = Math.exp(-2.6 * resistance * step);
    while (remainder + 1e-9 >= step) {
      elapsed += step;
      remainder -= step;
      previous.set(pos);
      const gust = wind * (.62 + .38 * Math.sin(3.1 * elapsed));
      for (let i = 0; i < pos.length; i += 3) {
        const exposure = T.MathUtils.clamp((pos[i+1]-center.y+radius)*3, 0, 1);
        pos[i] += (velocity[i] * decay + gust * exposure * step) * step;
        pos[i+1] += (velocity[i+1] * decay - gravity * step) * step;
        pos[i+2] += velocity[i+2] * decay * step;
      }
      contacts.collect();
      // Alternate the constraint sweep to avoid a persistent bias towards
      // one corner. Resolve contact last so a link cannot pull a point inside.
      for (let pass = 0; pass < 4; ++pass) {
        for (let k = 0; k < links.length; k++) {
          const link = links[pass % 2 ? links.length-1-k : k];
          const { a, b, len } = link;
          const x = pos[b]-pos[a], y = pos[b+1]-pos[a+1], z = pos[b+2]-pos[a+2];
          const distance = Math.sqrt(x*x+y*y+z*z);
          if (distance < 1e-8) continue;
          const weight = len > spacing*1.8 ? bend : len > spacing*1.1 ? .55 : 1;
          const correction = .5 * stiffness * weight * (1 - len/distance);
          pos[a] += x*correction; pos[b] -= x*correction;
          pos[a+1] += y*correction; pos[b+1] -= y*correction;
          pos[a+2] += z*correction; pos[b+2] -= z*correction;
        }
        if (grab.index >= 0) {
          const i = grab.index;
          const x = grab.target.x-pos[i], y = grab.target.y-pos[i+1], z = grab.target.z-pos[i+2];
          // Distribute the grip across adjacent yarns rather than stretching one triangle.
          // Soft links recover less stretch per sweep. Limit the grip accordingly
          // so a jump of the pointer cannot open gaps in the collision grid.
          const pull = Math.min(.85, spacing*.12*stiffness / Math.max(.001, Math.sqrt(x*x + y*y + z*z)));
          const u = Math.floor(i / (3*n)), v = (i / 3) % n;
          for (let a = Math.max(0,u-4); a <= Math.min(n-1,u+4); ++a)
            for (let b = Math.max(0,v-4); b <= Math.min(n-1,v+4); ++b) {
              const w = pull * Math.max(0, 1 - ((a-u)**2 + (b-v)**2) / 20);
              const j = 3 * (a*n+b);
              pos[j] += x*w;
              pos[j+1] += y*w;
              pos[j+2] += z*w;
            }
        }
        contacts.separate();
        collide();
      }
      // Reconstruct velocity after projection. Contact friction dissipates
      // sliding energy, instead of accumulating velocity behind the sphere.
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i]-center.x, y = pos[i+1]-center.y, z = pos[i+2]-center.z;
        const friction = x*x+y*y+z*z < contact*contact+.0003 || y < -radius+.006 ? .35 : 1;
        for (let j = i; j < i+3; ++j)
          velocity[j] = T.MathUtils.clamp((pos[j]-previous[j]) * friction / step, -5, 5);
      }
    }
  }
  return { reset, advance, grab };
}

/** Capture only a visible patch of fabric. A short press remains a canvas tap. */
export function bindDrapeGrab(canvas: HTMLCanvasElement, camera: T.Camera, sheet: T.Mesh, sphere: T.Object3D,
    grab: ReturnType<typeof createDrape>["grab"]) {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const ray = new T.Raycaster(), cursor = new T.Vector2(), start = new T.Vector2();
  const plane = new T.Plane(), normal = new T.Vector3(), target = new T.Vector3(), anchor = new T.Vector3();
  let pointer = -1, vertex = -1;
  function project(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    cursor.set(2*(e.clientX-box.left)/box.width-1, 1-2*(e.clientY-box.top)/box.height);
    ray.layers.mask = camera.layers.mask;
    ray.setFromCamera(cursor, camera);
  }
  function release() {
    const id = pointer;
    pointer = grab.index = -1;
    if (id >= 0 && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  canvas.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    project(e);
    sheet.geometry.computeBoundingSphere();
    sheet.geometry.computeBoundingBox();
    const hit = ray.intersectObject(sheet, false)[0];
    if (!hit?.face || ray.intersectObject(sphere)[0]?.distance < hit.distance) return;
    e.stopPropagation();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    start.set(e.clientX, e.clientY);
    camera.getWorldDirection(normal);
    anchor.copy(hit.point);
    plane.setFromNormalAndCoplanarPoint(normal, hit.point);
    const local = sheet.worldToLocal(hit.point);
    const positions = sheet.geometry.getAttribute("position");
    const distance = (i: number) => target.fromBufferAttribute(positions, i).distanceToSquared(local);
    vertex = [hit.face.a, hit.face.b, hit.face.c].reduce((a,b) => distance(a) < distance(b) ? a : b);
  }, options);
  canvas.addEventListener("pointermove", e => {
    if (pointer !== e.pointerId) return;
    if (!(e.buttons & 1)) { release(); return; }
    if (grab.index < 0 && Math.hypot(e.clientX-start.x,e.clientY-start.y) <= 6) return;
    project(e);
    if (ray.ray.intersectPlane(plane, target)) {
      // Lift towards the viewer along the pointer ray. A purely planar pull
      // pins a loose hem against the underlying fabric as it crosses the ball.
      target.addScaledVector(ray.ray.direction, -Math.min(.32, target.distanceTo(anchor)*.65));
      grab.index = vertex * 3;
      grab.target.copy(sheet.worldToLocal(target));
    }
  }, options);
  for (const type of ["pointerup","pointercancel","lostpointercapture"] as const)
    canvas.addEventListener(type, e => { if (e.pointerId === pointer) release(); }, options);
  window.addEventListener("blur", release, options);
  document.addEventListener("visibilitychange", release, options);
  return () => { release(); controller.abort(); };
}
