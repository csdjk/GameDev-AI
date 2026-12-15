// Filter each thread family independently when one axis recedes into a fold.
export const textileGLSL = /* glsl */ `
  uniform float weaveScale, fiberRoughness, clothSheen;
  vec3 fabricLight(vec3 dye, vec2 uv, vec3 N, vec3 T, vec3 V, vec3 L, float angle, float gloss, float folds) {
    vec3 B = normalize(cross(N,T));
    vec2 threads = uv * vec2(128.,112.) * weaveScale;
    vec2 visibility = 1. - smoothstep(.18,.6,fwidth(threads));
    vec2 waves = cos(threads * 6.2831853) * visibility;
    float over = sin(threads.x*3.14159)*sin(threads.y*3.14159);
    float relief = mix(waves.x,waves.y,.5+.5*over);
    vec3 axis = T*cos(angle) + B*sin(angle);
    vec3 H = normalize(V+L);
    float nl = dot(N,L), nv = clamp(dot(N,V),0.,1.);
    float wrap = smoothstep(-.38,1.,nl);
    float rough = fiberRoughness;
    // Kajiya-Kay projected light and view angles about the local yarn.
    float tl = dot(axis,L), tv = dot(axis,V);
    float kk = max(0.,sqrt(max(0.,(1.-tl*tl)*(1.-tv*tv)))-tl*tv);
    float lobe = pow(min(kk,1.), 6./(rough*rough+.035));
    float broad = pow(max(dot(N,H),0.), 3./rough);
    float edge = pow(1.-nv, 3.);
    vec3 body = dye * (vec3(.13,.15,.22)+vec3(1.,.95,.88)*wrap);
    vec3 satin = mix(sqrt(dye),vec3(1.),.42) * gloss * (.18+.82*wrap)
      * (.14*broad + lobe*(.14+.74*broad)) * (1.25-.65*rough);
    vec3 fuzz = mix(sqrt(dye),vec3(.83,.87,1.),.42) * clothSheen * edge * (.16+.55*wrap);
    return (body+satin+fuzz) * (1.+.14*relief) * (1.-.78*folds);
  }
`;
