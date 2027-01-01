/**
 * PhysicsVisuals — Custom animated inline-SVG physics graphics
 * Zero external URLs, zero dependencies, pure inline SVG + scoped CSS keyframes.
 * Exposes window.PhysicsVisuals with:
 *   - atom(options?)         -> SVG markup string (quantum atom orbital emblem)
 *   - waveDivider(options?)  -> SVG markup string (wave-interference animated divider)
 *   - emField(options?)      -> SVG markup string (electromagnetic field rings)
 *   - prism(options?)        -> SVG markup string (optics prism rainbow splitter)
 *   - mount(targetOrSelector, options?) -> Element | null (non-blocking accent mount)
 *   - ensureStyles()         -> injects scoped animation CSS once
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'physics-visuals-styles';
  var uid = 0;

  function nextId(prefix) {
    uid += 1;
    return 'pv-' + prefix + '-' + uid;
  }

  function escapeAttr(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function normalizeOpts(opts) {
    if (typeof opts === 'string') return { type: opts };
    return opts && typeof opts === 'object' ? opts : {};
  }

  function ensureStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;

    var css = [
      '.pv-svg{display:block;overflow:visible;pointer-events:none;user-select:none;}',
      '.pv-mount{pointer-events:none;display:flex;align-items:center;justify-content:center;line-height:0;}',
      '.pv-mount-atom{margin:0 auto 8px;}',
      '.pv-mount-wave{width:100%;margin:14px 0;overflow:hidden;}',
      '.pv-mount-wave .pv-svg{width:100%;}',
      '.pv-mount-em{margin:0 auto;}',
      '.pv-mount-prism{display:inline-flex;align-items:center;}',

      '@keyframes pv-spin-cw{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
      '@keyframes pv-spin-ccw{from{transform:rotate(360deg);}to{transform:rotate(0deg);}}',
      '@keyframes pv-pulse{0%,100%{transform:scale(0.94);opacity:0.78;}50%{transform:scale(1.08);opacity:1;}}',
      '@keyframes pv-ring-expand{0%{transform:scale(0.55);opacity:0.85;}100%{transform:scale(1.12);opacity:0;}}',
      '@keyframes pv-dash-flow{from{stroke-dashoffset:0;}to{stroke-dashoffset:-64;}}',
      '@keyframes pv-dash-flow-rev{from{stroke-dashoffset:0;}to{stroke-dashoffset:64;}}',
      '@keyframes pv-wave-shift{0%{transform:translateX(0);}100%{transform:translateX(-200px);}}',
      '@keyframes pv-wave-shift-rev{0%{transform:translateX(-200px);}100%{transform:translateX(0);}}',
      '@keyframes pv-beam-glow{0%,100%{opacity:0.78;}50%{opacity:1;}}',
      '@keyframes pv-node-twinkle{0%,100%{opacity:0.4;transform:scale(0.85);}50%{opacity:1;transform:scale(1.2);}}',

      '.pv-atom-halo{transform-box:fill-box;transform-origin:center;animation:pv-pulse 3.6s ease-in-out infinite;}',
      '.pv-atom-core{transform-box:fill-box;transform-origin:center;animation:pv-pulse 2.4s ease-in-out infinite;}',
      '.pv-atom-ring-dash{animation:pv-dash-flow 7s linear infinite;}',
      '.pv-atom-orbit-spin{transform-origin:100px 100px;animation:pv-spin-cw 18s linear infinite;}',
      '.pv-atom-orbit-spin-rev{transform-origin:100px 100px;animation:pv-spin-ccw 24s linear infinite;}',

      '.pv-wave-a{animation:pv-wave-shift 9s linear infinite;}',
      '.pv-wave-b{animation:pv-wave-shift-rev 11s linear infinite;}',
      '.pv-wave-sum{animation:pv-wave-shift 14s linear infinite;}',
      '.pv-wave-node{transform-box:fill-box;transform-origin:center;animation:pv-node-twinkle 2.8s ease-in-out infinite;}',

      '.pv-em-pulse-1{transform-origin:80px 80px;animation:pv-ring-expand 3.6s ease-out infinite;}',
      '.pv-em-pulse-2{transform-origin:80px 80px;animation:pv-ring-expand 3.6s ease-out 1.2s infinite;}',
      '.pv-em-pulse-3{transform-origin:80px 80px;animation:pv-ring-expand 3.6s ease-out 2.4s infinite;}',
      '.pv-em-dipole-flow{animation:pv-dash-flow 3.2s linear infinite;}',
      '.pv-em-dipole-flow-rev{animation:pv-dash-flow-rev 3.2s linear infinite;}',
      '.pv-em-spin{transform-origin:80px 80px;animation:pv-spin-cw 28s linear infinite;}',

      '.pv-prism-beam{animation:pv-beam-glow 3.2s ease-in-out infinite;}',
      '.pv-prism-ray{stroke-dasharray:26 8;animation:pv-dash-flow 2.8s linear infinite;}',

      '@media (prefers-reduced-motion: reduce){',
      '  .pv-svg *,.pv-svg animateMotion,.pv-svg animate{animation:none !important;}',
      '}'
    ].join('\n');

    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  /**
   * Hero quantum atom orbital emblem
   */
  function atom(options) {
    ensureStyles();
    var opts = normalizeOpts(options);
    var size = Number(opts.size) > 0 ? Number(opts.size) : 160;
    var label = opts.label || 'Quantum atom orbital emblem';
    var cls = 'pv-svg pv-atom' + (opts.className ? ' ' + opts.className : '');

    var gOrb1 = nextId('atom-o1');
    var gOrb2 = nextId('atom-o2');
    var gOrb3 = nextId('atom-o3');
    var gCore = nextId('atom-core');
    var gHalo = nextId('atom-halo');
    var glow = nextId('atom-glow');
    var p1 = nextId('atom-p1');
    var p2 = nextId('atom-p2');
    var p3 = nextId('atom-p3');

    return [
      '<svg class="' + escapeAttr(cls) + '" width="' + size + '" height="' + size + '" viewBox="0 0 200 200"',
      ' xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + escapeAttr(label) + '">',
      '  <defs>',
      '    <radialGradient id="' + gHalo + '" cx="50%" cy="50%" r="50%">',
      '      <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.45"/>',
      '      <stop offset="45%" stop-color="#7c3aed" stop-opacity="0.18"/>',
      '      <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>',
      '    </radialGradient>',
      '    <radialGradient id="' + gCore + '" cx="38%" cy="35%" r="65%">',
      '      <stop offset="0%" stop-color="#fef3c7"/>',
      '      <stop offset="35%" stop-color="#f59e0b"/>',
      '      <stop offset="75%" stop-color="#7c3aed"/>',
      '      <stop offset="100%" stop-color="#2563eb"/>',
      '    </radialGradient>',
      '    <linearGradient id="' + gOrb1 + '" x1="0%" y1="0%" x2="100%" y2="100%">',
      '      <stop offset="0%" stop-color="#22d3ee"/>',
      '      <stop offset="50%" stop-color="#3b82f6"/>',
      '      <stop offset="100%" stop-color="#a78bfa"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gOrb2 + '" x1="100%" y1="0%" x2="0%" y2="100%">',
      '      <stop offset="0%" stop-color="#a78bfa"/>',
      '      <stop offset="50%" stop-color="#22d3ee"/>',
      '      <stop offset="100%" stop-color="#f59e0b"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gOrb3 + '" x1="0%" y1="100%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#fbbf24"/>',
      '      <stop offset="50%" stop-color="#ec4899"/>',
      '      <stop offset="100%" stop-color="#60a5fa"/>',
      '    </linearGradient>',
      '    <filter id="' + glow + '" x="-40%" y="-40%" width="180%" height="180%">',
      '      <feGaussianBlur stdDeviation="2.6" result="blur"/>',
      '      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>',
      '    </filter>',
      '    <path id="' + p1 + '" d="M100,100 m-78,0 a78,30 0 1,0 156,0 a78,30 0 1,0 -156,0"/>',
      '    <path id="' + p2 + '" d="M100,100 m-78,0 a78,30 0 1,0 156,0 a78,30 0 1,0 -156,0"/>',
      '    <path id="' + p3 + '" d="M100,100 m-78,0 a78,30 0 1,0 156,0 a78,30 0 1,0 -156,0"/>',
      '  </defs>',

      // Outer probability shell
      '  <circle class="pv-atom-halo" cx="100" cy="100" r="82" fill="url(#' + gHalo + ')"/>',
      '  <circle class="pv-atom-ring-dash" cx="100" cy="100" r="84" fill="none" stroke="url(#' + gOrb1 + ')" stroke-opacity="0.28" stroke-width="1" stroke-dasharray="3 9"/>',
      '  <circle cx="100" cy="100" r="62" fill="none" stroke="url(#' + gOrb2 + ')" stroke-opacity="0.16" stroke-width="0.9"/>',

      // Orbital 1 (0 deg tilted -24 deg)
      '  <g transform="rotate(-24 100 100)">',
      '    <ellipse cx="100" cy="100" rx="78" ry="30" fill="none" stroke="url(#' + gOrb1 + ')" stroke-width="2.1" stroke-opacity="0.88" filter="url(#' + glow + ')"/>',
      '    <ellipse cx="100" cy="100" rx="78" ry="30" fill="none" stroke="#e0f2fe" stroke-width="0.6" stroke-opacity="0.45"/>',
      '    <circle r="4.6" fill="#22d3ee" filter="url(#' + glow + ')">',
      '      <animateMotion dur="4.2s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p1 + '"/></animateMotion>',
      '    </circle>',
      '    <circle r="2.2" fill="#ffffff">',
      '      <animateMotion dur="4.2s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p1 + '"/></animateMotion>',
      '    </circle>',
      '  </g>',

      // Orbital 2 (tilted +36 deg)
      '  <g transform="rotate(36 100 100)">',
      '    <ellipse cx="100" cy="100" rx="78" ry="30" fill="none" stroke="url(#' + gOrb2 + ')" stroke-width="2" stroke-opacity="0.82" filter="url(#' + glow + ')"/>',
      '    <circle r="4.4" fill="#a78bfa" filter="url(#' + glow + ')">',
      '      <animateMotion dur="5.6s" begin="-1.8s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p2 + '"/></animateMotion>',
      '    </circle>',
      '    <circle r="2" fill="#ffffff">',
      '      <animateMotion dur="5.6s" begin="-1.8s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p2 + '"/></animateMotion>',
      '    </circle>',
      '  </g>',

      // Orbital 3 (tilted +96 deg)
      '  <g transform="rotate(96 100 100)">',
      '    <ellipse cx="100" cy="100" rx="78" ry="30" fill="none" stroke="url(#' + gOrb3 + ')" stroke-width="1.9" stroke-opacity="0.78" filter="url(#' + glow + ')"/>',
      '    <circle r="4.2" fill="#fbbf24" filter="url(#' + glow + ')">',
      '      <animateMotion dur="6.8s" begin="-3.2s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p3 + '"/></animateMotion>',
      '    </circle>',
      '    <circle r="1.9" fill="#fefce8">',
      '      <animateMotion dur="6.8s" begin="-3.2s" repeatCount="indefinite" rotate="auto"><mpath href="#' + p3 + '"/></animateMotion>',
      '    </circle>',
      '  </g>',

      // Slow counter-rotating quantum tick ring
      '  <g class="pv-atom-orbit-spin-rev" opacity="0.5">',
      '    <circle cx="100" cy="16" r="1.6" fill="#22d3ee"/>',
      '    <circle cx="184" cy="100" r="1.6" fill="#a78bfa"/>',
      '    <circle cx="100" cy="184" r="1.6" fill="#fbbf24"/>',
      '    <circle cx="16" cy="100" r="1.6" fill="#60a5fa"/>',
      '  </g>',

      // Nucleus
      '  <g class="pv-atom-core" filter="url(#' + glow + ')">',
      '    <circle cx="100" cy="100" r="13.5" fill="url(#' + gCore + ')"/>',
      '    <circle cx="95.5" cy="95" r="3.4" fill="#ffffff" fill-opacity="0.82"/>',
      '    <circle cx="105.5" cy="103" r="4.2" fill="#a78bfa" fill-opacity="0.55"/>',
      '    <circle cx="96" cy="104.5" r="3.2" fill="#22d3ee" fill-opacity="0.55"/>',
      '  </g>',
      '</svg>'
    ].join('\n');
  }

  /**
   * Animated wave-interference divider
   */
  function waveDivider(options) {
    ensureStyles();
    var opts = normalizeOpts(options);
    var height = Number(opts.height) > 0 ? Number(opts.height) : 44;
    var label = opts.label || 'Wave interference divider';
    var cls = 'pv-svg pv-wave' + (opts.className ? ' ' + opts.className : '');

    var gA = nextId('wave-a');
    var gB = nextId('wave-b');
    var gSum = nextId('wave-sum');
    var clip = nextId('wave-clip');

    // Period = 200px so translating -200px loops seamlessly across 1000px path inside 800px viewBox
    function sinePath(amp, freqCycles, phase, midY) {
      var pts = [];
      var width = 1000;
      var step = 10;
      for (var x = 0; x <= width; x += step) {
        var theta = (x / 200) * Math.PI * 2 * freqCycles + phase;
        var y = midY + Math.sin(theta) * amp;
        pts.push((x === 0 ? 'M' : 'L') + x + ',' + y.toFixed(2));
      }
      return pts.join(' ');
    }

    function interferencePath(midY) {
      var pts = [];
      var width = 1000;
      var step = 8;
      for (var x = 0; x <= width; x += step) {
        var t = (x / 200) * Math.PI * 2;
        var y = midY + Math.sin(t) * 10 + Math.sin(t * 2 + 0.6) * 5.5;
        pts.push((x === 0 ? 'M' : 'L') + x + ',' + y.toFixed(2));
      }
      return pts.join(' ');
    }

    var pathA = sinePath(12, 1, 0, 28);
    var pathB = sinePath(9, 1, Math.PI * 0.72, 28);
    var pathSum = interferencePath(28);

    return [
      '<svg class="' + escapeAttr(cls) + '" width="100%" height="' + height + '" viewBox="0 0 800 56"',
      ' preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + escapeAttr(label) + '">',
      '  <defs>',
      '    <clipPath id="' + clip + '"><rect x="0" y="0" width="800" height="56"/></clipPath>',
      '    <linearGradient id="' + gA + '" x1="0%" y1="0%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#22d3ee" stop-opacity="0"/>',
      '      <stop offset="18%" stop-color="#22d3ee" stop-opacity="0.72"/>',
      '      <stop offset="50%" stop-color="#3b82f6" stop-opacity="0.82"/>',
      '      <stop offset="82%" stop-color="#22d3ee" stop-opacity="0.72"/>',
      '      <stop offset="100%" stop-color="#22d3ee" stop-opacity="0"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gB + '" x1="0%" y1="0%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#a78bfa" stop-opacity="0"/>',
      '      <stop offset="20%" stop-color="#a78bfa" stop-opacity="0.62"/>',
      '      <stop offset="50%" stop-color="#7c3aed" stop-opacity="0.75"/>',
      '      <stop offset="80%" stop-color="#a78bfa" stop-opacity="0.62"/>',
      '      <stop offset="100%" stop-color="#a78bfa" stop-opacity="0"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gSum + '" x1="0%" y1="0%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#f59e0b" stop-opacity="0"/>',
      '      <stop offset="25%" stop-color="#fbbf24" stop-opacity="0.78"/>',
      '      <stop offset="50%" stop-color="#22d3ee" stop-opacity="0.9"/>',
      '      <stop offset="75%" stop-color="#a78bfa" stop-opacity="0.78"/>',
      '      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>',
      '    </linearGradient>',
      '  </defs>',
      '  <line x1="0" y1="28" x2="800" y2="28" stroke="url(#' + gA + ')" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="4 6"/>',
      '  <g clip-path="url(#' + clip + ')">',
      '    <path class="pv-wave-a" d="' + pathA + '" fill="none" stroke="url(#' + gA + ')" stroke-width="1.6" stroke-linecap="round"/>',
      '    <path class="pv-wave-b" d="' + pathB + '" fill="none" stroke="url(#' + gB + ')" stroke-width="1.4" stroke-linecap="round"/>',
      '    <path class="pv-wave-sum" d="' + pathSum + '" fill="none" stroke="url(#' + gSum + ')" stroke-width="2" stroke-linecap="round"/>',
      '  </g>',
      '  <circle class="pv-wave-node" cx="160" cy="28" r="2.6" fill="#22d3ee"/>',
      '  <circle class="pv-wave-node" cx="320" cy="28" r="2.8" fill="#a78bfa" style="animation-delay:0.7s"/>',
      '  <circle class="pv-wave-node" cx="480" cy="28" r="2.8" fill="#fbbf24" style="animation-delay:1.4s"/>',
      '  <circle class="pv-wave-node" cx="640" cy="28" r="2.6" fill="#3b82f6" style="animation-delay:2.1s"/>',
      '</svg>'
    ].join('\n');
  }

  /**
   * Electromagnetic field rings graphic
   */
  function emField(options) {
    ensureStyles();
    var opts = normalizeOpts(options);
    var size = Number(opts.size) > 0 ? Number(opts.size) : 140;
    var label = opts.label || 'Electromagnetic field rings';
    var cls = 'pv-svg pv-em' + (opts.className ? ' ' + opts.className : '');

    var gE = nextId('em-e');
    var gB = nextId('em-b');
    var gCore = nextId('em-core');
    var glow = nextId('em-glow');

    return [
      '<svg class="' + escapeAttr(cls) + '" width="' + size + '" height="' + size + '" viewBox="0 0 160 160"',
      ' xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + escapeAttr(label) + '">',
      '  <defs>',
      '    <radialGradient id="' + gCore + '" cx="40%" cy="35%" r="65%">',
      '      <stop offset="0%" stop-color="#e0f2fe"/>',
      '      <stop offset="45%" stop-color="#22d3ee"/>',
      '      <stop offset="100%" stop-color="#2563eb"/>',
      '    </radialGradient>',
      '    <linearGradient id="' + gE + '" x1="0%" y1="0%" x2="100%" y2="100%">',
      '      <stop offset="0%" stop-color="#22d3ee"/>',
      '      <stop offset="100%" stop-color="#3b82f6"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gB + '" x1="0%" y1="100%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#a78bfa"/>',
      '      <stop offset="50%" stop-color="#7c3aed"/>',
      '      <stop offset="100%" stop-color="#f59e0b"/>',
      '    </linearGradient>',
      '    <filter id="' + glow + '" x="-35%" y="-35%" width="170%" height="170%">',
      '      <feGaussianBlur stdDeviation="2" result="blur"/>',
      '      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>',
      '    </filter>',
      '  </defs>',

      // Pulsing electric field wavefronts
      '  <circle class="pv-em-pulse-1" cx="80" cy="80" r="64" fill="none" stroke="url(#' + gE + ')" stroke-width="1.6"/>',
      '  <circle class="pv-em-pulse-2" cx="80" cy="80" r="64" fill="none" stroke="url(#' + gE + ')" stroke-width="1.4"/>',
      '  <circle class="pv-em-pulse-3" cx="80" cy="80" r="64" fill="none" stroke="url(#' + gB + ')" stroke-width="1.2"/>',

      // Magnetic dipole lobes (left & right figure-8 loops)
      '  <g fill="none" stroke="url(#' + gB + ')" stroke-linecap="round" opacity="0.9">',
      '    <path class="pv-em-dipole-flow" d="M80,80 C52,32 16,44 16,80 C16,116 52,128 80,80 Z" stroke-width="1.7" stroke-dasharray="10 6"/>',
      '    <path class="pv-em-dipole-flow-rev" d="M80,80 C108,32 144,44 144,80 C144,116 108,128 80,80 Z" stroke-width="1.7" stroke-dasharray="10 6"/>',
      '    <path d="M80,80 C62,52 38,58 38,80 C38,102 62,108 80,80 Z" stroke-width="1.2" stroke-opacity="0.6"/>',
      '    <path d="M80,80 C98,52 122,58 122,80 C122,102 98,108 80,80 Z" stroke-width="1.2" stroke-opacity="0.6"/>',
      '  </g>',

      // Rotating field compass ticks
      '  <g class="pv-em-spin" stroke="url(#' + gE + ')" stroke-width="1.3" stroke-linecap="round" opacity="0.55">',
      '    <line x1="80" y1="10" x2="80" y2="18"/>',
      '    <line x1="80" y1="142" x2="80" y2="150"/>',
      '    <line x1="10" y1="80" x2="18" y2="80"/>',
      '    <line x1="142" y1="80" x2="150" y2="80"/>',
      '  </g>',

      // Dipole source core
      '  <circle cx="80" cy="80" r="14" fill="url(#' + gCore + ')" filter="url(#' + glow + ')"/>',
      '  <path d="M75.5,80 L84.5,80 M80,75.5 L80,84.5" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>',
      '</svg>'
    ].join('\n');
  }

  /**
   * Optics prism rainbow splitter icon
   */
  function prism(options) {
    ensureStyles();
    var opts = normalizeOpts(options);
    var size = Number(opts.size) > 0 ? Number(opts.size) : 120;
    var label = opts.label || 'Optics prism rainbow splitter';
    var cls = 'pv-svg pv-prism' + (opts.className ? ' ' + opts.className : '');

    var gGlass = nextId('prism-glass');
    var gEdge = nextId('prism-edge');
    var gBeam = nextId('prism-beam');
    var glow = nextId('prism-glow');

    return [
      '<svg class="' + escapeAttr(cls) + '" width="' + size + '" height="' + Math.round(size * 0.78) + '" viewBox="0 0 180 140"',
      ' xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + escapeAttr(label) + '">',
      '  <defs>',
      '    <linearGradient id="' + gGlass + '" x1="20%" y1="0%" x2="85%" y2="100%">',
      '      <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.34"/>',
      '      <stop offset="50%" stop-color="#7c3aed" stop-opacity="0.16"/>',
      '      <stop offset="100%" stop-color="#22d3ee" stop-opacity="0.28"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gEdge + '" x1="0%" y1="0%" x2="100%" y2="100%">',
      '      <stop offset="0%" stop-color="#22d3ee"/>',
      '      <stop offset="52%" stop-color="#e2e8f0"/>',
      '      <stop offset="100%" stop-color="#a78bfa"/>',
      '    </linearGradient>',
      '    <linearGradient id="' + gBeam + '" x1="0%" y1="0%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.2"/>',
      '      <stop offset="65%" stop-color="#e0f2fe" stop-opacity="0.92"/>',
      '      <stop offset="100%" stop-color="#ffffff" stop-opacity="1"/>',
      '    </linearGradient>',
      '    <filter id="' + glow + '" x="-25%" y="-25%" width="150%" height="150%">',
      '      <feGaussianBlur stdDeviation="1.8" result="blur"/>',
      '      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>',
      '    </filter>',
      '  </defs>',

      // Incident white/cyan light ray
      '  <line class="pv-prism-beam" x1="8" y1="84" x2="66" y2="68" stroke="url(#' + gBeam + ')" stroke-width="3.6" stroke-linecap="round" filter="url(#' + glow + ')"/>',
      '  <line x1="8" y1="84" x2="66" y2="68" stroke="#93c5fd" stroke-width="1" stroke-opacity="0.7" stroke-linecap="round"/>',

      // Internal dispersed fan
      '  <polygon points="66,68 112,64 118,86" fill="#ffffff" fill-opacity="0.18"/>',
      '  <line x1="66" y1="68" x2="112" y2="64" stroke="#ef4444" stroke-width="1.3" stroke-opacity="0.7"/>',
      '  <line x1="66" y1="68" x2="115" y2="75" stroke="#22c55e" stroke-width="1.3" stroke-opacity="0.7"/>',
      '  <line x1="66" y1="68" x2="118" y2="86" stroke="#8b5cf6" stroke-width="1.3" stroke-opacity="0.7"/>',

      // Outgoing rainbow spectrum
      '  <g class="pv-prism-beam" stroke-width="2.6" stroke-linecap="round" filter="url(#' + glow + ')">',
      '    <line class="pv-prism-ray" x1="112" y1="64" x2="174" y2="44" stroke="#ef4444"/>',
      '    <line class="pv-prism-ray" x1="113" y1="68" x2="174" y2="56" stroke="#f97316"/>',
      '    <line class="pv-prism-ray" x1="114" y1="71" x2="174" y2="68" stroke="#fbbf24"/>',
      '    <line class="pv-prism-ray" x1="115" y1="75" x2="174" y2="80" stroke="#22c55e"/>',
      '    <line class="pv-prism-ray" x1="116" y1="79" x2="174" y2="92" stroke="#06b6d4"/>',
      '    <line class="pv-prism-ray" x1="117" y1="83" x2="174" y2="104" stroke="#3b82f6"/>',
      '    <line class="pv-prism-ray" x1="118" y1="86" x2="174" y2="116" stroke="#a855f7"/>',
      '  </g>',

      // Glass equilateral prism
      '  <polygon points="90,18 42,112 138,112" fill="url(#' + gGlass + ')" stroke="url(#' + gEdge + ')" stroke-width="2.4" stroke-linejoin="round"/>',
      '  <polygon points="90,26 52,107 128,107" fill="none" stroke="#ffffff" stroke-opacity="0.24" stroke-width="0.9" stroke-linejoin="round"/>',
      '  <line x1="90" y1="18" x2="72" y2="112" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.2"/>',
      '  <circle cx="90" cy="18" r="2.2" fill="#e0f2fe" fill-opacity="0.9"/>',
      '</svg>'
    ].join('\n');
  }

  /**
   * Gracefully mount a physics visual accent into a target DOM node or CSS selector.
   * Never throws and never blocks pointer events.
   */
  function mount(targetOrSelector, options) {
    if (typeof document === 'undefined') return null;
    ensureStyles();

    var opts = normalizeOpts(options);
    var el = null;

    if (targetOrSelector && typeof targetOrSelector === 'object' && targetOrSelector.nodeType === 1) {
      el = targetOrSelector;
    } else if (typeof targetOrSelector === 'string' && targetOrSelector.trim()) {
      try {
        el = document.querySelector(targetOrSelector);
      } catch (e) {
        return null;
      }
    } else {
      el = document.querySelector('[data-physics-visual]') ||
           document.querySelector('.hero') ||
           null;
    }

    if (!el) return null;

    var type = opts.type || el.getAttribute('data-physics-visual') || 'atom';
    var position = opts.position || 'append';
    var mountKey = type + ':' + position;

    // Avoid duplicate mounting if called repeatedly on the same container
    if (el.getAttribute('data-pv-mounted') === mountKey && !opts.force) {
      return el.querySelector('.pv-mount');
    }

    var markup = '';
    if (type === 'wave' || type === 'waveDivider') {
      markup = waveDivider(opts);
    } else if (type === 'em' || type === 'emField') {
      markup = emField(opts);
    } else if (type === 'prism') {
      markup = prism(opts);
    } else {
      type = 'atom';
      markup = atom(opts);
    }

    var wrapper = document.createElement('div');
    wrapper.className = 'pv-mount pv-mount-' + type + (opts.wrapperClass ? ' ' + opts.wrapperClass : '');
    wrapper.setAttribute('aria-hidden', 'true');
    wrapper.style.pointerEvents = 'none';
    wrapper.innerHTML = markup;

    try {
      if (position === 'prepend') {
        el.insertBefore(wrapper, el.firstChild);
      } else if (position === 'before' && el.parentNode) {
        el.parentNode.insertBefore(wrapper, el);
      } else if (position === 'after' && el.parentNode) {
        el.parentNode.insertBefore(wrapper, el.nextSibling);
      } else {
        el.appendChild(wrapper);
      }
      el.setAttribute('data-pv-mounted', mountKey);
    } catch (e) {
      return null;
    }

    return wrapper;
  }

  global.PhysicsVisuals = {
    VERSION: '1.0.0',
    atom: atom,
    waveDivider: waveDivider,
    emField: emField,
    prism: prism,
    mount: mount,
    ensureStyles: ensureStyles
  };
})(typeof window !== 'undefined' ? window : this);
