// Shared live-update helper for the overlays.
// Connects to the local server and calls onState(state) on every change.
// Bump this whenever the overlay files change
const OVERLAY_VERSION = 7;

function connectLive(onState) {
  let es;
  function open() {
    const page = (location.pathname.split('/').pop() || 'page').replace('.html', '');
    es = new EventSource(`/api/events?page=${encodeURIComponent(page)}&v=${OVERLAY_VERSION}`);
    // If the server was restarted (e.g. after an update), reload so OBS picks up the new files
    es.addEventListener('boot', e => {
      if (window._bootId && window._bootId !== e.data) location.reload();
      window._bootId = e.data;
    });
    es.onmessage = e => { try { onState(JSON.parse(e.data)); } catch (err) { console.error(err); } };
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
