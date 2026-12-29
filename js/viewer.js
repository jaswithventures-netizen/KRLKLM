// Full-screen picture zoom, and cropping a diagram out of a photo.
import { h } from './ui.js';

function overlay(buttons, stage) {
  const close = () => { box.remove(); removeEventListener('keydown', esc); removeEventListener('hashchange', close); };
  const esc = e => e.key === 'Escape' && close();
  const box = h('div', { className: 'viewer' },
    h('div', { className: 'viewer-bar' }, buttons, h('button', { type: 'button', onclick: close }, 'Close ✕')),
    stage);
  addEventListener('keydown', esc);
  addEventListener('hashchange', close);
  document.body.append(box);
  return close;
}

export function initZoom() {
  document.addEventListener('click', e => {
    const img = e.target.closest?.('img.photo, img.figure, img.chat-thumb');
    if (!img) return;
    let zoom = 100;
    const big = h('img', { src: img.src, alt: img.alt });
    const size = h('span', {}, '100%');
    const set = z => { zoom = Math.min(400, Math.max(50, z)); big.style.width = zoom + '%'; size.textContent = zoom + '%'; };
    set(100);
    overlay([
      h('button', { type: 'button', onclick: () => set(zoom - 25) }, '− Zoom out'), size,
      h('button', { type: 'button', onclick: () => set(zoom + 25) }, '+ Zoom in'),
    ], h('div', { className: 'viewer-stage' }, big));
  });
}

export function showPicture(src, alt) {
  const big = h('img', { src, alt });
  let zoom = 100;
  const set = z => { zoom = Math.min(400, Math.max(50, z)); big.style.width = zoom + '%'; };
  set(100);
  overlay([
    h('button', { type: 'button', onclick: () => set(zoom - 25) }, '− Zoom out'),
    h('button', { type: 'button', onclick: () => set(zoom + 25) }, '+ Zoom in'),
  ], h('div', { className: 'viewer-stage' }, big));
}

export function cropDialog(src, done, { hint = 'Drag a box around the diagram', whole = false } = {}) {
  const img = h('img', { src, alt: 'Photo to crop', draggable: false });
  const mark = h('div', { className: 'crop-mark', hidden: true });
  const area = h('div', { className: 'crop-area' }, img, mark);
  let start, sel;
  const point = e => {
    const r = img.getBoundingClientRect();
    return [Math.min(r.width, Math.max(0, e.clientX - r.left)), Math.min(r.height, Math.max(0, e.clientY - r.top))];
  };
  area.onpointerdown = e => { e.preventDefault(); area.setPointerCapture(e.pointerId); start = point(e); sel = null; };
  area.onpointermove = e => {
    if (!start) return;
    const p = point(e);
    sel = { x: Math.min(p[0], start[0]), y: Math.min(p[1], start[1]), w: Math.abs(p[0] - start[0]), h: Math.abs(p[1] - start[1]) };
    Object.assign(mark.style, { left: sel.x + 'px', top: sel.y + 'px', width: sel.w + 'px', height: sel.h + 'px' });
    mark.hidden = false;
  };
  area.onpointerup = area.onpointercancel = () => (start = null);
  const use = () => {
    if (!sel || sel.w < 20 || sel.h < 20) return alert(`${hint} first.`);
    const k = img.naturalWidth / img.getBoundingClientRect().width;
    const c = h('canvas', { width: Math.round(sel.w * k), height: Math.round(sel.h * k) });
    c.getContext('2d').drawImage(img, sel.x * k, sel.y * k, sel.w * k, sel.h * k, 0, 0, c.width, c.height);
    close();
    done(c.toDataURL('image/jpeg', 0.92));
  };
  const close = overlay([h('span', {}, hint), h('button', { type: 'button', onclick: use }, 'Use this crop'),
    whole && h('button', { type: 'button', onclick: () => { close(); done(src); } }, 'Use whole photo')].filter(Boolean),
    h('div', { className: 'viewer-stage' }, area));
}
