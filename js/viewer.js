// Full-screen picture zoom, pan/lightbox controls, and cropping a diagram out of a photo.
import { h } from './ui.js';
import { resolveAssetUrl } from './figures.js';

const ZOOM_MIN = 50;
const ZOOM_MAX = 400;
const ZOOM_STEP = 25;
const FALLBACK_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="140" viewBox="0 0 320 140">' +
  '<rect width="320" height="140" rx="10" fill="#f1f5f9" stroke="#cbd5e1"/>' +
  '<path d="M138 56l14 18 10-12 20 26H138z" fill="#94a3b8"/>' +
  '<circle cx="151" cy="46" r="5" fill="#94a3b8"/>' +
  '<text x="160" y="112" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#475569">Image unavailable</text>' +
  '</svg>'
);

let zoomInitialized = false;
let activeClose = null;
let prevBodyOverflow = '';
let openCount = 0;

function lockScroll() {
  if (openCount === 0) {
    prevBodyOverflow = document.body?.style?.overflow ?? '';
    if (document.body?.style) document.body.style.overflow = 'hidden';
  }
  openCount += 1;
}

function unlockScroll() {
  openCount = Math.max(0, openCount - 1);
  if (openCount === 0 && document.body?.style) {
    document.body.style.overflow = prevBodyOverflow;
  }
}

function overlay(buttons, stage, { label = 'Image viewer', onKey, closeOnBackdrop = false } = {}) {
  if (activeClose) activeClose();
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    if (activeClose === close) activeClose = null;
    window.removeEventListener('keydown', keyHandler, true);
    window.removeEventListener('hashchange', close);
    box.remove();
    unlockScroll();
    opener?.focus?.();
  };

  const keyHandler = e => {
    const t = e.target;
    const isEditable = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (!isEditable && typeof onKey === 'function') onKey(e);
  };

  const closeBtn = h('button', { type: 'button', 'aria-label': 'Close viewer', onclick: close }, 'Close ✕');
  const box = h('div', { className: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('div', { className: 'viewer-bar' }, buttons, closeBtn),
    stage);

  if (closeOnBackdrop && stage) {
    stage.addEventListener('click', e => {
      if (e.target === stage) close();
    });
  }

  activeClose = close;
  lockScroll();
  window.addEventListener('keydown', keyHandler, true);
  window.addEventListener('hashchange', close);
  document.body.append(box);
  closeBtn.focus?.();
  return close;
}

function attachFallbackHandler() {
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.matches('img.photo, img.figure, img.chat-thumb')) return;
    const raw = img.getAttribute('src') || '';
    const resolved = resolveAssetUrl(raw);
    if (!img.dataset.fallbackTried && resolved && resolved !== raw) {
      img.dataset.fallbackTried = '1';
      img.src = resolved;
      return;
    }
    if (img.dataset.broken === '1') return;
    img.dataset.broken = '1';
    img.dataset.origAlt = img.alt || '';
    if (!img.title) img.title = img.alt ? `${img.alt} (unavailable)` : 'Image unavailable';
    img.alt = img.alt ? `${img.alt} (unavailable)` : 'Image unavailable';
    img.src = FALLBACK_SVG;
  }, true);
}

function enableDragPan(stage, target) {
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target !== target && e.target !== stage) return;
    if (stage.scrollWidth <= stage.clientWidth && stage.scrollHeight <= stage.clientHeight) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    stage.style.cursor = 'grabbing';
    try { stage.setPointerCapture?.(e.pointerId); } catch {}
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    stage.scrollLeft = drag.left - (e.clientX - drag.x);
    stage.scrollTop = drag.top - (e.clientY - drag.y);
  });
  const end = e => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    try { stage.releasePointerCapture?.(drag.id); } catch {}
    drag = null;
    stage.style.cursor = '';
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
}

