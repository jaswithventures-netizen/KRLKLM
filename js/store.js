// All saving and loading lives here. To move to a real database later, replace this file.
const DB = 'physics-classroom';
const STORE = 'kv';
const LS_PREFIX = `${DB}:`;

const memoryStore = new Map();
let dbPromise = null;
let idbUnavailable = false;

const str = v => {
  if (typeof v === 'string') return v;
  if (v == null) return '';
  try { return String(v); } catch { return ''; }
};

const safeClone = v => {
  if (typeof structuredClone === 'function') return structuredClone(v);
  return JSON.parse(JSON.stringify(v));
};

function isQuotaError(err) {
  if (!err) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

function lsGet(key) {
  try {
    if (typeof localStorage === 'undefined') return { ok: false, value: undefined };
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (raw === null) return { ok: true, value: undefined };
    try {
      return { ok: true, value: JSON.parse(raw) };
    } catch {
      // Remove corrupted JSON entry so it does not keep breaking reads.
      try { localStorage.removeItem(LS_PREFIX + key); } catch { /* ignore */ }
      return { ok: true, value: undefined };
    }
  } catch {
    return { ok: false, value: undefined };
  }
}

function lsSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return false;
    if (value === undefined) {
      localStorage.removeItem(LS_PREFIX + key);
      return true;
    }
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      localStorage.removeItem(LS_PREFIX + key);
      return true;
    }
    localStorage.setItem(LS_PREFIX + key, serialized);
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      console.warn(`[store] localStorage quota exceeded while saving "${key}"; using in-memory fallback.`);
    }
    return false;
  }
}

