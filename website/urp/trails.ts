import * as T from "three";
import type { Controls } from "./surfaces";
import tailMesh from "./assets/fire-tail.json";

const urls = import.meta.glob<string>("./assets/*.webp", { eager: true, query: "?url", import: "default" });
const studioYaw = Math.atan2(2.6, 3.4);
async function maps(names: string[]) {
  const loader = new T.TextureLoader();
  const loaded: T.Texture[] = [];
  try {
    for (const name of names) {
      const texture = await loader.loadAsync(urls["./assets/" + name + ".webp"]);
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.colorSpace = name === "tail-ramp" || name === "crack-stars" ? T.SRGBColorSpace : T.NoColorSpace;
      loaded.push(texture);
    }
    return loaded;
  } catch (error) {
    loaded.forEach(texture => texture.dispose());
    throw error;
  }
}

const vertex = `
  varying vec2 tc;
  varying vec3 viewWS, normalVS;
  void main() {
    tc = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.);
    viewWS = cameraPosition - worldPosition.xyz;
    normalVS = normalMatrix * normal;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

function trailEmbers(u:Controls) {
  // Sample the original ribbon vertices, keeping the sparks attached even
  // when the camera orbits. Each spark has a distinct, repeatable lifetime.
  const count=152, seeds=new Float32Array(count*3);
  const surface=tailMesh.groups[0];
  for(let i=0;i<count;i++) {
    const j=3*(surface.start+(i*251)%surface.count);
    seeds.set(tailMesh.position.slice(j,j+3),i*3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.BufferAttribute(seeds,3));
  const material=new T.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float clock,amount,emberDensity;
      varying float opacity,age;
      void main(){
        float seed=fract(float(gl_VertexID)*.61803399);
        float phase=fract(float(gl_VertexID)*.4327);
        age=fract(clock*(.54+.44*phase)+seed);
        vec3 p=position;
        p.y+=age*(.18+.43*phase);
        p.xz+=age*vec2(.18*sin(phase*94.+age*4.),.24*cos(phase*21.));
        opacity=step(seed+.0001,emberDensity)*amount*4.*age*(1.-age);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((9.+29.*phase)/max(.3,-mv.z),1.,13.);
      }`,
    fragmentShader:`uniform float rainbowRamp,flameGain;
      varying float opacity,age;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=dot(p,p);
        float grain=exp(-83.*d)+.17*exp(-16.*d);
        vec3 fire=mix(vec3(4.,2.16,.24),vec3(2.3,.08,.004),age);
        vec3 spectrum=1.24+.98*cos(age*5.+vec3(1.,3.,5.));
        gl_FragColor=vec4(mix(fire,spectrum,rainbowRamp)*flameGain,grain*opacity);
      }`,
  });
  const sparks=new T.Points(geometry,material);
  sparks.renderOrder=1;
  return sparks;
}

