export const limit = 160;
export const mobileMediaLimit = 140 * 1024 * 1024;
export const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
export const text = (x, max) => typeof x === 'string' && x.length <= max;
export function validPose(pose) {
  const vector = value => Array.isArray(value) && value.length === 3 &&
    value.every(number => Number.isFinite(number) && Math.abs(number) <= 1e6);
  return pose && text(pose.name, 120) && pose.name.trim() && vector(pose.position) &&
    vector(pose.target) && Math.hypot(...pose.position.map((value,i)=>value-pose.target[i])) > .001;
}
export function settings(input, project) {
  if (!input || !text(input.title, 140) || !input.title.trim() || !text(input.subtitle, 400)
      || !Array.isArray(input.sections) || input.sections.length > 30
      || input.sections.some(s=>!s || !text(s.heading,120) || !text(s.body,15000))
      || !Array.isArray(input.views) || input.views.length > 80
      || input.views.some(s=>!validPose(s) || s.source !== 'custom')
      || !Array.isArray(input.images) || input.images.length > limit) throw Error('Invalid proposal fields.');
  const assets = new Map(project.images.map(image=>[image.id,image]));
  const seen = new Set();
  const images = input.images.map(image=>{
    if (!image || !assets.has(image.id) || seen.has(image.id) || !text(image.title,180)) throw Error('Invalid render collection.');
    seen.add(image.id);
    return {...assets.get(image.id),title:image.title};
  });
  return {title:input.title,subtitle:input.subtitle,sections:input.sections,
    views:[...project.views.filter(v=>v.source==='blender'),...input.views],images};
}
