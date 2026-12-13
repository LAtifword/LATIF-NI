import { limit, mobileMediaLimit, settings, validPose } from './project.mjs';

const megabyte = 1024 * 1024;
const assetRoute = /^\/api\/asset\/([a-f0-9-]{36})\.(jpg|png|webp|glb)$/;
const imageTypes = {jpg:'image/jpeg', png:'image/png', webp:'image/webp'};
const fallbackProject = {title:'Untitled proposal', subtitle:'', sections:[], views:[], images:[], model:null};
let database;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers:{'Content-Type':'application/json'},
});
const state = project => ({project, job:null, busy:false, blender:''});
const record = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transact(db, mode, operation) {
  const transaction = db.transaction(['project', 'assets'], mode);
  const completion = new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || Error('The local storage operation was interrupted.'));
  });
  // The operation may itself reject when the transaction aborts.
  completion.catch(() => {});
  try {
    const result = await operation(transaction.objectStore('project'), transaction.objectStore('assets'));
    await completion;
    return result;
  } catch (error) {
    try { transaction.abort(); } catch {}
    throw error;
  }
}

async function openDatabase() {
  const opening = indexedDB.open('latif-proposal-android', 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('project');
    opening.result.createObjectStore('assets');
  };
  const db = await record(opening);
  db.onversionchange = () => { db.close(); database = null; };
  try {
    await transact(db, 'readwrite', async projects => {
      if (!await record(projects.get('active'))) projects.add(fallbackProject, 'active');
    });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

async function imageFormat(file, type) {
  if (!(file instanceof Blob) || file.size > 24 * megabyte) throw Error('Images must be at most 24 MB.');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpg = bytes[0] === 255 && bytes[1] === 216;
  const png = [137,80,78,71,13,10,26,10].every((byte, index) => bytes[index] === byte);
  const webp =
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8)) === 'WEBP';
  const ext = jpg ? 'jpg' : png ? 'png' : webp ? 'webp' : null;
  if (!ext) throw Error('Use a valid JPEG, PNG or WebP image.');
  const reported = type === 'image/jpg' ? 'image/jpeg' : type;
  if (reported && reported !== 'application/octet-stream' && reported !== imageTypes[ext]) {
    throw Error('The image file does not match its format.');
  }
  return ext;
}

async function checkModel(file) {
  if (!(file instanceof Blob) || file.size < 20 || file.size > 120 * megabyte) throw Error('Choose a GLB model up to 120 MB.');
  const header = new DataView(await file.slice(0, 20).arrayBuffer());
  const jsonBytes = header.getUint32(12, true);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== file.size || header.getUint32(16, true) !== 0x4e4f534a ||
      jsonBytes % 4 !== 0 || jsonBytes > 16 * megabyte || 20 + jsonBytes > file.size) {
    throw Error('Choose a valid glTF 2.0 binary (.glb) model.');
  }
  let model;
  try { model = JSON.parse(await file.slice(20, 20 + jsonBytes).text()); }
  catch { throw Error('The GLB scene metadata is malformed.'); }
  if (model?.asset?.version !== '2.0' || !Array.isArray(model.meshes) || !model.meshes.length) {
    throw Error('The GLB must contain a glTF 2.0 scene with mesh geometry.');
  }
  if (model.buffers?.[0] && model.buffers[0].uri === undefined) {
    const offset = 20 + jsonBytes;
    if (offset + 8 > file.size) throw Error('The GLB is missing its embedded geometry.');
    const binary = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const length = binary.getUint32(0, true);
    const declared = model.buffers[0].byteLength;
    if (binary.getUint32(4, true) !== 0x004e4942 || length % 4 || length + offset + 8 > file.size ||
        !Number.isSafeInteger(declared) || declared <= 0 || declared > length || length - declared > 3) {
      throw Error('The GLB geometry block is malformed.');
    }
  }
  for (const resource of [...(model.buffers || []), ...(model.images || [])]) {
    if (resource.uri !== undefined && !/^data:[a-z0-9/+.-]*;base64,/i.test(resource.uri)) {
      throw Error('Export a self-contained GLB with all geometry and textures embedded.');
    }
  }
  if (model.extensionsUsed?.some(name => ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'].includes(name))) {
    throw Error('Export the GLB without Draco, Meshopt or KTX2 compression.');
  }
}

