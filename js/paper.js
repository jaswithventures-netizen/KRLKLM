// Paper Maker: ask what is needed, pick questions, preview, download as Word.
import { h, fixMath, toast, pickFile } from './ui.js';
import * as store from './store.js';
import { cropDialog } from './viewer.js';
import { FIGURES } from './figures.js';
import { docxBlob, toOMML } from './docx.js';

export const TYPES = { mcq: 'Multiple choice', numerical: 'Numerical', short: 'Short answer', long: 'Long answer' };
const L = 'ABCD';
const typeOf = q => q.type || 'mcq';
// Imported questions are listed by folder, then chapter.
const groupOf = q => [q.folder, q.chapter].filter(Boolean).join(' / ') || 'Unsorted';
// The questions that came with the website are not the teacher's own.
const ownQuestions = data => data.questions.filter(q => !q.scan && !/^pyq-(main|adv)-\d+$/.test(q.id));

const setup = {
  school: '', logo: '', wmType: 'none', wmText: '', wmImage: '', keep: true,
  title: 'Physics Test', cls: '11', time: '1 hour', mode: 'random', sets: 1,
  count: { mcq: 0, numerical: 0, short: 0, long: 0 },
  marks: { mcq: 1, numerical: 2, short: 3, long: 5 },
  chapters: new Set(),
};
let step = 'ask';          // ask -> choose (manual only) -> preview
let picked = [];           // question ids
let order = [];            // one list of ids per set
let showSet = 0;
let showKey = false;

const shuffle = a => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// ---------- text -> parts, shared by the preview and the Word file ----------
const MATHS = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$((?:\\.|[^$\\\n])+?)\$/g;

// Returns lines; each line is a list of {text,b} or {math,display}.
export function lines(source) {
  const out = [[]];
  const addText = text => text.split('\n').forEach((line, i) => {
    if (i) out.push([]);
    line.replace(/\\\$/g, '$').split(/\*\*([^*\n]+)\*\*/).forEach((s, k) => s && out.at(-1).push({ text: s, b: k % 2 === 1 }));
  });
  const src = fixMath(source).trim();
  let last = 0;
  for (const m of src.matchAll(MATHS)) {
    addText(src.slice(last, m.index));
    last = m.index + m[0].length;
    const display = m[1] !== undefined || m[2] !== undefined;
    const part = { math: (m[1] ?? m[2] ?? m[3] ?? m[4]).trim(), display };
    if (display) out.push([part], []);
    else out.at(-1).push(part);
  }
  addText(src.slice(last));
  return out.filter(l => l.some(p => p.math !== undefined || p.text.trim()));
}

