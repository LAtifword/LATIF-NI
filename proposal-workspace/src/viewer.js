import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function viewer(host) {
  const render = new T.WebGLRenderer({antialias:true});
  render.setPixelRatio(Math.min(devicePixelRatio,1.75));
  render.outputColorSpace=T.SRGBColorSpace;
  render.toneMapping=T.ACESFilmicToneMapping;
  const canvas=render.domElement;
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label','3D model. In Walk mode, drag to look and use W A S D to move.');
  host.replaceChildren(canvas);
  const scene=new T.Scene();
  scene.background=new T.Color('#172326');
  scene.add(new T.HemisphereLight(0xe6f4ff,0x524739,2));
  const key=new T.DirectionalLight('white',2);
  key.position.set(4,8,6);scene.add(key);
  const camera=new T.PerspectiveCamera(60,1,.025,10000);
  const controls=new OrbitControls(camera,canvas);
  let model, panorama, mode='orbit', radius=5, drag, loadGeneration=0, panoGeneration=0;
  const keys=new Set();
  const euler=new T.Euler(0,0,0,'YXZ');
  function resize() {
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    render.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  function setMode(value) {
    if(value!=='panorama'){
      ++panoGeneration;
      if(panorama) {
        scene.remove(panorama);panorama.geometry.dispose();
        panorama.material.map?.dispose();panorama.material.dispose();panorama=null;
      }
    }
    mode=value;controls.enabled=value==='orbit';keys.clear();
    if(model)model.visible=value!=='panorama';
    canvas.dataset.mode=value;
    if(value==='orbit')controls.update();
  }
  function go(view) {
    if(mode==='panorama')setMode('walk');
    camera.position.fromArray(view.position);
    controls.target.fromArray(view.target);
    camera.lookAt(controls.target);
    controls.update();
  }
  function frame() {
    if(!model)return;
    setMode('orbit');
    const bounds=new T.Box3().setFromObject(model), center=bounds.getCenter(new T.Vector3());
    radius=Math.max(bounds.getSize(new T.Vector3()).length()/2,.3);
    const near=Math.max(.005,radius/10000);
    camera.near=near;camera.far=Math.max(100,radius*100);camera.updateProjectionMatrix();
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(new T.Vector3(1,.65,1).normalize(),radius*2.8);
    controls.update();
  }
  function disposeModel(object) {
    object.traverse(node=>{
      node.geometry?.dispose();
      for(const material of (Array.isArray(node.material)?node.material:[node.material])) {
        if(!material) continue;
        for(const value of Object.values(material)) if(value?.isTexture)value.dispose();
        material.dispose();
      }
    });
  }
  async function load(buffer) {
    const id=++loadGeneration;
    const gltf=await new GLTFLoader().parseAsync(buffer,'');
    if(id!==loadGeneration){disposeModel(gltf.scene);return;}
    if(model){scene.remove(model);disposeModel(model);}
    model=gltf.scene;scene.add(model);frame();
    canvas.dataset.loaded='true';
  }
  async function showPanorama(url) {
    const id=++panoGeneration;
    const texture=await new T.TextureLoader().loadAsync(url);
    if(id!==panoGeneration){texture.dispose();return;}
    setMode('panorama');
    if(panorama){scene.remove(panorama);panorama.geometry.dispose();panorama.material.map.dispose();panorama.material.dispose();}
    texture.colorSpace=T.SRGBColorSpace;
    const geometry=new T.SphereGeometry(30,48,32);
    geometry.scale(-1,1,1);
    panorama=new T.Mesh(geometry,new T.MeshBasicMaterial({map:texture,toneMapped:false}));
    scene.add(panorama);
    camera.near=.025;camera.far=10000;camera.updateProjectionMatrix();
    camera.position.set(0,0,0);camera.lookAt(0,0,-1);
  }
  canvas.addEventListener('pointerdown',event=>{
    if(mode==='orbit'||event.button!==0)return;
    canvas.focus();canvas.setPointerCapture(event.pointerId);
    drag={x:event.clientX,y:event.clientY};
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag||mode==='orbit')return;
    euler.setFromQuaternion(camera.quaternion);
    euler.y-=(event.clientX-drag.x)*.004;
    euler.x=T.MathUtils.clamp(euler.x-(event.clientY-drag.y)*.004,-1.54,1.54);
    camera.quaternion.setFromEuler(euler);
    drag={x:event.clientX,y:event.clientY};
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  canvas.addEventListener('keydown',e=>{
    if(mode==='walk'&&['w','a','s','d','q','e'].includes(e.key.toLowerCase())){
      keys.add(e.key.toLowerCase());e.preventDefault();
    }
  });
  canvas.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('blur',()=>keys.clear());
  let time=0;
  render.setAnimationLoop(now=>{
    const dt=Math.min(.05,(now-time)/1000);time=now;
    if(mode==='walk'&&keys.size){
      const forward=camera.getWorldDirection(new T.Vector3());forward.y=0;forward.normalize();
      const right=forward.clone().cross(camera.up);
      const step=dt*Math.max(1,radius*.22);
      camera.position.addScaledVector(forward,step*(Number(keys.has('w'))-Number(keys.has('s'))));
      camera.position.addScaledVector(right,step*(Number(keys.has('d'))-Number(keys.has('a'))));
      camera.position.y+=step*(Number(keys.has('e'))-Number(keys.has('q')));
    }
    render.render(scene,camera);
  });
  return {load,frame,go,setMode,showPanorama,pose(){
    if(mode==='panorama')throw Error('Select the model before saving a viewpoint.');
    return {position:camera.position.toArray(),
      target:camera.position.clone().addScaledVector(camera.getWorldDirection(new T.Vector3()),5).toArray()};
  }};
}