async function parseBundle(bundle) {
  if (!Array.isArray(bundle?.images) || bundle.images.length > limit || !Array.isArray(bundle.views) ||
      bundle.views.length > 160 || bundle.views.some(view => !validPose(view))) {
    throw Error('Invalid proposal media or viewpoints.');
  }
  const files = new Map();
  let bytes = 0;
  const protectSize = size => {
    bytes += size;
    if (bytes > mobileMediaLimit) throw Error('Android proposal import supports up to 140 MB of embedded media.');
  };
  const images = [];
  for (const image of bundle.images) {
    if (!image || !['render', 'panorama'].includes(image.kind)) throw Error('Invalid proposal image.');
    const ext = await imageFormat(image.blob, image.blob?.type);
    const id = crypto.randomUUID();
    protectSize(image.blob.size);
    files.set(id + '.' + ext, new Blob([image.blob], {type:imageTypes[ext]}));
    images.push({id, ext, kind:image.kind, title:image.title});
  }
  let model = null;
  if (bundle.model !== null) {
    await checkModel(bundle.model);
    model = crypto.randomUUID();
    protectSize(bundle.model.size);
    files.set(model + '.glb', new Blob([bundle.model], {type:'model/gltf-binary'}));
  }
  const blenderViews = [];
  const customViews = [];
  if (model) {
    for (const {name, position, target, source} of bundle.views) {
      if (source === 'blender') blenderViews.push({name, position, target, source});
      else customViews.push({name, position, target, source:'custom'});
    }
  }
  if (blenderViews.length > 80) throw Error('Android proposal import supports up to 80 Blender viewpoints.');
  const project = {...settings({...bundle, images, views:customViews}, {images, views:blenderViews}), model};
  return {project, files};
}

export async function androidRequest(url, options = {}) {
  try {
    if ((!options.method || options.method === 'GET') && url === '/api/presentation') return fetch('./presentation.html');
    if (options.method === 'POST' && ['/api/import', '/api/render'].includes(url)) {
      return json({error:'Use desktop Studio to import or render Blender scenes. Import its GLB and images here.'}, 405);
    }
    database ||= openDatabase().catch(error => { database = null; throw error; });
    const db = await database;
    if (!options.method || options.method === 'GET') {
      if (url === '/api/state') return json(state(await transact(db, 'readonly', projects => record(projects.get('active')))));
      const match = url.match(assetRoute);
      if (match) {
        const asset = await transact(db, 'readonly', (_, assets) => record(assets.get(match[1] + '.' + match[2])));
        if (asset) return new Response(asset);
      }
      return json({error:'File unavailable.'}, 404);
    }
    if (options.method !== 'POST' || !['/api/save', '/api/image', '/api/model', '/api/lmf'].includes(url)) {
      return json({error:'Unknown action.'}, 404);
    }
    const headers = new Headers(options.headers);
    const body = options.body;
    const extension = url === '/api/image' ? await imageFormat(body, headers.get('Content-Type')) : null;
    if (url === '/api/model') await checkModel(body);
    if (url === '/api/lmf') {
      const {project, files} = await parseBundle(body);
      await transact(db, 'readwrite', (projects, assets) => {
        assets.clear();
        for (const [key, blob] of files) assets.put(blob, key);
        projects.put(project, 'active');
      });
      return json(state(project));
    }
    return json(state(await transact(db, 'readwrite', async (projects, assets) => {
      const project = await record(projects.get('active'));
      if (url === '/api/save') {
        const update = settings(JSON.parse(body), project);
        const retained = new Set(update.images.map(image => image.id));
        for (const image of project.images) {
          if (!retained.has(image.id)) assets.delete(image.id + '.' + image.ext);
        }
        Object.assign(project, update);
      } else if (url === '/api/image') {
        if (project.images.length >= limit) throw Error('This proposal already has 160 images.');
        const id = crypto.randomUUID();
        const title = decodeURIComponent(headers.get('X-Latif-Title') || 'Render').slice(0, 180);
        const kind = headers.get('X-Latif-Panorama') === '1' ? 'panorama' : 'render';
        assets.put(new Blob([body], {type:imageTypes[extension]}), id + '.' + extension);
        project.images.push({id, ext:extension, kind, title});
      } else {
        if (project.model) assets.delete(project.model + '.glb');
        project.model = crypto.randomUUID();
        project.views = [];
        assets.put(new Blob([body], {type:'model/gltf-binary'}), project.model + '.glb');
      }
      projects.put(project, 'active');
      return project;
    })));
  } catch (error) {
    const message = error.name === 'QuotaExceededError' ? 'Android storage is full. Free space and try again.' : error.message;
    return json({error:message}, 400);
  }
}