function open() {
  if (idbUnavailable) return Promise.reject(new Error('IndexedDB unavailable'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((ok, fail) => {
    let req;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB?.open) {
        idbUnavailable = true;
        return fail(new Error('IndexedDB is not available in this browser.'));
      }
      req = indexedDB.open(DB, 1);
    } catch (err) {
      idbUnavailable = true;
      dbPromise = null;
      return fail(err);
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      ok(db);
    };
    req.onerror = () => {
      dbPromise = null;
      fail(req.error || new Error('Failed to open IndexedDB.'));
    };
    req.onblocked = () => {
      dbPromise = null;
      fail(new Error('IndexedDB open request was blocked.'));
    };
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((ok, fail) => {
    let t;
    let req;
    try {
      t = db.transaction(STORE, mode);
      req = fn(t.objectStore(STORE));
    } catch (err) {
      return fail(err);
    }
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = t.onabort = () => fail(t.error || req?.error || new Error('IndexedDB transaction failed.'));
  });
}

export async function get(key) {
  const k = str(key);
  if (!k) return undefined;
  try {
    const val = await tx('readonly', s => s.get(k));
    if (val !== undefined) return val;
  } catch {
    idbUnavailable = true;
  }
  const ls = lsGet(k);
  if (ls.ok && ls.value !== undefined) return ls.value;
  return memoryStore.has(k) ? memoryStore.get(k) : undefined;
}

export async function set(key, value) {
  const k = str(key);
  if (!k) return undefined;
  try {
    await tx('readwrite', s => (value === undefined ? s.delete(k) : s.put(value, k)));
    memoryStore.delete(k);
    return value === undefined ? undefined : k;
  } catch (err) {
    if (isQuotaError(err)) {
      console.warn(`[store] IndexedDB quota exceeded while saving "${k}"; using in-memory fallback.`);
      memoryStore.set(k, value);
      return value === undefined ? undefined : k;
    }
    idbUnavailable = true;
    if (!lsSet(k, value)) {
      if (value === undefined) memoryStore.delete(k);
      else memoryStore.set(k, value);
    } else {
      memoryStore.delete(k);
    }
    return value === undefined ? undefined : k;
  }
}

export const del = key => set(key, undefined);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const img = v => (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(str(v)) ? v : '');
const scanPath = v => (/^([\w-]+\/){1,2}q\d+\.(png|jpe?g|webp)$/i.test(str(v)) ? v : '');
const fig = v => (/^[a-z0-9-]+$/.test(str(v)) ? v : '');

// Older copies saved in the browser have no diagrams yet: take them from the published file.
export function upgrade(local, pub) {
  if (!local || typeof local !== 'object' || !pub || typeof pub !== 'object') return local;
  for (const k of ['theory', 'questions']) {
    if (!Array.isArray(local[k]) || !Array.isArray(pub[k])) continue;
    for (const item of local[k]) {
      if (!item || typeof item !== 'object') continue;
      if (item.figure === undefined) {
        item.figure = pub[k].find(p => p && p.id === item.id)?.figure || '';
      }
    }
  }
  return local;
}

// Cleans anything loaded from a file so a bad file cannot break the site.
export function clean(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.theory) || !Array.isArray(d.questions)) {
    throw new Error('This is not a classroom content file.');
  }
  const ts = Number(d.updatedAt);
  return {
    version: 3,
    updatedAt: Number.isFinite(ts) ? ts : 0,
    profile: {
      name: str(d.profile?.name),
      subtitle: str(d.profile?.subtitle),
      email: str(d.profile?.email),
      photo: img(d.profile?.photo),
    },
    removed: Array.isArray(d.removed) ? d.removed.map(str).filter(Boolean) : [],
    theory: d.theory
      .filter(t => t && typeof t === 'object')
      .map(t => ({
        id: str(t.id) || uid(),
        cls: str(t.cls).trim() === '12' ? '12' : '11',
        chapter: str(t.chapter),
        title: str(t.title),
        body: str(t.body),
        figure: fig(t.figure),
        figureImg: img(t.figureImg),
      })),
    questions: d.questions
      .filter(q => q && typeof q === 'object')
      .map(q => {
        const sp = scanPath(q.scan);
        return {
          id: str(q.id) || uid(),
          bank: q.bank === 'pyq' ? 'pyq' : 'generated',
          exam: q.exam === 'advanced' ? 'advanced' : q.exam === 'main' ? 'main' : (q.bank === 'pyq' ? 'main' : ''),
          chapter: str(q.chapter),
          topic: str(q.topic),
          year: str(q.year),
          text: str(q.text),
          options: [0, 1, 2, 3].map(i => str(q.options?.[i])),
          answer: [0, 1, 2, 3].includes(q.answer) ? q.answer : null,
          solution: str(q.solution),
          image: img(q.image),
          showImage: !!q.showImage,
          figure: fig(q.figure),
          figureImg: img(q.figureImg),
          verified: !!q.verified,
          ...(str(q.folder) ? { folder: str(q.folder) } : {}),
          ...(q.src && typeof q.src === 'object' ? { src: { id: str(q.src.id), page: Number(q.src.page) || 1 } } : {}),
          ...(q.check ? { check: true } : {}),
          ...(['numerical', 'short', 'long'].includes(q.type) ? { type: q.type, answerText: str(q.answerText) } : {}),
          // Questions cut from a PDF: the picture holds the question and its options.
          ...(sp ? {
            scan: sp,
            number: Number.isFinite(Number(q.number)) ? Number(q.number) : 0,
            num: str(q.num),
            key: Array.isArray(q.key) ? q.key.filter(i => [0, 1, 2, 3].includes(i)) : [],
            note: str(q.note),
            letters: !!q.letters,
          } : {}),
        };
      }),
  };
}

