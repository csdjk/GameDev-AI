import * as T from "three";
import { slider } from "./behaviors/types";

// Use a shared source pose. Collapse vertices within a spatial cell and
// discard triangles whose corners resolve to the same representative.
function simplify(source: T.BufferGeometry, resolution: number) {
  const pos = source.getAttribute("position");
  const box = new T.Box3().setFromBufferAttribute(pos as T.BufferAttribute);
  const size = box.getSize(new T.Vector3());
  const scale = resolution / Math.max(size.x, size.y, size.z);
  const cell = new T.Vector3(), lookup = new Map<number, number>();
  const stride = resolution + 1;
  const remap = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    cell.fromBufferAttribute(pos, i).sub(box.min).multiplyScalar(scale).floor();
    const key = (cell.x * stride + cell.y) * stride + cell.z;
    if (!lookup.has(key)) lookup.set(key, i);
    remap[i] = lookup.get(key)!;
  }
  const indices: number[] = [];
  const corner = (i: number) => remap[source.index ? source.index.getX(i) : i];
  for (let i = 0, n = source.index?.count ?? pos.count; i < n; i += 3) {
    const a = corner(i), b = corner(i+1), c = corner(i+2);
    if (a !== b && b !== c && a !== c) indices.push(a,b,c);
  }
  const reduced = source.clone();
  reduced.setIndex(indices);
  reduced.computeVertexNormals();
  return reduced;
}

export function lodStudy(scene: T.Scene, draw: () => void) {
  const models: T.Mesh[] = [];
  scene.traverse(o => { if (o instanceof T.Mesh && o.userData.galleryCharacter) models.push(o); });
  if (!models.length) throw Error("LOD study requires a character mesh");
  const levels = models.map(m => [simplify(m.geometry,22), simplify(m.geometry,48), m.geometry]);
  const surfaces = models.flatMap(m => Array.isArray(m.material) ? m.material : [m.material]);
  return {
    controls: [
      slider("Mesh detail","网格细节",2,0,2,1,v => {
        models.forEach((m,i) => m.geometry = levels[i][Math.round(v)]);
        draw();
      }),
      slider("Wireframe","显示线框",0,0,1,1,v => {
        for (const m of surfaces) if ("wireframe" in m) m.wireframe = !!v;
        draw();
      }),
    ],
    dispose() {
      models.forEach((m,i) => {
        const [low,mid,original] = levels[i];
        m.geometry = original;
        low.dispose(); mid.dispose();
      });
    },
  };
}

export function cornellStudy(scene: T.Scene, box: T.Box3, draw: () => void) {
  const power = { value: 1 }, offset = { value: 0 };
  const surfaces = new Map<T.Mesh, T.Material | T.Material[]>();
  const room = new T.ShaderMaterial({
    uniforms: { power, offset },
    vertexShader: /* glsl */ `
      varying vec3 p, n;
      void main(){
        p = position;
        n = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 p, n;
      uniform float power, offset;

      // Project each rotated blocker toward the ceiling panel. Its apparent
      // penumbra widens with receiver distance. All dimensions are in the
      // imported mesh coordinates, shared by the walls and the two boxes.
      float visibility(vec3 lamp, vec2 center, vec2 axis, float height) {
        vec2 ray = lamp.xz - p.xz;
        float reach = clamp((height - p.y) / max(.01, lamp.y - p.y), 0., 1.);
        float t = clamp(dot(center - p.xz, ray) / max(.001, dot(ray,ray)), 0., reach);
        vec2 d = p.xz + t * ray - center;
        vec2 q = abs(vec2(dot(d,axis), dot(d,vec2(-axis.y,axis.x)))) - .3;
        float width = .012 + .31 * t;
        float open = smoothstep(-width, width, max(q.x,q.y));
        return mix(1., open, smoothstep(.0, .03, reach));
      }
      void main(){
        // The near box and the left wall share the same submesh.
        float left = step(.96,p.x);
        float right = step(.98,-p.x);
        vec3 wallRed = vec3(.73,.045,.026), wallGreen = vec3(.035,.47,.135);
        vec3 base = mix(mix(vec3(.82,.79,.73),wallRed,left),wallGreen,right);
        vec3 lamp = vec3(offset,1.99,.04);
        vec3 l = lamp - p;
        float falloff = 1. / (.38 + dot(l,l));
        float direct = max(0.,dot(n,l)) * l.y * falloff * falloff;
        float shadow = visibility(lamp, vec2(-.325,-.375), vec2(.957,.29), .6)
                     * visibility(lamp, vec2(.335,.29), vec2(.955,-.296), 1.2);
        float floorGap = mix(p.y,1.,step(.99,n.y));
        float wallGap = min(1.04 - p.z + abs(n.z), 1. - abs(p.x) + abs(n.x));
        float contact = .48 + .52 * smoothstep(-.012,.15,min(floorGap,wallGap));
        // Approximate diffuse color transfer using facing and distance to
        // each wall. This is a single raster pass, without ray accumulation.
        vec3 bounce = wallRed * (.42 + n.x * .35) / (1.35 - p.x)
                    + wallGreen * (.42 - n.x * .35) / (1.35 + p.x);
        vec3 light = vec3(1.,.91,.76) * (direct * shadow * 2.85 + .085) + bounce * .42;
        vec2 panel = abs(l.xz) - vec2(.29,.235);
        float emitter = step(.99,-n.y) * (1. - smoothstep(-.005,.005,max(panel.x,panel.y)));
        vec3 color = base * contact * (.022 + light * power);
        color += vec3(4.,3.65,3.1) * emitter * power;
        gl_FragColor = vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  scene.traverse(object => {
    if (object instanceof T.Mesh && object.parent?.parent?.name === "CornellBox-Mirror") {
      surfaces.set(object, object.material);
      object.material = room;
    }
  });
  return {
    controls: [
      slider("Ceiling light","顶灯强度",power.value,0,3,.02,v => {
        power.value = v; draw();
      }),
      slider("Light offset","顶灯横向位置",0,-.45,.45,.01,v => {
        offset.value = v * 1.5; draw();
      }),
    ],
    dispose() {
      surfaces.forEach((material, mesh) => mesh.material = material);
      room.dispose();
    },
  };
}
