// Aero Deck renderer
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- glossy orb drawing ----------
function levelColor(left) { // left = fraction remaining
  if (left > .5) return ['#b8ff9a', '#3fc22a', '#16820a'];
  if (left > .2) return ['#fff0a0', '#ffc21f', '#c98400'];
  return ['#ffc0a8', '#f2552d', '#a82109'];
}
function drawOrb(cv, left, t, empty) {
  const s = cv.width, c = cv.getContext('2d'), r = s / 2 - 4, cx = s / 2, cy = s / 2;
  c.clearRect(0, 0, s, s);
  // glass body
  let g = c.createRadialGradient(cx, cy - r * .2, r * .2, cx, cy, r);
  g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(.85, 'rgba(160,215,245,.35)'); g.addColorStop(1, 'rgba(40,110,170,.7)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  // liquid
  if (!empty) {
    c.save(); c.beginPath(); c.arc(cx, cy, r - 3, 0, Math.PI * 2); c.clip();
    const level = cy + r - (2 * r) * Math.max(0, Math.min(1, left));
    const [hi, mid, lo] = levelColor(left);
    c.beginPath(); c.moveTo(0, s);
    for (let x = 0; x <= s; x += 4) c.lineTo(x, level + Math.sin(x * .07 + t * .003) * 3 + Math.sin(x * .13 - t * .002) * 1.5);
    c.lineTo(s, s); c.closePath();
    g = c.createLinearGradient(0, level - 6, 0, s);
    g.addColorStop(0, hi); g.addColorStop(.35, mid); g.addColorStop(1, lo);
    c.fillStyle = g; c.fill();
    // tiny bubbles in the liquid
    c.fillStyle = 'rgba(255,255,255,.55)';
    for (let i = 0; i < 5; i++) {
      const by = s - ((t * .02 * (1 + i * .3) + i * 37) % (s - level + 10));
      if (by > level + 4) { c.beginPath(); c.arc(cx - r * .5 + i * r * .25, by, 1.6 + (i % 2), 0, Math.PI * 2); c.fill(); }
    }
    c.restore();
  }
  // rim
  c.lineWidth = 1.5; c.strokeStyle = 'rgba(10,55,100,.75)'; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(cx, cy, r - 1.5, 0, Math.PI * 2); c.stroke();
  // top gloss
  g = c.createLinearGradient(0, cy - r, 0, cy);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,.05)');
  c.fillStyle = g; c.beginPath(); c.ellipse(cx, cy - r * .48, r * .72, r * .42, 0, 0, Math.PI * 2); c.fill();
  // bottom caustic
  g = c.createRadialGradient(cx, cy + r * .8, 0, cx, cy + r * .8, r * .6);
  g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy + r * .8, r * .6, 0, Math.PI * 2); c.fill();
}

