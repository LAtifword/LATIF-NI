import { unzipSync, strFromU8 } from 'fflate';

const relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const mime={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
const slidesOnly=/^ppt\/slides\/slide\d+\.xml$/;
const relations=/^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/;
const media=/^ppt\/media\/[^/]+\.(jpg|jpeg|png|webp)$/i;
function parse(zip,name){
  if(!zip[name])return null;
  const doc=new DOMParser().parseFromString(strFromU8(zip[name]),'text/xml');
  if(doc.querySelector('parsererror'))throw Error('The PowerPoint contains an invalid slide document.');
  return doc;
}
const all=(doc,name)=>Array.from(doc?.getElementsByTagNameNS('*',name)||[]);
function localPath(from,target){
  if(!target||/^[a-z]+:/i.test(target)||target.startsWith('//'))return '';
  const url=new URL(target,'https://pptx.invalid/'+from);
  return url.hostname==='pptx.invalid'?decodeURIComponent(url.pathname).slice(1):'';
}
function relationships(zip,filename,source){
  return new Map(all(parse(zip,filename),'Relationship')
    .filter(node=>node.getAttribute('TargetMode')!=='External')
    .map(node=>[node.getAttribute('Id'),localPath(source,node.getAttribute('Target'))]));
}
export function readPowerPoint(buffer){
  let total=0, count=0;
  const zip=unzipSync(new Uint8Array(buffer),{filter:file=>{
    const accepted=['ppt/presentation.xml','ppt/_rels/presentation.xml.rels'].includes(file.name)||
      slidesOnly.test(file.name)||relations.test(file.name)||media.test(file.name);
    if(!accepted)return false;
    total+=file.originalSize;count++;
    if(total>220*1024*1024||count>2000||file.originalSize>24*1024*1024)throw Error('The PowerPoint exceeds the import limits.');
    return true;
  }});
  const source='ppt/presentation.xml';
  const deck=parse(zip,source);
  if(!deck)throw Error('Choose a valid .pptx presentation.');
  const map=relationships(zip,'ppt/_rels/presentation.xml.rels',source);
  const slides=all(deck,'sldId').map(node=>map.get(node.getAttributeNS(relNs,'id'))).filter(name=>name&&slidesOnly.test(name));
  if(!slides.length)throw Error('No slides were found in the PowerPoint.');
  const images=[], seen=new Set(), writing=[];
  for(const [index,name] of slides.entries()){
    const doc=parse(zip,name);
    if(!doc)continue;
    const words=all(doc,'t').map(node=>node.textContent.trim()).filter(Boolean);
    if(words.length)writing.push({heading:words[0].slice(0,120),body:words.slice(1).join('\n').slice(0,15000)});
    const refs=relationships(zip,'ppt/slides/_rels/'+name.split('/').at(-1)+'.rels',name);
    for(const node of all(doc,'blip')){
      const file=refs.get(node.getAttributeNS(relNs,'embed'));
      if(!file||!media.test(file)||!zip[file]||seen.has(file))continue;
      seen.add(file);
      const type=mime[file.split('.').at(-1).toLowerCase()];
      images.push({name:'Slide '+(index+1)+' · '+(words[0]||'Image'),blob:new Blob([zip[file]],{type})});
    }
  }
  return {slides:slides.length,images,writing};
}
