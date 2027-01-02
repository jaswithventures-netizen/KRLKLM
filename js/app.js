import * as store from './store.js';
import * as ai from './ai.js';
import { h, rich, toast, field, pickFile, readImage, cropImage } from './ui.js';
import { FIGURES } from './figures.js';
import { paperView, TYPES } from './paper.js';
import { initKeyboard } from './keyboard.js';
import { initZoom, cropDialog, showPicture } from './viewer.js';
import { importView, pageImage } from './importer.js';

const view = document.getElementById('view');
const headerEl = document.getElementById('app-header');

let data, live, settings, draft, session = null;
let studentGuest = false;
let authTab = 'login';
let messages = [];
let chatImage = '';
let busy = false;

const filters = {
  cls: '11',
  theorySearch: '',
  theoryChapter: '',
  theoryBookmarked: false,
  main: { year: '', chapter: '', topic: '', search: '', bookmarked: false },
  advanced: { year: '', chapter: '', topic: '', search: '', bookmarked: false },
  generated: { search: '', bookmarked: false },
};
const L = 'ABCD';
const isOptIdx = v => [0, 1, 2, 3].includes(v);

function fxBurst(el) {
  try {
    const fx = window.PhysicsFX;
    if (!fx) return;
    if (el && typeof fx.burstAt === 'function') {
      fx.burstAt(el);
      return;
    }
    if (typeof fx.burst !== 'function') return;
    const r = el?.getBoundingClientRect?.();
    const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
    fx.burst(x, y);
  } catch { /* optional FX */ }
}

function mountVisual(el, type = 'atom', opts = {}) {
  try {
    const vis = window.PhysicsVisuals;
    if (!vis || !el || typeof vis.mount !== 'function') return false;
    return !!vis.mount(el, { type, ...opts });
  } catch { return false; }
}

function onImgError(e) {
  const im = e.currentTarget;
  if (!im || im.dataset.broken) return;
  im.dataset.broken = '1';
  im.style.display = 'none';
  im.after(h('span', { className: 'muted img-missing' }, 'Image unavailable.'));
}

function isBookmarked(id) {
  return !!id && Array.isArray(settings?.bookmarks) && settings.bookmarks.includes(id);
}

async function toggleBookmark(id) {
  if (!id || !settings) return;
  const list = Array.isArray(settings.bookmarks) ? settings.bookmarks : (settings.bookmarks = []);
  const i = list.indexOf(id);
  if (i >= 0) {
    list.splice(i, 1);
    toast('Removed from bookmarks.');
  } else {
    list.push(id);
    toast('Saved to bookmarks.');
  }
  await saveSettings();
}

function bookmarkBtn(id) {
  const on = isBookmarked(id);
  return h('button', {
    type: 'button',
    className: 'ghost bookmark-btn' + (on ? ' active' : ''),
    'aria-pressed': String(on),
    title: on ? 'Remove bookmark' : 'Bookmark this item',
    onclick: async e => {
      await toggleBookmark(id);
      const next = isBookmarked(id);
      const btn = e.currentTarget;
      btn.classList.toggle('active', next);
      btn.setAttribute('aria-pressed', String(next));
      btn.textContent = next ? '★ Saved' : '☆ Save';
      if (filters.theoryBookmarked || filters.main.bookmarked || filters.advanced.bookmarked || filters.generated.bookmarked) {
        render();
      }
    },
  }, on ? '★ Saved' : '☆ Save');
}

const teacher = () => !!session && session.role === 'teacher';
const shown = () => (teacher() ? data : live);
const uniq = a => [...new Set(a.filter(Boolean))].sort();

async function save() { data.updatedAt = Date.now(); await store.set('data', data); header(); }
const saveDraft = () => store.set('draft', draft || null);
const saveSettings = () => store.set('settings', settings);
const saveChat = () => store.set('chatHistory', messages.slice(-40));

