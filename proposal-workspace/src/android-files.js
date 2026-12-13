const host = 'appassets.androidplatform.net';
export const android = location.protocol === 'https:' && location.hostname === host;
let port;

if (android) window.addEventListener('message', event => {
  if (event.data !== 'LATIF_WORKSPACE_FILES' || event.ports.length !== 1 || port) return;
  if (event.origin && event.origin !== 'null' && event.origin !== location.origin) return;
  port = event.ports[0];
});

function exchange(message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      port.onmessage = null;
      reject(Error('Android did not respond. Open Studio again and retry the download.'));
    }, message.action === 'finish' ? 300000 : 15000);
    port.onmessage = ({data}) => {
      clearTimeout(timer);
      port.onmessage = null;
      try {
        const response = JSON.parse(data);
        if (response.action !== message.action) throw Error('Unexpected response from Android.');
        if (!response.ok) throw Error(response.error || 'Android could not save the file.');
        resolve();
      } catch (error) { reject(error); }
    };
    port.postMessage(JSON.stringify(message));
  });
}

export async function saveAndroidFile(name, blob) {
  if (!port) throw Error('Android file access is unavailable. Open Studio again and retry.');
  let started = false;
  try {
    await exchange({action:'begin', name, size:blob.size});
    started = true;
    const chunkSize = 192 * 1024;
    for (let start = 0; start < blob.size; start += chunkSize) {
      const bytes = new Uint8Array(await blob.slice(start, start + chunkSize).arrayBuffer());
      let binary = '';
      for (let pos = 0; pos < bytes.length; pos += 8192) {
        binary += String.fromCharCode(...bytes.subarray(pos, pos + 8192));
      }
      await exchange({action:'chunk', data:btoa(binary)});
    }
    await exchange({action:'finish'});
  } catch (error) {
    if (started) await exchange({action:'abort'}).catch(() => {});
    throw error;
  }
}
