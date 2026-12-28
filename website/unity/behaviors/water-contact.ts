import * as T from "three";
import { bindCanvasTap } from "../../ui/canvas-tap";
import { createWaterContactField, waterImpulses } from "../../water-impulses";
import { createWaterStroke, waterStrokeCapacity } from "../../ui/water-stroke";
import { meshFor } from "./source-runtime";
import { createPoolWaterAppearance } from "../pool-water";
import { installPoolStudy } from "../pool-interaction";
import { createPoolWaves, poolWaveField } from "../pool-waves";
import { slider, type UnityBehavior, type UnityBehaviorContext } from "./types";

// These two particle shaders receive a varying lifetime from Unity's emitter.
// Standalone material inspectors have one fixed mesh, so supply that phase here.
function standaloneRing(ctx: UnityBehaviorContext, surface: T.Mesh, material: T.RawShaderMaterial): UnityBehavior {
  // With no companion .mat selected, ShaderLab defaults all three to zero.
  // Supply a visible stroke; the inspector can still edit every native property.
  const { _RingRange, _RingWidth, _RingSmoothness } = material.uniforms;
  if (_RingRange.value === 0 && _RingWidth.value === 0 && _RingSmoothness.value === 0) {
    _RingRange.value = .7;
    _RingWidth.value = .025;
    _RingSmoothness.value = .025;
  }
  // Reflections alone nearly match the empty studio floor; retain the
  // transmitted water tint near normal incidence on the isolated color pass.
  if (material.uniforms._FresnelPower?.value === 0) material.uniforms._FresnelPower.value = 3;
  const center = { value: new T.Vector2(.5, .5) };
  const phase = { value: .32 };
  material.uniforms.contactCenter = center;
  material.uniforms.contactPhase = phase;
  const original = material.fragmentShader;
  const start = original.indexOf("void main()");
  const uvName = surface.name === "WaterRing" ? "vs_TEXCOORD0" : "vs_TEXCOORD1";
  const coordinates = new RegExp("\\b" + uvName + "\\b(?!\\.)", "g");
  const normalOnly = surface.name === "WaterRing";
  // The native particle is an alpha-blended overlay. Give the standalone
  // color study a water surface to refract instead of the studio checker.
  const timeInput = {value:0}, caustics={value:.92};
  const substrate = normalOnly ? undefined : new T.Mesh(surface.geometry, new T.ShaderMaterial({
    side:T.DoubleSide,
    uniforms:{clock:timeInput, center, phase, caustics, span:_RingRange, strength:material.uniforms._BumpScale,
      speedX:material.uniforms._WaveXSpeed, speedY:material.uniforms._WaveYSpeed},
    vertexShader:`varying vec2 coord;
      void main(){ coord=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 coord;
      uniform float clock, strength, speedX, speedY, phase, span, caustics;
      uniform vec2 center;
      float bands(vec2 x) {
        vec2 q=x+.78*sin(x.yx*1.32+clock*.78)+.22*cos(x*2.5-clock*.89);
        float line=sin(q.x)+cos(q.y)+.71*cos(q.x*.82+q.y*.91+clock*.68);
        return exp(-abs(line)*6.8);
      }
      void main(){
        vec2 p=coord+clock*vec2(speedX,speedY);
        float diagonal=dot(p,vec2(37.,58.)) + 2.05*sin(p.x*19.-p.y*8.) + 1.46*cos(p.y*20.+p.x*11.+clock*.45);
        float slope=cos(diagonal)+.45*cos(diagonal*1.67+6.*p.y);
        float sheen=smoothstep(.67,1.38,slope)*min(strength*.19,1.);
        vec2 q=coord-center;
        float r=length(q);
        float front=r-span*phase;
        float wave=exp(-abs(front)*9.)*cos(82.*front)*smoothstep(.0,.07,phase)*(1.-smoothstep(.4,1.,phase));
        vec2 samplePoint=coord+.016*wave*q/max(.001,r)+.004*strength*vec2(slope,sin(diagonal));
        float caustic=bands(samplePoint*21.)*.7+bands(samplePoint*34.+4.71)*.3;
        vec3 deep=vec3(.004,.043,.11), shallow=vec3(.016,.31,.32);
        float light=clamp(.03+.66*coord.y+.13*sin(coord.x*8.+coord.y*6.)+.052*strength*slope,0.,1.);
        vec3 base=mix(deep,shallow,light);
        base*=.79+.21*wave+.16*sin(dot(samplePoint,vec2(13.,7.)));
        base+=vec3(.072,.29,.27)*caustics*caustic*(.38+.62*light);
        gl_FragColor=vec4(base+vec3(.055,.11,.14)*sheen,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  }));
  if (substrate) {
    material.uniforms._FresnelPower.value = 1.18;
    substrate.name = "Water beneath ripple";
    substrate.layers.mask = surface.layers.mask;
    surface.add(substrate);
  }
  const body = original.slice(start)
    // The emitted particle supplies only XY here; keep the other two radius
    // coordinates neutral where the original shader takes a four-vector length.
    .replace(coordinates, "vec4(" + uvName + ".xy - contactCenter + .5, .5, .5)")
    .replace(/\b_RingRange\b/g, "crestRadius")
    .replace(/\b_RingSmoothness\b/g, "softness")
    .replace(/void main\(\)\s*\{/, `void main() {
      float radius = length(${uvName}.xy - contactCenter);
      float softness = max(fwidth(radius), _RingSmoothness * (1. + contactPhase * .6)) + .001;
      float spacing = (_RingWidth + 2. * softness + .022) * (1. + .2 * contactPhase);
      float outer = _RingRange * contactPhase;
      float midpoint = outer + .5 * (softness${normalOnly ? "" : " + _RingWidth"});
      // Evaluate only the nearest crest. Spacing exceeds the native band's support,
      // so the transition between crests occurs where both have zero coverage.
      float trail = clamp(floor((midpoint - radius) / spacing + .5), 0., 2.);
      float crestRadius = outer - trail * spacing;
      float energy = exp(-.72 * trail) * smoothstep(-.012, .016, crestRadius)
        * smoothstep(0., .06, contactPhase) * (1. - smoothstep(.16, .99, contactPhase));
    `)
    .replace(/return;\s*}\s*$/, `
      ${normalOnly ? "SV_Target0 *= energy;" : "SV_Target0.a *= energy;"}
      return;
    }`);
  material.fragmentShader = original.slice(0, start)
    + "uniform vec2 contactCenter;\nuniform float contactPhase;\n" + body;
  material.needsUpdate = true;
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let time = 0, lastHit = -.6;
  const release = bindCanvasTap(ctx.element, point => {
    ray.setFromCamera(ndc.set(point.x * 2 - 1, point.y * 2 - 1), ctx.camera);
    const uv = ray.intersectObject(surface, false)[0]?.uv;
    if (!uv) return;
    center.value.copy(uv);
    phase.value = .035;
    lastHit = time - phase.value * 2.2;
  });
  return {
    implemented: ["Water ring emitter"],
    controlsLabel: {zh:"水下光照",en:"Underwater light"},
    controls: substrate ? [slider("Pool caustics","池底焦散",caustics.value,0,2,.01,v=>caustics.value=v)] : [],
    interactionHint: { zh: "点按表面，从此处重新扩散波环", en: "Tap the surface to restart the ring here" },
    update(t) {
      time = t;
      timeInput.value=t;
      phase.value = T.MathUtils.euclideanModulo(t - lastHit, 2.2) / 2.2;
    },
    dispose() {
      release();
      substrate?.removeFromParent();
      substrate?.material.dispose();
      material.fragmentShader = original;
      delete material.uniforms.contactCenter;
      delete material.uniforms.contactPhase;
      material.needsUpdate = true;
    },
  };
}

export function installWaterContact(ctx: UnityBehaviorContext): UnityBehavior | null {
  const subjectName = ctx.sourcePath.split("/").pop()?.replace(/\.shader$/, "") ?? "";
  const surface = meshFor(ctx, "water") ?? meshFor(ctx, subjectName);
  const material = surface && (Array.isArray(surface.material) ? surface.material[0] : surface.material);
  if (!surface || !(material instanceof T.RawShaderMaterial)) return null;
  if (/^WaterRing2?$/.test(surface.name)) return standaloneRing(ctx, surface, material);
  if (!material.uniforms._NormalTex) return null;
  // The bare shader's default ring strength is zero; give a standalone study
  // a working initial value, as the authored pool .mat does.
  if (!ctx.manifest && material.uniforms._RingPower?.value === 0) material.uniforms._RingPower.value = 1.5;

  // The original water samples two scrolling normals before its GrabPass refraction
  // and reflection calculations. Apply the contact gradient at the unscrolled UV so
  // the waves stay attached to the surface as the user orbits.
  const interactivePool = ctx.manifest?.name === "Water_InteractionParticle";
  const appearance = ctx.scene.userData.waterShowcase ? createPoolWaterAppearance(material, ctx.scene, surface, ctx.textures, interactivePool) : undefined;
  const previousSurface = { renderOrder: surface.renderOrder, castShadow: surface.castShadow,
    transparent: material.transparent, blending: material.blending, depthWrite: material.depthWrite };
  const hadComposite = Object.prototype.hasOwnProperty.call(material.userData, "poolRefractionComposite");
  const previousComposite = material.userData.poolRefractionComposite;
  if (appearance) {
    // It is a late opaque composite, not an alpha-blended transparent mesh.
    // All basin/prop opaque draws must precede its paired color/depth capture.
    surface.renderOrder = Math.max(surface.renderOrder, 10000);
    surface.castShadow = false; // Transmitted light must not hit an opaque water shadow.
    material.transparent = false;
    material.blending = T.NoBlending;
    material.depthWrite = true;
    material.userData.poolRefractionComposite = true;
  }
  // Keep the separate normal-map lesson and standalone shaders on their original path.
  const pool = interactivePool && !!appearance;
  const waves = pool && (ctx.renderer.extensions.has("EXT_color_buffer_float") ||
    ctx.renderer.extensions.has("EXT_color_buffer_half_float"))
    ? createPoolWaves(ctx.renderer, material.uniforms.poolFoamRecovery) : undefined;
  if (pool && !waves) console.warn("Pool waves: float render targets unavailable, using analytic ripples.");
  const impulses = waves ? undefined : waterImpulses(waterStrokeCapacity);
  const clock = { value: 0 };
  const originalVertex = material.vertexShader;
  const originalFragment = material.fragmentShader;
  if (waves) Object.assign(material.uniforms, waves.uniforms);
  if (impulses) {
    material.uniforms.contactPoints = impulses.uniform;
    material.uniforms.contactStarts = impulses.starts;
    material.uniforms.contactBends = impulses.bends;
  }
  material.uniforms.contactTime = clock;
  material.vertexShader = originalVertex.replace(/void main\(\)\s*\{/, `out highp vec2 contactUV;
    void main() { contactUV = uv;`);
  const field = waves ? poolWaveField : createWaterContactField(waterStrokeCapacity, true);
  material.fragmentShader = (appearance?.fragment() ?? originalFragment)
    .replaceAll("texture(_NormalTex,", "sampleContactNormal(_NormalTex,")
    .replace(/void main\(\)\s*\{/, `
in highp vec2 contactUV;
uniform highp float contactTime;
${field}
vec3 contact;
vec4 sampleContactNormal(sampler2D normalMap, vec2 uv) {
  ${pool ? "uv += vs_TEXCOORD1.xy * (1. / pNoiseScale - 1.);" : ""}
  vec4 base = texture(normalMap, uv);
  ${appearance ? "" : "if (dot(contact.xy, contact.xy) < 1.e-10) return base;"}
  // Tilt the existing tangent-space normal so the pool tiles refract through the wave.
  vec2 xy = (vec2(base.r * base.a, base.g) * 2. - 1.) * ${appearance ? "poolNormalStrength" : "1."};
  ${pool ? "xy *= pFine;" : ""}
  float z = sqrt(max(.0001, 1. - dot(xy, xy)));
  vec3 normal = normalize(vec3(xy + .34 * contact.xy * z, z));
  return vec4(normal.xy * .5 + .5, base.b, 1.);
}
void main() { contact = contactField(contactUV, contactTime) * ${pool ? "pTouch * " : ""}${material.uniforms._RingPower ? "clamp(_RingPower, 0., 2.)" : "1."};`);
  const study = pool ? installPoolStudy(ctx.scene, surface, material, field) : undefined;
  material.userData.waterContacts = true;
  material.needsUpdate = true;

  // The first pool includes a stationary test quad in the ripple camera's layer.
  // Keep the animated emitter in that camera, but remove the permanent stamp in the gallery.
  const ringQuad = ctx.galleryPreview && ctx.manifest?.name === "Water_InteractionParticle"
    ? meshFor(ctx, "Quad") : undefined;
  const ringWasVisible = ringQuad?.visible ?? false;
  if (ringQuad) ringQuad.visible = false;

  const props = new Map<T.Object3D, { rest: number; radius: number; hit: number }>();
  const targets: T.Mesh[] = [];
  ctx.scene.traverseVisible(object => {
    if (!(object instanceof T.Mesh) || (object !== surface && !object.userData.unity?.mesh && !object.userData.waterPoolOccluder && !object.userData.waterPoolBankOccluder)) return;
    targets.push(object);
    if (object.name !== "Sphere" && object.name !== "Cube") return;
    const height = new T.Box3().setFromObject(object).getSize(new T.Vector3()).y;
    props.set(object, { rest: object.position.y, radius: height / 2, hit: -10 });
  });
  const ray = new T.Raycaster(), pointer = new T.Vector2(), center = new T.Vector3();
  const down = new T.Vector3(0, -1, 0);
  let strokeSlot = -1;
  let tip: { x: number; y: number } | undefined;
  const stroke = createWaterStroke((segment, replace) => {
    const { start, bend, end, amplitude } = segment;
    study?.hit(end.x, end.y, clock.value, amplitude);
    if (waves) {
      // Only inject the new piece. The height field already contains the rest of the stroke.
      const from = replace && tip ? tip : start;
      waves.add(end.x, end.y, amplitude, from.x, from.y);
      tip = end;
    } else if (impulses) {
      if (!replace || strokeSlot < 0) {
        strokeSlot = impulses.add(end.x, end.y, end.time, amplitude);
        impulses.starts.value[strokeSlot].set(start.x, start.y, start.time, 0);
      } else {
        impulses.uniform.value[strokeSlot].set(end.x, end.y, end.time, amplitude);
      }
      if (bend) impulses.bends.value[strokeSlot].set(bend.x, bend.y, bend.time, 1);
    }
    // Pointer capture can consume the input before bubble listeners. Request a draw
    // through the same event path as numeric controls, including while paused.
    ctx.element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  function hit(x: number, y: number) {
    ctx.scene.updateMatrixWorld();
    ctx.camera.updateMatrixWorld();
    ray.layers.mask = ctx.camera.layers.mask;
    ray.setFromCamera(pointer.set(x * 2 - 1, y * 2 - 1), ctx.camera);
    return ray.intersectObjects(targets, false)[0];
  }
  function waterPoint(event: PointerEvent) {
    const bounds = ctx.element.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (bounds.bottom - event.clientY) / bounds.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const closest = hit(x, y);
    return closest?.object === surface ? closest.uv : undefined;
  }
  const listeners = new AbortController();
  const capture = { capture: true, passive: false, signal: listeners.signal };
  let drawing: number | undefined;
  const blockedPointers = new Set<number>();
  function finish() {
    const id = drawing;
    drawing = undefined;
    stroke.break();
    strokeSlot = -1;
    if (id !== undefined && ctx.element.hasPointerCapture?.(id)) ctx.element.releasePointerCapture(id);
  }
  function stop(event: PointerEvent) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function downPointer(event: PointerEvent) {
    if (blockedPointers.size) {
      blockedPointers.add(event.pointerId);
      stop(event);
      return;
    }
    if (drawing !== undefined) {
      // OrbitControls never received the first press. A second contact cancels this
      // gesture, and all its remaining pointers wait for release before a fresh one.
      if (event.pointerId !== drawing || event.button !== 0) {
        blockedPointers.add(drawing);
        blockedPointers.add(event.pointerId);
        finish();
        stop(event);
      }
      return;
    }
    if (!event.isPrimary || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const point = waterPoint(event);
    // A gesture starting on empty space or a prop belongs to the camera/tap handler.
    if (!point) return;
    drawing = event.pointerId;
    stroke.begin(point, clock.value, event.timeStamp);
    try { ctx.element.setPointerCapture(event.pointerId); } catch { /* Window release still cancels an uncaptured drag. */ }
    stop(event);
  }
  function movePointer(event: PointerEvent) {
    if (blockedPointers.has(event.pointerId)) {
      if (!event.buttons) blockedPointers.delete(event.pointerId);
      stop(event);
      return;
    }
    if (event.pointerId !== drawing) return;
    if (event.buttons !== 1) {
      if (event.buttons) blockedPointers.add(event.pointerId);
      finish();
      stop(event);
      return;
    }
    const point = waterPoint(event);
    if (point) stroke.move(point, clock.value, event.timeStamp);
    else { stroke.break(); strokeSlot = -1; }
    // Even outside the water, this drag must not suddenly become an orbit gesture.
    stop(event);
  }
  function upPointer(event: PointerEvent) {
    if (blockedPointers.delete(event.pointerId)) { stop(event); return; }
    if (event.pointerId !== drawing) return;
    finish();
    stop(event);
  }
  function cancelAll() { blockedPointers.clear(); finish(); }
  ctx.element.addEventListener("pointerdown", downPointer, capture);
  ctx.element.addEventListener("pointermove", movePointer, capture);
  window.addEventListener("pointerup", upPointer, capture);
  window.addEventListener("pointercancel", upPointer, capture);
  ctx.element.addEventListener("lostpointercapture", event => {
    if ((event as PointerEvent).pointerId === drawing) finish();
  }, { signal: listeners.signal });
  window.addEventListener("blur", cancelAll, { signal: listeners.signal });
  const releaseTap = bindCanvasTap(ctx.element, point => {
    const closest = hit(point.x, point.y);
    if (!closest) return;
    const prop = props.get(closest.object);
    if (!prop) return;
    closest.object.getWorldPosition(center);
    center.y = surface.getWorldPosition(new T.Vector3()).y + 2 * prop.radius + 1;
    ray.set(center, down);
    const uv = ray.intersectObject(surface, false)[0]?.uv;
    prop.hit = clock.value;
    if (uv) {
      study?.hit(uv.x, uv.y, clock.value, 1.2, prop.radius * 1.15);
      waves?.add(uv.x, uv.y, 1.2);
      impulses?.add(uv.x, uv.y, clock.value, 1.2);
    }
  });
  function resetContacts() {
    study?.reset();
    waves?.reset();
    impulses?.clear();
    stroke.break();
    strokeSlot = -1;
    tip = undefined;
    for (const [object, prop] of props) {
      prop.hit = -10;
      object.position.y = prop.rest;
    }
    appearance?.update();
  }
  function release() { cancelAll(); listeners.abort(); releaseTap(); }
  return {
    implemented: ["Water contact ripples"],
    controls: study ? [...study.controls, ...appearance!.controls] : appearance?.controls,
    controlsLabel: appearance ? { zh: "水体质感", en: "Water appearance" } : undefined,
    interactionHint: props.size ? {
      zh: "按住水面滑动可连续拨动水波，点按球体或方块让它上下浮动",
      en: "Press and drag the water to draw ripples; tap a ball or block to make it bob",
    } : { zh: "点按或按住水面滑动，沿轨迹拨动水波", en: "Tap or drag on the water to draw ripples along your path" },
    reset: pool ? resetContacts : undefined,
    prepareRender(time, dirty, paused) {
      waves?.update(time, paused);
      study?.prepare(ctx.renderer,time);
      appearance?.prepareRender(ctx.renderer, ctx.camera, time, dirty, paused);
    },
    update(time) {
      if (time < clock.value) resetContacts();
      clock.value = time;
      for (const [object, prop] of props) {
        const age = time - prop.hit;
        const bob = age >= 0 && age < 1.3 ? -Math.sin(12 * age) * Math.exp(-3.6 * age) : 0;
        const parentScale = object.parent?.scale.y ?? 1;
        object.position.y = prop.rest + prop.radius * .75 * bob / (Math.abs(parentScale) || 1);
      }
      appearance?.update();
    },
    dispose() {
      release();
      if (ringQuad) ringQuad.visible = ringWasVisible;
      for (const [object, prop] of props) object.position.y = prop.rest;
      study?.dispose();
      material.vertexShader = originalVertex;
      material.fragmentShader = originalFragment;
      delete material.uniforms.contactTime;
      delete material.uniforms.contactPoints;
      delete material.uniforms.contactStarts;
      delete material.uniforms.contactBends;
      if (waves) {
        waves.dispose();
        for (const key of Object.keys(waves.uniforms)) delete material.uniforms[key];
      }
      delete material.userData.waterContacts;
      if (appearance) {
        surface.renderOrder = previousSurface.renderOrder;
        surface.castShadow = previousSurface.castShadow;
        material.transparent = previousSurface.transparent;
        material.blending = previousSurface.blending;
        material.depthWrite = previousSurface.depthWrite;
        if (hadComposite) material.userData.poolRefractionComposite = previousComposite;
        else delete material.userData.poolRefractionComposite;
        appearance.dispose();
      }
      material.needsUpdate = true;
    },
  };
}
