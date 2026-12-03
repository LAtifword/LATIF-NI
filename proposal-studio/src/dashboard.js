import assets from 'virtual:assets';
import { createKit, renderExperience } from './exports.js';
import { fileLimit, fileStem, parseProject, projectJSON } from './project.js';

const byId = id => document.getElementById(id);
const editor = byId('editor');
const file = byId('file');
const draftKey = 'latif-proposal-studio-v1';
let logo = '';
const androidDownloads = window.LatifDownloads;
if (androidDownloads) androidDownloads.onmessage = event => announce(event.data);

function announce(message, error = false) {
  byId('status').textContent = message;
  byId('status').dataset.error = error;
}

function formProject() {
  const values = Object.fromEntries(new FormData(editor));
  delete values.include_editable;
  return {...values, rows:Number(values.rows), columns:Number(values.columns), seats:Number(values.seats),
    logo, format:'venue-proposal', version:1};
}

function setLogo(value) {
  logo = value;
  byId('logo-state').hidden = !logo;
  if (logo) byId('logo-thumbnail').src = logo;
  else byId('logo-thumbnail').removeAttribute('src');
}

function updateCapacity() {
  const {rows,columns,seats} = formProject();
  byId('capacity').textContent = `${rows*columns} tables · ${rows*columns*seats} seats`;
}

function fill(project) {
  for (const child of editor.elements) {
    if (Object.hasOwn(project, child.name)) child.value = project[child.name];
  }
  editor.elements.include_editable.checked = false;
  setLogo(project.logo);
  updateCapacity();
}

function remember() {
  updateCapacity();
  try { localStorage.setItem(draftKey, JSON.stringify(formProject())); }
  catch { /* Users can save a portable project file when browser storage is unavailable. */ }
}

async function download(data, name, type) {
  const blob = new Blob([data],{type});
  if (location.hostname === 'studio.latif.local') {
    if (!androidDownloads) throw Error('Update Android System WebView to enable native file saving.');
    const result = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(Error('Unable to prepare the file for Android storage.'));
      reader.readAsDataURL(blob);
    });
    androidDownloads.postMessage(JSON.stringify({name,type,data:result}));
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}

function run(button, callback) {
  button.disabled = true;
  return Promise.resolve().then(callback).catch(error => announce(error.message,true))
    .finally(() => button.disabled = false);
}

function refresh(project) {
  byId('preview').srcdoc = renderExperience(project,assets,{preview:true});
}

function current() {
  return editor.reportValidity() ? parseProject(formProject()) : null;
}

editor.addEventListener('input',remember);
editor.addEventListener('submit',event => event.preventDefault());
byId('open').onclick = () => file.click();
file.onchange = () => run(byId('open'),async () => {
  const selected = file.files[0];
  file.value = '';
  if (!selected) return;
  if (selected.size > fileLimit) throw Error('The project file is too large.');
  let data;
  try { data = JSON.parse(await selected.text()); }
  catch { throw Error('This file is not a valid .venueproj document.'); }
  const project = parseProject(data);
  fill(project);
  refresh(project);
  remember();
  announce('Opened ' + selected.name);
});

byId('new').onclick = () => {
  if (!confirm('Start a new proposal? Save the current project first if you want to keep its edits.')) return;
  const project = {...parseProject(assets.sample), title:'Untitled proposal', company:'Your company',
    client:'Your client',venue:'Your venue', summary:'Describe the event concept.',
    arrival:'Describe the guest arrival.',stage:'Describe the stage and seating setup.',
    branding:'Describe the brand experience.',experience_url:'',logo:''};
  fill(project);
  refresh(project);
  remember();
  editor.elements.title.select();
  announce('New proposal created.');
};

byId('logo').onchange = event => run(byId('logo'),async () => {
  const selected = event.target.files[0];
  event.target.value = '';
  if (!selected) return;
  if (selected.size > 5_000_000 || !/^image\/(png|jpeg|webp)$/.test(selected.type)) {
    throw Error('Choose a PNG, JPEG or WebP logo under 5 MB.');
  }
  const image = await createImageBitmap(selected);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,512/Math.max(image.width,image.height));
    canvas.width = Math.max(1,Math.round(image.width*scale));
    canvas.height = Math.max(1,Math.round(image.height*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    setLogo(parseProject({...formProject(),logo:canvas.toDataURL('image/png')}).logo);
    remember();
    announce('Logo added. Update the preview to see the new branding.');
  } finally { image.close(); }
});
byId('remove-logo').onclick = () => {
  setLogo('');
  remember();
  announce('Logo removed.');
};

byId('refresh').onclick = () => run(byId('refresh'),() => {
  const project = current();
  if (!project) return;
  refresh(project);
  announce('Preview updated.');
});
byId('save').onclick = () => run(byId('save'),async () => {
  const project = current();
  if (!project) return;
  await download(projectJSON(project),fileStem(project.title)+'.venueproj','application/json');
  announce('Editable project ready to save.');
});
byId('download-lmf').onclick = () => run(byId('download-lmf'),async () => {
  const project = current();
  if (!project) return;
  const document = renderExperience(project,assets,{standalone:true});
  await download(document,fileStem(project.title)+'.lmf.html','text/html');
  announce('LMF document ready to save.');
});

byId('export').onclick = () => run(byId('export'),async () => {
  const project = current();
  if (!project) return;
  announce('Building the client kit…');
  await new Promise(requestAnimationFrame);
  const bundle = await createKit(project,assets,editor.elements.include_editable.checked);
  await download(bundle,fileStem(project.title)+'-Client-Kit.zip','application/zip');
  announce('Client kit ready to save.');
});

const sample = parseProject(assets.sample);
let project = sample;
try {
  const saved = localStorage.getItem(draftKey);
  if (saved) {
    const draft = JSON.parse(saved);
    if (draft.format === sample.format && draft.version === sample.version) {
      project = {...sample,...draft};
      try { parseProject(project); }
      catch {
        announce('The last draft needs edits. The preview shows the sample until the draft validates.',true);
      }
    }
  }
} catch {}
fill(project);
try { refresh(project); } catch { refresh(sample); }
