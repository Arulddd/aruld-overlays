// Shared live-update helper for the overlays.
// Connects to the local server and calls onState(state) on every change.
// Bump this whenever the overlay files change
const OVERLAY_VERSION = 12;

function connectLive(onState) {
  let es, last = null;
  // re-run once fonts finish loading, so text that auto-shrinks to fit is measured with the right font
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { if (last) try { onState(last); } catch {} });
  function open() {
    const page = (location.pathname.split('/').pop() || 'page').replace('.html', '') + (/[?&]preview=1/.test(location.search) ? '-preview' : '');
    es = new EventSource(`/api/events?page=${encodeURIComponent(page)}&v=${OVERLAY_VERSION}`);
    // If the server was restarted (e.g. after an update), reload so OBS picks up the new files
    es.addEventListener('boot', e => {
      if (window._bootId && window._bootId !== e.data) location.reload();
      window._bootId = e.data;
    });
    es.onmessage = e => { try { const st = JSON.parse(e.data); last = st; applyTheme(st.theme); onState(st); } catch (err) { console.error(err); } };
    es.onerror = () => { es.close(); setTimeout(open, 2000); };
  }
  open();
}

function seriesScore(s) {
  let a = 0, b = 0;
  (s.maps || []).forEach(m => { if (m.winner === 'A') a++; else if (m.winner === 'B') b++; });
  return { a, b };
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function logoHTML(team, size, cls = '') {
  if (team.logo) return `<img class="logo-img ${cls}" src="logos/${encodeURIComponent(team.logo)}" style="width:${size}px;height:${size}px" alt="">`;
  const t = esc((team.tag || team.name || '?').slice(0, 3).toUpperCase());
  return `<div class="logo-fallback ${cls}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .42)}px">${t}</div>`;
}

// Caster's own branding: their logo if set, otherwise their name as text.
function casterHTML(s, height) {
  if (s.casterLogo) return `<img class="caster-logo" src="brand/${encodeURIComponent(s.casterLogo)}" style="height:${height}px" alt="${esc(s.caster)}">`;
  return `<span class="caster-name" style="font-size:${Math.round(height * .62)}px">${esc(s.caster || 'Caster')}</span>`;
}

const MODE_SHORT = { 'Hardpoint': 'HP', 'Search & Destroy': 'SND', 'Hijack': 'HIJACK', 'Control': 'CTRL', 'Overload': 'OVERLOAD' };

// Shrinks an element's font until its text fits on one line.
function fitText(el, maxPx, minPx) {
  el.style.whiteSpace = 'nowrap';
  el.style.fontSize = maxPx + 'px';
  let size = maxPx;
  while (el.scrollWidth > el.clientWidth && size > minPx) { size -= 1; el.style.fontSize = size + 'px'; }
}

// ---- Look & feel (colours, pattern, card shape, glow) ----
const DEFAULT_THEME = { accent: '#1e9bff', alpha: '#2341d3', bravo: '#c11722', glow: 100, pattern: 'grid', shape: 'clipped', scan: true, layout: 'hvm', header: true, vs: 'full', fontHead: 'Teko', fontText: 'Rajdhani' };
// Built-in fonts (files in fonts/, declared in common.css). Uploaded fonts are stored as "file:<name>".
const BUILTIN_FONTS = ['Teko', 'Rajdhani', 'Oswald', 'Bebas Neue', 'Barlow Condensed', 'Saira Condensed', 'Anton', 'Russo One', 'Orbitron', 'Exo 2', 'Chakra Petch', 'Montserrat'];
const _loadedFonts = {};
function fontStack(choice, fallback) {
  if (typeof choice === 'string' && choice.startsWith('file:')) {
    const file = choice.slice(5), fam = 'UserFont-' + file.replace(/[^\w]/g, '_');
    if (!_loadedFonts[fam]) {
      const st = document.createElement('style');
      st.textContent = `@font-face { font-family: '${fam}'; font-weight: 100 900; font-display: block; src: url('userfonts/${encodeURIComponent(file)}'); }`;
      document.head.appendChild(st); _loadedFonts[fam] = true;
    }
    return `'${fam}', '${fallback}', sans-serif`;
  }
  const name = BUILTIN_FONTS.includes(choice) ? choice : fallback;
  return `'${name}', '${fallback}', sans-serif`;
}
function hexRgb(h) {
  h = String(h || '').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return isNaN(n) || h.length !== 6 ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
const toHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
let _themeKey = '';
function applyTheme(theme) {
  const t = Object.assign({}, DEFAULT_THEME, theme || {});
  const key = JSON.stringify(t);
  if (key === _themeKey) return;
  _themeKey = key;
  const A = hexRgb(t.accent) || hexRgb(DEFAULT_THEME.accent), W = [255, 255, 255], K = [0, 0, 0];
  const bright = mix(A, W, .35), deep = mix(A, K, .55), label = mix(A, [223, 232, 240], .5);
  const al = hexRgb(t.alpha) || hexRgb(DEFAULT_THEME.alpha), br = hexRgb(t.bravo) || hexRgb(DEFAULT_THEME.bravo);
  const vars = {
    '--neon': toHex(A), '--neon-rgb': A.join(','),
    '--neon-bright': toHex(bright), '--bright-rgb': bright.join(','),
    '--neon-deep': toHex(deep), '--deep-rgb': deep.join(','),
    '--label': toHex(label), '--label-rgb': mix(A, W, .55).join(','),
    '--label-soft': toHex(mix(A, W, .72)), '--dim': toHex(mix(A, [16, 20, 24], .58)),
    '--tint-dark': toHex(mix(A, [2, 5, 10], .82)), '--tint-darker': toHex(mix(A, [3, 6, 11], .9)),
    '--alpha': toHex(al), '--alpha-hi': toHex(mix(al, W, .2)),
    '--bravo': toHex(br), '--bravo-hi': toHex(mix(br, W, .2)),
    '--gk': String(Math.max(0, Math.min(2, (Number(t.glow) || 0) / 100))),
    '--font-head': fontStack(t.fontHead, 'Teko'),
    '--font-text': fontStack(t.fontText, 'Rajdhani')
  };
  const root = document.documentElement.style;
  for (const k in vars) root.setProperty(k, vars[k]);
  const apply = () => {
    document.body.dataset.pattern = t.pattern || 'grid';
    document.body.dataset.shape = t.shape || 'clipped';
    document.body.dataset.scan = t.scan === false ? 'off' : 'on';
    document.body.dataset.layout = /^(?=.*h)(?=.*v)(?=.*m)[hvm]{3}$/.test(t.layout) ? t.layout : 'hvm';
    document.body.dataset.header = t.header === false ? 'off' : 'on';
    document.body.dataset.vs = t.vs === 'compact' ? 'compact' : 'full';
  };
  document.body ? apply() : document.addEventListener('DOMContentLoaded', apply);
}
