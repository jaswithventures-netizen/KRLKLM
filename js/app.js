import * as store from './store.js';
import * as ai from './ai.js';
import { h, maths, rich, toast, field, pickFile, readImage } from './ui.js';

const view = document.getElementById('view');
let data, live, settings, draft, messages = [], busy = false;
const filters = { cls: '11', year: '', chapter: '', topic: '' };
const L = 'ABCD';

const teacher = () => !!settings.teacher;
const shown = () => (teacher() ? data : live);
const uniq = a => [...new Set(a.filter(Boolean))].sort();

async function save() { data.updatedAt = Date.now(); await store.set('data', data); header(); }
const saveDraft = () => store.set('draft', draft || null);
const saveSettings = () => store.set('settings', settings);

async function run(fn) {
  if (busy) return;
  busy = true; document.body.style.cursor = 'wait';
  view.querySelectorAll('button').forEach(b => (b.disabled = true));
  try { await fn(); } catch (e) { toast(e.message); }
  busy = false; document.body.style.cursor = '';
  render();
}

// ---------- header ----------
function header() {
  const p = shown().profile;
  document.getElementById('tname').textContent = p.name || 'Physics';
  document.getElementById('tsub').textContent = p.subtitle;
  const a = document.getElementById('avatar');
  p.photo ? (a.src = p.photo) : a.removeAttribute('src');
  const m = document.getElementById('mode');
  m.textContent = teacher() ? 'Exit teacher mode' : 'Teacher mode';
  const tabs = [['theory', 'Theory'], ['pyq', 'PYQ'], ['generated', 'Generated Questions'], ...(teacher() ? [['chat', 'Chat portal'], ['settings', 'Settings']] : [])];
  document.getElementById('nav').replaceChildren(...tabs.map(([id, t]) => h('a', { href: '#/' + id, className: route() === id ? 'on' : '' }, t)));
}
document.getElementById('mode').onclick = async () => { settings.teacher = !teacher(); await saveSettings(); render(); };
const route = () => location.hash.slice(2) || 'theory';

// ---------- theory ----------
function theoryForm(t, done) {
  const v = { ...t };
  return h('div', { className: 'card' },
    field('Class (11 or 12)', v.cls, x => (v.cls = x)),
    field('Chapter', v.chapter, x => (v.chapter = x)),
    field('Title', v.title, x => (v.title = x)),
    field('Formulas and notes, one per line. Put maths between $ signs.', v.body, x => (v.body = x), 'textarea', { rows: 8 }),
    h('div', { className: 'row' },
      h('button', { onclick: () => done(v) }, 'Save'),
      h('button', { className: 'ghost', onclick: render }, 'Cancel')));
}
async function putTheory(v) {
  if (!v.title.trim()) return toast('Give the sheet a title.');
  v.cls = v.cls.trim() === '12' ? '12' : '11';
  const i = data.theory.findIndex(t => t.id === v.id);
  i < 0 ? data.theory.push(v) : (data.theory[i] = v);
  filters.cls = v.cls;
  await save(); render();
}
function theoryCard(t) {
  const card = h('div', { className: 'card' }, h('h3', {}, t.title), rich(t.body));
  if (teacher()) card.append(h('div', { className: 'row' },
    h('button', { className: 'ghost', onclick: () => card.replaceWith(theoryForm(t, putTheory)) }, 'Edit'),
    h('button', { className: 'danger', onclick: async () => { if (confirm(`Delete "${t.title}"?`)) { data.theory = data.theory.filter(x => x.id !== t.id); await save(); render(); } } }, 'Delete')));
  return card;
}
function theoryView() {
  const list = shown().theory.filter(t => t.cls === filters.cls);
  const root = [h('h1', {}, 'Formula sheets'), h('div', { className: 'row' },
    ['11', '12'].map(c => h('button', { className: filters.cls === c ? '' : 'ghost', onclick: () => { filters.cls = c; render(); } }, 'Class ' + c)),
    teacher() && h('button', { className: 'ghost', onclick: e => e.target.parentNode.after(theoryForm({ id: store.uid(), cls: filters.cls, chapter: '', title: '', body: '' }, putTheory)) }, '+ Add sheet'))];
  for (const ch of uniq(list.map(t => t.chapter || 'Other'))) root.push(h('h2', {}, ch), ...list.filter(t => (t.chapter || 'Other') === ch).map(theoryCard));
  if (!list.length) root.push(h('p', { className: 'muted' }, 'No sheets yet.'));
  return root;
}

