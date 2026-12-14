import type * as Three from "three";

type Host = { THREE: typeof Three; scene: Three.Scene; camera?: Three.Camera };
type Values = Record<string, string | number | boolean>;

// Project the disk normal into the view. The core and the particle sprites
// stay camera-facing even as the disk turns edge-on.
const projection = `
  uniform float clockTime, spin, core, span, bend, hue, charge, kick, burstAge, burst;
  vec2 axis;
  float opening;
  void orient() {
    vec3 n = modelViewMatrix[1].xyz;
    opening = n.z;
    axis = length(n.xy) > .0001 ? normalize(n.xy) : vec2(0.,1.);
  }
  vec4 projectDisk(vec2 p) {
    vec2 offset = mat2(axis.y,-axis.x,axis.x,axis.y)*p;
    return projectionMatrix*(modelViewMatrix[3]+vec4(offset,0.,0.));
  }
`;

const spectrum = `
  vec3 prism(float h) {
    vec3 c = abs(fract(h+vec3(0.,.66667,.33333))*6.-3.);
    return mix(vec3(.006),vec3(1.),smoothstep(.96,2.12,c));
  }
`;
const output = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Sample the host's studio instead of replacing it with a private sky.
const lensVertex = `
  varying vec2 impact;
  varying float lensDepth;
  void main() {
    vec4 center = modelViewMatrix[3];
    lensDepth = max(0.,-center.z);
    vec2 inverseFocal = vec2(1./projectionMatrix[0][0],1./projectionMatrix[1][1]);
    impact = (position.xy + projectionMatrix[2].xy)*inverseFocal*lensDepth-center.xy;
    vec4 clip = projectionMatrix*center;
    gl_Position = vec4(position.xy,clip.z/max(.001,clip.w),1.);
  }`;

const lensFragment = `
  uniform float core, lens;
  uniform vec2 pixels, focal;
  uniform sampler2D backgroundFrame;
  varying vec2 impact;
  varying float lensDepth;
  void main() {
    float r2 = dot(impact,impact);
    float r = sqrt(r2);
    if (lens <= 0. || lensDepth <= .02 || r >= 5.4*core || r < .88*core) discard;
    float reach = 1.-smoothstep(2.8*core,5.4*core,r);
    float e2 = 4.*core*core*lens;
    vec2 uv = gl_FragCoord.xy/pixels;
    vec2 shift = .5*focal*impact*(e2*reach/max(r2,.08*core*core))/lensDepth;
    vec2 edge = min(uv,1.-uv);
    float edgeFade = smoothstep(0.,.08,min(edge.x,edge.y));
    vec2 margin = .5/pixels;
    vec2 source = clamp(uv-shift*edgeFade,margin,1.-margin);
    // The captured frame is already in the current target color space.
    gl_FragColor = vec4(texture2D(backgroundFrame,source).rgb,1.);
  }`;

