import type * as Three from "three";
import { bankDistance, bridges, cellSize, columns, obstacles, river, rows } from "./expedition";

type Library = typeof Three;

// Each texel describes the same cell used for pathfinding. R = signed distance
// from the bank, G = dirt track, B = contact shadow, A = east-bank sandstone.
export function landscapeTexture(T: Library) {
  const pixels = new Uint8Array(columns * rows * 4);
  const tracks = [
    [[0,39],[18,36],[32,47],[28,66],[36,77],[60,82],[85,76],[126,76],[143,61],[176,67]],
    [[21,0],[34,17],[31,44]], [[28,66],[18,92],[23,112],[40,128]],
    [[57,0],[61,23],[56,43],[52,69],[60,82],[60,112],[80,108],[99,111],[135,111],[139,128]],
    [[60,23],[93,24],[127,24],[145,15],[158,25],[176,26]],
    [[79,24],[73,41],[90,59],[85,76],[79,93],[80,108]],
    [[126,24],[116,43],[115,58],[119,76],[116,101],[126,111]],
    [[149,15],[146,40],[137,59],[143,61],[133,79],[143,87],[155,108],[176,106]],
  ];
  const byte = (n:number) => Math.round(255 * Math.max(0,Math.min(1,n)));
  for (let y=0;y<rows;y++) for (let x=0;x<columns;x++) {
    const i = (x+y*columns)*4, u=x+.5, v=y+.5;
    let road=Infinity, shadow=0;
    for (const track of tracks) for (let j=1;j<track.length;j++) {
      const [a,b]=track[j-1], dx=track[j][0]-a, dy=track[j][1]-b;
      const t=Math.min(1,Math.max(0,((u-a)*dx+(v-b)*dy)/(dx*dx+dy*dy)));
      road=Math.min(road,(u-a-t*dx)**2+(v-b-t*dy)**2);
    }
    for (const r of obstacles) {
      const dx=Math.max(0,r.x-u+1.1,u-r.x-r.w-1.1);
      const dy=Math.max(0,r.y-v+1.6,v-r.y-r.h-1.6);
      shadow=Math.max(shadow,1-(dx*dx+dy*dy)/14);
    }
    pixels[i]=byte(.5+bankDistance(u,v)/24);
    pixels[i+1]=byte(1-Math.sqrt(road)/4);
    pixels[i+2]=byte(shadow);
    pixels[i+3]=byte((u-122)/28+Math.sin(v*.087)*.25);
  }
  const texture=new T.DataTexture(pixels,columns,rows,T.RGBAFormat);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Bake the small faceted props once. All parts of a tree or tower read the
// same visibility sample, so no crown floats above the fog without its trunk.
export function expeditionScenery(T: Library, visibility: Three.Texture, memory: {value:number}) {
  const xyz:number[]=[], colors:number[]=[], anchors:number[]=[];
  const box=new T.BoxGeometry(), stone=new T.DodecahedronGeometry(1,0);
  const fir=new T.ConeGeometry(1,1,7), trunk=new T.CylinderGeometry(.8,1,1,6);
  const color=new T.Color(), point=new T.Vector3();
  let seed=1634;
  const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  let anchorX=0, anchorY=0, solid=0;
  const anchor=(x:number,y:number,wall=false)=>{
    anchorX=x/columns; anchorY=y/rows; solid=Number(wall);
  };
  function part(shape:Three.BufferGeometry, paint:number, x:number,y:number,z:number,
                sx:number,sy:number,sz:number,angle=0, light=1) {
    color.setHex(paint).multiplyScalar(light);
    const pos=shape.getAttribute("position"), idx=shape.index;
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let i=0;i<(idx?.count ?? pos.count);i++){
      point.fromBufferAttribute(pos,idx ? idx.getX(i) : i);
      const dx=point.x*sx, dz=point.z*sz;
      xyz.push((x+dx*c-dz*s-columns*.5)*cellSize,(y+point.y*sy)*cellSize,
        (z+dz*c+dx*s-rows*.5)*cellSize);
      colors.push(color.r,color.g,color.b);
      anchors.push(anchorX,anchorY,solid);
    }
  }
  function pine(x:number,z:number,h:number) {
    const hue=random(), rotation=random()*6.28;
    part(trunk,0x75543b,x,1.6,z,.44,3.2,.44);
    for (let i=0;i<3;i++) {
      const tint=hue<.18?0x689237:hue<.55?0x238459:0x276e55;
      const width=h*(.31-i*.054);
      part(fir,tint,x,h*(.41+i*.21),z,width,h*(.52-i*.045),width,rotation+i*.2,.55+i*.37);
    }
  }
  for (const r of obstacles) {
    const horizontal=r.w>r.h, length=Math.max(r.w,r.h), width=Math.min(r.w,r.h);
    const count=Math.ceil(length/(r.kind==="fort"?4:3.5)), step=length/count;
    for (let i=0;i<count;i++) {
      const along=(i+.5)*step;
      anchor(r.x+(horizontal?along:.5),r.y+(horizontal?.5:along),true);
      const x=r.x+(horizontal?along:width/2),z=r.y+(horizontal?width/2:along);
      if (r.kind==="fort") {
        const tower=i===0 || i===count-1, h=tower?7.3:4.3+random()*.8;
        const a=tower?width+.8:step-.08, b=tower?width+.8:width*.71;
        const sx=horizontal?a:b,sz=horizontal?b:a;
        part(box,0x59635f,x,h*.5,z,sx,h,sz);
        part(box,0x929582,x,h,z,sx+.34,.65,sz+.34);
        if(tower){
          part(box,0x45535a,x,h+.38,z,sx-.85,.20,sz-.85);
          for(const dx of [-1,1]) for(const dz of [-1,1])
            part(box,0xb1a182,x+dx*(sx/2-.62),h+.93,z+dz*(sz/2-.62),1.25,1.4,1.25);
        } else {
          part(box,0xa79c7e,x,h+.63,z,horizontal?1.4:b-.6,.94,horizontal?b-.6:1.4);
        }
      } else {
        const lines=Math.max(1,Math.round(width/3.6));
        for(let j=0;j<lines;j++){
          const side=((j+.5)/lines-.5)*width;
          const px=x+(horizontal?0:side)+random()*1.6-.8;
          const pz=z+(horizontal?side:0)+random()*1.6-.8;
          if(r.kind==="pines") pine(px,pz,5.4+random()*4.8);
          else {
            const h=2.8+random()*5, tint=x>115?0xa55f3e:0x7a8992;
            part(stone,tint,px,h*.27,pz,3+random(),h*.72,3.3,random()*5,.76+random()*.58);
            part(stone,0xd4bc98,px+1.6,.6,pz+1.4,1.8,1.65,1.4,random()*3);
          }
        }
      }
    }
  }
  for(const y of bridges){
    const center=Math.round(river(y));
    for(let i=-10;i<10;i++){
      const x=center+i+.5;
      anchor(x,y);
      part(box,0x8f542c,x,.36,y,.94,.57,8,0,.82+random()*.38);
      for(const side of [-1,1]){
        const z=y+3.8*side;
        part(box,0x9f7038,x,1.28,z,1,.42,.42);
        if(i%4===0 || i===9) part(box,0x503424,x,.92,z,.76,2.25,.76);
      }
    }
  }
  // Small stones and understory mark the banks and trails without creating
  // phantom blockers in otherwise traversable meadow cells.
  for(let i=0;i<580;i++){
    const x=random()*(columns-2)+1,z=random()*(rows-2)+1;
    const bank=bankDistance(x,z);
    if(bank<.65 || bridges.some(y=>Math.abs(y-z)<5 && bank<6)) continue;
    anchor(x,z);
    const size=.26+random()*.68;
    if(bank<2 || x>136)
      part(stone,0x98815b,x,.1,z,size,size*.75,size*.9,random()*4);
    else {
      part(fir,0x517b36,x,.4,z,size,size*1.65,size,random()*5);
      part(fir,0x829440,x+size,.3,z,size*.64,size,size*.7);
    }
  }
  for (const shape of [box,stone,fir,trunk]) shape.dispose();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute("fogAnchor",new T.Float32BufferAttribute(anchors,3));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.93});
  material.onBeforeCompile=shader=>{
    shader.uniforms.visibility={value:visibility};
    shader.uniforms.memory=memory;
    shader.vertexShader="attribute vec3 fogAnchor; varying vec2 propFog; uniform sampler2D visibility;\n"+
      shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        vec4 mask=texture2D(visibility,fogAnchor.xy);
        propFog=mix(mask.rg,mask.ba,fogAnchor.z);
      `);
    shader.fragmentShader="varying vec2 propFog; uniform float memory;\n"+
      shader.fragmentShader.replace("#include <opaque_fragment>",`
        float known=max(propFog.r,propFog.g*memory);
        if(known<.01) discard;
        outgoingLight *= mix(vec3(.091,.138,.20)*known,vec3(.67,.72,.69),propFog.r);
        #include <opaque_fragment>
      `);
  };
  return {geometry,material};
}
