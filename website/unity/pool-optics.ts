import { layerGLSL } from "./pool-layers";
import { waveGLSL } from "./pool-sun";

// In the real basin the nearest wall can be much closer than the floor.
// The camera capture still supplies occlusion and the colors of moving props.
export const optics = layerGLSL + waveGLSL + /* glsl */ `
uniform highp sampler2D pFlux;
float travel(vec3 p, vec3 r) {
  vec2 limit = (.5*pBasin.xy-sign(r.xz)*p.xz)/max(abs(r.xz),vec2(.0001));
  return clamp(min(min(limit.x,limit.y),(p.y-pBasin.z+pBasin.w)/max(-r.y,.01)),0.,8.);
}
float floatingHit(vec3 p, vec3 r, float limit) {
  vec3 q = p - poolSphere.xyz;
  float b = dot(q,r);
  float d = b*b-dot(q,q)+poolSphere.w*poolSphere.w;
  if (d>0. && b<0.) limit = min(limit,max(0.,-b-sqrt(d)));
  vec3 inv = sign(r)/max(abs(r),vec3(1.e-5));
  vec3 t = (poolCubeCenter-p)*inv, e = poolCubeHalfSize*abs(inv);
  vec3 lo = t-e, hi = t+e;
  float nearT = max(0.,max(lo.x,max(lo.y,lo.z)));
  if (nearT < min(hi.x,min(hi.y,hi.z))) limit = min(limit,nearT);
  return limit;
}
// Feather the invalid area behind foreground silhouettes. It is the camera
// ray to the proposed sample that may cross a prop, not the refracted ray.
float visibilityAt(vec3 sampleRay) {
  vec3 eye = _WorldSpaceCameraPos;
  vec3 r = normalize(sampleRay);
  vec3 ball = poolSphere.xyz-eye, cube = poolCubeCenter-eye;
  float ds = length(ball-r*dot(ball,r))-poolSphere.w;
  // Each box edge projects to a strip normal to cross(r, edgeAxis).
  // A bounding sphere rejects visible tiles below the cube's lower corners.
  vec3 axes = abs(cross(r,cube)) - abs(r.yzx)*poolCubeHalfSize.zxy - abs(r.zxy)*poolCubeHalfSize.yzx;
  axes *= inversesqrt(max(vec3(.00001),1.-r*r));
  float dc = max(axes.x,max(axes.y,axes.z));
  // The front coping can hide a strip of floor in the camera capture.
  // Blend back before that projected point crosses the dry edge.
  vec2 entry = eye.xz + r.xz * max(0.,eye.y-pBasin.z-.13) / max(.001,-r.y);
  vec2 clear = pBasin.xy*.5-abs(entry);
  return smoothstep(0.,.19,min(ds,dc))*smoothstep(.0,.32,min(clear.x,clear.y));
}
vec2 meniscus(vec3 p) {
  float box = poolBoxSection(p), ball = poolSphereSection(p);
  vec2 b = p.xz-poolCubeCenter.xz;
  vec2 q = abs(b)-poolCubeHalfSize.xz;
  vec2 n = q.x>q.y ? vec2(sign(b.x),0.) : vec2(0.,sign(b.y));
  if (ball < box) n = normalize(p.xz-poolSphere.xz+vec2(.00001));
  float d = min(box,ball);
  vec2 edge = pBasin.xy*.5-abs(p.xz);
  if (min(edge.x,edge.y)<d) {
    n = edge.x < edge.y ? vec2(-sign(p.x),0.) : vec2(0.,-sign(p.z));
    d = min(edge.x,edge.y);
  }
  return n*.34*exp(-abs(d)/pLip)*pRim;
}

vec3 sunGlints(vec3 n, vec3 v) {
  // Resolve capillary ripples in direct light without displacing the tile
  // lookup or changing the reflections. Read the packed normal only once.
  vec2 detailUV = vs_TEXCOORD1.xy * vec2(1.12,3.6) / pNoiseScale;
  detailUV += vec2(-_WaveYSpeed, _WaveXSpeed) * (_Time.y*.6);
  vec4 micro = textureGrad(_NormalTex,detailUV,dFdx(detailUV),dFdy(detailUV));
  vec2 tilt = (vec2(micro.r*micro.a,micro.g)*2.-1.) * (.45*pFine*poolNormalStrength);
  n.xz += poolWorldSlope(tilt);
  n = normalize(n);
  vec3 h = normalize(v+pSun);
  float nv = max(dot(n,v),.001), nl = max(dot(n,pSun),0.);
  // Combine GGX width and subpixel slope variance in squared units.
  vec3 dx = dFdx(n), dy = dFdy(n);
  float alpha = pGloss*pGloss;
  float variance = (dot(dx,dx)+dot(dy,dy))/12.;
  float a2 = min(1.,alpha*alpha+variance);
  float nh = dot(n,h);
  vec3 slope = cross(n,h);
  float d = max(1.e-6,dot(slope,slope)+a2*nh*nh);
  float D = a2/(3.141593*d*d);
  float V = .5/max(.001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
  float F = mix(.0204,1.,pow(clamp(1.-dot(v,h),0.,1.),5.));
  // Roll off the bright core continuously. A hard cap flattens adjacent peaks.
  float energy = D*V*F*nl*1.22;
  return vec3(1.,.945,.81) * pGlint*pSpecular * (energy/(1.+energy*.11));
}
vec3 volumeLight(vec3 p, vec3 r, float distance, vec3 tint) {
  vec2 slope = sunSlope(vec3(0.,1.,0.));
  float phase = pow(max(0.,dot(-r,pSun)),4.);
  vec3 s = tint*pScatter*(1.-exp(-distance*pHaze))*(.23+.45*phase);
  if (pRays > 0. && pShaft>0.) {
    float sum = 0.;
    for (int i=0;i<6;i++) {
      vec3 x = p+r*((float(i)+.5)/6.*distance);
      float z = max(0.,pBasin.z-x.y);
      vec2 st = (x.xz-slope*z)/pBasin.xy+.5;
      vec2 edge = min(st,1.-st);
      float lit = smoothstep(0.,.022,min(edge.x,edge.y));
      float energy = textureLod(pFlux,st,3.).r*8.;
      sum += lit * max(0.,energy-.98) * exp(-.43*z);
    }
    s += vec3(.55,.93,1.) * pShaft * (.3+phase) * distance*sum/6.;
  }
  return s;
}
`;

