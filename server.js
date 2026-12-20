// Caster Overlays - local server (no dependencies, needs Node.js 18+)
// Serves the overlays + control panel and pushes live updates to OBS.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 7777;
const ROOT = path.join(__dirname, 'public');
const LOGO_DIR = path.join(ROOT, 'logos');
const DIRS = { logos: LOGO_DIR, maps: path.join(ROOT, 'maps'), brand: path.join(ROOT, 'brand'), userfonts: path.join(ROOT, 'userfonts') };
for (const d of Object.values(DIRS)) { try { fs.mkdirSync(d, { recursive: true }); } catch {} }
const FONT = /\.(woff2?|ttf|otf)$/i;
const IMG = /\.(png|jpe?g|jfif|webp|avif|bmp|svg|gif)$/i;
const STATE_FILE = path.join(__dirname, 'state.json');

// pack.json holds this copy's own branding + where updates come from. Updates never touch it.
let PACK = { packName: 'Caster Overlays', updateFrom: '', branch: 'main', defaults: {} };
try { PACK = Object.assign(PACK, JSON.parse(fs.readFileSync(path.join(__dirname, 'pack.json'), 'utf8'))); }
catch { console.log('  (No pack.json found - using plain defaults)'); }
const PD = PACK.defaults || {};

const DEFAULT_STATE = {
  event: 'AEL',
  subtitle: 'Division 1 · Week 1',
  caster: PD.caster || 'Your Name',
  casterLogo: PD.casterLogo || '',
  showCastBy: true,
  matchupBg: PD.matchupBg || '',
  casterProfiles: PD.casterProfiles || [],
  theme: Object.assign({ accent: '#1e9bff', alpha: '#2341d3', bravo: '#c11722', glow: 100, pattern: 'grid', shape: 'clipped', scan: true, layout: 'hvm', header: true, vs: 'full', fontHead: 'Teko', fontText: 'Rajdhani' }, PD.theme || {}),
  screen: { kind: 'soon', heading: '', message: '', target: 0, doneText: '', showMatch: true, raised: 0, goal: 10, goalStep: 5, spinNo: 1, carry: false, showMoney: true,
    players: '', teamSize: 2, leftMode: 'subs', teams: [], leftover: [], showTeams: true, respinShuffle: true, teamsSeq: 0 },
  introKick: 0,
  bestOf: 5,
  currentMap: 0,
  showScorebug: true,
  stripY: 204,
  teamA: { name: 'Team One', tag: 'ONE', logo: '', mapScore: 0 },
  teamB: { name: 'Team Two', tag: 'TWO', logo: '', mapScore: 0 },
  maps: [
    { mode: 'Hardpoint', map: '', image: '', winner: '', score: '' },
    { mode: 'Search & Destroy', map: '', image: '', winner: '', score: '' },
    { mode: 'Hijack', map: '', image: '', winner: '', score: '' },
    { mode: 'Hardpoint', map: '', image: '', winner: '', score: '' },
    { mode: 'Search & Destroy', map: '', image: '', winner: '', score: '' }
  ]
};
const clone = o => JSON.parse(JSON.stringify(o));
// Build a series of n maps: AEL order for 5, cycling HP / S&D / Hijack for other lengths
const MODE_CYCLE = ['Hardpoint', 'Search & Destroy', 'Hijack'];
const seriesMaps = n => Array.from({ length: n }, (_, i) => ({ mode: n === 5 ? ['Hardpoint', 'Search & Destroy', 'Hijack', 'Hardpoint', 'Search & Destroy'][i] : MODE_CYCLE[i % 3], map: '', image: '', winner: '', score: '' }));

let state = clone(DEFAULT_STATE);
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  if (saved && saved.teamA && 'mapScore' in saved.teamA) state = Object.assign(clone(DEFAULT_STATE), saved);
} catch { /* first run */ }

// Changes every time the server starts, so open overlays know to reload fresh files
const BOOT_ID = Date.now().toString(36);

