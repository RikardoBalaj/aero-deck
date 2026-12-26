// Run with: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const store = require('../token');
function setup() {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aero-tok-')), 'c.json');
  fs.writeFileSync(f, JSON.stringify({ mcpOAuth: { keep: 1 }, claudeAiOauth: { accessToken: 'a1', refreshToken: 'r1', expiresAt: 1, subscriptionType: 'pro' } }));
  return f;
}
const good = async () => ({ status: 200, text: JSON.stringify({ access_token: 'a2', refresh_token: 'r2', expires_in: 28800 }) });
test('saves new tokens and keeps other fields', async () => {
  const f = setup(), s = store(f, { send: good });
  assert.equal(await s.renew(), 'ok');
  const c = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.deepEqual([c.mcpOAuth.keep, c.claudeAiOauth.accessToken, c.claudeAiOauth.refreshToken, c.claudeAiOauth.subscriptionType], [1, 'a2', 'r2', 'pro']);
  assert.equal(s.expired(), false); assert.equal(fs.existsSync(f + '.aero-tmp'), false);
});
test('full disk: never spends the refresh token', async () => {
  const f = setup(), old = fs.readFileSync(f, 'utf8'); let calls = 0;
  const fsx = { ...fs, writeSync() { throw Object.assign(new Error(), { code: 'ENOSPC' }); } };
  assert.equal(await store(f, { fsx, send: () => (calls++, good()) }).renew(), 'disk');
  assert.equal(calls, 0); assert.equal(fs.readFileSync(f, 'utf8'), old); assert.equal(fs.existsSync(f + '.aero-tmp'), false);
});
test('rejected token: asks once, then waits for a new sign-in', async () => {
  const f = setup(); let calls = 0;
  const s = store(f, { send: async () => (calls++, { status: 400, text: '{}' }) });
  assert.equal(await s.renew(), 'signin'); assert.equal(await s.renew(), 'signin'); assert.equal(calls, 1);
});
test('network trouble is not a sign-out, and parallel calls share one request', async () => {
  const f = setup(); let calls = 0;
  const s = store(f, { send: async () => { calls++; throw new Error('offline'); } });
  assert.deepEqual(await Promise.all([s.renew(), s.renew()]), ['retry', 'retry']); assert.equal(calls, 1);
});
