const port = Number(process.argv[2]);
const buttonId = process.argv[3] ?? 'export';
const endpoint = `http://127.0.0.1:${port}/json/list`;
const deadline = Date.now() + 65_000;
let target;
while (Date.now() < deadline) {
  try {
    const response = await fetch(endpoint);
    const pages = await response.json();
    target = pages.find(page => page.url === 'https://studio.latif.local/studio.html');
    if (target) break;
  } catch {}
  await new Promise(resolve => setTimeout(resolve,500));
}
if (!target) throw Error('The Android WebView did not expose the dashboard.');
const webSocket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject) => {
  webSocket.addEventListener('open',resolve,{once:true});
  webSocket.addEventListener('error',reject,{once:true});
});
try {
  const response = new Promise(resolve => webSocket.addEventListener('message',event => {
    const message = JSON.parse(event.data);
    if (message.id === 1) resolve(message);
  }));
  webSocket.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{
    awaitPromise:true,returnByValue:true,
    expression:`(async () => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const button = document.getElementById(${JSON.stringify(buttonId)});
        if (button?.onclick && document.querySelector('#preview').srcdoc) {
          if (!window.LatifDownloads) throw Error('The origin-checked Android download channel is missing.');
          button.click();
          return document.title;
        }
        await new Promise(resolve => setTimeout(resolve,250));
      }
      throw Error(document.body.innerText.slice(0,300));
    })()`
  }}));
  const result = await response;
  if (result.result?.result?.value !== 'LATIF Proposal Studio') throw Error(JSON.stringify(result));
  console.log('The Android WebView initialized the dashboard and requested the client export.');
} finally {
  webSocket.close();
}
