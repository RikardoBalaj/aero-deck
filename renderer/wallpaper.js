// Animated Vista-style wallpaper: sky gradient, aurora ribbons, rising bokeh bubbles, grassy glow.
(() => {
  const cv = document.getElementById('wallpaper');
  const ctx = cv.getContext('2d');
  let w = 0, h = 0, t = 0, last = 0, running = true;
  const FPS = 15, SCALE = 0.5; // half-res: aurora + bokeh are soft anyway, and it keeps the GPU process quiet

  function resize() { w = cv.width = Math.round(cv.clientWidth * SCALE); h = cv.height = Math.round(cv.clientHeight * SCALE); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  window.addEventListener('resize', resize); resize();

  const bubbles = Array.from({ length: 26 }, () => spawn(true));
  function spawn(anyY) {
    const r = 6 + Math.random() * 26;
    return { x: Math.random() * 1024, y: anyY ? Math.random() * 640 : 640 + r, r, v: 0.12 + Math.random() * 0.35, drift: Math.random() * Math.PI * 2, a: 0.25 + Math.random() * 0.45 };
  }

  const ribbons = [
    { y: .30, amp: 38, len: .0042, speed: .00055, hue: [120, 255, 190], width: 70, phase: 0 },
    { y: .42, amp: 52, len: .0031, speed: .00038, hue: [90, 230, 255], width: 95, phase: 2 },
    { y: .22, amp: 30, len: .0056, speed: .0007, hue: [220, 255, 255], width: 40, phase: 4 },
    { y: .55, amp: 44, len: .0036, speed: .00045, hue: [140, 255, 140], width: 60, phase: 1 }
  ];

  function sky() {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0757a8'); g.addColorStop(.35, '#1f8fd8'); g.addColorStop(.7, '#69c6ef'); g.addColorStop(1, '#bff0ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // soft sun bloom top-right
    const s = ctx.createRadialGradient(w * .86, h * .05, 0, w * .86, h * .05, h * .75);
    s.addColorStop(0, 'rgba(255,255,235,.55)'); s.addColorStop(.25, 'rgba(255,255,220,.18)'); s.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = s; ctx.fillRect(0, 0, w, h);
    // grass glow at the bottom
    const gr = ctx.createLinearGradient(0, h * .8, 0, h);
    gr.addColorStop(0, 'rgba(90,210,70,0)'); gr.addColorStop(1, 'rgba(90,210,70,.45)');
    ctx.fillStyle = gr; ctx.fillRect(0, h * .8, w, h * .2);
  }

  function ribbon(r) {
    const base = h * r.y;
    ctx.beginPath();
    for (let x = -20; x <= w + 20; x += 16) {
      const y = base + Math.sin(x * r.len + t * r.speed + r.phase) * r.amp + Math.sin(x * r.len * 2.3 - t * r.speed * 1.7) * r.amp * .35;
      x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    const [R, G, B] = r.hue;
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, `rgba(${R},${G},${B},0)`); g.addColorStop(.3, `rgba(${R},${G},${B},.55)`);
    g.addColorStop(.7, `rgba(${R},${G},${B},.45)`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
    ctx.strokeStyle = g; ctx.lineCap = 'round';
    for (const [lw, a] of [[r.width, .10], [r.width * .45, .16], [r.width * .12, .5], [2, .9]]) {
      ctx.globalAlpha = a; ctx.lineWidth = lw; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function bubble(b) {
    const x = b.x + Math.sin(t * .0008 + b.drift) * 14;
    const g = ctx.createRadialGradient(x - b.r * .35, b.y - b.r * .4, b.r * .05, x, b.y, b.r);
    g.addColorStop(0, `rgba(255,255,255,${b.a})`); g.addColorStop(.45, `rgba(255,255,255,${b.a * .12})`);
    g.addColorStop(.85, `rgba(200,245,255,${b.a * .35})`); g.addColorStop(1, `rgba(255,255,255,${b.a * .8})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
  }

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - last < 1000 / FPS) return;
    t += now - last; last = now;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); const W0 = w, H0 = h; w = W0 / SCALE; h = H0 / SCALE;
    sky();
    ctx.globalCompositeOperation = 'lighter';
    ribbons.forEach(ribbon);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i]; b.y -= b.v;
      if (b.y < -b.r) bubbles[i] = spawn(false);
      bubble(bubbles[i]);
    }
    w = W0; h = H0;
  }
  document.addEventListener('visibilitychange', () => {
    running = !document.hidden;
    if (running) { last = performance.now(); requestAnimationFrame(frame); }
  });
  requestAnimationFrame(n => { last = n; frame(n); });
})();
