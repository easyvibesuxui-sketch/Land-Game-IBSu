/* ============================================================================
   IBSU — THE INK GALLERY
   An interactive ink-sketch mini-game landing page.

   Stack : Three.js r169 (ES modules via importmap) + GSAP 3 + WebAudio
   Style : flat white surfaces, solid-black ink geometry, procedurally
           hand-drawn canvas textures, and a "boiling line" vertex shader
           so every pen stroke wobbles like it was redrawn each frame.

   Sections
     0. Door configuration  ← EDIT THE URLS HERE
     1. Tunables
     2. Small utilities (math, seeded noise, ink canvas drawing)
     3. Procedural textures
     4. Audio engine
     5. Renderer / scene / camera
     6. Materials
     7. Geometry helpers
     8. World construction
     9. The stickman
    10. Input
    11. Physics & collision
    12. Camera rig
    13. Door interaction + modal
    14. UI wiring
    15. Main loop
    16. Boot / preloader
   ========================================================================== */

import * as THREE from 'three';

/* ============================================================================
   0. DOOR CONFIGURATION
   ----------------------------------------------------------------------------
   `url` is the only thing you need to touch — drop a different link in and
   nothing else in the file has to change.

   Fees deliberately shares the Tuition link: IBSU publishes both on one
   "Tuition Fees" page. Open Day goes straight to the registration form.
   ========================================================================== */

const BASE_URL = 'https://ibsu.edu.ge/en/entrant/';

const DOOR_DEFS = [
  {
    name: 'Programs',
    side: 'L', z: -6,
    url: 'https://ibsu.edu.ge/en/entrant/catalog-of-programs/',
    blurb: 'The full catalogue — Bachelor, Master and PhD programmes across business, IT and engineering, education, the humanities and the social sciences, taught in English and in Georgian.'
  },
  {
    name: 'Tuition',
    side: 'R', z: -11,
    url: 'https://ibsu.edu.ge/en/entrant/tuition-fees/',
    blurb: 'What a year of study costs, programme by programme, and the state and internal grants that bring the number down.'
  },
  {
    name: 'Fees',
    side: 'L', z: -17,
    // Same page as Tuition: IBSU publishes both under one "Tuition Fees" page.
    url: 'https://ibsu.edu.ge/en/entrant/tuition-fees/',
    blurb: 'The charges that sit alongside tuition, listed on the same page — what you pay, and when you pay it.'
  },
  {
    name: 'Calculation',
    side: 'R', z: -23,
    url: 'https://ibsu.edu.ge/entrant/calculation/',
    blurb: 'Run the numbers. Work out what a year actually costs you once the state grant and IBSU’s own scholarship are taken off.'
  },
  {
    name: 'Trainings For Pupils',
    side: 'L', z: -29,
    url: 'https://ibsu.edu.ge/en/entrant/seasonal-schools/',
    blurb: 'Seasonal schools and courses for pupils in grades IX–XII — architecture, design, business — a way to try university on for size long before you apply.'
  },
  {
    name: 'Open Day',
    side: 'R', z: -35,
    // The registration form. Stripped of /u/0/, authuser, pli, edit_requested
    // and the fbclid tracker from the link as given — /u/0/ and authuser pin
    // the form to Google account slot 0, which sends anyone signed into a
    // second account to the wrong place or an error.
    url: 'https://docs.google.com/forms/d/1gIFliUAAOBOoD4FF2G9rTPWaigSRr1kvcXZ9Y00iFBU/viewform',
    blurb: 'Every Friday at 3pm. Walk the real corridors, meet the faculty and ask the awkward questions in person. Sign up on the form.'
  }
];

/* ============================================================================
   1. TUNABLES
   ========================================================================== */

const HW       = 10;      // room half-width  → walls at x = ±10
const WALL_H   = 6;       // eave height
const RIDGE_H  = 8.6;     // gable ridge height
const Z_NEAR   = 8;       // entrance wall (behind the player at spawn)
const Z_FAR    = -42;     // far wall

const DOOR_W   = 2.3;
const DOOR_H   = 4.1;
const ALCOVE   = 1.1;     // how deep the doorway recess goes into the wall
const OPEN_ANG = -1.78;   // radians the leaf swings (into the room, both sides)

const PLAYER_R    = 0.42;
const MAX_SPEED   = 4.7;
const ACCEL       = 30;
const FRICTION    = 13;
const GRAVITY     = 22;
const JUMP_V      = 7.3;
const TURN_RATE   = 11;
const REACH_DIST  = 3.0;  // how close you must be for the "E" prompt

const INK   = 0x14140f;
const PAPER = 0xfdfdfb;

/* ============================================================================
   2. UTILITIES
   ========================================================================== */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp  = (a, b, t) => a + (b - a) * t;
/** Frame-rate independent exponential smoothing. */
const damp  = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Shortest signed angular difference, wrapped to [-PI, PI]. */
function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Deterministic PRNG so the "hand-drawn" wobble is identical on every load. */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---- 2D ink drawing helpers (used to bake canvas textures) --------------- */

function inkCanvas(w, h, bg = '#fdfdfb') {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, w, h);
  x.lineCap = 'round';
  x.lineJoin = 'round';
  return { c, x };
}

/** A straight line drawn the way a hand draws it: in wobbling little steps. */
function jLine(x, x0, y0, x1, y1, wob, rnd, steps) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const n = steps || Math.max(2, Math.round(len / 14));
  x.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const jx = (rnd() - 0.5) * wob * (i === 0 || i === n ? 0.35 : 1);
    const jy = (rnd() - 0.5) * wob * (i === 0 || i === n ? 0.35 : 1);
    const px = x0 + dx * t + jx;
    const py = y0 + dy * t + jy;
    i === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
  }
  x.stroke();
}

/** Wobbly rectangle — four hand-drawn strokes that overshoot at the corners. */
function jRect(x, x0, y0, w, h, wob, rnd, over = 3) {
  const o = () => (rnd() - 0.5) * over;
  jLine(x, x0 - o(), y0, x0 + w + o(), y0, wob, rnd);
  jLine(x, x0 + w, y0 - o(), x0 + w, y0 + h + o(), wob, rnd);
  jLine(x, x0 + w + o(), y0 + h, x0 - o(), y0 + h, wob, rnd);
  jLine(x, x0, y0 + h + o(), x0, y0 - o(), wob, rnd);
}

/** Fit a single line of text to a target width by shrinking the font. */
function fitFont(x, text, family, weight, maxW, startPx) {
  let px = startPx;
  do {
    x.font = `${weight} ${px}px ${family}`;
    if (x.measureText(text).width <= maxW) break;
    px -= 2;
  } while (px > 10);
  return px;
}

function texFromCanvas(c, aniso) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/* ============================================================================
   3. PROCEDURAL TEXTURES
   ========================================================================== */

/** The plaque above a door: hand-lettered name in a wobbly box. */
function makeSignTexture(name, seed, aniso) {
  const W = 1024, H = 272;
  const { c, x } = inkCanvas(W, H);
  const rnd = mulberry32(seed);

  x.strokeStyle = '#14140f';
  x.lineWidth = 6;
  jRect(x, 20, 20, W - 40, H - 40, 2.4, rnd, 7);

  x.fillStyle = '#14140f';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const size = fitFont(x, name.toUpperCase(), '"Caveat", cursive', 700, W - 130, 168);
  x.save();
  x.translate(W / 2, H / 2 - 8);
  x.rotate((rnd() - 0.5) * 0.018);
  x.fillText(name.toUpperCase(), 0, 0);
  x.restore();

  // an underline flick, like someone signed it
  x.strokeStyle = '#14140f';
  x.lineWidth = 4.5;
  const uw = Math.min(W - 170, x.measureText(name.toUpperCase()).width * 0.92);
  jLine(x, (W - uw) / 2, H - 62, (W + uw) / 2, H - 59, 2.6, rnd);

  return texFromCanvas(c, aniso);
}

