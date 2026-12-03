import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || '3460');
const assets = {
  '/':['index.html','text/html; charset=utf-8'],
  '/index.html':['index.html','text/html; charset=utf-8'],
  '/studio.html':['studio.html','text/html; charset=utf-8'],
  '/Afterlight.lmf.html':['Afterlight.lmf.html','text/html; charset=utf-8'],
  '/experience.html':['experience.html','text/html; charset=utf-8'],
  '/studio.js':['studio.js','text/javascript; charset=utf-8'],
  '/venue-preview.jpg':['venue-preview.jpg','image/jpeg'],
  '/Proposal.pdf':['Proposal.pdf','application/pdf'],
  '/THIRD-PARTY-NOTICES.txt':['THIRD-PARTY-NOTICES.txt','text/plain; charset=utf-8']
};
createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405,{Allow:'GET, HEAD'}).end();
    return;
  }
  const asset = assets[req.url.split('?')[0]];
  if (!Array.isArray(asset)) {
    res.writeHead(404).end('Page not found.');
    return;
  }
  try {
    const data = await readFile(new URL('./dist/'+asset[0],import.meta.url));
    res.writeHead(200,{'Content-Type':asset[1],'Content-Length':data.byteLength});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(503).end('Run npm run build to generate the site.');
  }
}).listen(port,host,()=>console.log(`LATIF Proposal Studio listening at http://${host}:${port}`));