const nucleus = `
  uniform float clockTime, core, jets, hue, charge, kick, burstAge, burst;
  varying vec2 point;
  varying float jetScale;
  ${spectrum}
  float filament(float x, float phase, float radius, float px) {
    float d = abs(x-radius*sin(phase));
    return exp(-d/(.006+px))*(.65+.35*cos(phase));
  }
  void main() {
    float r = length(point);
    float edge = r-core;
    float px = max(.0001,fwidth(r));
    float mask = smoothstep(-px,px,edge);
    float a = atan(point.y,point.x);
    float ripple = .5+.32*sin(a*9.+r*23.-clockTime*2.)+.18*sin(a*17.-r*38.+clockTime);
    float heat = max(edge,0.)/core;
    float back = smoothstep(-.6,.75,point.y/core);
    vec3 halo = prism(hue+.105-.138*heat+.024*ripple);
    float flare = exp(-heat*.93)*(.2+1.16*back)*(.76+.35*ripple);
    vec3 light = halo*flare*(1.-smoothstep(1.1,1.94,heat))*(1.-.7*charge+kick);
    light += vec3(1.,.49,.17)*(charge+3.*kick)*exp(-heat*6.);
    // A thin photon edge stays visible, while the brighter crescent and
    // refracted echo concentrate along the far lip instead of forming a white ring.
    float crescent = pow(max(0.,.25*cos(a)+.968*sin(a)),2.);
    light += mix(halo,vec3(1.,.92,.78),.36)*(1.24+1.7*crescent)*exp(-heat*31.);
    light += mix(halo,vec3(1.),.55)*(.42+1.68*crescent)*exp(-abs(edge-.012)/(.003+px));
    float echoEdge = .033+.037*(1.-crescent)+.004*ripple;
    light += prism(hue+.64+.07*ripple)*(.21+.54*crescent)*exp(-abs(edge-echoEdge)/(.006+px));
    // A tapered white beam flanked by three independent helical filaments.
    float y = abs(point.y);
    float u = max(0.,y-core)/max(.03,jetScale);
    float fade = (1.-smoothstep(.5,2.65,u))*smoothstep(.04,.35,jetScale);
    float travelAge = burstAge-.024*step(point.y,0.);
    float pulse = burst*exp(-abs(u-10.*travelAge)*3.)*smoothstep(-.022,.02,travelAge);
    float width = .0045+.013*fade*(1.-.68*charge+1.6*kick+1.7*pulse);
    float x = point.x;
    float phase = u*13.-clockTime*16.+sign(point.y)*.8;
    float radius = .035+.086*smoothstep(0.,1.6,u)+.021*sin(u*8.-clockTime*5.)+.10*pulse;
    float knots = .35+.35*sin(u*11.-clockTime*13.+sign(point.y))+.30*sin(u*19.-clockTime*20.);
    float helix = .26+.74*smoothstep(-.02,.74,knots);
    vec3 beam = mix(vec3(.88,.66,1.),vec3(1.,.94,.82),.5+.5*sign(point.y));
    beam *= (2.7+.9*pulse)*exp(-x*x/(width*width));
    beam += prism(hue+.93-.12*u)*.52*exp(-abs(x)*14.);
    beam += prism(hue+.51)*filament(x,phase+.27*sin(u*5.),radius,px)*helix;
    beam += prism(hue+.92)*filament(x,phase+2.1,radius*.92,px)*helix;
    beam += prism(hue+.12)*filament(x,phase+4.2,radius*.77,px)*helix*.62;
    light += beam*jets*fade*smoothstep(core*.75,core,y)*(max(.04,1.-.84*charge)+kick+2.*pulse);
    gl_FragColor = vec4(light*mask,1.-mask);
    ${output}`;

const diskVertex =
  projection +
  `
  varying vec2 diskPoint;
  varying float diskOpen, diskYaw;
  void main() {
    orient();
    vec3 right = vec3(axis.y,-axis.x,0.);
    diskYaw = atan(-dot(right,modelViewMatrix[2].xyz),dot(right,modelViewMatrix[0].xyz));
    diskOpen = opening;
    diskPoint = position.xy;
    gl_Position = projectDisk(diskPoint);
  }`;

