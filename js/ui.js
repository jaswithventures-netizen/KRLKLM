// Small DOM helpers. All text is inserted as text (never as HTML), then maths is rendered.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

export function maths(el) {
  window.renderMathInElement?.(el, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
    ],
    throwOnError: false,
  });
  return el;
}

export const rich = (text, cls = 'text') => maths(h('div', { className: cls }, text));

let timer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(() => (t.style.display = 'none'), 5000);
}

export function field(label, value, oninput, tag = 'input', extra = {}) {
  const input = h(tag, { ...extra, oninput: e => oninput(e.target.value) });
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
        const f = e.target.files[0];
        e.target.value = '';
        if (f) onfile(f);
      },
    }));

// Phone photos are large; shrink to at most `max` pixels so the site stays fast.
export async function readImage(file, max = 2000) {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('That image format is not supported. Use JPG or PNG.');
  });
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = h('canvas', { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}