// Logo / app icon: aqua orb with a spark
function drawLogo(cv) {
  const s = cv.width, c = cv.getContext('2d'), r = s / 2 - 1, cx = s / 2;
  let g = c.createRadialGradient(cx * .8, cx * .6, 0, cx, cx, r);
  g.addColorStop(0, '#e9fbff'); g.addColorStop(.35, '#3fc6f0'); g.addColorStop(.8, '#0a6fc2'); g.addColorStop(1, '#063f7a');
  c.fillStyle = g; c.beginPath(); c.arc(cx, cx, r, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#ffffff'; c.globalAlpha = .95; c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .18 : r * .55; c.lineTo(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr); }
  c.closePath(); c.fill(); c.globalAlpha = 1;
  g = c.createLinearGradient(0, 0, 0, cx);
  g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.beginPath(); c.ellipse(cx, cx * .55, r * .7, r * .42, 0, 0, Math.PI * 2); c.fill();
}
drawLogo($('logo'));
{ const big = document.createElement('canvas'); big.width = big.height = 64; drawLogo(big); window.deck.setIcon(big.toDataURL()); }

// ---------- helpers ----------
function fmtNum(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); }
function ago(ms) {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm'; return Math.floor(s / 86400) + 'd';
}
function until(iso) {
  if (!iso) return '';
  const s = (new Date(iso) - Date.now()) / 1000; if (s <= 0) return 'resetting…';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return 'resets in ' + (d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`);
}

// ---------- usage ----------
let orbData = [];
function renderUsage(u) {
  const box = $('orbs');
  if (!u || u.status === 'loading') { box.innerHTML = '<div class="orb-note">Checking your plan usage…</div>'; orbData = []; $('usage-tag').textContent = ''; return; }
  if (!u.windows || u.status === 'signin' || u.status === 'disk') {
    const signin = u.status === 'signin', disk = u.status === 'disk';
    const mins = u.retryAt ? Math.max(1, Math.round((u.retryAt - Date.now()) / 60000)) : 3;
    $('usage-tag').textContent = signin ? '· sign-in needed' : disk ? '· disk full' : '· waiting';
    const kind = signin ? 'signin' : disk ? 'disk' : 'busy:' + mins;
    if (box.dataset.kind !== kind) {
      box.dataset.kind = kind; box.dataset.sig = '';
      box.innerHTML = signin
        ? `<div class="orb-wrap signin"><div class="orb"><canvas width="112" height="112"></canvas></div>
        <div class="orb-note">Aero Deck renews the Claude CLI sign-in by itself, but this one has fully run out.<br>Open a terminal, run <code>claude</code> and type <code>/login</code> once.<br><br>
        <button class="gel blue small" id="btn-signin">Open terminal</button></div></div>`
        : `<div class="orb-wrap signin"><div class="orb"><canvas width="112" height="112"></canvas></div>
        <div class="orb-note">${disk ? "Your C: drive is full, so the renewed sign-in can't be saved.<br>Free some space and this fixes itself within 3 minutes."
          : `Couldn't get your usage just now.<br>Aero Deck will try again in about ${mins} min.`}</div></div>`;
      drawOrb(box.querySelector('canvas'), 0, 0, true);
      if (signin) $('btn-signin').onclick = () => window.deck.signin();
    }
    orbData = []; return;
  }
  box.dataset.kind = '';
  $('usage-tag').textContent = u.status === 'stale' ? '· last known' : '· live';
  const ws = u.windows.filter(w => ['five_hour', 'seven_day'].includes(w.key));
  const list = ws.length ? ws : u.windows.slice(0, 2);
  const sig = list.map(w => w.key).join();
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = list.map(w => `<div class="orb-wrap"><div class="orb"><canvas width="112" height="112"></canvas></div>
      <div class="orb-info"><div class="pct"></div><div class="lbl"></div><div class="rst"></div></div></div>`).join('');
  }
  orbData = list.map((w, i) => {
    const el = box.children[i], left = Math.max(0, 100 - w.used);
    el.querySelector('.pct').innerHTML = `${Math.round(left)}<small>% left</small>`;
    el.querySelector('.lbl').textContent = w.label;
    el.querySelector('.rst').textContent = until(w.resetsAt);
    return { cv: el.querySelector('canvas'), left: left / 100 };
  });
}
(function animateOrbs(now) {
  if (!document.hidden) orbData.forEach(o => drawOrb(o.cv, o.left, now));
  setTimeout(() => requestAnimationFrame(animateOrbs), 70);
})(0);

// ---------- today ----------
function renderStats(s) {
  $('m-prompts').textContent = fmtNum(s.prompts);
  $('m-replies').textContent = fmtNum(s.replies);
  $('m-tokens').textContent = fmtNum(s.outTokens);
  $('m-sessions').textContent = fmtNum(s.sessions);
  $('today-tag').textContent = `· ${fmtNum(s.inTokens)} tokens read`;
  $('tools').innerHTML = s.tools.map(([n, c]) => `<span class="chip">${esc(n)}<b>${c}</b></span>`).join('') || '<span class="tag">No tool calls yet today</span>';
  // sparkline of prompts per hour
  const cv = $('spark'), c = cv.getContext('2d'), W = cv.width, H = cv.height, max = Math.max(1, ...s.hours), bw = W / 24;
  c.clearRect(0, 0, W, H);
  const nowH = new Date().getHours();
  s.hours.forEach((v, i) => {
    const bh = Math.max(2, (v / max) * (H - 12)), x = i * bw + 2, y = H - bh - 10;
    const g = c.createLinearGradient(0, y, 0, H - 10);
    g.addColorStop(0, i === nowH ? '#ffe27a' : '#8fe0ff'); g.addColorStop(.5, i === nowH ? '#f0a800' : '#1f95dc'); g.addColorStop(1, i === nowH ? '#c97f00' : '#0b5fa8');
    c.fillStyle = v ? g : 'rgba(20,90,150,.15)'; c.fillRect(x, y, bw - 4, bh);
    if (v) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(x + 1, y + 1, bw - 6, Math.min(bh / 2, 6)); }
    if (i % 6 === 0) { c.fillStyle = '#2f5b82'; c.font = '10px Segoe UI'; c.fillText(String(i).padStart(2, '0'), x, H - 1); }
  });
}

// ---------- sessions ----------
let sessionsCache = [], pendingSessions = new Set();
function renderSessions(list) {
  sessionsCache = list;
  const busy = list.filter(s => s.status === 'busy').length;
  $('sess-tag').textContent = list.length ? `· ${list.length} open · ${busy} working` : '';
  if (!list.length) { $('sessions').innerHTML = '<div class="empty">No Claude sessions running right now.</div>'; return; }
  $('sessions').innerHTML = list.map(s => {
    const needs = s.needs || pendingSessions.has(s.id);
    const cls = needs ? 'needs' : s.status === 'busy' ? 'busy' : 'idle';
    const label = pendingSessions.has(s.id) ? 'waiting for approval' : s.needs === 'next_step' ? 'question for you' : s.needs === 'idle_prompt' ? 'waiting for you' : s.needs ? 'needs you' : s.status === 'busy' ? `working · ${ago(s.since)}` : `idle · ${ago(s.since)}`;
    const src = s.entrypoint === 'claude-desktop' ? 'Desktop' : s.entrypoint === 'cli' ? 'CLI' : (s.entrypoint || s.kind || '');
    return `<div class="sess" data-id="${esc(s.id)}"><span class="gem ${cls}"></span>
      <div class="name">${esc(s.name)}${s.project && s.project !== s.name ? `<span class="proj">${esc(s.project)}</span>` : ''}</div>
      <span class="state ${needs ? 'needs' : ''}">${esc(label)}</span><span class="src">${esc(src)}</span></div>`;
  }).join('');
}
$('sessions').addEventListener('click', e => {
  const row = e.target.closest('.sess');
  const s = row && sessionsCache.find(x => x.id === row.dataset.id);
  window.deck.openSession(s && s.hostId);
});

// ---------- approvals ----------
function describe(a) {
  const i = a.tool_input || {};
  switch (a.tool_name) {
    case 'Bash': case 'PowerShell': return { title: `wants to run ${a.tool_name}`, body: (i.description ? `# ${i.description}\n` : '') + (i.command || '') };
    case 'ExitPlanMode': return { title: 'has a plan ready for approval', body: i.plan || '(plan text not included)' };
    case 'Edit': case 'Write': case 'NotebookEdit': return { title: `wants to ${a.tool_name === 'Write' ? 'write' : 'edit'} a file`, body: i.file_path || i.notebook_path || JSON.stringify(i, null, 1) };
    case 'WebFetch': return { title: 'wants to fetch a web page', body: i.url || '' };
    default: return { title: `wants to use ${a.tool_name}`, body: JSON.stringify(i, null, 1) };
  }
}
let approvalsCache = [];
function renderApprovals(approvals) {
  approvalsCache = approvals;
  pendingSessions = new Set(approvals.map(a => a.session_id));
  // Next-step questions come from the session list; show them after the approvals.
  const nextSteps = sessionsCache.filter(s => s.nextStep && !pendingSessions.has(s.id))
    .map(s => ({ id: 'ns:' + s.nextStep.key, kind: 'nextstep', session_id: s.id, hostId: s.hostId, ...s.nextStep }));
  const list = [...approvals, ...nextSteps];
  $('approvals').hidden = !list.length;
  const cards = $('cards');
  // keep existing cards (don't reset scroll) – only add/remove
  const ids = new Set(list.map(a => a.id));
  [...cards.children].forEach(el => { if (!ids.has(el.dataset.id)) el.remove(); });
  for (const a of list) {
    if (cards.querySelector(`[data-id="${a.id}"]`)) continue;
    const sess = sessionsCache.find(s => s.id === a.session_id);
    const who = esc(sess ? sess.name : 'A session');
    const el = a.kind === 'plan' ? planCard(a, who) : a.kind === 'question' ? questionCard(a, who) : a.kind === 'nextstep' ? nextStepCard(a, who) : permissionCard(a, who);
    el.dataset.id = a.id; el.dataset.exp = a.expiresAt; el.dataset.start = a.at;
    cards.appendChild(el);
  }
  $('approvals').classList.toggle('tall', list.some(a => a.kind !== 'permission'));
  renderSessions(sessionsCache);
}

