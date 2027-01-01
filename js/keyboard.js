// On-screen maths keyboard. Types into whichever text box was used last.
import { h, rich, toast } from './ui.js';

// [key face (LaTeX), text inserted]; "|" marks where the cursor lands.
const k = s => s.split(' ').map(c => [`\\${c}`, `\\${c} `]);
const TABS = {
  'Basic': [['\\frac{a}{b}', '\\frac{|}{}'], ['\\sqrt{x}', '\\sqrt{|}'], ['\\sqrt[n]{x}', '\\sqrt[|]{}'], ['x^n', '^{|}'], ['x_n', '_{|}'], ['x^2', '^2'], ['(\\,)', '\\left(|\\right)'], ['|x|', '\\left\\lvert |\\right\\rvert'], ['=', '='], ['+', '+'], ['-', '-'], ['\\pm', '\\pm '], ['\\times', '\\times '], ['\\cdot', '\\cdot '], ['\\div', '\\div '], ['\\neq', '\\neq '], ['\\approx', '\\approx '], ['\\propto', '\\propto '], ['<', '<'], ['>', '>'], ['\\le', '\\le '], ['\\ge', '\\ge '], ['\\ll', '\\ll '], ['\\gg', '\\gg '], ['\\infty', '\\infty '], ['^\\circ', '^\\circ'], ['\\angle', '\\angle '], ['\\implies', '\\implies ']],
  'Greek': k('alpha beta gamma delta theta lambda mu nu pi rho sigma tau phi omega eta epsilon varepsilon kappa xi chi psi zeta Gamma Delta Theta Lambda Sigma Phi Psi Omega'),
  'Vectors & calculus': [['\\vec{a}', '\\vec{|}'], ['\\hat{n}', '\\hat{|}'], ['\\hat{i}', '\\hat{i}'], ['\\hat{j}', '\\hat{j}'], ['\\hat{k}', '\\hat{k}'], ['\\bar{x}', '\\bar{|}'], ['\\frac{dy}{dx}', '\\frac{d|}{dt}'], ['\\frac{\\partial}{\\partial x}', '\\frac{\\partial |}{\\partial x}'], ['\\int', '\\int |\\,dx'], ['\\int_a^b', '\\int_{|}^{}'], ['\\oint', '\\oint '], ['\\sum', '\\sum_{|}^{}'], ['\\lim', '\\lim_{| \\to 0}'], ['\\nabla', '\\nabla '], ['\\partial', '\\partial '], ['\\rightarrow', '\\rightarrow '], ['\\sin', '\\sin '], ['\\cos', '\\cos '], ['\\tan', '\\tan '], ['\\ln', '\\ln '], ['\\log', '\\log '], ['e^x', 'e^{|}']],
  'Physics': [['\\varepsilon_0', '\\varepsilon_0'], ['\\mu_0', '\\mu_0'], ['\\hbar', '\\hbar '], ['\\mathrm{m/s}', '\\,\\mathrm{m/s}'], ['\\mathrm{m/s^2}', '\\,\\mathrm{m/s^2}'], ['\\mathrm{kg}', '\\,\\mathrm{kg}'], ['\\mathrm{N}', '\\,\\mathrm{N}'], ['\\mathrm{J}', '\\,\\mathrm{J}'], ['\\mathrm{W}', '\\,\\mathrm{W}'], ['\\mathrm{C}', '\\,\\mathrm{C}'], ['\\mathrm{V}', '\\,\\mathrm{V}'], ['\\mathrm{A}', '\\,\\mathrm{A}'], ['\\Omega', '\\,\\Omega'], ['\\mathrm{T}', '\\,\\mathrm{T}'], ['\\mathrm{Hz}', '\\,\\mathrm{Hz}'], ['\\mathrm{eV}', '\\,\\mathrm{eV}'], ['\\mathrm{K}', '\\,\\mathrm{K}'], ['\\times 10^n', '\\times 10^{|}']],
};

const TEXT_INPUT_TYPES = new Set(['text', 'search']);
const usable = el => {
  if (!el || el.nodeType !== 1) return false;
  if (el.closest?.('#kbd')) return false;
  if (el.disabled || el.readOnly) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') return TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  return !!el.isContentEditable;
};

const getText = el => {
  if (!el) return '';
  if (el.isContentEditable) return el.textContent || '';
  return typeof el.value === 'string' ? el.value : '';
};

const isInsideMath = (str, pos) => {
  let count = 0;
  for (let i = 0; i < pos; i++) {
    if (str[i] === '$') {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && str[j] === '\\'; j--) backslashes++;
      if (backslashes % 2 === 0) count++;
    }
  }
  return count % 2 === 1;
};

let target = null;
let where = -1;
let tab = 'Basic';
let listenerCtrl = null;

function teardown() {
  if (listenerCtrl) {
    listenerCtrl.abort();
    listenerCtrl = null;
  }
  document.getElementById('kbd')?.remove();
  document.getElementById('kbd-btn')?.remove();
  document.body?.classList.remove('kbd-open');
  target = null;
  where = -1;
}

