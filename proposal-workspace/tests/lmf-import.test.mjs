import assert from 'node:assert/strict';
import test from 'node:test';
import { readLmf } from '../src/lmf-import.js';

const snapshot = {
  title:'Venue', subtitle:'Client', sections:[], views:[], model:null,
  images:[{title:'Stage', kind:'render', data:'data:image/png;base64,iVBORw0KGgo='}],
};
const file = data => new File([
  '<script>throw Error("never execute imported HTML");</script>',
  '<script type="application/json" id="proposal">', JSON.stringify(data), '</script>',
], 'Venue.lmf.html');

test('reads the inert proposal payload and restores embedded media as blobs', async () => {
  const restored = await readLmf(file(snapshot));
  assert.equal(restored.title, 'Venue');
  assert.equal(restored.model, null);
  assert.equal(restored.images[0].blob.type, 'image/png');
  assert.deepEqual(new Uint8Array(await restored.images[0].blob.arrayBuffer()),
    Uint8Array.of(137,80,78,71,13,10,26,10));
});

test('rejects remote assets and HTML without LATIF proposal data', async () => {
  const external = {...snapshot, images:[{data:'https://example.com/image.png'}]};
  await assert.rejects(readLmf(file(external)), /Only embedded/);
  await assert.rejects(readLmf(new File(['<h1>Other file</h1>'], 'other.lmf.html')), /does not contain/);
});