// ---------- questions ----------
function questionCard(q) {
  let picked = null;
  const result = h('p', { role: 'status' });
  const opts = q.options.map((o, i) => h('label', { className: 'opt' },
    h('input', { type: 'radio', name: 'q' + q.id, onchange: () => { picked = i; opts.forEach(x => x.classList.remove('right', 'wrong')); result.textContent = ''; } }),
    h('b', {}, L[i]), rich(o)));
  const check = () => {
    if (q.answer === null) return (result.textContent = 'The teacher has not confirmed an answer for this question yet.');
    if (picked === null) return (result.textContent = 'Choose an option first.');
    const ok = picked === q.answer;
    opts[picked].classList.add(ok ? 'right' : 'wrong');
    result.textContent = ok ? '✓ Correct' : '✗ Not correct. Try again.';
  };
  return h('div', { className: 'card' },
    h('div', { className: 'muted' }, [q.year, q.chapter, q.topic].filter(Boolean).join(' · ')),
    rich(q.text),
    q.image && (q.showImage || teacher()) && h('img', { className: 'photo', src: q.image, alt: 'Original question photo with diagram' }),
    q.image && teacher() && !q.showImage && h('div', { className: 'muted' }, 'Photo is hidden from students.'),
    opts,
    h('div', { className: 'row' },
      h('button', { onclick: check }, 'Check answer'),
      teacher() && h('button', { className: 'ghost', onclick: () => openDraft({ ...q, confirmed: q.answer !== null }) }, 'Edit'),
      teacher() && h('button', { className: 'danger', onclick: async () => { if (confirm('Delete this question?')) { data.questions = data.questions.filter(x => x.id !== q.id); await save(); render(); } } }, 'Delete'),
      teacher() && q.answer === null && h('span', { className: 'warn' }, 'Answer not set')),
    result);
}
const blank = bank => ({ id: store.uid(), bank, chapter: '', topic: '', year: '', text: '', options: ['', '', '', ''], answer: null, confirmed: false, image: '', showImage: false });
async function openDraft(d) {
  if (draft && draft.id !== d.id && !confirm('Discard the unsaved question you are working on?')) return;
  draft = structuredClone(d); await saveDraft();
  route() === 'chat' ? render() : (location.hash = '#/chat');
}
function select(label, values, key) {
  const s = h('select', { onchange: e => { filters[key] = e.target.value; render(); } },
    h('option', { value: '' }, 'All'), values.map(v => h('option', { value: v }, v)));
  s.value = values.includes(filters[key]) ? filters[key] : (filters[key] = '');
  return h('label', {}, label, s);
}
function pyqView() {
  const all = shown().questions.filter(q => q.bank === 'pyq');
  const bar = h('div', { className: 'grid' },
    select('Year', uniq(all.map(q => q.year)).reverse(), 'year'),
    select('Chapter', uniq(all.map(q => q.chapter)), 'chapter'),
    select('Topic', uniq(all.map(q => q.topic)), 'topic'));
  const list = all.filter(q => ['year', 'chapter', 'topic'].every(k => !filters[k] || q[k] === filters[k]));
  return [h('h1', {}, 'Previous Year Questions'), bar,
    teacher() && h('div', { className: 'row' }, h('button', { className: 'ghost', onclick: () => openDraft(blank('pyq')) }, '+ Add PYQ')),
    h('p', { className: 'muted' }, `${list.length} question(s)`), ...list.map(questionCard)];
}
function generatedView() {
  const all = shown().questions.filter(q => q.bank === 'generated');
  return [h('h1', {}, 'Generated Questions'),
    teacher() && h('div', { className: 'row' }, h('button', { className: 'ghost', onclick: () => openDraft(blank('generated')) }, '+ Add question')),
    h('p', { className: 'muted' }, all.length ? 'Open a chapter folder.' : 'No questions yet.'),
    ...uniq(all.map(q => q.chapter || 'Unsorted')).map(ch => {
      const items = all.filter(q => (q.chapter || 'Unsorted') === ch);
      return h('details', { className: 'folder' }, h('summary', {}, `📁 ${ch} (${items.length})`), items.map(questionCard));
    })];
}

