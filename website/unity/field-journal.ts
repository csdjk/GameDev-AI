import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// The archived two-sided vertex program pivots around x = -5. The printed
// leaf has 96 subdivisions across the binding so the wave can bend smoothly.
export function fieldJournal(scene: T.Scene, leaf: T.ShaderMaterial) {
  const objects = new T.Group();
  const owned: {dispose():void}[] = [];
  function paper(n: number, reverse: boolean) {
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
  for(const side of [-1,1]) {
    const x = side*5.04;
    put(new RoundedBoxGeometry(9.98,.58,13.96,3,.13),stock.clone(),x,.67,0);
    const map=paper(side<0?1:4,false);
    map.colorSpace=T.SRGBColorSpace;
    put(new T.PlaneGeometry(9.94,13.92),new T.MeshBasicMaterial({map}),x,.97,0).rotation.x=-Math.PI/2;
  }
  stock.dispose();
  const foil = new T.MeshStandardMaterial({color:0xe8ae54,metalness:.68,roughness:.34});
  put(new T.CylinderGeometry(.16,.16,14.3,16),foil,0,.83,0).rotation.x=Math.PI/2;
  const geometry = new T.PlaneGeometry(10,14,96,4).rotateX(-Math.PI/2);
  // The unbent vertex positions do not include the height of a turning page.
  geometry.boundingBox = new T.Box3(new T.Vector3(-5,0,-7), new T.Vector3(5,9.2,7));
  const sheet = put(geometry,leaf,5,1.02,0);
  sheet.frustumCulled=false;
  const u=leaf.uniforms;
  u._Angle.value=52;
  u._WaveLength.value=.46;
  u._MainTex.value=paper(2,true);
  // _SecTex belongs to the reverse pass and is linked by installUnityPasses.
  u._SecTex={value:paper(3,false)};
  scene.userData.showcaseDirection = new T.Vector3(.28,1,.73);
  scene.add(objects);
  return () => { objects.removeFromParent(); owned.forEach(asset=>asset.dispose()); };
}