// ---------------------------------------------------------------------------
// Usage check-ins: every few minutes a licensed panel tells Aruld's check-in sheet
// "I'm running" - only the licence ID, the name on the key, the version, the pack name
// and whether overlays are open. Nothing else (no IP, no stream or PC details) is sent.
// Only Aruld's own panel (which has admin.json) can read the list back.
// ---------------------------------------------------------------------------
const CHECKIN_URL = process.env.CHECKIN_URL || 'https://script.google.com/macros/s/AKfycbyPWsR3Bcl4Ox4pkeiQRl2KyYczarq3unL0WjK4tYjSmK7cW_kmv2JiXc77tPFvZIUf1w/exec';
const ADMIN_FILE = path.join(__dirname, 'admin.json');
function adminCfg() { try { const a = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8')); return a && a.key ? a : null; } catch { return null; } }
// ---------------------------------------------------------------------------
// Licence keys. Each caster gets a personal key from Aruld, signed with Aruld's private
// key (which never leaves Aruld's PC). This copy can check a key is genuine with the
// public key below, but cannot create keys. Keys can be switched off via revoked.json
// on GitHub. Without a valid key the control panel is locked and nothing can be changed.
// ---------------------------------------------------------------------------
const crypto = require('crypto');
const LICENCE_PUBLIC_KEY = crypto.createPublicKey({ key: Buffer.from('MCowBQYDK2VwAyEAQd5QTxNk30uI5HR8DMUQI4r2/4k24aNk5BAOdI7ejf4=', 'base64'), format: 'der', type: 'spki' });
const LICENCE_FILE = path.join(__dirname, 'licence.json');
const REVOKED_CACHE = path.join(__dirname, '.revoked.json');
let revokedIds = []; try { revokedIds = JSON.parse(fs.readFileSync(REVOKED_CACHE, 'utf8')).revoked || []; } catch {}
function checkKey(key) {
  const k = String(key || '').trim().replace(/\s+/g, '');
  const m = /^ARULD-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(k);
  if (!m) return { ok: false, reason: 'That doesn\'t look like a licence key. Paste the whole key, starting with ARULD-' };
  let info;
  try {
    const good = crypto.verify(null, Buffer.from(m[1], 'base64url'), LICENCE_PUBLIC_KEY, Buffer.from(m[2], 'base64url'));
    if (!good) return { ok: false, reason: 'This key isn\'t valid. Check it was copied exactly, or ask Aruld for a key.' };
    info = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
  } catch { return { ok: false, reason: 'This key isn\'t valid. Check it was copied exactly, or ask Aruld for a key.' }; }
  if (revokedIds.includes(info.id)) return { ok: false, revoked: true, name: info.n, reason: `This key (${info.n}) has been switched off. Contact Aruld.` };
  return { ok: true, name: info.n, id: info.id, issued: info.d, key: k };
}
let licence = { ok: false, reason: 'No licence key entered yet.' };
function loadLicence() {
  try { licence = checkKey(JSON.parse(fs.readFileSync(LICENCE_FILE, 'utf8')).key); }
  catch { licence = { ok: false, reason: 'No licence key entered yet.' }; }
  return licence;
}
loadLicence();
const licensed = () => licence.ok === true;

const clients = new Set();
const CURRENT_VERSION = 13; // must match OVERLAY_VERSION in public/live.js
async function checkIn() {
  if (!CHECKIN_URL || !licensed()) return;
  const casting = [...meta.values()].some(m => m.page !== 'control' && !/preview/.test(m.page));
  try {
    await fetch(CHECKIN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'follow', signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ id: licence.id, name: licence.name, version: readLocalVersion().version, pack: PACK.packName || '', casting }) });
  } catch { /* offline or sheet unavailable - try again next time */ }
}
const meta = new Map();
function broadcast() {
  if (!licensed()) { fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), () => {}); return; }
  const msg = `data: ${JSON.stringify(state)}\n\n`;
  for (const res of clients) res.write(msg);
  fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), () => {});
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.jfif': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.json': 'application/json'
};

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// ---------------------------------------------------------------------------
// Auto-updater: checks the online copy (GitHub) for a newer version.json and, when the
// caster clicks Update, downloads only the overlay's own files. It never touches pack.json,
// state.json, start files, or the brand / logos folders. Replaced files are backed up first.
// ---------------------------------------------------------------------------
const VERSION_FILE = path.join(__dirname, 'version.json');
const readLocalVersion = () => { try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')); } catch { return { version: '0.0.0' }; } };
const UPDATABLE = /^(server\.js|version\.json|README\.txt|public\/[a-z0-9-]+\.(html|js|css)|public\/fonts\/[\w.-]+\.woff2|public\/maps\/[\w .()-]+\.(png|jpe?g|webp))$/;
const updateBase = () => {
  if (process.env.UPDATE_BASE_URL) return process.env.UPDATE_BASE_URL.replace(/\/$/, '');   // for testing
  const repo = String(PACK.updateFrom || '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || /YOUR-GITHUB/i.test(repo)) return null;           // not set up yet
  return `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(PACK.branch || 'main')}`;
};
const newer = (a, b) => {   // is version a newer than b?
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
};
let updateInfo = { enabled: false, current: readLocalVersion().version, latest: null, available: false, notes: '', checked: null, error: '' };
async function fetchBuf(url, limit = 20 * 1024 * 1024, tries = 3) {
  // each try gets a time limit, so one stalled download can't hang the updater forever
  let last;
  for (let t = 1; t <= tries; t++) {
    try {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(+process.env.UPDATE_TIMEOUT_MS || 45000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${decodeURIComponent(url.split('/').pop())}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > limit) throw new Error('File too large');
      return b;
    } catch (e) {
      last = (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) ? new Error('download timed out for ' + decodeURIComponent(url.split('/').pop())) : e;
      if (/^HTTP 404|too large/.test(last.message)) break;
      if (t < tries) await new Promise(res => setTimeout(res, 1500 * t));
    }
  }
  throw last;
}
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
async function checkForUpdate() {
  const base = updateBase();
  updateInfo.current = readLocalVersion().version;
  updateInfo.enabled = !!base;
  if (!base) return updateInfo;
  try {
    const remote = JSON.parse((await fetchBuf(base + '/version.json', 1024 * 1024)).toString('utf8'));
    updateInfo = Object.assign(updateInfo, { latest: remote.version, notes: remote.notes || '',
      available: newer(remote.version, updateInfo.current), checked: new Date().toISOString(), error: '' });
  } catch (e) { updateInfo.error = 'Could not check for updates (' + e.message + ')'; }
  // switched-off keys (optional file on GitHub)
  try {
    const rv = JSON.parse((await fetchBuf(base + '/revoked.json', 256 * 1024)).toString('utf8'));
    revokedIds = Array.isArray(rv.revoked) ? rv.revoked.map(String) : [];
    fs.writeFileSync(REVOKED_CACHE, JSON.stringify({ revoked: revokedIds }));
    const was = licence.ok; loadLicence();
    if (was && !licence.ok) console.log('  ' + licence.reason);
  } catch { /* no revoked.json yet, or offline - keep the last known list */ }
  return updateInfo;
}
let updating = false;
async function applyUpdate(force = false) {
  const base = updateBase();
  if (!base) throw new Error('Updates are not set up for this copy');
  const remote = JSON.parse((await fetchBuf(base + '/version.json', 1024 * 1024)).toString('utf8'));
  if (!force && !newer(remote.version, readLocalVersion().version)) return { changed: [], version: remote.version };
  const list = (remote.files || []).filter(f => typeof f === 'string' && UPDATABLE.test(f) && !f.includes('..'));
  if (!list.includes('version.json')) list.push('version.json');
  // 1) download everything first - if anything fails, nothing is changed
  const downloads = [];
  const hashes = (remote.hashes && typeof remote.hashes === 'object') ? remote.hashes : {};
  for (const rel of list) {
    if (rel !== 'version.json' && hashes[rel]) {   // skip files this PC already has exactly
      const dest = path.join(__dirname, rel);
      if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === hashes[rel]) continue;
    }
    const buf = rel === 'version.json' ? Buffer.from(JSON.stringify(remote, null, 2)) : await fetchBuf(base + '/' + rel.split('/').map(encodeURIComponent).join('/'));
    if (rel !== 'version.json' && hashes[rel] && sha256(buf) !== hashes[rel]) throw new Error('GitHub is still sending the old copy of ' + rel + ' - wait 5 minutes and try again');
    downloads.push({ rel, buf });
  }
  // 2) back up anything that changes, then write
  const backupDir = path.join(__dirname, 'backup', 'v' + readLocalVersion().version);
  const changed = [];
  for (const { rel, buf } of downloads) {
    const dest = path.normalize(path.join(__dirname, rel));
    if (!dest.startsWith(__dirname + path.sep)) continue;
    const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    if (old && old.equals(buf)) continue;
    if (old) { const b = path.join(backupDir, rel); fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, old); }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest + '.tmp', buf); fs.renameSync(dest + '.tmp', dest);
    changed.push(rel);
  }
  return { changed, version: remote.version };
}

