import { PDFDocument, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { strToU8, zipSync } from 'fflate';
import { parseProject, projectJSON, tableLayout } from './project.js';

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);

export function renderExperience(project, assets, { preview = false, standalone = false } = {}) {
  const {experience_url, format, version, ...content} = parseProject(project);
  content.tables = tableLayout(content);
  const replacements = Object.fromEntries(Object.entries(content).map(([key,value]) =>
    [key.toUpperCase(), escape(value)]));
  replacements.PROJECT = JSON.stringify(content).replace(/</g,'\\u003c');
  replacements.SCRIPT = assets.renderer + '\n' + assets.scene;
  replacements.PDF_LINK = preview || standalone ? '' :
    '<a class="pdf" href="Proposal.pdf" download>↓ &nbsp; Download PDF</a>';
  replacements.FORMAT_METADATA = standalone ? '<meta name="latif-format" content="lmf/1">' : '';
  replacements.WEBGL_FALLBACK = standalone ? 'The proposal details are available below.' :
    'Review the proposal details and floor plan in the PDF.';
  return assets.template.replace(/\[\[([A-Z_]+)\]\]/g, (_, name) => replacements[name] ?? '');
}

const color = value => rgb(...value.match(/[\da-f]{2}/gi).map(part => parseInt(part,16)/255));
const ink = color('#f3ecdf');
const muted = color('#d2c4c8');
const background = color('#17151b');
const pageSize = [595.28, 841.89];

function linesFor(text, font, size, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && font.widthOfTextAtSize(line + ' ' + word, size) > width) {
      lines.push(line);
      line = '';
    }
    if (font.widthOfTextAtSize(word, size) <= width) {
      line += (line ? ' ' : '') + word;
    } else {
      for (const char of word) {
        if (line && font.widthOfTextAtSize(line + char, size) > width) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function addLink(doc, page, href, baseline) {
  const link = doc.context.obj({
    Type:'Annot', Subtype:'Link', Rect:[44, baseline-4, 310, baseline+14], Border:[0,0,0],
    A:{Type:'Action', S:'URI', URI: PDFString.of(href)}
  });
  page.node.addAnnot(doc.context.register(link));
}


export async function renderPdf(input, experience) {
  const project = parseProject(input);
  const doc = await PDFDocument.create();
  doc.setTitle(project.title + ' | Event proposal');
  doc.setAuthor(project.company);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const accent = color(project.accent);
  const [width, height] = pageSize;
  let page;
  function label(text, x, y, size = 10, font = sans, fill = ink) {
    page.drawText(text,{x,y,size,font,color:fill});
  }
  function newPage(heading) {
    page = doc.addPage(pageSize);
    page.drawRectangle({x:0,y:0,width,height,color:background});
    label(heading,44,794,10,bold);
  }
  function paragraph(value, y, size, font = sans, fill = muted) {
    for (const line of linesFor(value,font,size,503)) {
      label(line,44,y,size,font,fill);
      y -= size*1.24;
    }
    return y;
  }

  newPage('EVENT DESIGN PROPOSAL');
  let y = paragraph(project.title,745,34,serif,ink);
  y = paragraph(`${project.company} / ${project.venue} / Prepared for ${project.client}`,y-4,10);
  y = paragraph(project.summary,y-10,11);
  if (project.logo) {
    const logo = await doc.embedPng(project.logo);
    const size = logo.scaleToFit(106, 30);
    page.drawImage(logo,{x:44,y:y-size.height,width:size.width,height:size.height});
    y -= size.height+8;
  }

  const roomTop = y-19;
  const roomBottom = roomTop-161;
  const roomCenter = width/2;
  page.drawRectangle({x:roomCenter-134,y:roomBottom,width:268,height:161,color:color('#302631')});
  page.drawRectangle({x:roomCenter-63,y:roomTop-29,width:126,height:17,color:accent});
  const stageFill = accent.red*.299 + accent.green*.587 + accent.blue*.114 > .53 ? background : ink;
  label('MAIN STAGE',roomCenter-26,roomTop-23,8,bold,stageFill);
  for (const {x,z} of tableLayout(project)) {
    page.drawCircle({x:roomCenter+x*9,y:roomTop-61-(z+3.4)*6.6,size:6,color:color('#ba8495')});
  }
  label('ARRIVAL',roomCenter-16,roomBottom+9,7,bold);
  label('LOUNGE',roomCenter+80,roomBottom+14,7);
  label(`Concept floor plan  /  ${project.rows*project.columns} tables  /  ${project.rows*project.columns*project.seats} seats`,44,roomBottom-17,9,sans,muted);
  y = roomBottom-46;

  const sections = [['Arrival', project.arrival], ['Stage & dining', project.stage], ['Brand in motion', project.branding]];
  const space = sections.reduce((total,[,value]) => total+30+linesFor(value,sans,10,503).length*12.4,0);
  if (y-space < 70) {
    newPage('PROPOSAL DETAILS');
    y = 755;
  }
  for (const [heading,value] of sections) {
    label(heading,44,y,14,bold);
    y = paragraph(value,y-17,10)-13;
  }
  label(project.experience_url ? 'Open the interactive proposal' : 'Explore the interactive proposal',44,y,12,bold);
  if (project.experience_url) addLink(doc,page,project.experience_url,y);
  label('Open Experience.html from this client kit or the PDF Attachments panel.',44,y-18,10,sans,muted);
  await doc.attach(strToU8(experience), 'Experience.html', {
    mimeType:'text/html', description:'Interactive venue proposal supplement', afRelationship:'Supplement'
  });
  return doc.save();
}

export async function createKit(input, assets, includeEditable = false) {
  const project = parseProject(input);
  const experience = renderExperience(project,assets);
  const pdf = await renderPdf(project,experience);
  const notes = [
    '1. Extract this ZIP and open Proposal.pdf.',
    '2. Open Experience.html in a WebGL 2 browser for the interactive proposal.',
    '   The viewer runs offline. Keep the PDF and HTML together.',
  ];
  if (includeEditable) notes.push('3. To revise the proposal, open Editable.venueproj in LATIF Proposal Studio.');
  const files = {'Proposal.pdf':pdf,'Experience.html':strToU8(experience),'START-HERE.txt':strToU8(notes.join('\n')+'\n')};
  if (includeEditable) files['Editable.venueproj'] = strToU8(projectJSON(project));
  return zipSync(files,{level:6});
}