// Claude's end-of-turn question ("Commit and push?"). Aero Deck can't answer it: Claude only takes that
// answer from you, inside the session. So the card shows the question and opens the session in Claude.
function nextStepCard(a, who) {
  const el = document.createElement('div');
  el.className = 'card wide nextstep';
  el.innerHTML = `<div class="who"><b>${who}</b> has a question for you</div>
    <div class="ns-ask"></div>
    <div class="ns-recap"></div>
    <div class="ns-opts"></div>
    <div class="row-btns"><button class="gel blue open">Open in Claude to answer</button></div>`;
  el.querySelector('.ns-ask').textContent = a.ask;
  el.querySelector('.ns-recap').textContent = a.recap;
  const opts = el.querySelector('.ns-opts');
  for (const o of a.options || []) { const c = document.createElement('span'); c.className = 'chip'; c.textContent = o; opts.appendChild(c); }
  opts.hidden = !(a.options || []).length;
  el.querySelector('.open').onclick = () => window.deck.openSession(a.hostId);
  return el;
}

const lock = el => el.querySelectorAll('button, input, textarea').forEach(b => (b.disabled = true));
const inClaude = (a, el) => { const b = el.querySelector('.later'); b.onclick = () => { lock(el); window.deck.decide(a.id, 'release'); }; };

