/* PhysicsFX — Zero-dependency interactive physics graphics engine.
 * Exported as window.PhysicsFX (classic script, GitHub Pages compatible).
 *
 * Features:
 *  1. Full-viewport particle constellation + orbital/dipole field-line canvas
 *     with smooth cursor gravity/repulsion.
 *  2. Click/tap energy ripple burst on a non-blocking high-z overlay canvas.
 *  3. window.PhysicsFX.burst(x, y, opts) celebration sparks & prism confetti.
 *  4. Smooth 3D perspective tilt + glowing spotlight hover on cards
 *     (.card, .q-card, .pyq-card, .topic-card).
 *  5. Toggleable intensity ('subtle' | 'vivid' | 'off') persisted in
 *     localStorage, respecting prefers-reduced-motion.
 *  6. Idempotent auto-init on DOMContentLoaded.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'physics_fx_mode';
  var VALID_MODES = ['subtle', 'vivid', 'off'];
  var CARD_SELECTOR = '.card, .q-card, .pyq-card, .topic-card';
  var MAX_DPR = 2;
  var TWO_PI = Math.PI * 2;

  var PALETTES = {
    dark: {
      node: [
        '56, 189, 248',   // electric cyan
        '167, 139, 250',  // plasma violet
        '251, 191, 36',   // solar amber
        '52, 211, 153',   // quantum emerald
      ],
      line: '96, 165, 250',
      orbit: '139, 92, 246',
      orbitAlt: '56, 189, 248',
      field: '125, 211, 252',
      cursor: '56, 189, 248',
      ripple: '56, 189, 248',
      rippleAlt: '167, 139, 250',
      burst: ['#38bdf8', '#a78bfa', '#fbbf24', '#34d399', '#f472b6', '#e0f2fe'],
      spotlight: 'rgba(56, 189, 248, 0.16)',
      spotlightBorder: 'rgba(125, 211, 252, 0.35)',
    },
    light: {
      node: [
        '37, 99, 235',    // deep electric blue
        '124, 58, 237',   // plasma indigo-violet
        '217, 119, 6',    // warm solar amber
        '14, 165, 233',   // cyan
      ],
      line: '37, 99, 235',
      orbit: '124, 58, 237',
      orbitAlt: '14, 165, 233',
      field: '59, 130, 246',
      cursor: '37, 99, 235',
      ripple: '37, 99, 235',
      rippleAlt: '124, 58, 237',
      burst: ['#2563eb', '#7c3aed', '#f59e0b', '#10b981', '#ec4899', '#0ea5e9'],
      spotlight: 'rgba(37, 99, 235, 0.10)',
      spotlightBorder: 'rgba(99, 102, 241, 0.28)',
    },
  };

  var INTENSITY = {
    subtle: {
      areaPerNode: 26000,
      minNodes: 26,
      maxNodes: 48,
      connectDist: 145,
      nodeAlpha: 0.42,
      lineAlpha: 0.14,
      orbitAlpha: 0.085,
      fieldAlpha: 0.055,
      cursorRadius: 185,
      cursorForce: 0.055,
      speed: 0.28,
      tiltDeg: 4.2,
      glowOpacity: 0.85,
      rippleScale: 0.85,
      label: 'FX: Subtle',
      shortLabel: 'Subtle',
      icon: '✦',
    },
    vivid: {
      areaPerNode: 15500,
      minNodes: 42,
      maxNodes: 82,
      connectDist: 175,
      nodeAlpha: 0.72,
      lineAlpha: 0.24,
      orbitAlpha: 0.16,
      fieldAlpha: 0.10,
      cursorRadius: 235,
      cursorForce: 0.11,
      speed: 0.42,
      tiltDeg: 7.2,
      glowOpacity: 1,
      rippleScale: 1.15,
      label: 'FX: Vivid',
      shortLabel: 'Vivid',
      icon: '⚡',
    },
    off: {
      areaPerNode: 999999,
      minNodes: 0,
      maxNodes: 0,
      connectDist: 0,
      nodeAlpha: 0,
      lineAlpha: 0,
      orbitAlpha: 0,
      fieldAlpha: 0,
      cursorRadius: 0,
      cursorForce: 0,
      speed: 0,
      tiltDeg: 0,
      glowOpacity: 0,
      rippleScale: 0,
      label: 'FX: Off',
      shortLabel: 'Off',
      icon: '○',
    },
  };

  // --- Safe storage & motion helpers ---
  function readStoredMode() {
    try {
      var saved = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_MODES.indexOf(saved) !== -1) return saved;
    } catch (_) {
      // Ignore private-browsing / storage access errors
    }
    return null;
  }

  function writeStoredMode(val) {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, val);
    } catch (_) {
      // Ignore private-browsing / quota errors
    }
  }

  function prefersReducedMotion() {
    try {
      return !!(
        global.matchMedia &&
        global.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (_) {
      return false;
    }
  }

  function isDarkTheme() {
    try {
      var root = document.documentElement;
      var attr = root && root.getAttribute('data-theme');
      if (attr === 'dark') return true;
      if (attr === 'light') return false;
      return !!(
        global.matchMedia &&
        global.matchMedia('(prefers-color-scheme: dark)').matches
      );
    } catch (_) {
      return false;
    }
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  // --- Internal Engine State ---
  var state = {
    initialized: false,
    mode: 'subtle',
    lastActiveMode: 'subtle',
    dark: false,
    width: 0,
    height: 0,
    dpr: 1,

    bgCanvas: null,
    bgCtx: null,
    ownedBgCanvas: false,

    ovCanvas: null,
    ovCtx: null,
    styleEl: null,

    nodes: [],
    orbits: [],
    ripples: [],
    sparks: [],
    confetti: [],
    pulses: [],

    bgRaf: 0,
    ovRaf: 0,
    bgLastTime: 0,
    ovLastTime: 0,
    phase: 0,

    pointer: {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      active: false,
      repel: false,
      repelTimer: 0,
    },

    activeCard: null,
    boundToggleBtns: [],
    themeObserver: null,
    darkMq: null,
    motionMq: null,
    resizeTimer: 0,
    onResize: null,
    onPointerMove: null,
    onPointerLeave: null,
    onPointerDown: null,
    onClick: null,
    onVisibility: null,
    onKeyDown: null,
    onKeyUp: null,
    onCardOver: null,
    onCardMove: null,
    onCardLeave: null,
    onDarkChange: null,
    onMotionChange: null,
  };

  function palette() {
    return state.dark ? PALETTES.dark : PALETTES.light;
  }

  function cfg() {
    return INTENSITY[state.mode] || INTENSITY.subtle;
  }

  // --- Minimal fallback CSS for spotlight & canvas layering ---
  function injectStyles() {
    if (document.getElementById('physics-fx-styles')) {
      state.styleEl = document.getElementById('physics-fx-styles');
      return;
    }
    var style = document.createElement('style');
    style.id = 'physics-fx-styles';
    style.textContent = [
      '#physics-fx-canvas, #physics-fx-overlay {',
      '  position: fixed;',
      '  inset: 0;',
      '  width: 100%;',
      '  height: 100%;',
      '  pointer-events: none;',
      '  display: block;',
      '}',
      '#physics-fx-canvas { z-index: 0; }',
      '#physics-fx-overlay { z-index: 9999; }',
      'html[data-fx="off"] #physics-fx-canvas,',
      'html[data-fx="off"] #physics-fx-overlay { display: none; }',
      'body { position: relative; }',
      '.fx-tilt-card {',
      '  position: relative;',
      '  transform-style: preserve-3d;',
      '  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease;',
      '  will-change: transform;',
      '}',
      '.fx-tilt-card::before {',
      '  content: "";',
      '  position: absolute;',
      '  inset: 0;',
      '  border-radius: inherit;',
      '  pointer-events: none;',
      '  opacity: var(--fx-glow-opacity, 0);',
      '  transition: opacity 0.28s ease;',
      '  background: radial-gradient(360px circle at var(--fx-mx, 50%) var(--fx-my, 50%), var(--fx-spot-color, rgba(56, 189, 248, 0.14)), transparent 65%);',
      '  z-index: 1;',
      '}',
      '.fx-tilt-active { transition: transform 0.06s linear; }',
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
    state.styleEl = style;
  }

  function ensureCanvases() {
    var existing = document.getElementById('physics-fx-canvas');
    if (existing && existing.tagName === 'CANVAS') {
      state.bgCanvas = existing;
      state.ownedBgCanvas = false;
    } else {
      var bg = document.createElement('canvas');
      bg.id = 'physics-fx-canvas';
      bg.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(bg, document.body.firstChild);
      state.bgCanvas = bg;
      state.ownedBgCanvas = true;
    }
    state.bgCanvas.style.pointerEvents = 'none';
    state.bgCtx = state.bgCanvas.getContext ? state.bgCanvas.getContext('2d') : null;

    var ov = document.getElementById('physics-fx-overlay');
    if (!ov || ov.tagName !== 'CANVAS') {
      ov = document.createElement('canvas');
      ov.id = 'physics-fx-overlay';
      ov.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ov);
    }
    ov.style.pointerEvents = 'none';
    state.ovCanvas = ov;
    state.ovCtx = ov.getContext ? ov.getContext('2d') : null;
  }

  function resize() {
    var w = global.innerWidth || document.documentElement.clientWidth || 1024;
    var h = global.innerHeight || document.documentElement.clientHeight || 768;
    var dpr = clamp(global.devicePixelRatio || 1, 1, MAX_DPR);

    state.width = w;
    state.height = h;
    state.dpr = dpr;

    if (state.bgCanvas && state.bgCtx) {
      state.bgCanvas.width = Math.round(w * dpr);
      state.bgCanvas.height = Math.round(h * dpr);
      state.bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (state.ovCanvas && state.ovCtx) {
      state.ovCanvas.width = Math.round(w * dpr);
      state.ovCanvas.height = Math.round(h * dpr);
      state.ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    syncNodeCount();
    seedOrbits();
  }

  function createNode() {
    var c = cfg();
    var p = palette();
    var angle = Math.random() * TWO_PI;
    var speed = rand(0.25, 1) * (c.speed || 0.28);
    var charge = Math.random() < 0.5 ? 1 : -1;
    var colorIdx = Math.floor(Math.random() * p.node.length);
    return {
      x: Math.random() * state.width,
      y: Math.random() * state.height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      baseSpeed: speed,
      r: rand(1.3, 2.9),
      phase: Math.random() * TWO_PI,
      pulseSpeed: rand(0.8, 1.9),
      charge: charge,
      colorIdx: colorIdx,
    };
  }

  function syncNodeCount() {
    if (state.mode === 'off') {
      state.nodes = [];
      return;
    }
    var c = cfg();
    var area = Math.max(1, state.width * state.height);
    var target = clamp(Math.round(area / c.areaPerNode), c.minNodes, c.maxNodes);
    while (state.nodes.length < target) {
      state.nodes.push(createNode());
    }
    if (state.nodes.length > target) {
      state.nodes.length = target;
    }
  }

  function seedOrbits() {
    var minDim = Math.min(state.width, state.height);
    var cx = state.width * 0.5;
    var cy = state.height * 0.44;
    state.orbits = [
      {
        cx: cx,
        cy: cy,
        rx: minDim * 0.46,
        ry: minDim * 0.17,
        rot: -0.34,
        speed: 0.00018,
        dir: 1,
        electrons: 2,
        alt: false,
      },
      {
        cx: cx,
        cy: cy,
        rx: minDim * 0.54,
        ry: minDim * 0.21,
        rot: 0.42,
        speed: 0.00013,
        dir: -1,
        electrons: 2,
        alt: true,
      },
      {
        cx: state.width * 0.84,
        cy: state.height * 0.18,
        rx: minDim * 0.22,
        ry: minDim * 0.085,
        rot: 0.22,
        speed: 0.00026,
        dir: 1,
        electrons: 1,
        alt: true,
      },
      {
        cx: state.width * 0.14,
        cy: state.height * 0.78,
        rx: minDim * 0.24,
        ry: minDim * 0.09,
        rot: -0.48,
        speed: 0.00021,
        dir: -1,
        electrons: 1,
        alt: false,
      },
    ];
  }

  // --- Background Render Loop ---
  function drawBackground(dt) {
    var ctx = state.bgCtx;
    if (!ctx) return;

    var w = state.width;
    var h = state.height;
    var c = cfg();
    var p = palette();

    ctx.clearRect(0, 0, w, h);
    if (state.mode === 'off') return;

    var dtScale = dt / 16.6667;
    state.phase += dt * 0.001;

    // 1. Subtle dipole / wave field lines drifting softly in background
    ctx.save();
    ctx.lineWidth = 1;
    var fieldCount = state.mode === 'vivid' ? 5 : 3;
    for (var f = 0; f < fieldCount; f++) {
      var frac = (f + 1) / (fieldCount + 1);
      var baseY = h * (0.14 + frac * 0.72);
      var amp = (state.mode === 'vivid' ? 30 : 20) + f * 6;
      var freq = 0.0032 + f * 0.00055;
      var shift = state.phase * (0.32 + f * 0.07) * (f % 2 === 0 ? 1 : -1);
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(' + p.field + ', ' + (c.fieldAlpha * (0.65 + 0.35 * Math.sin(state.phase * 0.5 + f))) + ')';
      var step = Math.max(24, Math.floor(w / 28));
      for (var x = 0; x <= w + step; x += step) {
        var y = baseY + Math.sin(x * freq + shift) * amp + Math.cos(x * freq * 0.45 - shift * 0.6) * (amp * 0.35);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 2. Orbital rings & orbiting quantum electrons
    for (var oi = 0; oi < state.orbits.length; oi++) {
      var orb = state.orbits[oi];
      if (orb.rx < 20) continue;
      ctx.save();
      ctx.translate(orb.cx, orb.cy);
      ctx.rotate(orb.rot + Math.sin(state.phase * 0.12 + oi) * 0.04);

      ctx.beginPath();
      ctx.ellipse(0, 0, orb.rx, orb.ry, 0, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(' + (orb.alt ? p.orbitAlt : p.orbit) + ', ' + c.orbitAlpha + ')';
      ctx.lineWidth = state.mode === 'vivid' ? 1.2 : 0.9;
      ctx.setLineDash(oi % 2 === 0 ? [] : [5, 7]);
      ctx.stroke();
      ctx.setLineDash([]);

      for (var e = 0; e < orb.electrons; e++) {
        var theta = state.phase * (orb.speed * 1000) * orb.dir + (e * TWO_PI) / orb.electrons + oi * 1.1;
        var ex = Math.cos(theta) * orb.rx;
        var ey = Math.sin(theta) * orb.ry;
        var eColor = orb.alt ? p.orbitAlt : p.orbit;

        var eGlow = ctx.createRadialGradient(ex, ey, 0, ex, ey, state.mode === 'vivid' ? 12 : 8);
        eGlow.addColorStop(0, 'rgba(' + eColor + ', ' + (c.nodeAlpha * 0.9) + ')');
        eGlow.addColorStop(1, 'rgba(' + eColor + ', 0)');
        ctx.fillStyle = eGlow;
        ctx.beginPath();
        ctx.arc(ex, ey, state.mode === 'vivid' ? 12 : 8, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = 'rgba(' + eColor + ', ' + Math.min(1, c.nodeAlpha + 0.25) + ')';
        ctx.beginPath();
        ctx.arc(ex, ey, state.mode === 'vivid' ? 2.4 : 1.8, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Cursor gravity / repulsion aura
    var ptr = state.pointer;
    if (ptr.repelTimer > 0) {
      ptr.repelTimer = Math.max(0, ptr.repelTimer - dt);
    }
    var isRepelling = ptr.repel || ptr.repelTimer > 0;
    var rCur = c.cursorRadius;
    var rCurSq = rCur * rCur;

    if (ptr.active && rCur > 0) {
      var auraColor = isRepelling ? p.rippleAlt : p.cursor;
      var aura = ctx.createRadialGradient(ptr.x, ptr.y, 0, ptr.x, ptr.y, rCur * 0.92);
      aura.addColorStop(0, 'rgba(' + auraColor + ', ' + (state.mode === 'vivid' ? 0.14 : 0.08) + ')');
      aura.addColorStop(0.55, 'rgba(' + auraColor + ', ' + (state.mode === 'vivid' ? 0.04 : 0.02) + ')');
      aura.addColorStop(1, 'rgba(' + auraColor + ', 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(ptr.x, ptr.y, rCur * 0.92, 0, TWO_PI);
      ctx.fill();
    }

    // 4. Update particles with smooth drift & cursor physics
    var nodes = state.nodes;
    var n = nodes.length;
    var margin = 48;

    for (var i = 0; i < n; i++) {
      var nd = nodes[i];

      if (ptr.active && rCurSq > 0) {
        var dxp = ptr.x - nd.x;
        var dyp = ptr.y - nd.y;
        var distSqP = dxp * dxp + dyp * dyp;
        if (distSqP > 4 && distSqP < rCurSq) {
          var distP = Math.sqrt(distSqP);
          var falloff = 1 - distP / rCur;
          var force = falloff * c.cursorForce * (isRepelling ? -2.2 : 1) * dtScale;
          var nx = dxp / distP;
          var ny = dyp / distP;
          nd.vx += nx * force;
          nd.vy += ny * force;

          // Subtle tangential swirl so nodes orbit gracefully around cursor
          if (!isRepelling && distP < rCur * 0.6) {
            nd.vx += -ny * force * 0.35 * nd.charge;
            nd.vy += nx * force * 0.35 * nd.charge;
          }
        }
      }

      // Gentle damping back toward natural base speed
      var curSpeedSq = nd.vx * nd.vx + nd.vy * nd.vy;
      var maxSpeed = c.speed * 4.2;
      if (curSpeedSq > maxSpeed * maxSpeed) {
        var s = maxSpeed / Math.sqrt(curSpeedSq);
        nd.vx *= s;
        nd.vy *= s;
      } else if (curSpeedSq > (nd.baseSpeed * 1.4) * (nd.baseSpeed * 1.4)) {
        nd.vx *= Math.pow(0.985, dtScale);
        nd.vy *= Math.pow(0.985, dtScale);
      }

      nd.x += nd.vx * dtScale;
      nd.y += nd.vy * dtScale;

      if (nd.x < -margin) nd.x = w + margin;
      else if (nd.x > w + margin) nd.x = -margin;
      if (nd.y < -margin) nd.y = h + margin;
      else if (nd.y > h + margin) nd.y = -margin;
    }

    // 5. Constellation field links (squared-distance fast check)
    var maxDist = c.connectDist;
    var maxDistSq = maxDist * maxDist;
    ctx.lineWidth = state.mode === 'vivid' ? 1.05 : 0.85;

    for (var a = 0; a < n; a++) {
      var na = nodes[a];
      for (var b = a + 1; b < n; b++) {
        var nb = nodes[b];
        var dx = na.x - nb.x;
        var dy = na.y - nb.y;
        var dSq = dx * dx + dy * dy;
        if (dSq < maxDistSq) {
          var alpha = (1 - Math.sqrt(dSq) / maxDist) * c.lineAlpha;
          if (alpha > 0.008) {
            ctx.beginPath();
            ctx.moveTo(na.x, na.y);
            ctx.lineTo(nb.x, nb.y);
            ctx.strokeStyle = 'rgba(' + p.line + ', ' + alpha.toFixed(3) + ')';
            ctx.stroke();
          }
        }
      }

      // Cursor luminous tethers
      if (ptr.active && rCurSq > 0) {
        var dcx = ptr.x - na.x;
        var dcy = ptr.y - na.y;
        var dcSq = dcx * dcx + dcy * dcy;
        if (dcSq < rCurSq) {
          var dcAlpha = (1 - Math.sqrt(dcSq) / rCur) * (c.lineAlpha * 1.9);
          ctx.beginPath();
          ctx.moveTo(na.x, na.y);
          ctx.lineTo(ptr.x, ptr.y);
          ctx.strokeStyle = 'rgba(' + (isRepelling ? p.rippleAlt : p.cursor) + ', ' + dcAlpha.toFixed(3) + ')';
          ctx.stroke();
        }
      }
    }

    // 6. Glowing charged particle nodes
    for (var k = 0; k < n; k++) {
      var node = nodes[k];
      var pulse = 0.8 + 0.2 * Math.sin(state.phase * node.pulseSpeed + node.phase);
      var col = p.node[node.colorIdx % p.node.length];
      var radius = node.r * pulse;

      // Soft outer halo
      var haloR = radius * (state.mode === 'vivid' ? 4.4 : 3.2);
      var grad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, haloR);
      grad.addColorStop(0, 'rgba(' + col + ', ' + (c.nodeAlpha * 0.52).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(' + col + ', 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(node.x, node.y, haloR, 0, TWO_PI);
      ctx.fill();

      // Core dot
      ctx.fillStyle = 'rgba(' + col + ', ' + Math.min(1, c.nodeAlpha * 1.25).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, TWO_PI);
      ctx.fill();
    }
  }

  function bgLoop(now) {
    if (state.mode === 'off' || document.hidden) {
      state.bgRaf = 0;
      return;
    }
    if (!state.bgLastTime) state.bgLastTime = now;
    var dt = clamp(now - state.bgLastTime, 4, 50);
    state.bgLastTime = now;

    drawBackground(dt);
    state.bgRaf = global.requestAnimationFrame(bgLoop);
  }

  function startBgLoop() {
    if (state.mode === 'off' || document.hidden || !state.bgCtx) return;
    if (!state.bgRaf) {
      state.bgLastTime = 0;
      state.bgRaf = global.requestAnimationFrame(bgLoop);
    }
  }

  function stopBgLoop(clear) {
    if (state.bgRaf) {
      global.cancelAnimationFrame(state.bgRaf);
      state.bgRaf = 0;
    }
    if (clear && state.bgCtx) {
      state.bgCtx.clearRect(0, 0, state.width, state.height);
    }
  }

  // --- Overlay Effects Loop (ripples, sparks, confetti, pulses) ---
  function hasOverlayWork() {
    return (
      state.ripples.length > 0 ||
      state.sparks.length > 0 ||
      state.confetti.length > 0 ||
      state.pulses.length > 0
    );
  }

  function drawOverlay(dt) {
    var ctx = state.ovCtx;
    if (!ctx) return;

    ctx.clearRect(0, 0, state.width, state.height);
    if (state.mode === 'off') return;

    var dtSec = dt / 1000;
    var dtScale = dt / 16.6667;

    // 1. Expanding wave ripples
    for (var i = state.ripples.length - 1; i >= 0; i--) {
      var rp = state.ripples[i];
      rp.age += dtSec;
      var t = rp.age / rp.life;
      if (t >= 1) {
        state.ripples.splice(i, 1);
        continue;
      }
      var eased = 1 - Math.pow(1 - t, 3);
      var r = rp.rStart + (rp.rEnd - rp.rStart) * eased;
      var alpha = (1 - t) * rp.alpha;

      ctx.save();
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, r, 0, TWO_PI);
      ctx.strokeStyle = 'rgba(' + rp.color + ', ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.6, rp.lineWidth * (1 - t * 0.72));
      ctx.stroke();

      if (rp.glow && t < 0.55) {
        var fillAlpha = (1 - t / 0.55) * 0.14;
        var rg = ctx.createRadialGradient(rp.x, rp.y, r * 0.6, rp.x, rp.y, r);
        rg.addColorStop(0, 'rgba(' + rp.color + ', 0)');
        rg.addColorStop(1, 'rgba(' + rp.color + ', ' + fillAlpha.toFixed(3) + ')');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, r, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Celebration shockwave pulses
    for (var pi = state.pulses.length - 1; pi >= 0; pi--) {
      var pl = state.pulses[pi];
      pl.age += dtSec;
      var pt = pl.age / pl.life;
      if (pt >= 1) {
        state.pulses.splice(pi, 1);
        continue;
      }
      var pe = 1 - Math.pow(1 - pt, 2.5);
      var pr = pl.rEnd * pe;
      var pa = (1 - pt) * 0.65;
      ctx.save();
      ctx.beginPath();
      ctx.arc(pl.x, pl.y, pr, 0, TWO_PI);
      ctx.strokeStyle = pl.color;
      ctx.globalAlpha = pa;
      ctx.lineWidth = Math.max(0.8, 3.2 * (1 - pt));
      ctx.stroke();
      ctx.restore();
    }

    // 3. Velocity-aligned glowing sparks
    for (var si = state.sparks.length - 1; si >= 0; si--) {
      var sp = state.sparks[si];
      sp.age += dtSec;
      if (sp.age >= sp.life) {
        state.sparks.splice(si, 1);
        continue;
      }
      var st = sp.age / sp.life;
      sp.vx *= Math.pow(sp.drag, dtScale);
      sp.vy = sp.vy * Math.pow(sp.drag, dtScale) + sp.gravity * dtSec;
      sp.prevX = sp.x;
      sp.prevY = sp.y;
      sp.x += sp.vx * dtSec;
      sp.y += sp.vy * dtSec;

      var sAlpha = (1 - st * st) * sp.alpha;
      ctx.save();
      ctx.globalAlpha = sAlpha;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = sp.size * (1 - st * 0.45);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.prevX, sp.prevY);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = sAlpha * 0.85;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * 0.42, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    // 4. 3D-tumbling prism confetti shards
    for (var ci = state.confetti.length - 1; ci >= 0; ci--) {
      var cf = state.confetti[ci];
      cf.age += dtSec;
      if (cf.age >= cf.life) {
        state.confetti.splice(ci, 1);
        continue;
      }
      var ct = cf.age / cf.life;
      cf.vx *= Math.pow(cf.drag, dtScale);
      cf.vy = cf.vy * Math.pow(cf.drag, dtScale) + cf.gravity * dtSec;
      cf.x += cf.vx * dtSec + Math.sin(cf.age * cf.wobble + cf.phase) * 28 * dtSec;
      cf.y += cf.vy * dtSec;
      cf.rot += cf.rotSpeed * dtSec;
      cf.flip += cf.flipSpeed * dtSec;

      var cAlpha = ct > 0.72 ? (1 - (ct - 0.72) / 0.28) : 1;
      var scaleX = Math.cos(cf.flip);

      ctx.save();
      ctx.translate(cf.x, cf.y);
      ctx.rotate(cf.rot);
      ctx.scale(scaleX, 1);
      ctx.globalAlpha = cAlpha * 0.95;
      ctx.fillStyle = cf.color;

      if (cf.shape === 'rect') {
        ctx.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
      } else if (cf.shape === 'tri') {
        ctx.beginPath();
        ctx.moveTo(0, -cf.h * 0.65);
        ctx.lineTo(cf.w * 0.6, cf.h * 0.5);
        ctx.lineTo(-cf.w * 0.6, cf.h * 0.5);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, cf.w * 0.42, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function ovLoop(now) {
    if (state.mode === 'off' || !hasOverlayWork()) {
      state.ovRaf = 0;
      if (state.ovCtx) state.ovCtx.clearRect(0, 0, state.width, state.height);
      return;
    }
    if (!state.ovLastTime) state.ovLastTime = now;
    var dt = clamp(now - state.ovLastTime, 4, 50);
    state.ovLastTime = now;

    drawOverlay(dt);
    state.ovRaf = global.requestAnimationFrame(ovLoop);
  }

  function startOvLoop() {
    if (state.mode === 'off' || !state.ovCtx) return;
    if (!state.ovRaf) {
      state.ovLastTime = 0;
      state.ovRaf = global.requestAnimationFrame(ovLoop);
    }
  }

  function stopOvLoop(clear) {
    if (state.ovRaf) {
      global.cancelAnimationFrame(state.ovRaf);
      state.ovRaf = 0;
    }
    state.ripples = [];
    state.sparks = [];
    state.confetti = [];
    state.pulses = [];
    if (clear && state.ovCtx) {
      state.ovCtx.clearRect(0, 0, state.width, state.height);
    }
  }

  // --- Public Effect Emitters ---
  function ripple(x, y, options) {
    if (state.mode === 'off' || !state.ovCtx) return;
    var opts = options || {};
    var c = cfg();
    var p = palette();
    var scale = opts.scale || c.rippleScale || 1;
    var cx = typeof x === 'number' && isFinite(x) ? x : state.width * 0.5;
    var cy = typeof y === 'number' && isFinite(y) ? y : state.height * 0.5;

    // Cap backlog so rapid clicking never drops frames
    if (state.ripples.length > 24) state.ripples.splice(0, state.ripples.length - 20);

    state.ripples.push({
      x: cx,
      y: cy,
      age: 0,
      life: 0.62,
      rStart: 4,
      rEnd: 78 * scale,
      alpha: state.mode === 'vivid' ? 0.68 : 0.45,
      lineWidth: state.mode === 'vivid' ? 2.4 : 1.8,
      color: opts.color || p.ripple,
      glow: true,
    });

    state.ripples.push({
      x: cx,
      y: cy,
      age: -0.06,
      life: 0.72,
      rStart: 2,
      rEnd: 112 * scale,
      alpha: state.mode === 'vivid' ? 0.36 : 0.22,
      lineWidth: 1.2,
      color: opts.colorAlt || p.rippleAlt,
      glow: false,
    });

    // Subtle radial micro-sparks
    var sparkCount = opts.sparks != null ? opts.sparks : (state.mode === 'vivid' ? 8 : 5);
    var burstPalette = p.burst;
    for (var i = 0; i < sparkCount; i++) {
      var angle = (TWO_PI * i) / sparkCount + rand(-0.25, 0.25);
      var spd = rand(65, 165) * scale;
      state.sparks.push({
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        gravity: 90,
        drag: 0.92,
        size: rand(1.6, 2.6),
        alpha: state.mode === 'vivid' ? 0.9 : 0.68,
        color: burstPalette[i % burstPalette.length],
        age: 0,
        life: rand(0.32, 0.52),
      });
    }

    startOvLoop();
  }

  function burst(x, y, options) {
    if (state.mode === 'off' || !state.ovCtx) return;
    var opts = options || {};
    var p = palette();
    var cx = typeof x === 'number' && isFinite(x) ? x : state.width * 0.5;
    var cy = typeof y === 'number' && isFinite(y) ? y : state.height * 0.42;
    var colors = Array.isArray(opts.colors) && opts.colors.length ? opts.colors : p.burst;
    var baseCount = typeof opts.count === 'number' ? clamp(opts.count, 8, 120) : (state.mode === 'vivid' ? 52 : 34);
    var spread = typeof opts.spread === 'number' ? opts.spread : 1;

    // Trim excess if spammed
    if (state.sparks.length > 220) state.sparks.splice(0, 80);
    if (state.confetti.length > 180) state.confetti.splice(0, 60);

    // Expanding shockwave ring
    state.pulses.push({
      x: cx,
      y: cy,
      age: 0,
      life: 0.55,
      rEnd: 96 * spread,
      color: opts.color || colors[0],
    });
    state.pulses.push({
      x: cx,
      y: cy,
      age: -0.05,
      life: 0.7,
      rEnd: 138 * spread,
      color: colors[2 % colors.length],
    });

    // High-energy spark streaks
    var sparkCount = Math.round(baseCount * 0.62);
    for (var i = 0; i < sparkCount; i++) {
      var ang = Math.random() * TWO_PI;
      var spd = rand(120, 420) * spread;
      state.sparks.push({
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rand(40, 110),
        gravity: 340,
        drag: 0.94,
        size: rand(2.0, 3.6),
        alpha: 1,
        color: colors[i % colors.length],
        age: 0,
        life: rand(0.45, 0.85),
      });
    }

    // Tumbling prism confetti shards
    var shapes = ['rect', 'tri', 'circle'];
    var confettiCount = Math.round(baseCount * 0.72);
    for (var j = 0; j < confettiCount; j++) {
      var cAng = rand(-Math.PI, 0) + rand(-0.45, 0.45);
      var cSpd = rand(140, 390) * spread;
      state.confetti.push({
        x: cx + rand(-10, 10),
        y: cy + rand(-10, 10),
        vx: Math.cos(cAng) * cSpd,
        vy: Math.sin(cAng) * cSpd - rand(50, 140),
        gravity: rand(260, 420),
        drag: rand(0.955, 0.975),
        w: rand(6, 10),
        h: rand(4, 7),
        rot: rand(0, TWO_PI),
        rotSpeed: rand(-8, 8),
        flip: rand(0, TWO_PI),
        flipSpeed: rand(5, 11),
        wobble: rand(4, 8),
        phase: rand(0, TWO_PI),
        shape: shapes[j % shapes.length],
        color: colors[Math.floor(Math.random() * colors.length)],
        age: 0,
        life: rand(0.9, 1.55),
      });
    }

    startOvLoop();
  }

  function burstAt(target, options) {
    if (!target) {
      burst(undefined, undefined, options);
      return;
    }
    var el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      burst(undefined, undefined, options);
      return;
    }
    var rect = el.getBoundingClientRect();
    burst(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, options);
  }

  // --- 3D Perspective Tilt + Glowing Spotlight Hover ---
  function clearCard(card) {
    if (!card) return;
    card.classList.remove('fx-tilt-active');
    card.style.transform = '';
    card.style.setProperty('--fx-glow-opacity', '0');
  }

  function applyCardTilt(card, clientX, clientY) {
    if (state.mode === 'off') {
      clearCard(card);
      return;
    }
    var rect = card.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    var relX = clamp((clientX - rect.left) / rect.width, 0, 1);
    var relY = clamp((clientY - rect.top) / rect.height, 0, 1);

    var p = palette();
    var c = cfg();
    card.classList.add('fx-tilt-card', 'fx-tilt-active');
    card.style.setProperty('--fx-mx', (relX * 100).toFixed(1) + '%');
    card.style.setProperty('--fx-my', (relY * 100).toFixed(1) + '%');
    card.style.setProperty('--fx-spot-color', p.spotlight);
    card.style.setProperty('--fx-glow-opacity', String(c.glowOpacity));

    // Scale tilt down gently on very tall cards so formulas stay rock-steady
    var sizeFactor = clamp(320 / Math.max(rect.width, rect.height, 320), 0.22, 1);
    var maxDeg = c.tiltDeg * sizeFactor;
    var rotY = (relX - 0.5) * 2 * maxDeg;
    var rotX = (0.5 - relY) * 2 * maxDeg;

    if (rect.height < state.height * 1.15) {
      card.style.transform =
        'perspective(900px) rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg) translateZ(0)';
    } else {
      card.style.transform = '';
    }
  }

  function clearAllCards() {
    if (state.activeCard) {
      clearCard(state.activeCard);
      state.activeCard = null;
    }
    var cards = document.querySelectorAll('.fx-tilt-card');
    for (var i = 0; i < cards.length; i++) {
      clearCard(cards[i]);
    }
  }

  // --- Mode Management & HUD Sync ---
  function syncToggleButtons() {
    var c = cfg();
    var buttons = document.querySelectorAll('#fx-toggle, [data-fx-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      btn.setAttribute('data-fx-mode', state.mode);
      btn.setAttribute('aria-pressed', state.mode !== 'off' ? 'true' : 'false');
      btn.setAttribute('title', c.label + ' — click to cycle (Subtle → Vivid → Off)');

      // Preserve button text structure cleanly if it has a .fx-label child
      var labelEl = btn.querySelector('.fx-label');
      if (labelEl) {
        labelEl.textContent = c.shortLabel;
      } else {
        btn.textContent = c.icon + ' ' + c.shortLabel;
      }

      if (state.boundToggleBtns.indexOf(btn) === -1) {
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          toggle();
        });
        state.boundToggleBtns.push(btn);
      }
    }
  }

  function applyMode(mode, persist) {
    var next = VALID_MODES.indexOf(mode) !== -1 ? mode : 'subtle';
    state.mode = next;
    if (next !== 'off') state.lastActiveMode = next;

    if (document.documentElement) {
      document.documentElement.setAttribute('data-fx', next);
    }

    if (persist) writeStoredMode(next);

    if (next === 'off') {
      stopBgLoop(true);
      stopOvLoop(true);
      clearAllCards();
    } else {
      syncNodeCount();
      startBgLoop();
    }

    syncToggleButtons();

    try {
      global.dispatchEvent(
        new CustomEvent('physicsfx:change', {
          detail: {
            mode: next,
            enabled: next !== 'off',
            intensity: next === 'vivid' ? 1 : next === 'subtle' ? 0.55 : 0,
          },
        })
      );
    } catch (_) {
      // Ignore in very old browsers
    }
  }

  function setMode(mode) {
    if (!state.initialized) init();
    applyMode(mode, true);
    return state.mode;
  }

  function getMode() {
    return state.mode;
  }

  function toggle() {
    var idx = VALID_MODES.indexOf(state.mode);
    var next = VALID_MODES[(idx + 1) % VALID_MODES.length];
    setMode(next);
    if (next !== 'off') {
      var btns = document.querySelectorAll('#fx-toggle, [data-fx-toggle]');
      if (btns[0]) {
        var r = btns[0].getBoundingClientRect();
        ripple(r.left + r.width / 2, r.top + r.height / 2, { scale: 0.75 });
      }
    }
    return next;
  }

  function setEnabled(enabled) {
    return setMode(enabled ? state.lastActiveMode || 'subtle' : 'off');
  }

  function isEnabled() {
    return state.mode !== 'off';
  }

  function refresh() {
    state.dark = isDarkTheme();
    if (state.initialized) {
      resize();
      syncToggleButtons();
    }
  }

  // --- Lifecycle ---
  function init() {
    if (state.initialized) {
      syncToggleButtons();
      return api;
    }
    if (!document.body) return api;

    state.initialized = true;
    state.dark = isDarkTheme();

    var stored = readStoredMode();
    if (stored) {
      state.mode = stored;
      if (stored !== 'off') state.lastActiveMode = stored;
    } else if (prefersReducedMotion()) {
      state.mode = 'off';
    } else {
      state.mode = 'subtle';
    }

    injectStyles();
    ensureCanvases();
    resize();

    // Event listeners
    state.onResize = function () {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(resize, 90);
    };
    global.addEventListener('resize', state.onResize, { passive: true });

    state.onPointerMove = function (ev) {
      state.pointer.vx = ev.clientX - state.pointer.x;
      state.pointer.vy = ev.clientY - state.pointer.y;
      state.pointer.x = ev.clientX;
      state.pointer.y = ev.clientY;
      state.pointer.active = true;
    };
    document.addEventListener('pointermove', state.onPointerMove, { passive: true });

    state.onPointerLeave = function () {
      state.pointer.active = false;
      if (state.activeCard) {
        clearCard(state.activeCard);
        state.activeCard = null;
      }
    };
    document.addEventListener('pointerleave', state.onPointerLeave, { passive: true });

    state.onPointerDown = function (ev) {
      state.pointer.x = ev.clientX;
      state.pointer.y = ev.clientY;
      state.pointer.active = true;
      state.pointer.repelTimer = 260;
    };
    document.addEventListener('pointerdown', state.onPointerDown, { passive: true });

    state.onClick = function (ev) {
      if (state.mode === 'off') return;
      // Ignore synthetic/zero clicks (e.g. keyboard enter with no coords) unless target exists
      var cx = ev.clientX;
      var cy = ev.clientY;
      if (cx === 0 && cy === 0 && ev.target && ev.target.getBoundingClientRect) {
        var r = ev.target.getBoundingClientRect();
        if (r.width || r.height) {
          cx = r.left + r.width / 2;
          cy = r.top + r.height / 2;
        }
      }
      ripple(cx, cy);
    };
    document.addEventListener('click', state.onClick, { passive: true });

    // Card tilt & spotlight delegation (works across dynamic hash route renders)
    state.onCardOver = function (ev) {
      if (state.mode === 'off' || ev.pointerType === 'touch') return;
      var card = ev.target && ev.target.closest ? ev.target.closest(CARD_SELECTOR) : null;
      if (card === state.activeCard) return;
      if (state.activeCard) clearCard(state.activeCard);
      state.activeCard = card;
      if (card) applyCardTilt(card, ev.clientX, ev.clientY);
    };
    document.addEventListener('pointerover', state.onCardOver, { passive: true });

    state.onCardMove = function (ev) {
      if (state.mode === 'off' || ev.pointerType === 'touch') return;
      var card = ev.target && ev.target.closest ? ev.target.closest(CARD_SELECTOR) : null;
      if (card !== state.activeCard) {
        if (state.activeCard) clearCard(state.activeCard);
        state.activeCard = card;
      }
      if (card) applyCardTilt(card, ev.clientX, ev.clientY);
    };
    document.addEventListener('pointermove', state.onCardMove, { passive: true });

    state.onKeyDown = function (ev) {
      if (ev.key === 'Shift') state.pointer.repel = true;
    };
    state.onKeyUp = function (ev) {
      if (ev.key === 'Shift') state.pointer.repel = false;
    };
    global.addEventListener('keydown', state.onKeyDown, { passive: true });
    global.addEventListener('keyup', state.onKeyUp, { passive: true });

    state.onVisibility = function () {
      if (document.hidden) stopBgLoop(false);
      else if (state.mode !== 'off') startBgLoop();
    };
    document.addEventListener('visibilitychange', state.onVisibility);

    // Watch theme changes (attribute on <html> + OS preference)
    if (typeof MutationObserver === 'function') {
      state.themeObserver = new MutationObserver(function () {
        state.dark = isDarkTheme();
      });
      state.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    }

    if (global.matchMedia) {
      try {
        state.darkMq = global.matchMedia('(prefers-color-scheme: dark)');
        state.onDarkChange = function () {
          state.dark = isDarkTheme();
        };
        if (state.darkMq.addEventListener) {
          state.darkMq.addEventListener('change', state.onDarkChange);
        }

        state.motionMq = global.matchMedia('(prefers-reduced-motion: reduce)');
        state.onMotionChange = function (e) {
          if (e.matches && !readStoredMode()) {
            applyMode('off', false);
          }
        };
        if (state.motionMq.addEventListener) {
          state.motionMq.addEventListener('change', state.onMotionChange);
        }
      } catch (_) {
        // Ignore matchMedia listener errors
      }
    }

    applyMode(state.mode, false);
    return api;
  }

  function destroy() {
    if (!state.initialized) return;
    stopBgLoop(true);
    stopOvLoop(true);
    clearAllCards();
    clearTimeout(state.resizeTimer);

    if (state.onResize) global.removeEventListener('resize', state.onResize);
    if (state.onPointerMove) document.removeEventListener('pointermove', state.onPointerMove);
    if (state.onPointerLeave) document.removeEventListener('pointerleave', state.onPointerLeave);
    if (state.onPointerDown) document.removeEventListener('pointerdown', state.onPointerDown);
    if (state.onClick) document.removeEventListener('click', state.onClick);
    if (state.onCardOver) document.removeEventListener('pointerover', state.onCardOver);
    if (state.onCardMove) document.removeEventListener('pointermove', state.onCardMove);
    if (state.onKeyDown) global.removeEventListener('keydown', state.onKeyDown);
    if (state.onKeyUp) global.removeEventListener('keyup', state.onKeyUp);
    if (state.onVisibility) document.removeEventListener('visibilitychange', state.onVisibility);

    if (state.themeObserver) {
      state.themeObserver.disconnect();
      state.themeObserver = null;
    }
    if (state.darkMq && state.onDarkChange && state.darkMq.removeEventListener) {
      state.darkMq.removeEventListener('change', state.onDarkChange);
    }
    if (state.motionMq && state.onMotionChange && state.motionMq.removeEventListener) {
      state.motionMq.removeEventListener('change', state.onMotionChange);
    }

    if (state.ownedBgCanvas && state.bgCanvas && state.bgCanvas.parentNode) {
      state.bgCanvas.parentNode.removeChild(state.bgCanvas);
    }
    if (state.ovCanvas && state.ovCanvas.parentNode) {
      state.ovCanvas.parentNode.removeChild(state.ovCanvas);
    }

    state.bgCanvas = null;
    state.bgCtx = null;
    state.ovCanvas = null;
    state.ovCtx = null;
    state.boundToggleBtns = [];
    state.initialized = false;
  }

  var api = {
    init: init,
    destroy: destroy,
    burst: burst,
    burstAt: burstAt,
    ripple: ripple,
    setMode: setMode,
    getMode: getMode,
    toggle: toggle,
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    refresh: refresh,
  };

  global.PhysicsFX = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
