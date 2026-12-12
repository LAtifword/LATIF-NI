import { build } from 'esbuild';
import { mkdir,copyFile,readFile,writeFile } from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await copyFile('web/index.html','dist/index.html');
await build({entryPoints:['src/editor.js'],outfile:'dist/editor.js',bundle:true,format:'esm',minify:true,target:'es2022'});
const result=await build({entryPoints:['src/presentation.js'],write:false,bundle:true,format:'iife',minify:true,target:'es2022'});
const script=result.outputFiles[0].text;
if(/<\/script/i.test(script))throw Error('Unsafe inline script bundling.');
await writeFile('dist/presentation.html',(await readFile('web/presentation.html','utf8')).replace('LATIF_PRESENTATION_SCRIPT',()=>script));
