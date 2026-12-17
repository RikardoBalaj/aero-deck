// Gathers live Claude data from ~/.claude and Anthropic's usage endpoint.
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const HOME = path.join(os.homedir(), '.claude');
const SESS_DIR = path.join(HOME, 'sessions');
const PROJ_DIR = path.join(HOME, 'projects');
const CRED = path.join(HOME, '.credentials.json');

let emit = () => {};
const notes = new Map(); // session_id -> { type, message, at }
let usage = { status: 'loading' };

// ---------- sessions ----------
function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

function projectLabel(cwd) {
  if (!cwd) return '';
  if (/scratch-workspaces/i.test(cwd)) return 'No folder';
  return path.basename(cwd);
}

function readSessions() {
  let files = [];
  try { files = fs.readdirSync(SESS_DIR).filter(f => f.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SESS_DIR, f), 'utf8'));
      if (!s.pid || !alive(s.pid)) continue;
      const n = notes.get(s.sessionId);
      let needs = null;
      if (n && !(s.status === 'busy' && (s.statusUpdatedAt || 0) > n.at)) needs = n.type;
      const nextStep = s.status === 'busy' ? null : pendingNextStep(s.sessionId);
      if (nextStep) needs = 'next_step';
      out.push({
        id: s.sessionId, name: s.name || projectLabel(s.cwd) || 'Untitled session',
        hostId: /^local_[A-Za-z0-9-]{1,64}$/.test(s.hostSessionId || '') ? s.hostSessionId : null, nextStep,
        project: projectLabel(s.cwd), status: s.status || 'unknown', needs,
        since: s.statusUpdatedAt || s.updatedAt || s.startedAt, startedAt: s.startedAt,
        entrypoint: s.entrypoint, kind: s.kind
      });
    } catch {}
  }
  const rank = s => (s.needs ? 0 : s.status === 'busy' ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || (b.since || 0) - (a.since || 0));
}

// ---------- next-step questions (the "Commit and push?" box Claude shows at the end of a turn) ----------
// Read-only: Aero Deck shows the question and opens the session in Claude, where the user answers it.
const transcriptPath = new Map(); // session id -> transcript file
const TAIL = 512 * 1024;

function findTranscript(id) {
  const known = transcriptPath.get(id);
  if (known && fs.existsSync(known)) return known;
  let dirs = [];
  try { dirs = fs.readdirSync(PROJ_DIR, { withFileTypes: true }).filter(d => d.isDirectory()); } catch { return null; }
  for (const d of dirs) {
    const p = path.join(PROJ_DIR, d.name, id + '.jsonl');
    if (fs.existsSync(p)) { transcriptPath.set(id, p); return p; }
  }
  return null;
}

function readTail(file) {
  const st = fs.statSync(file);
  const len = Math.min(st.size, TAIL);
  const fd = fs.openSync(file, 'r');
  try { const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, st.size - len); return buf.toString('utf8'); }
  finally { fs.closeSync(fd); }
}

// A message the user typed (or a reply button they clicked) — not a tool result or a system note.
function isUserPrompt(r) {
  if (r.type !== 'user' || r.isMeta || r.isSidechain || !r.message) return false;
  const c = r.message.content;
  if (typeof c === 'string') return !c.trimStart().startsWith('<');
  return Array.isArray(c) && !c.some(b => b.type === 'tool_result') && c.some(b => b.type === 'text' && !String(b.text).trimStart().startsWith('<'));
}

const APP_ACTIONS = { commit: 'Commit', create_pr: 'Create PR', merge: 'Merge', fix_ci: 'Fix CI', address_comments: 'Address comments', resolve_conflicts: 'Resolve conflicts', verify: 'Verify', archive: 'Archive', new_session: 'New session' };

const nextCache = new Map(); // file -> { stamp, result }; re-read only when the transcript changes
function pendingNextStep(id) {
  const file = findTranscript(id);
  if (!file) return null;
  let stamp;
  try { const st = fs.statSync(file); stamp = st.size + ':' + st.mtimeMs; } catch { return null; }
  const hit = nextCache.get(file);
  if (hit && hit.stamp === stamp) return hit.result;
  const result = scanNextStep(file);
  nextCache.set(file, { stamp, result });
  return result;
}

function scanNextStep(file) {
  let lines;
  try { lines = readTail(file).split('\n'); } catch { return null; }
  // Walk back from the end: the newest wrap-up counts only if no user message came after it.
  for (let i = lines.length - 1; i > 0; i--) { // i > 0: the first line of the tail may be cut off
    if (!lines[i]) continue;
    let r; try { r = JSON.parse(lines[i]); } catch { continue; }
    if (isUserPrompt(r)) return null;
    if (r.type !== 'assistant' || r.isSidechain || !Array.isArray(r.message?.content)) continue;
    const w = r.message.content.find(b => b.type === 'tool_use' && /(^|__)wrap_up$/.test(String(b.name)) && String(b.name).includes('ccd_turn'));
    if (!w) continue;
    const inp = w.input || {};
    if (typeof inp.ask !== 'string' || !inp.ask.trim()) return null;
    const options = (Array.isArray(inp.actions) ? inp.actions : [])
      .map(a => (a && a.action ? APP_ACTIONS[a.action] || a.action : a && a.label) || '')
      .filter(Boolean).slice(0, 3);
    return { key: w.id, ask: inp.ask.slice(0, 300), recap: String(inp.recap || '').slice(0, 600), options, at: Date.parse(r.timestamp) || Date.now() };
  }
  return null;
}