const diskFragment = `
  uniform float spin, core, span, bend, hue, charge, kick;
  varying vec2 diskPoint;
  varying float diskOpen, diskYaw;
  ${spectrum}
  // Analytic emission in the disk's plane. Power decays radially, while
  // sheared knots and lanes share one field instead of 128 separate outlines.
  vec3 plasma(float r, float a, float scale) {
    float lane = (r-core+.035)/scale;
    float t = clamp(lane,0.,1.1);
    float envelope = smoothstep(-.02,.065,lane)
      *(1.-smoothstep(.60,1.07,lane))*exp(-t*2.4);
    float angle = a + diskYaw - spin*(1.03-.32*t);
    float spiral = angle + 3.8*log(1.+r/core);
    float folds = .46*sin(3.*spiral) + .21*sin(7.*spiral-1.1);
    float veins = .5+.5*sin(lane*58.+folds*3.3+.4*sin(8.*angle-lane*18.));
    float shock = .5+.5*sin(5.*spiral+lane*19.-.12*spin);
    float clump = smoothstep(.17,.9,.5+.34*sin(4.*spiral)+.16*sin(9.*angle+lane*19.));
    float ridge = smoothstep(.72,.98,veins)*(.17+.83*shock);
    float wisps = .13+.60*clump+.58*veins*veins*(.28+.72*shock)+.38*ridge;
    float nearSide = .37+.63*smoothstep(-.85,.93,cos(a-.28));
    float edge = exp(-t*8.5);
    vec3 outer = prism(hue+.045-.53*pow(t,.72)+.044*folds);
    vec3 inner = mix(prism(hue+.075),vec3(1.,.70,.38),.48);
    vec3 color = mix(outer,inner,edge);
    return color*envelope*wisps*nearSide*(1.65+.65*kick)
      + mix(inner,vec3(1.,.84,.64),.31)*edge*envelope*(.32+.82*clump);
  }
  void main() {
    vec2 p = diskPoint;
    float x = p.x;
    float y = p.y;
    float incline = 1.-abs(diskOpen);
    float aspect = .105+.895*abs(diskOpen);
    float scale = span*(1.-.46*charge+.32*kick);
    float rScreen = length(p);
    float aa = max(.0006,fwidth(rScreen));
    float silhouette = smoothstep(core-aa,core+aa,rScreen);
    // A slight bow makes the foreground pass below the silhouette. It
    // vanishes when the lens is turned off or the disk becomes face-on.
    float bow = .20*core*bend*incline*exp(-x*x/(core*core*2.7));
    vec2 q = vec2(x,(y+bow)/aspect);
    float r = length(q);
    float a = atan(q.y,q.x);
    vec3 mainDisk = plasma(r,a,scale);
    float lip = (1.-smoothstep(-.32*core,-.09*core,y))*bend*incline;
    float foreground = smoothstep(core-.15*core*lip-aa,core-.15*core*lip+aa,rScreen);
    // A diffuse atmosphere amounts to a thicker and much dimmer disk.
    // It never fills the dark silhouette.
    float softR = length(vec2(x,(y+bow)/(aspect+.18*incline+.055)));
    float gasMask = exp(-max(0.,softR-core)/(scale*.42))
      *smoothstep(core*.83,core*1.13,softR)*(1.-smoothstep(scale*.71,scale*1.21,softR-core));
    vec3 haze = prism(hue+.12-.40*clamp((softR-core)/scale,0.,1.))
      *gasMask*.105*silhouette;
    // A separate, lens-shaped far-side image hugs the upper silhouette.
    // It is an art-directed image of the flow, not a ray-traced simulation.
    float lensR = length(vec2(x/1.46,(y+.060*core)/1.035));
    float ridge = lensR-core*1.31;
    float lensWidth = max(aa,.035*core);
    float cap = smoothstep(-.08*core,.34*core,y)
      *smoothstep(.0,.23,incline)*bend;
    float lensA = atan(y,x/1.46);
    float lensGrain = .54+.23*sin(11.*lensA-spin*.84)+.15*sin(23.*lensA-spin*.53);
    vec3 lensTint = mix(prism(hue+.06+.08*cos(lensA)),vec3(1.,.76,.43),.39);
    vec3 lensed = lensTint*cap*silhouette*lensGrain
      *(1.32*exp(-abs(ridge)/lensWidth)+.29*exp(-abs(ridge)/(.16*core+aa))
        +.23*exp(-abs(ridge-.10*core)/(lensWidth+aa)))
      *(.87+.35*kick);
    gl_FragColor = vec4(mainDisk*foreground+haze+lensed,0.);
    ${output}`;

const sparkVertex =
  spectrum +
  `
  uniform float clockTime, spin, core, span, hue, charge, streak;
  attribute vec4 seed;
  varying vec2 local;
  varying vec3 tint;
  varying float star, power;
  void main() {
    local = position.xy;
    star = step(.78,seed.w);
    float age = fract(seed.x+clockTime*(.72+.75*seed.z));
    float a = seed.y*6.283185+.08*spin;
    vec3 orbit = vec3(cos(a),sin(a)*(.5+.5*seed.z),.58*(seed.z-.5));
    vec2 dir = (mat3(modelViewMatrix)*orbit).xy;
    float dist = core+.1+span*(star>.5 ? .28+.99*seed.x : 1.65*(1.-age*age));
    vec2 center = dir*dist;
    float size = .032+.092*seed.z;
    vec2 offset = local*size;
    power = .16+.84*pow(.5+.5*sin(clockTime*3.+seed.x*97.),4.);
    tint = vec3(1.,.85,.76);
    if(star<.5) {
      vec2 along = -dir+vec2(-dir.y,dir.x)*.18;
      along /= max(.001,length(along));
      float tail = min(length(dir)*dist-core, .025+streak*size*age*4.);
      offset = mat2(along, -along.y,along.x)*vec2(local.x*max(.0,tail),local.y*.016);
      tint = prism(seed.z+hue);
      power = smoothstep(.0,.32,age)*(1.-smoothstep(.92,1.,age))*(.68+charge);
    }
    power *= smoothstep(core,core+size,length(center));
    gl_Position = projectionMatrix*(modelViewMatrix[3]+vec4(center+offset,0.,0.));
  }`;

