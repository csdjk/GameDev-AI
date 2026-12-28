import * as T from "three";
import { fieldInput, interactiveSequence } from "../../../website/rendering/field-input";
import { sequence, type Host } from "../../../website/rendering/elemental";
export function createDemo(host: Host, duel = false) {
  const model = host.previewModel;
  if (!model) throw new Error("Molten Cleave requires a preview mesh");
  if (!duel) return createCut(host, model);
  // The combined scene supplies its own blade, camera and contact timing.
  const fx = sequence(host, {
    duration: 4.6,
    frame: [2.2, 2.6, 2.2],
    view: [0.37, 0.21, 1],
    extent: 3,
    fields: ["cutAngle", "cutLevel", "split", "cooling"],
  });
  const landing = { value: 0 };
  const plane = `
 uniform float landing;
 float cutY(){return baseY+cutLevel*bodyH;}
 vec2 normal2(){return spin(radians(cutAngle))*vec2(0.,1.);}
 varying float distanceToCut;
 varying vec3 source;
 `;

  for (const side of ["-1.", "1."]) {
    const cutSurface = fx.layer(
      model.geometry,
      `
 float slam=pulse(.0,.048,.061,.19);
 float brace=pulse(.78,.93,1.03,1.17);
 pos.z+=bodyH*(.19*slam-.055*brace)*sq((pos.y-baseY)/bodyH);
 pos.y-=.13*slam*(position.y-baseY);
 source=pos;
 vec2 pivot=vec2(0.,cutY());
 vec2 n=normal2();
 distanceToCut=dot(source.xy-pivot,n);
 float lift=pulse(1.19,1.87,3.17,4.32);
 float fall=pulse(2.01,3.08,3.37,4.32);
 float upper=step(0.,${side});
 float direction=n.x<0.?-1.:1.;
 pos.xy=pivot+spin(-upper*direction*(.14*lift+1.53*fall))*(source.xy-pivot);
 pos.xy+=bodyH*upper*(n*split*.18*lift+vec2(direction*.44,0.)*fall);
 pos.y+=upper*(landing*fall*fall+.044*bodyH*bell(p-3.2,.052));
 pos.z+=upper*.16*lift;
 `,
      `
 if(distanceToCut*${side}<0.)discard;
 float heat=pulse(1.14,1.23,3.23,4.29)*exp(-max(.0,p-1.42)*cooling*.71);
 vec3 n=normalize(faceN);
 float l=sat(dot(n,normalize(vec3(-.5,.79,.48))));
 float rim=pow(1.-abs(n.z),3.);
 float d=abs(distanceToCut)/bodyH;
 float stone=fbm(source.xy*24.+source.z*13.);
 float width=.003+.031*heat;
 float seam=bell(d,width)+.56*bell(d,.063*heat+.003);
 col=mix(vec3(.024,.034,.066),vec3(.69,.79,.89),l)*(.65+.27*stone)+vec3(.17,.38,.68)*rim;
 if(!gl_FrontFacing)col=mix(vec3(.071,.012,.009),tint*(.32+stone*2.6),heat);
 col+=heat*(tint*seam*2.8+vec3(2.,1.23,.41)*bell(d,width*.38)+tint*rim*.55);
 `,
      "solid",
      1,
      plane,
    );
    cutSurface.material.uniforms.landing = landing;
  }
  fx.strip(
    1,
    1,
    `
 pos.xy=spin(radians(cutAngle))*vec2((uv.x-.5)*bodyH*1.24,(uv.y-.5)*.25);
 pos.y+=cutY();pos.z=.47;
 `,
    `col=tint*1.8+vec3(1.5,.92,.4);opacity=pulse(.94,1.17,1.25,1.58)*bell(st.y-.5,.12)*smoothstep(st.x,st.x+.13,(p-.94)*4.6);`,
    "glow",
    1,
    plane,
  );
  fx.flare(
    `
 float u=max(0.,p-1.14-.26*seed.z);
 pos.xy=spin(radians(cutAngle))*vec2((seed.x-.5)*bodyH*(.32+u*1.5),u*(1.6*seed.y-u));
 pos.y+=cutY();pos.z=(seed.z-.31)*(.42+u);
 radius=vec2(.021,.055)*seed.z*step(.001,u);
 `,
    `col=2.*tint+vec3(.78,.32,.05);opacity=bell(r,.43)*pulse(1.1,1.26,1.88,2.77);`,
    218,
    plane,
  );
  const demo = fx.finish(
    (t) => Math.min(t % 4.6, 1.18) + Math.max(0, (t % 4.6) - 4.32),
  );
  // Compute the support height once per frozen pose, including changes to
  // the cutting plane while paused. No per-frame skin readback is needed.
  let angle = 0,
    level = 0,
    gap = 0,
    pose = -1,
    version = -1;
  return {
    ...demo,
    set(v: Parameters<typeof demo.set>[0]) {
      demo.set(v);
      const a = (Number(v.cutAngle) * Math.PI) / 180,
        h = Number(v.cutLevel),
        s = Number(v.split);
      if (a !== angle || level !== h || gap !== s) pose = -1;
      angle = a;
      level = h;
      gap = s;
    },
    update(t: number) {
      demo.update(t);
      if (t % 4.6 < 2.01) return;
      const points = model.geometry.getAttribute("position");
      const revision =
        "version" in points ? points.version : points.data.version;
      if (pose === revision && version === model.version) return;
      pose = revision;
      version = model.version;
      const h = model.bounds.max.y - model.bounds.min.y;
      const nx = -Math.sin(angle),
        ny = Math.cos(angle);
      const tilt = nx < 0 ? 1.67 : -1.67;
      const sin = Math.sin(tilt),
        cos = Math.cos(tilt);
      let low = Infinity;
      for (let i = 0; i < points.count; i++) {
        const x = points.getX(i),
          y = points.getY(i) - model.bounds.min.y - h * level;
        if (x * nx + y * ny >= 0) low = Math.min(low, x * sin + y * cos);
      }
      // A plane above an imported mesh can leave the moving side empty.
      landing.value =
        low === Infinity ? 0 : -low - h * (level + ny * gap * 0.18);
    },
  };
}