export function initZoom() {
  if (zoomInitialized) return;
  zoomInitialized = true;
  attachFallbackHandler();

  document.addEventListener('click', e => {
    const img = e.target?.closest?.('img.photo, img.figure, img.chat-thumb');
    if (!img || img.dataset?.broken === '1') return;
    const rawSrc = img.getAttribute('src') || img.currentSrc || img.src || '';
    const src = resolveAssetUrl(rawSrc);
    if (!src) return;

    let zoom = 100;
    const alt = img.alt || 'Diagram';
    const big = h('img', { src, alt, draggable: false });
    const size = h('span', { className: 'viewer-zoom-level' }, '100%');
    const outBtn = h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => set(zoom - ZOOM_STEP) }, '− Zoom out');
    const resetBtn = h('button', { type: 'button', 'aria-label': 'Reset zoom', onclick: () => set(100) }, 'Reset');
    const inBtn = h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => set(zoom + ZOOM_STEP) }, '+ Zoom in');
    const stage = h('div', { className: 'viewer-stage' }, big);

    const set = z => {
      zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
      big.style.width = `${zoom}%`;
      size.textContent = `${zoom}%`;
      outBtn.disabled = zoom <= ZOOM_MIN;
      inBtn.disabled = zoom >= ZOOM_MAX;
    };

    big.addEventListener('error', () => {
      if (big.dataset.broken === '1') return;
      big.dataset.broken = '1';
      big.src = FALLBACK_SVG;
      big.alt = `${alt} (unavailable)`;
      outBtn.disabled = true;
      inBtn.disabled = true;
      resetBtn.disabled = true;
      size.textContent = 'Unavailable';
    });

    big.addEventListener('dblclick', () => {
      if (big.dataset.broken === '1') return;
      set(zoom === 100 ? 200 : 100);
    });

    stage.addEventListener('wheel', ev => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      if (big.dataset.broken === '1') return;
      ev.preventDefault();
      set(zoom + (ev.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP));
    }, { passive: false });

    enableDragPan(stage, big);
    set(100);

    overlay([outBtn, size, inBtn, resetBtn], stage, {
      label: alt,
      closeOnBackdrop: true,
      onKey: ev => {
        if (big.dataset.broken === '1') return;
        if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); set(zoom + ZOOM_STEP); }
        else if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); set(zoom - ZOOM_STEP); }
        else if (ev.key === '0') { ev.preventDefault(); set(100); }
      },
    });
  });
}

export function showPicture(src, alt = 'Picture') {
  const resolved = resolveAssetUrl(src);
  if (!resolved) return () => {};
  let zoom = 100;
  const big = h('img', { src: resolved, alt, draggable: false });
  const size = h('span', { className: 'viewer-zoom-level' }, '100%');
  const outBtn = h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => set(zoom - ZOOM_STEP) }, '− Zoom out');
  const resetBtn = h('button', { type: 'button', 'aria-label': 'Reset zoom', onclick: () => set(100) }, 'Reset');
  const inBtn = h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => set(zoom + ZOOM_STEP) }, '+ Zoom in');
  const stage = h('div', { className: 'viewer-stage' }, big);
  const set = z => {
    zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    big.style.width = `${zoom}%`;
    size.textContent = `${zoom}%`;
    outBtn.disabled = zoom <= ZOOM_MIN;
    inBtn.disabled = zoom >= ZOOM_MAX;
  };
  big.addEventListener('error', () => {
    if (big.dataset.broken === '1') return;
    big.dataset.broken = '1';
    big.src = FALLBACK_SVG;
    big.alt = `${alt} (unavailable)`;
    outBtn.disabled = inBtn.disabled = resetBtn.disabled = true;
    size.textContent = 'Unavailable';
  });
  big.addEventListener('dblclick', () => {
    if (big.dataset.broken === '1') return;
    set(zoom === 100 ? 200 : 100);
  });
  enableDragPan(stage, big);
  set(100);
  return overlay([outBtn, size, inBtn, resetBtn], stage, {
    label: alt,
    closeOnBackdrop: true,
    onKey: ev => {
      if (big.dataset.broken === '1') return;
      if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); set(zoom + ZOOM_STEP); }
      else if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); set(zoom - ZOOM_STEP); }
      else if (ev.key === '0') { ev.preventDefault(); set(100); }
    },
  });
}

