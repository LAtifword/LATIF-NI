import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { renderExperience, renderPdf } from './src/exports.js';

const read = path => readFile(new URL(path,import.meta.url),'utf8');
const assets = {
  template:await read('./viewer/template.html'),
  renderer:await read('./viewer/renderer.js'),
  scene:await read('./viewer/scene.js'),
  sample:JSON.parse(await read('./examples/afterlight.venueproj')),
};
const dest = new URL('./dist/',import.meta.url);
await mkdir(dest,{recursive:true});
await build({
  absWorkingDir: fileURLToPath(new URL('.',import.meta.url)),
  entryPoints:['src/dashboard.js'], bundle:true, minify:true, format:'esm',
  target:['es2022','chrome105','safari16'], outfile:fileURLToPath(new URL('studio.js',dest)),
  plugins:[{name:'venue-assets',setup(builder){
    builder.onResolve({filter:/^virtual:assets$/},()=>({path:'assets',namespace:'venue'}));
    builder.onLoad({filter:/.*/,namespace:'venue'},()=>({contents:JSON.stringify(assets),loader:'json'}));
  }}],
});
for (const file of ['index.html','studio.html','venue-preview.jpg']) {
  await copyFile(new URL('./web/'+file,import.meta.url),new URL(file,dest));
}
const experience = renderExperience(assets.sample,assets);
await writeFile(new URL('experience.html',dest),experience);
await writeFile(new URL('Afterlight.lmf.html',dest),renderExperience(assets.sample,assets,{standalone:true}));
await writeFile(new URL('Proposal.pdf',dest),await renderPdf(assets.sample,experience));

const licenses = [
  ['pdf-lib','LICENSE.md'], ['@pdf-lib/standard-fonts','LICENSE.md'],
  ['@pdf-lib/upng','LICENSE'], ['pako','LICENSE'], ['fflate','LICENSE'], ['tslib','LICENSE.txt']
];
const notices = await Promise.all(licenses.map(async ([name,file]) =>
  name + '\n' + await read('./node_modules/'+name+'/'+file)));
await writeFile(new URL('THIRD-PARTY-NOTICES.txt',dest),notices.join('\n\n'));
