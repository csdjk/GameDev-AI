import { brilliantPlanes } from "../catalog/brilliant-cut";

// The preview cut is uniformly scaled. Share one internal path between bands,
// then apply Snell's law per band where the ray leaves the stone.
export const diamondOptics = /* glsl */ `
uniform vec4 cutPlanes[${brilliantPlanes.length}];
uniform bool brilliant;
uniform mat4 modelMatrix;

vec3 nextFacet(inout vec3 point, vec3 dir, inout float path) {
  // Compare positive distances as fractions. Only divide for the winning plane.
  float nearestGap = 10., nearestApproach = 1.;
  vec3 normal = dir;
  // Three.js expands the fixed plane indices so the GPU can load them directly.
  vec4 plane;
  float gap, approach;
  #pragma unroll_loop_start
  for ( int i = 0; i < ${brilliantPlanes.length}; i ++ ) {
    plane = cutPlanes[i];
    gap = max(plane.w - dot(point,plane.xyz), .00001);
    approach = dot(dir,plane.xyz);
    if (gap * nearestApproach < nearestGap * approach) {
      nearestGap = gap;
      nearestApproach = approach;
      normal = plane.xyz;
    }
  }
  #pragma unroll_loop_end
  float distanceToExit = nearestGap / nearestApproach;
  point += dir * distanceToExit;
  path += distanceToExit;
  return normal;
}

// Unpolarized dielectric reflectance. The cosine pair is ordered air, gem
// at either interface, so the same expression works on entry and exit.
vec3 fresnelGem(vec3 air, float inside, vec3 ior) {
  vec3 s = (air - ior*inside) / (air + ior*inside);
  vec3 p = (ior*air - inside) / (ior*air + inside);
  return .5*(s*s + p*p);
}

// Narrow flags across the softboxes give small changes in ray direction
// enough contrast to resolve the spectral fringe of a bright reflection.
vec3 gemLight(vec3 ray) {
  vec3 d = studioEnvironmentRotation * ray;
  float u = dot(d,vec3(.82,.57,.15));
  float v = dot(d,vec3(-.32,.78,.54));
  float strip = 1.-smoothstep(.002,.017,abs(u+.082));
  float rim = 1.-smoothstep(.012,.055,abs(v-.12));
  return sky(ray) * (.27 + .62*smoothstep(-.04,.09,u) + 5.*strip*smoothstep(.025,.18,abs(v)) + 1.6*rim);
}

vec3 cutRadiance(vec3 point, vec3 dir, vec3 ior) {
  mat3 basis = mat3(modelMatrix);
  dir = normalize(dir * basis);
  float path = 0.;
  vec3 radiance = vec3(0.);
  vec3 weight = vec3(1.);
  // Red can escape while shorter wavelengths still reflect internally.
  float critical = sqrt(1.-1./(ior.r*ior.r));
  for (int bounce=0; bounce<8; ++bounce) {
    vec3 face = nextFacet(point,dir,path);
    float cosine = min(dot(dir,face),1.);
    if (cosine > critical) {
      vec3 tangent = dir - face*cosine;
      vec3 exitCos = sqrt(max(vec3(0.), 1. - ior*ior*dot(tangent,tangent)));
      vec3 t = basis*tangent, n = basis*face;
      vec3 light = vec3(gemLight(normalize(t*ior.r+n*exitCos.r)).r,
                        gemLight(normalize(t*ior.g+n*exitCos.g)).g,
                        gemLight(normalize(t*ior.b+n*exitCos.b)).b);
      vec3 f = fresnelGem(exitCos,cosine,ior);
      radiance += weight * light * (1.-f) * exp(-vec3(.15,.083,.042)*path);
      weight *= f;
      // Normally two exits suffice. Keep tracing any band still trapped.
      if (max(weight.r,max(weight.g,weight.b)) < .055) break;
    }
    dir = reflect(dir,face);
  }
  return radiance;
}
`;

export const diamondSurface = /* glsl */ `
  vec3 fn = normalize(cross(dFdx(w), dFdy(w)));
  if (dot(fn,v)<0.) fn=-fn;
  float incidence = clamp(dot(fn,v),0.,1.);
  vec3 r = refract(-v,fn,1./gemIOR);
  // Keep the green reference fixed as dispersion increases.
  vec3 ior = gemIOR + vec3(-.026,0.,.038)*amount;
  vec3 transmitted;
  if (brilliant) {
    transmitted = cutRadiance(p,r,ior);
  } else {
    // Imported and animated models have no matching convex hull.
    transmitted = vec3(sky(refract(-v,fn,1./ior.r)).r,sky(r).g,sky(refract(-v,fn,1./ior.b)).b);
  }
  vec3 reflected = gemLight(reflect(-v,fn));
  float fresnel = fresnelGem(vec3(incidence),-dot(fn,r),vec3(gemIOR)).g;
  // Expose broad front reflections below the internal highlights.
  col = mix(transmitted, reflected*.24, fresnel);
  if (brilliant) {
    // Two close supporting planes identify a polished facet edge, independent
    // of how the mesh triangulates the interior of each polygon.
    vec3 localNormal = normalize(fn * mat3(modelMatrix));
    float edge = 1.;
    vec4 plane;
    #pragma unroll_loop_start
    for ( int i = 0; i < ${brilliantPlanes.length}; i ++ ) {
      plane = cutPlanes[i];
      if (dot(plane.xyz,localNormal)<.999)
        edge = min(edge,plane.w-dot(plane.xyz,p));
    }
    #pragma unroll_loop_end
    float width = max(.002, fwidth(edge));
    float line = (1.-smoothstep(0.,width,edge)) * (.002/width);
    col += line * (.06*studioEnvironmentIntensity + reflected*.22);
  }
  float peak=max(col.r,max(col.g,col.b));
  col/=1.+.18*max(0.,peak-.88);
`;