// ---------- question editor ----------
const fromAI = (r, base) => ({
  ...base,
  text: String(r.text || ''), options: [0, 1, 2, 3].map(i => String(r.options?.[i] ?? '')),
  chapter: String(r.chapter || base.chapter), topic: String(r.topic || base.topic), year: String(r.year || ''),
  suggestion: [0, 1, 2, 3].includes(r.suggestedAnswer) ? { answer: r.suggestedAnswer, reason: String(r.reason || '') } : null,
  warnings: String(r.warnings || ''), answer: null, confirmed: false,
});

function editor() {
  const d = draft;
  const preview = h('div', { className: 'card' });
  const confirmBox = h('input', { type: 'checkbox', checked: !!d.confirmed, onchange: e => { d.confirmed = e.target.checked; saveDraft(); } });
  const unconfirm = () => { d.confirmed = confirmBox.checked = false; };
  const paint = () => {
    preview.replaceChildren(h('div', { className: 'muted' }, 'Preview'), rich(d.text), ...d.options.map((o, i) => rich(`${L[i]}. ${o}`)));
    saveDraft();
  };
  const set = (k, checkKey) => v => { d[k] = v; if (checkKey) unconfirm(); paint(); };
  paint();

  const saveQ = async () => {
    if (!d.text.trim() || d.options.some(o => !o.trim())) return toast('Fill in the question and all four options.');
    if (!d.chapter.trim()) return toast('Enter a chapter so the question goes in the right folder.');
    if (d.answer !== null && !d.confirmed) return toast('Tick the box to confirm the answer, or choose "Not set yet".');
    const q = store.clean({ theory: [], questions: [{ ...d, chapter: d.chapter.trim(), answer: d.confirmed ? d.answer : null }] }).questions[0];
    const i = data.questions.findIndex(x => x.id === q.id);
    i < 0 ? data.questions.push(q) : (data.questions[i] = q);
    await save(); draft = null; await saveDraft();
    toast(`Saved to ${q.bank === 'pyq' ? 'PYQ' : 'Generated Questions'} → ${q.chapter}`); render();
  };

  const similar = () => run(async () => {
    if (!d.text.trim()) throw new Error('Add the question text first.');
    const r = await ai.similarQuestion(settings, d, d.image);
    draft = { ...fromAI(r, { ...d, id: store.uid(), bank: 'generated' }), image: r.hasDiagram ? d.image : '', showImage: false, previous: { ...d, previous: undefined } };
    if (draft.image) draft.warnings = `Check that the diagram still matches the new question. ${draft.warnings}`;
    await saveDraft();
  });

  const answer = h('select', { onchange: e => { d.answer = e.target.value === '' ? null : Number(e.target.value); unconfirm(); saveDraft(); } },
    h('option', { value: '' }, 'Not set yet'), [...L].map((l, i) => h('option', { value: i }, l)));
  answer.value = d.answer ?? '';
  const bank = h('select', { onchange: e => { d.bank = e.target.value; saveDraft(); } },
    h('option', { value: 'generated' }, 'Generated Questions'), h('option', { value: 'pyq' }, 'Previous Year Questions'));
  bank.value = d.bank;

  return h('section', { className: 'card' },
    h('h2', {}, 'Review the question'),
    d.warnings && h('p', { className: 'warn' }, d.warnings),
    d.image && h('img', { className: 'photo', src: d.image, alt: 'Original photo' }),
    d.image && h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: d.showImage, onchange: e => { d.showImage = e.target.checked; saveDraft(); } }), 'Show this photo to students (check it has no marked answer)'),
    h('div', { className: 'row' },
      pickFile('image/*', f => run(async () => { d.image = await readImage(f); await saveDraft(); }), d.image ? 'Replace photo' : 'Attach photo'),
      d.image && h('button', { className: 'ghost', onclick: () => run(async () => { Object.assign(draft, fromAI(await ai.readQuestion(settings, d.image), d)); await saveDraft(); }) }, 'Read photo again')),
    field('Question', d.text, set('text', true), 'textarea', { rows: 4 }),
    d.options.map((o, i) => field('Option ' + L[i], o, v => { d.options[i] = v; unconfirm(); paint(); })),
    preview,
    h('div', { className: 'grid' },
      h('label', {}, 'Save in', bank),
      field('Chapter', d.chapter, set('chapter')), field('Topic', d.topic, set('topic')), field('Year (PYQ)', d.year, set('year'))),
    d.suggestion && h('div', { className: 'muted' }, rich(`AI suggests ${L[d.suggestion.answer]} (please verify). ${d.suggestion.reason}`)),
    h('label', {}, 'Correct answer', answer),
    h('label', { className: 'inline' }, confirmBox, 'I have checked this answer myself'),
    h('p', {}, h('b', {}, 'What should happen next?')),
    h('div', { className: 'row' },
      h('button', { onclick: saveQ }, 'Save this question'),
      h('button', { className: 'ghost', onclick: similar }, 'Generate a similar question'),
      d.previous && h('button', { className: 'ghost', onclick: async () => { draft = d.previous; await saveDraft(); render(); } }, 'Back to original'),
      h('button', { className: 'danger', onclick: async () => { if (confirm('Discard this question?')) { draft = null; await saveDraft(); render(); } } }, 'Discard')));
}

