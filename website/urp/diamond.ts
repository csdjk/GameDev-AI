import { brilliantPlanes } from "../catalog/brilliant-cut";

// Trace one path for the three wavelengths. Split at the last interface, not
// at the entry surface: parallel rays exiting different facets need different hues.
export const diamondOptics = /* glsl */ `
uniform vec4 cutPlanes[${brilliantPlanes.length}];
uniform bool brilliant;
uniform mat4 modelMatrix;
vec3 nextFacet(inout vec3 point, vec3 dir) {
  float distanceToExit = 10.;
  vec3 normal = dir;
  for (int i=0; i<${brilliantPlanes.length}; ++i) {
    vec4 plane = cutPlanes[i];
    float gap = max(plane.w - dot(point,plane.xyz), .00001);
    float approach = dot(dir,plane.xyz);
    if (gap < distanceToExit * approach) {
      distanceToExit = gap / approach;
      normal = plane.xyz;
    }
  }
  point += dir * distanceToExit;
  return normal;
}
vec3 cutRadiance(vec3 point, vec3 dir, float spread) {
  mat3 basis = mat3(modelMatrix);
  dir = normalize(dir * basis);
  float lengthInside = 0.;
  vec3 face = dir;
  // Bound cost on edge-on rays trapped by total internal reflection.
  for (int bounce=0; bounce<4; ++bounce) {
    vec3 entry = point;
    face = nextFacet(point,dir);
    lengthInside += length(point-entry);
    if (dot(dir,face) > sqrt(1.-1./(gemIOR*gemIOR)) || bounce == 3) break;
    dir = reflect(dir,face);
  }
  vec3 tangent = dir - face*dot(dir,face);
  vec3 axis = normalize(face + 2.3*tangent);
  vec3 bend = tangent * (spread*1.2);
  vec3 outgoing = refract(dir,-face,gemIOR);
  if (dot(outgoing,outgoing)<.001) outgoing=axis;
  vec3 light = vec3(sky(basis*(outgoing-bend)).r, sky(basis*outgoing).g, sky(basis*(outgoing+bend)).b);
  return light * exp(-vec3(.38,.19,.085)*lengthInside);
}
`;

export const diamondSurface = /* glsl */ `
  vec3 fn = normalize(cross(dFdx(w), dFdy(w)));
  if (dot(fn,v)<0.) fn=-fn;
  float grazing = pow(1.-clamp(dot(fn,v),0.,1.),5.);
  vec3 r = refract(-v,fn,1./gemIOR);
  vec3 transmitted;
  if (brilliant) {
    transmitted = cutRadiance(p,r,amount);
  } else {
    // Imported and animated models have no matching convex hull.
    transmitted = vec3(sky(refract(-v,fn,1./gemIOR-.12*amount)).r,sky(r).g,sky(refract(-v,fn,1./gemIOR+.12*amount)).b);
  }
  vec3 reflected = sky(reflect(-v,fn));
  col = mix(transmitted*vec3(.63,.79,.97),reflected,.10+.90*grazing)
      + pow(max(dot(fn,h),0.),140.)*1.55;
  float peak=max(col.r,max(col.g,col.b));
  col/=1.+.18*max(0.,peak-.88);
`;