export async function fireTrail(u: Controls) {
  const textures = await maps(["tail-core", "tail-mist", "tail-distortion", "tail-alpha", "tail-ramp"]);
  const [core, mist, distortion, alphaNoise, ramp] = textures;
  const material = (smoke: boolean) => new T.ShaderMaterial({
    vertexShader: vertex, transparent: true, side: T.DoubleSide, depthWrite: false,
    forceSinglePass: true, defines: smoke ? { MIST: 1 } : {},
    uniforms: {...u, fireMap: {value: smoke ? mist : core}, distMap: {value: distortion},
      alphaMap: {value: alphaNoise}, rampMap: {value: ramp}},
    fragmentShader: `
      varying vec2 tc; varying vec3 viewWS, normalVS;
      uniform float clock, amount, heatWarp, flameGain, rainbowRamp;
      uniform sampler2D fireMap, distMap, alphaMap, rampMap;
      void main() {
        #ifdef MIST
          float dist = .020;
          vec2 noiseUV = tc * 5. + vec2(0., clock);
        #else
          float dist = .016 * mix(2., .5, tc.y);
          vec2 noiseUV = tc * 3. + vec2(0., clock);
        #endif
        float warp = (2. * texture2D(distMap, noiseUV).r - 1.) * dist * heatWarp * amount / .7;
        vec3 fire = texture2D(fireMap, tc + warp).rgb;
        float opacity = fire.g * texture2D(fireMap, tc).b;
        #ifdef MIST
          vec3 color = mix(vec3(.43947,.11681,.99057), vec3(1.,.04,.53), clamp((fire.r-.1)/.2,0.,1.));
          color = mix(color, vec3(1.,.47507,0.), clamp((fire.r-.3)/.2,0.,1.));
          color = mix(color, vec3(0.,.36,1.), clamp((fire.r-.5)/.2,0.,1.));
          color = mix(color, vec3(0.,1.,.6), clamp((fire.r-.7)/.3,0.,1.));
          vec3 viewVS = normalize((viewMatrix * vec4(viewWS,0.)).xyz);
          opacity *= .352 * pow(abs(dot(viewVS,normalize(normalVS))),3.);
        #else
          vec3 color = texture2D(rampMap,vec2(fire.r,.5)).rgb * 2.42;
          opacity *= texture2D(alphaMap, tc * 2. + vec2(0.,clock*.5)).r;
        #endif
        #ifdef MIST
          vec3 thermal = mix(vec3(.084,.053,.05),vec3(1.32,.13,.017),smoothstep(.25,.87,fire.r));
        #else
          vec3 thermal = mix(vec3(1.6,.041,.002),vec3(3.4,.62,.018),smoothstep(.08,.48,fire.r));
          thermal = mix(thermal,vec3(4.6,3.3,.76),smoothstep(.5,.84,fire.r));
        #endif
        color = mix(thermal,color,rainbowRamp);
        gl_FragColor = vec4(color * flameGain * .60, clamp(opacity * amount / .7,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(tailMesh.position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(tailMesh.normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(tailMesh.uv, 2));
  for (const group of tailMesh.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  const object = new T.Mesh(geometry, [material(false), material(true)]);
  // FBX-to-Unity axis conversion and the authored -82.275 degree prefab heading.
  object.rotation.y = studioYaw + Math.PI + T.MathUtils.degToRad(82.275);
  object.scale.setScalar(.81);
  object.add(trailEmbers(u));
  return {object, dispose: () => textures.forEach(t => t.dispose())};
}

// Shared by the opening, splinters and sparks, in the plane's UV units.
const riftProfile = `
  const float reach = .413;
  // The blade finishes its stroke before the two edges separate.
  float cutTime(float x) { return clock - (.215 + .14*x); }
  float spread(float x) {
    float t = clock - .455 - .088*abs(x+.12) - .035*x;
    float rise = 1.-pow(1.-clamp(t/.26,0.,1.),3.);
    return rise*(1.+.16*smoothstep(.0,.17,t)*(1.-smoothstep(.17,.69,t)));
  }
  float tooth(float x, float center, float width) {
    return max(0.,1.-abs(x-center)/width);
  }
  float fault(float x, float side) {
    float z = side > 0. ? x : -x+.083*(1.-x*x);
    float cut = .038*tooth(z,-.03,.18) - .028*tooth(z,-.28,.075)
              + .049*tooth(z,-.44,.14) + .032*tooth(z,.47,.125)
              - .037*tooth(z,.29,.062) - .021*tooth(z,.69,.055);
    return (1.-abs(x))*(.14+.04*abs(x)) + cut*(.83+.17*side)
           + .026*tooth(x,-.19,.28) - .016*tooth(x,.03,.21);
  }
  float spine(float x, float openGap) {
    float stroke = .102*x - .023*(1.-x*x);
    float shear = .031*tooth(x,.13,.28)-.035*tooth(x,-.55,.25)+.018*tooth(x,.64,.13);
    float tip = smoothstep(.57,1.,abs(x));
    return mix(stroke,x*(.136-(.053-.026*x)*tip)+shear+.004*sin(11.*x+.45*clock),openGap);
  }
`;

// A single batch of camera-facing splinters at different depths.
function riftSparks(u: Controls) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    -1,-1,0, 1,-1,0, 1,1,0, -1,1,0,
  ],3));
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.instanceCount = 164;
  geometry.boundingBox = new T.Box3(new T.Vector3(-1.6,-1.35,-.55),new T.Vector3(1.6,1.35,.55));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new T.Sphere());
  const material = new T.ShaderMaterial({
    uniforms: u, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform float clock, amount, starGain;
      ${riftProfile}
      varying vec2 p;
      varying vec3 tint;
      varying float light;
      void main() {
        float id = float(gl_InstanceID);
        vec4 seed = fract((id+.5)*vec4(.618034,.414214,.754878,.56984));
        float age = fract(seed.z + clock*(.18+.19*seed.w));
        float side = mod(id,2.)*2.-1.;
        float x = (seed.x-.5)*1.82 + side*.09*age;
        float gap = 1.-x*x;
        float openGap = spread(x);
        float dt = max(cutTime(x),0.);
        float burst = (1.-smoothstep(.04,.4,dt))*smoothstep(0.,.018,dt);
        float lift = openGap*(fault(x,side)+gap*(age*(.047+.074*seed.y)-.012*seed.w));
        float scatter = dt*(.09+.35*seed.z)*(1.-smoothstep(.32,.40,dt));
        float y = spine(x,openGap) + side*(lift+scatter);
        vec3 center = vec3(reach*x,y,(seed.y-.5)*(.045+.18*age)*(openGap+burst))*3.32;
        vec4 eye = modelViewMatrix * vec4(center,1.);
        float theta = id*2.4+clock*.8;
        vec2 axis = vec2(cos(theta),sin(theta));
        float scale = (.007+.023*seed.w*seed.w)*(1.+burst);
        eye.xy += mat2(axis,vec2(-axis.y,axis.x)) * position.xy * scale;
        gl_Position = projectionMatrix*eye;
        p = position.xy;
        light = amount*(starGain*openGap*sin(age*3.14159)*(.45+.55*seed.x)+burst*1.6);
        tint = mix(vec3(.16,.7,1.),vec3(.76,.31,1.),seed.x);
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec3 tint;
      varying float light;
      void main() {
        float core = 1.-smoothstep(.1,.56,abs(p.x)+abs(p.y)*2.);
        float glow = exp(-dot(p,p)*5.);
        gl_FragColor = vec4(tint+core,light*(core+.24*glow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.userData.previewFraming = false;
  mesh.renderOrder = 1;
  return mesh;
}

// Thin, solid chips catch the light on one facet as they tumble out of the cut.
function riftChips(u: Controls) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    -1,-.25,0, .86,-.13,0, .46,.38,0, .25,.08,.19, .18,0,-.13,
  ],3));
  geometry.setIndex([0,1,3, 1,2,3, 2,0,3, 1,0,4, 2,1,4, 0,2,4]);
  geometry.instanceCount = 48;
  geometry.boundingBox = new T.Box3(new T.Vector3(-1.8,-1.4,-.84),new T.Vector3(1.8,1.4,.84));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new T.Sphere());
  const material = new T.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float clock, amount;
      ${riftProfile}
      varying vec3 pos;
      varying vec3 tint;
      varying float opacity;
      mat2 turn(float a) {
        return mat2(cos(a),sin(a),-sin(a),cos(a));
      }
      void main() {
        float id = float(gl_InstanceID);
        vec4 seed = fract((id+.13)*vec4(.618034,.414214,.754878,.56984));
        float side = mod(id,2.)*2.-1.;
        float x = (seed.x-.5)*1.75;
        float gap = spread(x);
        float flight = max(0.,clock-.51-.09*abs(x));
        float pulse = 1.-smoothstep(.09,.61,flight);
        float wave = sin(flight*1.34+id);
        float dist = .009+(.08+.047*pulse)*seed.y*seed.y+.012*wave;
        float y = spine(x,gap)+side*gap*(fault(x,side)+dist);
        float z = (seed.w-.47)*(.27+.11*pulse)*gap;
        vec3 chip = position*(.019+.104*pow(seed.z,3.))*(1.+.32*pulse)*gap;
        chip.yz = turn(id+flight*(.4+seed.y)+pulse*2.)*chip.yz;
        chip.xy = turn(.28-side*x*.67+.42*wave+seed.w-.5)*chip.xy;
        pos = vec3(reach*x,y,z)*3.32+chip;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(pos,1.);
        tint = mix(vec3(.055,.61,1.),vec3(.67,.15,1.),seed.x);
        opacity = min(1.,amount*1.5)*smoothstep(.17,.7,gap);
      }
    `,
    fragmentShader: `
      varying vec3 pos;
      varying vec3 tint;
      varying float opacity;
      void main() {
        vec3 n = normalize(cross(dFdx(pos),dFdy(pos)));
        float glint = pow(abs(dot(n,normalize(vec3(.12,1.,.3)))),9.);
        vec3 color = vec3(.003,.004,.017) + tint*(.13*abs(n.y)+glint*2.);
        gl_FragColor = vec4(color,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.userData.previewFraming = false;
  mesh.renderOrder = 1;
  return mesh;
}

export async function starfieldCrack(u: Controls) {
  const textures = await maps(["crack-stars", "crack-noise"]);
  const material = new T.ShaderMaterial({
    vertexShader: vertex, transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    uniforms: {...u, stars: {value: textures[0]}, noiseMap: {value: textures[1]},
      studioToSource: {value: new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(-studioYaw))}},
    fragmentShader: `
      varying vec2 tc; varying vec3 viewWS;
      uniform float clock, amount, edgeWidth, starGain, parallaxDepth, ringScale;
      uniform mat4 modelMatrix;
      uniform mat3 studioToSource;
      uniform sampler2D stars, noiseMap;
      ${riftProfile}
      // Small, unevenly spaced stars. Only the brightest have diffraction spikes.
      vec3 starlight(vec2 field, float pixel) {
        vec3 seed = fract(floor(field).xyx * vec3(.1031,.1030,.0973));
        seed += dot(seed,seed.yzx+33.33);
        seed = fract((seed.xxy+seed.yzz)*seed.zyx);
        vec2 p = abs(fract(field)-.5 + .58*(seed.xy-.5));
        float r2 = dot(p,p);
        float flare = smoothstep(.94,1.,seed.z);
        float size = .009 + .019*flare;
        float footprint = size*size + .24*pixel*pixel;
        float core = exp(-r2/footprint)*size*size/footprint;
        float spike = max(pixel*.47,.011);
        float rays = exp(-min(p.x,p.y)/spike-max(p.x,p.y)*13.)*(.011/spike);
        float pulse = .7+.3*sin(clock*(1.1 + seed.y)+seed.x*47.);
        vec3 color = mix(vec3(.39,.68,1.),vec3(1.,.72,.48),seed.y*seed.y);
        return color * pulse * seed.z * seed.z *
          (core*3.6 + flare*(rays*2.2 + .34*exp(-r2*86.)));
      }

      void main() {
        vec2 uv = tc - .5;
        float strength = amount/.7;
        float x = uv.x/reach;
        float taper = max(0.,1.-x*x);
        float openGap = spread(x);
        float y = uv.y-spine(x,openGap);
        // The two lips share their endpoints but shear past each other.
        vec2 flow = vec2(uv.x, y*.8 + .12*clamp(16.*y,-1.,1.));
        float curl = texture2D(noiseMap,flow*vec2(.63,1.)+vec2(-.043,.022)*clock).r-.5;
        float grain = texture2D(noiseMap,flow*vec2(2.5,3.)+vec2(.087,.04)*clock).r-.5;
        float tear = (.045*curl+.019*grain+.006*sin(10.*x+.85*clock))*strength;
        float halfGap = (fault(x,sign(y)) + taper*tear)*openGap;
        float d = max(abs(y)-halfGap,abs(uv.x)-reach);
        float px = clamp(.5*fwidth(d),.00046,.008);
        float width = (.0019+.0011*curl)*edgeWidth*min(strength,1.)*(.42+.58*taper);
        float inner = 1.-smoothstep(-width-px,-width+px,d);
        float outer = 1.-smoothstep(width-px,width+px,d);

        // Intersect the local viewing ray with layers behind the cut. Soften
        // the grazing denominator so a side view never races off to infinity.
        vec3 eye = normalize(viewWS * mat3(modelMatrix));
        vec2 ray = eye.xy * inversesqrt(eye.z*eye.z+.20);
        vec2 offset = ray*parallaxDepth;
        float impact = smoothstep(.46,.62,clock)*(1.-smoothstep(.62,1.02,clock));
        vec2 q = uv - vec2(-.01,-.074) - offset*.19;
        float r = length(q);
        float radius = ringScale*(.071 + .012*impact);
        float radial = r-radius;
        vec2 bend = q*(.92*radius*radius/max(.58*radius*radius,dot(q,q)));
        vec2 travel = vec2(.019*clock, .016*sin(clock*.72));
        vec2 field = uv-.40*offset + travel-bend*.74;
        vec2 drift = field+vec2(.003,-.002)*clock;
        float clouds = texture2D(noiseMap,drift*1.3).r;
        float detail = texture2D(noiseMap,drift*4.+clouds*.18).r;
        vec2 points = (uv-.09*offset + travel*1.85)*14.;
        vec2 distant = (uv-1.03*offset + travel*.42-bend)*36.;
        float pixel = length(fwidth(points))*.707;
        float distantPixel = length(fwidth(distant))*.707;

        // A tapered blade, its hot leading point and the cooling incision.
        float margin = min(.5-abs(uv.x), .25-abs(uv.y));
        float fade = smoothstep(0.,.032,margin);
        float flash = 0.;
        vec3 blade = vec3(0.);
        if (clock < .58) {
          float dt = cutTime(x);
          float head = dt*reach/.14;
          float line = abs(y);
          float trail = smoothstep(-.003,.002,dt)*(1.-smoothstep(.02,.22,dt));
          float incision = smoothstep(-.001,.003,dt)*(1.-smoothstep(.38,.87,clock))*(1.-openGap);
          float light = exp(-abs(head)*32.-line*59.);
          float core = 1.-smoothstep(.0007,.0007+px*2.4+trail*.004,line);
          float halo = exp(-line*77.);
          float spark = exp(-abs(head)*380.-line*29.)+exp(-abs(head)*26.-line*620.);
          float mark = max(trail,incision*(.42+.45*taper))*smoothstep(0.,.065,.455-abs(uv.x));
          float wing = clamp(dt*5.,0.,1.);
          float arc = .046*wing*(2.-wing);
          float smear = exp(-abs(y-arc*.35)*49.)+.6*exp(-abs(y-arc)*620.);
          float sweep = smear*trail*smoothstep(0.,.05,wing)*smoothstep(0.,.1,.46-abs(uv.x));
          flash = clamp((core+.72*halo)*mark+light+spark+.78*sweep,0.,1.)*smoothstep(.035,.066,clock);
          blade = mix(vec3(.05,.45,1.),vec3(.68,.2,1.),smoothstep(-1.,1.,x))*(.68+halo);
          blade += vec3(.75,.94,1.)*(core*3.+light*4.+spark*3.+sweep*.32);
        }
        if (openGap <= 0.) {
          if (flash*fade < .001) discard;
          gl_FragColor = vec4(blade,flash*fade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        // The original directional sky is the far background.
        vec3 view = normalize(studioToSource * viewWS);
        view.z = -view.z;
        vec3 w = pow(abs(view),vec3(10.));
        w /= w.x+w.y+w.z;
        // Keep weights well-defined even when viewed from behind.
        float depth = smoothstep(0.,1.,parallaxDepth);
        w = mix(vec3(0.,0.,1.),w,depth);
        view.xy = mix(vec2(-uv.x,.32-uv.y),view.xy,depth);
        view.xy += bend*.95;
        view.xy += vec2(.048,-.024)*(1.-smoothstep(.4,1.23,clock));
        vec3 galaxy = texture2D(stars,view.yz).rgb*w.x + texture2D(stars,view.xz).rgb*w.y +
          texture2D(stars,view.xy).rgb*w.z;
        float energy = .73+.27*sin(x*8.-clock*1.4+curl*4.);
        float z = x*sign(y);
        float fork = .079*tooth(z,-.48,.265)+.043*tooth(z,.34,.22)+.045*tooth(z,.66,.126);
        float arc = d - (.011*taper+fork+.018*curl*taper)*openGap;
        float streak = (1.-smoothstep(.0004,.0004+px*1.7,abs(arc))) * smoothstep(-.33,.29,grain+curl);
        float thread = abs(abs(y)-openGap*(.173*taper+.038*tooth(z,-.79,.21)+tear*.37));
        streak += (1.-smoothstep(.00025,.00025+px*1.5,thread)) * smoothstep(.14,.53,clouds) * taper;
        float glow = exp(-max(0.,d)*66.);
        float tip = exp(-abs(abs(uv.x)-(reach-.007))*43. - abs(y)*235.);
        glow += tip;
        float crust = 1.-smoothstep(.001,.005,d-(.003+.022*grain+fork*.38)*openGap*taper);
        // A fan of short, radial streaks escapes only on the opening beat.
        float rays = 0.;
        if (impact > 0.) {
          float angle = atan(uv.y,uv.x+.00001);
          float spokes = .5+.5*sin(angle*73.+sin(angle*17.)*2.3);
          float fan = 1.-smoothstep(.71,1.,length(uv*vec2(2.05,4.1)));
          rays = impact*pow(spokes,6.)*exp(-max(0.,d)*17.)*fan*(.62+.38*sin(31.*angle));
        }
        float alpha = mix(amount*((.87+impact)*glow+1.3*streak+.96*crust+rays)*energy, 1., outer);
        alpha = mix(flash,clamp(alpha,0.,1.),smoothstep(0.,.09,openGap))*fade;
        if (alpha < .001) discard;

        float hue = smoothstep(-.8,.7,x+.32*sin(x*7.-clock*.56)+curl+.24*clamp(y*50.,-1.,1.));
        vec3 edge = mix(vec3(.027,.45,1.),vec3(.51,.056,1.),hue);
        float lane = field.y+.19*field.x+.095+.025*sin(14.*field.x)+.074*(clouds-.5)+.027*(detail-.5);
        float band = exp(-abs(sin(lane*8.))*4.7) * smoothstep(.19,.8,clouds*.74+detail*.46);
        vec3 nebula = mix(vec3(.43,.065,.88),vec3(.038,.49,1.),smoothstep(-.15,.14,field.x));
        vec3 sky = galaxy * vec3(.19,.37,.77) + nebula * (.48*band+.032*clouds);
        sky += vec3(1.,.46,.24)*band*band*.94 + starlight(points,pixel)*1.42;
        sky += starlight(distant,distantPixel)*1.48;
        // A narrow corona and an inclined, asymmetric stream across the shadow.
        float ring = exp(-abs(radial)*660.);
        float corona = exp(-abs(radial)*93.);
        float disk = q.y+.28*q.x+.015*exp(-q.x*q.x*270.);
        float falloff = exp(-abs(q.x)*8.5);
        float light = (ring*2.7+corona*.68)*(.68-.55*q.x/max(r,.001));
        float shadow = smoothstep(-.001,.001,radial);
        float bandDist = disk+.009*sin(q.x*22.+.7)*falloff;
        float stream = exp(-abs(bandDist)*93.)*(.67+.33*sin(877.*bandDist+detail*6.+clock*2.));
        vec3 gold = vec3(1.,.31,.092);
        sky *= shadow*(1.-corona*.63);
        float orb=atan(q.y,q.x+.000001);
        float knots=.5+.5*cos(orb*5.-clock*2.8+detail*5.);
        float innerRing=exp(-abs(radial+.0028)*1270.);
        sky += gold*light*(.48+.71*detail+.36*knots);
        sky += vec3(1.24,.67,.36)*innerRing*knots;
        sky += vec3(.55,.28,1.1)*corona*knots*knots*.41;
        sky += gold*falloff*(exp(-abs(bandDist)*580.)*3.2+stream*1.7+exp(-abs(disk)*52.)*.28)
             *(.37+1.3*clouds)*(.24+.76*shadow);
        // A recessed secondary lip catches light inside the nearer edge.
        float fold = d + taper*(.025+.012*sin(x*11.+clock)+.036*curl);
        float glint = exp(-abs(fold)*410.)*smoothstep(.28,.69,detail);
        sky = vec3(.001,.002,.012) + sky*starGain;
        sky += edge*amount*(.48*glint+.66*exp(-abs(d)*165.)+.11*exp(-abs(d)*32.));
        vec3 rim = (edge*1.95+vec3(.44,.74,1.)*energy)*(.8+grain);
        vec3 rock = mix(edge,vec3(.003,.002,.013),crust);
        vec3 color = sky*inner + rim*(1.+impact*2.)*(outer-inner) +
          (rock+edge*streak*2.+tip+impact*edge*glow+rays)*(1.-outer);
        gl_FragColor = vec4(mix(blade,color,smoothstep(0.,.09,openGap)),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  // Keep the central half of the source UVs while framing the visible aperture.
  const geometry = new T.PlaneGeometry(3.32,1.66);
  const uv = geometry.getAttribute("uv");
  for (let i=0; i<uv.count; i++) uv.setY(i,uv.getY(i)*.5+.25);
  const object = new T.Mesh(geometry,material);
  object.rotation.y = studioYaw + .21;
  object.add(riftChips(u),riftSparks(u));
  return {object, dispose: () => textures.forEach(t => t.dispose())};
}