// Sweep the frozen triangle/plane intersections along the blade. Between
// successive endpoints the front and rear edges are linear, so two triangles
// fill each occupied interval. Winding keeps gaps between separate limbs open.
function section(
  model: NonNullable<Host["previewModel"]>,
  angle: number,
  level: number,
) {
  const { geometry, bounds } = model;
  const points = geometry.getAttribute("position"),
    index = geometry.index;
  const height = bounds.max.y - bounds.min.y,
    pivot = bounds.min.y + level * height;
  const nx = -Math.sin(angle),
    ny = Math.cos(angle);
  const direction = nx < 0 ? -1 : 1;
  const distances = new Float64Array(points.count);
  let low = Infinity,
    lowestY = Infinity,
    contact = 0,
    lowerEdge = 0,
    upperEdge = 0;
  function support(x: number, y: number) {
    // After a quarter turn the horizontal extremum is the support point.
    const bottom = -direction * x;
    const side = direction * y;
    lowestY = Math.min(lowestY, y);
    if (bottom < low) {
      low = bottom;
      contact = side;
    }
    upperEdge = Math.min(upperEdge, direction * side);
  }
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i) - pivot;
    distances[i] = x * nx + y * ny;
    if (distances[i] >= 0) support(x, y);
    else lowerEdge = Math.max(lowerEdge, x * direction);
  }
  type Edge = {
    lo: number;
    hi: number;
    z: number;
    slope: number;
    winding: number;
  };
  const events: { at: number; edge: Edge; start: boolean }[] = [];
  const vertex = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i + 2 < (index?.count ?? points.count); i += 3) {
    let a = vertex(i + 2);
    let left = 0,
      right = 0,
      front = 0,
      back = 0;
    for (let j = 0; j < 3; j++) {
      const b = vertex(i + j);
      const da = distances[a],
        db = distances[b];
      if (da >= 0 !== db >= 0) {
        const f = da / (da - db);
        const x = T.MathUtils.lerp(points.getX(a), points.getX(b), f);
        const y = T.MathUtils.lerp(points.getY(a), points.getY(b), f) - pivot;
        const z = T.MathUtils.lerp(points.getZ(a), points.getZ(b), f);
        support(x, y);
        lowerEdge = Math.max(lowerEdge, direction * x);
        const u = x * ny - y * nx;
        if (da >= 0) {
          left = u;
          front = z;
        } else {
          right = u;
          back = z;
        }
      }
      a = b;
    }
    if (Math.abs(left - right) < height * 1e-8) continue;
    const edge = {
      lo: Math.min(left, right),
      hi: Math.max(left, right),
      z: left < right ? front : back,
      slope: (back - front) / (right - left),
      winding: left < right ? 1 : -1,
    };
    events.push(
      { at: edge.lo, edge, start: true },
      { at: edge.hi, edge, start: false },
    );
  }
  events.sort((a, b) => a.at - b.at);
  const active = new Set<Edge>();
  const vertices: number[] = [];
  const at = (e: Edge, x: number) => e.z + e.slope * (x - e.lo);
  function put(e: Edge, x: number) {
    vertices.push(ny * x, pivot - nx * x, at(e, x));
  }
  for (let i = 0; i + 1 < events.length; i++) {
    const { edge, at: x, start } = events[i];
    if (start) active.add(edge);
    else active.delete(edge);
    const next = events[i + 1].at;
    if (next - x < height * 1e-8 || active.size < 2) continue;
    const middle = (x + next) * 0.5;
    const edges = Array.from(active).sort(
      (a, b) => at(a, middle) - at(b, middle),
    );
    let winding = 0,
      begin = edges[0];
    for (const e of edges) {
      if (!winding) begin = e;
      winding += e.winding;
      if (!winding) {
        put(begin, x);
        put(begin, next);
        put(e, next);
        put(e, next);
        put(e, x);
        put(begin, x);
      }
    }
  }
  const travel =
    direction * Math.max(height * 0.39, lowerEdge - upperEdge + 0.028 * height);
  return {
    vertices,
    travel,
    contact: travel + contact,
    lowestY: lowestY === Infinity ? 0 : lowestY,
    drop: low === Infinity ? 0 : -low - level * height,
  };
}

const bladePlane = /* glsl */ `
 uniform vec4 contactPoint;
 uniform vec3 travel;
 uniform float reach;
 uniform float motion;
 float cutY(){return baseY+cutLevel*bodyH;}
 vec2 tangent(){return polar(radians(cutAngle));}
 vec2 perpendicular(){vec2 axis=tangent();return vec2(-axis.y,axis.x);}
 float bladeX(float x){
   float dy=x*tangent().y;
   float margin=dy<0.?cutLevel-.06:1.057-cutLevel;
   return x*min(reach,margin/(1.03*abs(tangent().y)+.001));
 }
 vec3 alongCut(float x,float y,float z){
   return vec3(vec2(0.,cutY())+bodyH*(tangent()*x+perpendicular()*y),bodyH*z);
 }
 float hot(float d){
   float hit=smoothstep(1.052,1.137,p-.21*d);
   return hit*exp(-max(0.,p-1.49)*cooling*.82);
 }
 float impact(){return pulse(1.058,1.104,1.156,1.327);}
 vec3 melt(float f){
   return tint*vec3(1.,.36,.18)*(.42+f)+tint*1.53*f+vec3(2.2,1.43,.53)*sq(sat(f));
 }
`;