function permissionCard(a, who) {
  const d = describe(a);
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `<div class="who"><b>${who}</b> ${esc(d.title)} <button class="later" title="Show this prompt in the Claude app instead">answer in Claude</button></div>
    <div class="btns"><button class="gel green">Allow</button><button class="gel red">Deny</button></div>
    <div class="what"></div><div class="timer"><i></i></div>`;
  el.querySelector('.what').textContent = d.body;
  const [allow, deny] = el.querySelectorAll('.btns button');
  allow.onclick = () => { lock(el); window.deck.decide(a.id, 'allow'); };
  deny.onclick = () => { lock(el); window.deck.decide(a.id, 'deny'); };
  inClaude(a, el);
  return el;
}

function planCard(a, who) {
  const el = document.createElement('div');
  el.className = 'card wide plan';
  el.innerHTML = `<div class="who"><b>${who}</b> has a plan ready for your approval <button class="later" title="Show this prompt in the Claude app instead">answer in Claude</button></div>
    <div class="plan-text"></div>
    <div class="row-btns">
      <button class="gel green" data-act="allow">Approve</button>
      <button class="gel blue" data-act="allow-edits" title="Approve and let Claude edit files without asking for the rest of this session">Approve + auto-accept edits</button>
      <button class="gel red" data-act="more">Keep planning…</button>
    </div>
    <div class="feedback" hidden><textarea placeholder="What should Claude change in the plan?"></textarea><button class="gel red" data-act="deny">Send feedback</button></div>
    <div class="timer"><i></i></div>`;
  el.querySelector('.plan-text').textContent = a.tool_input.plan || '(The plan text was not included.)';
  const fb = el.querySelector('.feedback'), ta = el.querySelector('textarea');
  el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const act = b.dataset.act;
    if (act === 'more') { fb.hidden = false; ta.focus(); return; }
    lock(el);
    window.deck.decide(a.id, act, act === 'deny' ? { message: ta.value } : undefined);
  });
  inClaude(a, el);
  return el;
}

