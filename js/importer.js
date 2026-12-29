// PDF Import: reads long question-bank PDFs with the AI and files the questions into folders.
import { h, toast, cropImage } from './ui.js';
import * as store from './store.js';
import * as ai from './ai.js';

const PART = 100;   // pages in one part
const BATCH = 3;    // pages sent to the AI in one request

let imports = null;      // saved list of PDFs and how far each part has got
let waiting = [];        // files chosen but not yet named
let running = null;      // { id, part, stop, note }
let redraw = () => {};
const docs = new Map();

const persist = () => store.set('imports', imports);
const wait = ms => new Promise(ok => setTimeout(ok, ms));

// The PDF reader works from its own folder or from the main folder of the website.
async function pdfLib() {
  for (const dir of ['../vendor/pdfjs/', '../']) {
    try {
      const lib = await import(dir + 'pdf.min.mjs');
      lib.GlobalWorkerOptions.workerSrc = new URL(dir + 'pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    } catch { /* try the next place */ }
  }
  throw Object.assign(new Error('The PDF reader files (pdf.min.mjs and pdf.worker.min.mjs) are missing from the website.'), { missing: true });
}
async function openPdf(blob) {
  const lib = await pdfLib();
  return lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
}
async function getDoc(id) {
  if (!docs.has(id)) {
    const blob = await store.get('pdf:' + id);
    if (!blob) throw new Error('The PDF is no longer saved on this device.');
    docs.set(id, await openPdf(blob));
  }
  return docs.get(id);
}

export async function pageImage(id, number) {
  const page = await (await getDoc(id)).getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 1400 / base.width });
  const c = h('canvas', { width: Math.round(viewport.width), height: Math.round(viewport.height) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport }).promise;
  return c.toDataURL('image/jpeg', 0.85);
}

const str = v => (typeof v === 'string' ? v.trim() : '');

async function toQuestion(r, job, pages, first, heading) {
  const at = v => Math.min(pages.length, Math.max(1, Number(v) || 1)) - 1;
  let type = ['numerical', 'short', 'long'].includes(r.type) ? r.type : '';
  let options = Array.isArray(r.options) ? r.options.map(String) : [];
  let text = str(r.text);
  if (!type && options.length !== 4) {
    // Not a four-option question after all: keep the options inside the text.
    if (options.length) text += '\n' + options.map((o, i) => `(${i + 1}) ${o}`).join('\n');
    type = 'short';
  }
  const figureImg = r.diagramBox ? await cropImage(pages[at(r.diagramPage ?? r.page)], r.diagramBox) : '';
  return {
    id: store.uid(), bank: 'generated', exam: '', year: '',
    folder: job.folder, chapter: heading, topic: str(r.topic),
    text, options: type ? ['', '', '', ''] : options,
    answer: !type && [0, 1, 2, 3].includes(r.answer) ? r.answer : null,
    solution: '', image: '', showImage: false, figure: '', figureImg, verified: false,
    ...(type && { type, answerText: str(r.answerText) }),
    src: { id: job.id, page: first + at(r.page) }, check: true,
  };
}

async function readBatch(settings, images, context) {
  for (let attempt = 1; ; attempt++) {
    try { return await ai.readPages(settings, images, context); } catch (e) {
      if (running.stop || e.unreadable || attempt >= 3) throw e;
      const seconds = e.limit ? 60 : 8;
      running.note = `${e.limit ? 'The AI limit was reached' : e.message} Trying again in ${seconds} seconds…`;
      redraw();
      await wait(seconds * 1000);
    }
  }
}

async function run(job, partNo, data, settings, saveData) {
  if (running) return toast('Another part is being read. Stop it first.');
  if (!settings.key) return toast('Add your Gemini AI key in Settings first.');
  const part = job.parts[partNo];
  running = { id: job.id, part: partNo, stop: false, note: '' };
  let size = BATCH;
  redraw();
  try {
    while (part.next <= part.to && !running.stop) {
      const first = part.next;
      const last = Math.min(part.to, first + size - 1);
      running.note = `Reading page${last > first ? `s ${first}–${last}` : ` ${first}`} of ${job.pages}…`;
      redraw();
      const images = [];
      for (let p = first; p <= last; p++) images.push(await pageImage(job.id, p));
      let result;
      try {
        result = await readBatch(settings, images, { heading: part.heading, unfinished: part.unfinished?.ask });
      } catch (e) {
        if (e.unreadable && size > 1) { size = 1; continue; } // too much at once: go page by page
        throw e;
      }
      let heading = part.heading;
      let unfinished = null;
      for (const r of Array.isArray(result.questions) ? result.questions : []) {
        if (!str(r.text)) continue;
        heading = str(r.heading) || heading;
        const q = await toQuestion(r, job, images, first, heading);
        const old = r.continued && part.unfinished && data.questions.findIndex(x => x.id === part.unfinished.id);
        if (typeof old === 'number' && old >= 0) {
          const prev = data.questions[old];
          Object.assign(prev, q, { id: prev.id, src: prev.src, chapter: prev.chapter, figureImg: q.figureImg || prev.figureImg });
          q.id = prev.id;
        } else {
          data.questions.push(q);
          part.found++;
        }
        unfinished = r.incomplete ? { id: q.id, ask: { text: q.text, options: q.options } } : null;
      }
      await saveData();
      Object.assign(part, { next: last + 1, heading: str(result.lastHeading) || heading, unfinished });
      await persist();
      size = BATCH;
    }
    part.error = '';
    if (!running.stop) toast(`Finished pages ${part.from}–${part.to}. See the "${job.folder}" folder under Generated Questions.`);
  } catch (e) {
    part.error = `Paused at page ${part.next}: ${e.message}`;
    await persist();
  }
  running = null;
  redraw();
}

