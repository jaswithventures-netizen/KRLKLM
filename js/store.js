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

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
const img = v => (/^data:image\/(png|jpe?g|webp|gif);base64,/.test(str(v)) ? v : '');

// Cleans anything loaded from a file so a bad file cannot break the site.
export function clean(d) {
  if (!d || !Array.isArray(d.theory) || !Array.isArray(d.questions)) throw new Error('This is not a classroom content file.');
  return {
    version: 1,
    updatedAt: Number(d.updatedAt) || 0,
    profile: { name: str(d.profile?.name), subtitle: str(d.profile?.subtitle), photo: img(d.profile?.photo) },
    theory: d.theory.map(t => ({ id: str(t.id) || uid(), cls: str(t.cls) === '12' ? '12' : '11', chapter: str(t.chapter), title: str(t.title), body: str(t.body) })),
    questions: d.questions.map(q => ({
      id: str(q.id) || uid(), bank: q.bank === 'pyq' ? 'pyq' : 'generated',
      chapter: str(q.chapter), topic: str(q.topic), year: str(q.year), text: str(q.text),
      options: [0, 1, 2, 3].map(i => str(q.options?.[i])),
      answer: [0, 1, 2, 3].includes(q.answer) ? q.answer : null,
      image: img(q.image), showImage: !!q.showImage,
    })),
  };
}

export async function published() {
  try {
    const r = await fetch('content.json', { cache: 'no-store' });
    return r.ok ? clean(await r.json()) : null;
  } catch { return null; }
}