const sparkFragment = `
  varying vec2 local;
  varying vec3 tint;
  varying float star, power;
  void main() {
    vec2 q = abs(local);
    float fade = max(0.,1.-length(q));
    float rays = .38*exp(-min(q.x,q.y)*34.)+exp(-dot(q,q)*53.)*2.;
    float line = exp(-q.y*5.)*(1.+local.x);
    gl_FragColor = vec4(tint*power*fade*mix(line,rays,star)*2.,0.);
    ${output}`;

// The wave and its slower echo share a narrow strip. Project the echo
// along the disk, but keep the leading front visible from the edge.
const waveVertex =
  projection +
  spectrum +
  `
  varying vec2 point;
  varying float across, power;
  varying vec3 tint;
  void main() {
    orient();
    float echo = float(gl_InstanceID);
    float t = clamp((burstAge-.072*echo)/(.51+.24*echo),0.,1.);
    float travel = 1.-pow(1.-t,3.);
    float a = uv.x*6.283185;
    float noise = sin(a*8.+t*4.)+.5*sin(a*19.-t*7.);
    across = position.y;
    float r = core+span*travel*(1.85-.45*echo)+.022*noise*travel;
    r += across*(.09+.13*travel);
    point = r*vec2(cos(a),sin(a)*mix(.86,.28+.72*abs(opening),echo));
    tint = prism(hue+.12-.58*travel+.08*noise+.17*echo);
    float arc = smoothstep(-.62,.62,noise+.57*sin(a*3.+echo));
    float breaks = smoothstep(-.48,.64,sin(a*(5.+2.*echo)+4.*t)+.43*cos(a*11.-4.*t));
    power = burst*smoothstep(0.,.05,t)*(1.-smoothstep(.14,1.,t))
      *(.13+1.18*arc)*(.35+.65*breaks);
    gl_Position = projectDisk(point);
  }`;

const waveFragment = `
  uniform float core;
  varying vec2 point;
  varying float across, power;
  varying vec3 tint;
  void main() {
    float d = abs(across);
    float edge = exp(-d*22.);
    float halo = max(0.,1.-d);
    vec3 light = (tint+.30)*edge*1.8+tint*halo*halo*.66;
    gl_FragColor = vec4(light*power*smoothstep(core,core+.055,length(point)),0.);
    ${output}`;

const burstVertex =
  spectrum +
  `
  uniform float core, span, hue, burstAge, burst, streak;
  attribute vec4 seed;
  varying vec2 local;
  varying vec3 tint;
  varying float power;
  void main() {
    local = position.xy;
    float shard = smoothstep(.74,.99,seed.x);
    float life = .26+.74*seed.w;
    float t = clamp((burstAge-.07*seed.x)/life,0.,1.);
    float a = seed.y*6.283185;
    vec2 ray = vec2(cos(a),sin(a));
    float reach = span*(.63+1.84*seed.z);
    float travel = reach*(1.-(1.-t)*(1.-t));
    // The tail covers the distance travelled during a short exposure.
    // It cannot extend through the dark core, even on the first frame.
    float velocity = 2.*reach*(1.-t)/life;
    float tail = min(travel,.036+velocity*(.112-.047*shard)*streak);
    float width = (.012+.092*shard)*(1.-.65*t);
    vec2 tip = ray*(core+.025+travel);
    float twist = shard*sin(seed.y*137.+t*6.)*.32;
    vec2 p = tip + mat2(ray,-ray.y,ray.x)*vec2((local.x-1.)*.5*tail,(local.y+twist*local.x)*width);
    power = burst*smoothstep(.0,.04,t)*(1.-smoothstep(.15,.97,t));
    tint = prism(hue+.12-.69*seed.z+.17*seed.w);
    gl_Position = projectionMatrix*(modelViewMatrix[3]+vec4(p,0.,0.));
  }`;