export const viewRay = /* glsl */ `
    vec3 swell = poolWind(world.xz,contactTime);
    vec2 lip = meniscus(world);
    vec3 n = u_xlat7.xyz;
    n.xz += lip-swell.xy;
    u_xlat7.xyz = normalize(n);
    vec3 bent = refract(-u_xlat1.xyz, u_xlat7.xyz, 1./pIndex);
    float farHit = travel(world,bent);
    float path = floatingHit(world,bent,farHit);
    vec4 clip = vp * vec4(world+bent*path,1.);
    vec2 uv = clip.xy / max(clip.w,.001)*.5+.5;
    float bend = pBend*clamp(_Distortion/28.,0.,2.);
    vec2 delta = (uv-u_xlat0)*bend;
    float bendLimit = .135/max(.001,length(delta));
    delta *= min(1.,bendLimit);
`;

export const waterColumn = /* glsl */ `
    float dist = min(mix(shifted.a,path,.86*pBend),8.);
    float refractedDepth = clamp(dist/max(float(_DepthMaxDistance),.001),0.,1.);
    vec3 tint = mix(_ShallowColor.xyz,_DeepColor.xyz,refractedDepth);
    vec3 transmission = exp(-vec3(.67,.155,.095)*dist*poolAbsorption*pAbsorb);
    vec3 scatter = volumeLight(world,bent,dist,tint);
    vec3 poolBody = background*transmission*mix(vec3(1.),tint,pTint*pColor*(.16+.30*refractedDepth))
                  * exp(-.65*pHaze*pScatter*dist)+scatter;
    vec3 trail = contactField(contactUV,contactTime-poolFoamRecovery);
    float surge = clamp(abs(contact.z)*.85+length(contact.xy)*2.,0.,1.);
    float poolFoam = pFoam * poolContactFoam(world,contact,contactUV,contactTime,true);
    // Lift the solid ribbon while preserving fully clear and opaque settings.
    poolFoam *= 1. + (.9 + .1*surge)*(1.-poolFoam);
    float wake = smoothstep(.08,.64,max(length(trail.xy)*2.2,abs(trail.z))) * pWake * pWakeGain;
    if (poolFoamAvailable && wake > 0.) {
      float breakup = textureLod(poolFoamNoise,world.xz*.79+.05*contactTime,1.).r;
      poolFoam += wake*smoothstep(.35,.75,breakup);
    }
    poolFoam = clamp(poolFoam,0.,1.);
`;

export const diagnostic = /* glsl */ `
    if (pView == 1. || pView == 2.) {
      radiance = poolColorAt(poolBasePixel);
      if (!unityDecodeDisplayRGB) radiance = mix(radiance/12.92,pow((radiance+.055)/1.055,vec3(2.4)),
        greaterThan(radiance,vec3(.04045)));
    } else if (pView == 3.) radiance = vec3(.035,.25,.35)+vec3(3.5)*(swell.z+.024*contact.z);
    else if (pView == 4.) radiance = .5+.5*u_xlat7.xzy;
    else if (pView == 5.) radiance = vec3(refractedDepth);
    else if (pView == 6.) radiance = transmission;
    else if (pView == 7.) radiance = background;
    else if (pView == 8.) radiance = scatter;
    else if (pView == 9.) radiance = incident*pMirror;
    else if (pView == 10.) radiance = vec3(fresnel);
    else if (pView == 11.) radiance = glint;
    else if (pView == 12.) radiance = vec3(poolFoam);
`;
