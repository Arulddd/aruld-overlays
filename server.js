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
const CURRENT_VERSION = 11; // must match OVERLAY_VERSION in public/live.js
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
async function fetchBuf(url, limit = 20 * 1024 * 1024) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url.split('/').pop()}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > limit) throw new Error('File too large');
  return b;
}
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
  for (const rel of list) {
    const buf = rel === 'version.json' ? Buffer.from(JSON.stringify(remote, null, 2)) : await fetchBuf(base + '/' + rel.split('/').map(encodeURIComponent).join('/'));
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
      licence = r; broadcast();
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
      state = JSON.parse(await readBody(req));
      broadcast();
      return json(res, 200, { ok: true });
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

    if (url.pathname === '/api/reset' && req.method === 'POST') {
      const keep = { event: state.event, subtitle: state.subtitle, caster: state.caster, casterLogo: state.casterLogo, showCastBy: state.showCastBy, casterProfiles: state.casterProfiles, matchupBg: state.matchupBg, theme: state.theme, stripY: state.stripY, showScorebug: state.showScorebug };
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
