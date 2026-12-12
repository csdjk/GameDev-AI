import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as T from 'three';
import { createServer } from 'vite';

const vite=await createServer({root:'website',configFile:false,appType:'custom',logLevel:'error',
 server:{middlewareMode:true,hmr:false,watch:null,ws:false},
 optimizeDeps:{noDiscovery:true,include:[],entries:[]}});
const {configurePoolReflectionCamera,poolReflectionSize}=await vite.ssrLoadModule('/unity/pool-reflection.ts');
after(()=>vite.close());

test('pool planar reflection: reflected camera, matching plane projection and oblique clipping',()=>{
 const source=new T.PerspectiveCamera(49,1.6,.1,100), mirror=new T.PerspectiveCamera();
 const vp=new T.Matrix4(), waterY=.07;
 for(const position of [[12,11,17],[-10,2,14],[2,22,-7],[.2,1.5,11]]){
  source.position.fromArray(position);source.lookAt(0,waterY,0);source.updateMatrixWorld(true);
  assert.ok(configurePoolReflectionCamera(source,mirror,waterY,.005,vp));
  assert.ok(Math.abs(mirror.position.y+source.position.y-2*waterY)<1e-10);
  assert.equal(mirror.position.x,source.position.x);assert.equal(mirror.position.z,source.position.z);
  for(const x of [-2,0,2])for(const z of [-2,0,2]){
   const point=new T.Vector3(x,waterY,z);
   const a=point.clone().project(source),b=point.clone().applyMatrix4(vp);
   assert.ok(Math.abs(a.x+b.x)<1e-10 && Math.abs(a.y-b.y)<1e-10,'reflection aligns on surface, mirrored horizontally');
   assert.ok(point.clone().add(new T.Vector3(0,.3,0)).project(mirror).z>-1,'dry geometry survives near clip');
   assert.ok(point.clone().add(new T.Vector3(0,-.3,0)).project(mirror).z<-1,'submerged geometry clipped');
  }
 }
 source.position.set(0,waterY-.01,10);source.lookAt(0,waterY,0);
 assert.equal(configurePoolReflectionCamera(source,mirror,waterY,.005,vp),false);
});
test('pool reflection resolution scales both axes and caps long edge',()=>{
 assert.deepEqual(poolReflectionSize(1920,1080,.5),[960,540]);
 assert.deepEqual(poolReflectionSize(3840,2160,1),[1280,720]);
 assert.deepEqual(poolReflectionSize(720,1280,.25),[180,320]);
 assert.deepEqual(poolReflectionSize(1,1,.25),[1,1]);
});
