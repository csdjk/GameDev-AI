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
        outgoingLight+=window*mix(vec3(1.),diffuseColor.rgb,metalnessFactor)*1.88/(1.+blur*3.);
        #include <opaque_fragment>`);
    }
  };
}
