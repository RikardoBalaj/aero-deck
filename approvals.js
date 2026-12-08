// Local approval relay for Claude Code hooks (hook/permission.js).
//  - PermissionRequest -> tool permissions and plan approvals (ExitPlanMode)
//  - PreToolUse(AskUserQuestion) -> Claude's multiple-choice questions
// SAFETY: a decision can ONLY come from decide(), called from the renderer's button click over IPC.
// No HTTP endpoint accepts a decision. Timeout, "Answer in Claude", or any error -> the hook prints
// nothing, and Claude shows its own prompt exactly as before.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = 47823;
const WAIT_MS = { permission: 120000, plan: 900000, question: 900000 };
const SECRET_FILE = path.join(__dirname, 'hook', 'secret.txt');
const pending = new Map(); // id -> { info, res, timer }
let onChange = () => {}, onNotify = () => {}, onNew = () => {};

const list = () => [...pending.values()].map(p => p.info);

function finish(id, body) {
  const p = pending.get(id);
  if (!p) return false;
  clearTimeout(p.timer);
  pending.delete(id);
  try { p.res.writeHead(200, { 'Content-Type': 'application/json' }); p.res.end(JSON.stringify(body)); } catch {}
  onChange(list());
  return true;
}

// action: allow | deny | allow-edits | answer | release
function decide(id, action, payload = {}) {
  const p = pending.get(id);
  if (!p) return false;
  const { info } = p;
  if (action === 'release') return finish(id, {});

  if (info.kind === 'question') {
    if (action !== 'answer' || !payload || typeof payload.answers !== 'object') return false;
    const answers = {};
    for (const q of info.tool_input.questions || []) {
      const a = payload.answers[q.question];
      if (typeof a === 'string' && a.trim()) answers[q.question] = a.trim().slice(0, 4000);
    }
    if (!Object.keys(answers).length) return false;
    return finish(id, { kind: 'question', answers });
  }

  if (action === 'deny') {
    const msg = typeof payload.message === 'string' && payload.message.trim()
      ? payload.message.trim().slice(0, 4000)
      : (info.kind === 'plan' ? 'Keep planning.' : 'Denied from Aero Deck');
    return finish(id, { behavior: 'deny', message: msg });
  }
  if (action === 'allow' || (action === 'allow-edits' && info.kind === 'plan')) {
    const out = { behavior: 'allow' };
    if (info.kind === 'plan') out.updatedInput = info.tool_input; // ExitPlanMode needs its input echoed back
    if (action === 'allow-edits') out.updatedPermissions = [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }];
    return finish(id, out);
  }
  return false;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', d => { b += d; if (b.length > 4e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function start(handlers) {
  onChange = handlers.onChange; onNotify = handlers.onNotify; onNew = handlers.onNew || (() => {});
  const secret = crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
  fs.writeFileSync(SECRET_FILE, secret);

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.headers['x-deck-secret'] !== secret) { res.writeHead(403); return res.end(); }
    let body;
    try { body = await readBody(req); } catch { res.writeHead(400); return res.end(); }

    if (req.url === '/notify') { onNotify(body); res.writeHead(204); return res.end(); }
    if (req.url !== '/permission' && req.url !== '/question') { res.writeHead(404); return res.end(); }

    const tool = String(body.tool_name || 'Unknown tool');
    const kind = req.url === '/question' ? 'question' : tool === 'ExitPlanMode' ? 'plan' : 'permission';
    if (kind === 'question' && !Array.isArray(body.tool_input?.questions)) { res.writeHead(200); return res.end('{}'); }
    const id = crypto.randomUUID();
    const wait = WAIT_MS[kind];
    const info = { id, kind, at: Date.now(), expiresAt: Date.now() + wait, session_id: body.session_id, cwd: body.cwd, tool_name: tool, tool_input: body.tool_input || {} };
    const timer = setTimeout(() => finish(id, {}), wait);
    pending.set(id, { info, res, timer });
    // The hook went away (answered in Claude, session stopped) -> drop the card.
    res.on('close', () => { if (pending.has(id)) { clearTimeout(timer); pending.delete(id); onChange(list()); } });
    onChange(list());
    onNew(info);
  });
  server.requestTimeout = 0;
  server.on('error', e => console.error('approval server:', e.message));
  server.listen(PORT, '127.0.0.1');
}

module.exports = { start, decide };