const surface =
  bladePlane +
  /* glsl */ `
 varying vec3 woundNormal;
 varying vec3 source;
 varying float side;
 uniform float tilt;
 uniform vec3 shift;
 vec3 movePiece(vec3 v,float signY){
   vec2 pivot=vec2(0.,cutY());
   if(signY>0.){
     v.xy=pivot+spin(tilt)*(v.xy-pivot);
     v+=shift;
   }
   return v;
 }
 // Burn the fallen fragment away before restoring the intact preview.
 float rebuild(vec3 v){
   float y=(v.y-baseY)/bodyH;
   return 1.-smoothstep(3.12,3.83,p)+smoothstep(3.85,4.32,p)
       -y*.69-.31*grain2((v.xy+v.z*.48)*36.);
 }
`;
function createCut(host: Host, model: NonNullable<Host["previewModel"]>) {
  const fx = sequence(host, {
    duration: 4.6,
    frame: [2.81, 2.6, 2.2],
    view: [0.31, 0.29, 1],
    extent: 4,
    fields: ["cutAngle", "cutLevel", "split", "cooling"],
  });
  const shift = new T.Vector3(),
    travel = new T.Vector3();
  const tilt = { value: 0 },
    reach = { value: 1 },
    motion = { value: 1 };
  for (const sign of [-1, 1]) {
    const shell = fx.layer(
      model.geometry,
      `
      source=position;side=${sign}.;
      pos=movePiece(source,side);
      woundNormal=normalMatrix*(side>0.?vec3(spin(tilt)*normal.xy,normal.z):normal);
    `,
      `
      vec2 local=(source.xy-vec2(0.,cutY()))/bodyH;
      float d=dot(local,perpendicular());
      if(d*side<0.)discard;
      float remaining=side>0.&&p>3.12?rebuild(source):1.;
      if(remaining<0.)discard;
      float s=dot(local,tangent());
      vec3 n=normalize(woundNormal);
      float light=sat(dot(n,normalize(vec3(-.51,.84,.47))));
      vec3 toEye=normalize(cameraPosition-point3);
      float rim=pow(1.-sat(abs(dot(n,toEye))),3.);
      vec3 metal=mix(vec3(.019,.033,.071),vec3(.52,.65,.83),light)*(.78+.22*light);
      metal+=vec3(.18,.34,.64)*rim+.28*pow(sat(dot(n,normalize(vec3(-.52,.58,.68)))),26.);
      float h=hot(s)*(1.-smoothstep(3.76,4.28,p));
      // Let the moving blade light the silhouette before it reaches the seam.
      float key=bell(p-1.12-.17*s,.16);
      float dark=motion*pulse(.71,1.052,1.16,1.53);
      metal*=1.-.89*dark;
      metal+=vec3(.13,.43,.87)*rim*(.48+dark);
      float reflected=bell(d,.22)*(.21+.83*rim+.57*sat(-sign(d)*dot(n.xy,perpendicular())));
      col=(gl_FrontFacing?metal:metal*.34)+tint*reflected*(1.72*key+.66*h);
      col+=tint*rim*(1.31*impact()+.35*h);
      if(h>0.&&abs(d)<.164){
        vec2 coord=vec2(s*42.+source.z*13.,d*73.);
        float terrain=fbm(coord);
        float scales=grain2(coord*3.2+terrain);
        float border=abs(d)-.036*h*(terrain+.26*scales-.28);
        float cut=bell(max(.0,border),.002+.009*h);
        float slag=smoothstep(.0,.017,border)*(1.-smoothstep(.023,.071,border));
        float ember=bell(terrain-.48,.061)*scales;
        col*=1.-.83*slag;
        col+=h*(melt(cut)*cut*.77+slag*tint*(.17+1.76*ember)+tint*bell(d,.063)*.27);
        float oxide=bell(border-.03,.016)*smoothstep(.15,.55,terrain);
        col+=mix(vec3(.08,.12,.48),vec3(.67,.123,.034),scales)*oxide*h*(1.-.64*cut);
      }
      // Fissures travel out from the fresh edge, then dim back into the shell.
      if(h>.0&&abs(d)<.24){
        vec2 slab=vec2(s*25.+source.z*12.,d*29.);
        float fault=fbm(slab+.86*fbm(slab*1.67));
        float crack=bell(fault-.458,.014+.27*fwidth(fault));
        float falloff=bell(d,.089+.058*h);
        col+=melt(.56)*falloff*crack*h*smoothstep(1.12,1.62,p)*.92;
      }
      col+=tint*bell(remaining,.064)*pulse(3.12,3.24,4.24,4.32)*2.;
    `,
      "solid",
      1,
      surface,
    );
    Object.assign(shell.material.uniforms, {
      tilt,
      reach,
      motion,
      shift: { value: shift },
      travel: { value: travel },
    });
  }
  const cap = fx.layer(
    new T.BufferGeometry(),
    `
    side=id*2.-1.;source=position;pos=movePiece(position,side);
  `,
    `
    vec2 local=(source.xy-vec2(0.,cutY()))/bodyH;
    if(side>0.&&(p>=3.82||rebuild(source)<0.))discard;
    if(p>=3.82&&rebuild(source)>0.)discard;
    vec2 uvp=vec2(dot(local,tangent()),source.z/bodyH);
    float h=hot(uvp.x);
    float swirl=fbm(uvp*17.+vec2(-p*.42,p*.23));
    float strata=fbm(uvp*vec2(24.,83.)+vec2(1.4,2.7)*swirl);
    float line=bell(strata-.54,.056);
    float core=smoothstep(.17,.85,.54*swirl+.54*strata+.21*line+.49*h-.29);
    float crust=smoothstep(.18,.65,strata)*(.36+.64*swirl);
    float dross=bell(strata-.32,.071)*smoothstep(.16,.39,swirl);
    float meniscus=bell(strata-.588,.016+.24*fwidth(strata));
    col=vec3(.087,.057,.068)*crust+melt(core*sqrt(h))*(.08+1.33*h);
    col=col*(1.-.51*dross)+vec3(1.81,.84,.27)*meniscus*h*line;
  `,
    "solid",
    2,
    surface,
  );
  cap.visible = false;
  // Both ends of each strand start on a real intersection edge. As the
  // upper piece moves, the neck thins and the lower end breaks free.
  const count = 25;
  const threads = fx.strip(
    count,
    10,
    `
    float age=p-1.25;
    float release=.11+.57*seed.y;
    float fall=max(0.,age-release);
    float v=uv.x;
    float stretch=sat(age/release);
    float snap=smoothstep(.0,.105,fall);
    vec3 end=movePiece(anchor,1.);
    pos=mix(anchor,end,mix(v,1.,snap*(1.-.33*(1.-v))));
    pos.y-=bodyH*(.023*stretch*sin(3.14159*v)+fall*fall*2.5*(1.65-.65*v));
    pos.z+=bodyH*(.036*stretch*sin(3.14159*v)+.31*fall);
    float width=.0034+.008*seed.z;
    float neck=1.-(.77-.31*snap)*sin(3.14159*v)+.87*bell(v-.11,.084)*snap;
    pos.xy+=tangent()*(uv.y-.5)*bodyH*width*neck;
    alpha=smoothstep(.0,.12,age)*(1.-smoothstep(.11,.32,fall));
  `,
    `
    if(point3.y<baseY)discard;
    col=melt(.63+.26*st.x);
    opacity=alpha*bell(st.y-.5,.4);
  `,
    "glow",
    1,
    surface + "varying float alpha;",
  );
  const anchors = new T.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  );
  threads.geometry.setAttribute("anchor", anchors);
  threads.visible = false;
  // Shed embers from the dissolving surface, then draw them back to the
  // original pose. The same noise field locates the moving burn edge.
  const ash = fx.flare(
    `
    float restore=step(3.82,p);
    float edge=rebuild(anchor);
    float dist=dot(anchor.xy-vec2(0.,cutY()),perpendicular());
    float f=sat(.24+mix(-edge,edge,restore)*2.2);
    float travelTime=mix(f,1.-f,restore);
    pos=movePiece(anchor,1.-restore);
    pos.xz+=polar(2.4*id+1.3*travelTime)*bodyH*(.028+.14*seed.z)*travelTime;
    pos.y+=bodyH*(.055+.29*seed.x)*travelTime;
    radius=bodyH*vec2(.006,.016)*(.37+seed.y)*sin(3.14159*f)
      *step(.0,dist)*pulse(3.13,3.24,4.2,4.32);
  `,
    `
    col=melt(.77);
    opacity=bell(r,.45)+glint(q)*.31;
  `,
    340,
    surface,
  );
  fx.attach(ash);
  addBlade(fx);
  addShock(fx);
  addBasalt(fx);
  const input = fieldInput(host, (point, local) => {
    const height = Math.max(.001, model.bounds.max.y - model.bounds.min.y);
    local.set(point.x / height, (point.y - model.bounds.min.y) / height);
    return Math.abs(local.x) < .69 && local.y > .12 && local.y < .89;
  }, 0, 4.6, 4.6);
  const uniforms = cap.material.uniforms;
  const demo = interactiveSequence(
    fx.finish((t) => Math.min(t % 4.6, 1.18) + Math.max(0, (t % 4.6) - 4.32)),
    uniforms, input,
  );
  const ease = T.MathUtils.smoothstep;
  const eye = new T.Vector3(),
    offset = new T.Vector3();
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let angle = 0,
    level = 0,
    lowestY = 0,
    gap = 0,
    revision = -1,
    version = -1,
    phase = 0,
    restAngle = 0,
    restLevel = 0;
  return {
    ...demo,
    timeline: {
      ...demo.timeline,
      advance(time: number, delta: number) {
        // Press to wind up, release to strike. A paused study keeps its
        // current phase so both sides of the actual cut can be inspected.
        if (input.pressed && delta > 0 && !reduced?.matches) return .936;
        return demo.timeline.advance(time, delta);
      },
    },
    set(v: Parameters<typeof demo.set>[0]) {
      demo.set(v);
      restAngle = Number(v.cutAngle);
      restLevel = Number(v.cutLevel);
      gap = Number(v.split);
    },
    update(t: number) {
      demo.update(t);
      const p = t % 4.6;
      const field = input.field;
      if (p < phase && field.z > .09) field.set(0, 0, 0, 0);
      // Keep the cut latched after release. Rebuild the cross section only
      // when its plane or the sampled model pose has actually changed.
      const degrees = field.w
        ? T.MathUtils.clamp(restAngle + 78 * field.x, -48, 48)
        : restAngle;
      const radians = T.MathUtils.degToRad(degrees);
      const y = field.w ? T.MathUtils.clamp(field.y - field.x * Math.tan(radians), .25, .78) : restLevel;
      if (angle !== radians || level !== y) revision = -1;
      angle = radians;
      level = y;
      uniforms.cutAngle.value = degrees;
      uniforms.cutLevel.value = level;
      phase = p;
      ash.visible = p >= 3.13 && p < 4.32;
      cap.visible = p >= 1.245 && p < 4.26;
      threads.visible = p >= 1.25 && p < 2.26;
      if (!cap.visible) {
        tilt.value = 0;
        shift.set(0, 0, 0);
        return;
      }
      const points = model.geometry.getAttribute("position");
      const current =
        "version" in points ? points.version : points.data.version;
      if (revision !== current || version !== model.version) {
        const cut = section(model, angle, level);
        cap.geometry.dispose();
        cap.geometry.setAttribute(
          "position",
          new T.Float32BufferAttribute(cut.vertices, 3),
        );
        const sections = cut.vertices.length / 18;
        const batch = threads.geometry as T.InstancedBufferGeometry;
        batch.instanceCount = sections ? anchors.count : 0;
        if (sections) {
          for (let i = 0; i < anchors.count; i++) {
            const j =
              18 * Math.floor(((i + 0.5) / anchors.count) * sections) +
              (i % 3 ? 9 : 0);
            anchors.setXYZ(
              i,
              cut.vertices[j],
              cut.vertices[j + 1],
              cut.vertices[j + 2],
            );
          }
          anchors.needsUpdate = true;
        }
        travel.set(cut.travel, cut.drop, cut.contact);
        lowestY = cut.lowestY;
        version = model.version;
        revision = current;
      }
      if (p >= 3.82) {
        tilt.value = 0;
        shift.set(0, 0, 0);
        return;
      }
      const h = model.bounds.max.y - model.bounds.min.y;
      const lift = 1 - (1 - ease(p, 1.245, 1.72)) ** 2;
      const fall = T.MathUtils.clamp((p - 1.89) / 0.81, 0, 1);
      const tip = ease(p, 1.73, 2.69);
      const kick = Math.sin(
        Math.PI * T.MathUtils.clamp((p - 2.7) / 0.23, 0, 1),
      );
      const separation = lift * gap * h * 0.148;
      const roll = 0.115 * lift + (Math.PI / 2 - 0.115) * tip - 0.052 * kick;
      tilt.value = -Math.sign(travel.x) * roll;
      // For a rotation within one quadrant the weighted minima bound every
      // vertex, including the freshly cut edges. The bound is exact at rest.
      const floor =
        (travel.y + level * h) * Math.sin(roll) -
        lowestY * Math.cos(roll) -
        level * h;
      const rise =
        Math.cos(angle) * separation * (1 - fall * fall) +
        travel.y * fall * fall +
        h * (0.056 * 4 * fall * (1 - fall) + 0.044 * kick);
      shift.set(
        -Math.sin(angle) * separation * (1 - tip) +
          travel.x * ease(p, 1.68, 2.52),
        Math.max(floor, rise),
        0.043 * h * lift,
      );
    },
    renderShot(
      camera: T.PerspectiveCamera,
      target: T.Vector3,
      render: () => void,
    ) {
      const portrait = 1 - ease(camera.aspect, 0.69, 1.43);
      reach.value = 1 - 0.53 * portrait;
      motion.value = reduced?.matches ? 0 : 1;
      if (reduced?.matches) return render();
      const p = phase,
        h = model.bounds.max.y - model.bounds.min.y;
      eye.copy(camera.position);
      const weight = ease(
        offset.subVectors(eye, target).length() / h,
        1.32,
        2.24,
      );
      const charge = ease(p, 0.52, 1.04) * (1 - ease(p, 1.04, 1.26));
      const split = ease(p, 1.14, 1.55) * (1 - ease(p, 3.31, 4.22));
      const close = ease(p, 1.33, 1.9) * (1 - ease(p, 1.94, 2.55));
      const follow = ease(p, 1.75, 2.78) * (1 - ease(p, 3.15, 3.82));
      const a = Math.max(0, p - 1.115),
        b = Math.max(0, p - 2.7);
      const recoil = Math.sin(48 * a) * Math.exp(-11 * a);
      camera.position.addScaledVector(
        offset,
        weight *
          ((-0.073 + 0.14 * portrait) * charge +
            (0.046 + 0.073 * portrait) * split +
            (-0.117 + 0.056 * portrait) * close +
            0.071 * recoil +
            0.13 * follow),
      );
      camera.position.x +=
        weight * (0.057 * h * recoil + 0.58 * travel.x * follow);
      camera.position.y +=
        weight *
        h *
        (0.048 * split -
          0.071 * follow +
          0.022 * Math.sin(b * 53) * Math.exp(-13 * b));
      camera.updateMatrixWorld();
      try {
        render();
      } finally {
        camera.position.copy(eye);
        camera.updateMatrixWorld();
      }
    },
  };
}

