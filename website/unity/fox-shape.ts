import * as T from "three";

// Cross sections are in the local frame of a limb, the head, or one of the
// tail joints. The main fox and its echoes share one topology and one coat.
type V = [number,number,number];
type Ink = [number,number,number,number];
type Ring = [number,number,number,number,number,Ink,number?];
const snow:Ink=[1,.985,.9,0], ash:Ink=[.49,.71,.84,0], pearl:Ink=[.91,.98,1,0];
const ember:Ink=[1,.36,.115,.12], vermilion:Ink=[.95,.148,.105,.08];
const blue:Ink=[.073,.212,.34,0], coal:Ink=[.022,.038,.11,0];
const jade:Ink=[.04,.83,.96,.72], gold:Ink=[1,.62,.112,.64], flare:Ink=[1,.98,.73,1];

const foreLength=.318, shinLength=.332, segments=14;
const tailStart=18, bones=tailStart+segments*3;
const tau=Math.PI*2;

export function foxShape() {
  const rest:number[]=[], links:number[]=[], colors:number[]=[], faces:number[]=[];
  function vertex(p:V,ink:Ink,bone:number){
    rest.push(...p);colors.push(...ink);links.push(bone);
    return links.length-1;
  }
  function tube(bone:number,axis:"x"|"y",profile:Ring[],steps=12,belly?:Ink) {
    const at=links.length;
    const last=profile.length-1;
    const forward=profile[last][axis==="x"?0:1]>profile[0][axis==="x"?0:1];
    for (const [x,y,z,h,w,ink,joint=bone] of profile) {
      for(let j=0;j<steps;j++){
        const a=tau*j/steps,c=Math.cos(a),s=Math.sin(a);
        const point:V=axis==="x"?[x,y+h*c,z+w*s]:[x+h*c,y,z+w*s];
        vertex(point,belly&&c<-.43?belly:ink,joint);
      }
    }
    // d/dθ × d/dx is outward along a positive X spine.
    const winding=(axis==="x")===forward;
    for(let i=0;i<last;i++)for(let j=0;j<steps;j++){
      const a=at+steps*i+j,b=at+steps*i+(j+1)%steps;
      if(winding)faces.push(a,b,a+steps,b,b+steps,a+steps);
      else faces.push(a,a+steps,b,b,a+steps,b+steps);
    }
  }
  // Small inset planes sit on the eyes, ear lining and cheek markings.
  function facet(bone:number,c:Ink,points:V[]){
    const first=vertex(points[0],c,bone);
    for(let j=1;j<points.length;j++)vertex(points[j],c,bone);
    for(let j=2;j<points.length;j++) faces.push(first,first+j-1,first+j);
  }
  function bead(bone:number,center:V,rx:number,ry:number,rz:number,c:Ink) {
    const [x,y,z]=center;
    const section:Ring[]=[];
    for(let j=0;j<8;j++){
      const a=(j/7-.5)*Math.PI;
      section.push([x+rx*Math.sin(a),y,z,ry*Math.cos(a),rz*Math.cos(a),c]);
    }
    tube(bone,"x",section,10);
  }

  // Spine, haunches, tucked waist, ruff and throat.
  tube(0,"x",[
    [-.69,.104,0,0,0,blue],[-.63,.102,0,.133,.124,ash],
    [-.49,.076,0,.231,.202,pearl],[-.33,.082,0,.206,.18,pearl],
    [-.155,.101,0,.173,.157,pearl],[.04,.081,0,.186,.166,pearl],
    [.27,.058,0,.213,.19,snow],[.463,.071,0,.249,.2,snow],
    [.596,.128,0,.196,.17,pearl],[.665,.208,0,.128,.118,ash],
    [.732,.267,0,0,0,blue],
  ],20,ash);
  tube(0,"y",[
    [.484,-.114,0,.145,.146,ash],[.492,.023,0,.211,.192,snow],
    [.526,.158,0,.185,.191,snow],[.59,.246,0,.164,.183,pearl],
    [.664,.33,0,.151,.153,ash],[.676,.399,0,.081,.084,blue],
  ],16);
  for (const s of [-1,1]) {
    for (let j=0;j<6;j++) {
      const y=.013+j*.062,x=.518+.014*j,z=s*(.12+.038*Math.sin(.67*j));
      tube(0,"x",[
        [x-.172-.097*Math.sin(.5*j),y+.088,z*1.21,0,0,ash],
        [x-.094,y+.017,z,.081,.052,j%2?pearl:ash],
        [x,y,z*.93,.065,.066,snow],[x+.097,y+.04,z*.82,0,0,snow],
      ],7);
    }
  }

  // Narrow flank markings taper into the tail root.
  for(const s of [-1,1]){
    for(let j=0;j<3;j++) {
      const x=-.387+j*.14, z=(.197-.012*j)*s;
      facet(0,j===0?blue:j===1?vermilion:gold,
        [[x-.118,.17,z],[x+.09,.079,z],[x+.05,.069,z],[x+.025,.032,z]]);
    }
    tube(0,"x",[
      [-.23,.33,.2*s,0,0,jade],[.031,.267,.196*s,.046,.02,vermilion],
      [.184,.286,.191*s,.044,.02,vermilion],[.328,.239,.224*s,.036,.021,ember],
      [.46,.201,.233*s,.039,.018,gold],[.572,.18,.21*s,.027,.02,vermilion],
    ],6);
  }

  // The tapered muzzle, oversized swept ears and high cheek tufts read
  // in silhouette even when the head is foreshortened in a turn.
  tube(1,"x",[
    [.466,.353,0,0,0,blue],[.555,.357,0,.16,.171,ash],
    [.709,.359,0,.207,.216,pearl],[.799,.357,0,.204,.209,snow],
    [.908,.329,0,.143,.166,pearl],[.958,.309,0,.092,.126,snow],
    [1.087,.29,0,.055,.066,snow],[1.128,.308,0,0,0,ash],
  ],20,snow);
  bead(1,[1.095,.317,0],.046,.039,.057,coal);
  bead(1,[1.1,.345,.021],.019,.008,.017,pearl);
  for(const s of [-1,1]){
    const sign=(points:V[]):V[]=>points.map(([x,y,z])=>[x,y,z*s] as V);
    tube(1,"y",[
      [.644,.433,.137*s,.144,.092,ash],[.639,.516,.155*s,.128,.083,pearl],
      [.593,.642,.207*s,.064,.046,snow],[.559,.718,.24*s,.031,.024,blue],
      [.536,.779,.257*s,0,0,coal],
    ],9);
    facet(1,blue,sign([[.548,.747,.264],[.594,.498,.267],[.753,.492,.231]]));
    facet(1,vermilion,sign([[.559,.718,.271],[.614,.513,.271],[.742,.509,.242]]));
    facet(1,gold,sign([[.587,.629,.272],[.648,.525,.272],[.712,.527,.253]]));
    for(let j=0;j<3;j++){
      const y=.21+j*.059;
      tube(1,"x",[
        [.39+.052*j,y+.091,.235*s,0,0,j===2?jade:ash],
        [.595,y+.027,.193*s,.063,.051,ash],
        [.73,y,.181*s,.08,.069,snow],[.819,y+.027,.121*s,0,0,pearl],
      ],8);
    }
    facet(1,vermilion,sign([[.579,.302,.248],[.726,.27,.254],[.8,.304,.212],[.697,.297,.255]]));
    facet(1,ember,sign([[.635,.242,.249],[.742,.235,.245],[.771,.264,.24]]));
    // Almond-shaped dark eyelid with an inset fire-gold iris.
    facet(1,coal,sign([[.764,.422,.222],[.869,.399,.21],[.956,.351,.153],[.896,.317,.201],[.854,.329,.218]]));
    facet(1,vermilion,sign([[.772,.465,.213],[.854,.429,.197],[.927,.383,.183],[.858,.407,.209]]));
    facet(1,gold,sign([[.82,.391,.231],[.88,.382,.222],[.942,.35,.177],[.891,.329,.21],[.857,.342,.229]]));
    facet(1,coal,sign([[.872,.383,.235],[.898,.364,.223],[.888,.329,.219]]));
    bead(1,[.864,.364,.242*s],.01,.011,.01,flare);
    facet(1,coal,sign([[.942,.286,.139],[1.101,.281,.075],[1.03,.266,.102]]));
    // A lacquered collar, one small bell and a thread swept by the wind.
    bead(0,[.651,.153,.167*s],.064,.064,.062,blue);
    bead(0,[.657,.148,.197*s],.041,.043,.045,gold);
    bead(0,[.661,.153,.231*s],.021,.022,.02,jade);
  }
  tube(0,"y",[
    [.559,.129,0,.17,.211,blue],[.568,.15,0,.181,.214,gold],
    [.573,.202,0,.175,.211,vermilion],[.576,.216,0,.17,.211,ember],
  ],20);
  for(const s of [-1,1]){
    facet(1,vermilion,[[.788,.553,0],[.88,.48,s*.046],[.972,.373,0]]);
    facet(1,gold,[[.838,.532,0],[.89,.48,s*.021],[.936,.426,0]]);
  }

  for (let i=0;i<4;i++){
    const joint=2+i*4, fore=i<2, r=fore?.111:.134;
    const h=fore?foreLength:.334;
    tube(joint,"y",[
      [0,.082,0,.026,.021,ash],[0,0,0,r*1.18,r*.94,snow],
      [.014,-.096,0,r,r*.87,pearl],
      [0,-h*.75,0,.071,.062,ash],[0,-h,0,.058,.05,blue],
      [0,-h-.04,0,0,0,blue],
    ],11);
    const shin=fore?shinLength:.226;
    tube(joint+1,"y",[
      [0,.059,0,0,0,blue],[0,.006,0,.067,.063,ash],
      [0,-.068,0,.052,.046,blue],[0,-.104,0,.047,.044,coal],
      [0,-shin+.062,0,.04,.038,coal],[0,-shin+.042,0,.044,.04,gold],
      [0,-shin+.023,0,.042,.038,coal],[0,-shin,0,.032,.032,blue],
    ],9);
    if(!fore)tube(joint+2,"y",[
      [0,.049,0,0,0,blue],[0,0,0,.052,.047,coal],
      [0,-.112,0,.039,.036,blue],[0,-.156,0,.036,.035,coal],
    ],9);
    tube(joint+3,"x",[
      [-.055,0,0,0,0,blue],[-.02,.004,0,.049,.046,coal],
      [.032,.0,0,.04,.05,blue],[.092,-.009,0,.032,.046,ash],[.131,-.019,0,0,0,jade],
    ],9);
  }
  const tailLength=(strand:number)=>strand===0?1.59:1.362;
  for (let strand=0;strand<3;strand++) {
    const sections:Ring[]=[];
    const first=tailStart+segments*strand;
    for(let j=0;j<segments;j++){
      const u=j/(segments-1);
      const r=(strand===0?.176:.131)*(.35+.76*Math.sin(Math.pow(u,1.17)*Math.PI))*(1-Math.pow(u,6));
      const c= j===0?blue:j<4?ash:j===4?pearl:j<9?snow:j===9?ash:j===10?jade:j<12?pearl:jade;
      sections.push([-u*tailLength(strand),0,0,r,r*.76,c,first+j]);
    }
    tube(first,"x",sections,13);
    // Pairs of separate swept tufts give the plume a torn contour.
    for(let i=4;i<segments-3;i+=2) {
      const [x,,,radius,,,bone]=sections[i];
      for(const s of [-1,1]){
        const tip=sections[i+2];
        tube(first,"x",[
          [x+.023,s*radius*.63,0,radius*.21,radius*.31,i>8?jade:ash,bone],
          [x-.06,s*radius*.88,0,radius*.19,radius*.26,pearl,bone],
          [tip[0],s*radius*1.19,.02*s,0,0,i>7?jade:snow,first+i+2],
        ],6);
      }
    }
  }

  const index=new T.BufferAttribute(new Uint16Array(faces),1);
  const pigment=new T.Float32BufferAttribute(colors,4);
  const template=new T.BufferGeometry();
  template.setAttribute("position",new T.Float32BufferAttribute(rest,3));
  template.setIndex(index);
  template.computeVertexNormals();
  const restNormals=template.getAttribute("normal").array;
  template.dispose();

  // Each echo evaluates the same closed-form skeleton at a different time.
  // The vertex buffers remain allocated throughout the animation.
  const transforms=new Float32Array(bones*5);
  function bone(id:number,x:number,y:number,z:number,angle:number) {
    const k=id*5;
    transforms[k]=x;
    transforms[k+1]=y;
    transforms[k+2]=z;
    transforms[k+3]=Math.cos(angle);
    transforms[k+4]=Math.sin(angle);
  }
  bone(0,0,0,0,0);
  function stride(phase:number){
    for(let i=0;i<4;i++){
      const first=2+i*4,fore=i<2,s=i%2?1:-1;
      const x=fore?.407:-.466, y=fore?.051:.081, z=s*(fore?.136:.121);
      const a=phase+(fore?0:Math.PI-.36)+s*.57;
      const lift=Math.max(0,-Math.sin(a));
      const reach=(fore?.401:.52)*Math.cos(a)+(fore?.016:-.061);
      const ankle=fore?0:.156;
      const hock=.09+.95*Math.cos(a)+.22*lift;
      const dx=reach-ankle*Math.sin(hock);
      const dy=.594+y-.189*lift-.087*Math.cos(a)**2-ankle*Math.cos(hock);
      // Two-link IK with opposite elbow and knee bends.
      const upper=fore?foreLength:.334, lower=fore?shinLength:.226;
      const d=T.MathUtils.clamp(Math.hypot(dx,dy),Math.abs(upper-lower)+.001,upper+lower-.001);
      const pitch=Math.atan2(dx,dy);
      const elbow=(fore?-1:1)*Math.acos((d*d+upper*upper-lower*lower)/(2*d*upper));
      const proximal=pitch+elbow;
      const distal=pitch-(fore?-1:1)*Math.acos((d*d+lower*lower-upper*upper)/(2*d*lower));
      bone(first,x,y,z,proximal);
      const kx=x+upper*Math.sin(proximal),ky=y-upper*Math.cos(proximal);
      bone(first+1,kx,ky,z,distal);
      const hx=kx+lower*Math.sin(distal),hy=ky-lower*Math.cos(distal);
      bone(first+2,hx,hy,z,hock);
      bone(first+3,hx+ankle*Math.sin(hock),hy-ankle*Math.cos(hock),z,-.56*lift-.12*Math.cos(a));
    }
  }

  function rig(time:number,phase:number,boost:number) {
    const nod=-.043+.069*Math.sin(phase-.42)+.116*boost;
    bone(1,.59*(1-Math.cos(nod))+.27*Math.sin(nod),.27*(1-Math.cos(nod))-.59*Math.sin(nod),0,nod);
    stride(phase);
    for(let strand=0;strand<3;strand++) {
      const s=strand===0?0:strand===1?1:-1;
      const span=tailLength(strand)/(segments-1);
      let x=-.457,y=.092,z=s*.036;
      for(let j=0;j<segments;j++){
        const u=j/(segments-1);
        const lift=.39+s*.333+.107*Math.cos(2*time*tau/3+s*.73)+.164*boost;
        const angle=-lift-.42*Math.sin(3*tau*time/3-5.6*u+s*.71)-.63*Math.pow(u,4);
        const c=Math.cos(angle),d=Math.sin(angle);
        bone(tailStart+strand*segments+j,x+c*u*tailLength(strand),y+d*u*tailLength(strand),z,angle);
        x-=span*c;
        y-=span*d;
        z+=span*(s*.223+.17*Math.cos(2*tau*time/3-5.3*u+s*.82));
      }
    }
  }
  return function skin() {
    const geometry=new T.BufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute("fur",pigment);
    const coords=new Float32Array(rest.length), normals=new Float32Array(rest.length);
    const position=new T.BufferAttribute(coords,3).setUsage(T.DynamicDrawUsage);
    const normal=new T.BufferAttribute(normals,3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute("position",position);
    geometry.setAttribute("normal",normal);
    function pose(time:number,boost:number){
      const phase=8*tau*time/3+.085;
      rig(time,phase,boost);
      for(let i=0,k=0;i<links.length;i++,k+=3){
        const b=5*links[i],c=transforms[b+3],s=transforms[b+4];
        coords[k]=transforms[b]+c*rest[k]-s*rest[k+1];
        coords[k+1]=transforms[b+1]+s*rest[k]+c*rest[k+1];
        coords[k+2]=transforms[b+2]+rest[k+2];
        normals[k]=c*restNormals[k]-s*restNormals[k+1];
        normals[k+1]=s*restNormals[k]+c*restNormals[k+1];
        normals[k+2]=restNormals[k+2];
      }
      position.needsUpdate=normal.needsUpdate=true;
      return phase;
    }
    pose(0,0);
    return {geometry,pose};
  };
}