function questionCard(a, who) {
  const qs = a.tool_input.questions || [];
  const el = document.createElement('div');
  el.className = 'card wide question';
  el.innerHTML = `<div class="who"><b>${who}</b> is asking you ${qs.length > 1 ? `${qs.length} questions` : 'a question'} <button class="later" title="Show this question in the Claude app instead">answer in Claude</button></div>
    <div class="qs"></div>
    <div class="row-btns"><button class="gel green submit" disabled>Send answer</button></div>
    <div class="timer"><i></i></div>`;
  const chosen = qs.map(() => new Set());
  const other = qs.map(() => '');
  const submit = el.querySelector('.submit');
  const ready = () => qs.every((_, i) => chosen[i].size || other[i].trim());
  qs.forEach((q, i) => {
    const box = document.createElement('div');
    box.className = 'q';
    box.innerHTML = `<div class="qh">${q.header ? `<span class="chip">${esc(q.header)}</span>` : ''}${esc(q.question)}${q.multiSelect ? ' <span class="tag">(pick any)</span>' : ''}</div><div class="opts"></div>
      <input class="other" placeholder="Or type your own answer…">`;
    const opts = box.querySelector('.opts');
    (q.options || []).forEach(o => {
      const b = document.createElement('button');
      b.className = 'opt'; b.title = o.description || '';
      b.innerHTML = `<b>${esc(o.label)}</b>${o.description ? `<span>${esc(o.description)}</span>` : ''}`;
      b.onclick = () => {
        if (!q.multiSelect) { chosen[i].clear(); opts.querySelectorAll('.opt').forEach(x => x.classList.remove('on')); }
        if (chosen[i].has(o.label)) { chosen[i].delete(o.label); b.classList.remove('on'); } else { chosen[i].add(o.label); b.classList.add('on'); }
        submit.disabled = !ready();
      };
      opts.appendChild(b);
    });
    box.querySelector('.other').oninput = e => { other[i] = e.target.value; submit.disabled = !ready(); };
    el.querySelector('.qs').appendChild(box);
  });
  submit.onclick = () => {
    const answers = {};
    qs.forEach((q, i) => {
      const picks = [...chosen[i]];
      if (other[i].trim()) picks.push(other[i].trim());
      answers[q.question] = picks.join(', ');
    });
    lock(el);
    window.deck.decide(a.id, 'answer', { answers });
  };
  inClaude(a, el);
  return el;
}
setInterval(() => {
  for (const el of $('cards').children) {
    const exp = +el.dataset.exp, st = +el.dataset.start, f = Math.max(0, (exp - Date.now()) / (exp - st));
    const bar = el.querySelector('.timer i');
    if (bar) bar.style.width = (f * 100) + '%';
  }
}, 200);

// ---------- wiring ----------
window.deck.onState(s => { renderSessions(s.sessions); renderApprovals(approvalsCache); renderStats(s.stats); renderUsage(s.usage); });
window.deck.onApprovals(renderApprovals);
$('btn-min').onclick = () => window.deck.win('min');
$('btn-close').onclick = () => window.deck.win('close');
$('btn-snap').onclick = () => window.deck.win('snap');
$('btn-open').onclick = () => window.deck.openClaude();
function clock() { $('clock').textContent = new Date().toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }); }
clock(); setInterval(clock, 10000);
