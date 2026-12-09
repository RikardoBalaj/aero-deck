// Connects Claude Code's approval prompts to Aero Deck by adding three hooks to ~/.claude/settings.json:
//   PermissionRequest            -> tool permissions + plan approvals show as cards in Aero Deck
//   PreToolUse (AskUserQuestion) -> Claude's questions show as cards in Aero Deck
//   Notification                 -> marks sessions that are waiting for you
// A backup of settings.json is written first. Run with --remove to take the hooks out again.
const fs = require('fs');
const os = require('os');
const path = require('path');

const settingsPath = path.join(os.homedir(), '.claude', 'settings.json');
// Run from inside the Claude desktop app (an MSIX package), AppData\Local is a private view that other programs
// can't see. Use the real folder under Packages\<app>\LocalCache so hooks also work for claude in a normal terminal.
function realDir(dir) {
  const local = process.env.LOCALAPPDATA, pkgs = local && path.join(local, 'Packages');
  if (!local || !dir.toLowerCase().startsWith(local.toLowerCase() + path.sep) || dir.toLowerCase().startsWith(pkgs.toLowerCase())) return dir;
  const rel = path.relative(local, dir);
  try {
    for (const p of fs.readdirSync(pkgs)) {
      const cand = path.join(pkgs, p, 'LocalCache', 'Local', rel);
      if (fs.existsSync(cand)) return cand;
    }
  } catch {}
  return dir;
}
const hookScript = path.join(realDir(__dirname), 'permission.js');
const cmd = kind => `node "${hookScript}" ${kind}`;
const remove = process.argv.includes('--remove');

const raw = fs.readFileSync(settingsPath, 'utf8');
const settings = JSON.parse(raw);
const backup = `${settingsPath}.before-aero-deck-${Date.now()}`;
fs.writeFileSync(backup, raw);

settings.hooks = settings.hooks || {};
const isOurs = entry => (entry.hooks || []).some(h => typeof h.command === 'string' && /aero-deck[\\/]+hook[\\/]+permission\.js/i.test(h.command));
for (const ev of ['PermissionRequest', 'PreToolUse', 'Notification']) {
  settings.hooks[ev] = (settings.hooks[ev] || []).filter(e => !isOurs(e));
  if (!settings.hooks[ev].length) delete settings.hooks[ev];
}

if (!remove) {
  (settings.hooks.PermissionRequest = settings.hooks.PermissionRequest || []).push({
    matcher: '', hooks: [{ type: 'command', command: cmd('PermissionRequest'), timeout: 960 }]
  });
  (settings.hooks.PreToolUse = settings.hooks.PreToolUse || []).push({
    matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: cmd('Question'), timeout: 960 }]
  });
  (settings.hooks.Notification = settings.hooks.Notification || []).push({
    matcher: '', hooks: [{ type: 'command', command: cmd('Notification'), timeout: 5 }]
  });
}

fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
console.log(remove ? 'Aero Deck approval hooks removed.' : 'Aero Deck approval hooks installed.');
console.log('Backup of your previous settings: ' + backup);
