import { slider } from "./types";
import { seededRandom } from "../../seeded-random";
import * as THREE from "three";
import { bindUnityBuffer } from "../shaders-buffer";
import {
  numberValue,
  vectorValue,
  type SerializedBehavior,
  type UnityBehavior,
  type UnityBehaviorContext,
} from "./types";

// The source shaders project the buffer records directly, bypassing the
// InstancedMesh scale. Scale about the projected origin, keeping the actual
// buffer fetches, orbit simulation and Unity color conversion intact.
function shadeInstanceBuffer(material: THREE.ShaderMaterial, ring: boolean) {
  const vertex = material.vertexShader, fragment = material.fragmentShader;
  const scale = { value: 1 };
  material.uniforms.distributionScale = scale;
  material.vertexShader = vertex.replace(/void\s+main\s*\(\s*\)/, "void instanceVertex()") + `
    uniform highp float distributionScale;
    ${ring ? "" : "flat out highp vec3 cubeTint;"}
    void main() {
      instanceVertex();
      gl_Position = mix(hlslcc_mtx4x4unity_MatrixVP[3], gl_Position, distributionScale);
      ${ring ? "" : `
        // The source vertex shader has already fetched the fourth column of
        // the instance matrix into u_xlat4. Reuse the translation directly.
        float band = fract(dot(u_xlat4.xyz,vec3(.42,1.,-.18)) * .018);
        vec3 tint = mix(vec3(.12,.21,.56),vec3(.23,.93,.9),band);
        tint = mix(tint,vec3(1.,.62,.2),step(.87,band));
        // Shade the shell from the instance center. The native buffer pass
        // only consumes positions, including in the reflected view.
        float light = .76 + dot(normalize(u_xlat4.xyz),vec3(-.18,.32,-.16));
        cubeTint = tint * light * (.7 + .32 * fract(float(gl_InstanceID) * .618034));
      `}
    }`;
  if (!ring) {
    material.fragmentShader = `
      precision highp float;
      flat in highp vec3 cubeTint;
      uniform vec4 _Color;
      layout(location = 0) out vec4 SV_Target0;
      void main() {
        SV_Target0 = vec4(_Color.rgb * cubeTint, _Color.a);
      }`;
  }
  material.needsUpdate = true;
  return { scale, dispose() {
    material.vertexShader = vertex;
    material.fragmentShader = fragment;
    delete material.uniforms.distributionScale;
    material.needsUpdate = true;
  } };
}

export function releaseObject(object: THREE.Object3D) {
  object.removeFromParent();
  object.traverse((node) => {
    const drawable = node as THREE.Mesh;
    if (drawable.geometry) drawable.geometry.dispose();
    if (drawable.material)
      for (const m of Array.isArray(drawable.material)
        ? drawable.material
        : [drawable.material])
        m.dispose();
    if ((drawable as THREE.InstancedMesh).isInstancedMesh)
      (drawable as THREE.InstancedMesh).dispose();
  });
}