function problems(q) {
  const found = [];
  const fields = [q.text, ...(typeOf(q) === 'mcq' ? q.options : [q.answerText]), q.solution];
  for (const value of fields) {
    for (const part of lines(value || '').flat()) {
      if (part.math !== undefined) {
        try { toOMML(part.math, part.display); } catch { found.push(`Equation cannot be read: ${part.math}`); }
      } else if (/\\[a-zA-Z]{2,}|(?<!\\)\$|[A-Za-z0-9)][\^_][A-Za-z0-9{(]/.test(part.text)) found.push(`Maths is not between $ signs: ${part.text.trim()}`);
    }
  }
  return [...new Set(found)];
}

// ---------- pictures ----------
async function picture(src, maxWidth) {
  const im = new Image();
  im.src = src;
  await im.decode();
  const scale = Math.min(1, maxWidth / im.naturalWidth);
  const width = Math.round(im.naturalWidth * scale), height = Math.round(im.naturalHeight * scale);
  if (/^data:image\/(png|jpeg);/.test(src)) return { src, width, height };
  const c = h('canvas', { width: width * 3, height: height * 3 });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(im, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/png'), width, height };
}

async function pictures(q) {
  const out = [];
  const diagram = q.figureImg || (FIGURES[q.figure] ? `figures/${q.figure}.svg` : '');
  if (diagram) out.push(await picture(diagram, 300));
  return out;
}
// A photo question whose diagram was never cut out of the photo.
const needsCrop = q => !!(q.image && q.showImage && !q.figureImg && !FIGURES[q.figure]);

// ---------- college logo and watermark ----------
const BRAND = ['school', 'logo', 'wmType', 'wmText', 'wmImage'];
let loaded = false;
async function loadDefaults() {
  if (loaded) return;
  const saved = (await store.get('paperDefaults')) || {};
  for (const k of BRAND) if (saved[k] !== undefined) setup[k] = saved[k];
  loaded = true;
}
const saveDefaults = () => store.set('paperDefaults', Object.fromEntries(BRAND.map(k => [k, setup[k]])));

async function load(src) {
  const im = new Image();
  im.src = src;
  await im.decode();
  return im;
}
// PNG keeps a transparent logo background.
async function readLogo(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = await load(url);
    const s = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = h('canvas', { width: Math.round(im.naturalWidth * s), height: Math.round(im.naturalHeight * s) });
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch {
    throw new Error('That image format is not supported. Use JPG or PNG.');
  } finally { URL.revokeObjectURL(url); }
}

// A faint, transparent picture the size of an A4 page, used by the preview and the Word file alike.
async function watermark() {
  const text = setup.wmText.trim();
  if (!(setup.wmType === 'text' && text) && !(setup.wmType === 'image' && setup.wmImage)) return null;
  const c = h('canvas', { width: 1190, height: 1684 });
  const g = c.getContext('2d');
  g.translate(595, 842);
  g.globalAlpha = 0.12;
  if (setup.wmType === 'text') {
    g.rotate(-Math.PI / 4);
    g.font = 'bold 100px Cambria, Georgia, serif';
    g.font = `bold ${Math.min(170, Math.floor(100 * 1300 / g.measureText(text).width))}px Cambria, Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 0);
  } else {
    const im = await load(setup.wmImage);
    const s = Math.min(800 / im.naturalWidth, 800 / im.naturalHeight);
    g.drawImage(im, -im.naturalWidth * s / 2, -im.naturalHeight * s / 2, im.naturalWidth * s, im.naturalHeight * s);
  }
  return { src: c.toDataURL('image/png'), width: 794, height: 1123 };
}

// ---------- the document: a list of paragraphs ----------
const plainLength = s => String(s).replace(/\\[a-zA-Z]+/g, 'x').replace(/[${}^_\\]/g, '').length;
const WIDTH = 9638; // text width of the A4 page in twips

async function build(questions, setNo, key) {
  const P = [];
  const add = (parts, opts = {}) => P.push({ parts, ...opts });
  const text = (t, o = {}) => ({ text: t, ...o });
  const total = questions.reduce((s, q) => s + setup.marks[typeOf(q)], 0);

  if (setup.logo) {
    const im = await load(setup.logo);
    const s = Math.min(90 / im.naturalHeight, 260 / im.naturalWidth);
    add([{ image: { src: setup.logo, width: Math.round(im.naturalWidth * s), height: Math.round(im.naturalHeight * s) } }], { align: 'center', keepNext: true });
  }
  if (setup.school.trim()) add([text(setup.school.trim(), { b: true, size: 16 })], { align: 'center' });
  add([text(`${setup.title.trim() || 'Physics Test'}${setup.sets > 1 ? ` (Set ${L[setNo]})` : ''}${key ? ' – Answer Key' : ''}`, { b: true, size: 14 })], { align: 'center' });
  add([text(`Class: ${setup.cls}\tTime: ${setup.time}\tMaximum marks: ${total}`)], { tabs: [['center', WIDTH / 2], ['right', WIDTH]], rule: key, after: 120 });
  if (!key) add([text('Name: ______________________\tRoll no.: ____________')], { tabs: [['right', WIDTH]], rule: true, after: 120 });

  let n = 0, section = 0;
  for (const type of Object.keys(TYPES)) {
    const group = questions.filter(q => typeOf(q) === type);
    if (!group.length) continue;
    const mark = setup.marks[type];
    add([text(`Section ${L[section++]}: ${TYPES[type]} (${group.length} × ${mark} = ${group.length * mark} marks)`, { b: true })], { before: 160, after: 120, keepNext: true });
    for (const q of group) {
      n++;
      const start = P.length;
      const body = key ? [] : lines(q.text);
      if (!key) {
        const first = body[0] && !body[0][0].display ? body.shift() : [];
        add([text(`${n}.\t`, { b: true }), ...first], { indent: 567, hanging: 567, tabs: [] });
        for (const line of body) add(line, { indent: 567 });
        for (const image of await pictures(q)) add([{ image }], { indent: 567, align: 'center', before: 60, after: 100 });
        if (type === 'mcq') {
          const opt = i => [text(`(${L[i]}) `), ...lines(q.options[i]).flat().map(p => ({ ...p, display: false }))];
          if (q.options.every(o => plainLength(o) <= 24)) {
            for (const i of [0, 2]) add([...opt(i), text('\t'), ...opt(i + 1)], { indent: 567, tabs: [['left', 5100]] });
          } else for (let i = 0; i < 4; i++) add(opt(i), { indent: 567 });
        }
      } else {
        const answer = type === 'mcq' ? (q.answer === null ? 'Not set' : `(${L[q.answer]}) ${q.options[q.answer]}`) : q.answerText || 'Not added';
        const [first = [], ...rest] = lines(answer);
        add([text(`${n}.\t`, { b: true }), ...first], { indent: 567, hanging: 567 });
        for (const line of rest) add(line, { indent: 567 });
        for (const line of lines(q.solution || '')) add(line, { indent: 567 });
      }
      // Keep one question together on a page.
      for (let i = start; i < P.length - 1; i++) P[i].keepNext = true;
      P.at(-1).after = 160;
    }
  }
  return P;
}

// ---------- preview ----------
function previewParagraph(p) {
  const style = [
    `text-align:${p.align || 'left'}`,
    p.indent ? `padding-left:${p.indent / 20}pt` : '',
    p.hanging ? `text-indent:-${p.hanging / 20}pt` : '',
    `margin:${(p.before || 0) / 20}pt 0 ${(p.after ?? 60) / 20}pt`,
  ].join(';');
  const node = h('div', { className: 'pp' + (p.rule ? ' rule' : ''), style });
  let target = node;
  const hasTab = p.tabs?.length && p.parts.some(s => s.text?.includes('\t'));
  if (hasTab) { node.classList.add('cols'); target = node.appendChild(h('span')); }
  for (const s of p.parts) {
    if (s.math !== undefined) {
      const span = h('span');
      try { window.katex.render(s.math, span, { displayMode: s.display, throwOnError: true, strict: 'ignore' }); } catch { span.textContent = s.math; span.className = 'warn'; }
      target.append(span);
    } else if (s.image) target.append(h('img', { src: s.image.src, width: s.image.width, alt: 'Diagram' }));
    else if (hasTab) {
      s.text.split('\t').forEach((t, i) => {
        if (i) target = node.appendChild(h('span'));
        target.append(h('span', { className: s.b ? 'b' : '' }, t));
      });
    } else {
      const label = /^\d+\.\t$/.test(s.text);
      target.append(h('span', { className: (s.b ? 'b ' : '') + (label ? 'qno' : ''), style: s.size ? `font-size:${s.size}pt` : '' }, label ? s.text.trim() : s.text));
    }
  }
  return node;
}

function download(name, blob) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- page ----------
export function paperView(data, addQuestion, saveData) {
  const root = h('div');
  const draw = () => {
    const own = ownQuestions(data);
    picked = picked.filter(id => own.some(q => q.id === id));
    root.replaceChildren(...(step === 'preview' && picked.length ? preview(own) : step === 'choose' ? choose(own) : ask(own)));
  };

  const go = next => { step = next; draw(); window.scrollTo(0, 0); };
  const imageInput = (label, key) => h('div', {},
    h('div', { className: 'row' },
      pickFile('image/*', f => readLogo(f).then(u => { setup[key] = u; draw(); }).catch(e => toast(e.message)), setup[key] ? `Change ${label}` : `Add ${label}`),
      setup[key] && h('button', { type: 'button', className: 'ghost', onclick: () => { setup[key] = ''; draw(); } }, `Remove ${label}`)),
    setup[key] && h('img', { className: 'brand-thumb', src: setup[key], alt: label }));
  const inChapters = own => own.filter(q => setup.chapters.has(groupOf(q)));

  async function cropFor(q) {
    cropDialog(q.image, async url => {
      q.figureImg = url; q.showImage = false;
      await saveData(); draw();
    });
  }
  const cropNotice = (q, label) => h('div', { className: 'card' },
    h('p', { className: 'warn', style: 'margin-top:0' }, `${label}: cut the diagram out of the photo. Only the diagram goes on the paper, not the whole photo.`),
    h('img', { className: 'brand-thumb', src: q.image, alt: 'Question photo' }),
    h('div', { className: 'row' },
      h('button', { onclick: () => cropFor(q) }, '✂ Crop diagram'),
      h('button', { className: 'ghost', onclick: async () => { q.showImage = false; await saveData(); draw(); } }, 'It has no diagram')));

  function makeSets(own) {
    const chosen = picked.map(id => own.find(q => q.id === id));
    order = [chosen.map(q => q.id)];
    if (setup.sets > 1) order.push(shuffle(chosen).map(q => q.id));
    showSet = 0;
  }

  const randomPick = own => {
    const pool = inChapters(own);
    picked = Object.keys(TYPES).flatMap(t => shuffle(pool.filter(q => typeOf(q) === t)).slice(0, setup.count[t]).map(q => q.id));
  };

  function ask(own) {
    const head = h('div', { className: 'page-head' }, h('div', {},
      h('h1', {}, 'Paper Maker'),
      h('p', { className: 'muted', style: 'margin:0' }, `Uses only the questions you added (${own.length}).`)),
      h('button', { className: 'ghost', onclick: addQuestion }, '+ Add question'));
    if (!own.length) return [head, h('div', { className: 'card' }, 'You have not added any questions yet. Add some with the button above, or upload a photo in the Chat Portal.')];

    const chapters = [...new Set(own.map(groupOf))].sort();
    if (![...setup.chapters].some(c => chapters.includes(c))) setup.chapters = new Set(chapters);
    const pool = inChapters(own);
    const input = (label, key, extra = {}) => h('label', {}, label, h('input', { ...extra, value: setup[key], oninput: e => (setup[key] = e.target.value) }));
    const number = (obj, type, label, max) => h('input', {
      type: 'number', min: 0, max, value: obj[type], 'aria-label': label, disabled: max === 0,
      oninput: e => (obj[type] = Math.max(0, Math.floor(Number(e.target.value) || 0))),
    });
    const radio = (name, value, label) => h('label', { className: 'inline' },
      h('input', { type: 'radio', name, checked: setup[name] === value, onchange: () => (setup[name] = value) }), label);

    const next = () => {
      const now = inChapters(own);
      for (const t of Object.keys(TYPES)) {
        const have = now.filter(q => typeOf(q) === t).length;
        if (setup.count[t] > have) return toast(`You asked for ${setup.count[t]} ${TYPES[t]} questions, but only ${have} are in the chosen chapters.`);
      }
      if (!Object.values(setup.count).some(Boolean)) return toast('Enter how many questions you want.');
      if (setup.keep) saveDefaults().catch(() => toast('The defaults could not be saved on this device.'));
      if (setup.mode === 'random') { randomPick(own); makeSets(own); go('preview'); } else { picked = picked.filter(id => now.some(q => q.id === id)); go('choose'); }
    };

    return [head,
      h('div', { className: 'card' },
        h('h3', {}, '1. How many questions of each type?'),
        h('div', { className: 'types' },
          h('b', {}, 'Type'), h('b', {}, 'Number'), h('b', {}, 'Marks each'),
          Object.entries(TYPES).flatMap(([t, name]) => {
            const have = pool.filter(q => typeOf(q) === t).length;
            setup.count[t] = Math.min(setup.count[t], have);
            return [h('span', {}, name, h('small', { className: 'muted' }, ` (${have} available)`)), number(setup.count, t, `Number of ${name}`, have), number(setup.marks, t, `Marks for ${name}`)];
          }))),
      h('div', { className: 'card' },
        h('h3', {}, '2. Which folders or chapters?'),
        h('div', { className: 'row' }, chapters.map(c => h('label', { className: 'inline' },
          h('input', { type: 'checkbox', checked: setup.chapters.has(c), onchange: e => { e.target.checked ? setup.chapters.add(c) : setup.chapters.delete(c); draw(); } }), c)))),
      h('div', { className: 'card' },
        h('h3', {}, '3. How should they be picked?'),
        h('div', { className: 'row' }, radio('mode', 'random', 'Pick at random'), radio('mode', 'manual', 'I will choose')),
        h('h3', {}, '4. Paper details'),
        h('div', { className: 'grid' },
          input('College / school name', 'school'), input('Test title', 'title'), input('Class', 'cls'), input('Time', 'time'),
          h('label', {}, 'Sets', (() => {
            const s = h('select', { onchange: e => (setup.sets = Number(e.target.value)) }, h('option', { value: 1 }, 'One paper'), h('option', { value: 2 }, 'Set A and Set B (order shuffled)'));
            s.value = setup.sets;
            return s;
          })())),
        h('h3', {}, '5. Logo and watermark'),
        imageInput('logo', 'logo'),
        h('label', {}, 'Watermark', (() => {
          const s = h('select', { onchange: e => { setup.wmType = e.target.value; draw(); } },
            h('option', { value: 'none' }, 'No watermark'), h('option', { value: 'text' }, 'Text'), h('option', { value: 'image' }, 'Picture'));
          s.value = setup.wmType;
          return s;
        })()),
        setup.wmType === 'text' && input('Watermark text', 'wmText'),
        setup.wmType === 'image' && imageInput('watermark picture', 'wmImage'),
        h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: setup.keep, onchange: e => (setup.keep = e.target.checked) }), 'Save college name, logo and watermark as my default'),
        h('div', { className: 'row' }, h('button', { onclick: next }, setup.mode === 'manual' ? 'Next' : 'Next: preview')))];
  }

  function choose(own) {
    const pool = inChapters(own);
    const counters = {};
    const update = () => {
      for (const [t, el] of Object.entries(counters)) el.textContent = `${TYPES[t]}: ${picked.filter(id => pool.some(q => q.id === id && typeOf(q) === t)).length} of ${setup.count[t]} chosen`;
    };
    const blocks = Object.keys(TYPES).filter(t => setup.count[t]).map(t => h('div', { className: 'card' },
      (counters[t] = h('h3', {})),
      pool.filter(q => typeOf(q) === t).map(q => {
        const box = h('input', {
          type: 'checkbox', checked: picked.includes(q.id),
          onchange: e => {
            const already = picked.filter(id => pool.some(x => x.id === id && typeOf(x) === t)).length;
            if (e.target.checked && already >= setup.count[t]) { e.target.checked = false; return toast(`You asked for ${setup.count[t]}. Untick one first.`); }
            picked = e.target.checked ? [...picked, q.id] : picked.filter(id => id !== q.id);
            update();
          },
        });
        const body = h('div', {}, lines(q.text).map(l => previewParagraph({ parts: l, after: 40 })), h('small', { className: 'muted' }, [groupOf(q), q.topic].filter(Boolean).join(' · ')));
        return h('label', { className: 'pick' }, box, body);
      })));
    update();
    const next = () => {
      for (const t of Object.keys(TYPES)) {
        const have = picked.filter(id => pool.some(q => q.id === id && typeOf(q) === t)).length;
        if (have !== setup.count[t]) return toast(`Choose ${setup.count[t]} ${TYPES[t]} questions. You have ${have}.`);
      }
      makeSets(own);
      go('preview');
    };
    return [
      h('div', { className: 'page-head' }, h('h1', {}, 'Choose your questions')),
      ...blocks,
      h('div', { className: 'row' }, h('button', { className: 'ghost', onclick: () => go('ask') }, 'Back'), h('button', { onclick: next }, 'Next: preview')),
    ];
  }

  function preview(own) {
    const questions = set => order[set].map(id => own.find(q => q.id === id)).filter(Boolean);
    const all = questions(0);
    const errors = all.flatMap((q, i) => problems(q).map(p => `Question ${i + 1} (${(q.text || '').slice(0, 40)}…): ${p}`));
    const unanswered = all.filter(q => (typeOf(q) === 'mcq' ? q.answer === null : !q.answerText)).length;
    const sheet = h('div', { className: 'sheet' }, 'Preparing preview…');
    const uncropped = all.map((q, i) => ({ q, i })).filter(x => needsCrop(x.q));
    Promise.all([build(questions(showSet), showSet, showKey), watermark()])
      .then(([ps, mark]) => {
        sheet.replaceChildren(...ps.map(previewParagraph));
        sheet.style.backgroundImage = mark ? `url(${mark.src})` : '';
      })
      .catch(() => (sheet.textContent = 'A diagram in one of these questions could not be loaded. Open that question and add the picture again.'));

    const save = async key => {
      try {
        for (let s = 0; s < order.length; s++) {
          const blob = docxBlob(await build(questions(s), s, key), { watermark: await watermark() });
          const base = (setup.title.trim() || 'Physics Test').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'Physics Test';
          download(`${base}${setup.sets > 1 ? ` Set ${L[s]}` : ''}${key ? ' Answer Key' : ''}.docx`, blob);
        }
      } catch (e) { toast(`Could not create the Word file: ${e.message}`); }
    };
    const tab = (label, on, click) => h('button', { className: on ? '' : 'ghost', onclick: () => { click(); draw(); } }, label);

    return [
      h('div', { className: 'page-head' }, h('h1', {}, 'Preview')),
      all.some(q => q.check) && h('p', { className: 'warn' }, `${all.filter(q => q.check).length} imported question(s) have not been checked against the PDF yet.`),
      errors.length > 0 && h('div', { className: 'card' }, h('b', { className: 'warn' }, 'Fix these before downloading:'), errors.map(e => h('p', { className: 'warn' }, e))),
      unanswered > 0 && h('p', { className: 'warn' }, `${unanswered} question(s) have no answer saved, so the answer key will be incomplete.`),
      h('div', { className: 'row' },
        order.length > 1 && order.map((_, i) => tab(`Set ${L[i]}`, showSet === i, () => (showSet = i))),
        tab('Question paper', !showKey, () => (showKey = false)),
        tab('Answer key', showKey, () => (showKey = true))),
      ...uncropped.map(x => cropNotice(x.q, `Question ${x.i + 1}`)),
      sheet,
      h('div', { className: 'row' },
        h('button', { className: 'ghost', onclick: () => go(setup.mode === 'manual' ? 'choose' : 'ask') }, 'Back'),
        setup.mode === 'random' && h('button', { className: 'ghost', onclick: () => { randomPick(own); makeSets(own); draw(); } }, 'Pick different questions'),
        h('button', { disabled: errors.length + uncropped.length > 0, onclick: () => save(false) }, 'Download Word paper'),
        h('button', { className: 'ghost', disabled: errors.length + uncropped.length > 0, onclick: () => save(true) }, 'Download answer key')),
      h('p', { className: 'muted' }, 'Page breaks in Word can differ slightly from this preview.'),
    ].filter(Boolean);
  }

  loadDefaults().catch(() => {}).then(draw);
  return [root];
}