// ---------- chat ----------
async function photoIn(file) {
  if (draft && !confirm('Discard the unsaved question you are working on?')) return;
  await run(async () => {
    draft = { ...blank('generated'), image: await readImage(file) };
    await saveDraft(); // the photo is kept even if reading fails
    if (!settings.key) throw new Error('Photo attached. Add an AI key in Settings to read it, or type the question.');
    toast('Reading the photo…');
    Object.assign(draft, fromAI(await ai.readQuestion(settings, draft.image), draft));
    await saveDraft();
  });
}

function actionCard(a, m) {
  const old = data.theory.find(t => t.id === a.id);
  const q = data.questions.find(x => x.id === a.id);
  let label, body, apply;
  if (a.type === 'add_theory') {
    label = `Add sheet to Class ${a.cls}: ${a.title}`; body = a.body;
    apply = () => data.theory.push(...store.clean({ theory: [{ ...a, id: store.uid() }], questions: [] }).theory);
  } else if (a.type === 'update_theory' && old) {
    label = `Change sheet: ${old.title}`; body = `NEW\n${a.body || old.body}\n\nBEFORE\n${old.body}`;
    apply = () => Object.assign(old, { title: String(a.title || old.title), body: String(a.body || old.body) });
  } else if (a.type === 'delete_theory' && old) {
    label = `Delete sheet: ${old.title}`; body = old.body;
    apply = () => (data.theory = data.theory.filter(t => t !== old));
  } else if (a.type === 'move_question' && q) {
    label = `Move question to ${a.chapter} / ${a.topic || q.topic}`; body = q.text;
    apply = () => Object.assign(q, { chapter: String(a.chapter || q.chapter), topic: String(a.topic || q.topic) });
  } else return null;
  return h('div', { className: 'card' }, h('h3', {}, label), rich(body || ''),
    a.done ? h('div', { className: 'muted' }, a.done) : h('div', { className: 'row' },
      h('button', { onclick: async () => { apply(); a.done = 'Applied'; await save(); render(); } }, 'Apply'),
      h('button', { className: 'ghost', onclick: () => { a.done = 'Dismissed'; render(); } }, 'Dismiss')));
}

async function send(text) {
  if (!text.trim() || busy) return;
  const history = messages.slice(-6).map(m => ({ who: m.me ? 'teacher' : 'assistant', text: m.text }));
  messages.push({ me: true, text });
  await run(async () => {
    const context = { theory: data.theory, questions: data.questions.map(q => ({ id: q.id, bank: q.bank, chapter: q.chapter, topic: q.topic, year: q.year, text: q.text.slice(0, 200) })) };
    const r = await ai.chat(settings, text, context, history);
    messages.push({ text: String(r.reply || ''), actions: Array.isArray(r.actions) ? r.actions : [], show: Array.isArray(r.show) ? r.show : [] });
  });
}

