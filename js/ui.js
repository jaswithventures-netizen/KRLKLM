// Small DOM helpers. All text is inserted as text (never as HTML), then maths is rendered.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) {
      if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'style' && v && typeof v === 'object') {
      Object.assign(el.style, v);
    } else if (k === 'dataset' && v && typeof v === 'object') {
      Object.assign(el.dataset, v);
    } else if (k === 'innerHTML' || k === 'outerHTML') {
      // Never inject raw HTML through h() to prevent XSS.
    } else if (k in el) {
      el[k] = v;
    } else if (v != null && v !== false) {
      el.setAttribute(k, v === true ? '' : v);
    }
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false && k !== true));
  return el;
}

export function maths(el) {
  if (!el) return el;
  try {
    window.renderMathInElement?.(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
    });
  } catch {
    // Keep original text intact if KaTeX auto-render throws unexpectedly.
  }
  return el;
}

const CMD = /\\(frac|sqrt|vec|sin|cos|tan|theta|alpha|beta|gamma|delta|Delta|lambda|mu|pi|rho|sigma|tau|omega|Omega|phi|Phi|epsilon|varepsilon|times|cdot|int|oint|sum|hat|left|right|mathrm|text|le|ge|pm|approx|propto|infty|partial|implies)(?![a-zA-Z])/;
const PROSE = /[a-zA-Z]{3,}/g;
const isEquation = s => !(s.replace(/\\(text|mathrm)\{[^{}]*\}/g, '').replace(/\\[a-zA-Z]+/g, '').match(PROSE) || []).some(w => !/^(sin|cos|tan|max|min|log|net|rms)$/.test(w));

// AI replies sometimes have missing or stray $ signs. Repair them line by line.
export function fixMath(text) {
  const blocks = [];
  const kept = String(text ?? '').replace(/\$\$(?:(?!\$\$|\n\s*\n|\*\*)[\s\S])+\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g, m => `\u0001${blocks.push(m) - 1}\u0001`);
  const lines = kept.split('\n').map(line => {
    if (!CMD.test(line) || line.includes('\u0001')) return line;
    const dollars = (line.match(/(?<!\\)\$/g) || []).length;
    const outside = line.replace(/\$\$?[^$]*\$\$?/g, ' ');
    if (dollars % 2 === 0 && !CMD.test(outside)) return line;
    const bare = line.replace(/(?<!\\)\$/g, '').replace(/\s*\|\s*$/, '').trim();
    if (isEquation(bare)) return `$$${bare}$$`;
    // Prose mixed with maths: wrap from the first maths token to the last.
    const m = bare.match(/^(.*?)((?:[A-Za-z]\w{0,2}\s*=\s*)?\\[a-zA-Z]+.*?)([.,;:]?)$/);
    return m && isEquation(m[2]) ? `${m[1]}$${m[2]}$${m[3]}` : line;
  });
  return lines.join('\n').replace(/\u0001(\d+)\u0001/g, (m, i) => blocks[Number(i)] ?? m);
}

function bold(el) {
  if (!el) return el;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.data.includes('**') && !walker.currentNode.parentElement?.closest('.katex')) nodes.push(walker.currentNode);
  for (const n of nodes) n.replaceWith(...n.data.split(/\*\*([^*\n]+)\*\*/).map((p, i) => (i % 2 ? h('b', {}, p) : p)));
  return el;
}

export const rich = (text, cls = 'rich') => bold(maths(h('div', { className: cls }, fixMath(text))));

let timer;
export function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  if (!t.hasAttribute('role')) t.setAttribute('role', 'status');
  if (!t.hasAttribute('aria-live')) t.setAttribute('aria-live', 'polite');
  t.textContent = String(msg ?? '');
  t.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(() => { t.style.display = 'none'; }, 5000);
}

export function field(label, value, oninput, tag = 'input', extra = {}) {
  const input = h(tag, { ...extra, oninput: e => { if (typeof oninput === 'function') oninput(e.target.value); } });
  input.value = value ?? '';
  return h('label', {}, label, input);
}

export const pickFile = (accept, onfile, label, cls = 'btn ghost') =>
  h('label', { className: cls }, label,
    h('input', {
      type: 'file',
      accept,
      hidden: true,
      onchange: e => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f && typeof onfile === 'function') onfile(f);
      },
    }));

// Phone photos are large; shrink to at most `max` pixels so the site stays fast.
export async function readImage(file, max = 2000) {
  if (!file) throw new Error('No image file selected.');
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('That image format is not supported. Use JPG or PNG.');
  });
  try {
    const dim = Math.max(bmp.width, bmp.height);
    if (!dim) throw new Error('That image appears to be empty.');
    const s = Math.min(1, max / dim);
    const c = h('canvas', { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
    const g = c.getContext('2d');
    if (!g) throw new Error('Could not process the image in this browser.');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  } finally {
    bmp.close?.();
  }
}

// Cuts the diagram out of a photo. box = [ymin, xmin, ymax, xmax] on a 0-1000 scale.
export async function cropImage(dataUrl, box) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return '';
  const im = new Image();
  im.src = dataUrl;
  try {
    await im.decode();
  } catch {
    return '';
  }
  if (!im.width || !im.height) return '';
  const at = (v, size) => Math.round(Math.min(1000, Math.max(0, v)) / 1000 * size);
  const y = at(box[0] - 10, im.height), x = at(box[1] - 10, im.width);
  const w = at(box[3] + 10, im.width) - x, ht = at(box[2] + 10, im.height) - y;
  if (w < 30 || ht < 30) return '';
  const c = h('canvas', { width: w, height: ht });
  const g = c.getContext('2d');
  if (!g) return '';
  g.drawImage(im, x, y, w, ht, 0, 0, w, ht);
  return c.toDataURL('image/jpeg', 0.9);
}
