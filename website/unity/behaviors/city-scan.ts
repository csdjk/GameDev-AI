// One depth read. Only the closest surface participates, including under the
// bridges. Derivatives are capped at depth breaks to avoid silhouette streaks.
export const cityWave = `
  vec3 base = sampleInput(uv);
  vec3 eye = viewPosition(uv);
  vec3 p = (cameraWorld*vec4(eye,1.)).xyz;
  float r = length(p-vec3(0.,1.1,0.));
  // Keep the last echo alive across the loop while the next pulse starts.
  float d = mod(scanValue*18. - r + 5.,18.) - 5.;
  float px = clamp(fwidth(r),.008,.11);
  float width = scanLineWidth*100.;
  float band = max(px,width);
  float core = 1.-smoothstep(0.,.21*band+px,abs(d));
  float glow = exp2(-2.1*abs(d)/band);
  float echo = (1.-smoothstep(.0,.045+px,abs(d-.86)))*.84
             + (1.-smoothstep(.0,.026+px,abs(d-1.16)))*.48;
  float trail = smoothstep(-.03,.12,d)*(1.-smoothstep(0.,scanTrail,d));
  // Use only the two axes tangent to the face. A wall on an integer grid
  // boundary must not become a solid luminous sheet.
  vec3 cell = p*scanGrid;
  vec3 delta = max(fwidth(cell),vec3(.00001));
  vec3 lines = (1.-smoothstep(vec3(.0),delta*1.25,abs(fract(cell+.5)-.5)))
             * smoothstep(vec3(.0003),vec3(.002),delta)
             * (1.-smoothstep(vec3(.25),vec3(.8),delta));
  float grid = max(lines.x,max(lines.y,lines.z));
  float edge = smoothstep(.12,.55,fwidth(eye.z));
  float mask = (1.-smoothstep(14.,18.,r))*step(-cameraFar*.999,eye.z);
  vec3 tint = scanLineColor;
  vec3 energy = tint*(.82*glow+.69*echo+trail*(.16+.56*grid+.56*edge))
              + mix(tint,vec3(1.),.82)*core
              + tint.bgr*vec3(.28,.08,.65)*trail*(1.-grid);
  // Closest point on the visible view ray to the crystal and its vertical shaft.
  vec3 origin = cameraWorld[3].xyz;
  vec3 ray = p-origin;
  vec3 center = vec3(0.,2.07,0.);
  vec3 offset = origin-center;
  vec3 h = offset + ray*clamp(-dot(offset,ray)/dot(ray,ray),0.,1.);
  vec3 shaft = origin + ray*clamp(-dot(origin.xz,ray.xz)/max(.00001,dot(ray.xz,ray.xz)),0.,1.);
  float charge = pow(abs(2.*scanValue-1.),6.);
  float beam = exp2(-length(shaft.xz)*10.)*smoothstep(1.,2.,shaft.y)
             * (1.-smoothstep(3.,6.+charge*3.,shaft.y));
  float halo = exp2(-dot(h,h)*1.7);
  vec3 source = tint*(beam*1.6+halo*.62)*(.78+charge);
  return base + (energy*mask + source)*(scanLightStrength*.43);
`;