export function initKeyboard() {
  if (!document.body) return;
  teardown();

  listenerCtrl = new AbortController();
  const { signal } = listenerCtrl;

  const panel = h('div', { id: 'kbd', hidden: true, role: 'group', 'aria-label': 'On-screen maths keyboard' });
  const peek = h('div', { className: 'peek muted' });
  const show = () => {
    const alive = target && target.isConnected && usable(target);
    peek.replaceChildren(alive ? rich(getText(target).slice(-200)) : 'Tap a text box, then press a key.');
  };
  const toggle = open => {
    panel.hidden = !open;
    opener.hidden = open;
    opener.setAttribute('aria-expanded', String(open));
    document.body?.classList.toggle('kbd-open', open);
    if (open) {
      show();
      if (target?.isConnected) target.scrollIntoView?.({ block: 'center' });
    }
  };
  const opener = h('button', {
    id: 'kbd-btn',
    type: 'button',
    'aria-expanded': 'false',
    onpointerdown: e => { if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); },
    onclick: () => toggle(true),
  }, '∑ Maths keyboard');

  // Remember the box by position too, because screens are sometimes redrawn while typing.
  const boxes = () => [...document.querySelectorAll('#view textarea, #view input, #view [contenteditable="true"], #view [contenteditable=""]')].filter(usable);

  const resolveTarget = () => {
    if (target && !target.isConnected) {
      const list = boxes();
      target = (where >= 0 && where < list.length) ? list[where] : null;
    }
    if (!target || !usable(target)) {
      target = null;
      where = -1;
    }
    return target;
  };

  addEventListener('focusin', e => {
    if (usable(e.target)) {
      target = e.target;
      where = boxes().indexOf(target);
      show();
    }
  }, { signal });
  addEventListener('input', e => {
    if (e.target === target) show();
  }, { signal });
  addEventListener('hashchange', () => {
    target = null;
    where = -1;
    show();
  }, { signal });
  addEventListener('keydown', e => {
    if (panel.hidden || e.defaultPrevented) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === 'Escape') toggle(false);
  }, { signal });

  function insert(snippet) {
    const el = resolveTarget();
    if (!el) return toast('Tap a text box first.');

    if (el.isContentEditable) {
      const mark = snippet.indexOf('|');
      const sel = window.getSelection?.();
      const hasRange = sel && sel.rangeCount > 0 && el.contains(sel.anchorNode);
      const selected = hasRange ? sel.toString() : '';
      const rawBefore = el.textContent || '';
      const offset = hasRange ? Math.min(rawBefore.length, Math.max(0, rawBefore.indexOf(selected))) : rawBefore.length;
      const inside = isInsideMath(rawBefore, offset);
      let text = mark < 0 ? snippet : snippet.slice(0, mark) + selected + snippet.slice(mark + 1);
      if (!inside) text = `$${text}$`;
      el.focus();
      if (hasRange) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        el.textContent = rawBefore + text;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const v = typeof el.value === 'string' ? el.value : '';
    const s = typeof el.selectionStart === 'number' ? el.selectionStart : v.length;
    const e = typeof el.selectionEnd === 'number' ? el.selectionEnd : s;
    const inside = isInsideMath(v, s);
    const mark = snippet.indexOf('|');
    const sel = v.slice(s, e);
    let text = mark < 0 ? snippet : snippet.slice(0, mark) + sel + snippet.slice(mark + 1);
    let caret = mark < 0 ? text.length : mark + sel.length;
    if (!inside) { text = `$${text}$`; caret += 1; }
    el.dispatchEvent(new Event('reveal'));
    el.value = v.slice(0, s) + text + v.slice(e);
    el.focus();
    if (typeof el.setSelectionRange === 'function') {
      try {
        el.setSelectionRange(s + caret, s + caret);
      } catch {
        // Ignore input types that do not support selection ranges.
      }
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const move = d => {
    const el = resolveTarget();
    if (!el || !el.isConnected) return;
    if (el.isContentEditable) {
      const sel = window.getSelection?.();
      if (sel && typeof sel.modify === 'function') {
        el.focus();
        sel.modify('move', d < 0 ? 'backward' : 'forward', 'character');
      }
      return;
    }
    const v = typeof el.value === 'string' ? el.value : '';
    const cur = typeof el.selectionStart === 'number' ? el.selectionStart : v.length;
    const p = Math.min(v.length, Math.max(0, cur + d));
    el.focus();
    if (typeof el.setSelectionRange === 'function') {
      try {
        el.setSelectionRange(p, p);
      } catch {
        // Ignore input types that do not support selection ranges.
      }
    }
  };

  const keys = h('div', { className: 'keys' });
  const tabs = Object.keys(TABS).map(name => h('button', { type: 'button', className: 'chip', onclick: () => { tab = name; paint(); } }, name));
  function paint() {
    if (!TABS[tab]) tab = 'Basic';
    tabs.forEach(b => b.classList.toggle('active', b.textContent === tab));
    keys.replaceChildren(...(TABS[tab] || []).map(([face, snippet]) => {
      const b = h('button', { type: 'button', title: snippet.replaceAll('|', ''), onclick: () => insert(snippet) });
      if (window.katex && typeof window.katex.render === 'function') {
        try {
          window.katex.render(face, b, { throwOnError: false });
        } catch {
          b.textContent = face;
        }
      } else {
        b.textContent = face;
      }
      return b;
    }));
  }

  panel.append(h('div', { className: 'bar' }, tabs,
    h('button', { type: 'button', className: 'chip', onclick: () => move(-1) }, '◀'),
    h('button', { type: 'button', className: 'chip', onclick: () => move(1) }, '▶'),
    h('button', { type: 'button', className: 'chip', onclick: () => toggle(false) }, 'Close ✕')), peek, keys);
  // Keep the cursor in the text box while keys are pressed.
  panel.addEventListener('pointerdown', e => {
    if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
  });
  document.body.append(opener, panel);
  paint();
  return teardown;
}