function applyTheme() {
  if (settings?.theme === 'dark' || settings?.theme === 'light') {
    document.documentElement.setAttribute('data-theme', settings.theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

const themeToggleBtn = document.getElementById('theme-toggle');
if (themeToggleBtn) {
  themeToggleBtn.onclick = async () => {
    if (!settings) return;
    const cur = document.documentElement.getAttribute('data-theme');
    settings.theme = cur === 'dark' ? 'light' : 'dark';
    applyTheme();
    await saveSettings();
  };
}

async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.style.cursor = 'wait';
  view?.querySelectorAll('button').forEach(b => (b.disabled = true));
  try { await fn(); } catch (e) { toast(e?.message || 'Something went wrong.'); }
  finally {
    busy = false;
    document.body.style.cursor = '';
    render();
  }
}

// ---------- header & routing ----------
const route = () => {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  return raw || 'theory';
};

function purpleAvatar(cls = '') {
  return h('span', { className: 'purple-avatar' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' },
    h('span', { className: 'purple-ring' }),
    h('img', { src: 'figures/purple-bot.jpg', alt: '', decoding: 'async' }),
    h('span', { className: 'purple-spark s1' }, '✦'),
    h('span', { className: 'purple-spark s2' }, '✧'));
}

function header() {
  if (!headerEl || !data || !live) return;
  if (!teacher() && !studentGuest) {
    headerEl.classList.add('hidden');
    return;
  }
  headerEl.classList.remove('hidden');
  const p = shown().profile || {};
  const tname = document.getElementById('tname');
  const tsub = document.getElementById('tsub');
  if (tname) {
    const raw = (p.name || '').trim();
    tname.textContent = (!raw || raw === 'Physics Classroom' || raw === 'Your name') ? 'Photon' : raw;
  }
  if (tsub) {
    tsub.textContent = teacher()
      ? `${p.subtitle || 'Teacher'} · ${session.email}`
      : (p.subtitle || 'JEE Main & Advanced');
  }
  const a = document.getElementById('avatar');
  if (a) p.photo ? (a.src = p.photo) : a.removeAttribute('src');

  const m = document.getElementById('mode');
  if (m) m.textContent = teacher() ? 'Logout' : 'Teacher Login';

  const tabs = [
    ['theory', 'Theory'],
    ['pyq-main', 'JEE Main PYQs'],
    ['pyq-adv', 'JEE Advanced PYQs'],
    ['generated', 'Generated Questions'],
    ...(teacher() ? [['import', 'PDF Import'], ['paper', 'Paper Maker'], ['settings', 'Settings']] : []),
  ];
  const nav = document.getElementById('nav');
  if (nav) {
    nav.replaceChildren(
      ...tabs.map(([id, t]) => h('a', { href: '#/' + id, className: route() === id ? 'on' : '' }, t)),
      ...(teacher() ? [h('a', {
        href: '#/chat',
        className: 'purple-nav' + (route() === 'chat' ? ' on' : ''),
        'aria-label': 'Open Purple',
        title: 'Open Purple',
      }, purpleAvatar('sm'), h('span', { className: 'purple-name' }, 'Purple'))] : [])
    );
  }
}

const modeBtn = document.getElementById('mode');
if (modeBtn) {
  modeBtn.onclick = async () => {
    if (!data || !live) return;
    if (teacher()) {
      await store.logoutTeacher();
      session = null;
      studentGuest = false;
      toast('Logged out of teacher account.');
    } else {
      studentGuest = false;
    }
    render();
  };
}

// ---------- auth (Teacher Login, Google Sign-In & New Teacher Register) ----------
// Optional: paste your Google OAuth 2.0 Web Client ID here so Google Sign-In works for everyone by default.
// (Can also be configured in Teacher Settings -> Google Sign-In.)
const DEFAULT_GOOGLE_CLIENT_ID = '188435579660-h36q0g744rpcmicahg63tfp09uni1iq3.apps.googleusercontent.com';
const activeGoogleClientId = () => String(settings?.googleClientId || DEFAULT_GOOGLE_CLIENT_ID || '').trim();
let googleInitClientId = '';

function googleIconSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const paths = [
    ['#EA4335', 'M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z'],
    ['#4285F4', 'M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z'],
    ['#FBBC05', 'M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z'],
    ['#34A853', 'M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'],
  ];
  for (const [fill, d] of paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('fill', fill);
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function authView() {
  let loginEmail = '', loginPass = '';
  let regName = '', regEmail = '', regSub = 'JEE Physics Teacher', regPass = '', regConfirm = '';

  const doLogin = (e) => {
    e?.preventDefault();
    run(async () => {
      const t = await store.loginTeacher({ email: loginEmail, password: loginPass });
      session = { teacherId: t.id, email: t.email, name: t.name, role: 'teacher' };
      if (!data.profile.name || data.profile.name === 'Physics Classroom' || data.profile.name === 'Your name' || data.profile.name === 'Photon') {
        data.profile.name = t.name;
        data.profile.subtitle = t.subtitle;
        data.profile.email = t.email;
        await save();
      }
      toast(`Welcome back, ${t.name}!`);
      if (route() !== 'theory') location.hash = '#/theory';
    });
  };

  const doRegister = (e) => {
    e?.preventDefault();
    if (regPass !== regConfirm) return toast('Passwords do not match.');
    run(async () => {
      const t = await store.registerTeacher({ name: regName, email: regEmail, subtitle: regSub, password: regPass });
      session = { teacherId: t.id, email: t.email, name: t.name, role: 'teacher' };
      data.profile.name = t.name;
      data.profile.subtitle = t.subtitle;
      data.profile.email = t.email;
      await save();
      toast(`Teacher account created for ${t.email}!`);
      if (route() !== 'theory') location.hash = '#/theory';
    });
  };

  const heroArt = h('div', { className: 'auth-logo photon-auth-logo' },
    h('span', { className: 'photon-hero-ring', 'aria-hidden': 'true' }),
    h('img', { src: 'figures/photon-intro.jpg', alt: 'Photon logo', className: 'photon-hero-img' }));

  const googleNote = h('p', { className: 'muted google-setup-note', hidden: true });
  const googleSlot = h('div', { className: 'google-gis-slot' });
  const clientId = activeGoogleClientId();
  const originHint = location.origin && location.origin !== 'null' ? location.origin : 'https://jaswithventures-netizen.github.io';

  const onGoogleCredential = resp => {
    if (!resp?.credential) return toast('Google sign-in was cancelled.');
    run(async () => {
      const t = await store.loginWithGoogle(resp.credential);
      session = { teacherId: t.id, email: t.email, name: t.name, picture: t.picture || '', provider: 'google', role: 'teacher' };
      if (!data.profile.name || data.profile.name === 'Physics Classroom' || data.profile.name === 'Your name' || data.profile.name === 'Photon') {
        data.profile.name = t.name;
        data.profile.subtitle = t.subtitle || 'JEE Physics Teacher';
        data.profile.email = t.email;
        if (!data.profile.photo && t.picture) data.profile.photo = t.picture;
        await save();
      }
      toast(`Signed in with Google as ${t.email}`);
      if (route() !== 'theory') location.hash = '#/theory';
    });
  };

  const renderGisButton = () => {
    if (!clientId || !window.google?.accounts?.id) return false;
    try {
      if (googleInitClientId !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: onGoogleCredential,
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        googleInitClientId = clientId;
      }
      googleSlot.replaceChildren();
      window.google.accounts.id.renderButton(googleSlot, {
        theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        width: Math.min(340, Math.max(220, googleSlot.clientWidth || 300)),
      });
      return true;
    } catch {
      return false;
    }
  };

  const fallbackGoogleBtn = h('button', {
    type: 'button',
    className: 'google-btn',
    onclick: () => {
      if (clientId) {
        if (renderGisButton()) {
          fallbackGoogleBtn.hidden = true;
          googleNote.hidden = true;
        } else {
          toast('Google Sign-In is still loading. Check your internet connection and try again.');
        }
        return;
      }
      googleNote.hidden = false;
      googleNote.replaceChildren(
        'Google Sign-In needs a free OAuth 2.0 Web Client ID. Create one at ',
        h('a', { href: 'https://console.cloud.google.com/apis/credentials', target: '_blank', rel: 'noopener noreferrer' }, 'Google Cloud Console'),
        ` (Authorized JavaScript origin: ${originHint}), then paste it in Teacher Settings → Google Sign-In or `,
        h('code', {}, 'DEFAULT_GOOGLE_CLIENT_ID'),
        ' in ',
        h('code', {}, 'js/app.js'),
        '.'
      );
    },
  }, googleIconSvg(), 'Sign in with Google');

  if (clientId) {
    setTimeout(() => {
      if (renderGisButton()) fallbackGoogleBtn.hidden = true;
    }, 0);
  }

  return [
    h('div', { className: 'auth-wrap' },
      h('div', { className: 'auth-hero' },
        heroArt,
        h('h1', { className: 'photon-wordmark' }, 'Photon'),
        h('p', { className: 'muted' }, 'Complete JEE Main & Advanced Theory, PYQs & AI Portal')),
      h('div', { className: 'card' },
        h('div', { className: 'auth-tabs' },
          h('button', { type: 'button', className: authTab === 'login' ? 'active' : '', onclick: () => { authTab = 'login'; render(); } }, 'Teacher Login'),
          h('button', { type: 'button', className: authTab === 'register' ? 'active' : '', onclick: () => { authTab = 'register'; render(); } }, 'New Teacher Register')),
        authTab === 'login'
          ? h('form', { onsubmit: doLogin },
              h('p', { className: 'muted' }, 'Only registered teachers can login to edit theory, PYQs, and use the AI portal.'),
              field('Teacher Email ID', loginEmail, v => (loginEmail = v), 'input', { type: 'email', placeholder: 'teacher@example.com', required: true }),
              field('Password', loginPass, v => (loginPass = v), 'input', { type: 'password', placeholder: 'Enter password', required: true }),
              h('div', { className: 'row' },
                h('button', { type: 'submit', style: 'width:100%' }, 'Login as Teacher')))
          : h('form', { onsubmit: doRegister },
              h('p', { className: 'muted' }, 'Create a new teacher account. Your Email ID is required for login.'),
              field('Full Name', regName, v => (regName = v), 'input', { placeholder: 'e.g. Prof. R. K. Sharma', required: true }),
              field('Email ID', regEmail, v => (regEmail = v), 'input', { type: 'email', placeholder: 'teacher@example.com', required: true }),
              field('Title / Subtitle', regSub, v => (regSub = v), 'input', { placeholder: 'e.g. JEE Physics Faculty' }),
              field('Password (min 6 chars)', regPass, v => (regPass = v), 'input', { type: 'password', placeholder: 'Create password', required: true }),
              field('Confirm Password', regConfirm, v => (regConfirm = v), 'input', { type: 'password', placeholder: 'Re-enter password', required: true }),
              h('div', { className: 'row' },
                h('button', { type: 'submit', style: 'width:100%' }, 'Register Teacher Account'))),
        h('div', { className: 'divider' }, 'or'),
        h('div', { className: 'google-auth-wrap' },
          googleSlot,
          fallbackGoogleBtn,
          googleNote),
        h('button', {
          type: 'button',
          className: 'ghost',
          style: 'width:100%;margin-top:10px',
          onclick: () => {
            studentGuest = true;
            if (!location.hash || location.hash === '#' || location.hash === '#/') {
              location.hash = '#/theory';
            }
            render();
          },
        }, 'Continue as Student (Read-only Theory & PYQs)')))
  ];
}

// ---------- diagrams ----------
function diagram(item) {
  const src = item.figureImg || (FIGURES[item.figure] && `figures/${item.figure}.svg`);
  return src ? h('img', { className: 'figure', src, alt: FIGURES[item.figure] || 'Diagram', loading: 'lazy', onerror: onImgError }) : null;
}
function diagramPicker(item, changed) {
  const sel = h('select', { onchange: e => { item.figure = e.target.value; item.figureImg = ''; changed(); } },
    h('option', { value: '' }, 'None'), Object.entries(FIGURES).map(([k, c]) => h('option', { value: k }, c)));
  sel.value = FIGURES[item.figure] ? item.figure : '';
  return h('div', {},
    h('label', {}, 'Diagram', sel),
    h('div', { className: 'row' },
      pickFile('image/*', f => readImage(f, 1200).then(u => { item.figureImg = u; item.figure = ''; changed(); }).catch(e => toast(e.message)), 'Upload own diagram'),
      (item.figure || item.figureImg) && h('button', { type: 'button', className: 'ghost', onclick: () => { item.figure = ''; item.figureImg = ''; changed(); } }, 'Remove diagram')));
}

// ---------- theory ----------
function theoryForm(t, done) {
  const v = { ...t };
  const slot = h('div');
  const paintFig = () => slot.replaceChildren(...[diagram(v), diagramPicker(v, paintFig)].filter(Boolean));
  paintFig();
  return h('div', { className: 'card' },
    field('Class (11 or 12)', v.cls, x => (v.cls = x)),
    field('Chapter', v.chapter, x => (v.chapter = x)),
    field('Title', v.title, x => (v.title = x)),
    field('Formulas and notes, one per line. Put maths between $ signs.', v.body, x => (v.body = x), 'textarea', { rows: 8 }),
    slot,
    h('div', { className: 'row' },
      h('button', { onclick: () => done(v) }, 'Save'),
      h('button', { className: 'ghost', onclick: render }, 'Cancel')));
}

async function putTheory(v) {
  if (!(v.title || '').trim()) return toast('Give the sheet a title.');
  v.cls = (v.cls || '').trim() === '12' ? '12' : '11';
  const i = data.theory.findIndex(t => t.id === v.id);
  i < 0 ? data.theory.push(v) : (data.theory[i] = v);
  filters.cls = v.cls;
  await save(); render();
}

function theoryCard(t) {
  const card = h('div', { className: 'card theory-card' },
    h('div', { className: 'row', style: 'margin-top:0;margin-bottom:6px;justify-content:space-between' },
      h('h3', { style: 'margin:0' }, t.title),
      h('span', { className: 'badge' }, `Class ${t.cls} · ${t.chapter || 'General'}`)),
    diagram(t),
    rich(t.body),
    h('div', { className: 'row' },
      bookmarkBtn(t.id),
      teacher() && h('button', { className: 'ghost', onclick: () => card.replaceWith(theoryForm(t, putTheory)) }, 'Edit'),
      teacher() && h('button', { className: 'danger', onclick: async () => { if (confirm(`Delete "${t.title}"?`)) { data.theory = data.theory.filter(x => x.id !== t.id); await save(); render(); } } }, 'Delete')));
  return card;
}

function theoryView() {
  const allCls = shown().theory.filter(t => t.cls === filters.cls);
  const chapters = uniq(allCls.map(t => t.chapter || 'Other'));
  if (filters.theoryChapter && !chapters.includes(filters.theoryChapter)) filters.theoryChapter = '';

  const q = filters.theorySearch.trim().toLowerCase();
  const list = allCls.filter(t => {
    if (filters.theoryBookmarked && !isBookmarked(t.id)) return false;
    if (filters.theoryChapter && (t.chapter || 'Other') !== filters.theoryChapter) return false;
    if (!q) return true;
    return `${t.chapter} ${t.title} ${t.body}`.toLowerCase().includes(q);
  });

  const searchInput = h('input', {
    type: 'search',
    placeholder: 'Search formulas, chapters, or concepts…',
    value: filters.theorySearch,
    oninput: e => { filters.theorySearch = e.target.value; render(); },
  });

  const root = [
    h('div', { className: 'page-head' },
      h('div', {},
        h('h1', {}, 'Complete JEE Physics Theory'),
        h('p', { className: 'muted', style: 'margin:0' }, `${shown().theory.length} formula & concept sheets across Class 11 & 12`)),
      h('div', { className: 'row', style: 'margin-top:0' },
        h('div', { className: 'seg' },
          ['11', '12'].map(c => h('button', {
            className: filters.cls === c ? 'active' : '',
            onclick: () => { filters.cls = c; filters.theoryChapter = ''; render(); },
          }, 'Class ' + c))),
        teacher() && h('button', {
          className: 'ghost',
          onclick: e => {
            const head = e.currentTarget.closest('.page-head');
            if (!head || view.querySelector('.theory-form-card')) return;
            const form = theoryForm({ id: store.uid(), cls: filters.cls, chapter: filters.theoryChapter, title: '', body: '' }, putTheory);
            form.classList.add('theory-form-card');
            head.after(form);
          },
        }, '+ Add sheet'))),
    h('div', { style: 'margin-bottom:10px' }, searchInput),
    h('div', { className: 'chips' },
      h('button', { className: 'chip' + (!filters.theoryChapter && !filters.theoryBookmarked ? ' active' : ''), onclick: () => { filters.theoryChapter = ''; filters.theoryBookmarked = false; render(); } }, `All Chapters (${allCls.length})`),
      h('button', { className: 'chip' + (filters.theoryBookmarked ? ' active' : ''), onclick: () => { filters.theoryBookmarked = !filters.theoryBookmarked; render(); } }, '★ Bookmarked'),
      chapters.map(ch => h('button', {
        className: 'chip' + (filters.theoryChapter === ch ? ' active' : ''),
        onclick: () => { filters.theoryChapter = filters.theoryChapter === ch ? '' : ch; render(); },
      }, ch))),
  ];

  for (const ch of uniq(list.map(t => t.chapter || 'Other'))) {
    root.push(h('h2', {}, ch), ...list.filter(t => (t.chapter || 'Other') === ch).map(theoryCard));
  }
  if (!list.length) root.push(h('p', { className: 'muted' }, 'No matching formula sheets found.'));
  return root;
}

// ---------- questions ----------
function removeQuestion(q) {
  data.questions = data.questions.filter(x => x.id !== q.id);
  if (q.scan) (data.removed ||= []).push(q.id);
}

const hasScanKey = q => !!q.num || !!q.key?.length || isOptIdx(q.answer);
const answerText = q => {
  if (q.num) return String(q.num);
  if (q.key?.length) return q.key.map(i => (q.letters ? L[i] : i + 1)).join(', ');
  if (isOptIdx(q.answer)) return q.letters ? L[q.answer] : String(q.answer + 1);
  return '';
};
const asNumber = t => {
  const parts = String(t ?? '').trim().split('/');
  if (parts.length === 1) {
    const s = parts[0].trim();
    return s === '' ? NaN : Number(s);
  }
  if (parts.length === 2) {
    const sa = parts[0].trim(), sb = parts[1].trim();
    if (!sa || !sb) return NaN;
    const a = Number(sa), b = Number(sb);
    return Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? a / b : NaN;
  }
  return NaN;
};

// A question shown exactly as printed: the picture, then answer buttons.
function scanCard(q) {
  const multi = !!q.key?.length;
  const hasKey = hasScanKey(q);
  const picked = new Set();
  let typed = '';
  const result = h('p', { role: 'status', style: 'margin:8px 0 0' });
  const solBox = h('div', { className: 'solution-box', hidden: true },
    h('b', { style: 'display:block;margin-bottom:4px' }, hasKey ? `Answer: ${answerText(q)}` : 'Answer not set.'),
    q.solution && rich(q.solution));
  const solBtn = h('button', {
    className: 'ghost',
    onclick: () => { solBox.hidden = !solBox.hidden; solBtn.textContent = solBox.hidden ? 'Show answer' : 'Hide answer'; },
  }, 'Show answer');

  const buttons = [0, 1, 2, 3].map(i => h('button', {
    type: 'button', className: 'choice', 'aria-pressed': 'false',
    onclick: () => {
      const on = !picked.has(i);
      if (!multi) picked.clear();
      on ? picked.add(i) : picked.delete(i);
      buttons.forEach((b, k) => { b.classList.remove('right', 'wrong'); b.classList.toggle('picked', picked.has(k)); b.setAttribute('aria-pressed', String(picked.has(k))); });
      result.textContent = '';
    },
  }, q.letters ? `(${L[i]})` : `(${i + 1})`));

  const check = e => {
    if (!hasKey) return (result.textContent = 'The teacher has not confirmed an answer for this question yet.');
    let ok;
    if (q.num) {
      if (!typed.trim()) return (result.textContent = 'Type an answer first.');
      const val = asNumber(typed);
      if (!Number.isFinite(val)) return (result.textContent = 'Enter a valid number (e.g. 25 or 5/6).');
      ok = Math.abs(val - asNumber(q.num)) < 1e-6;
    } else {
      if (!picked.size) return (result.textContent = 'Choose an option first.');
      const right = multi ? q.key : [q.answer];
      ok = picked.size === right.length && right.every(i => picked.has(i));
      picked.forEach(i => {
        buttons[i]?.classList.remove('picked');
        buttons[i]?.classList.add(ok ? 'right' : 'wrong');
      });
    }
    result.textContent = ok ? '✓ Correct!' : '✗ Not correct. Try again or check the answer.';
    if (ok) fxBurst(e?.currentTarget || card);
  };

  const input = h('input', {
    type: 'text',
    inputMode: 'text',
    className: 'numeric',
    placeholder: 'Type your answer (e.g. 25 or 5/6)',
    'aria-label': 'Your answer',
    autocomplete: 'off',
    oninput: e => { typed = e.target.value; result.textContent = ''; },
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); check(e); } },
  });

  const card = h('div', { className: 'card q-card pyq-card' },
    h('div', { className: 'row', style: 'margin-top:0;margin-bottom:8px' },
      h('span', { className: 'badge' }, 'JEE Main'),
      h('span', { className: 'badge year' }, q.year),
      h('span', { className: 'muted' }, [q.chapter, q.topic, q.number ? `Top 200 · Q${q.number}` : ''].filter(Boolean).join(' · '))),
    h('img', { className: 'figure scan', src: q.scan, alt: `Question ${q.number}: ${q.chapter}, ${q.topic}`, loading: 'lazy', onerror: onImgError }),
    q.note && h('p', { className: 'muted' }, q.note),
    q.num ? h('div', { className: 'row' }, input) : h('div', { className: 'row' }, buttons),
    h('div', { className: 'row' },
      h('button', { onclick: check }, 'Check answer'),
      (hasKey || q.solution) && solBtn,
      bookmarkBtn(q.id),
      teacher() && h('button', { className: 'ghost', onclick: () => card.replaceWith(scanForm(q)) }, 'Edit'),
      teacher() && h('button', { className: 'danger', onclick: async () => { if (confirm('Delete this question?')) { removeQuestion(q); await save(); render(); } } }, 'Delete')),
    result,
    solBox,
    h('div', { className: 'muted source' }, 'Source: Eduniti Top 200 (Mohit Goenka)'));
  return card;
}

function scanForm(q) {
  const v = { chapter: q.chapter, topic: q.topic, solution: q.solution, answer: hasScanKey(q) ? answerText(q) : '' };
  const saveScan = async () => {
    const item = data.questions.find(x => x.id === q.id);
    if (!item) return toast('Question not found.');
    const a = v.answer.trim().toUpperCase();
    const isNumericLike = !!item.num || (a.includes('/') || (a.length > 0 && /^-?\d*\.?\d+$/.test(a) && !['1', '2', '3', '4'].includes(a)));
    if (isNumericLike) {
      if (!Number.isFinite(asNumber(a))) return toast('Enter the answer as a number, for example 25 or 5/6.');
      item.num = a;
      item.key = [];
      item.answer = null;
    } else {
      const tokens = a.split(/[\s,]+/).filter(Boolean);
      const picks = [...new Set(tokens.map(x => (x.length === 1 && L.includes(x) ? L.indexOf(x) : (/^[1-4]$/.test(x) ? Number(x) - 1 : -1))))].sort((x, y) => x - y);
      if (picks.some(i => !isOptIdx(i))) return toast('Enter option numbers from 1 to 4 (or A–D), for example 2 or 1,2,4.');
      item.key = picks.length > 1 ? picks : [];
      item.answer = picks.length === 1 ? picks[0] : null;
      item.num = '';
    }
    Object.assign(item, { chapter: v.chapter.trim() || item.chapter, topic: v.topic.trim(), solution: v.solution });
    await save(); render();
  };
  return h('div', { className: 'card' },
    h('img', { className: 'figure scan', src: q.scan, alt: `Question ${q.number}`, onerror: onImgError }),
    field('Chapter', v.chapter, x => (v.chapter = x)),
    field('Topic', v.topic, x => (v.topic = x)),
    field('Correct answer (option number, or the value)', v.answer, x => (v.answer = x)),
    field('Solution (optional)', v.solution, x => (v.solution = x), 'textarea', { rows: 4 }),
    h('div', { className: 'row' },
      h('button', { onclick: saveScan }, 'Save'),
      h('button', { className: 'ghost', onclick: render }, 'Cancel')));
}

// Chapter folders with topic headings, in the order the questions were added.
const openChapters = new Set();
function chapterFolders(list, filtering, scope = 'pyq') {
  const chapters = [...new Set(list.map(q => q.chapter || 'Unsorted'))];
  return chapters.map(ch => {
    const key = `${scope}:${ch}`;
    const items = list.filter(q => (q.chapter || 'Unsorted') === ch);
    const open = filtering || openChapters.has(key);
    const body = h('div');
    const fill = () => {
      if (body.childElementCount) return;
      for (const t of [...new Set(items.map(q => q.topic))]) {
        const group = items.filter(q => q.topic === t);
        body.append(h('h3', { className: 'topic-head' }, `${t || 'Other'} (${group.length})`), ...group.map(questionCard));
      }
    };
    if (open) fill();
    const box = h('details', { className: 'folder', open }, h('summary', {}, `📁 ${ch} (${items.length})`), body);
    box.addEventListener('toggle', () => {
      if (box.open) {
        fill();
        if (!filtering) openChapters.add(key);
      } else if (!filtering) {
        openChapters.delete(key);
      }
    });
    return box;
  });
}

function writtenCard(q) {
  const box = h('div', { className: 'solution-box', hidden: true },
    h('b', { style: 'display:block' }, 'Answer:'), rich(q.answerText || 'No answer added yet.'),
    q.solution && rich(q.solution));
  return h('div', { className: 'card q-card' },
    h('div', { className: 'row', style: 'margin-top:0;margin-bottom:8px' },
      h('span', { className: 'badge' }, TYPES[q.type] || q.type),
      h('span', { className: 'muted' }, [q.chapter, q.topic].filter(Boolean).join(' · '))),
    rich(q.text),
    diagram(q),
    q.image && (q.showImage || teacher()) && h('img', { className: 'photo', src: q.image, alt: 'Original question photo', onerror: onImgError }),
    sourceRow(q),
    h('div', { className: 'row' },
      h('button', { className: 'ghost', onclick: () => (box.hidden = !box.hidden) }, 'Show / hide answer'),
      bookmarkBtn(q.id),
      teacher() && h('button', { className: 'ghost', onclick: () => openDraft({ ...q, confirmed: !!q.answerText }) }, 'Edit'),
      teacher() && h('button', { className: 'danger', onclick: async () => { if (confirm('Delete this question?')) { removeQuestion(q); await save(); render(); } } }, 'Delete')),
    box);
}

// Imported questions can be compared with the page they came from.
function sourceRow(q) {
  if (!teacher() || !(q.src || q.check)) return null;
  return h('div', { className: 'row' },
    q.check && h('span', { className: 'badge warnbadge' }, 'Check against PDF'),
    q.src && h('button', { className: 'ghost', onclick: () => pageImage(q.src.id, q.src.page).then(u => showPicture(u, 'PDF page')).catch(e => toast(e.message)) }, `View PDF page ${q.src.page}`),
    q.check && h('button', { className: 'ghost', onclick: async () => { const item = data.questions.find(x => x.id === q.id); if (item) { delete item.check; await save(); render(); } } }, 'Mark checked'));
}

// Folders are only filled when opened, so large imports stay quick.
const openFolders = new Set();
function folder(key, title, fill, ...tools) {
  const body = h('div');
  const load = () => { if (!body.childElementCount) body.append(...fill()); };
  if (openFolders.has(key)) load();
  const box = h('details', { className: 'folder', open: openFolders.has(key) }, h('summary', {}, `📁 ${title}`), tools.length ? h('div', { className: 'row' }, tools) : null, body);
  box.addEventListener('toggle', () => {
    if (box.open) { load(); openFolders.add(key); } else openFolders.delete(key);
  });
  return box;
}

function namedFolders(all) {
  return uniq(all.map(q => q.folder)).map(name => {
    const items = all.filter(q => q.folder === name);
    const chapters = [...new Set(items.map(q => q.chapter).filter(Boolean))];
    return folder(name, `${name} (${items.length})`, () => [
      ...items.filter(q => !q.chapter).map(questionCard),
      ...chapters.map(c => {
        const inside = items.filter(q => q.chapter === c);
        return folder(`${name}/${c}`, `${c} (${inside.length})`, () => inside.map(questionCard));
      }),
    ],
    ...(teacher() ? [
      h('button', { className: 'ghost', onclick: async () => {
        const next = prompt('New folder name', name)?.trim();
        if (!next) return;
        for (const q of data.questions) if (q.folder === name) q.folder = next;
        await save(); render();
      } }, 'Rename folder'),
      h('button', { className: 'danger', onclick: async () => {
        if (!confirm(`Delete the folder "${name}" and its ${items.length} questions?`)) return;
        data.questions = data.questions.filter(q => q.folder !== name);
        await save(); render();
      } }, 'Delete folder'),
    ] : []));
  });
}

function questionCard(q) {
  if (q.scan) return scanCard(q);
  if (q.type) return writtenCard(q);
  const unverified = q.bank === 'pyq' && !q.verified;
  let picked = null;
  let showSol = false;
  const result = h('p', { role: 'status', style: 'margin:8px 0 0' });
  const solBox = h('div', { className: 'solution-box', style: 'display:none' },
    h('b', { style: 'display:block;margin-bottom:4px' }, 'Solution:'),
    rich(q.solution || 'No step-by-step solution added yet.'));

  const options = Array.isArray(q.options) ? q.options : [];
  const opts = options.map((o, i) => h('label', { className: 'opt' },
    h('input', {
      type: 'radio', name: 'q' + q.id,
      onchange: () => { picked = i; opts.forEach(x => x.classList.remove('right', 'wrong')); result.textContent = ''; },
    }),
    h('b', {}, (L[i] || String(i + 1)) + '.'), rich(o)));

  const hasAnswer = isOptIdx(q.answer);
  const check = e => {
    if (!hasAnswer) return (result.textContent = 'The teacher has not confirmed an answer for this question yet.');
    if (picked === null) return (result.textContent = 'Choose an option first.');
    const ok = picked === q.answer;
    opts[picked]?.classList.add(ok ? 'right' : 'wrong');
    result.textContent = ok ? '✓ Correct!' : '✗ Not correct. Try again or check the solution.';
    if (ok) fxBurst(e?.currentTarget || card);
  };

  const solBtn = h('button', {
    className: 'ghost',
    onclick: () => {
      showSol = !showSol;
      solBox.style.display = showSol ? 'block' : 'none';
      solBtn.textContent = showSol ? 'Hide solution' : 'Show solution';
    },
  }, 'Show solution');

  const examBadge = q.bank === 'pyq' && !unverified
    ? h('span', { className: 'badge' + (q.exam === 'advanced' ? ' adv' : '') }, q.exam === 'advanced' ? 'JEE Advanced' : 'JEE Main')
    : h('span', { className: 'badge' }, 'Practice');
  const flag = unverified && teacher() && h('span', { className: 'badge warnbadge' }, `Unverified · says ${q.exam === 'advanced' ? 'Advanced' : 'Main'} ${q.year}`);

  const card = h('div', { className: 'card q-card' + (q.bank === 'pyq' ? ' pyq-card' : '') },
    h('div', { className: 'row', style: 'margin-top:0;margin-bottom:8px' },
      examBadge,
      flag,
      q.year && !unverified && h('span', { className: 'badge year' }, q.year),
      h('span', { className: 'muted' }, [q.chapter, q.topic].filter(Boolean).join(' · '))),
    rich(q.text),
    diagram(q),
    q.image && (q.showImage || teacher()) && h('img', { className: 'photo', src: q.image, alt: 'Original question photo', onerror: onImgError }),
    q.image && teacher() && !q.showImage && h('div', { className: 'muted' }, 'Photo is hidden from students.'),
    opts,
    sourceRow(q),
    h('div', { className: 'row' },
      h('button', { onclick: check }, 'Check answer'),
      (q.solution || hasAnswer) && solBtn,
      bookmarkBtn(q.id),
      teacher() && unverified && h('button', {
        className: 'ghost',
        onclick: async () => {
          if (!confirm('Have you compared the question, options, answer and year with the official paper?')) return;
          const target = data.questions.find(x => x.id === q.id);
          if (!target) return toast('Question not found.');
          target.verified = true;
          await save(); render();
        },
      }, 'Mark verified'),
      teacher() && h('button', { className: 'ghost', onclick: () => openDraft({ ...q, confirmed: hasAnswer }) }, 'Edit'),
      teacher() && h('button', { className: 'danger', onclick: async () => { if (confirm('Delete this question?')) { removeQuestion(q); await save(); render(); } } }, 'Delete'),
      teacher() && !hasAnswer && h('span', { className: 'warn' }, 'Answer not set')),
    result,
    solBox);
  return card;
}

const blank = (bank, exam = '') => ({
  id: store.uid(), bank, exam, chapter: '', topic: '', year: '',
  text: '', options: ['', '', '', ''], answer: null, solution: '', confirmed: false, image: '', showImage: false, figure: '', figureImg: '', verified: false,
});

async function openDraft(d) {
  if (draft && draft.id !== d.id && !confirm('Discard the unsaved question you are working on?')) return;
  draft = structuredClone(d); await saveDraft();
  route() === 'chat' ? render() : (location.hash = '#/chat');
}

function select(label, values, fObj, key) {
  const s = h('select', { onchange: e => { fObj[key] = e.target.value; render(); } },
    h('option', { value: '' }, 'All'), values.map(v => h('option', { value: v }, v)));
  s.value = values.includes(fObj[key]) ? fObj[key] : (fObj[key] = '');
  return h('label', {}, label, s);
}

function pyqExamView(examType) {
  const isAdv = examType === 'advanced';
  const f = filters[examType];
  const all = shown().questions.filter(q => q.bank === 'pyq' && (q.exam || 'main') === examType && (teacher() || q.verified));

  const bar = h('div', { className: 'grid' },
    select('Year', uniq(all.map(q => q.year)).reverse(), f, 'year'),
    select('Chapter', uniq(all.map(q => q.chapter)), f, 'chapter'),
    select('Topic', uniq(all.filter(q => !f.chapter || q.chapter === f.chapter).map(q => q.topic)), f, 'topic'),
    field('Search', f.search, v => { f.search = v; render(); }, 'input', { type: 'search', placeholder: 'Keyword, year, Q#…' }));

  const qSearch = f.search.trim().toLowerCase();
  const list = all.filter(q =>
    (!f.bookmarked || isBookmarked(q.id)) &&
    ['year', 'chapter', 'topic'].every(k => !f[k] || q[k] === f[k]) &&
    (!qSearch || `${q.chapter} ${q.topic} ${q.text} ${q.year || ''} ${q.number ? 'q' + q.number : ''} ${q.note || ''} ${q.solution || ''}`.toLowerCase().includes(qSearch))
  );

  return [
    h('div', { className: 'page-head' },
      h('div', {},
        h('h1', {}, isAdv ? 'JEE Advanced PYQs (2020–2026)' : 'JEE Main PYQs (2020–2026)'),
        h('p', { className: 'muted', style: 'margin:0' }, `Showing ${list.length} of ${all.length} ${isAdv ? 'JEE Advanced' : 'JEE Main'} questions`)),
      teacher() && h('button', { className: 'ghost', onclick: () => openDraft(blank('pyq', examType)) }, `+ Add ${isAdv ? 'JEE Adv' : 'JEE Main'} PYQ`)),
    teacher() && importCard(examType),
    h('div', { className: 'card' },
      bar,
      h('div', { className: 'chips', style: 'margin-top:10px;margin-bottom:0' },
        h('button', { type: 'button', className: 'chip' + (f.bookmarked ? ' active' : ''), onclick: () => { f.bookmarked = !f.bookmarked; render(); } }, '★ Bookmarked only'),
        (f.year || f.chapter || f.topic || f.search || f.bookmarked) && h('button', {
          type: 'button',
          className: 'chip',
          onclick: () => { Object.assign(f, { year: '', chapter: '', topic: '', search: '', bookmarked: false }); render(); },
        }, 'Clear filters'))),
    ...chapterFolders(list, !!(f.chapter || f.topic || qSearch || f.bookmarked), examType),
    !list.length && h('p', { className: 'muted' }, all.length ? 'No questions match the selected filters.' : 'No verified previous year questions yet.'),
  ];
}

let importYear = '2025';
function importCard(exam) {
  const years = h('select', { onchange: e => (importYear = e.target.value) }, [2026, 2025, 2024, 2023, 2022, 2021, 2020].map(y => h('option', { value: String(y) }, String(y))));
  years.value = importYear;
  return h('div', { className: 'card' },
    h('h3', {}, 'Import from a real paper'),
    h('p', { className: 'muted' }, 'Take a screenshot or photo of each page of the official paper. Every four-option question is read and its diagram cut out. Answers stay unset until you add them from the official key.'),
    h('p', { className: 'muted' }, 'Official papers: ',
      h('a', { href: 'https://jeeadv.ac.in', target: '_blank', rel: 'noopener' }, 'jeeadv.ac.in'), ' (Advanced), ',
      h('a', { href: 'https://jeemain.nta.nic.in', target: '_blank', rel: 'noopener' }, 'jeemain.nta.nic.in'), ' (Main)'),
    h('label', {}, 'Year of the paper', years),
    h('div', { className: 'row' }, pickFile('image/*', f => importPage(f, exam), 'Choose a page photo')));
}
const importPage = (file, exam) => run(async () => {
  const page = await readImage(file, 2400);
  toast('Reading the page. This can take a minute…');
  const r = await ai.readPaper(settings, page);
  const found = Array.isArray(r.questions) ? r.questions : [];
  for (const x of found) {
    const q = { ...blank('pyq', exam), year: importYear, text: x.text, options: x.options, chapter: x.chapter || 'Unsorted', topic: x.topic };
    if (x.hasDiagram) {
      try { q.figureImg = await cropImage(page, x.diagramBox); } catch { q.figureImg = ''; }
    }
    data.questions.push(...store.clean({ theory: [], questions: [q] }).questions);
  }
  await save();
  toast(`Imported ${found.length} question(s). Check each one, set the answer, then Mark verified. ${r.skipped || ''}`);
});

function generatedView() {
  const f = filters.generated;
  const all = shown().questions.filter(q => q.bank === 'generated' || (!teacher() && !q.verified));
  const qSearch = f.search.trim().toLowerCase();
  const list = all.filter(q =>
    (!f.bookmarked || isBookmarked(q.id)) &&
    (!qSearch || `${q.chapter} ${q.topic} ${q.text} ${q.year || ''} ${q.solution || ''}`.toLowerCase().includes(qSearch))
  );
  return [
    h('div', { className: 'page-head' },
      h('div', {},
        h('h1', {}, 'Generated & Practice Questions'),
        h('p', { className: 'muted', style: 'margin:0' }, all.length ? `Showing ${list.length} of ${all.length} practice questions.` : 'No generated questions yet. Open Purple to create some!')),
      teacher() && h('button', { className: 'ghost', onclick: () => openDraft(blank('generated')) }, '+ Add question')),
    all.length > 0 && h('div', { className: 'card' },
      field('Search', f.search, v => { f.search = v; render(); }, 'input', { type: 'search', placeholder: 'Search practice questions…' }),
      h('div', { className: 'chips', style: 'margin-top:10px;margin-bottom:0' },
        h('button', { type: 'button', className: 'chip' + (f.bookmarked ? ' active' : ''), onclick: () => { f.bookmarked = !f.bookmarked; render(); } }, '★ Bookmarked only'),
        (f.search || f.bookmarked) && h('button', { type: 'button', className: 'chip', onclick: () => { f.search = ''; f.bookmarked = false; render(); } }, 'Clear filters'))),
    ...namedFolders(list.filter(q => q.folder)),
    ...chapterFolders(list.filter(q => !q.folder), !!(qSearch || f.bookmarked), 'generated'),
    all.length > 0 && !list.length && h('p', { className: 'muted' }, 'No practice questions match your search or bookmark filter.'),
  ];
}

// ---------- question editor ----------
// Shows the formatted text. Clicking it opens the source for editing.
function mathField(label, value, oninput, tall) {
  let text = value || '';
  const view = h('div', { className: 'mathview' + (tall ? ' tall' : ''), tabIndex: 0, title: 'Click to edit' });
  const input = h('textarea', { rows: 1, hidden: true, 'aria-label': label });
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight + 4, 480) + 'px'; };
  const paint = () => view.replaceChildren(text.trim() ? rich(text) : h('span', { className: 'muted' }, 'Click to type'));
  const edit = () => {
    if (!input.hidden) return;
    input.style.minHeight = view.offsetHeight + 'px';
    view.hidden = true; input.hidden = false;
    input.value = text; grow(); input.focus();
  };
  input.addEventListener('input', () => { text = input.value; oninput(text); grow(); });
  input.addEventListener('reveal', edit);
  input.addEventListener('blur', () => {
    if (document.body.classList.contains('kbd-open')) return;
    input.hidden = true; view.hidden = false; paint();
  });
  view.addEventListener('click', edit);
  view.addEventListener('focus', edit);
  input.value = text;
  paint();
  return h('div', { className: 'mathfield' }, h('div', { className: 'cap' }, label), view, input);
}

