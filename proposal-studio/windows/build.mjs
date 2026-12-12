import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url);
const dist = new URL('../dist/', here);
const build = new URL('build/', here);
const payload = new URL('payload/', build);
const { version } = JSON.parse(await readFile(new URL('../package.json', here), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('A three-part release version is required.');

const studio = await readFile(new URL('studio.html', dist), 'utf8');
const script = await readFile(new URL('studio.js', dist), 'utf8');
const external = '<script type="module" src="./studio.js"></script>';
if (studio.split(external).length !== 2 || /<\/script/i.test(script)) {
  throw new Error('The dashboard bundle could not be safely embedded in the installed document.');
}

await mkdir(payload, { recursive: true });
const standalone = studio
  .replace('href="./"', 'href="Afterlight.lmf.html"')
  .replace(external, () => '<script type="module">\n' + script + '\n</script>');
await writeFile(new URL('Studio.html', payload), standalone);
for (const file of ['Afterlight.lmf.html', 'THIRD-PARTY-NOTICES.txt']) {
  await copyFile(new URL(file, dist), new URL(file, payload));
}
await copyFile(new URL('Proposal.pdf', dist), new URL('Afterlight-Proposal.pdf', payload));

const result = spawnSync(process.env.MAKENSIS || 'makensis', [`-DVERSION=${version}`, 'setup.nsi'], {
  cwd: fileURLToPath(here),
  stdio: 'inherit',
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`NSIS exited with status ${result.status}.`);