export function installInstances(
  ctx: UnityBehaviorContext,
  name: string,
  data: SerializedBehavior,
): UnityBehavior | null {
  const variant =
    [
      "GpuInstanceExample",
      "GpuInstanceExample2",
      "GpuInstanceExample3",
      "GpuInstanceExample4",
    ].indexOf(name) + 1;
  if (!variant) return null;
  const count = numberValue(
    data,
    "instanceCount",
    numberValue(data, "count", 1000),
  );
  const random = seededRandom(0x7d05),
    transform = new THREE.Object3D(),
    rgb = new THREE.Color();
  const asset = vectorValue(data, "instanceMaterial");
  const native = ctx.materials?.get(String(asset.guid) + "_" + asset.fileID) as
    THREE.ShaderMaterial | undefined;
  const bufferName =
    variant === 1
      ? "positionBuffer"
      : variant === 4
        ? "localToWorldBuffer"
        : "";
  const useNative =
    !!bufferName && !!native?.uniforms?.["atlasData" + bufferName];
  const gallery = ctx.galleryPreview && variant !== 2;
  const shading = gallery && useNative && native ? shadeInstanceBuffer(native, variant === 1) : undefined;
  const material = useNative
    ? native!
    : gallery
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .32 })
    : variant === 1
      ? new THREE.MeshLambertMaterial()
      : new THREE.MeshBasicMaterial();
  const records = useNative
    ? new Float32Array(count * (variant === 1 ? 4 : 16))
    : null;
  const unityMatrix = new THREE.Matrix4(),
    mirror = new THREE.Matrix4().makeScale(1, 1, -1);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    material,
    count,
  );
  mesh.name = "Unity " + name;
  // Keep distant cubes legible at card resolution without changing their
  // centers, density, or per-instance angular velocity.
  const tints = gallery && !(useNative && variant === 4)
    ? new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3) : null;
  if (tints) mesh.geometry.setAttribute("color", tints);
  if (gallery) {
    const size = variant === 1 ? 3.4 : variant === 3 ? 1.58 : 1.82;
    mesh.geometry.scale(size, size, size);
  }
  const cold = new THREE.Color(variant === 3 ? 0x2152ac : 0x1740a0);
  const light = new THREE.Color(variant === 3 ? 0x7ee8ff : 0x53f1dc);
  const gold = new THREE.Color(0xffad49);
  const orbitSize = new Float32Array(variant === 1 ? count : 0);
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    if (variant <= 2) {
      const distance = variant === 1 ? 20 + random() * 80 : 1 + random() * 9;
      transform.position.set(
        Math.sin(a) * distance,
        random() * 4 - 2,
        -Math.cos(a) * distance,
      );
      if (variant === 1) {
        orbitSize[i] = 0.05 + random() * 0.2;
        transform.scale.setScalar(orbitSize[i]);
      } else mesh.setColorAt(i, rgb.setRGB(random(), random(), random()));
    } else {
      const y = random() * 2 - 1,
        xz = Math.sqrt(1 - y * y);
      transform.position
        .set(xz * Math.cos(a), y, -xz * Math.sin(a))
        .multiplyScalar(variant === 3 ? 30 : numberValue(data, "radius", 100));
    }
    if (tints) {
      const p = transform.position;
      // Radial bands mark the orbital lanes. On each shell, oblique bands
      // wrap from the near side to the far side and reveal curvature.
      const lane = variant === 1 ? (p.x * p.x + p.z * p.z) * .00036 :
        (p.y + .42 * p.x + .18 * p.z) * (variant === 3 ? .045 : .018);
      const phase = lane - Math.floor(lane);
      rgb.copy(cold).lerp(light, phase);
      if (phase > .87) rgb.copy(gold);
      if (useNative) rgb.convertLinearToSRGB();
      const brightness = .68 + (i * .618034 % 1) * .42;
      rgb.multiplyScalar(brightness);
      tints.setXYZ(i, rgb.r, rgb.g, rgb.b);
    }
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    if (records) {
      if (variant === 1)
        records.set(
          [
            transform.position.x,
            transform.position.y,
            -transform.position.z,
            orbitSize[i],
          ],
          i * 4,
        );
      else
        records.set(
          unityMatrix.copy(mirror).multiply(transform.matrix).multiply(mirror)
            .elements,
          i * 16,
        );
    }
  }
  const elapsed = { value: 0 };
  if (records && native)
    bindUnityBuffer(native, bufferName, records, variant === 1 ? 4 : 16);
  if (variant === 1 && !useNative) {
    mesh.geometry.setAttribute(
      "orbitSize",
      new THREE.InstancedBufferAttribute(orbitSize, 1),
    );
    material.onBeforeCompile = (shader) => {
      shader.uniforms.orbitTime = elapsed;
      shader.vertexShader =
        "attribute float orbitSize; uniform float orbitTime;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
        vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
        float a=orbitSize*orbitSize*orbitTime*.025;
        vec2 center=instanceMatrix[3].xz;
        mvPosition.xz+=mat2(cos(a),sin(a),-sin(a),cos(a))*center-center;
        mvPosition=modelViewMatrix*mvPosition; gl_Position=projectionMatrix*mvPosition;`,
        );
    };
    mesh.frustumCulled = false;
  }
  ctx.scene.add(mesh);
  return {
    implemented: [data.script],
    controls: [
      slider("Instance count","实例数量",count,1,count,1,v=>{mesh.count=Math.round(v);}),
      slider("Distribution scale","分布尺度",1,.3,1.5,.01,v=>{
        mesh.scale.setScalar(v);
        if (shading) shading.scale.value = v;
      }),
    ],
    timeDependent: variant === 1,
    update(time) {
      elapsed.value = time;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      shading?.dispose();
      if (!useNative) material.dispose();
    },
  };
}

type XYZ = { x: number; y: number; z: number };
const unityVector = (p: XYZ) => new THREE.Vector3(p.x, p.y, -p.z);
function instancePoints(points: THREE.Vector3[], colors?: THREE.Color[]) {
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.5, 12, 8),
    new THREE.MeshLambertMaterial(),
    points.length,
  );
  const matrix = new THREE.Matrix4();
  points.forEach((v, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(v.x, v.y, v.z));
    if (colors) mesh.setColorAt(i, colors[i]);
  });
  return mesh;
}

export function installGraphics(
  ctx: UnityBehaviorContext,
  name: string,
  data: SerializedBehavior,
): UnityBehavior | null {
  if (
    !["Rasterize", "TriangleLerp", "RandomTriangle", "DrawGraph"].includes(name)
  )
    return null;
  // ExecuteAlways created these exact points and the triangle before Unity exported the scene.
  if (name === "RandomTriangle" && ctx.scene.getObjectByName("point_0")) {
    if (!ctx.galleryPreview) return { implemented: [data.script], dispose() {} };
    const target = ctx.scene.getObjectByName(data.node);
    const face = new THREE.MeshStandardMaterial({ color: 0x527190, roughness: .85, side: THREE.DoubleSide });
    const dot = new THREE.MeshBasicMaterial({ color: 0xffd787 });
    const samples = (data.values.triangle as XYZ[]).map(unityVector);
    const shape = new THREE.BufferGeometry().setFromPoints(samples);
    shape.computeVertexNormals();
    const triangle = new THREE.Mesh(shape, face);
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    target?.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      originals.set(node, node.material);
      node.material = /point_/i.test(node.parent?.name ?? "") ? dot : face;
    });
    target?.add(triangle);
    return { implemented: [data.script], dispose() {
      triangle.removeFromParent(); shape.dispose();
      for (const [mesh, original] of originals) mesh.material = original;
      face.dispose(); dot.dispose();
    } };
  }
  const root = new THREE.Group();
  if (name === "Rasterize" || name === "TriangleLerp") {
    // The source treats any zero edge cross-product as inside, including the extended edge lines.
    const pixels = new Uint8Array(100 * 100 * 4).fill(255);
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 100; x++) {
        const a = 1 - y / 50,
          b = (1 - a - (x - 50) / 50) / 2,
          c = 1 - a - b;
        const e0 = 50 * (50 - x - y),
          e1 = 100 * (y - 50),
          e2 = 50 * (x - 50 - y);
        if (e0 === 0 || e1 === 0 || e2 === 0 || (e0 < 0 && e1 < 0 && e2 < 0)) {
          const o = (y * 100 + x) * 4;
          const color = name === "Rasterize" ? [1, 0, 0] : [a, b, c];
          for (let j = 0; j < 3; j++)
            pixels[o + j] = Math.round(
              THREE.MathUtils.clamp(color[j], 0, 1) * 255,
            );
        }
      }
    const tex = new THREE.DataTexture(pixels, 100, 100);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 100),
      new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }),
    );
    mesh.position.set(49.5, 49.5, 0);
    root.add(mesh);
    root.userData.ownedTexture = tex;
  } else if (name === "RandomTriangle") {
    const points = (data.values.triangle as XYZ[]).map(unityVector);
    if (points.length !== 3) return null;
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    geo.computeVertexNormals();
    root.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
      ),
    );
    const random = seededRandom(numberValue(data, "randSeed", 0)),
      samples: THREE.Vector3[] = [],
      colors: THREE.Color[] = [];
    for (let i = 0; i < numberValue(data, "randCount", 100); i++) {
      const a = random(),
        b = random() * (1 - a);
      samples.push(
        points[0]
          .clone()
          .multiplyScalar(a)
          .addScaledVector(points[1], b)
          .addScaledVector(points[2], 1 - a - b),
      );
      colors.push(
        new THREE.Color().setHSL(random(), random(), 0.25 + random() * 0.5),
      );
    }
    root.add(instancePoints(samples, colors));
  } else {
    const points: THREE.Vector3[] = [];
    const line = (data.values.line as XYZ[]).map(unityVector);
    for (let i = 0; i < 100; i++)
      points.push(line[0].clone().lerp(line[1], i / 100));
    for (const shape of ["circle", "ellipse"]) {
      const center = unityVector(vectorValue(data, shape + "Center") as XYZ);
      const rx = numberValue(
        data,
        shape === "circle" ? "circleRadius" : "ellipseRadius1",
        50,
      );
      const ry =
        shape === "circle" ? rx : numberValue(data, "ellipseRadius2", 40);
      // DrawGraph feeds 0..360 directly to Mathf.Cos/Sin (radians).
      for (let theta = 0; theta <= 360; theta++)
        points.push(
          new THREE.Vector3(
            center.x + rx * Math.cos(theta),
            center.y + ry * Math.sin(theta),
            0,
          ),
        );
    }
    const radius = numberValue(data, "spiralRadius", 2);
    for (let t = 0; t <= numberValue(data, "spiralLength", 50); t += 0.6)
      points.push(
        new THREE.Vector3(
          radius * Math.cos(t),
          radius * Math.sin(t),
          -radius * t,
        ),
      );
    root.add(instancePoints(points));
  }
  const owner = ctx.scene.getObjectByName(data.node) || ctx.scene;
  root.name = "Unity " + name;
  owner.add(root);
  return {
    implemented: [data.script],
    dispose() {
      root.userData.ownedTexture?.dispose();
      releaseObject(root);
    },
  };
}
