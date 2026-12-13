import { limit, mobileMediaLimit } from './project.mjs';

const startTag = '<script type="application/json" id="proposal">';
const media = {
  image: /^data:(image\/(?:jpeg|png|webp));base64,/,
  model: /^data:(model\/gltf-binary|application\/octet-stream);base64,/,
};

export async function readLmf(file) {
  if (!file.name.toLowerCase().endsWith('.lmf.html')) throw Error('Choose a LATIF Studio 2 .lmf.html file.');
  if (file.size > 196 * 1024 * 1024) throw Error('This LMF is too large to import on Android.');
  const html = await file.text();
  const start = html.indexOf(startTag);
  const end = start === -1 ? -1 : html.indexOf('</script>', start + startTag.length);
  if (end === -1) throw Error('This file does not contain LATIF Studio 2 proposal data.');
  let project;
  try { project = JSON.parse(html.slice(start + startTag.length, end)); }
  catch { throw Error('This file contains invalid LATIF proposal data.'); }
  if (!project || !Array.isArray(project.images) || project.images.length > limit) {
    throw Error('This file contains an invalid render library.');
  }
  let total = 0;
  async function decode(value, kind) {
    const header = typeof value === 'string' && value.match(media[kind]);
    if (!header) throw Error('Only embedded GLB, JPEG, PNG and WebP media can be imported.');
    total += Math.ceil((value.length - header[0].length) * 3 / 4);
    if (total > mobileMediaLimit) throw Error('This LMF exceeds 140 MB of embedded media.');
    const response = await fetch(value).catch(() => { throw Error('The LMF contains invalid embedded media.'); });
    return response.blob();
  }
  const images = [];
  for (const image of project.images) {
    if (!image) throw Error('This file contains an invalid image record.');
    images.push({title:image.title, kind:image.kind, blob:await decode(image.data, 'image')});
  }
  const model = project.model === null ? null : await decode(project.model, 'model');
  return {title:project.title, subtitle:project.subtitle, sections:project.sections, views:project.views, images, model};
}
