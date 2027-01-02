// Shared live-update helper for the overlays.
// Connects to the local server and calls onState(state) on every change.
// Bump this whenever the overlay files change
const OVERLAY_VERSION = 17;

// Problem reports: if an image won't load or the page hits an error (e.g. inside OBS's built-in browser),
// tell the server so the control panel can show exactly what went wrong.
const reportIssue = (() => {
  const sent = new Set();
  const page = (location.pathname.split('/').pop() || 'page').replace('.html', '') + (/[?&]preview=1/.test(location.search) ? '-preview' : '');
  return msg => {
    msg = String(msg || '').slice(0, 300);
    if (!msg || sent.has(msg) || sent.size > 20) return; sent.add(msg);
    try { fetch('/api/overlay-issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page, msg }) }).catch(() => {}); } catch (e) {}
  };
})();
window.addEventListener('error', e => {
  const t = e.target;
  if (t && t !== window && t.tagName === 'IMG') reportIssue('Image would not load: ' + decodeURIComponent(String(t.currentSrc || t.src || '').replace(location.origin, '')));
  else if (e.message) reportIssue('Page error: ' + e.message + (e.filename ? ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' : ''));
}, true);
window.addEventListener('unhandledrejection', e => reportIssue('Page error: ' + ((e.reason && e.reason.message) || e.reason)));

// One live connection to the panel. Uses a WebSocket (doesn't count towards the browser's limit of
// 6 connections per address - OBS with 6+ overlays used to stall), falling back to the old event stream.
function openLive(query, h) {
  let tries = 0;
  const parse = text => text.split('\n\n').forEach(block => {
    if (!block.trim()) return; let ev = 'message'; const data = [];
    block.split('\n').forEach(line => { if (line.startsWith('event: ')) ev = line.slice(7); else if (line.startsWith('data: ')) data.push(line.slice(6)); });
    if (data.length) h.event(ev, data.join('\n'));
  });
  function viaSSE() {
    const es = new EventSource('/api/events?' + query);
    es.onopen = () => h.open && h.open();
    es.onmessage = e => h.event('message', e.data);
    ['boot', 'diag'].forEach(n => es.addEventListener(n, e => h.event(n, e.data)));
    es.onerror = () => { es.close(); h.close && h.close(); setTimeout(start, 2000); };
  }
  function start() {
    if (typeof WebSocket === 'undefined') return viaSSE();
    let opened = false, ws;
    try { ws = new WebSocket(`ws://${location.host}/api/ws?${query}`); } catch (e) { return viaSSE(); }
    const giveUp = setTimeout(() => { if (!opened) { try { ws.close(); } catch (e) {} } }, 5000);
    ws.onopen = () => { opened = true; tries = 0; clearTimeout(giveUp); h.open && h.open(); };
    ws.onmessage = e => parse(String(e.data));
    ws.onclose = () => {
      clearTimeout(giveUp); h.close && h.close();
      if (!opened && ++tries >= 2) { tries = 0; return viaSSE(); }   // WebSockets not getting through here - use the old way
      setTimeout(start, 2000);
    };
  }
  start();
}

function connectLive(onState) {
  let last = null;
  // re-run once fonts finish loading, so text that auto-shrinks to fit is measured with the right font
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { if (last) try { onState(last); } catch {} });
  const page = (location.pathname.split('/').pop() || 'page').replace('.html', '') + (/[?&]preview=1/.test(location.search) ? '-preview' : '');
  openLive(`page=${encodeURIComponent(page)}&v=${OVERLAY_VERSION}`, { event(name, data) {
    // If the server was restarted (e.g. after an update), reload so OBS picks up the new files
    if (name === 'boot') { if (window._bootId && window._bootId !== data) location.reload(); window._bootId = data; return; }
    if (name === 'diag') return sendDiag(last);
    if (name !== 'message') return;
    try { const st = JSON.parse(data); last = st; applyTheme(st.theme); onState(st); } catch (err) { console.error(err); reportIssue('Page error: ' + err.message); }
  } });
}

// "Diagnose overlays" (control panel): report what this page can actually see and draw
function sendDiag(s) {
  const page = (location.pathname.split('/').pop() || 'page').replace('.html', '') + (/[?&]preview=1/.test(location.search) ? '-preview' : '');
  const hidden = el => { const why = []; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e);
    if (c.display === 'none') why.push((e.id || e.className || e.tagName) + ': display none'); if (c.visibility === 'hidden') why.push((e.id || e.className || e.tagName) + ': visibility hidden');
    if (parseFloat(c.opacity) < .05) why.push((e.id || e.className || e.tagName) + ': opacity ' + c.opacity); } return why.join('; '); };
  const box = el => { const r = el.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); };
  const imgs = [...document.images].map(i => ({ src: decodeURIComponent(i.getAttribute('src') || '').slice(0, 120), loaded: i.complete, natural: i.naturalWidth + 'x' + i.naturalHeight,
    box: box(i), hidden: hidden(i), filter: getComputedStyle(i).filter }));
  const bg = document.getElementById('bgimg');
  const out = { page, size: innerWidth + 'x' + innerHeight, dpr: devicePixelRatio, visible: document.visibilityState, bodyClass: document.body.className,
    state: s ? { casterLogo: s.casterLogo || '', matchupBg: s.matchupBg || '', eventImg: s.eventImg || '', caster: s.caster || '' } : 'no state yet',
    images: imgs, background: bg ? { css: getComputedStyle(bg).backgroundImage.slice(0, 160), box: box(bg), hidden: hidden(bg), filter: getComputedStyle(bg).filter } : 'none' };
  fetch('/api/diag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(out) }).catch(() => {});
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
// Event title: the uploaded image if there is one (sized to the text it replaces), otherwise the text
function eventHTML(s) {
  if (s.eventImg) return `<img class="evimg" src="brand/${encodeURIComponent(s.eventImg)}" alt="${esc(s.event || '')}" style="height:1.15em;width:auto;max-width:900px;object-fit:contain;vertical-align:middle;display:inline-block">`;
  return esc(s.event || '');
}
const isVideoFile = f => /\.(webm|mp4)$/i.test(String(f || ''));
function casterHTML(s, height) {
  if (s.casterLogo && isVideoFile(s.casterLogo))   // animated logo: plays on a loop, silent
    return `<video class="caster-logo" src="brand/${encodeURIComponent(s.casterLogo)}" style="height:${height}px" autoplay loop muted playsinline disablepictureinpicture></video>`;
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
const DEFAULT_THEME = { accent: '#1e9bff', alpha: '#2341d3', bravo: '#c11722', glow: 100, pattern: 'grid', shape: 'clipped', scan: true, layout: 'hvm', header: true, vs: 'full', fontHead: 'Teko', fontText: 'Rajdhani',
  // matchup: how played maps look, the series winner, and the intro animation
  result: 'standard', seriesEnd: true, intro: 'slide', introSpeed: 'normal',
  // background: moving effect + dim/blur for an uploaded background image
  fx: 'none', fxAmount: 100, bgDim: 0, bgBlur: 0,
  // scorebug
  sbTeamColours: true, sbInfo: 'map', sbPips: 'bar', sbOpacity: 100,
  sbShape: 'square', sbBg: 'dark', sbImage: '', sbImageDim: 45, sbTint: 0, sbAccent: 'bottom', sbWins: 'block',
  // bracket
  brSeeds: true, brScores: true, brLogos: true, brLines: 'glow', brCompact: false,
  // stream screens layout (Screens tab): order top to bottom, hidden items, alignment, sizes (%)
  scOrder: ['logo', 'event', 'heading', 'bar', 'message', 'count', 'money', 'spinteams', 'teams'], scHide: [], scAlign: 'left', scVAlign: 'middle',
  scLogo: 100, scHead: 100, scMsg: 100, scCount: 100, scTeams: 100, scMoney: 100, scGap: 100 };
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
  window.THEME = t;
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
    '--alpha-rgb': al.join(','), '--bravo-rgb': br.join(','),
    '--gk': String(Math.max(0, Math.min(2, (Number(t.glow) || 0) / 100))),
    '--font-head': fontStack(t.fontHead, 'Teko'),
    '--font-text': fontStack(t.fontText, 'Rajdhani')
  };
  const root = document.documentElement.style;
  for (const k in vars) root.setProperty(k, vars[k]);
  const apply = () => {
    const d = document.body.dataset;
    d.result = t.result; d.seriesend = t.seriesEnd === false ? 'off' : 'on';
    d.sbteam = t.sbTeamColours === false ? 'off' : 'on'; d.sbpips = t.sbPips; d.sbinfo = t.sbInfo;
    d.sbshape = t.sbShape; d.sbbg = (t.sbBg === 'image' && !t.sbImage) ? 'dark' : t.sbBg; d.sbaccent = t.sbAccent; d.sbwins = t.sbWins;
    const rs = document.documentElement.style;
    rs.setProperty('--sbimg', t.sbImage ? `url("brand/${encodeURIComponent(t.sbImage)}")` : 'none');
    rs.setProperty('--sbdim', String(Math.max(0, Math.min(.9, (Number(t.sbImageDim) || 0) / 100))));
    rs.setProperty('--sbtint', String(Math.max(0, Math.min(1, (Number(t.sbTint) || 0) / 100))));
    d.brseeds = t.brSeeds === false ? 'off' : 'on'; d.brscores = t.brScores === false ? 'off' : 'on'; d.brlogos = t.brLogos === false ? 'off' : 'on'; d.brlines = t.brLines;
    document.documentElement.style.setProperty('--sbo', String(Math.max(.2, Math.min(1, (Number(t.sbOpacity) || 100) / 100))));
    document.body.dataset.pattern = t.pattern || 'grid';
    document.body.dataset.shape = t.shape || 'clipped';
    document.body.dataset.scan = t.scan === false ? 'off' : 'on';
    document.body.dataset.layout = /^(?=.*h)(?=.*v)(?=.*m)[hvm]{3}$/.test(t.layout) ? t.layout : 'hvm';
    document.body.dataset.header = t.header === false ? 'off' : 'on';
    document.body.dataset.vs = t.vs === 'compact' ? 'compact' : 'full';
  };
  document.body ? apply() : document.addEventListener('DOMContentLoaded', apply);
}


// ---- Backdrop: uploaded background image (with dim + blur) and moving particle effects ----
// Pages that want it call setBackdrop(state) on every update. Needs <div class="pattern"> in the page.
function setBackdrop(s) {
  const t = window.THEME || DEFAULT_THEME;
  let img = document.getElementById('bgimg');
  if (!img) {
    img = document.createElement('div'); img.id = 'bgimg';
    const dim = document.createElement('div'); dim.id = 'bgdim';
    const cv = document.createElement('canvas'); cv.id = 'fx';
    document.body.prepend(img, dim);
    const after = document.querySelector('.scan') || document.querySelector('.pattern');
    after ? after.after(cv) : document.body.prepend(cv);
    const st = document.createElement('style');
    st.textContent = `#bgimg, #bgdim, #fx { position: absolute; inset: 0; pointer-events: none; }
      #bgimg { background: center / cover no-repeat; transform: scale(1.04); display: none; }
      #bgdim { background: #000; opacity: 0; display: none; }
      body.custom-bg #bgimg, body.custom-bg #bgdim { display: block; }
      #fx { width: 1920px; height: 1080px; }`;
    document.head.appendChild(st);
  }
  const bg = s.matchupBg || '';
  if (img.dataset.src !== bg) {
    img.dataset.src = bg; img.style.backgroundImage = bg ? `url("brand/${encodeURIComponent(bg)}")` : '';
    if (bg) { const t = new Image(); t.onerror = () => reportIssue('Background image would not load: /brand/' + bg); t.src = 'brand/' + encodeURIComponent(bg); }
  }
  document.body.classList.toggle('custom-bg', !!bg);
  img.style.filter = Number(t.bgBlur) > 0 ? `blur(${Math.min(30, Number(t.bgBlur))}px)` : '';
  document.getElementById('bgdim').style.opacity = String(Math.max(0, Math.min(.9, (Number(t.bgDim) || 0) / 100)));
  startFx(t.fx, Number(t.fxAmount) || 100, t.accent);
}

let _fx = null;
function startFx(kind, amount, accent) {
  const key = kind + '|' + amount + '|' + accent;
  if (_fx && _fx.key === key) return;
  if (_fx) cancelAnimationFrame(_fx.raf);
  const cv = document.getElementById('fx'); if (!cv) return;
  const ctx = cv.getContext('2d'); cv.width = 1920; cv.height = 1080; ctx.clearRect(0, 0, 1920, 1080);
  _fx = { key, raf: 0 };
  if (!kind || kind === 'none') return;
  const A = hexRgb(accent) || [30, 155, 255], W = 1920, H = 1080;
  const col = kind === 'snow' ? [255, 255, 255] : kind === 'embers' ? mix(A, [255, 255, 255], .25) : kind === 'sparks' ? mix(A, [255, 255, 255], .5) : mix(A, [255, 255, 255], .15);
  // one soft glowing dot, drawn once and reused for every particle
  const spr = document.createElement('canvas'); spr.width = spr.height = 64;
  const sg = spr.getContext('2d'), gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
  const soft = kind === 'smoke';
  gr.addColorStop(0, `rgba(${col},${soft ? .5 : 1})`); gr.addColorStop(soft ? .5 : .25, `rgba(${col},${soft ? .22 : .55})`); gr.addColorStop(1, `rgba(${col},0)`);
  sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  const base = { embers: 80, sparks: 45, snow: 110, smoke: 22, dust: 90 }[kind] || 60;
  const n = Math.round(base * Math.max(.2, Math.min(2, amount / 100)));
  const R = (a, b) => a + Math.random() * (b - a);
  const make = (first) => {
    const p = { x: R(0, W), y: first ? R(0, H) : 0, life: 0, seed: R(0, 6.28) };
    if (kind === 'embers') Object.assign(p, { y: first ? R(0, H) : H + 20, vx: R(-.3, .3), vy: R(-1.3, -.45), r: R(6, 16), a: R(.55, 1) });
    if (kind === 'sparks') Object.assign(p, { y: first ? R(0, H) : H + 20, vx: R(-.6, .6), vy: R(-4, -2), r: R(2, 5), a: R(.5, 1) });
    if (kind === 'snow')   Object.assign(p, { y: first ? R(0, H) : -20, vx: R(-.3, .3), vy: R(.5, 1.6), r: R(3, 8), a: R(.3, .85) });
    if (kind === 'smoke')  Object.assign(p, { y: first ? R(0, H) : H + 200, vx: R(-.3, .3), vy: R(-.4, -.15), r: R(200, 380), a: R(.16, .3) });
    if (kind === 'dust')   Object.assign(p, { vx: R(-.15, .15), vy: R(-.15, .15), r: R(2, 5), a: R(.15, .5) });
    return p;
  };
  const ps = Array.from({ length: n }, () => make(true));
  let lastT = performance.now();
  const frame = now => {
    const dt = Math.min(3, (now - lastT) / 16.67); lastT = now;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = kind === 'smoke' ? 'source-over' : 'lighter';
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.life += dt;
      p.x += (p.vx + Math.sin(p.life * .02 + p.seed) * (kind === 'snow' ? .4 : .2)) * dt; p.y += p.vy * dt;
      const flick = kind === 'embers' || kind === 'dust' ? .6 + .4 * Math.sin(p.life * .08 + p.seed) : 1;
      if (kind === 'sparks') {   // short streaks
        ctx.globalAlpha = p.a; ctx.strokeStyle = `rgba(${col},1)`; ctx.lineWidth = p.r * .5;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 6, p.y - p.vy * 6); ctx.stroke();
        ctx.globalAlpha = p.a * .8; ctx.drawImage(spr, p.x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
      } else {
        ctx.globalAlpha = p.a * flick; ctx.drawImage(spr, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      const out = p.y < -p.r * 2 - 30 || p.y > H + p.r * 2 + 30 || p.x < -p.r * 2 - 40 || p.x > W + p.r * 2 + 40;
      if (out) { if (kind === 'dust') { p.x = (p.x + W) % W; p.y = (p.y + H) % H; } else ps[i] = make(false); }
    }
    ctx.globalAlpha = 1;
    _fx.raf = requestAnimationFrame(frame);
  };
  _fx.raf = requestAnimationFrame(frame);
}

// ---- Intro animation: runs when the page opens, or when the panel asks for a replay ----
function runIntro(s) {
  const t = window.THEME || DEFAULT_THEME;
  const kick = s.introKick || 0;
  if (window._introKick === kick) return;
  const first = window._introKick === undefined; window._introKick = kick;
  if (!first && !kick) return;
  if (!t.intro || t.intro === 'off') return;
  const speed = { fast: .6, normal: 1, slow: 1.6 }[t.introSpeed] || 1;
  document.documentElement.style.setProperty('--is', String(speed));
  const b = document.body; b.dataset.intro = t.intro;
  b.classList.remove('intro-run'); void b.offsetWidth; b.classList.add('intro-run');
  clearTimeout(window._introT); window._introT = setTimeout(() => b.classList.remove('intro-run'), 2600 * speed);
}