// A swept edge in the actual cutting plane. Its two ends turn away from the
// viewer while the hot belly of the blade crosses in front of the target.
const sweep =
  bladePlane +
  /* glsl */ `
 float advance(){return smoothstep(.959,1.254,p);}
 vec3 arcPoint(float u, float inset, float rise){
    float a=(u-.5)*2.28;
    float taper=sin(3.14159*u);
    float x=sin(a)*(1.14-.13*inset);
    float z=-.49+(.68-.34*inset)*cos(a);
    float curl=.13*sq(sin(a))-.059*a+.038*sin(5.*a)*inset*taper;
    float slope=.05*(1.-cos(a))+.117*inset;
    return alongCut(bladeX(x),rise+curl+slope*taper,z);
 }
`;
function addBlade(fx: ReturnType<typeof sequence>) {
  // Opening the geometry with the advancing tip keeps the leading edge
  // pointed. A hot narrow lip casts a much broader red, torn wake.
  fx.strip(
    1,
    88,
    `
    float u=uv.x*advance();
    float tip=sin(3.14159*uv.x);
    float width=pow(max(.0,tip),.56)*(.87+.62*uv.x);
    float end=smoothstep(1.24,1.99,p);
    float v=uv.y-.21;
    pos=arcPoint(u,v*width*(.98+.37*end),.018*end);
  `,
    `
    float u=st.x,v=st.y-.21;
    float age=max(.0,p-1.096-.24*(u-.5));
    float n=fbm(vec2(5.7*u-3.7*age,7.2*v+sin(13.*u)*.33));
    float grain=grain2(vec2(18.*u-11.*age,49.*v+n*2.7));
    float tip=smoothstep(.0,.086,u)*(1.-smoothstep(.96,1.,u));
    float thin=.022+fwidth(v)*.55;
    float lip=bell(v,thin);
    float flame=bell(v,.122)*(.64+.42*n);
    float erosion=n+.31*grain-.82*v-.56*age;
    float veil=smoothstep(.08,.33,erosion)*smoothstep(-.2,-.013,v);
    float strokes=bell(v-.42+.19*n,.028)*grain;
    float exit=smoothstep(.12,.58,abs(u-.5));
    float fade=1.-smoothstep(.105+.28*exit,.58+.71*exit,age);
    col=tint*vec3(1.72,.30,.08)*(.43+.83*grain)+melt(.73)*flame+
       vec3(3.6,3.5,2.3)*lip+tint*2.6*strokes;
    opacity=tip*fade*sat(lip+flame+veil*.73+strokes)*smoothstep(.96,1.037,p);
  `,
    "glow",
    8,
    sweep,
  );
  // Sparse scalloped tongues carry the sweep out to the sides after contact.
  fx.strip(
    32,
    18,
    `
    float start=seed.x*.77;
    float u=start+(.09+.21*seed.z)*uv.x;
    float age=sat((p-1.014-.17*start)/1.21);
    u=min(.999,u+age*(.12+.14*seed.y));
    float taper=sin(uv.x*3.14159);
    float w=(.11+.43*seed.z)*taper*(uv.y-.5);
    float depth=(.14+.84*seed.y)*sin(u*3.14159);
    float bend=(seed.z-.24)*(.058+.26*age)*(1.-uv.x);
    pos=arcPoint(u,depth+w,bend+age*(seed.y-.56)*.16);
    strand=u;
  `,
    `
    float age=p-1.04-.24*strand;
    float edges=abs(st.y-.5);
    float noise=fbm(vec2(st.x*4.4-age*5.1,st.y*4.+id));
    float mask=smoothstep(.17,.51,noise+.21-.61*edges-.41*age);
    float linger=smoothstep(.046,.41,abs(strand-.5));
    float show=smoothstep(-.048,.047,age)*(1.-smoothstep(.11+.36*linger,.62+.64*linger,age));
    col=mix(tint*vec3(1.92,.32,.18),melt(.84),bell(edges,.135)*noise);
    opacity=.76*mask*show*bell(edges,.36)*sin(st.x*3.14159)*(1.-smoothstep(.91,1.,strand));
  `,
    "glow",
    2,
    sweep + "varying float strand;",
  );
  // The trailing blades split away at different angles and fade from root to tip.
  fx.strip(
    8,
    64,
    `
    float u=uv.x*advance();
    float side=mod(id,2.)*2.-1.;
    float f=smoothstep(1.09,2.22,p);
    float w=sin(3.14159*u);
    float off=(.024+.072*seed.x)*side*(.48+f)*w;
    float twist=.066*sin(6.*u+id)*f*w;
    float edge=(uv.y-.5)*(.006+.017*seed.z)*w;
    pos=arcPoint(u,off*1.57,off+twist+edge);
  `,
    `
    float a=p-1.08-.26*(st.x-.5);
    float n=grain2(vec2(st.x*12.-a*3.,id));
    float split=smoothstep(.03,.32,abs(st.x-.5));
    float taper=sin(3.14159*st.x);
    col=mix(melt(.62),vec3(.33,1.21,2.71),step(6.5,id));
    opacity=pulse(.997,1.19,1.35,2.19)*bell(st.y-.5,.25)*taper*
       (.28+.72*split)*smoothstep(.22,.51,n+.31-a*.52);
  `,
    "glow",
    1,
    sweep,
  );

  fx.flare(
    `
    float f=advance();
    pos=arcPoint(f,.0,.0);
    radius=bodyH*vec2(.4,.32)*pulse(.36,.96,1.16,1.42)*(.51+.46*impact());
  `,
    `
    vec2 v=spin(-radians(cutAngle)-.3*p)*q;
    col=melt(.92);
    opacity=(glint(v)+.32*bell(r,.23)+.42*glint(spin(.79)*v))*pulse(.41,.87,1.15,1.37);
  `,
    1,
    sweep,
  );
  // Pull a spray of sparks into the ignition point before the sweep.
  fx.strip(
    9,
    26,
    `
    float f=sat((p-.26-.17*seed.z)/.64);
    float t=mix(f*f,f,uv.x);
    float angle=id*2.4+t*2.1;
    vec2 dir=polar(angle);
    vec2 ray=dir*((.12+.29*seed.y)*(1.-t)+(uv.y-.5)*.026*uv.x*sin(3.14159*f));
    ray.x=(ray.x*.72+.52*(1.-t))*reach;
    ray.y-=.25*(1.-t);
    vec3 point=arcPoint(0.,0.,0.);
    pos=point+vec3(ray.x,ray.y*.76,(.36+.22*seed.x)*(1.-t))*bodyH;
    power=sin(3.14159*f);
  `,
    `
    col=melt(.24+.48*st.x);
    opacity=sq(st.x)*power*bell(st.y-.5,.34);
  `,
    "glow",
    1,
    sweep + "varying float power;",
  );
  fx.strip(
    64,
    5,
    `
    float f=sat((p-.29*seed.y-.19)/(.44+.19*seed.x));
    float u=1.-max(0.,f-(1.-uv.x)*.23);
    vec2 dir=polar(id*2.4+u*.87);
    vec2 ray=(dir*(.12+.18*seed.z)+vec2(.18,-.19))*u*u;
    ray+=vec2(-dir.y,dir.x)*.006*(uv.y-.5)*sin(3.14159*f)*uv.x;
    pos=arcPoint(0.,0.,0.)+vec3(ray.x*reach,ray.y,.24*u*(seed.z-.5))*bodyH;
  `,
    `col=melt(.71);opacity=st.x*pulse(.19,.68,.91,1.05);`,
    "glow",
    1,
    sweep,
  );
  addImpact(fx);
  // Fragments tangential to the cut, with a second short burst on landing.
  fx.strip(
    296,
    5,
    `
    float ground=step(211.5,id);
    float start=mix(1.055+.113*seed.x,2.7,ground);
    float duration=mix(.39+.93*seed.z,.28+.42*seed.z,ground);
    float u=sat((p-start-.115*seed.y)/duration);
    float f=max(0.,u-(1.-uv.x)*(.026+.15*seed.x)*(1.-u*.77));
    float dir=sin(id*2.4)>-.48?1.:-1.;
    float speed=.22+.72*hash(vec2(id,9.));
    float x=mix(.37*(seed.x-.5)+dir*f*speed,(seed.x-.48)*f*1.17,ground);
    float y=f*(1.06*seed.y-.17-f*.72);
    float z=(sin(id*7.3)*.5)*(.17+.72*f);
    pos=alongCut(x,y,z);
    if(ground>.5)pos=vec3(travel.z+x*bodyH,baseY+bodyH*.76*f*(1.-f)*seed.y,bodyH*z);
    vec2 velocity=tangent()*dir*speed+perpendicular()*(1.06*seed.y-.17-f*1.44);
    if(ground>.5)velocity=vec2((seed.x-.48)*1.17,.76*(1.-2.*f)*seed.y);
    pos.xy+=normalize(vec2(-velocity.y,velocity.x))*bodyH*(uv.y-.5)*(.0022+.0076*seed.y)*uv.x*sin(3.14159*u);
  `,
    `
    if(point3.y<baseY)discard;
    float ground=step(211.5,id);
    float life=sat((p-mix(1.055+.113*seed.x,2.7,ground)-.115*seed.y)/mix(.39+.93*seed.z,.28+.42*seed.z,ground));
    col=melt(st.x*(1.-.6*life));
    opacity=st.x*(1.-smoothstep(.48,.98,life));
  `,
    "glow",
    1,
    bladePlane,
  );
  fx.flare(
    `
    float u=sat((p-1.134-.37*seed.z)/(.52+.85*seed.y));
    pos=alongCut((seed.x-.5)*(.42+1.61*u),u*(.85*seed.y-.32*u),.13+.64*(seed.z-.5)*u);
    radius=vec2(.007,.012)*bodyH*sin(u*3.14159)*(.37+seed.x);
  `,
    `col=melt(.82);opacity=bell(r,.37)+.51*glint(q);`,
    159,
    bladePlane,
  );
  fx.disk(
    `
    float age=sat((p-2.7)/.45);
    pos.xz*=bodyH*vec2(.48,.33)*(.16+.84*sqrt(age));
    pos+=vec3(travel.z,baseY+.013,.0);
  `,
    `
    float n=fbm(q*7.);
    col=melt(.41);
    opacity=(.38*bell(r,.49)+.43*bell(r-.68+.19*n,.061)*n)*pulse(2.7,2.73,2.78,3.17)
       *(1.-smoothstep(.64,1.,r));
  `,
    1,
    "glow",
    bladePlane,
  );
}

