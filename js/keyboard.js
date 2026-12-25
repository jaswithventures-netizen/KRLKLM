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

const usable = el => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && ['text', 'search'].includes(el.type)));
let target, where, tab = 'Basic';

export function initKeyboard() {
  const panel = h('div', { id: 'kbd', hidden: true });
  const peek = h('div', { className: 'peek muted' });
  const show = () => peek.replaceChildren(target ? rich(target.value.slice(-200)) : 'Tap a text box, then press a key.');
  const toggle = open => { panel.hidden = !open; opener.hidden = open; document.body.classList.toggle('kbd-open', open); if (open) { show(); target?.scrollIntoView({ block: 'center' }); } };
  const opener = h('button', { id: 'kbd-btn', type: 'button', onpointerdown: e => e.preventDefault(), onclick: () => toggle(true) }, '∑ Maths keyboard');

  // Remember the box by position too, because screens are sometimes redrawn while typing.
  const boxes = () => [...document.querySelectorAll('#view textarea, #view input')].filter(usable);
  addEventListener('focusin', e => { if (usable(e.target)) { target = e.target; where = boxes().indexOf(target); show(); } });
  addEventListener('input', e => { if (e.target === target) show(); });
  addEventListener('hashchange', () => { target = null; show(); });

  function insert(snippet) {
    if (target && !target.isConnected) target = boxes()[where];
    if (!target) return toast('Tap a text box first.');
    const v = target.value, s = target.selectionStart ?? v.length, e = target.selectionEnd ?? s;
    const inside = (v.slice(0, s).match(/(?<!\\)\$/g) || []).length % 2 === 1;
    const mark = snippet.indexOf('|');
    const sel = v.slice(s, e);
    let text = mark < 0 ? snippet : snippet.slice(0, mark) + sel + snippet.slice(mark + 1);
    let caret = mark < 0 ? text.length : mark + sel.length;
    if (!inside) { text = `$${text}$`; caret += 1; }
    target.dispatchEvent(new Event('reveal'));
    target.value = v.slice(0, s) + text + v.slice(e);
    target.focus();
    target.setSelectionRange(s + caret, s + caret);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const move = d => { if (!target?.isConnected) return; const p = Math.max(0, target.selectionStart + d); target.focus(); target.setSelectionRange(p, p); };

  const keys = h('div', { className: 'keys' });
  const tabs = Object.keys(TABS).map(name => h('button', { type: 'button', className: 'chip', onclick: () => { tab = name; paint(); } }, name));
  function paint() {
    tabs.forEach(b => b.classList.toggle('active', b.textContent === tab));
    keys.replaceChildren(...TABS[tab].map(([face, snippet]) => {
      const b = h('button', { type: 'button', title: snippet.replace('|', ''), onclick: () => insert(snippet) });
      window.katex.render(face, b, { throwOnError: false });
      return b;
    }));
  }
  panel.append(h('div', { className: 'bar' }, tabs,
    h('button', { type: 'button', className: 'chip', onclick: () => move(-1) }, '◀'),
    h('button', { type: 'button', className: 'chip', onclick: () => move(1) }, '▶'),
    h('button', { type: 'button', className: 'chip', onclick: () => toggle(false) }, 'Close ✕')), peek, keys);
  // Keep the cursor in the text box while keys are pressed.
  panel.addEventListener('pointerdown', e => e.preventDefault());
  document.body.append(opener, panel);
  paint();
}