function noteNotification(n) {
  if (!n || !n.session_id) return;
  if (n.type === 'auth_success') return;
  notes.set(n.session_id, { type: n.type || 'attention', message: n.message, at: n.at || Date.now() });
}

// ---------- today's activity (incremental transcript reading) ----------
const offsets = new Map();   // file -> bytes read
const seenMsg = new Set();   // assistant message ids already counted
let day = new Date().toDateString();
let stats = freshStats();
function freshStats() { return { prompts: 0, replies: 0, outTokens: 0, inTokens: 0, tools: {}, hours: Array(24).fill(0), sessions: new Set() }; }

function listJsonl(dir, depth, acc) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth > 0) listJsonl(p, depth - 1, acc);
    else if (e.isFile() && e.name.endsWith('.jsonl')) acc.push(p);
  }
  return acc;
}

function scanActivity() {
  const today = new Date().toDateString();
  if (today !== day) { day = today; stats = freshStats(); offsets.clear(); seenMsg.clear(); }
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  for (const f of listJsonl(PROJ_DIR, 3, [])) {
    let st; try { st = fs.statSync(f); } catch { continue; }
    if (st.mtimeMs < startOfDay.getTime()) continue;
    const from = offsets.get(f) || 0;
    if (st.size <= from) { if (st.size < from) offsets.set(f, 0); continue; }
    let text;
    try {
      const fd = fs.openSync(f, 'r'); const buf = Buffer.alloc(st.size - from);
      fs.readSync(fd, buf, 0, buf.length, from); fs.closeSync(fd); text = buf.toString('utf8');
    } catch { continue; }
    const lastNl = text.lastIndexOf('\n');
    if (lastNl < 0) continue;
    offsets.set(f, from + Buffer.byteLength(text.slice(0, lastNl + 1)));
    for (const line of text.slice(0, lastNl).split('\n')) {
      if (!line) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      const t = r.timestamp ? new Date(r.timestamp) : null;
      if (!t || t < startOfDay) continue;
      if (r.sessionId) stats.sessions.add(r.sessionId);
      const m = r.message;
      if (r.type === 'user' && m && !r.isSidechain && !r.isMeta) {
        const c = m.content;
        const isPrompt = typeof c === 'string' || (Array.isArray(c) && c.some(b => b.type === 'text'));
        if (isPrompt && !(Array.isArray(c) && c.some(b => b.type === 'tool_result'))) { stats.prompts++; stats.hours[t.getHours()]++; }
      }
      if (r.type === 'assistant' && m) {
        if (Array.isArray(m.content)) for (const b of m.content) if (b.type === 'tool_use') {
          const name = String(b.name || '').split('__').pop();
          stats.tools[name] = (stats.tools[name] || 0) + 1;
        }
        if (m.id && m.usage && !seenMsg.has(m.id)) {
          seenMsg.add(m.id); stats.replies++;
          stats.outTokens += m.usage.output_tokens || 0;
          stats.inTokens += (m.usage.input_tokens || 0) + (m.usage.cache_creation_input_tokens || 0) + (m.usage.cache_read_input_tokens || 0);
        }
      }
    }
  }
}

function statsSnapshot() {
  const tools = Object.entries(stats.tools).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { prompts: stats.prompts, replies: stats.replies, outTokens: stats.outTokens, inTokens: stats.inTokens, sessions: stats.sessions.size, hours: stats.hours, tools };
}

// ---------- plan usage (5-hour / weekly) ----------
// The CLI's sign-in lasts weeks, but its access token only lasts hours and only the CLI renews it.
// When it has run out, Aero Deck renews it the same way the CLI does: the refresh token goes only to
// Anthropic's token endpoint and the new tokens are written back to ~/.claude/.credentials.json.
// Nothing is logged or sent anywhere else.
const TOKEN_HOST = 'platform.claude.com';
const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
let refreshing = null;

function readCreds() {
  try { return JSON.parse(fs.readFileSync(CRED, 'utf8')); } catch { return null; }
}
function readToken() { return readCreds()?.claudeAiOauth?.accessToken || null; }
function tokenExpired() {
  const exp = readCreds()?.claudeAiOauth?.expiresAt;
  return typeof exp === 'number' && exp - Date.now() < 60000;
}

