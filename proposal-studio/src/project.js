export const textFields = {
  title: 56, company: 70, venue: 70, client: 70,
  summary: 240, arrival: 320, stage: 320, branding: 320,
};

export const fileLimit = 1_500_000;
const westernText = /^[\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]+$/u;

function validLogo(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || value.length > 1_200_000 ||
      !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  try {
    const header = Uint8Array.from(atob(value.slice(22,54)), char => char.charCodeAt(0));
    const view = new DataView(header.buffer);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    return view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452 &&
      width >= 1 && width <= 512 && height >= 1 && height <= 512;
  } catch {
    return false;
  }
}

function integer(value, key, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw Error(`${key} requires an integer from ${min} to ${max}.`);
  }
  return value;
}

export function parseProject(input) {
  if (!input || typeof input !== 'object' || input.format !== 'venue-proposal' || input.version !== 1) {
    throw Error('Open a version 1 .venueproj project.');
  }
  const output = {format: 'venue-proposal', version: 1};
  for (const [key, limit] of Object.entries(textFields)) {
    const label = key[0].toUpperCase() + key.slice(1);
    const value = typeof input[key] === 'string' ? input[key].trim().replace(/\s+/gu, ' ') : '';
    if (!value || value.length > limit) throw Error(`${label} requires 1–${limit} characters.`);
    if (!westernText.test(value)) throw Error(`${label} contains characters outside the PDF font coverage.`);
    output[key] = value;
  }
  if (typeof input.accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(input.accent)) {
    throw Error('Choose a six-digit accent color.');
  }
  output.accent = input.accent.toLowerCase();
  output.rows = integer(input.rows, 'Dining rows', 2, 4);
  output.columns = integer(input.columns ?? 4, 'Tables per row', 2, 4);
  output.seats = integer(input.seats ?? 6, 'Seats per table', 4, 8);
  output.experience_url = input.experience_url ?? '';
  if (output.experience_url !== '') {
    let url;
    try { url = new URL(output.experience_url); } catch {}
    if (typeof output.experience_url !== 'string' || output.experience_url.length > 500 ||
        /[\s<>\\]/u.test(output.experience_url) || !url || url.protocol !== 'https:' ||
        !output.experience_url.startsWith('https://') || url.href.length > 500 || url.username || url.password) {
      throw Error('Enter an absolute HTTPS address for the hosted experience.');
    }
    output.experience_url = url.href;
  }
  output.logo = input.logo ?? '';
  if (!validLogo(output.logo)) {
    throw Error('The embedded logo must be a PNG of up to 512 pixels per side.');
  }
  return output;
}

export function tableLayout({rows, columns}) {
  const positions = {2: [-6, 6], 3: [-8.4, -4.2, 6], 4: [-8.4, -4.2, 4.2, 8.4]};
  return positions[columns].flatMap(x =>
    [-3.4, -.15, 3.1, 6.35].slice(0, rows).map(z => ({x, z})));
}

export function projectJSON(project) {
  return JSON.stringify(parseProject(project), null, 2) + '\n';
}

export function fileStem(title) {
  return title.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 46) || 'Proposal';
}
