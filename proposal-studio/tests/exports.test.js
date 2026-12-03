import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { parseProject, projectJSON, tableLayout, textFields } from '../src/project.js';
import { createKit, renderExperience } from '../src/exports.js';

const read = route => readFile(new URL(route,import.meta.url),'utf8');
const sample = JSON.parse(await read('../examples/afterlight.venueproj'));
const assets = {
  template:await read('../viewer/template.html'),
  renderer:await read('../viewer/renderer.js'),
  scene:await read('../viewer/scene.js')
};

test('original files migrate to configurable seating and round-trip',()=>{
  const project = parseProject(sample);
  assert.equal(project.columns,4);
  assert.equal(project.seats,6);
  assert.equal(tableLayout(project).length,12);
  assert.deepEqual(parseProject(JSON.parse(projectJSON(project))),project);
});

test('invalid schemas, URLs, room settings and logo formats are rejected',()=>{
  for (const update of [
    {version:2}, {title:''}, {title:'🌐'}, {rows:5}, {columns:1},
    {seats:6.5}, {experience_url:'javascript:alert(1)'},
    {experience_url:'https://user:pass@example.com/'}, {logo:'data:image/svg+xml;base64,PHN2Zz4='}
  ]) assert.throws(()=>parseProject({...sample,...update}));
});

test('HTML interpolation escapes titles and keeps executable markup out of project data',()=>{
  const label = '</script><img src=x>';
  const html = renderExperience({...sample,title:label},assets);
  assert.match(html,/&lt;\/script&gt;/);
  assert.ok(!html.includes(label));
  assert.ok(html.includes('\\u003c/script>'));
});

test('client ZIP contains a standard PDF, identical associated HTML and optional project source',async()=>{
  const address = 'https://example.com/venue/Experience.html';
  const file = {...sample,columns:3,seats:8,experience_url:address};
  const zip = unzipSync(await createKit(file,assets,true));
  assert.deepEqual(Object.keys(zip).sort(),['Editable.venueproj','Experience.html','Proposal.pdf','START-HERE.txt']);
  assert.deepEqual(JSON.parse(strFromU8(zip['Editable.venueproj'])),parseProject(file));
  assert.ok(tableLayout(file).length===9);
  const pdf = await PDFDocument.load(zip['Proposal.pdf']);
  const annotation = pdf.getPages()[0].node.lookup(PDFName.of('Annots'),PDFArray).lookup(0,PDFDict);
  const action = annotation.lookup(PDFName.of('A'),PDFDict);
  assert.equal(action.lookup(PDFName.of('URI'),PDFString).decodeText(),address);
  const names = pdf.catalog.lookup(PDFName.of('Names'),PDFDict)
    .lookup(PDFName.of('EmbeddedFiles'),PDFDict).lookup(PDFName.of('Names'),PDFArray);
  assert.equal(names.lookup(0).decodeText(),'Experience.html');
  const embedded = names.lookup(1,PDFDict).lookup(PDFName.of('EF'),PDFDict)
    .lookup(PDFName.of('F'),PDFRawStream);
  assert.equal(strFromU8(decodePDFRawStream(embedded).decode()),strFromU8(zip['Experience.html']));
  const associated = pdf.catalog.lookup(PDFName.of('AF'),PDFArray);
  assert.equal(associated.lookup(0,PDFDict).lookup(PDFName.of('AFRelationship'),PDFName).decodeText(),'Supplement');
  assert.ok(!Object.hasOwn(unzipSync(await createKit(file,assets)),'Editable.venueproj'));
});

test('maximum-length copy paginates',async()=>{
  const updated = Object.fromEntries(Object.entries(textFields).map(([name,limit])=>[name,'W'.repeat(limit)]));
  const zip = unzipSync(await createKit({...sample,...updated},assets));
  assert.equal((await PDFDocument.load(zip['Proposal.pdf'])).getPageCount(),2);
});

test('LMF embeds the complete viewer and has no dependent PDF or external assets',()=>{
  const html = renderExperience({...sample,experience_url:'https://example.com/hosted'},
    assets,{standalone:true});
  assert.match(html,/<meta name="latif-format" content="lmf\/1">/);
  assert.match(html,/360° walkthrough/);
  assert.match(html,/Animated branding/);
  assert.ok(html.includes(assets.renderer));
  assert.ok(html.includes(assets.scene));
  assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=|href="Proposal\.pdf"|https:\/\/example\.com\/hosted/);
});