// A short ring of superheated air travels in the cutting plane. It starts
// at the point of contact, leaving the cooling edge open in the centre.
function addShock(fx: ReturnType<typeof sequence>) {
  fx.strip(
    5, 124,
    `
      float age=sat((p-1.087-.075*seed.y)/(1.13+.21*seed.z));
      float x=uv.x;
      float v=uv.y-.5;
      float a=x*tau+seed.x*tau+age*1.12;
      float r=(.1+.89*(1.-sq(1.-age)))*(.89+.14*seed.z)+v*.051;
      float u=bladeX(cos(a)*r);
      float bend=age*(.046*sin(3.*a+4.*p)+.022*sin(7.*a-1.9*p));
      pos=alongCut(u, (.04+.19*age)*(seed.x-.5)+bend+v*.024, .49*sin(a)*r);
      life=age;
    `,
    `
      float y=st.y-.5;
      float a=st.x*tau;
      float broken=grain2(polar(a)*5.+id+life*2.);
      float power=pulse(1.08,1.21,1.65,2.5)*sin(life*3.14159);
      col=mix(tint*vec3(1.2,.44,.23),melt(.91),bell(y,.103));
      opacity=(bell(y,.068)*.9+bell(y,.32)*.24)*smoothstep(.36,.81,broken)*power;
    `,
    "glow", 1, bladePlane+"varying float life;",
  );
  // A fine leading edge shows the selected strike before the arc opens.
  fx.strip(
    2, 84,
    `
      float x=uv.x-.5;
      float a=bladeX(1.81*x);
      float w=(uv.y-.5)*(.038+.029*id);
      float width=sin(uv.x*3.14159);
      pos=mix(arcPoint(0.,0.,0.),alongCut(a,w*width,.164-.43*x*x),smoothstep(0.,.27,uv.x));
      pos.y+=bodyH*.012*id*width;
    `,
    `
      float x=st.x-.5,y=st.y-.5;
      float aim=contactPoint.w*(1.-smoothstep(.12,.41,contactPoint.z));
      float bright=max(aim,pulse(.21,.925,.96,1.155));
      float initial=bell(x-(p-.69)*1.29,.111);
      col=mix(tint,melt(.92),.44*initial+.43*aim);
      opacity=sin(st.x*3.14159)*bright*(.82*bell(y,.047)+.28*bell(y,.23))*(1.-.58*id);
    `,
    "glow", 1, sweep,
  );
  // Sparks shed from the plane hit the ground, bounce once, then cool
  // into orange pinpricks. Sample the head and tail on the same parabola.
  fx.strip(
    230, 4,
    `
      float age=max(.0,p-1.124-.82*sq(seed.y));
      float x=uv.x;
      float a=max(.0,age-(1.-x)*(.023+.061*seed.z));
      float side=step(.49,seed.x)*2.-1.;
      float angle=2.4*id+sin(id*1.21)*.6;
      vec3 origin=alongCut((seed.z-.5)*.43,.008,.13*sin(id));
      float h=(origin.y-baseY)/bodyH;
      float speed=.12+.96*seed.x;
      float fall=(speed+sqrt(speed*speed+3.92*max(0.,h)))/1.96;
      float after=max(0.,a-fall);
      float up=after>0.?after*(.36+.31*seed.y-1.62*after):h+a*(speed-.98*a);
      float halfWidth=.0017+.007*sq(seed.z);
      vec2 dir=polar(angle)*(.25+.64*seed.z)+vec2(.29*side,0.);
      pos=origin;
      pos.xz+=bodyH*dir*(1.-exp(-a*1.07));
      pos.y=baseY+bodyH*(.005+max(0.,up));
      pos.xy+=bodyH*(uv.y-.5)*vec2(-cos(id),sin(id))*halfWidth;
      life=smoothstep(0.,.063,age)*(1.-smoothstep(.19,.49,max(0.,age-fall)));
    `,
    `
      col=mix(tint,melt(.93),st.x*seed.x);
      opacity=life*bell(st.y-.5,.227)*st.x;
    `,
    "glow", 1, bladePlane+"varying float life;",
  );
  fx.disk(
    `
      float a=sat((p-2.704)/.63);
      pos.xz*=bodyH*(.014+.68*(1.-sq(1.-a)));
      pos+=vec3(travel.z,baseY+.011,.0);
    `,
    `
      float strength=pulse(2.705,2.76,2.815,3.325);
      float n=grain2(polar(angle)*11.3+2.*p);
      float rim=bell(r-.91+.085*n,.009+.012*n)+.32*bell(r-.81,.06);
      col=melt(.69);
      opacity=(rim*n+.096*bell(r,.57))*strength;
    `,
    1,"glow",bladePlane,
  );
}

