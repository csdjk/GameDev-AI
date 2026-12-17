import { sequence, type Host } from "../../../website/rendering/elemental";
export function createDemo(host: Host, duel = false) {
  const model = host.previewModel;
  if (!model) throw new Error("Molten Cleave requires a preview mesh");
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
 ${
   duel
     ? `
 float slam=pulse(.0,.048,.061,.19);
 float brace=pulse(.78,.93,1.03,1.17);
 pos.z+=bodyH*(.19*slam-.055*brace)*sq((pos.y-baseY)/bodyH);
 pos.y-=.13*slam*(position.y-baseY);
 `
     : ""
 }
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