/** Greedy word wrap at the current font. */
function wrapWords(x, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (line && x.measureText(test).width > maxW) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Shrink the type until the wrapped block fits the box in both directions.
 * "Trainings For Pupils" has to hold its own next to "Fees".
 */
function fitBlock(x, text, family, weight, maxW, maxH, startPx) {
  let out = null;
  for (let px = startPx; px >= 14; px -= 2) {
    x.font = `${weight} ${px}px ${family}`;
    const lines = wrapWords(x, text, maxW);
    const lh = px * 1.06;
    out = { px, lines, lh };
    if (lines.length * lh <= maxH && lines.every(l => x.measureText(l).width <= maxW)) break;
  }
  x.font = `${weight} ${out.px}px ${family}`;
  return out;
}

/**
 * The name lettered onto the door leaf itself, so a door is legible as a
 * navigation item even when you're stood right in front of it and the plaque
 * above the frame is out of shot.
 */
function makeDoorPlateTexture(name, seed, aniso) {
  const W = 520, H = 564;
  const { c, x } = inkCanvas(W, H);
  const rnd = mulberry32(seed);

  x.strokeStyle = '#14140f';
  x.lineWidth = 4;
  jRect(x, 22, 22, W - 44, H - 44, 2, rnd, 5);

  x.fillStyle = '#14140f';
  x.textAlign = 'center';
  x.textBaseline = 'middle';

  const block = fitBlock(x, name.toUpperCase(), '"Caveat", cursive', 700, W - 76, H - 152, 132);
  const top = H / 2 - ((block.lines.length - 1) * block.lh) / 2 - 30;
  block.lines.forEach((line, i) => {
    x.save();
    x.translate(W / 2, top + i * block.lh);
    x.rotate((rnd() - 0.5) * 0.02);
    x.fillText(line, 0, 0);
    x.restore();
  });

  // a small hand-drawn arrow, so it reads as "this way in"
  const ay = H - 96;
  x.lineWidth = 5;
  jLine(x, W / 2 - 46, ay, W / 2 + 46, ay, 2, rnd);
  jLine(x, W / 2 + 20, ay - 26, W / 2 + 48, ay, 2, rnd);
  jLine(x, W / 2 + 20, ay + 26, W / 2 + 48, ay, 2, rnd);

  return texFromCanvas(c, aniso);
}

/** Gallery artwork — four generators, all pure ink scribble. */
function makeArtTexture(seed, aniso) {
  const W = 380, H = 520;
  const { c, x } = inkCanvas(W, H);
  const rnd = mulberry32(seed);
  const kind = Math.floor(rnd() * 4);
  const cx = W / 2, cy = H / 2;

  x.strokeStyle = 'rgba(20,20,15,.95)';

  if (kind === 0) {
    // dense organic scribble mass — the charcoal blob
    const rx = W * 0.3, ry = H * 0.32;
    x.lineWidth = 2.3;
    for (let i = 0; i < 1100; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.55);
      const px = cx + Math.cos(a) * rx * r;
      const py = cy + Math.sin(a) * ry * r;
      const len = 6 + rnd() * 26;
      const ang = a + Math.PI / 2 + (rnd() - 0.5) * 1.4;
      x.globalAlpha = 0.2 + (1 - r) * 0.72;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(
        px + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 8,
        py + Math.sin(ang) * len * 0.5 + (rnd() - 0.5) * 8,
        px + Math.cos(ang) * len,
        py + Math.sin(ang) * len
      );
      x.stroke();
    }
    x.globalAlpha = 1;
  } else if (kind === 1) {
    // topographic contour rings
    x.lineWidth = 2.7;
    for (let ring = 0; ring < 16; ring++) {
      const rr = 22 + ring * 11;
      x.beginPath();
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const wob = 1 + Math.sin(a * 3 + ring * 0.8) * 0.14 + (rnd() - 0.5) * 0.05;
        const px = cx + Math.cos(a) * rr * wob * 1.0;
        const py = cy + Math.sin(a) * rr * wob * 1.28;
        i === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
      }
      x.closePath();
      x.stroke();
    }
  } else if (kind === 2) {
    // vertical hatched column
    x.lineWidth = 2.6;
    const top = H * 0.13, bot = H * 0.87;
    for (let i = 0; i < 130; i++) {
      const t = i / 129;
      const width = 34 + Math.sin(t * Math.PI) * 78;
      const y = top + (bot - top) * t;
      x.globalAlpha = 0.35 + Math.sin(t * Math.PI) * 0.63;
      jLine(x, cx - width + (rnd() - 0.5) * 7, y, cx + width + (rnd() - 0.5) * 7, y, 2.6, rnd, 5);
    }
    x.globalAlpha = 1;
    x.lineWidth = 3;
    jLine(x, cx - 6, top - 16, cx + 4, bot + 16, 4, rnd);
  } else {
    // cross-hatched sphere with a highlight left blank
    x.lineWidth = 2.0;
    const R = Math.min(W, H) * 0.3;
    for (let pass = 0; pass < 3; pass++) {
      const ang = (pass * Math.PI) / 3 + 0.3;
      for (let i = -28; i <= 28; i++) {
        const off = i * 6.5;
        const half = Math.sqrt(Math.max(0, R * R - off * off));
        if (half < 3) continue;
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const nx = -dy, ny = dx;
        const bx = cx + nx * off, by = cy + ny * off;
        // fade out toward the top-left "lit" side
        const lit = (nx * -0.6 + ny * -0.6) * off / R;
        x.globalAlpha = clamp(0.78 - lit * 0.85, 0.07, 0.92);
        jLine(x, bx - dx * half, by - dy * half, bx + dx * half, by + dy * half, 2, rnd, 6);
      }
    }
    x.globalAlpha = 1;
    x.lineWidth = 3.0;
    x.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const px = cx + Math.cos(a) * (R + (rnd() - 0.5) * 4);
      const py = cy + Math.sin(a) * (R + (rnd() - 0.5) * 4);
      i === 0 ? x.moveTo(px, py) : x.lineTo(px, py);
    }
    x.closePath();
    x.stroke();
  }

  return texFromCanvas(c, aniso);
}

/** The big wall text at the end of the hall (mirrors the reference photo). */
function makePanelTexture(aniso) {
  const W = 1280, H = 560;
  const { c, x } = inkCanvas(W, H);
  const rnd = mulberry32(9182);

  x.fillStyle = '#14140f';
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';

  x.font = '700 128px "Caveat", cursive';
  x.fillText('IBSU', 78, 158);

  x.font = '400 34px "Kalam", cursive';
  x.fillStyle = '#4a4a44';
  x.fillText('International Black Sea University', 84, 204);

  x.strokeStyle = '#14140f';
  x.lineWidth = 4;
  jLine(x, 78, 236, 470, 234, 2.4, rnd);

  const body = [
    'Six doors line this hall. Behind each one is a piece of what you need',
    'to know before you apply — the programmes on offer, what a year',
    'actually costs, the fees nobody mentions, and how to work out the',
    'grant you are entitled to.',
    '',
    'Walk over. Push one open. There is no wrong order, and you can',
    'always come back for the others.'
  ];
  x.font = '300 30px "Kalam", cursive';
  x.fillStyle = '#4a4a44';
  body.forEach((line, i) => x.fillText(line, 80, 300 + i * 44));

  // a modest column of "exhibition credits" on the right
  x.font = '300 24px "Kalam", cursive';
  x.fillStyle = '#9b9b93';
  ['ADMISSIONS', 'ENTRANT 2026', 'HALL I — VI'].forEach((line, i) =>
    x.fillText(line, 960, 468 + i * 34)
  );

  return texFromCanvas(c, aniso);
}

/* ============================================================================
   4. AUDIO — everything synthesised, no external files
   ========================================================================== */

class InkAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noise = null;
    this.lastStep = 0;
  }

  /** Must be called from inside a user gesture the first time. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    // one shared white-noise buffer
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }

  get ok() { return this.ctx && !this.muted; }

  _noiseSrc() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    return s;
  }

  /** JUMP — deliberately routed at gain 1.0, i.e. full volume. */
  jump() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.16);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1.0, t + 0.014);   // ← full volume
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);

    osc.connect(g).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.32);

    // a breathy "hup" on top
    const n = this._noiseSrc();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.setValueAtTime(950, t); bp.Q.value = 1.1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    n.connect(bp).connect(ng).connect(this.ctx.destination);
    n.start(t); n.stop(t + 0.16);
  }

  land() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + 0.24);
  }

  step() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    if (t - this.lastStep < 0.14) return;
    this.lastStep = t;
    const n = this._noiseSrc();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500 + Math.random() * 900;
    bp.Q.value = 2.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(bp).connect(g).connect(this.ctx.destination);
    n.start(t); n.stop(t + 0.09);
  }

  /** DOOR CREAK — pitch-wobbled saw through a bandpass, plus a latch clack. */
  creak(dur = 1.0, rising = true) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const f0 = rising ? 62 : 96;
    const f1 = rising ? 108 : 54;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.linearRampToValueAtTime(f1, t + dur);

    // the squeak: a fast LFO warbling the pitch
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(11, t);
    lfo.frequency.linearRampToValueAtTime(23, t + dur);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain).connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(760, t);
    bp.frequency.linearRampToValueAtTime(1450, t + dur);
    bp.Q.value = 5.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.30, t + 0.09);
    g.gain.linearRampToValueAtTime(0.20, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(bp).connect(g).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.05);
    lfo.start(t); lfo.stop(t + dur + 0.05);

    // dry wooden rattle underneath
    const n = this._noiseSrc();
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.05, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8);
    n.connect(hp).connect(ng).connect(this.ctx.destination);
    n.start(t); n.stop(t + dur);

    // latch clack at the end
    const ct = t + dur * 0.94;
    const co = this.ctx.createOscillator();
    co.type = 'square';
    co.frequency.setValueAtTime(190, ct);
    co.frequency.exponentialRampToValueAtTime(70, ct + 0.06);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.22, ct);
    cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.09);
    co.connect(cg).connect(this.ctx.destination);
    co.start(ct); co.stop(ct + 0.1);
  }

  /** Pen-scratch, used when the popup slides in. */
  ui() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const n = this._noiseSrc();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.setValueAtTime(2600, t); bp.Q.value = 1.6;
    bp.frequency.exponentialRampToValueAtTime(1300, t + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    n.connect(bp).connect(g).connect(this.ctx.destination);
    n.start(t); n.stop(t + 0.22);
  }
}

const audio = new InkAudio();

/* ============================================================================
   5. RENDERER / SCENE / CAMERA
   ========================================================================== */