function addImpact(fx: ReturnType<typeof sequence>) {
  // Two fans break away from the edge on contact. Stagger their launch
  // and keep their tails short enough to leave the cut itself visible.
  fx.strip(
    42,
    8,
    `
    float a=sat((p-1.079-.069*seed.x)/(.24+.33*seed.y));
    float v=uv.x;
    float side=mod(id,3.)<.5?-1.:1.;
    float angle=(seed.z-.5)*1.38;
    vec2 axis=polar(angle)*side;
    float leading=.14+(.43+.58*seed.x)*(1.-sq(1.-a));
    float tail=(.22+.39*seed.y)*(1.-a)*(1.-v);
    float dist=max(.03,leading-tail);
    float w=(.012+.047*pow(seed.z,3.))*(uv.y-.5)*sin(3.14159*v);
    vec2 point=axis*dist+vec2(-axis.y,axis.x)*w;
    pos=alongCut(bladeX(point.x),point.y,.012+.12*seed.x-.19*dist);
    life=a;
  `,
    `
    if(point3.y<baseY)discard;
    float core=bell(st.y-.5,.19);
    col=melt(.37+.54*core);
    opacity=core*st.x*smoothstep(.0,.075,life)*(1.-smoothstep(.16,.94,life));
  `,
    "glow",
    1,
    bladePlane + "varying float life;",
  );

  // Curls of hot vapour light the back of the blade. The envelope expands
  // outwards while the fires inside it rise and fragment.
  fx.flare(
    `
    float side=mod(id,2.)*2.-1.;
    float age=p-1.16-.32*seed.x;
    float f=sat(age/(.67+.63*seed.z));
    float spread=1.-sq(1.-f);
    float x=side*(.056+spread*(.19+.62*seed.y));
    float y=.049+f*(.094+.19*seed.z)-.13*seed.y;
    pos=alongCut(bladeX(x),y,-.1-.18*seed.z);
    radius=vec2(.17,.265)*bodyH*sin(3.14159*f)*(.42+.76*seed.x);
    life=f;
  `,
    `
    vec2 v=spin(-radians(cutAngle))*q;
    vec2 flow=vec2(v.x*2.6,v.y*1.62-2.3*life)+id;
    float billow=fbm(flow+.74*grain2(flow*1.74+life));
    float density=billow+.39*(1.-r)-.31*life-.13*v.y;
    float fire=smoothstep(.52,.93,density);
    vec3 smoke=mix(vec3(.115,.084,.16),tint*vec3(.89,.41,.1),1.-life);
    col=mix(smoke,melt(fire),fire);
    opacity=.43*smoothstep(.25,.68,density)*bell(r,.72)*(1.-smoothstep(.23,.92,life));
  `,
    42,
    bladePlane + "varying float life;",
  );

  // A few dark spinning chips with hot bevels read against the plume.
  fx.layer(
    new T.IcosahedronGeometry(1, 0),
    `
    float f=sat((p-1.12-.24*seed.x)/(.68+.68*seed.y));
    float side=sin(2.4*id)>-.26?1.:-1.;
    float x=side*(.086+(.31+.52*seed.x)*f);
    float y=f*(1.36*seed.z-.17-1.04*f);
    pos*=vec3(1.,.37,.67)*bodyH*(.004+.019*sq(seed.x))*sin(3.14159*f);
    pos.xy=spin(id+6.*f)*pos.xy;
    pos.xz=spin(11.*f+3.4*id)*pos.xz;
    pos+=alongCut(x*reach,y,(.14+.6*f)*sin(id*2.4));
  `,
    `
    if(point3.y<baseY)discard;
    vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
    float edge=sat(dot(n,normalize(vec3(-.79,.47,.4))));
    float h=hot(0.);
    col=vec3(.025,.031,.063)+vec3(.26,.36,.58)*sq(n.y)+melt(edge)*h*(.12+.83*sq(edge));
  `,
    "solid",
    66,
    bladePlane,
  );

  // Project the moving radiance onto the floor during the strike.
  fx.disk(
    `
    pos.xz*=vec2(.94,.46)*bodyH;
    pos.x+=bodyH*.41*(advance()-.5);
    pos.y=baseY+.009;
  `,
    `
    float n=fbm(q*vec2(9.,25.)-vec2(2.1*p,0.));
    col=tint*vec3(1.26,.91,.48);
    opacity=(impact()*.31+.15*pulse(1.17,1.49,1.84,2.56))*
      bell(r+.23*(n-.5),.49)*(.17+n)*(1.-smoothstep(.49,1.,r));
  `,
    1,
    "glow",
    sweep,
  );
}

