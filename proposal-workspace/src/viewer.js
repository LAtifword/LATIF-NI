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
  canvas.setAttribute('aria-label','3D scene. In Walk mode, drag to look. Move with the direction buttons or W A S D.');
  const directions=document.createElement('div');
  directions.className='walk-controls';directions.hidden=true;
  directions.setAttribute('aria-label','Walk controls');
  host.replaceChildren(canvas,directions);
  const scene=new T.Scene();
  scene.background=new T.Color('#172326');
  scene.add(new T.HemisphereLight(0xe6f4ff,0x524739,2));
  const key=new T.DirectionalLight('white',2);
  key.position.set(4,8,6);scene.add(key);
  const camera=new T.PerspectiveCamera(60,1,.025,10000);
  const controls=new OrbitControls(camera,canvas);
  let model, panorama, savedCamera, mode='orbit', radius=5, drag, loadGeneration=0, panoGeneration=0;
  const keys=new Set();
  const pointers=new Map();
  const forward=new T.Vector3(), right=new T.Vector3();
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
      if(savedCamera){
        camera.position.copy(savedCamera.position);
        camera.quaternion.copy(savedCamera.quaternion);
        controls.target.copy(savedCamera.target);
        camera.near=savedCamera.near;camera.far=savedCamera.far;camera.updateProjectionMatrix();
        savedCamera=null;
      }
    }
    mode=value;controls.enabled=value==='orbit';keys.clear();pointers.clear();drag=null;
    directions.hidden=value!=='walk';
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
  function clear() {
    ++loadGeneration;
    setMode('orbit');
    if(model){scene.remove(model);disposeModel(model);model=null;}
    delete canvas.dataset.loaded;
  }
  async function showPanorama(url) {
    const id=++panoGeneration;
    const texture=await new T.TextureLoader().loadAsync(url);
    if(id!==panoGeneration){texture.dispose();return;}
    if(!savedCamera){
      savedCamera={position:camera.position.clone(),quaternion:camera.quaternion.clone(),
        target:controls.target.clone(),near:camera.near,far:camera.far};
    }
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
  function move(key,step){
    camera.getWorldDirection(forward);forward.y=0;forward.normalize();
    right.crossVectors(forward,camera.up);
    if(key==='w'||key==='s')camera.position.addScaledVector(forward,key==='w'?step:-step);
    if(key==='d'||key==='a')camera.position.addScaledVector(right,key==='d'?step:-step);
    if(key==='e'||key==='q')camera.position.y+=key==='e'?step:-step;
  }
  for(const [key,icon,label] of [
    ['a','←','Move left'],['w','↑','Move forward'],['s','↓','Move backward'],
    ['d','→','Move right'],['e','+','Move up'],['q','−','Move down'],
  ]){
    const button=document.createElement('button');
    button.type='button';button.textContent=icon;button.setAttribute('aria-label',label);
    button.onpointerdown=event=>{
      if(event.button!==0)return;
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId,key);
      move(key,Math.max(1,radius*.22)*.12);
    };
    button.onlostpointercapture=event=>pointers.delete(event.pointerId);
    button.onclick=event=>{if(event.detail===0)move(key,Math.max(1,radius*.22)*.25);};
    directions.append(button);
  }
  let time=0;
  render.setAnimationLoop(now=>{
    const dt=Math.min(.05,(now-time)/1000);time=now;
    if(mode==='walk'&&(keys.size||pointers.size)){
      const step=dt*Math.max(1,radius*.22);
      for(const key of new Set([...keys,...pointers.values()]))move(key,step);
    }
    render.render(scene,camera);
  });
  return {load,clear,frame,go,setMode,showPanorama,pose(){
    if(mode==='panorama')throw Error('Select the model before saving a viewpoint.');
    return {position:camera.position.toArray(),
      target:camera.position.clone().addScaledVector(camera.getWorldDirection(new T.Vector3()),5).toArray()};
  }};
}
