import { createServer } from 'node:http';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile, rename, stat, rm, cp, open, readdir } from 'node:fs/promises';
import { resolve, join, basename, dirname } from 'node:path';
import { homedir, platform } from 'node:os';
import { randomUUID, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { integer, limit, settings, validPose } from './src/project.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const storage=resolve(process.env.LATIF_WORKSPACE || join(process.env.LOCALAPPDATA || homedir(),'LATIF Proposal Workspace'));
const files=join(storage,'assets');
const stateFile=join(storage,'project.json');
const secret=randomBytes(24).toString('hex');
async function discoverBlender() {
  if(platform()!=='win32')return 'blender';
  const base=join(process.env.ProgramFiles || 'C:\\Program Files','Blender Foundation');
  try {
    const entries=(await readdir(base)).filter(name=>/^Blender \d/i.test(name))
      .sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
    for(const name of entries) {
      const path=join(base,name,'blender.exe');
      if(await stat(path).then(item=>item.isFile()).catch(()=>false))return path;
    }
  } catch {}
  return 'blender.exe';
}
const defaultBlender=await discoverBlender();
const port=Number(process.env.LATIF_PORT || 3497);
const origin='http://127.0.0.1:'+port;
await mkdir(files,{recursive:true});
let project, job=null, child=null, busy=false;
try { project=JSON.parse(await readFile(stateFile,'utf8')); }
catch(error) {
  if(error.code!=='ENOENT') throw error;
  try {
    project=JSON.parse(await readFile(join(root,'seed','project.json'),'utf8'));
    await cp(join(root,'seed','assets'),files,{recursive:true});
  } catch(error) {
    if(error.code!=='ENOENT') throw error;
    project={title:'Untitled proposal',subtitle:'',sections:[],views:[],images:[],model:null};
  }
  await commit(project);
}
async function commit(next) {
  const temp=stateFile+'.tmp';
  await writeFile(temp,JSON.stringify(next),{mode:0o600});
  await rename(temp,stateFile);
  project=next;
}
function reply(res,status,object) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(object));
}
async function json(req) {
  const parts=[];let bytes=0;
  for await(const chunk of req) {
    bytes+=chunk.length;
    if(bytes>2_000_000) throw Error('Project request exceeds 2 MB.');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts));
}
function upload(req,destination,max) {
  let bytes=0;
  return pipeline(req,new Transform({transform(chunk,enc,callback){
    bytes+=chunk.length;
    callback(bytes>max?Error('File exceeds the upload limit.'):null,chunk);
  }}),createWriteStream(destination,{flags:'wx'}));
}
async function serve(res,path,type) {
  const info=await stat(path);
  if(!info.isFile()) throw Error('File unavailable.');
  res.writeHead(200,{'Content-Type':type,'Content-Length':info.size});
  await pipeline(createReadStream(path),res);
}
function blenderPath(value) {
  const candidate=value || process.env.LATIF_BLENDER || project.blender || defaultBlender;
  if(typeof candidate!=='string'||candidate.length>1000||!/^blender(?:\.exe)?$/i.test(basename(candidate)))
    throw Error('Choose the full path to blender.exe or the blender executable.');
  return candidate;
}
async function startJob(action,dir,source,params) {
  job={action,status:'running',progress:'Starting Blender'};
  const manifest={...params,action,out:dir};
  const manifestPath=join(dir,'job.json');
  try {
    await writeFile(manifestPath,JSON.stringify(manifest));
    await new Promise((done,fail)=>{
      child=spawn(blenderPath(params.blender),['--background','--disable-autoexec',source,'--python-exit-code','1',
        '--python',join(root,'blender-job.py'),'--',manifestPath],{windowsHide:true,stdio:['ignore','pipe','pipe']});
      let tail='';
      const timeout=setTimeout(()=>child?.kill(),action==='import'?600_000:7_200_000);
      for(const stream of [child.stdout,child.stderr]) stream.on('data',buffer=>{
        tail=(tail+buffer).slice(-4000);
        const progress=tail.match(/LATIF_PROGRESS (\d+\/\d+)/g)?.at(-1);
        if(progress) job.progress=progress.replace('LATIF_PROGRESS ','Rendered ');
      });
      child.on('error',e=>{clearTimeout(timeout);fail(Error(e.code==='ENOENT'?'Blender was not found. Set the Blender executable path in Studio.':e.message));});
      child.on('close',code=>{clearTimeout(timeout);code===0&&!job.cancelled?done():fail(Error(job.cancelled?'Job cancelled.':(tail.trim()||'Blender stopped.')));});
    });
    if(action==='import') {
      const model=randomUUID();
      const views=JSON.parse(await readFile(join(dir,'result.json'),'utf8')).filter(validPose).slice(0,80)
        .map(view=>({...view,source:'blender'}));
      await rename(join(dir,'scene.glb'),join(files,model+'.glb'));
      await rename(source,join(files,model+'.blend'));
      const previous=project.model;
      await commit({...project,model,views,blender:params.blender || project.blender});
      if(previous) await Promise.all(['.blend','.glb'].map(ext=>rm(join(files,previous+ext),{force:true}).catch(()=>{})));
    } else {
      const images=[];
      for(const [index,view] of params.views.entries()) {
        const id=randomUUID();
        await rename(join(dir,index+'.jpg'),join(files,id+'.jpg'));
        images.push({id,ext:'jpg',kind:params.panorama?'panorama':'render',title:view.name});
      }
      await commit({...project,images:[...project.images,...images]});
    }
    job.status='complete';
  } catch(error) { job.status='error';job.progress=error.message.slice(-3000); }
  finally {child=null; await rm(dir,{recursive:true,force:true}).catch(()=>{});busy=false;}
}
const station=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  try {
    if(req.headers.host!=='127.0.0.1:'+port) return reply(res,403,{error:'Use the local Studio address.'});
    const route=new URL(req.url,origin).pathname;
    if(req.method==='GET') {
      if(route==='/') {
        const html=(await readFile(join(root,'dist','index.html'),'utf8')).replace('LATIF_SESSION_TOKEN',secret);
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
      }
      if(route==='/editor.js') return await serve(res,join(root,'dist','editor.js'),'text/javascript; charset=utf-8');
      if(req.headers['x-latif-session']!==secret) return reply(res,403,{error:'Reload Studio.'});
      if(route==='/api/state') return reply(res,200,{project,job,busy,blender:process.env.LATIF_BLENDER||project.blender||defaultBlender});
      if(route==='/api/presentation') return await serve(res,join(root,'dist','presentation.html'),'text/html; charset=utf-8');
      const match=route.match(/^\/api\/asset\/([a-f0-9-]{36})\.(jpg|png|webp|glb)$/);
      if(match && ((match[2]==='glb' && project.model===match[1]) || project.images.some(i=>i.id===match[1]&&i.ext===match[2]))) {
        const types={jpg:'image/jpeg',png:'image/png',webp:'image/webp',glb:'model/gltf-binary'};
        return await serve(res,join(files,match[1]+'.'+match[2]),types[match[2]]);
      }
      return reply(res,404,{error:'File unavailable.'});
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-latif-session']!==secret)
      return reply(res,403,{error:'Request must come from the local Studio.'});
    if(route==='/api/cancel') {
      if(job?.status==='running'&&child){job.cancelled=true;child.kill();}
      return reply(res,200,{ok:true});
    }
    if(busy)return reply(res,409,{error:'Wait for the current job to finish.'});
    busy=true;
    let handedOff=false;
    try {
      if(route==='/api/save') {
        const update=settings(await json(req),project);
        const retained=new Set(update.images.map(image=>image.id));
        const removed=project.images.filter(image=>!retained.has(image.id));
        await commit({...project,...update});
        await Promise.all(removed.map(image=>rm(join(files,image.id+'.'+image.ext),{force:true}).catch(()=>{})));
      } else if(route==='/api/image') {
        if(project.images.length>=limit) throw Error('This proposal already has 160 images.');
        const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[req.headers['content-type']];
        if(!ext) throw Error('Use JPEG, PNG or WebP.');
        const id=randomUUID(),path=join(files,id+'.'+ext);
        try {
          await upload(req,path,24*1024*1024);
          const f=await open(path,'r');
          try {
            const bytes=Buffer.alloc(12);
            await f.read(bytes,0,12,0);
            if(!(ext==='jpg'?bytes[0]===255&&bytes[1]===216:ext==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8)==='WEBP')) throw Error('The image file does not match its format.');
          } finally {await f.close();}
          await commit({...project,images:[...project.images,{id,ext,kind:req.headers['x-latif-panorama']==='1'?'panorama':'render',title:decodeURIComponent(req.headers['x-latif-title']||'Render').slice(0,180)}]});
        } catch(err){await rm(path,{force:true});throw err;}
      } else if(route==='/api/import') {
        const blender=blenderPath(decodeURIComponent(req.headers['x-latif-blender']||''));
        const dir=join(storage,randomUUID());
        await mkdir(dir);
        const source=join(dir,'source.blend');
        try {await upload(req,source,1024*1024*1024);}
        catch(e){await rm(dir,{recursive:true,force:true});throw e;}
        handedOff=true;
        void startJob('import',dir,source,{blender});
      } else if(route==='/api/render') {
        const data=await json(req);
        if(!project.model) throw Error('Import a Blender project first.');
        if(!Array.isArray(data.indices)||!data.indices.length||data.indices.length>80||
           data.indices.some(index=>!integer(index,0,project.views.length-1))||
           ![640,1280,1920,2560].includes(data.width)||![4,8,16,32,64].includes(data.samples)||
           typeof data.panorama!=='boolean'||project.images.length+data.indices.length>limit) throw Error('Invalid render batch or collection limit exceeded.');
        const dir=join(storage,randomUUID());
        await mkdir(dir);
        handedOff=true;
        void startJob('render',dir,join(files,project.model+'.blend'),{
          blender:project.blender,views:data.indices.map(i=>project.views[i]),width:data.width,samples:data.samples,panorama:data.panorama,
        });
      } else return reply(res,404,{error:'Unknown action.'});
      return reply(res,200,{project,job,busy:handedOff});
    } finally {if(!handedOff)busy=false;}
  } catch(error) {if(!res.headersSent)reply(res,400,{error:error.message});else res.destroy();}
});
station.listen(port,'127.0.0.1',()=>{
  console.log('LATIF Proposal Workspace: '+origin);
  if(process.argv.includes('--open')&&platform()==='win32') spawn('explorer.exe',[origin],{detached:true,stdio:'ignore'}).unref();
});
