// Keeps the Claude CLI's short-lived access token fresh, the same way the CLI does. The refresh token goes only
// to Anthropic's token endpoint and the new tokens go back to ~/.claude/.credentials.json. Nothing is logged.
//
// A refresh token works once: as soon as Anthropic answers, the old one is dead. So the disk space for the answer is
// reserved BEFORE asking. If the disk is full we never ask, and the saved sign-in stays valid.
const fs = require('fs');
const https = require('https');

const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const RESERVE = 64 * 1024;

function post(body) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: 'platform.claude.com', path: '/v1/oauth/token', method: 'POST', timeout: 15000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'aero-deck' }
    }, res => {
      let text = ''; res.on('data', c => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, text }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.end(body);
  });
}

module.exports = function tokenStore(file, { send = post, fsx = fs } = {}) {
  let running = null, rejected = null;
  const read = () => { try { return JSON.parse(fsx.readFileSync(file, 'utf8')); } catch { return null; } };
  const get = () => read()?.claudeAiOauth?.accessToken || null;
  const expired = () => { const e = read()?.claudeAiOauth?.expiresAt; return typeof e === 'number' && e - Date.now() < 60000; };

  // Returns 'ok', 'signin' (the sign-in is really gone), 'disk' (nowhere to save it) or 'retry' (network trouble).
  async function renew(badToken) {
    const before = read();
    const o = before?.claudeAiOauth;
    if (!o?.refreshToken) return 'signin';
    // The CLI may have renewed it already.
    if (o.expiresAt - Date.now() > 60000 && o.accessToken !== badToken) return 'ok';
    if (o.refreshToken === rejected) return 'signin';

    const tmp = file + '.aero-tmp';
    let fd;
    try {
      fd = fsx.openSync(tmp, 'w', 0o600);
      const pad = Buffer.alloc(Math.max(RESERVE, JSON.stringify(before).length * 2), ' ');
      if (fsx.writeSync(fd, pad, 0, pad.length, 0) !== pad.length) throw new Error('short write');
      fsx.fsyncSync(fd);
    } catch {
      drop(fd, tmp);
      return 'disk';
    }

    let res;
    try { res = await send(JSON.stringify({ grant_type: 'refresh_token', refresh_token: o.refreshToken, client_id: CLIENT_ID })); }
    catch { drop(fd, tmp); return 'retry'; }
    let d = null;
    try { d = JSON.parse(res.text); } catch {}
    if (res.status !== 200 || !d?.access_token) {
      drop(fd, tmp);
      if (read()?.claudeAiOauth?.refreshToken !== o.refreshToken) return 'ok'; // the CLI got there first
      if (res.status === 400 || res.status === 401) { rejected = o.refreshToken; return 'signin'; }
      return 'retry';
    }

    const now = read() || before;            // keep every other field (MCP sign-ins etc.)
    now.claudeAiOauth = {
      ...now.claudeAiOauth,
      accessToken: d.access_token,
      refreshToken: d.refresh_token || o.refreshToken,
      expiresAt: Date.now() + (Number(d.expires_in) || 3600) * 1000
    };
    if (d.scope) now.claudeAiOauth.scopes = String(d.scope).split(' ');
    const out = Buffer.from(JSON.stringify(now));
    fsx.writeSync(fd, out, 0, out.length, 0);
    fsx.ftruncateSync(fd, out.length);
    fsx.fsyncSync(fd);
    fsx.closeSync(fd);
    for (let i = 0; ; i++) {                 // another program may hold the file for a moment
      try { fsx.renameSync(tmp, file); return 'ok'; }
      catch (e) {
        if (i === 20) { fsx.copyFileSync(tmp, file); return 'ok'; }
        await new Promise(r => setTimeout(r, 100));
      }
    }
  }
  function drop(fd, tmp) {
    try { if (fd !== undefined) fsx.closeSync(fd); } catch {}
    try { fsx.unlinkSync(tmp); } catch {}
  }

  return {
    get, expired,
    renew: bad => (running = running || renew(bad).catch(() => 'retry').finally(() => { running = null; }))
  };
};
