import * as T from "three";
import { clothContacts } from "../catalog/cloth-contacts.ts";

// Cloth.FBX is already draped, with a non-row-major vertex order. Work on its
// actual indexed edges so that folds, UVs and the anchors of all shells agree.
export function elasticDrape(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
  const p = position.array as Float32Array, rest = p.slice(), restNormals = (normal.array as Float32Array).slice();
  geometry.setAttribute("furRoot", new T.BufferAttribute(rest, 3));
  geometry.setAttribute("furNormal", new T.BufferAttribute(restNormals, 3));
  const previous = p.slice(), velocity = new Float32Array(p.length);
  const indices = geometry.getIndex()!.array, edges = new Set<number>();
  const count = position.count;
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i+k], b = indices[i+(k+1)%3];
      edges.add(Math.min(a,b)*count + Math.max(a,b));
    }
  }
  // Each quad is indexed as abc, cda. Constrain bd too to resist shear.
  for (let i = 0; i < indices.length; i += 6) {
    const a = indices[i+1], b = indices[i+4];
    edges.add(Math.min(a,b)*count+Math.max(a,b));
  }
  const links = new Float32Array(edges.size * 3);
  let cursor = 0;
  for (const edge of edges) {
    const a = Math.floor(edge/count)*3, b = (edge%count)*3;
    links[cursor++] = a;
    links[cursor++] = b;
    links[cursor++] = Math.hypot(rest[b]-rest[a],rest[b+1]-rest[a+1],rest[b+2]-rest[a+2]);
  }
  // The baked swatch is 2.4 units wide with 80 intervals. Exclude the
  // one-ring in the original fabric so that compressed seams don't inflate.
  const spacing = .034;
  const contacts = clothContacts(spacing, p, previous, (u,v) => {
    const a = 3*u, b = 3*v;
    const x = rest[b]-rest[a], y = rest[b+1]-rest[a+1], z = rest[b+2]-rest[a+2];
    return x*x+y*y+z*z < (1.32*spacing)**2;
  });
  const dt = 1/90, target = new T.Vector3(), patch: number[] = [];
  let grip = -1, remainder = 0, active = false;
  function grab(vertex: number) {
    grip = vertex*3;
    target.fromArray(p, grip);
    patch.length = 0;
    for (let i = 0; i < p.length; i += 3) {
      const d2 = (rest[i]-rest[grip])**2 + (rest[i+1]-rest[grip+1])**2 + (rest[i+2]-rest[grip+2])**2;
      if (d2 < .28**2) patch.push(i, (1-d2/.28**2)**2);
    }
    active = true;
  }
  function project() {
    for (let i = 0; i < p.length; i += 3) {
      // Inscribed support under the crown of the authored drape. Resolve
      // the floor last, including when a user pulls right through the table.
      const x = p[i], y = p[i+1]-.326, z = p[i+2], d2 = x*x+y*y+z*z;
      if (d2 < .329**2) {
        const s = .329/Math.sqrt(Math.max(1e-12,d2));
        p[i] = x*s; p[i+1] = .326+y*s; p[i+2] = z*s;
      }
      p[i+1] = Math.max(0,p[i+1]);
    }
  }
  function step() {
    previous.set(p);
    for (let i = 0; i < p.length; i++) {
      const offset = p[i]-rest[i];
      // The resting folds are supported. Lifted regions regain their weight.
      const gravity = i%3 === 1 ? 9.81*T.MathUtils.clamp(offset/.16,0,1) : 0;
      p[i] += velocity[i]*dt*.936 - (offset*(grip >= 0 ? 10 : 38)+gravity)*dt*dt;
    }
    contacts.collect();
    for (let pass = 0; pass < 4; pass++) {
      if (grip >= 0) {
        const x = target.x-p[grip], y = Math.max(.05,target.y)-p[grip+1], z = target.z-p[grip+2];
        const scale = Math.min(.55, .0048/Math.max(.001,Math.sqrt(x*x+y*y+z*z)));
        for (let k = 0; k < patch.length; k += 2) {
          const i = patch[k], w = patch[k+1]*scale;
          p[i] += x*w; p[i+1] += y*w; p[i+2] += z*w;
        }
      }
      for (let k = 0; k < links.length; k += 3) {
        const j = pass%2 ? links.length-3-k : k;
        const a = links[j], b = links[j+1];
        const x = p[b]-p[a], y = p[b+1]-p[a+1], z = p[b+2]-p[a+2];
        const factor = .40 * (1-links[j+2]/Math.sqrt(x*x+y*y+z*z+1e-14));
        // A small rest-direction term resists sharp creases between edges.
        const dx = x*factor+.020*(x-rest[b]+rest[a]);
        const dy = y*factor+.020*(y-rest[b+1]+rest[a+1]);
        const dz = z*factor+.020*(z-rest[b+2]+rest[a+2]);
        p[a] += dx; p[b] -= dx;
        p[a+1] += dy; p[b+1] -= dy;
        p[a+2] += dz; p[b+2] -= dz;
      }
      contacts.separate();
      project();
    }
    let moving = false;
    for (let i = 0; i < p.length; i++) {
      velocity[i] = T.MathUtils.clamp((p[i]-previous[i])/dt,-3,3);
      if (Math.abs(p[i]-rest[i])>.0005 || Math.abs(velocity[i])>.005) moving = true;
    }
    return moving;
  }
  function flush() {
    position.needsUpdate = normal.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  function reset() {
    grip = -1;
    active = false;
    remainder = 0;
    velocity.fill(0);
    p.set(rest);
    normal.array.set(restNormals);
    flush();
  }
  function advance(seconds: number) {
    if (!active) return;
    remainder += Math.min(seconds,.06);
    if (remainder < dt) return;
    while (remainder >= dt) {
      remainder -= dt;
      if (!step() && grip < 0) return reset();
    }
    geometry.computeVertexNormals();
    flush();
  }
  function snapshot() {
    if (!active) return reset;
    const pose = p.slice(), speed = velocity.slice(), phase = remainder;
    return () => {
      p.set(pose);
      velocity.set(speed);
      remainder = phase;
      active = true;
      geometry.computeVertexNormals();
      flush();
    };
  }
  return { grab, target, advance, reset, snapshot, release() { grip = -1; } };
}

