import type * as T from "three";

/** Both specimens retain the real environment and standard PBR lighting. */
export function sampleFinish(material:T.MeshStandardMaterial, kind:"pbr"|"cubeblur") {
  material.customProgramCacheKey = () => "urp-specimen-" + kind;
  material.onBeforeCompile = shader => {
    if (kind === "pbr") {
      shader.vertexShader = "varying float latitude;\n" + shader.vertexShader.replace(
        "#include <uv_vertex>", "#include <uv_vertex>\nlatitude=uv.y;");
      shader.fragmentShader = "varying float latitude;\n" + shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          float row = clamp((latitude-.5)*6.+1.5,0.,2.999);
          float joint = abs(abs(latitude-.5)-1./12.);
          float groove = 1.-smoothstep(.002,.004+fwidth(latitude),joint);
          diffuseColor.rgb*=1.-.79*groove;
          roughnessFactor = clamp(roughnessFactor + (1.-floor(row))*.31,.025,1.);`);
    } else {
      // Project a window onto the reflection direction. Its penumbra grows
      // with the same roughness that sets the environment mip level.
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
        vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec2 pane=ray.xy/max(.1,ray.z)+vec2(.38,-.28);
        float blur=.011+roughnessFactor*roughnessFactor*.71;
        vec2 frame=1.-smoothstep(vec2(.61,.81)-blur,vec2(.61,.81)+blur,abs(pane));
        vec2 bars=1.-smoothstep(vec2(.065-blur),vec2(.065+blur),abs(pane));
        float mullion=max(bars.x,bars.y)*(.12/(.12+blur));
        float window=frame.x*frame.y*(1.-mullion)*smoothstep(.05,.45,ray.z);
        // A narrow strip opposite the broad window resolves the soft edge
        // of a reflection even on a concave model.
        vec2 strip=abs(ray.zy/max(.1,-ray.x)-vec2(.07,.15));
        vec2 soft=1.-smoothstep(vec2(.082,.76)-blur,vec2(.082,.76)+blur,strip);
        float side=soft.x*soft.y*smoothstep(.15,.48,-ray.x)/ (1.+5.*blur);
        vec3 lights=vec3(1.88,1.77,1.58)*window/(1.+blur*3.)+vec3(.41,1.13,2.52)*side;
        outgoingLight+=lights*mix(vec3(1.),diffuseColor.rgb,metalnessFactor);
        #include <opaque_fragment>`);
    }
  };
}
