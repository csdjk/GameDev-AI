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
  const color = uniform(uniforms.uColor.value), pull = uniform(uniforms.uPull.value);
  function released(p: Node<"vec3">) {
    const height = p.y.div(2.4)
      .add(p.x.mul(6.1).add(p.y.mul(3.2)).sin().mul(.068))
      .add(p.z.mul(9).sub(p.x.mul(13.2)).sin().mul(.039));
    return smoothstep(height.sub(.092), height.add(.092), release);
  }
  const transparent = { transparent: true, depthWrite: false };
  const surfaceMaterial = new MeshBasicNodeMaterial(transparent);
  const amount = varying(released(positionLocal));
  const rim = dot(normalView, positionViewDirection)
    .abs()
    .oneMinus()
    .max(0)
    .pow(2.3);
  const st = uv().mul(vec2(67, 36));
  const edge = st.fract().sub(0.5).abs().div(fwidth(st).max(0.001));
  const wire = smoothstep(0.16, 1.1, edge.x.min(edge.y)).oneMinus();
  const wave = positionView.y.mul(-8).add(time.mul(2)).cos().mul(0.5).add(0.5);
  const diffuse = dot(normalView, vec3(-0.48, 0.62, 0.59).normalize())
    .max(0)
    .mul(.78)
    .add(.12);
  const solid = mix(color, vec3(.048, .065, .21), .86).mul(diffuse);
  const coat = color.mul(
    rim.mul(1.24).add(wire.mul(.115)).add(wave.pow(24).mul(.14)),
  );
  const front = amount.mul(amount.oneMinus()).mul(4);
  const heat = mix(color.mul(1.73), vec3(2.63, .64, .148), amount);
  surfaceMaterial.fragmentNode = vec4(
    solid.add(coat).add(heat.mul(front).mul(front)).add(vec3(1.22, .72, .31).mul(front.pow(17))),
    mix(.994, .022, amount.mul(amount)),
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
  const charge = released(origin);
  const distance = spread
    .mul(charge.mul(1.32).add(.036))
    .mul(scatter.mul(scatter).mul(1.16).add(.122));
  const side = seed.lessThan(.5).select(float(-1), float(1));
  const hue = varying(seed.mul(47.1).fract());
  const cool = mix(color.mul(1.7), vec3(.29, .085, 1.71), smoothstep(.49, .82, hue));
  const spectrum = mix(cool, vec3(2.94, .76, .093), smoothstep(.857, .944, hue));
  function drift(t: Node<"float">) {
    const a = origin.y.mul(5.89).add(seed.mul(.77)).add(t.mul(1.93)).add(birth.mul(1.61)).add(origin.z.mul(.83));
    const orbit = vec3(
      a.cos().mul(.39).add(.61).mul(side),
      a.sin().mul(.36).add(.29),
      a.sin().mul(side).mul(.67),
    );
    const travel = direction.mul(t).mul(.24).add(wind.mul(t).mul(t).mul(.12))
      .add(orbit.mul(t.mul(-1.37).exp().oneMinus()).mul(.84));
    const turn = seed.mul(19).add(t.mul(3.62)).add(birth.mul(1.1));
    const band = smoothstep(0, .25, origin.y.div(2.4).sub(release).abs()).oneMinus();
    const wake = smoothstep(.14, .72, t).mul(smoothstep(.62, .8, scatter)).mul(band);
    const arc = vec3(turn.cos().mul(1.17), turn.mul(2).sin().mul(.215).add(.032), turn.sin().mul(.72));
    const q = mix(origin.add(travel.mul(distance)), origin.add(arc.mul(spread).mul(1.39)), wake);
    const aim = vec3(pull.xy, .19).sub(q);
    return q.add(aim.mul(pull.w).mul(charge).mul(smoothstep(0, .84, t)).mul(scatter.mul(.55).add(.33)));
  }
  const glow = { ...transparent, blending: T.AdditiveBlending };
  const trailMat = new LineBasicNodeMaterial(glow);
  const lag = positionLocal.x;
  const lagged = age.sub(lag.mul(life.mul(.18).min(.28))).max(0);
  trailMat.vertexNode = cameraProjectionMatrix.mul(
    modelViewMatrix.mul(vec4(drift(lagged), 1)),
  );
  const tail = lag
    .mul(0.9)
    .oneMinus()
    .mul(smoothstep(0, 0.12, phase))
    .mul(smoothstep(0.5, 1, phase).oneMinus())
    .mul(charge.mul(.49).add(.09));
  trailMat.fragmentNode = vec4(spectrum, varying(tail));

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
    .pow(4)
    .mul(time.mul(4).add(seed.mul(813)).sin().mul(0.36).add(0.64));
  const view = modelViewMatrix.mul(vec4(drift(age), 1));
  const clip = cameraProjectionMatrix.mul(view);
  const size = spark
    .mul(11.8)
    .add(3.22)
    .mul(screenSize.y.mul(.008).max(3.2))
    .div(view.z.negate().max(0.5))
    .clamp(1.5, 23);
  material.vertexNode = clip.add(
    vec4(positionLocal.xy.mul(size).mul(2).div(screenSize).mul(clip.w), 0, 0),
  );
  const fade = smoothstep(0, 0.08, phase)
    .mul(smoothstep(0.45, 1, phase).oneMinus())
    .mul(charge.mul(.88).add(.08));
  const d = uv().sub(0.5).length().mul(2);
  const square = d.mul(d);
  const alpha = square.mul(-9.1).exp().add(square.mul(-2.6).exp().mul(.22))
    .mul(smoothstep(.71, 1, d).oneMinus())
    .mul(varying(fade));
  material.fragmentNode = vec4(
    spectrum.add(varying(spark).mul(.35))
      .add(vec3(1.36, 1.22, 1.07).mul(varying(spark)).mul(square.mul(-38).exp())),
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
