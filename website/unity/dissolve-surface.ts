import * as T from "three";
import type { Edit } from "./material-inputs";

// The point, noise and ramp are shared by the cut, hull and released embers.
// The ramp remains replaceable. Its red channel describes the hot shoulder,
// green the white core. Color controls are in the Unity project's display space.
export const emberPalette = /* glsl */ `
  uniform highp vec3 hotColor, coalColor;
  uniform highp float burnGlow;
  highp vec3 burnColor(highp vec3 ramp) {
    return mix(coalColor,hotColor,ramp.g) * ramp.r
      + burnGlow * (ramp.g + .14*ramp.b) * hotColor;
  }
`;

export function dissolveSurface(mat:T.ShaderMaterial) {
  const base = "u_xlat1.xyz = texture(_MainTex, vs_TEXCOORD0.xy).xyz;";
  const boundary = "u_xlat0.xyz = u_xlat0.xxx * u_xlat1.xyz + u_xlat4.xyz;";
  if (!mat.fragmentShader.includes(base) || !mat.fragmentShader.includes(boundary))
    throw new Error("Point dissolve surface pass has changed");
  const u = mat.uniforms;
  u.quinnCel = {value:false};
  const hot = new T.Vector3(1,.91,.56), coal = new T.Vector3(1,.26,.065);
  u.hotColor = {value:hot};
  u.coalColor = {value:coal};
  u.burnGlow = {value:1.05};
  u.emberTravel = {value:1};
  u.emberAmount = {value:.64};
  function tint(key:string,color:T.Vector3) {
    return ["r","g","b"].map((c,i):Edit => ({
      label:key+"."+c, value:color.getComponent(i), min:0, max:1, step:.001,
      set(v) { this.value=v; color.setComponent(i,v); },
    }));
  }
  function slider(label:string,uniform:T.IUniform<number>,max:number):Edit {
    return {label,value:uniform.value,min:0,max,step:.01,set(v){ this.value=uniform.value=v; }};
  }
  mat.userData.studyFields = [
    ...tint("_EdgeFirstColor",hot), ...tint("_EdgeSecondColor",coal),
    slider("_EdgeGlow",u.burnGlow,3), slider("_EmberTravel",u.emberTravel,2),
    slider("_EmberAmount",u.emberAmount,1),
  ];
  // Preserve the source threshold test, including the pure-noise endpoint.
  mat.fragmentShader = mat.fragmentShader
    .replace("void main()", emberPalette + "\nuniform bool quinnCel;\nvoid main()")
    .replace("u_xlat0.x / _MaxDistance", "u_xlat0.x / max(.0001,_MaxDistance)")
    .replace("u_xlat0.x / _EdgeLength", "u_xlat0.x / max(.0001,_EdgeLength)")
    .replace(base, base + `
      if (quinnCel) {
        float light = u_xlat4.x;
        float aa = max(.015, .5 * fwidth(light));
        u_xlat4.x = .38 + .28 * smoothstep(.54-aa, .54+aa, light)
                        + .29 * smoothstep(.80-aa, .80+aa, light);
        u_xlat8 = .64 * smoothstep(.42, .55, u_xlat8);
      }`)
    .replace(boundary, `
      float band = u_xlat0.x;
      float crust = .28 + .72*smoothstep(.66,1.,band);
      vec3 view = normalize(_WorldSpaceCameraPos.xyz - vs_TEXCOORD3.xyz);
      float rim = pow(1. - abs(dot(view, u_xlat2.xyz)),3.);
      u_xlat16_3.xyz += rim * vec3(.075,.18,.28);
      vec3 glow = burnColor(u_xlat4.xyz);
      u_xlat0.xyz = mix(glow, u_xlat16_3.xyz*crust, smoothstep(.36,1.,band));`);
}

/** A tap sets the same three local coordinates as the inspector. Dragging,
 * orbit gestures and additional touches must never move the burn origin. */
export function pickDissolveOrigin(canvas:HTMLCanvasElement, camera:T.Camera, root:T.Object3D,
  surface:T.Material, apply:(position:T.Vector3)=>void) {
  const events = new AbortController();
  const options = {capture:true, signal:events.signal};
  const ray = new T.Raycaster(), down = new T.Vector2();
  let pointer = -1;
  // The canvas rotation handler consumes primary mouse events in capture.
  // Observe them one level earlier, without interfering with OrbitControls.
  const host = canvas.parentElement!;
  host.addEventListener("pointerdown", e => {
    pointer = e.target===canvas && e.isPrimary && e.button === 0 && !e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey ? e.pointerId : -1;
    down.set(e.clientX,e.clientY);
  }, options);
  const moved = (e:PointerEvent) => Math.hypot(down.x-e.clientX,down.y-e.clientY) > 4;
  host.addEventListener("pointermove", e => {
    if (e.pointerId===pointer && moved(e)) pointer=-1;
  }, options);
  host.addEventListener("pointercancel", () => { pointer=-1; }, options);
  host.addEventListener("pointerup", e => {
    if (e.pointerId!==pointer) return;
    pointer=-1;
    if (e.target!==canvas || moved(e)) return;
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,
      1-2*(e.clientY-rect.top)/rect.height),camera);
    const hit=ray.intersectObject(root,true).find(({object}) => object instanceof T.Mesh && object.material===surface);
    if (hit) apply(hit.object.worldToLocal(hit.point).multiply(new T.Vector3(1,1,-1)));
  }, options);
  return () => events.abort();
}