export function bindFurDrag(canvas: HTMLCanvasElement, camera: T.Camera, surface: T.Mesh,
    isCloth: () => boolean, requestDraw?: () => void) {
  const events = new AbortController(), options = {capture: true, signal: events.signal};
  const ray = new T.Raycaster(), cursor = new T.Vector2(), plane = new T.Plane();
  const anchor = new T.Vector3(), local = new T.Vector3(), offset = new T.Vector3(), point = new T.Vector3();
  let pointer = -1, vertex = -1, startX = 0, startY = 0;
  let moved = false;
  let fabric: ReturnType<typeof elasticDrape> | undefined;
  let buffer: T.BufferAttribute | T.InterleavedBufferAttribute | undefined;
  function aim(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    cursor.set((e.clientX-rect.left)*2/rect.width-1, 1-(e.clientY-rect.top)*2/rect.height);
    ray.layers.mask = camera.layers.mask;
    ray.setFromCamera(cursor, camera);
  }
  function release() {
    const id = pointer;
    pointer = vertex = -1;
    moved = false;
    fabric?.release();
    if (id >= 0 && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function syncModel() {
    // The preview controller reuses the geometry object but replaces its buffers.
    if (buffer && buffer !== surface.geometry.getAttribute("position")) {
      release();
      fabric = buffer = undefined;
    }
  }
  canvas.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button !== 0 || e.buttons !== 1 || !isCloth() ||
        e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    syncModel();
    aim(e);
    const hit = ray.intersectObject(surface,false)[0];
    if (!hit?.face) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    startX = e.clientX;
    startY = e.clientY;
    anchor.copy(hit.point);
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(point),anchor);
    local.copy(surface.worldToLocal(hit.point));
    buffer = surface.geometry.getAttribute("position");
    const distance = (i: number) => point.fromBufferAttribute(buffer!,i).distanceToSquared(local);
    vertex = [hit.face.a,hit.face.b,hit.face.c].reduce((a,b) => distance(a)<distance(b) ? a : b);
    offset.fromBufferAttribute(buffer,vertex).sub(local);
  }, options);
  canvas.addEventListener("pointermove", e => {
    syncModel();
    if (e.pointerId !== pointer) return;
    if (!(e.buttons & 1)) return release();
    e.stopImmediatePropagation();
    if (vertex >= 0) {
      if (Math.hypot(e.clientX-startX,e.clientY-startY)<3) return;
      fabric ??= elasticDrape(surface.geometry);
      fabric.grab(vertex);
      vertex = -1;
    }
    aim(e);
    if (fabric && ray.ray.intersectPlane(plane,point)) {
      // Pull slightly towards the eye so a hem can slide over the crown.
      point.addScaledVector(ray.ray.direction,-Math.min(.32,point.distanceTo(anchor)*.6));
      fabric.target.copy(surface.worldToLocal(point)).add(offset);
      moved = true;
      requestDraw?.();
    }
  },options);
  for (const type of ["pointerup","pointercancel","lostpointercapture"] as const)
    canvas.addEventListener(type,e => { if (pointer===e.pointerId) release(); },options);
  window.addEventListener("blur",release,{signal:events.signal});
  document.addEventListener("visibilitychange",release,options);
  document.addEventListener("gallerypreviewvisibility",release,options);
  return {
    update(dt: number) {
      syncModel();
      // Allow manual posing during pause, without advancing idle frames.
      fabric?.advance(dt === 0 && moved ? 1/30 : dt);
      moved = false;
    },
    snapshot() {
      syncModel();
      const current = fabric, restore = current?.snapshot();
      return () => {
        syncModel();
        release();
        if (!current) fabric?.reset();
        else if (current === fabric) restore?.();
      };
    },
    dispose() { release(); events.abort(); },
  };
}