export function cropDialog(src, done, { hint = 'Drag a box around the diagram', whole = false } = {}) {
  const resolved = resolveAssetUrl(src);
  if (!resolved) return () => {};

  const status = h('span', {}, hint);
  const useBtn = h('button', { type: 'button' }, 'Use this crop');
  const img = h('img', { src: resolved, alt: 'Photo to crop', draggable: false });
  const mark = h('div', { className: 'crop-mark', hidden: true });
  const area = h('div', { className: 'crop-area' }, img, mark);
  let start = null;
  let sel = null;
  let imgFailed = false;

  img.addEventListener('error', () => {
    imgFailed = true;
    img.src = FALLBACK_SVG;
    status.textContent = 'Unable to load image for cropping';
    useBtn.disabled = true;
  });

  const point = e => {
    const r = img.getBoundingClientRect();
    return [
      Math.min(r.width, Math.max(0, e.clientX - r.left)),
      Math.min(r.height, Math.max(0, e.clientY - r.top)),
    ];
  };

  area.onpointerdown = e => {
    if (imgFailed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { area.setPointerCapture?.(e.pointerId); } catch {}
    start = point(e);
    sel = null;
    mark.hidden = true;
  };
  area.onpointermove = e => {
    if (!start || imgFailed) return;
    const p = point(e);
    sel = {
      x: Math.min(p[0], start[0]),
      y: Math.min(p[1], start[1]),
      w: Math.abs(p[0] - start[0]),
      h: Math.abs(p[1] - start[1]),
    };
    Object.assign(mark.style, {
      left: `${sel.x}px`,
      top: `${sel.y}px`,
      width: `${sel.w}px`,
      height: `${sel.h}px`,
    });
    mark.hidden = false;
  };
  const endDrag = e => {
    if (e && e.pointerId != null) {
      try { area.releasePointerCapture?.(e.pointerId); } catch {}
    }
    start = null;
  };
  area.onpointerup = endDrag;
  area.onpointercancel = endDrag;

  const use = () => {
    if (imgFailed) return;
    if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      status.textContent = 'Wait for the image to finish loading.';
      return;
    }
    if (!sel || sel.w < 20 || sel.h < 20) {
      status.textContent = `${hint} first.`;
      return;
    }
    const r = img.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      status.textContent = 'Image is not visible yet.';
      return;
    }
    const k = img.naturalWidth / r.width;
    const w = Math.max(1, Math.round(sel.w * k));
    const hPx = Math.max(1, Math.round(sel.h * k));
    const c = h('canvas', { width: w, height: hPx });
    const ctx = c.getContext('2d');
    if (!ctx) {
      status.textContent = 'Could not prepare crop canvas.';
      return;
    }
    ctx.drawImage(img, sel.x * k, sel.y * k, sel.w * k, sel.h * k, 0, 0, w, hPx);
    let dataUrl = '';
    try {
      dataUrl = c.toDataURL('image/jpeg', 0.92);
    } catch {
      status.textContent = 'Cannot crop this image due to browser security rules.';
      return;
    }
    close();
    if (typeof done === 'function') done(dataUrl);
  };
  useBtn.onclick = use;

  const controls = [
    status,
    useBtn,
    whole && h('button', { type: 'button', onclick: () => { close(); if (typeof done === 'function') done(resolved); } }, 'Use whole photo'),
  ].filter(Boolean);
  const close = overlay(controls, h('div', { className: 'viewer-stage' }, area), {
    label: hint,
  });
  return close;
}
