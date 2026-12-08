// Claude Code hook -> Aero Deck.
//   node permission.js PermissionRequest   (tool permissions + plan approvals)
//   node permission.js Question            (PreToolUse on AskUserQuestion)
//   node permission.js Notification
// Prints a decision ONLY when the user clicked in Aero Deck. Every other path (app closed, timeout,
// "Answer in Claude", error) prints nothing and exits 0, so Claude's normal prompt appears.
const http = require('http');
const fs = require('fs');
const path = require('path');

const kind = process.argv[2] || 'PermissionRequest';
const LIMIT = kind === 'Notification' ? 3000 : kind === 'Question' ? 905000 : 905000;
const quit = () => process.exit(0);
setTimeout(quit, LIMIT + 5000).unref();

let raw = '';
process.stdin.on('data', d => (raw += d));
process.stdin.on('end', () => {
  let input, secret;
  try { input = JSON.parse(raw); secret = fs.readFileSync(path.join(__dirname, 'secret.txt'), 'utf8').trim(); } catch { return quit(); }

  if (kind === 'Notification') {
    return post('/notify', { session_id: input.session_id, type: input.notification_type, message: input.message, at: Date.now() }, secret, 1500, quit);
  }

  if (kind === 'Question') {
    if (input.tool_name !== 'AskUserQuestion') return quit();
    return post('/question', { session_id: input.session_id, cwd: input.cwd, tool_name: input.tool_name, tool_input: input.tool_input }, secret, LIMIT, (status, text) => {
      try {
        const d = JSON.parse(text || '{}');
        if (status === 200 && d.kind === 'question' && d.answers && typeof d.answers === 'object') {
          process.stdout.write(JSON.stringify({ hookSpecificOutput: {
            hookEventName: 'PreToolUse', permissionDecision: 'allow',
            updatedInput: { ...input.tool_input, answers: d.answers }
          } }));
        }
      } catch {}
      quit();
    });
  }

  // PermissionRequest. Questions are handled by the PreToolUse hook above.
  if (input.tool_name === 'AskUserQuestion') return quit();
  post('/permission', { session_id: input.session_id, cwd: input.cwd, tool_name: input.tool_name, tool_input: input.tool_input }, secret, LIMIT, (status, text) => {
    try {
      const d = JSON.parse(text || '{}');
      if (status === 200 && (d.behavior === 'allow' || d.behavior === 'deny')) {
        const decision = { behavior: d.behavior };
        if (d.behavior === 'allow' && d.updatedInput) decision.updatedInput = d.updatedInput;
        if (d.behavior === 'allow' && Array.isArray(d.updatedPermissions)) decision.updatedPermissions = d.updatedPermissions;
        if (d.behavior === 'deny' && d.message) decision.message = d.message;
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));
      }
    } catch {}
    quit();
  });
});

function post(route, body, secret, timeout, done) {
  const data = JSON.stringify(body);
  const req = http.request({
    host: '127.0.0.1', port: 47823, path: route, method: 'POST', timeout,
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'X-Deck-Secret': secret }
  }, res => { let t = ''; res.on('data', c => (t += c)); res.on('end', () => done(res.statusCode, t)); });
  req.on('error', () => done(0, ''));
  req.on('timeout', () => req.destroy());
  req.end(data);
}