async function readInto(base, image) {
  const r = await ai.readQuestion(settings, image);
  const next = fromAI(r, { ...base, image });
  next.figure = '';
  next.figureImg = r.hasDiagram ? await cropImage(image, r.diagramBox) : '';
  next.showImage = !!r.hasDiagram && !next.figureImg;
  if (next.showImage) next.warnings = `The diagram could not be cut out, so the whole photo will be shown to students. Use "Crop diagram from photo" if it shows a marked answer. ${next.warnings}`;
  return next;
}

const fromAI = (r, base) => ({
  ...base,
  text: String(r.text || ''),
  options: [0, 1, 2, 3].map(i => String(r.options?.[i] ?? '')),
  chapter: String(r.chapter || base.chapter),
  topic: String(r.topic || base.topic),
  year: String(r.year || base.year || ''),
  exam: r.exam === 'advanced' ? 'advanced' : r.exam === 'main' ? 'main' : base.exam,
  solution: String(r.reason || base.solution || ''),
  suggestion: [0, 1, 2, 3].includes(r.suggestedAnswer) ? { answer: r.suggestedAnswer, reason: String(r.reason || '') } : null,
  warnings: String(r.warnings || ''),
  answer: null,
  confirmed: false,
});

function editor() {
  const d = draft;
  const confirmBox = h('input', { type: 'checkbox', checked: !!d.confirmed, onchange: e => { d.confirmed = e.target.checked; saveDraft(); } });
  const unconfirm = () => { d.confirmed = confirmBox.checked = false; };
  const set = (k, checkKey) => v => { d[k] = v; if (checkKey) unconfirm(); saveDraft(); };
  saveDraft();

  const qField = mathField('Question', d.text, set('text', true));

  const saveQ = async () => {
    if (!d.text.trim()) return toast('Type the question.');
    if (!d.type && d.options.some(o => !o.trim())) return toast('Fill in all four options.');
    if (!d.chapter.trim()) return toast('Enter a chapter so the question goes in the right folder.');
    if (!d.type && d.answer !== null && !d.confirmed) return toast('Tick the box to confirm the answer, or choose "Not set yet".');
    const q = store.clean({ theory: [], questions: [{ ...d, chapter: d.chapter.trim(), answer: !d.type && d.confirmed ? d.answer : null, options: d.type ? ['', '', '', ''] : d.options }] }).questions[0];
    const i = data.questions.findIndex(x => x.id === q.id);
    i < 0 ? data.questions.push(q) : (data.questions[i] = q);
    await save(); draft = null; await saveDraft();
    toast(`Saved to ${q.bank === 'pyq' ? (q.exam === 'advanced' ? 'JEE Advanced PYQs' : 'JEE Main PYQs') : 'Generated Questions'} → ${q.chapter}`);
    render();
  };

  const similar = () => run(async () => {
    if (!d.text.trim()) throw new Error('Add the question text first.');
    const r = await ai.similarQuestion(settings, d, d.image);
    draft = { ...fromAI(r, { ...d, id: store.uid(), bank: 'generated', exam: '', year: '', verified: false }), image: r.hasDiagram ? d.image : '', figure: r.hasDiagram ? d.figure : '', figureImg: r.hasDiagram ? d.figureImg : '', showImage: false, previous: { ...d, previous: undefined } };
    if (draft.image || draft.figure || draft.figureImg) draft.warnings = `Check that the diagram still matches the new question. ${draft.warnings}`;
    await saveDraft();
  });

  const answer = h('select', { onchange: e => { d.answer = e.target.value === '' ? null : Number(e.target.value); unconfirm(); saveDraft(); } },
    h('option', { value: '' }, 'Not set yet'), [...L].map((l, i) => h('option', { value: i }, l)));
  answer.value = d.answer ?? '';

  const typeSel = h('select', { onchange: e => { d.type = e.target.value; saveDraft(); render(); } },
    Object.entries(TYPES).map(([k, v]) => h('option', { value: k === 'mcq' ? '' : k }, v)));
  typeSel.value = d.type || '';

  const bank = h('select', { onchange: e => { d.bank = e.target.value; saveDraft(); render(); } },
    h('option', { value: 'generated' }, 'Generated Questions'),
    h('option', { value: 'pyq' }, 'Previous Year Questions (PYQ)'));
  bank.value = d.bank;

  const examSel = h('select', { onchange: e => { d.exam = e.target.value; saveDraft(); } },
    h('option', { value: 'main' }, 'JEE Main'),
    h('option', { value: 'advanced' }, 'JEE Advanced'));
  examSel.value = d.exam || 'main';

  return h('section', { className: 'card' },
    h('h2', { style: 'margin-top:0' }, 'Question Editor'),
    d.warnings && h('p', { className: 'warn' }, d.warnings),
    d.image && h('img', { className: 'photo', src: d.image, alt: 'Original photo' }),
    d.image && h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: d.showImage, onchange: e => { d.showImage = e.target.checked; saveDraft(); } }), 'Show this photo to students'),
    h('div', { className: 'row' },
      pickFile('image/*', f => cropThen(f, 'Drag a box around the question and its diagram', async url => { if (draft !== d) return; d.image = url; await saveDraft(); render(); }), d.image ? 'Replace photo' : 'Attach photo'),
      d.image && h('button', { className: 'ghost', onclick: () => cropDialog(d.image, async url => { if (draft !== d) return; d.figureImg = url; d.figure = ''; d.showImage = false; await saveDraft(); render(); }) }, '✂ Crop diagram from photo'),
      d.image && h('button', { className: 'ghost', onclick: () => run(async () => { draft = await readInto(d, d.image); await saveDraft(); }) }, 'Read photo again')),
    h('label', {}, 'Type of question', typeSel),
    qField,
    !d.type && d.options.map((o, i) => mathField('Option ' + L[i], o, v => { d.options[i] = v; unconfirm(); saveDraft(); })),
    diagram(d),
    diagramPicker(d, () => { saveDraft(); render(); }),
    h('div', { className: 'grid' },
      h('label', {}, 'Save in', bank),
      d.bank === 'pyq' && h('label', {}, 'Exam', examSel),
      field('Chapter', d.chapter, set('chapter')),
      field('Topic', d.topic, set('topic')),
      field('Year (PYQ)', d.year, set('year'))),
    d.bank === 'pyq' && h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: !!d.verified, onchange: e => { d.verified = e.target.checked; saveDraft(); } }), 'I checked this against the official paper (students see it in PYQs)'),
    mathField('Step-by-step solution', d.solution, set('solution'), true),
    d.type && mathField('Answer (printed in the answer key)', d.answerText, set('answerText'), true),
    !d.type && d.suggestion && h('div', { className: 'muted' }, `AI suggests ${L[d.suggestion.answer]}. Please check it yourself, because it can be wrong.`),
    !d.type && h('label', {}, 'Correct answer', answer),
    !d.type && h('label', { className: 'inline' }, confirmBox, 'I have checked this answer myself'),
    h('div', { className: 'row' },
      h('button', { onclick: saveQ }, 'Save question'),
      h('button', { className: 'ghost', onclick: similar }, 'Generate similar question'),
      d.previous && h('button', { className: 'ghost', onclick: async () => { draft = d.previous; await saveDraft(); render(); } }, 'Back to original'),
      h('button', { className: 'danger', onclick: async () => { if (confirm('Discard this question?')) { draft = null; await saveDraft(); render(); } } }, 'Discard')));
}

