import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils,MToonMaterial} from '@pixiv/three-vrm';
import {createVRMAnimationClip,VRMAnimationLoaderPlugin} from '@pixiv/three-vrm-animation';
const V=(...p)=>new T.Vector3(...p);
const read = s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
const load=new GLTFLoader().register(p=>new VRMLoaderPlugin(p));
const anim=new GLTFLoader().register(p=>new VRMAnimationLoaderPlugin(p));
const scene=new T.Scene();
const render=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
render.setSize(560,560);
scene.background=new T.Color(0xf4f1e9);
const key=new T.DirectionalLight(0xfff6ee,1.9);
key.position.set(-3,5,4);scene.add(key,new T.HemisphereLight(0xfff9f1,0xf0e4db,1.46));
const cube = (w,h,d,x,y,z,color=0x95634a)=>{
 const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));m.position.set(x,y,z);scene.add(m);
};
cube(.51,.032,.397,0,.416,.025,0xc28e63);
for(const x of [-.216,.216]){
 for(const z of [-.142,.176])cube(.032,.402,.032,x,.2,z);
 cube(.027,.49,.028,x,.671,-.158);
}
for(let i=0;i<2;i++)cube(.424,.067,.024,0,.765+.108*i,-.158,0xb17c54);
const tiny = document.createElement('canvas');tiny.width=tiny.height=256;
const tc=tiny.getContext('2d');const g=tc.createRadialGradient(128,128,0,128,128,128);
g.addColorStop(0,'#352a22aa');g.addColorStop(1,'#352a2200');tc.fillStyle=g;tc.fillRect(0,0,256,256);
const sm=new T.MeshBasicMaterial({transparent:true,map:new T.CanvasTexture(tiny),opacity:.52});
const shadow = new T.Mesh(new T.PlaneGeometry(1,.95),sm);
shadow.rotateX(-Math.PI/2);shadow.position.z=.09;scene.add(shadow);
const cam=new T.OrthographicCamera(-.84,.84,.84,-.84,.01,12);
let vrm,mix;
// 角色僅載入一次，每次取樣前還原正規化姿勢。
window.init=async(s)=>{
 const gl=await load.parseAsync(read(s),'');vrm=gl.userData.vrm;VRMUtils.rotateVRM0(vrm);
 for(const mat of vrm.materials??[])if(mat instanceof MToonMaterial)mat.update(0);
 scene.add(vrm.scene);mix=new T.AnimationMixer(vrm.scene);return vrm.meta.metaVersion;
};
window.test=async(s,points)=>{
 const gl=await anim.parseAsync(read(s),'');
 const clip=createVRMAnimationClip(gl.userData.vrmAnimations[0],vrm);
 mix.stopAllAction();vrm.humanoid.resetNormalizedPose();const action=mix.clipAction(clip);action.play();
 let max=0,worst='',val=null;
 for(const t of [.03,.38,.74,.97]){
  mix.setTime(t*clip.duration);vrm.humanoid.update();vrm.scene.updateMatrixWorld(true);
  for(const [n,b] of Object.entries(vrm.humanoid.normalizedHumanBones)){
   const p=b.node.getWorldPosition(V());if(!Number.isFinite(p.length()))throw Error(n);
   if(points?.[n]){
    const error=p.distanceTo(V(...points[n]));
    if(error>max){max=error;worst=n;val=[p.toArray(),points[n]];}
   }
  }
 }
 const pics=[];
 // 全部動作驗證姿態，只有椅坐輸出圖鑑的三個視角。
 if(points)for(const a of [0,.68,Math.PI*.5]){
  cam.position.set(3*Math.sin(a),1.28,.168+3*Math.cos(a));cam.lookAt(0,.644,.168);render.render(scene,cam);
  pics.push(render.domElement.toDataURL('image/webp',.91).split(',')[1]);
 }
 mix.stopAllAction();mix.uncacheClip(clip);
 return {pics,duration:clip.duration,max,worst,val};
};