// ---------------------------------------------------------------------------
// Tournament bracket from Challonge. The caster's own Challonge API key is kept in
// challonge.json on this PC only - it is never put in state.json or sent to the overlays.
// Free Challonge accounts get a limited number of API requests a month, so the bracket
// only reloads when asked (or on an optional slow timer), and requests are counted.
// ---------------------------------------------------------------------------
const CHALLONGE_FILE = path.join(__dirname, 'challonge.json');
const CHALLONGE_API = process.env.CHALLONGE_BASE || 'https://api.challonge.com/v1';   // override only for testing
const readCh = () => { try { return JSON.parse(fs.readFileSync(CHALLONGE_FILE, 'utf8')); } catch { return {}; } };
const writeCh = o => fs.writeFileSync(CHALLONGE_FILE, JSON.stringify(o, null, 2));
const monthKey = () => new Date().toISOString().slice(0, 7);

// "https://challonge.com/abc123", "https://challonge.com/en/abc123", "https://myorg.challonge.com/abc123" -> API id
function challongeSlug(link) {
  let u;
  link = String(link || '').trim();
  if (!/^https?:\/\//i.test(link) && /^([\w-]+\.)*challonge\.com(\/|$)/i.test(link)) link = 'https://' + link;   // pasted without https://
  try { u = new URL(/^https?:\/\//i.test(link) ? link : 'https://challonge.com/' + link.replace(/^\/+/, '')); }
  catch { return null; }
  if (!/(^|\.)challonge\.com$/i.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean)
    .filter((p, i) => !(i === 0 && /^[a-z]{2}(-[a-z]{2})?$/i.test(p)))                 // language prefix
    .filter(p => !['tournaments', 'module', 'standings', 'stations', 'log', 'participants'].includes(p.toLowerCase()));
  const slug = parts[0]; if (!slug || !/^[\w-]+$/.test(slug)) return null;
  const sub = u.hostname.toLowerCase().replace(/\.?challonge\.com$/, '').replace(/^www$/, '');
  return sub ? `${sub}-${slug}` : slug;
}

// Turn Challonge's tournament JSON into rounds of matches in bracket order
function normaliseBracket(raw, link) {
  const t = raw.tournament || raw;
  const parts = (t.participants || []).map(x => x.participant || x);
  const pById = {};
  for (const p of parts) {
    const info = { name: p.display_name || p.name || p.username || 'TBD', seed: p.seed || null };
    pById[p.id] = info;
    for (const g of (p.group_player_ids || [])) pById[g] = info;                         // two-stage events
  }
  const matches = (t.matches || []).map(x => x.match || x).filter(m => !m.group_id);       // final stage only
  const byId = Object.fromEntries(matches.map(m => [m.id, m]));
  const score = (m) => {
    const csv = String(m.scores_csv || '').trim(); if (!csv) return [null, null];
    const sets = csv.split(',').map(x => x.match(/^\s*(-?\d+)\s*-\s*(-?\d+)\s*$/)).filter(Boolean);
    if (sets.length === 1) return [Number(sets[0][1]), Number(sets[0][2])];
    let a = 0, b = 0; for (const x of sets) { if (+x[1] > +x[2]) a++; else if (+x[2] > +x[1]) b++; }
    return [a, b];
  };
  const norm = x => String(x || '').toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]/g, '');
  let logoFiles = []; try { logoFiles = fs.readdirSync(LOGO_DIR).filter(f => IMG.test(f)); } catch {}
  const logoFor = name => logoFiles.find(f => norm(f) === norm(name)) || '';
  const side = (m, pid, prereq, isLoser, sc) => {
    const p = pid ? pById[pid] : null;
    let placeholder = '';
    if (!p && prereq && byId[prereq]) placeholder = (isLoser ? 'Loser of ' : 'Winner of ') + (byId[prereq].identifier || '');
    return { name: p ? p.name : (placeholder || 'TBD'), tbd: !p, seed: p ? p.seed : null, score: sc, logo: p ? logoFor(p.name) : '',
             win: !!(m.winner_id && pid && m.winner_id === pid), lose: !!(m.loser_id && pid && m.loser_id === pid) };
  };
  const out = m => {
    const [s1, s2] = score(m);
    const from = [[m.player1_prereq_match_id, m.player1_is_prereq_match_loser], [m.player2_prereq_match_id, m.player2_is_prereq_match_loser]]
      .filter(([id, lose]) => id && !lose && byId[id] && Math.sign(byId[id].round) === Math.sign(m.round)).map(([id]) => id);
    return { id: m.id, label: m.identifier || '', state: m.state || 'pending', from,
      live: m.state === 'open' && !!m.player1_id && !!m.player2_id && !!m.underway_at,
      open: m.state === 'open' && !!m.player1_id && !!m.player2_id,
      p1: side(m, m.player1_id, m.player1_prereq_match_id, m.player1_is_prereq_match_loser, s1),
      p2: side(m, m.player2_id, m.player2_prereq_match_id, m.player2_is_prereq_match_loser, s2) };
  };
  // order matches top-to-bottom by walking back from the last match through its feeder matches
  const ordered = (list) => {
    if (!list.length) return [];
    const ids = new Set(list.map(m => m.id)), rounds = [...new Set(list.map(m => m.round))].sort((a, b) => Math.abs(a) - Math.abs(b));
    const seen = new Set(), order = [];
    const walk = (m) => {
      if (!m || seen.has(m.id) || !ids.has(m.id)) return; seen.add(m.id);
      for (const [pre, lose] of [[m.player1_prereq_match_id, m.player1_is_prereq_match_loser], [m.player2_prereq_match_id, m.player2_is_prereq_match_loser]])
        if (pre && !lose) walk(byId[pre]);
      order.push(m);
    };
    const last = rounds[rounds.length - 1];
    list.filter(m => m.round === last).sort((a, b) => (a.suggested_play_order || a.id) - (b.suggested_play_order || b.id)).forEach(walk);
    list.sort((a, b) => (a.suggested_play_order || a.id) - (b.suggested_play_order || b.id)).forEach(walk);   // anything not reached
    const pos = new Map(order.map((m, i) => [m.id, i]));
    return rounds.map(r => list.filter(m => m.round === r).sort((a, b) => pos.get(a.id) - pos.get(b.id)));
  };
  const type = /double/i.test(t.tournament_type) ? 'double' : /single/i.test(t.tournament_type) ? 'single' : 'other';
  const third = matches.find(m => m.round === 0) || null;
  let wRounds = ordered(matches.filter(m => m.round > 0));
  const lRounds = ordered(matches.filter(m => m.round < 0));
  // double elimination: grand final (and any reset) are the last winners rounds that take the losers champion
  let finals = [];
  if (type === 'double' && wRounds.length > 1) {
    while (wRounds.length && wRounds[wRounds.length - 1].length === 1 && wRounds[wRounds.length - 1][0] &&
           [wRounds[wRounds.length - 1][0].player1_prereq_match_id, wRounds[wRounds.length - 1][0].player2_prereq_match_id]
             .some(id => byId[id] && byId[id].round < 0 || (byId[id] && finals.length && byId[id].id === finals[0][0].id))) {
      finals.unshift(wRounds.pop());
      if (finals.length >= 2) break;
    }
  }
  const nameW = (i, n) => n - i === 1 ? (type === 'double' ? 'Winners Final' : 'Final') : n - i === 2 ? (type === 'double' ? 'Winners Semis' : 'Semi-finals') : n - i === 3 ? (type === 'double' ? 'Winners Quarters' : 'Quarter-finals') : `${type === 'double' ? 'Winners ' : ''}Round ${i + 1}`;
  const nameL = (i, n) => n - i === 1 ? 'Losers Final' : n - i === 2 ? 'Losers Semis' : `Losers Round ${i + 1}`;
  return {
    name: t.name || 'Tournament', game: t.game_name || '', type, state: t.state || '', link: link || '',
    participants: parts.length, updated: new Date().toISOString(),
    winners: wRounds.map((r, i) => ({ label: nameW(i, wRounds.length), matches: r.map(out) })),
    losers: lRounds.map((r, i) => ({ label: nameL(i, lRounds.length), matches: r.map(out) })),
    finals: finals.map((r, i) => ({ label: i === 0 ? 'Grand Final' : 'Grand Final Reset', matches: r.map(m => { const o = out(m);
      o.from = [m.player1_prereq_match_id, m.player2_prereq_match_id].filter(id => byId[id] && byId[id].round > 0); return o; }) })),
    third: third ? out(third) : null
  };
}

async function loadBracket(link) {
  const ch = readCh();
  if (!ch.key) throw new Error('Add your Challonge API key first (Tournament bracket section).');
  const slug = challongeSlug(link);
  if (!slug) throw new Error('That doesn\'t look like a Challonge bracket link (e.g. https://challonge.com/abc123).');
  if (ch.month !== monthKey()) { ch.month = monthKey(); ch.used = 0; }
  ch.used = (ch.used || 0) + 1; writeCh(ch);
  const url = `${CHALLONGE_API}/tournaments/${encodeURIComponent(slug)}.json?api_key=${encodeURIComponent(ch.key)}&include_participants=1&include_matches=1`;
  let r;
  try { r = await fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'Aruld-Caster-Control-Panel' } }); }
  catch (e) { throw new Error('Could not reach Challonge (' + (e.cause && e.cause.code || e.message) + '). Check your internet connection.'); }
  if (r.status === 401) throw new Error('Challonge rejected the API key. Check it was copied exactly (challonge.com/settings/developer).');
  if (r.status === 404) throw new Error('Challonge couldn\'t find that bracket. Check the link, and that your key\'s account can see it.');
  if (r.status === 429) throw new Error('Challonge says the monthly request limit has been reached.');
  if (!r.ok) throw new Error('Challonge returned an error (HTTP ' + r.status + ').');
  const bracket = normaliseBracket(await r.json(), link);
  state.bracket = bracket; state.bracketLink = link;
  broadcast();
  return bracket;
}
let bracketTimer = null;
function scheduleBracket() {
  clearInterval(bracketTimer); bracketTimer = null;
  const mins = Number(state.bracketAuto) || 0;
  if (mins > 0 && state.bracketLink && readCh().key)
    bracketTimer = setInterval(() => loadBracket(state.bracketLink).catch(e => console.log('  Bracket refresh: ' + e.message)), mins * 60 * 1000);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/licence' && req.method === 'GET') {
      return json(res, 200, { ok: licence.ok, name: licence.name || '', reason: licence.ok ? '' : licence.reason, revoked: !!licence.revoked });
    }
    if (url.pathname === '/api/licence' && req.method === 'POST') {
      const { key } = JSON.parse(await readBody(req, 64 * 1024));
      const r = checkKey(key);
      if (!r.ok) return json(res, 400, { ok: false, reason: r.reason });
      fs.writeFileSync(LICENCE_FILE, JSON.stringify({ key: r.key }, null, 2));
      licence = r; broadcast(); checkIn();
      console.log(`  Licensed to ${r.name}`);
      return json(res, 200, { ok: true, name: r.name });
    }
    // Everything below needs a valid licence (updates above/below still work so fixes can arrive)
    const isUpdate = url.pathname.startsWith('/api/update');
    if (url.pathname.startsWith('/api/') && !isUpdate && !licensed() && !(url.pathname === '/api/events')) {
      return json(res, 403, { error: 'licence', reason: licence.reason });
    }

    if (url.pathname === '/api/state' && req.method === 'GET') return json(res, 200, state);

    if (url.pathname === '/api/state' && req.method === 'POST') {
      const incoming = JSON.parse(await readBody(req));
      // the bracket is owned by the server (loaded from Challonge) - the panel's copy may be out of date
      for (const k of ['bracket', 'bracketLink', 'bracketAuto', 'bracketView']) { if (k in state) incoming[k] = state[k]; else delete incoming[k]; }
      state = incoming;
      broadcast();
      return json(res, 200, { ok: true });
    }

    // Admin centre (only works on Aruld's own copy, which has admin.json)
    if (url.pathname === '/api/admin') {
      const a = adminCfg();
      if (!a) return json(res, 404, { enabled: false });
      if (url.searchParams.get('probe')) return json(res, 200, { enabled: true });
      const src = a.url || CHECKIN_URL;
      if (!src) return json(res, 200, { enabled: true, error: 'The check-in sheet address isn\'t set up yet.' });
      try {
        const r = await fetch(src + (src.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(a.key) + '&t=' + Date.now(), { redirect: 'follow', signal: AbortSignal.timeout(20000) });
        const d = JSON.parse(await r.text());
        if (d.error) return json(res, 200, { enabled: true, error: d.error === 'not allowed' ? 'The sheet refused the admin key - check admin.json matches the script.' : d.error });
        return json(res, 200, Object.assign({ enabled: true, me: licence.id || '', latest: (updateInfo && updateInfo.latest) || readLocalVersion().version }, d));
      } catch (e) { return json(res, 200, { enabled: true, error: 'Couldn\'t reach the check-in sheet (' + (e.name === 'TimeoutError' ? 'timed out' : e.message) + ').' }); }
    }

    if (url.pathname === '/api/clients') {
      const list = [...meta.values()].filter(m => m.page !== 'control' && !/preview/.test(m.page)).map(m => ({
        page: m.page, upToDate: m.v === CURRENT_VERSION, obs: /OBS/i.test(m.ua)
      }));
      return json(res, 200, { version: CURRENT_VERSION, overlays: list });
    }

    if (url.pathname === '/api/update' && req.method === 'GET') {
      if (url.searchParams.get('check')) await checkForUpdate();
      return json(res, 200, Object.assign({}, updateInfo, { packName: PACK.packName }));
    }

    if (url.pathname === '/api/update/apply' && req.method === 'POST') {
      if (updating) return json(res, 409, { error: 'Already updating' });
      updating = true;
      try {
        const r = await applyUpdate(url.searchParams.get('force') === '1');
        json(res, 200, { ok: true, ...r });
        if (r.changed.length) {
          console.log(`  Updated to v${r.version} (${r.changed.length} files). Restarting...`);
          setTimeout(() => process.exit(75), 400);   // start.bat sees 75 and starts the new version
        }
      } catch (e) { json(res, 500, { error: e.message }); }
      finally { updating = false; }
      return;
    }

    if (url.pathname === '/api/challonge' && req.method === 'GET') {
      const ch = readCh(); const used = ch.month === monthKey() ? (ch.used || 0) : 0;
      return json(res, 200, { hasKey: !!ch.key, used, link: state.bracketLink || '', auto: Number(state.bracketAuto) || 0, view: state.bracketView || 'full' });
    }
    if (url.pathname === '/api/challonge/key' && req.method === 'POST') {
      const { key } = JSON.parse(await readBody(req, 4096));
      const ch = readCh(); ch.key = String(key || '').trim(); writeCh(ch); scheduleBracket();
      return json(res, 200, { ok: true, hasKey: !!ch.key });
    }
    if (url.pathname === '/api/challonge/load' && req.method === 'POST') {
      const { link, auto } = JSON.parse(await readBody(req, 4096));
      if (auto !== undefined) state.bracketAuto = Number(auto) || 0;
      try { const b = await loadBracket(String(link || state.bracketLink || '').trim()); scheduleBracket(); return json(res, 200, { ok: true, name: b.name, type: b.type, updated: b.updated }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (url.pathname === '/api/challonge/auto' && req.method === 'POST') {
      const { auto, view } = JSON.parse(await readBody(req, 1024));
      if (auto !== undefined) state.bracketAuto = Number(auto) || 0;
      if (view !== undefined) state.bracketView = ['full', 'winners', 'losers'].includes(view) ? view : 'full';
      broadcast(); scheduleBracket(); return json(res, 200, { ok: true });
    }

    if (url.pathname === '/api/reset' && req.method === 'POST') {
      const keep = { event: state.event, subtitle: state.subtitle, caster: state.caster, casterLogo: state.casterLogo, showCastBy: state.showCastBy, casterProfiles: state.casterProfiles, matchupBg: state.matchupBg, theme: state.theme, stripY: state.stripY, showScorebug: state.showScorebug, bracket: state.bracket, bracketLink: state.bracketLink, bracketAuto: state.bracketAuto, bracketView: state.bracketView, screen: state.screen, introKick: state.introKick };
      const n = [1, 3, 5, 7].includes((state.maps || []).length) ? state.maps.length : 5;
      state = Object.assign(clone(DEFAULT_STATE), keep, { bestOf: n, maps: seriesMaps(n) });
      broadcast();
      return json(res, 200, { ok: true });
    }

    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`event: boot\ndata: ${BOOT_ID}\n\n`);
      if (licensed()) res.write(`data: ${JSON.stringify(state)}\n\n`);
      clients.add(res);
      meta.set(res, { page: url.searchParams.get('page') || 'old overlay', v: Number(url.searchParams.get('v')) || 0, ua: req.headers['user-agent'] || '' });
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => { clearInterval(ping); clients.delete(res); meta.delete(res); });
      return;
    }

    if (url.pathname === '/api/logos' || url.pathname === '/api/files') {
      const dir = url.pathname === '/api/logos' ? LOGO_DIR : DIRS[url.searchParams.get('dir')];
      if (!dir) return json(res, 400, { error: 'Unknown folder' });
      const ok = dir === DIRS.userfonts ? FONT : IMG;
      return json(res, 200, fs.readdirSync(dir).filter(f => ok.test(f)).sort());
    }

    if (url.pathname === '/api/upload' && req.method === 'POST') {
      const { name, data, dir } = JSON.parse(await readBody(req));
      const target = DIRS[dir || 'logos'];
      if (!target) return json(res, 400, { error: 'Unknown folder' });
      const safe = path.basename(String(name)).replace(/[^\w.\- ]/g, '_');
      if (target === DIRS.userfonts ? !FONT.test(safe) : !IMG.test(safe))
        return json(res, 400, { error: target === DIRS.userfonts ? 'Fonts must be .woff2, .woff, .ttf or .otf files.' : 'That file type isn\'t supported. Use PNG, JPG, WEBP, GIF or SVG.' });
      const buf = Buffer.from(String(data).split(',').pop(), 'base64');
      // Never overwrite a different image with the same name - save as name-2.png, name-3.png...
      // (an identical re-upload just reuses the existing file)
      const ext = path.extname(safe), stem = safe.slice(0, -ext.length);
      let final = safe, n = 1;
      while (fs.existsSync(path.join(target, final))) {
        if (fs.readFileSync(path.join(target, final)).equals(buf)) break;
        final = `${stem}-${++n}${ext}`;
      }
      fs.writeFileSync(path.join(target, final), buf);
      return json(res, 200, { ok: true, file: final });
    }

    // Static files
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/control.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(buf);
    });
  } catch (e) {
    json(res, 500, { error: e.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log(`  ${String(PACK.packName || 'Caster Overlays').toUpperCase()} running`);
  console.log('  ---------------------------------------------');
  console.log(`  Control panel : http://localhost:${PORT}/control.html`);
  console.log(`  Scorebug      : http://localhost:${PORT}/scorebug.html`);
  console.log(`  Matchup/Veto  : http://localhost:${PORT}/matchup.html`);
  console.log('  ---------------------------------------------');
  console.log('  Leave this window open while you stream.');
  console.log(`  Version ${readLocalVersion().version}`);
  console.log(licensed() ? `  Licensed to ${licence.name}` : '  Not licensed yet - enter your key in the control panel.');
  checkForUpdate().then(u => {
    if (u.available) console.log(`  >> Update available: v${u.latest} - open the control panel and press "Update now".`);
  });
  setInterval(checkForUpdate, 5 * 60 * 1000);
  setTimeout(checkIn, 15 * 1000); setInterval(checkIn, 5 * 60 * 1000);   // usage check-in
  scheduleBracket();
  // Open the control panel now that the server is ready
  if (!process.argv.includes('--no-open')) {
    const { exec } = require('child_process');
    const u = `http://localhost:${PORT}/control.html`;
    const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open "${u}"` : `xdg-open "${u}"`;
    exec(cmd, () => {});
  }
});

// If port 7777 is busy: if it's a leftover copy of these overlays, close it and start again.
// If it's a different program, say which one.
let retried = false;
function portOwner() {
  const { execSync } = require('child_process');
  try {
    if (process.platform === 'win32') {
      const line = execSync('netstat -ano -p tcp', { encoding: 'utf8' }).split(/\r?\n/)
        .find(l => /LISTENING/i.test(l) && new RegExp(`[:.]${PORT}\\s`).test(l));
      if (!line) return null;
      const pid = Number(line.trim().split(/\s+/).pop());
      let name = 'unknown program';
      try { name = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8' }).split(',')[0].replace(/"/g, '').trim() || name; } catch {}
      return { pid, name };
    }
    const pid = Number(execSync(`lsof -ti tcp:${PORT} -sTCP:LISTEN`, { encoding: 'utf8' }).trim().split('\n')[0]);
    let name = 'unknown program';
    try { name = execSync(`ps -p ${pid} -o comm=`, { encoding: 'utf8' }).trim(); } catch {}
    return pid ? { pid, name } : null;
  } catch { return null; }
}
function isOurServer() {
  return new Promise(resolve => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/api/state', timeout: 1500 }, r => {
      let d = ''; r.on('data', c => d += c);
      r.on('end', () => { try { resolve(!!JSON.parse(d).teamA); } catch { resolve(false); } });
    }).on('error', () => resolve(false)).on('timeout', function () { this.destroy(); resolve(false); });
  });
}
server.on('error', async e => {
  if (e.code !== 'EADDRINUSE') { console.log('  Error: ' + e.message); return; }
  const owner = portOwner();
  if (!retried && await isOurServer() && owner && owner.pid !== process.pid) {
    retried = true;
    console.log(`  An older copy of the overlays was still running in the background (${owner.name}). Closing it...`);
    try { process.kill(owner.pid); } catch (err) { console.log('  Could not close it automatically: ' + err.message); }
    setTimeout(() => server.listen(PORT, '127.0.0.1'), 1500);
    return;
  }
  console.log('');
  if (owner) console.log(`  Port ${PORT} is being used by another program: ${owner.name} (PID ${owner.pid}).`);
  else console.log(`  Port ${PORT} is being used by another program.`);
  console.log('  Close that program (Task Manager -> End task), then run start.bat again.');
});