// ---------- chat portal ----------
// Every photo from the chat portal can be cropped before it is used.
const cropThen = (file, hint, done) => run(async () => {
  cropDialog(await readImage(file), done, { hint, whole: true });
});
const camera = (onfile, label) => {
  const button = pickFile('image/*', onfile, label);
  const inp = button.querySelector('input');
  if (inp) inp.setAttribute('capture', 'environment');
  return button;
};
const toEditor = file => cropThen(file, 'Drag a box around the question and its diagram', photoIn);

async function photoIn(photo) {
  if (draft && !confirm('Discard the unsaved question you are working on?')) return;
  await run(async () => {
    draft = { ...blank('generated'), image: photo };
    await saveDraft();
    if (!settings.key) throw new Error('Photo attached. Add a Gemini AI key in Settings to auto-read it, or type the question.');
    toast('Reading the photo…');
    draft = await readInto(draft, draft.image);
    await saveDraft();
  });
}

function actionCard(a) {
  const old = data.theory.find(t => t.id === a.id);
  const q = data.questions.find(x => x.id === a.id);
  let label, body, apply;
  if (a.type === 'add_theory') {
    label = `Add sheet to Class ${a.cls}: ${a.title}`;
    body = a.body;
    apply = () => data.theory.push(...store.clean({ theory: [{ ...a, id: store.uid() }], questions: [] }).theory);
  } else if (a.type === 'update_theory' && old) {
    label = `Update sheet: ${old.title}`;
    body = `NEW:\n${a.body || old.body}\n\nBEFORE:\n${old.body}`;
    apply = () => Object.assign(old, { title: String(a.title || old.title), body: String(a.body || old.body), figure: FIGURES[a.figure] ? a.figure : old.figure });
  } else if (a.type === 'delete_theory' && old) {
    label = `Delete sheet: ${old.title}`;
    body = old.body;
    apply = () => (data.theory = data.theory.filter(t => t !== old));
  } else if (a.type === 'move_question' && q) {
    label = `Move question to ${a.chapter} / ${a.topic || q.topic}`;
    body = q.text || `${q.chapter} · ${q.topic}`;
    apply = () => Object.assign(q, { chapter: String(a.chapter || q.chapter), topic: String(a.topic || q.topic) });
  } else if (a.type === 'add_question' && a.text) {
    const bankLabel = a.bank === 'pyq' ? (a.exam === 'advanced' ? 'JEE Advanced PYQs' : 'JEE Main PYQs') : 'Generated Questions';
    label = `Add question to ${bankLabel} (${a.chapter || 'General'})`;
    body = `${a.text}\n\n${(a.options || []).map((o, i) => `${L[i]}. ${o}`).join('\n')}\n\nAnswer: ${L[a.answer] || '?'}\nSolution: ${a.solution || ''}`;
    apply = () => data.questions.push(...store.clean({ theory: [], questions: [{ ...a, id: store.uid() }] }).questions);
  } else return null;

  return h('div', { className: 'card' },
    h('h3', {}, label),
    a.image && h('img', { className: 'photo', src: a.image, alt: 'Question picture', style: 'max-height:220px' }),
    diagram(a),
    rich(body || ''),
    a.done
      ? h('div', { className: 'muted' }, a.done)
      : h('div', { className: 'row' },
          h('button', { onclick: async () => { apply(); a.done = '✓ Applied'; await save(); await saveChat(); render(); } }, 'Apply'),
          a.type === 'add_question' && pickFile('image/*', f => run(async () => { a.image = await readImage(f); a.showImage = true; await saveChat(); }), a.image ? '🖼️ Change picture' : '🖼️ Attach picture'),
          a.type === 'add_question' && h('button', {
            className: 'ghost',
            onclick: () => openDraft({
              ...blank(a.bank || 'generated', a.exam || ''),
              ...a,
              id: store.uid(),
              confirmed: [0, 1, 2, 3].includes(a.answer),
              showImage: !!a.image,
            }),
          }, '✏️ Open in Editor'),
          h('button', { className: 'ghost', onclick: async () => { a.done = 'Dismissed'; await saveChat(); render(); } }, 'Dismiss')));
}