const burstFragment = `
  varying vec2 local;
  varying vec3 tint;
  varying float power;
  void main() {
    float head = clamp(.5+.5*local.x,0.,1.);
    float taper = min(head*1.24,(1.-head)*5.);
    float body = max(0.,1.-abs(local.y)/max(.01,taper));
    float tip = smoothstep(.62,.93,head);
    vec3 light = (tint*2.7+tip*tip*1.8)*sqrt(body)*head;
    gl_FragColor = vec4(light*power,0.);
    ${output}`;

export function createDemo({ THREE: T, scene, camera }: Host) {
  const root = new T.Group();
  root.rotation.order = "ZXY";
  root.rotation.x = 0.32;
  root.rotation.z = T.MathUtils.degToRad(34);
  scene.add(root);
  const uniforms = {
    core: { value: 0.49 },
    span: { value: 2.05 },
    bend: { value: 1 },
    jets: { value: 1 },
    hue: { value: 0 },
    clockTime: { value: 0 },
    spin: { value: 0 },
    charge: { value: 0 },
    kick: { value: 0 },
    burstAge: { value: 0 },
    burst: { value: 1 },
    streak: { value: 1 },
  };
  const layers: Three.Mesh<Three.BufferGeometry, Three.ShaderMaterial>[] = [];
  function add<G extends Three.BufferGeometry>(
    geometry: G,
    vertexShader: string,
    fragmentShader: string,
  ) {
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = layers.length + 1;
    mesh.frustumCulled = false;
    material.depthTest = false;
    layers.push(mesh);
    root.add(mesh);
    return mesh;
  }

  const lensUniforms = {
    core: uniforms.core,
    lens: { value: 1 },
    pixels: { value: new T.Vector2() },
    focal: { value: new T.Vector2() },
    backgroundFrame: { value: null as Three.Texture | null },
  };
  const lensMaterial = new T.ShaderMaterial({
    uniforms: lensUniforms,
    vertexShader: lensVertex,
    fragmentShader: lensFragment,
    transparent: true, // After the opaque studio, before the black-hole layers.
    blending: T.NoBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const lensPlane = new T.Mesh(new T.PlaneGeometry(2, 2), lensMaterial);
  lensPlane.frustumCulled = false;
  lensPlane.renderOrder = -1;
  let lensStrength = 1;
  let frame: Three.FramebufferTexture | undefined;
  let resolve: Three.WebGLRenderTarget | undefined;
  lensPlane.onBeforeRender = (renderer, _scene, view) => {
    lensUniforms.lens.value = !camera || view === camera ? lensStrength : 0;
    if (!lensUniforms.lens.value) return;
    const target = renderer.getRenderTarget();
    const pixels = lensUniforms.pixels.value;
    const projection = view.projectionMatrix.elements;
    lensUniforms.focal.value.set(projection[0], projection[5]);
    if (target) pixels.set(target.width, target.height);
    else renderer.getDrawingBufferSize(pixels);
    const { x: w, y: h } = pixels;
    const type = target?.texture.type ?? T.UnsignedByteType;
    if (target && target.samples > 0) {
      if (resolve && resolve.texture.type !== type) {
        resolve.dispose();
        resolve = undefined;
      }
      resolve ??= new T.WebGLRenderTarget(w, h, { type, depthBuffer: false });
      resolve.setSize(w, h);
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const source = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
      const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      renderer.setRenderTarget(resolve);
      try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      } finally {
        renderer.setRenderTarget(target);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
      }
      lensUniforms.backgroundFrame.value = resolve.texture;
    } else {
      if (!frame || frame.image.width !== w || frame.image.height !== h || frame.type !== type) {
        frame?.dispose();
        frame = new T.FramebufferTexture(w, h);
        frame.type = type;
        frame.minFilter = frame.magFilter = T.LinearFilter;
      }
      renderer.copyFramebufferToTexture(frame);
      lensUniforms.backgroundFrame.value = frame;
    }
  };
  root.add(lensPlane);

  // A subdivided strip per particle family, with immutable seeds shared by all frames.
  let state = 731;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  function strips(count: number, segments: number, seeded = true) {
    const plane = new T.PlaneGeometry(2, 2, segments);
    const geometry = new T.InstancedBufferGeometry();
    geometry.setIndex(plane.index);
    geometry.setAttribute("position", plane.attributes.position);
    geometry.setAttribute("uv", plane.attributes.uv);
    if (seeded) {
      const seeds = Float32Array.from({ length: count * 4 }, random);
      geometry.setAttribute("seed", new T.InstancedBufferAttribute(seeds, 4));
    }
    geometry.instanceCount = count;
    return geometry;
  }
  add(
    new T.PlaneGeometry(4.4, 7),
    projection +
      `
    varying vec2 point;
    varying float jetScale;
    void main() {
      orient();
      point = position.xy;
      jetScale = length(modelViewMatrix[1].xy);
      gl_Position = projectDisk(point);
    }`,
    nucleus,
  );
  add(new T.PlaneGeometry(8.3, 7.4), diskVertex, diskFragment);
  const sparks = strips(360, 1);
  sparks.instanceCount = 160;
  add(sparks, sparkVertex, sparkFragment);
  const waves = add(strips(2, 160, false), waveVertex, waveFragment);
  const spray = add(strips(360, 1), burstVertex, burstFragment);
  spray.geometry.instanceCount = sparks.instanceCount;

  let speed = 1,
    interval = 3,
    radius = 0.49;
  return {
    homeOffset: new T.Vector3(0, 1.06, 6.45),
    groundY: -2.65,
    previewBounds: () =>
      new T.Box3(new T.Vector3(-2.32, -1.82, 0), new T.Vector3(2.32, 1.82, 0)),
    set(values: Values) {
      const { coreRadius, diskWidth, tilt, bend, hue, jetIntensity } = values;
      if (typeof values.lens === "number") {
        lensStrength = T.MathUtils.clamp(values.lens, 0, 1.6);
        lensPlane.visible = lensStrength > 0;
      }
      if (typeof coreRadius === "number") radius = coreRadius;
      if (typeof diskWidth === "number") uniforms.span.value = diskWidth;
      if (typeof tilt === "number")
        root.rotation.z = T.MathUtils.degToRad(tilt);
      if (typeof bend === "number") uniforms.bend.value = bend;
      if (typeof hue === "number") uniforms.hue.value = hue / 360;
      if (typeof jetIntensity === "number") uniforms.jets.value = jetIntensity;
      if (typeof values.sparks === "number") {
        sparks.instanceCount = T.MathUtils.clamp(
          Math.round(values.sparks),
          0,
          360,
        );
        spray.geometry.instanceCount = sparks.instanceCount;
      }
      if (typeof values.speed === "number") speed = values.speed;
      if (typeof values.burst === "number") uniforms.burst.value = values.burst;
      if (typeof values.interval === "number")
        interval = T.MathUtils.clamp(values.interval, 1.8, 6);
      if (typeof values.streak === "number")
        uniforms.streak.value = values.streak;
    },
    update(time: number) {
      // A shared paused frame must depend only on its URL time and controls.
      uniforms.clockTime.value = time;
      const cycle = Math.floor(time / interval);
      const age = time - cycle * interval - 0.56;
      const { smoothstep } = T.MathUtils;
      const intensity = uniforms.burst.value;
      const charge =
        smoothstep(age, -0.48, -0.05) * (1 - smoothstep(age, -0.05, 0.055));
      const kick =
        smoothstep(age, -0.025, 0.075) * (1 - smoothstep(age, 0.075, 0.52));
      uniforms.charge.value = intensity * charge;
      uniforms.kick.value = intensity * kick;
      uniforms.burstAge.value = age;
      uniforms.core.value =
        radius * (1 + intensity * (0.21 * charge - 0.16 * kick));
      // Cancel the accumulated impulse within each cycle. Editing intensity
      // after a long run should only affect the current turn.
      const surge = smoothstep(age, -0.34, 0.26) - (age + 0.56) / interval;
      uniforms.spin.value = speed * (time * 3.45 + 2.1 * intensity * surge);
      waves.visible = intensity > 0 && age >= 0 && age < 0.83;
      spray.visible = intensity > 0 && age >= 0 && age < 1.06;
    },
    dispose() {
      scene.remove(root);
      lensPlane.geometry.dispose();
      lensMaterial.dispose();
      frame?.dispose();
      resolve?.dispose();
      for (const layer of layers) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    },
  };
}