function chatView() {
  const input = h('textarea', { rows: 2, placeholder: 'e.g. Add the lens maker’s formula to Class 12 Ray Optics' });
  return [h('h1', {}, 'Chat portal'),
    !settings.key && h('p', { className: 'warn' }, 'No AI key yet. Add one in Settings. You can still type questions by hand.'),
    ...messages.map(m => h('div', {},
      h('div', { className: 'card' + (m.me ? ' me' : '') }, rich(m.text)),
      (m.actions || []).map(a => actionCard(a, m)),
      (m.show || []).map(id => {
        const t = data.theory.find(x => x.id === id), q = data.questions.find(x => x.id === id);
        return t ? theoryCard(t) : q ? questionCard(q) : null;
      }))),
    draft && editor(),
    h('div', { className: 'card' }, input, h('div', { className: 'row' },
      h('button', { onclick: () => send(input.value) }, 'Send'),
      pickFile('image/*', photoIn, '📷 Upload or take a question photo')))];
}

// ---------- settings ----------
function download(name, obj) {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function settingsView() {
  const p = data.profile;
  return [h('h1', {}, 'Settings'),
    h('div', { className: 'card' }, h('h3', {}, 'Teacher profile'),
      p.photo && h('img', { className: 'photo', src: p.photo, alt: 'Teacher', style: 'max-height:140px' }),
      h('div', { className: 'row' }, pickFile('image/*', f => run(async () => { p.photo = await readImage(f, 400); await save(); }), 'Choose photo')),
      field('Name', p.name, v => { p.name = v; save(); }),
      field('Line under the name', p.subtitle, v => { p.subtitle = v; save(); })),
    h('div', { className: 'card' }, h('h3', {}, 'AI connection (Google Gemini)'),
      h('p', { className: 'muted' }, 'The key stays in this browser and is never put in the published files. Get one at aistudio.google.com. On the free tier Google may use what you send to improve its products, so do not send student details.'),
      field('API key', settings.key, v => { settings.key = v.trim(); saveSettings(); }, 'input', { type: 'password', autocomplete: 'off' }),
      field('Model', settings.model || ai.DEFAULT_MODEL, v => { settings.model = v.trim(); saveSettings(); })),
    h('div', { className: 'card' }, h('h3', {}, 'Publish to students'),
      h('p', { className: 'muted' }, 'Your edits are saved only in this browser. To show them to students, download content.json and upload it to your GitHub repository, replacing the old one.'),
      h('div', { className: 'row' },
        h('button', { onclick: () => download('content.json', data) }, 'Download content.json'),
        pickFile('.json,application/json', f => run(async () => {
          const d = store.clean(JSON.parse(await f.text()));
          if (!confirm('Replace everything in this browser with this file?')) return;
          await store.set('backup', data); data = d; await save();
        }), 'Restore from file')))];
}

// ---------- start ----------
function render() {
  header();
  const r = route();
  const views = { theory: theoryView, pyq: pyqView, generated: generatedView, ...(teacher() ? { chat: chatView, settings: settingsView } : {}) };
  view.replaceChildren(...(views[r] || theoryView)().filter(Boolean));
}

async function start() {
  const pub = await store.published();
  settings = (await store.get('settings')) || {};
  const local = await store.get('data');
  const empty = { version: 1, updatedAt: 0, profile: { name: '', subtitle: '', photo: '' }, theory: [], questions: [] };
  // A newer published file (e.g. from another device) wins; the old local copy is kept as a backup.
  if (local && (!pub || local.updatedAt > pub.updatedAt)) data = local;
  else {
    if (local && local.updatedAt < pub.updatedAt) await store.set('backup', local);
    data = structuredClone(pub || empty);
  }
  live = pub || empty;
  draft = await store.get('draft');
  addEventListener('hashchange', render);
  render();
}
start().catch(e => (view.textContent = 'Could not start: ' + e.message));
