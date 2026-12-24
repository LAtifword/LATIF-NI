import { viewer } from './viewer.js';
import { readPowerPoint } from './powerpoint.js';
import { androidRequest } from './android-api.js';
import { android, saveAndroidFile } from './android-files.js';
import { readLmf } from './lmf-import.js';
import { mobileMediaLimit } from './project.mjs';

const $=id=>document.getElementById(id);
const key=document.querySelector('meta[name=latif-session]').content;
let project, engine, loadedModel, locked=false;
const pictures=new Map();
const headers={'X-Latif-Session':key};
function element(tag,label) {
  const result=document.createElement(tag);
  if(label!==undefined)result.textContent=label;
  return result;
}
function status(message,error=false){
  $('status').textContent=message;
  $('status').dataset.error=error;
}
async function request(url,options={}){
  const transport=android?androidRequest:fetch;
  const response=await transport(url,{...options,headers:{...headers,...options.headers}});
  if(!response.ok){const data=await response.json().catch(()=>null);throw Error(data?.error||'Studio request failed.');}
  return response;
}
const post=(url,data)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json());
const path=asset=>'/api/asset/'+asset.id+'.'+asset.ext;
function readData(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
function syncButtons(){
  for(const id of ['save','export','import','render','add-section','clear-library']) $(id).disabled=locked;
  $('render').disabled=locked||!project?.model||!project.views.length;
  $('export-model').disabled=locked||!project?.model;
  $('add-view').disabled=locked||!loadedModel;
  for(const id of ['title','subtitle','images','blend','blender','pptx','glb','lmf']) $(id).disabled=locked;
  for(const container of [$('sections'),$('items')]) {
    container.inert=locked;
  }
}
async function perform(action,success){
  if(locked)return;
  locked=true;syncButtons();
  try{await action();if(success)status(success);}
  catch(e){status(e.message,true);}
  finally{locked=false;syncButtons();}
}
function button(label,action){
  const result=element('button',label);
  result.type='button';result.onclick=action;return result;
}
function writing(){
  $('sections').replaceChildren(...project.sections.map((section,index)=>{
    const item=element('div');item.className='section';
    const title=element('input');title.value=section.heading;title.maxLength=120;title.setAttribute('aria-label','Section '+(index+1)+' heading');
    title.oninput=()=>section.heading=title.value;
    const body=element('textarea');body.value=section.body;body.maxLength=15000;body.setAttribute('aria-label','Section '+(index+1)+' text');
    body.oninput=()=>section.body=body.value;
    item.append(title,body,button('Remove section',()=>{project.sections.splice(index,1);writing();}));
    return item;
  }));
}
async function picture(image,node){
  try {
    if(!pictures.has(image.id)){
      const pending=request(path(image)).then(r=>r.blob()).then(blob=>URL.createObjectURL(blob));
      pictures.set(image.id,pending);
      pending.catch(()=>pictures.delete(image.id));
    }
    node.src=await pictures.get(image.id);
  }catch{node.alt='Image unavailable';}
}
const lazyImages=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
    lazyImages.unobserve(entry.target);
    const asset=project.images.find(asset=>asset.id===entry.target.dataset.asset);
    if(asset)void picture(asset,entry.target);
  }
},{rootMargin:'250px'});
function getEngine(){
  return engine ||= viewer($('viewport'));
}
function library(){
  lazyImages.disconnect();
  $('image-count').textContent=project.images.length+' / 160 assets';
  $('items').replaceChildren(...project.images.map((image,index)=>{
    const item=element('article');item.className='asset';
    const thumb=element('img');thumb.alt=image.title;thumb.loading='lazy';thumb.dataset.asset=image.id;
    const input=element('input');input.value=image.title;input.maxLength=180;input.setAttribute('aria-label','Image '+(index+1)+' caption');
    input.oninput=()=>{image.title=input.value;thumb.alt=image.title;};
    const move=by=>{const target=index+by;if(target>=0&&target<project.images.length){project.images.splice(index,1);project.images.splice(target,0,image);library();}};
    const earlier=button('↑',()=>move(-1)),later=button('↓',()=>move(1));
    earlier.setAttribute('aria-label','Move image earlier');later.setAttribute('aria-label','Move image later');
    earlier.disabled=index===0;later.disabled=index===project.images.length-1;
    const controls=element('div');controls.className='toolbar';
    controls.append(earlier,later,button('Remove',()=>{project.images.splice(index,1);library();}));
    if(image.kind==='panorama')controls.append(button('View 360°',async()=>{
      try{await getEngine().showPanorama(await imageUrl(image));$('viewport').scrollIntoView({block:'center'});}
      catch(e){status(e.message,true);}
    }));
    item.append(thumb,input,controls);lazyImages.observe(thumb);return item;
  }));
}
async function imageUrl(asset){
  if(!pictures.has(asset.id)){
    const pending=request(path(asset)).then(r=>r.blob()).then(blob=>URL.createObjectURL(blob));
    pictures.set(asset.id,pending);pending.catch(()=>pictures.delete(asset.id));
  }
  return await pictures.get(asset.id);
}
function cameras(){
  const jump=$('jump');
  jump.replaceChildren(new Option('Jump to viewpoint',''));
  $('cameras').replaceChildren(...project.views.map((view,index)=>{
    jump.add(new Option(view.name,String(index)));
    const label=element('label');label.className='checkline';
    const check=element('input');check.type='checkbox';check.value=index;check.checked=true;
    const name=element('span',view.name+(view.source==='custom'?' · Studio':''));
    if(android)label.append(name);
    else label.append(check,name);
    if(view.source==='custom')label.append(button('Remove',()=>{project.views.splice(index,1);cameras();syncButtons();}));
    return label;
  }));
  jump.disabled=!loadedModel||!project.views.length;
}
async function state(){
  const data=await (await request('/api/state')).json();
  project=data.project;
  $('blender').value=data.blender;
  $('title').value=project.title;$('subtitle').value=project.subtitle;
  heading();writing();library();cameras();
  if(!project.model&&loadedModel){
    engine.clear();
    loadedModel=null;
    for(const id of ['orbit','walk','frame']) $(id).disabled=true;
    cameras();
  }
  if(project.model&&project.model!==loadedModel) {
    try {
      const response=await request(path({id:project.model,ext:'glb'}));
      await getEngine().load(await response.arrayBuffer());
      loadedModel=project.model;
      for(const id of ['orbit','walk','frame']) $(id).disabled=false;
      cameras();
    } catch(e){status('The model is saved. Its preview could not open: '+e.message,true);}
  }
  syncButtons();
  return data;
}
function heading(){
  $('heading').textContent=project.title||'Proposal workspace';$('subheading').textContent=project.subtitle;
}
function download(blob,name){
  const url=URL.createObjectURL(blob);
  const link=element('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function save(){
  const data=await post('/api/save',{
    title:project.title,subtitle:project.subtitle,sections:project.sections,
    views:project.views.filter(v=>v.source==='custom'),images:project.images.map(({id,title})=>({id,title})),
  });
  return data;
}
async function waitJob(){
  $('cancel').hidden=false;
  try{
    for(;;){
      const current=await (await request('/api/state')).json();
      if(!current.busy){
        await state();
        if(current.job?.status==='error')throw Error(current.job.progress);
        status(current.job?.action==='import'?'Blender scene and cameras imported.':'Render batch saved to the library.');
        return;
      }
      status(current.job?.progress || 'Working…');
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
  } finally {$('cancel').hidden=true;}
}
$('title').oninput=()=>{project.title=$('title').value;heading();};
$('subtitle').oninput=()=>{project.subtitle=$('subtitle').value;heading();};
$('save').onclick=()=>perform(save,'Project saved locally.');
$('export-model').onclick=()=>perform(async()=>{
  const blob=await (await request(path({id:project.model,ext:'glb'}))).blob();
  download(blob,'LATIF-venue.glb');
},'Venue GLB downloaded.');
$('glb').onchange=()=>perform(async()=>{
  const file=$('glb').files[0];
  $('glb').value='';
  if(!file)return;
  if(!file.name.toLowerCase().endsWith('.glb'))throw Error('Choose a self-contained .glb model.');
  if(loadedModel&&!confirm('Replace the current venue model and its saved viewpoints?'))return;
  await save();
  status('Importing the venue model…');
  await request('/api/model',{method:'POST',body:file});
  await state();
});
$('lmf').onchange=()=>perform(async()=>{
  const file=$('lmf').files[0];
  $('lmf').value='';
  if(!file||!confirm('Replace the current local proposal with this LMF file?'))return;
  status('Reading proposal media…');
  await request('/api/lmf',{method:'POST',body:await readLmf(file)});
  for(const pending of pictures.values())void pending.then(URL.revokeObjectURL).catch(()=>{});
  pictures.clear();
  await state();
});
$('import').onclick=()=>perform(async()=>{
  const file=$('blend').files[0];
  if(!file||!file.name.toLowerCase().endsWith('.blend'))throw Error('Choose a Blender .blend file.');
  await save();status('Importing Blender scene…');
  await request('/api/import',{method:'POST',headers:{'X-Latif-Blender':encodeURIComponent($('blender').value)},body:file});
  await waitJob();
});
$('render').onclick=()=>perform(async()=>{
  const indices=[...$('cameras').querySelectorAll('input:checked')].map(check=>Number(check.value));
  if(!indices.length)throw Error('Select at least one camera.');
  await save();
  await post('/api/render',{indices,width:Number($('width').value),samples:Number($('samples').value),panorama:$('pano').checked});
  await waitJob();
});
$('cancel').onclick=()=>post('/api/cancel',{}).catch(e=>status(e.message,true));
$('images').onchange=()=>perform(async()=>{
  const chosen=[...$('images').files];
  if(chosen.length+project.images.length>160)throw Error('The render library holds up to 160 assets.');
  await save();
  let count=0;
  try {
    for(const image of chosen){
      status('Adding image '+(count+1)+' of '+chosen.length+'…');
      await request('/api/image',{method:'POST',headers:{'Content-Type':image.type,
        'X-Latif-Title':encodeURIComponent(image.name),'X-Latif-Panorama':$('image-pano').checked?'1':'0'},body:image});
      count++;
    }
  } finally {$('images').value='';await state();}
  status('Added '+count+' images.');
});
$('clear-library').onclick=()=>{
  if(project.images.length&&confirm('Remove all images from this proposal? Saving will remove the local copies.')){
    project.images=[];library();status('Library cleared. Save to retain this change.');
  }
};
$('pptx').onchange=()=>perform(async()=>{
  const file=$('pptx').files[0];
  $('pptx').value='';
  if(!file)return;
  const pptLimit=android?64:150;
  if(file.size>pptLimit*1024*1024)throw Error('PowerPoint imports are limited to '+pptLimit+' MB.');
  status('Reading PowerPoint…');
  const imported=readPowerPoint(await file.arrayBuffer());
  if(imported.images.length+project.images.length>160)throw Error('Free space in the 160-image library before importing this deck.');
  const remaining=30-project.sections.length;
  if(imported.writing.length>remaining) {
    const transcript=imported.writing.map(s=>s.heading+'\n'+s.body).join('\n\n');
    const chunks=transcript.match(/[\s\S]{1,15000}/g)||[];
    if(chunks.length>remaining)throw Error('Free space in the technical sections before importing this deck.');
    project.sections.push(...chunks.map((body,i)=>({heading:'PowerPoint notes · '+(i+1),body})));
  } else project.sections.push(...imported.writing);
  await save();
  try {
    for(const [i,image] of imported.images.entries()){
      status('Importing PowerPoint image '+(i+1)+' of '+imported.images.length+'…');
      await request('/api/image',{method:'POST',headers:{'Content-Type':image.blob.type,
        'X-Latif-Title':encodeURIComponent(image.name.slice(0,180))},body:image.blob});
    }
  } finally {await state();}
  status('Read '+imported.slides+' slides and added '+imported.images.length+' embedded images.');
});
$('jump').onchange=()=>{const view=project.views[$('jump').value];if(view)engine.go(view);};
$('orbit').onclick=()=>engine.setMode('orbit');
$('walk').onclick=()=>{engine.setMode('walk');$('viewport').querySelector('canvas').focus();};
$('frame').onclick=()=>engine.frame();
$('add-view').onclick=()=>{
  if(!loadedModel||locked)return;
  if(project.views.filter(view=>view.source==='custom').length>=80){status('Studio supports up to 80 saved viewpoints.',true);return;}
  try{
    const name=$('view-name').value.trim()||'View '+(project.views.length+1);
    project.views.push({name,source:'custom',...engine.pose()});
    $('view-name').value='';cameras();status('View added. Save the project to retain it.');
  }catch(e){status(e.message,true);}
};
$('add-section').onclick=()=>{if(project.sections.length<30){project.sections.push({heading:'',body:''});writing();}};
for(const tab of document.querySelectorAll('[data-tab]'))tab.onclick=()=>{
  for(const item of document.querySelectorAll('[data-tab]')){
    const selected=item===tab;item.setAttribute('aria-pressed',selected);$(item.dataset.tab).hidden=!selected;
  }
};
$('export').onclick=()=>perform(async()=>{
  await save();
  const template=await (await request('/api/presentation')).text();
  const snapshot={title:project.title,subtitle:project.subtitle,sections:project.sections,views:project.views,images:[],model:null};
  let size=0;
  for(const asset of [...project.images,...(project.model?[{id:project.model,ext:'glb'}]:[])]){
    status('Packing '+(snapshot.images.length+1)+' asset…');
    const blob=await (await request(path(asset))).blob();
    size+=blob.size;
    if(size>(android?mobileMediaLimit:300*1024*1024))throw Error('The offline presentation exceeds '+(android?140:300)+' MB of embedded media.');
    const data=await readData(blob);
    if(asset.ext==='glb')snapshot.model=data;
    else snapshot.images.push({title:asset.title,kind:asset.kind,data});
  }
  const html=template.replace('LATIF_PRESENTATION_DATA',()=>JSON.stringify(snapshot).replace(/</g,'\\u003c'));
  const blob=new Blob([html],{type:'text/html'});
  const name=(project.title.replace(/[^A-Za-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,70)||'Proposal')+'.lmf.html';
  if(android)await saveAndroidFile(name,blob);
  else download(blob,name);
},'Offline proposal downloaded.');
if(android){
  for(const node of document.querySelectorAll('[data-android]'))node.hidden=false;
  for(const node of document.querySelectorAll('[data-desktop]'))node.hidden=true;
  $('empty-scene').textContent='Import a GLB venue model and save viewpoints for the walkthrough.';
}
(async()=>{
  try{
    const current=await state();
    if(current.busy)void perform(waitJob);
  }catch(e){status(e.message,true);}
})();