const canvas = document.getElementById('scene');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setClearColor(PAPER, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(PAPER);
// The hall is ~50 deep, so fog must not bite until the very end of it —
// otherwise the wall text at the far end washes out to nothing.
scene.fog = new THREE.Fog(PAPER, 30, 105);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
camera.position.set(0, 2.6, 7);

/* ============================================================================
   6. MATERIALS
   ----------------------------------------------------------------------------
   Everything is unlit (MeshBasicMaterial). Depth is carried by flat tonal
   steps and black ink geometry, not by lighting — that is what keeps the
   drawing looking drawn.
   ========================================================================== */

const flat = (hex, extra = {}) => new THREE.MeshBasicMaterial({
  color: hex, side: THREE.DoubleSide, ...extra
});

const MAT = {
  floor:    flat(0xffffff),
  wall:     flat(0xfcfcf9),
  slopeL:   flat(0xf2f2ed),      // two ceiling tones so the gable reads
  slopeR:   flat(0xe9e9e3),
  gable:    flat(0xf6f6f1),
  ink:      flat(INK),
  dark:     flat(0x121210),      // inside of an open doorway
  paper:    flat(PAPER),
  glow:     flat(0xffffff, { transparent: true, opacity: 0, fog: false, depthWrite: false })
};

/* ---- "boiling line" material -------------------------------------------- */
/* One shared LineBasicMaterial whose vertices jitter on a stepped clock, so
   the pen strokes look re-inked ~8 times a second instead of sitting still.  */

const inkLine = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.9 });
const boilTime = { value: 0 };
inkLine.onBeforeCompile = (shader) => {
  shader.uniforms.uBoilTime = boilTime;
  shader.vertexShader =
    'uniform float uBoilTime;\n' +
    'float ihash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vec3 bseed = floor(position * 3.0) + floor(uBoilTime * 8.0);
       transformed += (vec3(ihash(bseed), ihash(bseed + 4.7), ihash(bseed + 19.1)) - 0.5) * 0.05;`
    );
};
inkLine.customProgramCacheKey = () => 'ink-boil-line';

/* ============================================================================
   7. GEOMETRY HELPERS
   ========================================================================== */

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Two triangles from four corner points, with sane UVs. */
function quadGeom(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(
    [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function quad(a, b, c, d, material) {
  return new THREE.Mesh(quadGeom(a, b, c, d), material);
}

/** A polyline (or several) as boiling ink. */
function inkPolyline(points, close = false) {
  const pts = [];
  for (let i = 0; i < points.length - 1; i++) pts.push(points[i], points[i + 1]);
  if (close && points.length > 2) pts.push(points[points.length - 1], points[0]);
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.LineSegments(g, inkLine);
}

/**
 * A flat billboard-style panel built in local XY, so wall art can be authored
 * in comfortable 2D coordinates and then simply rotated onto a wall.
 * Origin is the panel centre.
 */
function flatPanel(w, h, material, z = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.z = z;
  return m;
}

/**
 * Framed picture: solid black slab + paper mat + the artwork.
 * Returns a Group living in its own local XY plane.
 */
function framedArt(w, h, tex) {
  const g = new THREE.Group();
  g.add(flatPanel(w, h, MAT.ink, 0));                                   // frame
  g.add(flatPanel(w - 0.30, h - 0.30, MAT.paper, 0.012));               // mat
  g.add(flatPanel(w - 0.72, h - 0.72, flat(0xffffff, { map: tex }), 0.02));
  return g;
}

/** Orientation of a wall-mounted group so its local +X reads left→right. */
function faceIntoRoom(group, side) {
  group.rotation.y = side === 'L' ? Math.PI / 2 : -Math.PI / 2;
}

/* ============================================================================
   8. WORLD
   ========================================================================== */

const world = new THREE.Group();
scene.add(world);

/** Circle colliders (stanchion posts). */
const circleColliders = [];
/** Segment colliders, rebuilt each frame for door leaves that are swung open. */
const segColliders = [];
/** Meshes that can be clicked to target a door. */
const pickables = [];

function buildFloor() {
  const g = quad(
    V(-HW, 0, Z_NEAR), V(HW, 0, Z_NEAR), V(HW, 0, Z_FAR), V(-HW, 0, Z_FAR),
    MAT.floor
  );
  world.add(g);

  // scattered ink rings, straight out of the reference photo
  const rnd = mulberry32(4242);
  for (let i = 0; i < 22; i++) {
    const r = 0.45 + rnd() * 1.15;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r, r + 0.022 + rnd() * 0.016, 72),
      flat(INK, { transparent: true, opacity: 0.3 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.scale.y = 0.72 + rnd() * 0.4;   // squash a few into ellipses
    ring.position.set(
      (rnd() - 0.5) * (HW * 2 - 4),
      0.012 + rnd() * 0.004,
      Z_NEAR - 3 - rnd() * (Z_NEAR - Z_FAR - 6)
    );
    world.add(ring);
  }
}

function buildCeiling() {
  const eaveL = (z) => V(-HW, WALL_H, z);
  const eaveR = (z) => V(HW, WALL_H, z);
  const ridge = (z) => V(0, RIDGE_H, z);

  world.add(quad(eaveL(Z_NEAR), eaveL(Z_FAR), ridge(Z_FAR), ridge(Z_NEAR), MAT.slopeL));
  world.add(quad(eaveR(Z_NEAR), eaveR(Z_FAR), ridge(Z_FAR), ridge(Z_NEAR), MAT.slopeR));

  // gable end walls (degenerate quads = triangles)
  for (const z of [Z_NEAR, Z_FAR]) {
    world.add(quad(eaveL(z), eaveR(z), ridge(z), ridge(z), MAT.gable));
  }

  // ridge + eave pen lines
  world.add(inkPolyline([ridge(Z_NEAR), ridge(Z_FAR)]));
  world.add(inkPolyline([eaveL(Z_NEAR), eaveL(Z_FAR)]));
  world.add(inkPolyline([eaveR(Z_NEAR), eaveR(Z_FAR)]));
  for (const z of [Z_NEAR, Z_FAR]) {
    world.add(inkPolyline([eaveL(z), ridge(z), eaveR(z)]));
  }

  buildSkylights();
}

/** Rows of black-framed roof lights running up toward the ridge. */
function buildSkylights() {
  // parametric point on a slope: t = 0 at the eave, 1 at the ridge
  const onSlope = (sideSign, t, z) =>
    V(sideSign * HW * (1 - t), WALL_H + (RIDGE_H - WALL_H) * t, z);

  // Inward normal of each slope, so panes float just *below* the roof rather
  // than behind it. The left slope runs (-HW, WALL_H) → (0, RIDGE_H), so the
  // perpendicular pointing down-and-into-the-room is (+dy, -dx); the right
  // slope mirrors it. Hence the -sideSign on the x term.
  const nx = (RIDGE_H - WALL_H), ny = HW;
  const nlen = Math.hypot(nx, ny);
  const push = (sideSign, p, amt) =>
    V(p.x - sideSign * (nx / nlen) * amt, p.y - (ny / nlen) * amt, p.z);

  for (const sideSign of [-1, 1]) {
    for (let z = Z_NEAR - 5; z > Z_FAR + 3; z -= 6.4) {
      const z0 = z, z1 = z - 2.6;
      const t0 = 0.58, t1 = 0.9;

      const frame = [
        push(sideSign, onSlope(sideSign, t0, z0), 0.05),
        push(sideSign, onSlope(sideSign, t0, z1), 0.05),
        push(sideSign, onSlope(sideSign, t1, z1), 0.05),
        push(sideSign, onSlope(sideSign, t1, z0), 0.05)
      ];
      world.add(quad(frame[0], frame[1], frame[2], frame[3], MAT.ink));

      // bright glass inset, split by a mullion
      const it0 = t0 + 0.018, it1 = t1 - 0.018;
      const iz0 = z0 - 0.14, iz1 = z1 + 0.14, izm = (iz0 + iz1) / 2;
      for (const [a, b] of [[iz0, izm - 0.035], [izm + 0.035, iz1]]) {
        world.add(quad(
          push(sideSign, onSlope(sideSign, it0, a), 0.09),
          push(sideSign, onSlope(sideSign, it0, b), 0.09),
          push(sideSign, onSlope(sideSign, it1, b), 0.09),
          push(sideSign, onSlope(sideSign, it1, a), 0.09),
          flat(0xffffff, { fog: false })
        ));
      }
    }
  }
}

/** A wall panel on the left (x=-HW) or right (x=+HW) wall. zA > zB. */
function wallQuad(side, zA, zB, y0, y1) {
  const x = side === 'L' ? -HW : HW;
  return quad(V(x, y0, zA), V(x, y0, zB), V(x, y1, zB), V(x, y1, zA), MAT.wall);
}

/** Builds a side wall as a run of panels with rectangular door openings. */
function buildSideWall(side) {
  const doorsHere = DOOR_DEFS.filter(d => d.side === side).sort((a, b) => b.z - a.z);
  let cursor = Z_NEAR;

  for (const d of doorsHere) {
    const z0 = d.z + DOOR_W / 2;   // nearer edge
    const z1 = d.z - DOOR_W / 2;   // farther edge
    world.add(wallQuad(side, cursor, z0, 0, WALL_H));   // solid run
    world.add(wallQuad(side, z0, z1, DOOR_H, WALL_H));  // lintel above opening
    cursor = z1;
  }
  world.add(wallQuad(side, cursor, Z_FAR, 0, WALL_H));

  // skirting pen line along the floor join
  const x = side === 'L' ? -HW : HW;
  world.add(inkPolyline([V(x, 0.001, Z_NEAR), V(x, 0.001, Z_FAR)]));
}

function buildEndWalls() {
  // far wall
  world.add(quad(V(-HW, 0, Z_FAR), V(HW, 0, Z_FAR), V(HW, WALL_H, Z_FAR), V(-HW, WALL_H, Z_FAR), MAT.wall));
  // entrance wall behind the player
  world.add(quad(V(-HW, 0, Z_NEAR), V(HW, 0, Z_NEAR), V(HW, WALL_H, Z_NEAR), V(-HW, WALL_H, Z_NEAR), MAT.wall));

  // the big text panel
  const panel = new THREE.Group();
  panel.add(flatPanel(8.6, 3.9, MAT.ink, 0));
  panel.add(flatPanel(8.4, 3.7, flat(0xffffff, { map: makePanelTexture(MAX_ANISO) }), 0.012));
  panel.position.set(0, 3.5, Z_FAR + 0.05);
  world.add(panel);

  // a framed piece either side of it
  [-6.6, 6.6].forEach((x, i) => {
    const f = framedArt(2.5, 3.4, makeArtTexture(770 + i, MAX_ANISO));
    f.position.set(x, 3.3, Z_FAR + 0.05);
    world.add(f);
  });
}

/** Portrait frames along both side walls, placed to miss every doorway. */
function buildWallArt() {
  const layout = {
    L: [3, -1.5, -10, -13.5, -21, -25, -33, -37],
    R: [3, -2, -6.5, -16, -19.5, -28, -31.5, -40]
  };
  let seed = 100;
  for (const side of ['L', 'R']) {
    const x = side === 'L' ? -HW : HW;
    for (const z of layout[side]) {
      const f = framedArt(2.6, 3.6, makeArtTexture(seed++, MAX_ANISO));
      f.position.set(x + (side === 'L' ? 0.04 : -0.04), 3.3, z);
      faceIntoRoom(f, side);
      world.add(f);
    }
  }
}

/** Gallery rope stanchions — the room's only free-standing obstacles. */
function buildStanchions() {
  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.0, 10);
  const baseGeo = new THREE.CylinderGeometry(0.16, 0.19, 0.05, 14);
  const capGeo  = new THREE.SphereGeometry(0.075, 12, 10);

  for (const side of ['L', 'R']) {
    // Far enough off the wall that the strip behind the rope is a real
    // walkway (1.3 units, vs a 0.84 player diameter). Any closer and he
    // grinds against the post while the wall clamp fights the push-out.
    const x = (side === 'L' ? -1 : 1) * (HW - 1.6);
    const doorsHere = DOOR_DEFS.filter(d => d.side === side);
    const zs = [];

    for (let z = Z_NEAR - 2.4; z > Z_FAR + 2; z -= 3.3) {
      // leave a generous gate in front of every door
      if (doorsHere.some(d => Math.abs(d.z - z) < 2.4)) continue;
      zs.push(z);

      const post = new THREE.Mesh(postGeo, MAT.ink);
      post.position.set(x, 0.5, z);
      world.add(post);

      const base = new THREE.Mesh(baseGeo, MAT.ink);
      base.position.set(x, 0.025, z);
      world.add(base);

      const cap = new THREE.Mesh(capGeo, MAT.ink);
      cap.position.set(x, 1.02, z);
      world.add(cap);

      circleColliders.push({ x, z, r: 0.30 });
    }

    // sagging ropes between neighbouring posts
    for (let i = 0; i < zs.length - 1; i++) {
      const a = zs[i], b = zs[i + 1];
      if (Math.abs(a - b) > 3.6) continue;            // don't rope across a gate
      const curve = new THREE.QuadraticBezierCurve3(
        V(x, 0.98, a), V(x, 0.80, (a + b) / 2), V(x, 0.98, b)
      );
      world.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.022, 6, false), MAT.ink));
    }
  }
}

/* ---- Doors -------------------------------------------------------------- */

const doors = [];

function buildDoor(def, index) {
  const side = def.side;
  const sgn  = side === 'L' ? -1 : 1;      // which wall
  const wallX = sgn * HW;
  const inward = -sgn;                     // direction from the wall into the room

  const group = new THREE.Group();
  world.add(group);

  const z0 = def.z + DOOR_W / 2;
  const z1 = def.z - DOOR_W / 2;
  const outX = wallX + sgn * ALCOVE;       // back of the recess

  /* -- the recess behind the opening -- */
  group.add(quad(V(outX, 0, z0), V(outX, 0, z1), V(outX, DOOR_H, z1), V(outX, DOOR_H, z0), MAT.dark));
  group.add(quad(V(wallX, 0, z0), V(outX, 0, z0), V(outX, DOOR_H, z0), V(wallX, DOOR_H, z0), MAT.dark));
  group.add(quad(V(wallX, 0, z1), V(outX, 0, z1), V(outX, DOOR_H, z1), V(wallX, DOOR_H, z1), MAT.dark));
  group.add(quad(V(wallX, DOOR_H, z0), V(outX, DOOR_H, z0), V(outX, DOOR_H, z1), V(wallX, DOOR_H, z1), MAT.dark));
  group.add(quad(V(wallX, 0, z0), V(outX, 0, z0), V(outX, 0, z1), V(wallX, 0, z1), MAT.dark));

  /* -- light beyond the door, faded in when it opens -- */
  const glowMat = MAT.glow.clone();
  const glow = quad(
    V(outX - sgn * 0.04, 0, z0), V(outX - sgn * 0.04, 0, z1),
    V(outX - sgn * 0.04, DOOR_H, z1), V(outX - sgn * 0.04, DOOR_H, z0),
    glowMat
  );
  group.add(glow);

  /* -- bold black jambs + lintel on the room side of the wall -- */
  const trimX = wallX + inward * 0.03;
  const T = 0.17;
  group.add(quad(V(trimX, 0, z0), V(trimX, 0, z0 + T), V(trimX, DOOR_H + T, z0 + T), V(trimX, DOOR_H + T, z0), MAT.ink));
  group.add(quad(V(trimX, 0, z1), V(trimX, 0, z1 - T), V(trimX, DOOR_H + T, z1 - T), V(trimX, DOOR_H + T, z1), MAT.ink));
  group.add(quad(V(trimX, DOOR_H, z0 + T), V(trimX, DOOR_H, z1 - T), V(trimX, DOOR_H + T, z1 - T), V(trimX, DOOR_H + T, z0 + T), MAT.ink));

  /* -- the swinging leaf -- */
  const hinge = new THREE.Group();
  hinge.position.set(wallX + inward * 0.07, 0, side === 'L' ? z0 : z1);
  group.add(hinge);

  const leaf = new THREE.Group();
  leaf.rotation.y = side === 'L' ? Math.PI / 2 : -Math.PI / 2;
  hinge.add(leaf);

  // authored in local XY with the corner at the origin, thickness on local Z
  const slab = (w, h, mat, ox, oy, oz) => {
    const m = flatPanel(w, h, mat, oz);
    m.position.x = ox + w / 2;
    m.position.y = oy + h / 2;
    return m;
  };

  // Same as `slab`, but able to face the other way: a DoubleSide plane viewed
  // from behind shows its texture mirrored, so the back of the leaf gets a
  // copy spun 180° about Y rather than a backwards word.
  const plateTex = makeDoorPlateTexture(def.name, 900 + index * 53, MAX_ANISO);
  const plate = (w, h, mat, ox, oy, oz, flip) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(ox + w / 2, oy + h / 2, oz);
    if (flip) m.rotation.y = Math.PI;
    return m;
  };

  leaf.add(slab(DOOR_W, DOOR_H, MAT.ink, 0, 0, 0));
  for (const s of [1, -1]) {
    leaf.add(slab(DOOR_W - 0.20, DOOR_H - 0.20, MAT.paper, 0.10, 0.10, s * 0.035));

    // lower panel: plain moulding
    leaf.add(slab(DOOR_W - 0.86, 1.28, MAT.ink,   0.43, 0.40, s * 0.05));
    leaf.add(slab(DOOR_W - 1.02, 1.12, MAT.paper, 0.51, 0.48, s * 0.065));

    // upper panel: the door's name, lettered straight onto the leaf
    leaf.add(slab(DOOR_W - 0.86, 1.55, MAT.ink, 0.43, 2.02, s * 0.05));
    leaf.add(plate(
      DOOR_W - 1.00, 1.41,
      flat(0xffffff, { map: plateTex }),
      0.50, 2.09, s * 0.065,
      s < 0
    ));

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), MAT.ink);
    knob.position.set(DOOR_W - 0.30, 1.05, s * 0.1);
    leaf.add(knob);
  }

  // marker at the free edge so we can build a collider for the open leaf
  const tipRef = new THREE.Object3D();
  tipRef.position.set(DOOR_W, 0, 0);
  leaf.add(tipRef);

  /* -- the name plaque above the frame -- */
  const sign = new THREE.Group();
  sign.add(flatPanel(3.5, 1.05, MAT.ink, 0));
  sign.add(flatPanel(3.32, 0.88, flat(0xffffff, {
    map: makeSignTexture(def.name, 500 + index * 37, MAX_ANISO)
  }), 0.014));
  sign.position.set(wallX + inward * 0.05, DOOR_H + 0.90, def.z);
  faceIntoRoom(sign, side);
  sign.rotation.z = (index % 2 ? 1 : -1) * 0.013;   // hung very slightly crooked
  world.add(sign);

  /* -- "stand here" ring on the floor --
     Deliberately offset toward the door's *free* edge and far enough out that
     the leaf's 2.3-unit swing arc sweeps past the stickman instead of through
     him — which also puts him right where the handle ends up. */
  const anchor = V(
    wallX + inward * 2.30,
    0,
    def.z + (side === 'L' ? -0.95 : 0.95)
  );
  const ringMat = flat(INK, { transparent: true, opacity: 0.3 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.68, 60), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(anchor.x, 0.016, anchor.z);
  world.add(ring);

  /* -- clickable proxy covering the whole doorway -- */
  const pick = quad(
    V(trimX, 0, z0 + T), V(trimX, 0, z1 - T),
    V(trimX, DOOR_H + T, z1 - T), V(trimX, DOOR_H + T, z0 + T),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
  );
  world.add(pick);

  const door = {
    ...def, index,
    hinge, leaf, tipRef, glowMat, ringMat, sign,
    anchor,
    openness: 0,
    isOpen: false,
    visited: false
  };

  pick.userData.door = door;
  pickables.push(pick);
  doors.push(door);
}

/* ============================================================================
   9. THE STICKMAN
   ========================================================================== */

const HIP_Y = 0.92;
const SHO_Y = 1.54;

/** A limb segment: a tapered black rod hanging along -Y from its pivot. */
function makeJoint(len, radius) {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 0.82, len, 7),
    MAT.ink
  );
  mesh.position.y = -len / 2;
  g.add(mesh);
  const end = new THREE.Object3D();
  end.position.y = -len;
  g.add(end);
  g.userData.end = end;
  return g;
}

/** The scribbled charcoal head from the reference photo. */
function makeHead(radius) {
  const g = new THREE.Group();

  const geo = new THREE.IcosahedronGeometry(radius, 3);
  const pos = geo.attributes.position;
  const rnd = mulberry32(77);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n =
      Math.sin(v.x * 9.1 + v.y * 4.3) * 0.5 +
      Math.sin(v.y * 7.7 - v.z * 6.1) * 0.3 +
      Math.sin(v.z * 11.3 + v.x * 3.7) * 0.2;
    const r = radius * (1 + n * 0.17 + (rnd() - 0.5) * 0.06);
    pos.setXYZ(i, v.x * r, v.y * r * 1.06, v.z * r);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, MAT.ink));

  // fuzz: short strokes flying off the surface
  const pts = [];
  const r2 = mulberry32(313);
  for (let i = 0; i < 150; i++) {
    const a = r2() * Math.PI * 2;
    const b = Math.acos(2 * r2() - 1);
    const dir = V(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
    const base = dir.clone().multiplyScalar(radius * (0.92 + r2() * 0.12));
    base.y *= 1.06;
    pts.push(base, base.clone().add(dir.multiplyScalar(0.02 + r2() * 0.075)));
  }
  const fg = new THREE.BufferGeometry().setFromPoints(pts);
  g.add(new THREE.LineSegments(fg, inkLine));

  return g;
}

const player = new THREE.Group();
player.position.set(0, 0, 2);
player.rotation.y = Math.PI;               // model faces +Z, so face down the hall
scene.add(player);

const rig = {};
{
  const bodyRoot = new THREE.Group();
  player.add(bodyRoot);
  rig.bodyRoot = bodyRoot;

  // torso pivots at the hips so leaning doesn't drag the legs
  const torso = new THREE.Group();
  torso.position.y = HIP_Y;
  bodyRoot.add(torso);
  rig.torso = torso;

  const spine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.078, SHO_Y - HIP_Y, 8), MAT.ink
  );
  spine.position.y = (SHO_Y - HIP_Y) / 2;
  torso.add(spine);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 6), MAT.ink);
  neck.position.y = SHO_Y - HIP_Y + 0.05;
  torso.add(neck);

  const head = makeHead(0.215);
  head.position.y = SHO_Y - HIP_Y + 0.28;
  torso.add(head);
  rig.head = head;

  rig.arms = {};
  for (const [key, sx] of [['L', -1], ['R', 1]]) {
    const up = makeJoint(0.32, 0.034);
    up.position.set(sx * 0.20, SHO_Y - HIP_Y - 0.04, 0);
    torso.add(up);
    const fore = makeJoint(0.30, 0.029);
    up.userData.end.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), MAT.ink);
    fore.userData.end.add(hand);
    rig.arms[key] = { up, fore };
  }

  rig.legs = {};
  for (const [key, sx] of [['L', -1], ['R', 1]]) {
    const thigh = makeJoint(0.48, 0.045);
    thigh.position.set(sx * 0.10, HIP_Y, 0);
    bodyRoot.add(thigh);
    const shin = makeJoint(0.44, 0.038);
    thigh.userData.end.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.24), MAT.ink);
    foot.position.set(0, -0.02, 0.06);
    shin.userData.end.add(foot);
    rig.legs[key] = { thigh, shin };
  }
}

// Contact shadow — tracks x/z only, so it stays put on the floor while he
// jumps. A soft radial falloff reads far better than a flat grey disc.
const shadowTex = (() => {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(20,20,15,.85)');
  grad.addColorStop(0.45, 'rgba(20,20,15,.42)');
  grad.addColorStop(1, 'rgba(20,20,15,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1.15, 1.15),
  new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, opacity: 0.55,
    depthWrite: false, fog: false
  })
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.02;
scene.add(shadow);

/* ============================================================================
   10. INPUT
   ========================================================================== */

const keys = new Set();
const input = {
  x: 0, z: 0,             // -1..1 movement wish, in camera space
  jump: false,
  navTarget: null,        // Vector3 set by point-and-click
  pendingDoor: null       // door to auto-open once we arrive
};

let busy = false;         // true while a door cutscene / modal is up
let guideOpen = false;    // true while the how-to-move guide is up
let hintDismissed = false;

const isTouch = window.matchMedia('(pointer: coarse)').matches ||
                'ontouchstart' in window;
if (isTouch) document.body.classList.add('is-touch');

function dismissHint() {
  if (hintDismissed) return;
  hintDismissed = true;
  document.getElementById('hint')?.classList.add('is-hidden');
}

/* ---- keyboard ----------------------------------------------------------- */

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
]);

window.addEventListener('keydown', (e) => {
  audio.unlock();

  if (e.code === 'Escape') { closeTopModal(); return; }

  if (MOVE_KEYS.has(e.code) || e.code === 'Space') e.preventDefault();
  if (keys.has(e.code)) return;
  keys.add(e.code);

  if (MOVE_KEYS.has(e.code)) { input.navTarget = null; input.pendingDoor = null; dismissHint(); }
  if (e.code === 'Space') { input.jump = true; dismissHint(); }
  if (e.code === 'KeyE' || e.code === 'Enter') tryInteract();
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readKeys() {
  let x = 0, z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  return { x, z };
}

/* ---- point & click ------------------------------------------------------ */

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(V(0, 1, 0), 0);

let pointerDown = null;

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointerDown) return;
  const moved = Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y);
  const held = performance.now() - pointerDown.t;
  pointerDown = null;
  if (moved > 14 || held > 700) return;   // that was a drag, not a click
  if (busy) return;
  handleClick(e.clientX, e.clientY);
});

function handleClick(cx, cy) {
  const rect = canvas.getBoundingClientRect();
  ndc.x = ((cx - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((cy - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  // a door beats the floor
  const hits = raycaster.intersectObjects(pickables, false);
  if (hits.length) {
    const door = hits[0].object.userData.door;
    input.navTarget = door.anchor.clone();
    input.pendingDoor = door;
    dismissHint();
    return;
  }

  const p = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, p)) {
    p.x = clamp(p.x, -HW + PLAYER_R, HW - PLAYER_R);
    p.z = clamp(p.z, Z_FAR + PLAYER_R, Z_NEAR - PLAYER_R);
    input.navTarget = p;
    input.pendingDoor = null;
    dismissHint();
  }
}

/* ---- virtual joystick --------------------------------------------------- */

const joyEl = document.getElementById('joystick');
const knobEl = document.getElementById('joystickKnob');
const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
const JOY_R = 46;

function joyStart(e) {
  const t = e.changedTouches ? e.changedTouches[0] : e;
  joy.active = true;
  joy.id = t.identifier ?? 'mouse';
  const r = joyEl.getBoundingClientRect();
  joy.ox = r.left + r.width / 2;
  joy.oy = r.top + r.height / 2;
  joyEl.classList.add('is-active');
  audio.unlock();
  joyMove(e);
}

function joyMove(e) {
  if (!joy.active) return;
  const list = e.changedTouches ? Array.from(e.changedTouches) : [e];
  const t = list.find(p => (p.identifier ?? 'mouse') === joy.id);
  if (!t) return;
  let dx = t.clientX - joy.ox;
  let dy = t.clientY - joy.oy;
  const d = Math.hypot(dx, dy);
  if (d > JOY_R) { dx = (dx / d) * JOY_R; dy = (dy / d) * JOY_R; }
  joy.x = dx / JOY_R;
  joy.y = dy / JOY_R;
  knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  input.navTarget = null;
  input.pendingDoor = null;
}

function joyEnd() {
  joy.active = false;
  joy.x = joy.y = 0;
  knobEl.style.transform = 'translate(0,0)';
  joyEl.classList.remove('is-active');
}

joyEl.addEventListener('touchstart', (e) => { e.preventDefault(); joyStart(e); }, { passive: false });
joyEl.addEventListener('touchmove',  (e) => { e.preventDefault(); joyMove(e); },  { passive: false });
joyEl.addEventListener('touchend',   (e) => { e.preventDefault(); joyEnd(); },    { passive: false });
joyEl.addEventListener('touchcancel', joyEnd);
joyEl.addEventListener('mousedown', joyStart);
window.addEventListener('mousemove', joyMove);
window.addEventListener('mouseup', () => { if (joy.active) joyEnd(); });

/* ---- touch buttons ------------------------------------------------------ */

const jumpBtn = document.getElementById('jumpBtn');
const useBtn  = document.getElementById('useBtn');

const pressJump = (e) => { e.preventDefault(); audio.unlock(); input.jump = true; };
jumpBtn.addEventListener('touchstart', pressJump, { passive: false });
jumpBtn.addEventListener('mousedown', pressJump);

const pressUse = (e) => { e.preventDefault(); audio.unlock(); tryInteract(); };
useBtn.addEventListener('touchstart', pressUse, { passive: false });
useBtn.addEventListener('mousedown', pressUse);

/* ============================================================================
   11. PHYSICS & COLLISION
   ========================================================================== */

const vel = V(0, 0, 0);
let vy = 0;
let grounded = true;
let walkPhase = 0;
const anim = { jumpB: 0, reach: 0, squash: 0 };

const wish = V();

function stepPlayer(dt) {
  /* --- desired direction ------------------------------------------------
     Deliberately world-relative, not camera-relative. The camera follows the
     stickman's facing, and the stickman turns to face wherever he is going —
     so deriving the input basis from the camera closes a feedback loop and he
     spirals. The camera is yaw-limited to the hall axis (see updateCamera),
     which keeps "W" pointing into the screen anyway.                       */
  wish.set(0, 0, 0);

  if (!busy && !guideOpen) {
    const k = readKeys();
    let ix = k.x, iz = k.z;
    if (joy.active) { ix += joy.x; iz += -joy.y; }

    if (ix || iz) {
      input.navTarget = null;
      input.pendingDoor = null;
      wish.set(ix, 0, -iz);                       // +iz means "into the hall" (-Z)
      if (wish.lengthSq() > 1) wish.normalize();
    } else if (input.navTarget) {
      const to = input.navTarget.clone().sub(player.position);
      to.y = 0;
      const dist = to.length();
      if (dist < 0.16) {
        input.navTarget = null;
      } else {
        // ease off near the target so he doesn't skid past it
        wish.copy(to).normalize().multiplyScalar(clamp(dist / 1.1, 0.25, 1));
      }
    }
  }

  /* --- horizontal integration ------------------------------------------ */
  const airFactor = grounded ? 1 : 0.42;
  vel.addScaledVector(wish, ACCEL * airFactor * dt);

  if (wish.lengthSq() < 1e-6) {
    const f = Math.exp(-FRICTION * (grounded ? 1 : 0.25) * dt);
    vel.x *= f; vel.z *= f;
    if (vel.lengthSq() < 0.0004) vel.set(0, 0, 0);
  }

  const sp = Math.hypot(vel.x, vel.z);
  if (sp > MAX_SPEED) { vel.x = (vel.x / sp) * MAX_SPEED; vel.z = (vel.z / sp) * MAX_SPEED; }

  if (!busy) {
    player.position.x += vel.x * dt;
    player.position.z += vel.z * dt;
  }

  /* --- jump / gravity --------------------------------------------------- */
  if (input.jump) {
    input.jump = false;
    if (grounded && !busy && !guideOpen) {
      vy = JUMP_V;
      grounded = false;
      audio.jump();                       // full volume, by design
      dismissHint();
    }
  }

  if (!grounded) {
    vy -= GRAVITY * dt;
    player.position.y += vy * dt;
    if (player.position.y <= 0) {
      player.position.y = 0;
      grounded = true;
      anim.squash = 1;
      audio.land();
      vy = 0;
    }
  }

  /* --- arrival at a clicked door ---------------------------------------- */
  // Held back until he's actually on the ground, so the open-door animation
  // never plays mid-jump.
  if (input.pendingDoor && !input.navTarget && grounded && !busy) {
    const d = input.pendingDoor;
    input.pendingDoor = null;
    openDoor(d);
  }

  /* --- collision -------------------------------------------------------- */
  // Skipped during a cutscene: GSAP owns the position then, and the swinging
  // leaf would otherwise shove him off his mark.
  if (!busy) resolveCollisions();

  /* --- facing ----------------------------------------------------------- */
  const speed = Math.hypot(vel.x, vel.z);
  if (speed > 0.25 && !busy) {
    const want = Math.atan2(vel.x, vel.z);
    player.rotation.y += angleDelta(player.rotation.y, want) *
                         Math.min(1, TURN_RATE * dt);
  }

  /* --- animation state -------------------------------------------------- */
  const speedN = speed / MAX_SPEED;
  if (grounded) {
    const before = walkPhase;
    walkPhase += speed * dt * 3.5;
    // footstep on each pass through the bottom of the stride
    if (speed > 0.6 && Math.floor(before / Math.PI) !== Math.floor(walkPhase / Math.PI)) {
      audio.step();
    }
  }

  anim.jumpB = damp(anim.jumpB, grounded ? 0 : 1, 13, dt);
  anim.squash = damp(anim.squash, 0, 11, dt);

  poseRig(speedN, dt);
  updateShadow();
}

function resolveCollisions() {
  const p = player.position;

  // room shell
  if (p.x < -HW + PLAYER_R) { p.x = -HW + PLAYER_R; if (vel.x < 0) vel.x = 0; }
  if (p.x > HW - PLAYER_R)  { p.x = HW - PLAYER_R;  if (vel.x > 0) vel.x = 0; }
  if (p.z > Z_NEAR - PLAYER_R) { p.z = Z_NEAR - PLAYER_R; if (vel.z > 0) vel.z = 0; }
  if (p.z < Z_FAR + PLAYER_R)  { p.z = Z_FAR + PLAYER_R;  if (vel.z < 0) vel.z = 0; }

  // stanchion posts
  for (const c of circleColliders) {
    const dx = p.x - c.x, dz = p.z - c.z;
    const min = c.r + PLAYER_R;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      p.x = c.x + nx * min;
      p.z = c.z + nz * min;
      const into = vel.x * nx + vel.z * nz;
      if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
    }
  }

  // door leaves that are currently swung open
  for (const s of segColliders) {
    const abx = s.bx - s.ax, abz = s.bz - s.az;
    const len2 = abx * abx + abz * abz;
    const t = len2 > 1e-8
      ? clamp(((p.x - s.ax) * abx + (p.z - s.az) * abz) / len2, 0, 1)
      : 0;
    const qx = s.ax + abx * t, qz = s.az + abz * t;
    const dx = p.x - qx, dz = p.z - qz;
    const min = s.r + PLAYER_R;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      p.x = qx + nx * min;
      p.z = qz + nz * min;
      const into = vel.x * nx + vel.z * nz;
      if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
    }
  }
}

/** Rebuild segment colliders for any leaf that has swung into the room. */
const _hingeW = new THREE.Vector3();
const _tipW = new THREE.Vector3();

function updateDoorColliders() {
  segColliders.length = 0;
  for (const d of doors) {
    const open = Math.abs(d.hinge.rotation.y);
    if (open < 0.12) continue;
    d.hinge.getWorldPosition(_hingeW);
    d.tipRef.getWorldPosition(_tipW);
    segColliders.push({
      ax: _hingeW.x, az: _hingeW.z,
      bx: _tipW.x,  bz: _tipW.z,
      r: 0.14
    });
  }
}

/* ---- posing ------------------------------------------------------------- */

function poseRig(speedN, dt) {
  const w = walkPhase;
  const jb = anim.jumpB;
  const rc = anim.reach;
  const amp = 0.42 + 0.42 * speedN;

  // a tiny bit of noise on every joint keeps the drawing alive
  const boil = () => (Math.sin(w * 13.1 + performance.now() * 0.004) * 0.012);

  for (const [key, phase] of [['L', 0], ['R', Math.PI]]) {
    const { thigh, shin } = rig.legs[key];
    const s = Math.sin(w + phase);
    const walkThigh = s * amp;
    const walkShin = Math.max(0, Math.sin(w + phase + 1.15)) * (0.3 + 0.75 * speedN);

    thigh.rotation.x = lerp(walkThigh, -0.85 + phase * 0.06, jb) + boil();
    shin.rotation.x  = lerp(walkShin, 1.55, jb);
    thigh.rotation.z = (key === 'L' ? -1 : 1) * 0.035;
  }

  for (const [key, phase] of [['L', Math.PI], ['R', 0]]) {
    const { up, fore } = rig.arms[key];
    const s = Math.sin(w + phase);
    const walkUp = -s * (0.3 + 0.34 * speedN);
    const walkFore = 0.22 + 0.3 * Math.max(0, Math.sin(w + phase + 0.5));

    let ux = lerp(walkUp, -2.35, jb);
    let fx = lerp(walkFore, 0.5, jb);

    if (key === 'R' && rc > 0.001) {         // reaching for the handle
      ux = lerp(ux, -1.62, rc);
      fx = lerp(fx, -0.22, rc);
    }
    up.rotation.x = ux + boil();
    fore.rotation.x = fx;
    // Splay outward, away from the body. Rotating +Z swings a limb toward +X,
    // so the LEFT arm needs a negative angle — get this backwards and the arms
    // fold across the torso and he reads as a spider.
    up.rotation.z = (key === 'L' ? -1 : 1) * (0.26 + 0.1 * speedN);
  }

  // lean into the walk, straighten up in the air, tip forward to push a door
  rig.torso.rotation.x = -(0.04 + 0.17 * speedN) + jb * 0.1 - rc * 0.16;
  rig.torso.rotation.z = Math.sin(w) * 0.035 * speedN;
  rig.head.rotation.z = Math.sin(w + 0.6) * 0.06 * speedN;
  rig.head.rotation.x = rc * 0.12;

  // vertical bob + landing squash
  const bob = Math.abs(Math.sin(w)) * 0.045 * speedN;
  rig.bodyRoot.position.y = bob - anim.squash * 0.16;
  rig.bodyRoot.scale.set(
    1 + anim.squash * 0.1,
    1 - anim.squash * 0.14,
    1 + anim.squash * 0.1
  );
}

function updateShadow() {
  shadow.position.x = player.position.x;
  shadow.position.z = player.position.z;
  const h = player.position.y;
  const k = clamp(1 - h / 2.2, 0.35, 1);
  shadow.scale.setScalar(0.72 + k * 0.4);
  shadow.material.opacity = 0.16 + k * 0.44;
}

/* ============================================================================
   12. CAMERA RIG
   ========================================================================== */

const camDesired = V();
const camLookAt = V(0, 1.4, 0);
const camLookTarget = V();
let camPush = 0;                    // extra dolly toward a door during a cutscene

let lookBias = 0;                   // aim lower on tall screens (set in onResize)
const HALL_YAW = Math.PI;           // yaw = PI looks down -Z, into the hall
const CAM_YAW_LIMIT = 0.78;         // ±45°: the camera leans, it never spins
let camYaw = HALL_YAW;

function updateCamera(dt) {
  const back = 8.4 + camPush;
  const high = 3.35;

  // The camera tracks the stickman's facing, but only within a band around the
  // hall axis. That keeps the shot pointing down the gallery the way the
  // reference photo does, and — because it can never swing behind the player —
  // it also keeps "forward" meaning the same thing on screen all game.
  const want = HALL_YAW + clamp(
    angleDelta(HALL_YAW, player.rotation.y), -CAM_YAW_LIMIT, CAM_YAW_LIMIT
  );
  camYaw += angleDelta(camYaw, want) * (1 - Math.exp(-3.6 * dt));

  const bx = Math.sin(camYaw), bz = Math.cos(camYaw);

  camDesired.set(
    player.position.x - bx * back,
    high + player.position.y * 0.4,
    player.position.z - bz * back
  );

  // keep the camera inside the building
  camDesired.x = clamp(camDesired.x, -HW + 0.7, HW - 0.7);
  camDesired.z = clamp(camDesired.z, Z_FAR + 0.7, Z_NEAR - 0.7);
  camDesired.y = clamp(camDesired.y, 1.1, RIDGE_H - 0.5);

  camera.position.x = damp(camera.position.x, camDesired.x, 5.0, dt);
  camera.position.y = damp(camera.position.y, camDesired.y, 4.0, dt);
  camera.position.z = damp(camera.position.z, camDesired.z, 5.0, dt);

  camLookTarget.set(
    player.position.x + bx * 3.4,
    player.position.y * 0.55 + 1.6 - lookBias,
    player.position.z + bz * 3.4
  );
  camLookAt.x = damp(camLookAt.x, camLookTarget.x, 6.5, dt);
  camLookAt.y = damp(camLookAt.y, camLookTarget.y, 6.5, dt);
  camLookAt.z = damp(camLookAt.z, camLookTarget.z, 6.5, dt);
  camera.lookAt(camLookAt);
}

/* ============================================================================
   13. DOOR INTERACTION + MODAL
   ========================================================================== */

const promptEl = document.getElementById('prompt');
const promptName = document.getElementById('promptName');
const counterEl = document.getElementById('counter');
const counterText = document.getElementById('counterText');

const modalLayer = document.getElementById('modalLayer');
const modalScrim = document.getElementById('modalScrim');
const modalPaper = document.getElementById('modalPaper');
const modalTitle = document.getElementById('modalTitle');
const modalText = document.getElementById('modalText');
const modalEyebrow = document.getElementById('modalEyebrow');
const modalStatus = document.getElementById('modalStatus');
const modalStatusText = document.getElementById('modalStatusText');
const modalGo = document.getElementById('modalGo');
const modalUrl = document.getElementById('modalUrl');

let nearDoor = null;
let activeDoor = null;
let visitedCount = 0;
let autoOpenTimer = 0;

function findNearDoor() {
  let best = null, bestD = REACH_DIST;
  for (const d of doors) {
    if (d.isOpen) continue;
    const dx = player.position.x - d.anchor.x;
    const dz = player.position.z - d.anchor.z;
    const dist = Math.hypot(dx, dz);
    if (dist < bestD) { bestD = dist; best = d; }
  }
  return best;
}

const _proj = new THREE.Vector3();

function updatePrompt() {
  nearDoor = busy ? null : findNearDoor();

  // highlight the floor ring of whichever door you're standing at
  for (const d of doors) {
    const want = d === nearDoor ? 0.85 : (d.visited ? 0.16 : 0.3);
    d.ringMat.opacity += (want - d.ringMat.opacity) * 0.18;
  }

  if (!nearDoor) {
    promptEl.classList.remove('is-on');
    useBtn.classList.remove('is-on');
    return;
  }

  promptName.textContent = nearDoor.name;
  promptEl.classList.add('is-on');
  useBtn.classList.add('is-on');

  // Pin the prompt just above the door's sign, but keep it out of the strips
  // the logo and the top-right controls live in.
  _proj.set(nearDoor.anchor.x, DOOR_H + 1.55, nearDoor.anchor.z).project(camera);
  const w = window.innerWidth, h = window.innerHeight;
  const px = (_proj.x * 0.5 + 0.5) * w;
  const py = (-_proj.y * 0.5 + 0.5) * h;
  promptEl.style.left = `${clamp(px, 100, w - 100)}px`;
  promptEl.style.top = `${clamp(py, 108, h - 90)}px`;
}

function tryInteract() {
  if (busy || guideOpen || !grounded) return;
  const d = findNearDoor();
  if (d) openDoor(d);
}

/** The full open-the-door cutscene. */
function openDoor(door) {
  if (busy || door.isOpen) return;
  busy = true;
  activeDoor = door;
  document.body.classList.add('is-busy');
  promptEl.classList.remove('is-on');
  useBtn.classList.remove('is-on');
  dismissHint();

  vel.set(0, 0, 0);
  input.navTarget = null;
  input.pendingDoor = null;

  // Face the middle of the doorway from where he'll be standing, not from
  // where he happens to be right now — he's about to be moved onto the marker.
  const yawToDoor = Math.atan2(
    (door.side === 'L' ? -HW : HW) - door.anchor.x,
    door.z - door.anchor.z
  );

  const camProxy = { v: 0 };
  const tl = gsap.timeline();

  // walk the last step onto the marker and square up to the door
  tl.to(player.position, {
    x: door.anchor.x, z: door.anchor.z,
    duration: 0.42, ease: 'power2.out'
  }, 0);
  tl.to(player.rotation, {
    y: player.rotation.y + angleDelta(player.rotation.y, yawToDoor),
    duration: 0.36, ease: 'power2.out'
  }, 0);

  // reach out
  tl.to(anim, { reach: 1, duration: 0.26, ease: 'power2.out' }, 0.28);

  // …and push
  tl.call(() => audio.creak(0.95, true), null, 0.52);
  tl.to(door.hinge.rotation, {
    y: OPEN_ANG, duration: 1.0, ease: 'power2.out'
  }, 0.52);
  tl.to(door.glowMat, { opacity: 0.94, duration: 0.75, ease: 'power2.in' }, 0.6);
  tl.to(anim, { reach: 0, duration: 0.45, ease: 'power2.inOut' }, 0.78);

  // lean the camera in
  tl.to(camProxy, {
    v: -1.3, duration: 0.9, ease: 'power2.out',
    onUpdate() { camPush = camProxy.v; }
  }, 0.5);

  tl.call(() => {
    door.isOpen = true;
    showModal(door);
  }, null, 1.18);
}

function closeDoor(door) {
  const camProxy = { v: camPush };
  const tl = gsap.timeline();
  tl.call(() => audio.creak(0.8, false), null, 0.05);
  tl.to(door.hinge.rotation, { y: 0, duration: 0.85, ease: 'power2.inOut' }, 0);
  tl.to(door.glowMat, { opacity: 0, duration: 0.5, ease: 'power2.out' }, 0);
  tl.to(camProxy, {
    v: 0, duration: 0.7, ease: 'power2.out',
    onUpdate() { camPush = camProxy.v; }
  }, 0);
  tl.call(() => {
    door.isOpen = false;
    camPush = 0;
    busy = false;
    activeDoor = null;
    document.body.classList.remove('is-busy');
  }, null, 0.86);
}

/* ---- the popup ---------------------------------------------------------- */

function showModal(door) {
  modalEyebrow.textContent =
    `Door ${String(door.index + 1).padStart(2, '0')} · IBSU Entrant`;
  modalTitle.textContent = door.name;
  modalText.textContent = door.blurb;
  modalGo.href = door.url;
  modalUrl.textContent = door.url;

  modalStatus.dataset.state = 'pending';
  modalStatusText.textContent = 'Opening a new tab…';

  modalLayer.classList.add('is-open');
  modalLayer.setAttribute('aria-hidden', 'false');
  audio.ui();

  gsap.fromTo(modalScrim, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power2.out' });
  gsap.fromTo(modalPaper,
    { opacity: 0, y: 26, rotation: -3.2, scale: 0.93 },
    { opacity: 1, y: 0, rotation: -0.8, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }
  );

  // Open the tab automatically — but a beat late, so the popup has time to
  // land on screen before the new tab steals focus. We're still well inside
  // the browser's transient-activation window from the keypress/click that
  // started all this, so the pop-up blocker stays happy.
  clearTimeout(autoOpenTimer);
  autoOpenTimer = setTimeout(() => {
    let win = null;
    try {
      win = window.open(door.url, '_blank');
      if (win) win.opener = null;      // never hand the new tab a live opener
    } catch (_) { win = null; }

    if (win) {
      modalStatus.dataset.state = 'ok';
      modalStatusText.textContent = 'Opened in a new tab.';
    } else {
      modalStatus.dataset.state = 'blocked';
      modalStatusText.textContent = 'Your browser blocked the pop-up — use the button below.';
    }
  }, 850);

  if (!door.visited) {
    door.visited = true;
    visitedCount++;
    counterText.textContent = `${visitedCount} / ${doors.length}`;
    counterEl.classList.remove('is-pop');
    void counterEl.offsetWidth;
    counterEl.classList.add('is-pop');
    markSignVisited(door);
  }

  setTimeout(() => modalGo.focus({ preventScroll: true }), 520);
}

/** A hand-drawn tick scratched onto the sign once you've been through. */
function markSignVisited(door) {
  const tick = inkPolyline([V(-0.22, 0, 0), V(-0.05, -0.17, 0), V(0.3, 0.22, 0)]);
  tick.position.set(1.24, 0.02, 0.03);
  tick.scale.setScalar(0.9);
  door.sign.add(tick);
  gsap.fromTo(tick.scale, { x: 0.01, y: 0.01, z: 0.01 },
    { x: 0.9, y: 0.9, z: 0.9, duration: 0.45, ease: 'back.out(2)' });
}

function hideModal() {
  if (!modalLayer.classList.contains('is-open')) return;
  clearTimeout(autoOpenTimer);           // don't fire an open we no longer want
  gsap.to(modalScrim, { opacity: 0, duration: 0.25, ease: 'power2.in' });
  gsap.to(modalPaper, {
    opacity: 0, y: 18, scale: 0.95, duration: 0.28, ease: 'power2.in',
    onComplete() {
      modalLayer.classList.remove('is-open');
      modalLayer.setAttribute('aria-hidden', 'true');
      if (activeDoor) closeDoor(activeDoor);
    }
  });
}

/* ---- help modal --------------------------------------------------------- */

const helpLayer = document.getElementById('helpLayer');
const helpScrim = document.getElementById('helpScrim');
const helpPaper = helpLayer.querySelector('.paper');
const helpEyebrow = document.getElementById('helpEyebrow');
const helpOkLabel = document.getElementById('helpOkLabel');
const guideDoors = document.getElementById('guideDoors');

const SEEN_KEY = 'ibsu-gallery-guide-seen';

/** Best-effort — private browsing can make localStorage throw on access. */
function hasSeenGuide() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (_) { return false; }
}
function rememberGuide() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch (_) { /* no harm */ }
}

/**
 * The six doors listed as a menu, so the guide answers "where can I go?"
 * as well as "which keys?". Built from DOOR_DEFS so it can never drift out
 * of sync with the room.
 */
function buildGuideDoors() {
  guideDoors.innerHTML = '';
  for (const d of doors) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'door-chip';
    chip.dataset.side = d.side === 'L' ? 'LEFT' : 'RIGHT';
    chip.dataset.visited = String(d.visited);
    chip.textContent = d.name;
    chip.addEventListener('click', () => {
      hideHelp();
      window.IBSUGallery.goToDoor(d.name);
    });
    guideDoors.appendChild(chip);
  }
}

function showHelp() {
  buildGuideDoors();
  guideOpen = true;
  const first = !hasSeenGuide();
  helpEyebrow.textContent = first ? 'Before you set off' : 'A very short manual';
  helpOkLabel.textContent = first ? 'Start exploring' : 'Got it';

  helpLayer.classList.add('is-open');
  helpLayer.setAttribute('aria-hidden', 'false');
  audio.ui();
  gsap.fromTo(helpScrim, { opacity: 0 }, { opacity: 1, duration: 0.3 });
  gsap.fromTo(helpPaper,
    { opacity: 0, y: 26, rotation: 2.6, scale: 0.93 },
    { opacity: 1, y: 0, rotation: 0.6, scale: 1, duration: 0.5, ease: 'back.out(1.5)' });
}

function hideHelp() {
  if (!helpLayer.classList.contains('is-open')) return;
  guideOpen = false;
  rememberGuide();
  gsap.to(helpScrim, { opacity: 0, duration: 0.22 });
  gsap.to(helpPaper, {
    opacity: 0, y: 16, scale: 0.95, duration: 0.24,
    onComplete() {
      helpLayer.classList.remove('is-open');
      helpLayer.setAttribute('aria-hidden', 'true');
    }
  });
}

function closeTopModal() {
  if (helpLayer.classList.contains('is-open')) hideHelp();
  else hideModal();
}

/* ============================================================================
   14. UI WIRING
   ========================================================================== */

/** Wobbly hand-drawn rectangle for the modal borders. */
function sketchPaperPath(w, h, seed) {
  const rnd = mulberry32(seed);
  const pts = [];
  const edge = (x0, y0, x1, y1, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      pts.push([
        x0 + (x1 - x0) * t + (rnd() - 0.5) * 4.5,
        y0 + (y1 - y0) * t + (rnd() - 0.5) * 4.5
      ]);
    }
  };
  edge(6, 6, w - 6, 6, 10);
  edge(w - 6, 6, w - 6, h - 6, 8);
  edge(w - 6, h - 6, 6, h - 6, 10);
  edge(6, h - 6, 6, 6, 8);
  return 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L ') + ' Z';
}

document.getElementById('paperEdgePath').setAttribute('d', sketchPaperPath(400, 300, 11));
document.getElementById('helpEdgePath').setAttribute('d', sketchPaperPath(400, 300, 29));

document.getElementById('modalClose').addEventListener('click', hideModal);
document.getElementById('modalBack').addEventListener('click', hideModal);
modalScrim.addEventListener('click', hideModal);

document.getElementById('helpClose').addEventListener('click', hideHelp);
document.getElementById('helpOk').addEventListener('click', hideHelp);
helpScrim.addEventListener('click', hideHelp);
document.getElementById('helpBtn').addEventListener('click', () => { audio.unlock(); showHelp(); });

// The Go button is a real anchor, so this click always opens the tab — and it
// cancels the pending auto-open so the impatient don't get two of them.
modalGo.addEventListener('click', () => {
  clearTimeout(autoOpenTimer);
  modalStatus.dataset.state = 'ok';
  modalStatusText.textContent = 'Opened in a new tab.';
});

const soundBtn = document.getElementById('soundBtn');
soundBtn.addEventListener('click', () => {
  audio.unlock();
  audio.muted = !audio.muted;
  soundBtn.setAttribute('aria-pressed', String(!audio.muted));
});

/* ---- resize ------------------------------------------------------------- */

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const aspect = w / h;

  // Phones get a lower ceiling — there is a lot of geometry in this hall and
  // a 3x buffer buys nothing on a 6" screen.
  const dprCap = isTouch ? 1.6 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  renderer.setSize(w, h, false);

  // Hold the *horizontal* field of view roughly constant, so a narrow phone
  // screen widens its vertical FOV instead of cropping the hall away.
  const targetH = THREE.MathUtils.degToRad(78);
  let vFov = 2 * Math.atan(Math.tan(targetH / 2) / Math.max(aspect, 0.35));
  vFov = clamp(THREE.MathUtils.radToDeg(vFov), 48, 80);

  // A portrait phone gets a much taller frame, and left alone it fills the top
  // half with roof. Tilt the aim down so the extra height buys floor and doors.
  lookBias = aspect < 0.9 ? clamp((0.9 - aspect) * 2.6, 0, 1.5) : 0;

  camera.fov = vFov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

/* ============================================================================
   15. MAIN LOOP
   ========================================================================== */

const clock = new THREE.Clock();
let running = false;

/**
 * Physics runs on a fixed 60 Hz sub-step rather than on the frame delta.
 * Simply clamping the delta makes a slow device run the whole game in slow
 * motion — the stickman covers less ground per second on a cheap phone than on
 * a desktop. Sub-stepping keeps his speed identical down to ~8 fps, and the
 * step budget stops a long stall (an alt-tab, a stolen focus) from being
 * "caught up" in one enormous lurch through a wall.
 */
const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 8;
let accumulator = 0;

function tick() {
  if (!running) return;

  const frameDt = Math.min(clock.getDelta(), 0.25);

  // The guide is a real modal: input doesn't reach the game, so the scene is
  // static behind it. Stop redrawing — a live canvas under a full-screen
  // backdrop-filter forces the compositor to re-blur every single frame, which
  // is the most expensive thing on the page and buys nothing here.
  if (guideOpen) return;

  boilTime.value += frameDt;

  accumulator += frameDt;
  let steps = 0;
  while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
    stepPlayer(FIXED_DT);
    accumulator -= FIXED_DT;
    steps++;
  }
  if (steps === MAX_SUBSTEPS) accumulator = 0;   // too far behind; drop the debt

  updateDoorColliders();
  updateCamera(frameDt);
  updatePrompt();

  renderer.render(scene, camera);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) clock.getDelta();          // swallow the gap
});

/* ============================================================================
   15b. PUBLIC API
   ----------------------------------------------------------------------------
   A small handle on the game for anything outside it — a nav menu that should
   walk the stickman to a door, an analytics hook, or an automated test.
   ========================================================================== */

window.IBSUGallery = {
  /** Walk the stickman to a door and open it. Accepts a name or an index. */
  goToDoor(which) {
    const door = typeof which === 'number'
      ? doors[which]
      : doors.find(d => d.name.toLowerCase() === String(which).toLowerCase());
    if (!door || busy) return false;
    // The guide blocks input, so asking for a door while it's up would
    // otherwise queue a walk that never happens. Get it out of the way.
    if (guideOpen) hideHelp();
    input.navTarget = door.anchor.clone();
    input.pendingDoor = door;
    dismissHint();
    return true;
  },

  /** Teleport — used by the "skip the walk" path and by tests. */
  placeAt(x, z) {
    player.position.x = clamp(x, -HW + PLAYER_R, HW - PLAYER_R);
    player.position.z = clamp(z, Z_FAR + PLAYER_R, Z_NEAR - PLAYER_R);
    vel.set(0, 0, 0);
    input.navTarget = null;
    input.pendingDoor = null;
  },

  get doors() {
    return doors.map(d => ({
      name: d.name, url: d.url, visited: d.visited,
      x: d.anchor.x, z: d.anchor.z
    }));
  },

  get state() {
    return {
      x: player.position.x, y: player.position.y, z: player.position.z,
      grounded, busy, visited: visitedCount,
      near: nearDoor ? nearDoor.name : null
    };
  },

  jump() { input.jump = true; },
  interact: tryInteract,
  setMuted(v) { audio.muted = !!v; soundBtn.setAttribute('aria-pressed', String(!v)); }
};

/* ============================================================================
   16. BOOT
   ========================================================================== */

const preloader = document.getElementById('preloader');
const preloaderFill = document.getElementById('preloaderFill');
const preloaderNote = document.getElementById('preloaderNote');

function progress(v, note) {
  preloaderFill.style.width = `${Math.round(v * 100)}%`;
  if (note) preloaderNote.textContent = note;
}

const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

async function boot() {
  progress(0.05, 'sharpening the pencils');
  await nextFrame();

  // The signs and the wall text are baked into canvases, so the handwriting
  // fonts have to be resident before we draw them.
  progress(0.15, 'finding the handwriting');
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('700 116px "Caveat"'),
        document.fonts.load('700 128px "Caveat"'),
        document.fonts.load('300 30px "Kalam"'),
        document.fonts.load('400 34px "Kalam"'),
        document.fonts.ready
      ]),
      new Promise(r => setTimeout(r, 4000))     // never hang on a slow CDN
    ]);
  } catch (_) { /* fall back to the generic cursive stack */ }

  progress(0.32, 'laying the floor');
  await nextFrame();
  buildFloor();
  buildEndWalls();

  progress(0.48, 'raising the roof');
  await nextFrame();
  buildCeiling();
  buildSideWall('L');
  buildSideWall('R');

  progress(0.64, 'hanging the pictures');
  await nextFrame();
  buildWallArt();
  buildStanchions();

  progress(0.82, 'fitting six doors');
  await nextFrame();
  DOOR_DEFS.forEach(buildDoor);

  progress(0.94, 'inking the stickman');
  onResize();
  await nextFrame();

  // compile shaders before the first visible frame so we don't stutter
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  await nextFrame();

  progress(1, 'ready');

  running = true;
  clock.getDelta();
  renderer.setAnimationLoop(tick);

  await new Promise(r => setTimeout(r, 420));

  gsap.to(preloader, {
    opacity: 0, duration: 0.7, ease: 'power2.inOut',
    onStart() { preloader.classList.add('is-gone'); },
    onComplete() { preloader.style.display = 'none'; }
  });

  // First visit: open the guide once the hall is on screen, so nobody has to
  // guess which keys do what or go hunting for the "?" button. Afterwards it
  // stays out of the way and only opens on request.
  if (!hasSeenGuide()) {
    setTimeout(showHelp, 900);
  } else {
    setTimeout(dismissHint, 14000);
  }
}

boot();