function refreshToken() {
  if (refreshing) return refreshing;
  refreshing = new Promise(resolve => {
    const creds = readCreds();               // re-read right before, in case the CLI just renewed it
    const o = creds?.claudeAiOauth;
    if (!o?.refreshToken) return resolve(false);
    if (o.expiresAt - Date.now() > 60000) return resolve(true);
    const body = JSON.stringify({ grant_type: 'refresh_token', refresh_token: o.refreshToken, client_id: CLIENT_ID });
    const req = https.request({
      host: TOKEN_HOST, path: '/v1/oauth/token', method: 'POST', timeout: 15000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'aero-deck' }
    }, res => {
      let t = ''; res.on('data', c => (t += c));
      res.on('end', () => {
        if (res.statusCode !== 200) return resolve(!tokenExpired()); // rejected: leave the file alone
        try {
          const d = JSON.parse(t);
          if (!d.access_token) return resolve(false);
          const now = readCreds() || creds;  // keep every other field (MCP sign-ins etc.)
          now.claudeAiOauth = {
            ...now.claudeAiOauth,
            accessToken: d.access_token,
            refreshToken: d.refresh_token || now.claudeAiOauth.refreshToken,
            expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000
          };
          if (d.scope) now.claudeAiOauth.scopes = String(d.scope).split(' ');
          const tmp = CRED + '.aero-tmp';
          fs.writeFileSync(tmp, JSON.stringify(now), { mode: 0o600 });
          fs.renameSync(tmp, CRED);
          resolve(true);
        } catch { resolve(false); }
      });
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => req.destroy());
    req.end(body);
  }).finally(() => { refreshing = null; });
  return refreshing;
}

// Last good numbers, so a restart shows them straight away instead of waiting on the endpoint.
const USAGE_CACHE = path.join(os.tmpdir(), 'aero-deck-usage.json');
let backoff = 0;
try { const c = JSON.parse(fs.readFileSync(USAGE_CACHE, 'utf8')); if (c.windows) usage = { ...c, status: 'stale' }; } catch {}

async function fetchUsage(retried) {
  if (tokenExpired()) await refreshToken();
  const token = readToken();
  if (!token) { usage = { status: 'signin', at: Date.now() }; return; }
  const req = https.request({
    host: 'api.anthropic.com', path: '/api/oauth/usage', method: 'GET', timeout: 15000,
    headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20', 'User-Agent': 'aero-deck' }
  }, res => {
    let t = ''; res.on('data', c => (t += c));
    res.on('end', () => {
      if (res.statusCode === 401 || res.statusCode === 403) {
        if (!retried) return refreshToken().then(ok => ok ? fetchUsage(true) : (usage = { status: 'signin', at: Date.now() }));
        usage = { status: 'signin', at: Date.now() }; return;
      }
      if (res.statusCode === 429) {   // the usage endpoint is rate-limited: keep the last numbers and back off
        backoff = Math.min(backoff ? backoff * 2 : 4 * 60000, 30 * 60000);
        usage = { ...usage, status: usage.windows ? 'stale' : 'busy', at: Date.now(), retryAt: Date.now() + backoff };
        return;
      }
      if (res.statusCode !== 200) { usage = { ...usage, status: usage.windows ? 'stale' : 'error', at: Date.now() }; return; }
      try {
        const d = JSON.parse(t); const windows = [];
        const label = { five_hour: '5-hour', seven_day: 'Weekly', seven_day_opus: 'Weekly · Opus', seven_day_sonnet: 'Weekly · Sonnet' };
        for (const [k, v] of Object.entries(d)) {
          if (v && typeof v === 'object' && typeof v.utilization === 'number')
            windows.push({ key: k, label: label[k] || k.replace(/_/g, ' '), used: v.utilization, resetsAt: v.resets_at });
        }
        usage = { status: 'ok', windows, at: Date.now() };
        backoff = 0;
        try { fs.writeFileSync(USAGE_CACHE, JSON.stringify(usage)); } catch {}
      } catch { usage = { status: 'error', at: Date.now() }; }
    });
  });
  req.on('error', () => { usage = { ...usage, status: usage.windows ? 'stale' : 'error', at: Date.now() }; });
  req.on('timeout', () => req.destroy());
  req.end();
}

// ---------- loop ----------
function tick() {
  try { scanActivity(); } catch {}
  emit({ sessions: readSessions(), stats: statsSnapshot(), usage, now: Date.now() });
}

function start(cb) {
  emit = cb;
  // Poll every 3 minutes; after a rate limit wait longer (4 -> 8 -> 16 -> 30 min).
  const loop = () => Promise.resolve(fetchUsage()).catch(() => {}).finally(() => setTimeout(loop, backoff || 3 * 60000));
  loop();
  tick(); setInterval(tick, 2000);
  try { fs.watch(SESS_DIR, () => setTimeout(tick, 150)); } catch {}
}

module.exports = { start, noteNotification };