// A broken basalt halo behind the subject makes the selected cut visible
// outside its silhouette. Each segment stays on its own side of that plane.
function addBasalt(fx:ReturnType<typeof sequence>){
  const shard=bladePlane+/* glsl */`
    varying vec3 mineral;
    varying float charge;
    float opening(){return smoothstep(1.093,1.79,p)*(1.-smoothstep(3.15,4.26,p));}
    float heatAt(float s){
      float fuse=bell(p-1.06-.12*s,.31);
      return .16+.76*fuse+1.46*hot(s)*(1.-smoothstep(3.35,4.31,p));
    }
  `;
  fx.layer(
    new T.BoxGeometry(1,1,1,6,2,1),
    `
      float d=opening();
      float row=floor(id/30.);
      float k=mod(id,30.);
      float arm=(k+.5)*tau/30.;
      float angle=arm+radians(cutAngle)+row*.059;
      float r=.382+.082*row+.012*seed.x;
      float center=.529;
      float y=center+r*sin(angle);
      float signedHeight=(center-cutLevel)*cos(radians(cutAngle))+r*sin(arm+row*.059);
      float face=sign(signedHeight);
      float along=dot(vec2(r*cos(angle),y-cutLevel),tangent());
      float f=sat((p-1.11-.183*along-.16*seed.y)/1.59);
      float air=sin(3.14159*f);
      float fan=air*(.024+.145*seed.z*seed.z);
      float bite=.021*(1.-abs(position.x*2.))*(seed.y-.5);
      float radius=position.y*(.084-.017*row);
      float oblique=position.y*(seed.x-.5)*.044;
      vec3 block=vec3(position.x*(r+radius)*.192+oblique,radius+bite,position.z*.048);
      block.y+=position.z*seed.x*.027;
      block.yz=spin(fan*(5.+row*11.))*block.yz;
      block.xy=spin(-fan*(2.+5.*seed.y))*block.xy;
      vec2 a=polar(angle),b=vec2(-a.y,a.x);
      vec2 start=vec2(0.,center)+a*r;
      vec2 offset=d*face*perpendicular()*(.021+.048*split*seed.x);
      offset+=fan*(.9*a+.37*face*perpendicular()+.39*b);
      offset-=vec2(0.,.089*f*f*d);
      float z=-.327-.054*row+air*(seed.y-.4)*.49;
      block.xy*=1.-.31*air*row;
      vec2 q=start+offset+a*block.y+b*block.x;
      pos=vec3(q.x,max(.005,q.y),z+block.z)*bodyH+vec3(0.,baseY,0.);
      mineral=position;
      charge=heatAt(along)*(.19+.52*seed.z)+.45*d*bell(signedHeight,.26);
    `,
    `
      vec3 n=normalize(cross(dFdx(point3),dFdy(point3)));
      float lit=sat(dot(n,normalize(vec3(-.66,.73,.33))));
      float q=fbm(mineral.xy*4.+id);
      float row=step(29.5,id);
      float border=bell(mineral.y+.42,.062)*(.81+.19*q)+bell(mineral.x-.447,.046)*.41;
      float bevel=bell(mineral.y-.388,.034);
      float crust=bell(q-.458,.031+.13*fwidth(q));
      float lines=bell(fract(mineral.x*3.)-.47,.136)*smoothstep(.12,.28,mineral.y);
      vec3 iron=mix(vec3(.006,.009,.024),vec3(.168,.189,.29),lit*lit)*(.39+.71*q);
      col=iron+tint*(.34*crust+.41*bevel+.24*lines+.057+.26*pow(1.-abs(n.z),4.))*charge;
      col+=melt(.58)*border*charge*(1.-.48*row);
    `,"solid",60,shard,
  );

  // Molten streaks drawn out of the rim leave a fracture on impact.
  fx.strip(38,36,`
      float a=(id+.23)*tau/38.+radians(cutAngle);
      float b=uv.x;
      float f=sat((p-1.162-.13*seed.y)/1.55);
      float turn=(.29+.26*seed.x)*b*sin(3.14159*f);
      float r=.403+.081*seed.z+b*(.12+.267*seed.y)*sin(3.14159*f);
      vec2 axis=polar(a+turn);
      float w=(uv.y-.5)*(.008+.009*seed.z)*sin(3.14159*b);
      float fracture=grain2(vec2(b*13.,id));
      vec2 point=vec2(0.,.52)+axis*r+vec2(-axis.y,axis.x)*(w+.021*(fracture-.5));
      pos=bodyH*vec3(point,-.32+.12*b)+vec3(.0,baseY,.0);
      charge=heatAt(point.x)*sin(3.14159*f)*(1.-b);
    `,`
      if(point3.y<baseY)discard;
      col=melt(.68);
      opacity=charge*(.09+.41*bell(st.y-.5,.175));
    `,"glow",1,shard);
  fx.disk(`
      pos.xz*=bodyH*.768;
      pos+=vec3(travel.z,baseY+.004,.0);
    `,`
      float elapsed=max(.0,p-2.693);
      float ring=1.-exp(-5.*elapsed);
      float fissure=fbm(q*12.+.67*grain2(q*19.));
      float heat=bell(fissure-.463,.018+fwidth(fissure)*.31);
      float fade=smoothstep(.0,.17,elapsed)*(1.-smoothstep(.38,1.47,elapsed));
      col=melt(.36+.57*heat);
      opacity=fade*(.17*heat+.56*heat*heat+.09)*bell(r,.48)*(1.-smoothstep(ring-.19,ring,r));
    `,1,"glow",shard);
}