export async function published() {
  try {
    const r = await fetch('content.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const json = await r.json();
    return clean(json);
  } catch {
    return null;
  }
}

// The question pack lives in its own file, so content.json never has to be overwritten.
export async function pack() {
  try {
    const r = await fetch('pyq-2026.json', { cache: 'no-store' });
    if (!r.ok) return [];
    const json = await r.json();
    if (!Array.isArray(json?.questions)) return [];
    return clean({ theory: [], questions: json.questions }).questions;
  } catch {
    return [];
  }
}

// Adds pack questions that are not there yet. Edited and deleted ones are left alone.
export function addPack(d, questions) {
  if (!d || typeof d !== 'object') return d;
  if (!Array.isArray(d.questions)) d.questions = [];
  if (!Array.isArray(questions) || !questions.length) return d;
  const removed = Array.isArray(d.removed) ? d.removed : [];
  const have = new Set([...d.questions.filter(Boolean).map(q => q.id), ...removed]);
  const toAdd = [];
  for (const q of questions) {
    if (!q || typeof q !== 'object' || !q.id || have.has(q.id)) continue;
    have.add(q.id);
    toAdd.push(q);
  }
  if (toAdd.length) {
    d.questions.push(...safeClone(toAdd));
  }
  return d;
}

// ---------- Teacher Authentication (client-side storage) ----------
async function hashPassword(password) {
  const pwd = str(password);
  if (globalThis.crypto?.subtle) {
    try {
      const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(pwd));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch { /* fall through to simple hash */ }
  }
  // Fallback simple hash if crypto.subtle is unavailable on non-HTTPS origins
  let h = 0;
  for (let i = 0; i < pwd.length; i++) h = (Math.imul(31, h) + pwd.charCodeAt(i)) | 0;
  return 'fb_' + (h >>> 0).toString(16);
}

export async function getTeachers() {
  const list = await get('teachers');
  return Array.isArray(list) ? list.filter(t => t && typeof t === 'object' && t.email) : [];
}

export async function registerTeacher({ name, email, password, subtitle = 'JEE Physics Teacher' } = {}) {
  const cleanEmail = str(email).trim().toLowerCase();
  const cleanName = str(name).trim();
  const pwd = str(password);
  if (!cleanName) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Please enter a valid email ID.');
  if (!pwd || pwd.length < 6) throw new Error('Password must be at least 6 characters.');

  const teachers = await getTeachers();
  if (teachers.some(t => str(t.email).toLowerCase() === cleanEmail)) {
    throw new Error('A teacher account with this email ID already exists. Please login instead.');
  }

  const teacher = {
    id: uid(),
    role: 'teacher',
    name: cleanName,
    email: cleanEmail,
    subtitle: str(subtitle).trim() || 'JEE Physics Teacher',
    passHash: await hashPassword(pwd),
    createdAt: Date.now(),
  };
  teachers.push(teacher);
  await set('teachers', teachers);
  await set('session', { teacherId: teacher.id, email: teacher.email, name: teacher.name, role: 'teacher' });
  return teacher;
}

export async function loginTeacher({ email, password } = {}) {
  const cleanEmail = str(email).trim().toLowerCase();
  const pwd = str(password);
  if (!cleanEmail || !pwd) throw new Error('Enter both email ID and password.');
  const teachers = await getTeachers();
  const teacher = teachers.find(t => str(t.email).toLowerCase() === cleanEmail);
  if (!teacher) throw new Error('No teacher account found for this email ID. Please register first.');
  const hash = await hashPassword(pwd);
  if (teacher.passHash !== hash) throw new Error('Incorrect password.');
  const session = { teacherId: teacher.id, email: teacher.email, name: teacher.name, role: 'teacher' };
  await set('session', session);
  return teacher;
}

export async function getSession() {
  const s = await get('session');
  return s && typeof s === 'object' && s.teacherId && s.email && s.role === 'teacher' ? s : null;
}

function decodeGoogleJwt(credential) {
  const token = str(credential).trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid Google sign-in token.');
  let payload;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const json = decodeURIComponent(escape(atob(b64 + pad)));
    payload = JSON.parse(json);
  } catch {
    throw new Error('Could not read Google account details. Please try again.');
  }
  const email = str(payload?.email).trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Google account did not return a valid email address.');
  }
  if (payload.email_verified === false) {
    throw new Error('Your Google email address is not verified.');
  }
  if (payload.exp && Date.now() / 1000 > Number(payload.exp)) {
    throw new Error('Google sign-in token expired. Please try again.');
  }
  return {
    sub: str(payload.sub),
    email,
    name: str(payload.name).trim() || email.split('@')[0],
    picture: /^https:\/\//i.test(str(payload.picture)) ? str(payload.picture) : '',
  };
}

export async function loginWithGoogle(credential) {
  const info = decodeGoogleJwt(credential);
  const teachers = await getTeachers();
  let teacher = teachers.find(t => str(t.email).toLowerCase() === info.email);
  if (!teacher) {
    teacher = {
      id: uid(),
      role: 'teacher',
      provider: 'google',
      googleSub: info.sub,
      name: info.name,
      email: info.email,
      picture: info.picture,
      subtitle: 'JEE Physics Teacher',
      createdAt: Date.now(),
    };
    teachers.push(teacher);
    await set('teachers', teachers);
  } else {
    teacher.name = teacher.name || info.name;
    teacher.picture = info.picture || teacher.picture || '';
    teacher.provider = teacher.provider || 'google';
    teacher.googleSub = info.sub || teacher.googleSub || '';
    await set('teachers', teachers);
  }
  const session = {
    teacherId: teacher.id,
    email: teacher.email,
    name: teacher.name,
    picture: teacher.picture || '',
    provider: 'google',
    role: 'teacher',
  };
  await set('session', session);
  return teacher;
}

export async function logoutTeacher() {
  try { globalThis.google?.accounts?.id?.disableAutoSelect?.(); } catch { /* ignore */ }
  await set('session', null);
}
