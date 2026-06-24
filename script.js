(() => {
  'use strict';
  const cvs = document.getElementById('space');
  const ctx = cvs.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const TAU = Math.PI * 2;

  let W = 0, H = 0, DPR = 1, CX = 0, CY = 0, small = false;
  let snakes = [], flares = [], bg = null, vignette = null;
  let T = 0, last = 0, raf = 0, running = false, hidden = false;
  let mx = 0, my = 0, tmx = 0, tmy = 0;

  let quality = 2, dprCap = 2, fpsInterval = 0;
  let perfWindowStart = 0, perfN = 0, perfBad = 0;

  const SX = new Float64Array(400);
  const spriteCache = {};
  function glow(hex, size){
    const key = hex + size;
    if (spriteCache[key]) return spriteCache[key];
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, hex); grd.addColorStop(0.16, hex); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    spriteCache[key] = c; return c;
  }

  function resizeCanvas(){
    DPR = Math.min(window.devicePixelRatio || 1, dprCap);
    W = innerWidth; H = innerHeight; small = W < 760;
    cvs.width = W * DPR; cvs.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    CX = W / 2; CY = H / 2;
    bakeBackground();
    const vg = ctx.createRadialGradient(CX, CY, Math.min(W, H) * 0.25, CX, CY, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(11,14,20,0)'); vg.addColorStop(1, 'rgba(11,14,20,0.82)');
    vignette = vg;
  }
  function bakeBackground(){
    bg = document.createElement('canvas');
    bg.width = W * DPR; bg.height = H * DPR;
    const b = bg.getContext('2d');
    b.setTransform(DPR, 0, 0, DPR, 0, 0);
    b.fillStyle = '#0b0e14'; b.fillRect(0, 0, W, H);
    const g1 = b.createRadialGradient(W * 0.18, H * 0.22, 0, W * 0.18, H * 0.22, Math.max(W, H) * 0.6);
    g1.addColorStop(0, 'rgba(75,139,190,0.13)'); g1.addColorStop(1, 'rgba(75,139,190,0)');
    b.fillStyle = g1; b.fillRect(0, 0, W, H);
    const g2 = b.createRadialGradient(W * 0.84, H * 0.8, 0, W * 0.84, H * 0.8, Math.max(W, H) * 0.55);
    g2.addColorStop(0, 'rgba(255,212,59,0.07)'); g2.addColorStop(1, 'rgba(255,212,59,0)');
    b.fillStyle = g2; b.fillRect(0, 0, W, H);
    const step = 46;
    b.strokeStyle = 'rgba(75,139,190,0.035)'; b.lineWidth = 1; b.beginPath();
    for (let x = step; x < W; x += step){ b.moveTo(x, 0); b.lineTo(x, H); }
    for (let y = step; y < H; y += step){ b.moveTo(0, y); b.lineTo(W, y); }
    b.stroke();
  }
  function mkSnake(o){
    return Object.assign({
      x: Math.random() * W, y: Math.random() * H, ang: Math.random() * TAU,
      path: [], boost: 0, ph: Math.random() * 40,
      w1: 0.7 + Math.random() * 0.5, w2: 1.6 + Math.random() * 0.9,
      a1: 0.5 + Math.random() * 0.4, a2: 0.22 + Math.random() * 0.2,
      o1: Math.random() * TAU, o2: Math.random() * TAU
    }, o);
  }
  function buildSnakes(){
    const k = small ? 0.74 : 1;
    snakes = [
      mkSnake({ len: Math.round(46 * k), gap: 9, rad: 7 * k, speed: 66, alpha: 0.9, z: 1.0, minQ: 0, eyes: true,
        body: '#4B8BBE', hi: '#9cc4e8', gl: '#5b9bd5', x: W * 0.3, y: H * 0.42 }),
      mkSnake({ len: Math.round(42 * k), gap: 9, rad: 6.4 * k, speed: 78, alpha: 0.92, z: 1.0, minQ: 0, eyes: true,
        body: '#FFD43B', hi: '#FFE873', gl: '#FFD43B', x: W * 0.68, y: H * 0.58 }),
      mkSnake({ len: Math.round(30 * k), gap: 11, rad: 4.6 * k, speed: 48, alpha: 0.42, z: 0.5, minQ: 2, eyes: false,
        body: '#3a6f9a', hi: '#5b9bd5', gl: '#3a6f9a', x: W * 0.82, y: H * 0.2 }),
      mkSnake({ len: Math.round(28 * k), gap: 11, rad: 4.2 * k, speed: 54, alpha: 0.36, z: 0.5, minQ: 2, eyes: false,
        body: '#caa42f', hi: '#FFD43B', gl: '#caa42f', x: W * 0.2, y: H * 0.82 })
    ];
    for (const s of snakes){
      s.maxPts = Math.ceil(s.len * s.gap / 0.6) + 50;
      const dx = -Math.cos(s.ang), dy = -Math.sin(s.ang), px = -dy, py = dx;
      const n = Math.ceil(s.len * s.gap / 1.2) + 12;
      s.path = [];
      for (let i = 0; i < n; i++){
        const d = i * 1.2;
        s.path.push({ x: s.x + dx * d + px * Math.sin(i * 0.05) * 7, y: s.y + dy * d + py * Math.sin(i * 0.05) * 7 });
      }
    }
  }

  function sampleSnake(s, segs){
    const path = s.path;
    if (!path.length){ for (let i = 0; i < segs; i++){ SX[i*2] = s.x; SX[i*2+1] = s.y; } return 0; }
    if (path.length < 2){ for (let i = 0; i < segs; i++){ SX[i*2] = path[0].x; SX[i*2+1] = path[0].y; } return path.length; }
    SX[0] = path[0].x; SX[1] = path[0].y;
    let idx = 1, need = s.gap, acc = 0, cut = path.length;
    for (let i = 0; i < path.length - 1 && idx < segs; i++){
      const a = path[i], b = path[i+1];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx*dx + dy*dy);
      if (d < 1e-4) continue;
      while (acc + d >= need && idx < segs){
        const t = (need - acc) / d;
        SX[idx*2] = a.x + dx*t; SX[idx*2+1] = a.y + dy*t;
        idx++; need += s.gap;
      }
      acc += d;
      if (idx >= segs){ cut = i + 2; break; }
    }
    while (idx < segs){ SX[idx*2] = SX[(idx-1)*2]; SX[idx*2+1] = SX[(idx-1)*2+1]; idx++; }
    return cut;
  }
  function drawSnake(s){
    const segs = quality >= 1 ? s.len : Math.max(12, (s.len * 0.7) | 0);
    const cut = sampleSnake(s, segs);
    if (s.path.length > cut + 2) s.path.length = cut + 2;
    const ox = mx * 24 * s.z, oy = my * 20 * s.z;
    const ba = 1 + s.boost * 0.7;
    const gp = quality >= 1 ? 5 : 1;
    ctx.globalCompositeOperation = 'lighter';
    for (let g = 0; g < gp; g++){
      const i = gp === 1 ? 0 : Math.min(segs - 1, Math.round(g * (segs - 1) / (gp - 1)));
      const tn = i / (segs - 1), r = s.rad * (1 - 0.82 * tn);
      const gr = r * 4.2 + 8;
      ctx.globalAlpha = s.alpha * (i === 0 ? 0.5 : 0.15) * ba;
      ctx.drawImage(glow(s.gl, 64), SX[i*2] + ox - gr, SX[i*2+1] + oy - gr, gr * 2, gr * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = segs - 1; i >= 0; i--){
      const tn = i / (segs - 1), r = s.rad * (1 - 0.82 * tn);
      const px = SX[i*2] + ox, py = SX[i*2+1] + oy;
      ctx.globalAlpha = Math.min(1, s.alpha * (0.5 + 0.5 * (1 - tn)) * ba);
      ctx.fillStyle = s.body;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      if (i % 2 === 0 && i < segs - 2){
        ctx.globalAlpha = s.alpha * 0.32 * ba;
        ctx.fillStyle = s.hi;
        ctx.beginPath(); ctx.arc(px, py - r * 0.2, r * 0.5, 0, TAU); ctx.fill();
      }
    }
    const hx = SX[0] + ox, hy = SX[1] + oy, hr = s.rad * 1.08;
    ctx.globalAlpha = Math.min(1, s.alpha * ba + 0.1);
    ctx.fillStyle = s.body;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.fill();
    if (s.eyes && quality >= 1){
      const dx = SX[0] - SX[2], dy = SX[1] - SX[3], dl = Math.hypot(dx, dy) || 1;
      const ex = dx / dl, ey = dy / dl, pxv = -ey, pyv = ex;
      ctx.fillStyle = '#0b0e14'; ctx.globalAlpha = 0.92;
      for (const sg of [1, -1]){
        ctx.beginPath();
        ctx.arc(hx + ex * hr * 0.28 + pxv * sg * hr * 0.42, hy + ey * hr * 0.28 + pyv * sg * hr * 0.42, hr * 0.17, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function step(dt){
    mx += (tmx - mx) * 0.05; my += (tmy - my) * 0.05;
    const m = 90;
    for (const s of snakes){
      if (quality < s.minQ) continue;
      s.ph += dt;
      const turn = Math.sin(s.ph * s.w1 + s.o1) * s.a1 + Math.sin(s.ph * s.w2 + s.o2) * s.a2;
      s.ang += turn * dt;
      let stx = 0, sty = 0;
      if (s.x < m) stx += 1; if (s.x > W - m) stx -= 1;
      if (s.y < m) sty += 1; if (s.y > H - m) sty -= 1;
      if (stx || sty){
        const desired = Math.atan2(sty, stx);
        let diff = desired - s.ang;
        while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
        s.ang += diff * Math.min(1, dt * 2.4);
      }
      const sp = s.speed * (1 + s.boost * 1.4);
      s.x += Math.cos(s.ang) * sp * dt; s.y += Math.sin(s.ang) * sp * dt;
      if (s.x < -20) s.x = -20; if (s.x > W + 20) s.x = W + 20;
      if (s.y < -20) s.y = -20; if (s.y > H + 20) s.y = H + 20;
      s.path.unshift({ x: s.x, y: s.y });
      if (s.path.length > s.maxPts) s.path.length = s.maxPts;
      s.boost *= 0.94;
    }
    for (let i = flares.length - 1; i >= 0; i--){
      const f = flares[i]; f.life -= dt * 1.5; f.r += (f.mr - f.r) * dt * 4;
      if (f.life <= 0) flares.splice(i, 1);
    }
    T += dt * 1000;
  }
  function draw(){
    if (bg) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#0b0e14'; ctx.fillRect(0, 0, W, H); }
    for (const s of snakes){ if (quality < s.minQ) continue; drawSnake(s); }
    for (const f of flares){
      ctx.globalAlpha = Math.max(0, f.life) * 0.6; ctx.strokeStyle = f.col; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke();
      ctx.globalAlpha = Math.max(0, f.life) * 0.4; const gr = f.r * 0.5 + 8;
      ctx.drawImage(glow(f.col, 64), f.x - gr, f.y - gr, gr * 2, gr * 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H);
  }
  function burst(px, py){
    flares.push({ x: px, y: py, r: 0, mr: small ? 90 : 150, life: 1, col: Math.random() < 0.5 ? '#4B8BBE' : '#FFD43B' });
    const rr = (small ? 200 : 280) ** 2;
    for (const s of snakes){ if (quality < s.minQ) continue; const h = s.path[0] || s; const dx = h.x - px, dy = h.y - py; if (dx*dx + dy*dy < rr) s.boost = 1; }
  }
  function frame(now){
    raf = requestAnimationFrame(frame);
    if (hidden){ last = now; return; }
    if (fpsInterval && now - last < fpsInterval - 1) return;
    let dt = (now - last) / 1000; last = now; if (dt > 0.05) dt = 0.05;
    if (quality > 0 && now >= perfWindowStart){
      perfN++;
      const span = now - perfWindowStart;
      if (span >= 1000){
        const fps = (perfN / span) * 1000;
        if (fps < (quality === 2 ? 50 : 40)){ if (++perfBad >= 2) applyQuality(quality - 1); }
        else perfBad = 0;
        perfWindowStart = now; perfN = 0;
      }
    }
    step(dt); draw();
  }
  function applyQuality(q){
    if (q === quality) return;
    quality = q;
    if (q <= 1){ dprCap = 1; document.documentElement.classList.add('lite'); }
    if (q <= 0){ fpsInterval = 1000 / 30; }
    resizeCanvas();
    perfWindowStart = last + 800; perfN = 0; perfBad = 0;
  }
  function start(){
    if (running) return; running = true;
    last = performance.now();
    perfWindowStart = last + 1200; perfN = 0; perfBad = 0;
    raf = requestAnimationFrame(frame);
  }

  let lastW = innerWidth, resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const widthChanged = innerWidth !== lastW; lastW = innerWidth;
      resizeCanvas();
      if (widthChanged) buildSnakes();
      if (reduce) draw();
    }, 150);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    if (!hidden){ last = performance.now(); perfWindowStart = last + 500; perfN = 0; perfBad = 0; }
  });
  if (!reduce){
    if (fine) addEventListener('mousemove', e => { tmx = (e.clientX / innerWidth - 0.5) * 2; tmy = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
    addEventListener('click', e => { if (e.target.closest('a, nav, footer, button, .panel, .repl, .card')) return; burst(e.clientX, e.clientY); });
  }

  resizeCanvas(); buildSnakes();
  if (reduce){ tmx = 0; tmy = 0; for (let k = 0; k < 280; k++) step(0.033); draw(); } else { start(); }
})();

(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const MILES = [
    { id: 'hello', t: 'test_hello_world', sub: 'первый код на Python' },
    { id: 'script', t: 'test_first_script', sub: 'автоматизировал рутину' },
    { id: 'oop', t: 'test_first_class', sub: 'разобрался в ООП' },
    { id: 'numpy', t: 'test_numpy_pandas', sub: 'данные под контролем' },
    { id: 'plot', t: 'test_first_plot', sub: 'визуализация данных' },
    { id: 'model', t: 'test_first_model', sub: 'scikit-learn' },
    { id: 'torch', t: 'test_pytorch', sub: 'тензоры и autograd' },
    { id: 'scratch', t: 'test_net_from_scratch', sub: 'forward + backprop' },
    { id: 'cnn', t: 'test_first_cnn', sub: 'компьютерное зрение' },
    { id: 'llm', t: 'test_llm_project', sub: 'AI-системы' },
    { id: 'deploy', t: 'test_deploy', sub: 'build in public' }
  ];
  const KEY = 'nip.python.miles';
  function loadDone(){ try { const v = localStorage.getItem(KEY); return v ? JSON.parse(v) : {}; } catch (e) { return {}; } }
  function saveDone(v){ try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  let done = loadDone();

  const grid = $('#milestones-grid'), totalEl = $('#mileTotal'), sumEl = $('#mileSummary');
  if (!grid) return;
  if (totalEl) totalEl.textContent = MILES.length;
  const stTxt = on => on ? 'PASSED' : 'pending';

  function updateSummary(){
    const passed = MILES.filter(m => done[m.id]).length;
    const pend = MILES.length - passed;
    if (!sumEl) return;
    sumEl.classList.toggle('allpass', pend === 0);
    sumEl.innerHTML = pend === 0
      ? `<span class="bar-eq">══</span> <span class="pass-n">${passed} passed</span> <span class="bar-eq">══</span> 🐍`
      : `<span class="bar-eq">══</span> <span class="pass-n">${passed} passed</span>, <span class="pend-n">${pend} pending</span> <span class="bar-eq">══</span>`;
  }
  function render(){
    grid.innerHTML = MILES.map(m => {
      const on = !!done[m.id];
      return `<button class="test ${on ? 'done' : ''}" data-id="${esc(m.id)}" aria-pressed="${on}">
        <span class="test-row"><span class="test-name"><span class="path">journey/</span>${esc(m.t)}</span><span class="lead"></span><span class="test-st">${stTxt(on)}</span></span>
        <span class="test-sub">${esc(m.sub)}</span>
      </button>`;
    }).join('');
    updateSummary();
  }
  grid.addEventListener('click', e => {
    const b = e.target.closest('.test'); if (!b) return;
    const id = b.dataset.id; const on = !done[id];
    if (on) done[id] = true; else delete done[id];
    saveDone(done);
    b.classList.toggle('done', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const st = b.querySelector('.test-st'); if (st) st.textContent = stTxt(on);
    updateSummary();
  });
  render();

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revs = Array.from(document.querySelectorAll('.rv'));
  if (reduce){ revs.forEach(el => el.classList.add('in')); }
  else {
    const io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    revs.forEach(el => io.observe(el));
  }
})();

(() => {
  'use strict';
  const nav = document.querySelector('nav');
  const links = Array.from(document.querySelectorAll('.nav-links a'));
  const ids = ['milestones', 'projects'];
  let ticking = false;
  function onScroll(){
    ticking = false;
    if (nav) nav.classList.toggle('scrolled', scrollY > 20);
    let cur = '';
    for (const id of ids){ const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < innerHeight * 0.45) cur = id; }
    links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + cur));
  }
  addEventListener('scroll', () => { if (!ticking){ ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  const y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
  onScroll();

  const ZEN = [
    { en: 'Beautiful is better than ugly.', ru: 'Красивое лучше уродливого.' },
    { en: 'Explicit is better than implicit.', ru: 'Явное лучше неявного.' },
    { en: 'Simple is better than complex.', ru: 'Простое лучше сложного.' },
    { en: 'Readability counts.', ru: 'Читаемость имеет значение.' },
    { en: 'Errors should never pass silently.', ru: 'Ошибки никогда не должны замалчиваться.' },
    { en: 'There should be one obvious way to do it.', ru: 'Должен быть один очевидный способ это сделать.' },
    { en: 'Now is better than never.', ru: 'Сейчас лучше, чем никогда.' },
    { en: "If the implementation is hard to explain, it's a bad idea.", ru: 'Если реализацию трудно объяснить — идея плохая.' }
  ];
  const zen = document.getElementById('zen'), zl = document.getElementById('zenLine'), zr = document.getElementById('zenRu');
  let zi = 0;
  if (zen && zl && zr){
    zen.addEventListener('click', () => {
      zi = (zi + 1) % ZEN.length;
      zl.textContent = ZEN[zi].en; zr.textContent = ZEN[zi].ru;
    });
  }
})();