async function send(text) {
  const cleanText = text.trim();
  if ((!cleanText && !chatImage) || busy) return;
  const imgToSend = chatImage;
  chatImage = '';
  const history = messages.slice(-8).map(m => ({ who: m.me ? 'teacher' : 'assistant', text: m.text }));
  messages.push({ me: true, text: cleanText || '(Attached image)', image: imgToSend, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
  await saveChat();

  await run(async () => {
    const context = {
      theory: data.theory.map(t => ({ id: t.id, cls: t.cls, chapter: t.chapter, title: t.title, body: t.body })),
      questions: data.questions.map(q => ({ id: q.id, bank: q.bank, exam: q.exam, chapter: q.chapter, topic: q.topic, year: q.year, text: q.scan ? '(picture question)' : q.text.slice(0, 180) })),
    };
    const r = await ai.chat(settings, cleanText || 'Solve or explain the physics problem in this image.', context, history, imgToSend, FIGURES);
    const actions = await Promise.all((Array.isArray(r.actions) ? r.actions : []).map(async a => {
      if (a.type !== 'add_question') return a;
      // Questions never get a stock diagram: only the one in the teacher's own picture.
      const q = { ...a, figure: '', figureImg: '', image: '', showImage: false };
      if (imgToSend) {
        q.image = imgToSend;
        if (a.hasDiagram) {
          try { q.figureImg = await cropImage(imgToSend, a.diagramBox); } catch { q.figureImg = ''; }
        }
        q.showImage = !q.figureImg;
      }
      return q;
    }));
    messages.push({
      text: String(r.reply || ''),
      actions,
      show: Array.isArray(r.show) ? r.show : [],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    await saveChat();
  });
}

function chatView() {
  const input = h('textarea', {
    rows: 2,
    placeholder: 'Ask Purple a JEE Physics doubt, search formulas/PYQs, or request a new question… (Enter to send, Shift+Enter for new line)',
    onkeydown: e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send(input.value);
      }
    },
  });

  const quickPrompts = [
    'Show Rotational Dynamics formulas',
    'Show JEE Advanced Optics PYQs',
    'Generate a JEE Main level MCQ on Electrostatics with solution',
    'Explain Gauss\'s Law with an example',
  ];

  const log = h('div', { className: 'chat-log' },
    !messages.length && h('div', { className: 'card purple-welcome' },
      purpleAvatar('lg'),
      h('div', {},
        h('h3', { style: 'margin:0 0 4px' }, 'Purple · Physics Assistant'),
        h('p', { className: 'muted', style: 'margin:0' }, settings.key
          ? 'Connected to Gemini AI. Ask derivations, solve student doubts, generate JEE Main/Advanced questions, or update theory sheets.'
          : 'Running in Built-in Local Mode (no API key yet). You can search all JEE formulas & PYQs, or add a Gemini API key in Settings for full AI tutoring.'))),
    ...messages.map(m => h('div', { style: 'display:flex;flex-direction:column' },
      h('div', { className: 'msg' + (m.me ? ' me' : '') },
        h('div', { className: 'msg-head' },
          m.me
            ? h('b', {}, session?.name || 'Teacher')
            : h('b', { className: 'purple-sender' }, h('img', { src: 'figures/purple-bot.jpg', alt: '', className: 'purple-msg-icon' }), 'Purple'),
          h('span', {}, m.time || '')),
        m.image && h('img', { className: 'photo', src: m.image, alt: 'Uploaded physics image', style: 'max-height:200px' }),
        rich(m.text)),
      (m.actions || []).map(a => actionCard(a)),
      (m.show || []).map(id => {
        const t = data.theory.find(x => x.id === id);
        const q = data.questions.find(x => x.id === id);
        return t ? theoryCard(t) : q ? questionCard(q) : null;
      }))));

  setTimeout(() => { log.scrollTop = log.scrollHeight; }, 0);

  return [
    h('div', { className: 'page-head purple-head' },
      h('div', { className: 'purple-head-brand' },
        purpleAvatar('md'),
        h('div', {},
          h('h1', { style: 'margin:0' }, 'Purple'),
          h('span', { className: 'badge' }, settings.key ? `Gemini (${settings.model || ai.DEFAULT_MODEL})` : 'Built-in Local Mode'))),
      messages.length > 0 && h('button', {
        className: 'ghost',
        onclick: async () => { messages = []; await saveChat(); render(); },
      }, 'Clear chat')),
    h('div', { className: 'chips' },
      quickPrompts.map(p => h('button', { className: 'chip', onclick: () => send(p) }, p))),
    h('div', { className: 'chat-shell' },
      log,
      draft && editor(),
      h('div', { className: 'chat-composer' },
        input,
        chatImage && h('div', { className: 'row' },
          h('img', { className: 'chat-thumb', src: chatImage, alt: 'Attached' }),
          h('button', { className: 'danger', onclick: () => { chatImage = ''; render(); } }, 'Remove image')),
        h('div', { className: 'row' },
          h('button', { onclick: () => send(input.value) }, 'Send'),
          pickFile('image/*', f => cropThen(f, 'Drag a box around the part to ask about', url => { chatImage = url; render(); }), '📎 Attach image to ask'),
          camera(toEditor, '📷 Take photo'),
          pickFile('image/*', toEditor, '🖼 Photo → Question Editor'))))
  ];
}

// ---------- settings ----------
function download(name, obj) {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function settingsView() {
  const p = data.profile;
  return [
    h('h1', {}, 'Teacher Settings'),
    h('div', { className: 'card' },
      h('h3', {}, 'Teacher Profile'),
      h('p', { className: 'muted' }, `Logged in as: ${session?.email || 'Teacher'}`),
      p.photo && h('img', { className: 'photo', src: p.photo, alt: 'Teacher', style: 'max-height:140px' }),
      h('div', { className: 'row' }, pickFile('image/*', f => run(async () => { p.photo = await readImage(f, 400); await save(); }), 'Choose photo')),
      field('Name', p.name, v => { p.name = v; save(); }),
      field('Subtitle', p.subtitle, v => { p.subtitle = v; save(); })),
    h('div', { className: 'card' },
      h('h3', {}, 'Google Sign-In (Gmail)'),
      h('p', { className: 'muted' }, 'Enable one-click "Sign in with Google" on the login screen. Create an OAuth 2.0 Web Client ID in Google Cloud Console and add this Authorized JavaScript origin:'),
      h('div', { className: 'row', style: 'margin:6px 0 10px' },
        h('code', {}, location.origin && location.origin !== 'null' ? location.origin : 'https://jaswithventures-netizen.github.io')),
      field('Google OAuth Client ID', settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID, v => { settings.googleClientId = v.trim(); googleInitClientId = ''; saveSettings(); }, 'input', { type: 'text', placeholder: '123456789-xxxx.apps.googleusercontent.com', autocomplete: 'off' })),
    h('div', { className: 'card' },
      h('h3', {}, 'AI Connection (Google Gemini)'),
      h('p', { className: 'muted' }, 'Your API key stays in your browser only and is never exported into content.json. Get a key at aistudio.google.com.'),
      field('API Key', settings.key, v => { settings.key = v.trim(); saveSettings(); }, 'input', { type: 'password', autocomplete: 'off' }),
      field('Model', settings.model || ai.DEFAULT_MODEL, v => { settings.model = v.trim(); saveSettings(); })),
    h('div', { className: 'card' },
      h('h3', {}, 'Publish to Students'),
      h('p', { className: 'muted' }, 'Edits are saved locally in this browser. To publish updates to GitHub Pages, download content.json and replace the file in your repository.'),
      h('div', { className: 'row' },
        h('button', { onclick: () => download('content.json', data) }, 'Download content.json'),
        pickFile('.json,application/json', f => run(async () => {
          const d = store.clean(JSON.parse(await f.text()));
          if (!confirm('Replace everything in this browser with this file?')) return;
          await store.set('backup', data); data = d; await save();
        }), 'Restore from file')))
  ];
}

// ---------- start ----------
function render() {
  if (!view) return;
  // Typing in a search box redraws the page, so put the cursor back afterwards.
  const act = document.activeElement;
  const hint = act?.type === 'search' ? act.placeholder : '';
  const pos = hint && typeof act.selectionStart === 'number' ? act.selectionStart : null;
  const posEnd = hint && typeof act.selectionEnd === 'number' ? act.selectionEnd : pos;
  draw();
  if (hint) {
    const next = [...view.querySelectorAll('input[type="search"]')].find(el => el.placeholder === hint);
    next?.focus();
    if (next && pos !== null) {
      try { next.setSelectionRange(pos, posEnd ?? pos); } catch { /* ignore */ }
    }
  }
  try { window.PhysicsFX?.refresh?.(); } catch { /* optional FX */ }
  try { window.PhysicsVisuals?.mount?.(view.querySelector('.page-head'), { type: 'wave', position: 'after', height: 28 }); } catch { /* optional visuals */ }
}

function draw() {
  if (!view) return;
  view.style.maxWidth = '';
  header();
  if (!teacher() && !studentGuest) {
    view.replaceChildren(...authView().filter(Boolean));
    return;
  }
  const r = route();
  const views = {
    theory: theoryView,
    'pyq-main': () => pyqExamView('main'),
    'pyq-adv': () => pyqExamView('advanced'),
    generated: generatedView,
    ...(teacher() ? {
      import: () => importView(data, settings, save),
      paper: () => paperView(data, () => openDraft(blank('generated')), save),
      chat: chatView,
      settings: settingsView,
    } : {}),
  };
  view.replaceChildren(...(views[r] || theoryView)().filter(Boolean));
}

async function start() {
  const pub = await store.published();
  settings = (await store.get('settings')) || {};
  applyTheme();
  session = await store.getSession();
  const local = store.upgrade((await store.get('data')), pub);
  const empty = { version: 3, updatedAt: 0, profile: { name: 'Photon', subtitle: 'JEE Main & Advanced', email: '', photo: '' }, theory: [], questions: [] };
  let cleanedLocal = null;
  if (local) {
    try { cleanedLocal = store.clean(local); } catch { cleanedLocal = null; }
  }
  if (cleanedLocal && (!pub || cleanedLocal.updatedAt > pub.updatedAt)) data = cleanedLocal;
  else {
    if (local && pub && (local.updatedAt || 0) < pub.updatedAt) await store.set('backup', local);
    data = structuredClone(pub || empty);
  }
  live = structuredClone(pub || empty);
  const extra = await store.pack();
  store.addPack(data, extra);
  store.addPack(live, extra);
  draft = await store.get('draft');
  messages = (await store.get('chatHistory')) || [];
  if (!settings.photoFigureFix) {
    const wrong = q => q && q.image && q.figure;
    for (const q of [...data.questions, draft, ...messages.flatMap(m => m?.actions || [])]) if (wrong(q)) { q.figure = ''; if (!q.figureImg) q.showImage = true; }
    settings.photoFigureFix = true;
    await store.set('data', data); await saveDraft(); await saveChat(); await saveSettings();
  }
  initKeyboard();
  initZoom();
  addEventListener('hashchange', render);
  render();
}

start().catch(e => { if (view) view.textContent = 'Could not start: ' + (e?.message || e); });
