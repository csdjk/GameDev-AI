import {
  MeshBasicNodeMaterial,
  LineBasicNodeMaterial,
  type Node,
} from "three/webgpu";
import {
  attribute,
  cameraProjectionMatrix,
  dot,
  float,
  fwidth,
  mix,
  modelViewMatrix,
  normalView,
  positionLocal,
  positionView,
  positionViewDirection,
  screenSize,
  smoothstep,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type {
  ParticleInputs,
  ParticleLayers,
} from "../../skills/mesh-particles/src/index";

// WebGPU has no variable-size point primitive. Each instance uses the original
// projected point diameter and radial falloff on a camera-facing quad.
export function nodeParticles({
  T,
  uniforms,
  samples,
}: ParticleInputs): ParticleLayers {
  const time = uniform(0),
    life = uniform(1.8),
    spread = uniform(0.8),
    release = uniform(0.46);
  const color = uniform(uniforms.uColor.value);
  function released(p: Node<"vec3">) {
    const height = p.y.div(2.4);
    return smoothstep(height.sub(0.13), height.add(0.13), release);
  }
  const transparent = { transparent: true, depthWrite: false };
  const surfaceMaterial = new MeshBasicNodeMaterial(transparent);
  const amount = varying(released(positionLocal));
  const rim = dot(normalView, positionViewDirection)
    .abs()
    .oneMinus()
    .max(0)
    .pow(2.3);
  const st = uv().mul(vec2(48, 18));
  const edge = st.fract().sub(0.5).abs().div(fwidth(st).max(0.001));
  const wire = smoothstep(0.16, 1.1, edge.x.min(edge.y)).oneMinus();
  const wave = positionView.y.mul(-8).add(time.mul(2)).cos().mul(0.5).add(0.5);
  const diffuse = dot(normalView, vec3(-0.48, 0.62, 0.59).normalize())
    .max(0)
    .mul(0.69)
    .add(0.19);
  const solid = mix(color, vec3(0.67, 0.84, 0.9), 0.49).mul(diffuse);
  const coat = color.mul(
    rim.mul(0.84).add(wire.mul(0.17)).add(wave.pow(12).mul(0.18)),
  );
  surfaceMaterial.fragmentNode = vec4(
    solid.add(coat).add(color.mul(3.5).mul(amount).mul(amount.oneMinus())),
    mix(0.98, 0.07, amount),
  );

  const seed = attribute("aSeed", "float"),
    origin = attribute("aBirth", "vec3");
  const normal = attribute("aNormal", "vec3");
  const phase = time.div(life).add(seed).fract(),
    age = phase.mul(life),
    birth = time.sub(age);
  const direction = normal
    .add(vec3(seed.mul(29).sin().mul(0.15), 0.3, seed.mul(17).cos().mul(0.15)))
    .normalize();
  const wind = vec3(
    birth.add(seed.mul(12)).sin().mul(0.24),
    0.2,
    birth.mul(0.7).add(seed.mul(9)).cos().mul(0.24),
  );
  const scatter = seed.mul(213.07).fract();
  const distance = spread
    .mul(released(origin).mul(1.33).add(0.04))
    .mul(scatter.mul(scatter).mul(1.06).add(0.13));
  function drift(t: Node<"float">) {
    return origin.add(
      direction
        .mul(t)
        .mul(0.32)
        .add(wind.mul(t).mul(t).mul(0.24))
        .mul(distance),
    );
  }
  const glow = { ...transparent, blending: T.AdditiveBlending };
  const trailMat = new LineBasicNodeMaterial(glow);
  const lag = positionLocal.x;
  const lagged = age.sub(lag.mul(life.mul(0.18).min(0.24))).max(0);
  trailMat.vertexNode = cameraProjectionMatrix.mul(
    modelViewMatrix.mul(vec4(drift(lagged), 1)),
  );
  const tail = lag
    .mul(0.9)
    .oneMinus()
    .mul(smoothstep(0, 0.12, phase))
    .mul(smoothstep(0.5, 1, phase).oneMinus())
    .mul(0.42);
  trailMat.fragmentNode = vec4(color, varying(tail));

  const plane = new T.PlaneGeometry(1, 1);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(plane.index);
  geo.setAttribute("position", plane.attributes.position);
  geo.setAttribute("uv", plane.attributes.uv);
  const positions = new T.InstancedBufferAttribute(samples.points, 3);
  const directions = new T.InstancedBufferAttribute(samples.normals, 3);
  geo.setAttribute("aBirth", positions);
  geo.setAttribute("aNormal", directions);
  geo.setAttribute("aSeed", new T.InstancedBufferAttribute(samples.seeds, 1));
  geo.instanceCount = 4200;
  const material = new MeshBasicNodeMaterial(glow);
  const spark = seed
    .mul(127)
    .fract()
    .pow(7)
    .mul(time.mul(4).add(seed.mul(813)).sin().mul(0.36).add(0.64));
  const view = modelViewMatrix.mul(vec4(drift(age), 1));
  const clip = cameraProjectionMatrix.mul(view);
  const size = spark
    .mul(5.5)
    .add(2.3)
    .mul(screenSize.y.mul(0.009).max(3.2))
    .div(view.z.negate().max(0.5))
    .clamp(1.5, 14);
  material.vertexNode = clip.add(
    vec4(positionLocal.xy.mul(size).mul(2).div(screenSize).mul(clip.w), 0, 0),
  );
  const fade = smoothstep(0, 0.08, phase)
    .mul(smoothstep(0.45, 1, phase).oneMinus())
    .mul(released(origin).mul(0.76).add(0.39));
  const d = uv().sub(0.5).length().mul(2);
  const alpha = d
    .mul(d)
    .mul(-3.8)
    .exp()
    .mul(smoothstep(0.7, 1, d).oneMinus())
    .mul(varying(fade));
  material.fragmentNode = vec4(
    mix(color.mul(1.85), vec3(3.1, 3.45, 3.85), varying(spark)),
    alpha.lessThan(0.005).select(float(0), alpha),
  );
  const particles = new T.Mesh(geo, material);
  particles.userData.previewFraming = false;
  return {
    surfaceMaterial,
    trailMat,
    particles,
    positions,
    directions,
    setCount(n) {
      geo.instanceCount = n;
    },
    sync() {
      time.value = uniforms.uTime.value;
      release.value = uniforms.uRelease.value;
      life.value = uniforms.uLife.value;
      spread.value = uniforms.uSpread.value;
    },
  };
}
