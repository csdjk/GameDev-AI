import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { journalPaper, journalPrint, journalSpreads } from "./journal-print";
import { foldJournal, receivePageShadow } from "./journal-fold";

// The archived two-sided vertex program pivots around x = -5. The printed
// leaf has 96 subdivisions across the binding so the wave can bend smoothly.
export function fieldJournal(scene: T.Scene, leaf: T.ShaderMaterial, illustrated = false) {
  const objects = new T.Group();
  const owned: {dispose():void}[] = [];
  // Reuse four GPU texture bindings, including the two original shader
  // slots. Custom material maps keep ownership of their own uniforms.
  const pages = new Map<number, HTMLCanvasElement>();
  let grain:CanvasPattern | undefined;
  function printed(n: number) {
    let canvas=pages.get(n);
    if (!canvas) {
      canvas=journalPrint(n,grain??=journalPaper());
      pages.set(n,canvas);
    }
    return canvas;
  }
  function paper(n: number, reverse: boolean) {
    if (illustrated) {
      const map=new T.CanvasTexture(printed(n));
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.flipY=n===1||n===4;
      if (map.flipY) {
        map.repeat.x=-1;
        map.offset.x=1;
      }
      map.anisotropy=4;
      owned.push(map);
      return map;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 1024;
    const c = canvas.getContext("2d")!;
    const gradient = c.createLinearGradient(0,0,768,0);
    gradient.addColorStop(0, "#a89570");
    gradient.addColorStop(.1, "#f8f1dc");
    gradient.addColorStop(.9, "#fff7de");
    gradient.addColorStop(1, "#cbba91");
    c.fillStyle = gradient;
    c.fillRect(0,0,768,1024);
    if (reverse) { c.translate(768,0); c.scale(-1,1); }
    const warm = n % 2 === 0;
    c.fillStyle = "#263e44";
    c.font = "bold 24px Georgia,serif";
    c.fillText("FIELD JOURNAL    /    0" + n,72,92);
    c.fillRect(72,115,624,3);
    c.save();
    c.beginPath();
    c.rect(72,150,624,478);
    c.clip();
    c.fillStyle = warm ? "#f8ce91" : "#99ccc8";
    c.fillRect(72,150,624,478);
    c.fillStyle = warm ? "#f0532d" : "#fff7d1";
    c.beginPath();
    c.arc(warm?465:287,295,85,0,2*Math.PI);
    c.fill();
    const layers = warm ? ["#e59855","#b85c3e","#573f46","#243944"] : ["#6eacaf","#43858a","#1e5b6d","#18364e"];
    for (let layer=0;layer<4;layer++) {
      c.fillStyle = layers[layer];
      c.beginPath();
      c.moveTo(0,700);
      for (let x=0;x<=790;x+=10)
        c.lineTo(x,372+layer*66+61*Math.sin(.009*x+n+layer*1.94)+14*Math.sin(.034*x+layer)+5*Math.sin(x*.18));
      c.lineTo(790,700);
      c.fill();
    }
    c.restore();
    c.font = "italic 60px Georgia,serif";
    c.fillStyle = "#233d45";
    c.fillText(["","Blue ridges","Amber cliffs","Coastal fog","Last light"][n],72,723);
    for(let i=0;i<6;i++) c.fillRect(74,768+27*i,i===5?375:600-34*(i%3),5);
    const texture = new T.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 4;
    owned.push(texture);
    return texture;
  }
  function put(geometry:T.BufferGeometry, material:T.Material, x:number,y:number,z:number) {
    const mesh = new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    objects.add(mesh);
    owned.push(geometry);
    if (material !== leaf) owned.push(material);
    return mesh;
  }
  const leather = new T.MeshStandardMaterial({ color: 0x193b42, roughness:.54 });
  const stock = new T.MeshStandardMaterial({color:0xe6d5af,roughness:.92});
  put(new RoundedBoxGeometry(20.8,.4,14.55,3,.16),leather,0,.21,0).userData.previewOccluder=true;
  if (illustrated) {
    const stripes=new Uint8Array(64*4);
    for (let i=0;i<64;i++) {
      const v=i%4===0 ? 142 : 236;
      stripes.set([v,v,v,255],i*4);
    }
    const deckle=new T.DataTexture(stripes,1,64);
    deckle.magFilter=T.LinearFilter;
    deckle.generateMipmaps=true;
    deckle.minFilter=T.LinearMipmapLinearFilter;
    deckle.needsUpdate=true;
    owned.push(deckle);
    stock.map=deckle;
    const cloth=new T.MeshStandardMaterial({color:0xac382a,roughness:.72,side:T.DoubleSide});
    const ribbon=new T.Shape();
    ribbon.moveTo(-.42,0); ribbon.lineTo(.42,0); ribbon.lineTo(.42,2.3);
    ribbon.lineTo(0,1.86); ribbon.lineTo(-.42,2.3);
    const marker=new T.ShapeGeometry(ribbon).rotateX(Math.PI/2);
    const pos=marker.getAttribute("position");
    for(let i=0;i<pos.count;i++) pos.setY(i,-.3*Math.max(0,pos.getZ(i)-.82));
    marker.computeVertexNormals();
    put(marker,cloth,7.24,.74,6.21);
  }
  const stacks=[-1,1].map(side=>{
    const x = side*(illustrated?5:5.04);
    const block=put(new RoundedBoxGeometry(9.98,.58,13.96,3,.13),stock.clone(),x,.67,0);
    const map=paper(side<0?1:4,false);
    map.colorSpace=T.SRGBColorSpace;
    const page=new T.MeshBasicMaterial({map});
    if (illustrated) receivePageShadow(page,side,leaf);
    const surface=put(new T.PlaneGeometry(illustrated?10:9.94,illustrated?14:13.92),page,x,.97,0);
    surface.rotation.x=-Math.PI/2;
    return {side,block,surface,map};
  });
  stock.dispose();
  const foil = new T.MeshStandardMaterial({color:0xe8ae54,metalness:.68,roughness:.34});
  put(new T.CylinderGeometry(.16,.16,14.3,16),foil,0,.83,0).rotation.x=Math.PI/2;
  const geometry = new T.PlaneGeometry(10,14,96,illustrated ? 24 : 4).rotateX(-Math.PI/2);
  // The unbent vertex positions do not include the height of a turning page.
  geometry.boundingBox = new T.Box3(new T.Vector3(-5,0,-7), new T.Vector3(5,9.2,7));
  const sheet = put(geometry,leaf,5,1.02,0);
  sheet.frustumCulled=false;
  const u=leaf.uniforms;
  u._Angle.value=52;
  u._WaveLength.value=.46;
  const front=paper(2,true), back=paper(3,false);
  u._MainTex.value=front;
  // _SecTex belongs to the reverse pass and is linked by installUnityPasses.
  u._SecTex={value:back};
  const slots=[stacks[0].map,front,back,stacks[1].map];
  let current=-1;
  function pose(index:number, angle:number) {
    // Leaf i has pages 2i+2 and 2i+3. Its underside becomes the next
    // left page at exactly the same height, even when turning backwards.
    const thickness=.052;
    if (current!==index) {
      current=index;
      slots.forEach((map,i)=>{
        const image=printed(index*2+i+1);
        if (map.image!==image) { map.image=image; map.needsUpdate=true; }
      });
      for(const {side,block,surface} of stacks) {
        const height=.58+side*thickness*((journalSpreads-2)*.5-index);
        block.scale.y=height/.58;
        block.position.y=.38+height*.5;
        surface.position.y=.39+height;
      }
    }
    sheet.position.y=thickness+T.MathUtils.lerp(stacks[1].surface.position.y,stacks[0].surface.position.y,angle/180);
  }
  scene.userData.showcaseDirection = illustrated ? new T.Vector3(.2,1,.66) : new T.Vector3(.28,1,.73);
  if (illustrated) {
    pose(0,u._Angle.value);
    owned.push({dispose:foldJournal(leaf)});
    scene.userData.showcaseBounds = new T.Box3(new T.Vector3(-10.4,0,-7.3),new T.Vector3(10.4,10.9,8.6));
    const points=[new T.Vector3(7.66,.3,8.51)];
    for (const z of [-7.3,7.3]) {
      for (const x of [-10.4,10.4]) points.push(new T.Vector3(x,0,z),new T.Vector3(x,1,z));
      for (let i=0;i<=24;i++) {
        const a=i*Math.PI/24;
        points.push(new T.Vector3(10.2*Math.cos(a),1.02+10.2*Math.sin(a),z));
      }
    }
    scene.userData.showcasePoints=points;
  }
  scene.add(objects);
  return {
    journalPose: illustrated ? pose : undefined,
    dispose() { objects.removeFromParent(); pages.clear(); owned.forEach(asset=>asset.dispose()); },
  };
}
