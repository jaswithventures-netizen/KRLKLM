// All saving and loading lives here. To move to a real database later, replace this file.
const DB = 'physics-classroom';

function open() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((ok, fail) => {
    const t = db.transaction('kv', mode);
    const req = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(req.result);
    t.onerror = t.onabort = () => fail(t.error);
  });
}

export const get = key => tx('readonly', s => s.get(key));
export const set = (key, value) => tx('readwrite', s => s.put(value, key));
export const del = key => tx('readwrite', s => s.delete(key));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
const img = v => (/^data:image\/(png|jpe?g|webp|gif);base64,/.test(str(v)) ? v : '');

const scanPath = v => (/^([\w-]+\/){1,2}q\d+\.png$/.test(str(v)) ? v : '');
const fig = v => (/^[a-z0-9-]+$/.test(str(v)) ? v : '');

// Older copies saved in the browser have no diagrams yet: take them from the published file.
export function upgrade(local, pub) {
  if (!local || !pub) return local;
  for (const k of ['theory', 'questions']) {
    for (const item of local[k] || []) {
      if (item.figure === undefined) item.figure = pub[k].find(p => p.id === item.id)?.figure || '';
    }
  }
  return local;
}

// Cleans anything loaded from a file so a bad file cannot break the site.
export function clean(d) {
  if (!d || !Array.isArray(d.theory) || !Array.isArray(d.questions)) {
    throw new Error('This is not a classroom content file.');
  }
  return {
    version: 3,
    updatedAt: Number(d.updatedAt) || 0,
    profile: {
      name: str(d.profile?.name),
      subtitle: str(d.profile?.subtitle),
      email: str(d.profile?.email),
      photo: img(d.profile?.photo),
    },
    removed: Array.isArray(d.removed) ? d.removed.map(str) : [],
    theory: d.theory.map(t => ({
      id: str(t.id) || uid(),
      cls: str(t.cls) === '12' ? '12' : '11',
      chapter: str(t.chapter),
      title: str(t.title),
      body: str(t.body),
      figure: fig(t.figure),
      figureImg: img(t.figureImg),
    })),
    questions: d.questions.map(q => ({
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
      ...(str(q.folder) && { folder: str(q.folder) }),
      ...(q.src && { src: { id: str(q.src.id), page: Number(q.src.page) || 1 } }),
      ...(q.check && { check: true }),
      ...(['numerical', 'short', 'long'].includes(q.type) && { type: q.type, answerText: str(q.answerText) }),
      // Questions cut from a PDF: the picture holds the question and its options.
      ...(scanPath(q.scan) && {
        scan: q.scan,
        number: Number(q.number) || 0,
        num: str(q.num),
        key: Array.isArray(q.key) ? q.key.filter(i => [0, 1, 2, 3].includes(i)) : [],
        note: str(q.note),
        letters: !!q.letters,
      }),
    })),
  };
}

export async function published() {
  try {
    const r = await fetch('content.json', { cache: 'no-store' });
    return r.ok ? clean(await r.json()) : null;
  } catch {
    return null;
  }
}

// The question pack lives in its own file, so content.json never has to be overwritten.
export async function pack() {
  try {
    const r = await fetch('pyq-2026.json', { cache: 'no-store' });
    return r.ok ? clean({ theory: [], questions: (await r.json()).questions }).questions : [];
  } catch {
    return [];
  }
}

// Adds pack questions that are not there yet. Edited and deleted ones are left alone.
export function addPack(d, questions) {
  const have = new Set([...d.questions.map(q => q.id), ...(d.removed || [])]);
  d.questions.push(...structuredClone(questions.filter(q => !have.has(q.id))));
  return d;
}

// ---------- Teacher Authentication (client-side IndexedDB) ----------
async function hashPassword(password) {
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback simple hash if crypto.subtle is unavailable on non-HTTPS origins
  let h = 0;
  for (let i = 0; i < password.length; i++) h = (Math.imul(31, h) + password.charCodeAt(i)) | 0;
  return 'fb_' + (h >>> 0).toString(16);
}

export async function getTeachers() {
  return (await get('teachers')) || [];
}

export async function registerTeacher({ name, email, password, subtitle = 'JEE Physics Teacher' }) {
  const cleanEmail = str(email).trim().toLowerCase();
  const cleanName = str(name).trim();
  if (!cleanName) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Please enter a valid email ID.');
  if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');

  const teachers = await getTeachers();
  if (teachers.some(t => t.email === cleanEmail)) {
    throw new Error('A teacher account with this email ID already exists. Please login instead.');
  }

  const teacher = {
    id: uid(),
    role: 'teacher',
    name: cleanName,
    email: cleanEmail,
    subtitle: str(subtitle).trim() || 'JEE Physics Teacher',
    passHash: await hashPassword(password),
    createdAt: Date.now(),
  };
  teachers.push(teacher);
  await set('teachers', teachers);
  await set('session', { teacherId: teacher.id, email: teacher.email, name: teacher.name, role: 'teacher' });
  return teacher;
}

export async function loginTeacher({ email, password }) {
  const cleanEmail = str(email).trim().toLowerCase();
  if (!cleanEmail || !password) throw new Error('Enter both email ID and password.');
  const teachers = await getTeachers();
  const teacher = teachers.find(t => t.email === cleanEmail);
  if (!teacher) throw new Error('No teacher account found for this email ID. Please register first.');
  const hash = await hashPassword(password);
  if (teacher.passHash !== hash) throw new Error('Incorrect password.');
  const session = { teacherId: teacher.id, email: teacher.email, name: teacher.name, role: 'teacher' };
  await set('session', session);
  return teacher;
}

export async function getSession() {
  return (await get('session')) || null;
}

export async function logoutTeacher() {
  await set('session', null);
}