async function choose(files) {
  for (const file of files) {
    try {
      const doc = await openPdf(file);
      waiting.push({ file, pages: doc.numPages, folder: file.name.replace(/\.pdf$/i, '') });
    } catch (e) {
      console.error(e);
      toast(e.missing ? e.message
        : e.name === 'PasswordException' ? `${file.name} is password protected. Save a copy without the password.`
        : `${file.name} could not be opened: ${e.message}`);
    }
  }
  redraw();
}

async function addWaiting() {
  if (waiting.some(w => !w.folder.trim())) return toast('Give every folder a name.');
  const list = waiting;
  waiting = [];
  for (const w of list) {
    const id = store.uid();
    const parts = [];
    for (let from = 1; from <= w.pages; from += PART) {
      parts.push({ from, to: Math.min(w.pages, from + PART - 1), next: from, heading: '', unfinished: null, found: 0, error: '' });
    }
    try {
      await store.set('pdf:' + id, w.file);
    } catch {
      toast(`There is not enough space on this device to keep ${w.file.name}.`);
      continue;
    }
    imports.push({ id, name: w.file.name, folder: w.folder.trim(), pages: w.pages, parts });
  }
  await persist();
  redraw();
}

export function importView(data, settings, saveData) {
  const root = h('div');
  redraw = () => {
    if (!imports) return;
    const picker = h('label', { className: 'btn' }, '📄 Choose PDF files', h('input', {
      type: 'file', accept: 'application/pdf', multiple: true, hidden: true,
      onchange: e => { const files = [...e.target.files]; e.target.value = ''; choose(files); },
    }));
    const totalParts = imports.reduce((s, j) => s + j.parts.filter(p => p.next <= p.to).length, 0);

    root.replaceChildren(...[
      h('div', { className: 'page-head' }, h('div', {},
        h('h1', {}, 'PDF Import'),
        h('p', { className: 'muted', style: 'margin:0' }, 'Questions are read from your PDFs and saved in folders under Generated Questions.'))),
      !settings.key && h('div', { className: 'card' }, h('p', { className: 'warn', style: 'margin:0' }, 'Reading a PDF needs your Gemini AI key. Add it in Settings first.')),
      h('div', { className: 'card' },
        h('div', { className: 'row', style: 'margin-top:0' }, picker),
        waiting.map(w => h('label', {}, `${w.file.name} (${w.pages} pages${w.pages > PART ? `, will be split into ${Math.ceil(w.pages / PART)} parts` : ''}) — name its folder:`,
          h('input', { value: w.folder, oninput: e => (w.folder = e.target.value) }))),
        waiting.length > 0 && h('div', { className: 'row' },
          h('button', { onclick: addWaiting }, 'Create folders'),
          h('button', { className: 'ghost', onclick: () => { waiting = []; redraw(); } }, 'Cancel'))),
      totalParts > 1 && !running && h('p', {}, h('b', {}, 'Which one should go first? Press Start next to it.')),
      running && h('p', { className: 'muted' }, 'Keep this website open while it reads.'),
      ...imports.map(job => h('div', { className: 'card' },
        h('h3', { style: 'margin-top:0' }, `📁 ${job.folder}`),
        h('p', { className: 'muted' }, `${job.name} · ${job.pages} pages`),
        job.parts.map((part, i) => {
          const active = running?.id === job.id && running.part === i;
          const done = part.next > part.to;
          return h('div', {},
            h('div', { className: 'import-part' },
              h('span', {}, `${job.parts.length > 1 ? `Part ${i + 1}: ` : ''}pages ${part.from}–${part.to} · ${done ? 'Done ✓' : part.next > part.from ? `${part.next - part.from} read` : 'not started'} · ${part.found} questions`),
              active ? h('button', { className: 'danger', onclick: () => { running.stop = true; running.note = 'Stopping after these pages…'; redraw(); } }, 'Stop')
                : !done && h('button', { disabled: !!running, onclick: () => run(job, i, data, settings, saveData) }, part.next > part.from ? 'Continue' : 'Start')),
            active && h('progress', { value: part.next - part.from, max: part.to - part.from + 1 }),
            active && h('p', { className: 'muted', role: 'status' }, running.note),
            !active && part.error && h('p', { className: 'warn' }, part.error));
        }),
        h('div', { className: 'row' },
          h('button', { className: 'ghost', disabled: running?.id === job.id, onclick: async () => {
            if (!confirm('Remove this PDF from the import list? Questions already saved stay in the folder, but "View PDF page" will stop working.')) return;
            imports = imports.filter(j => j.id !== job.id);
            docs.delete(job.id);
            await store.del('pdf:' + job.id);
            await persist();
            redraw();
          } }, 'Remove PDF')))),
    ].filter(Boolean));
  };
  (async () => { imports ||= (await store.get('imports')) || []; redraw(); })();
  return [root];
}
