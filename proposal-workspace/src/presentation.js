import { viewer } from './viewer.js';
const $=id=>document.getElementById(id);
const data=JSON.parse($('proposal').textContent);
function element(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
$('title').textContent=data.title;document.title=data.title;
$('subtitle').textContent=data.subtitle;
for(const section of data.sections){
  const block=element('article');
  block.append(element('h3',section.heading),element('p',section.body));
  $('sections').append(block);
}
for(const image of data.images){
  const preview=element('button'),img=element('img');
  img.src=image.data;img.alt='';img.loading='lazy';
  preview.append(img,document.createTextNode(image.title));
  preview.onclick=()=>{
    $('large').src=image.data;$('large').alt=image.title;$('caption').textContent=image.title;
    $('image-dialog').showModal();
  };
  $('images').append(preview);
}
$('close').onclick=()=>$('image-dialog').close();
$('image-dialog').onclose=()=>$('large').removeAttribute('src');
const panoramas=data.images.filter(image=>image.kind==='panorama');
async function scene(){
  if(!data.model&&!panoramas.length)return;
  $('scene').hidden=false;$('scene-link').hidden=false;
  const engine=viewer($('viewport'));
  if(data.model){
    await engine.load(await (await fetch(data.model)).arrayBuffer());
    $('orbit').onclick=()=>engine.setMode('orbit');
    $('walk').onclick=()=>{engine.setMode('walk');$('viewport').querySelector('canvas').focus();};
    $('reset').onclick=()=>engine.frame();
    $('view').add(new Option('Choose a viewpoint',''));
    for(const [i,view] of data.views.entries())$('view').add(new Option(view.name,String(i)));
    $('view').onchange=()=>{if($('view').value!=='')engine.go(data.views[Number($('view').value)]);};
    $('view').hidden=!data.views.length;
  } else {
    for(const id of ['orbit','walk','reset','view'])$(id).hidden=true;
    $('viewer-note').textContent='Drag inside the panorama to look around.';
  }
  $('panorama').hidden=!panoramas.length;
  if(panoramas.length){
    $('panorama').add(new Option('Choose a 360° panorama',''));
    panoramas.forEach((p,i)=>$('panorama').add(new Option(p.title,String(i))));
    $('panorama').onchange=()=>{
      if($('panorama').value!=='')void engine.showPanorama(panoramas[Number($('panorama').value)].data).catch(failed);
    };
    if(!data.model){$('panorama').value='0';await engine.showPanorama(panoramas[0].data);}
  }
}
function failed(){
  $('viewer-note').textContent='This browser could not initialize the 3D viewer. The render gallery and technical proposal remain available below.';
}
scene().catch(failed);
