// Атмосфера глав: четыре зоны фона, которые перетекают друг в друга по мере прокрутки.
// Веса зон зависят от положения скролла (не от таймера): на стыке двух глав их фоны
// смешиваются плавно, как градиент. Веса идут в CSS (--w0..--w3) и в частицы на canvas.
//   0 Кровавое море: медленный кровавый дождь    1 Путь Демона: угли и пепел
//   2 Река Времени: туман, искры, отблески рун   3 Покой: пылинки духовной ци
(() => {
  'use strict';

  const canvas = document.getElementById('realm-fx');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const root = document.documentElement;
  const zoneEls = [0, 1, 2, 3].map((k) => [...document.querySelectorAll(`[data-realm="${k}"]`)]);
  const MAX_DPR = 2;
  const GLYPHS = '子丑寅卯辰巳午未申酉戌亥甲乙丙丁戊己庚辛壬癸';

  const rnd = (a, b) => a + Math.random() * (b - a);
  const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  let W = 0, H = 0;
  const w = [1, 0, 0, 0];           // текущие веса
  const tw = [1, 0, 0, 0];          // целевые веса по положению скролла
  const applied = [-1, -1, -1, -1]; // что уже записано в CSS
  const scene = window.scene || { velocity: 0, reversed: false, river: 0 };
  scene.weights = w; // накал сцены считается по тем же весам

  // ── Спрайты свечения: рисуются один раз, дальше только drawImage ──
  function sprite(size, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }
  const S = {
    ember: sprite(32, [[0, 'rgba(255,230,160,1)'], [.25, 'rgba(255,140,50,.9)'], [.6, 'rgba(200,40,10,.35)'], [1, 'rgba(120,0,0,0)']]),
    glint: sprite(32, [[0, 'rgba(255,255,240,1)'], [.3, 'rgba(240,215,150,.7)'], [1, 'rgba(200,200,220,0)']]),
    qiGold: sprite(32, [[0, 'rgba(255,240,190,1)'], [.35, 'rgba(230,190,110,.5)'], [1, 'rgba(230,190,110,0)']]),
    qiRed: sprite(32, [[0, 'rgba(255,140,130,1)'], [.35, 'rgba(200,30,30,.5)'], [1, 'rgba(200,30,30,0)']]),
    fog: sprite(256, [[0, 'rgba(110,200,190,.26)'], [.5, 'rgba(90,160,170,.11)'], [1, 'rgba(90,160,170,0)']]),
  };

  // ── Системы частиц ──
  let rain, embers, fogs, glints, sparks, runes, dust, streams;

  function build() {
    const k = Math.min(1.6, Math.max(.6, W / 1000));
    rain = Array.from({ length: Math.round(60 * k) }, () => ({
      x: rnd(0, W), y: rnd(-H, H), v: rnd(90, 170), len: rnd(80, 210), a: rnd(.3, .7), w: rnd(1.1, 2),
    }));
    embers = Array.from({ length: Math.round(70 * k) }, () => ({
      x: rnd(0, W), y: rnd(0, H), vy: rnd(18, 55), ph: rnd(0, 6.28), sf: rnd(.4, 1.2), amp: rnd(8, 26), s: rnd(5, 15),
    }));
    fogs = Array.from({ length: 7 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(380, 720), vx: rnd(14, 26), vy: -rnd(6, 12) }));
    glints = Array.from({ length: Math.round(26 * k) }, () => ({
      x: rnd(0, W), y: rnd(0, H), vx: rnd(10, 24), vy: -rnd(5, 12), ph: rnd(.8, 2.6), s: rnd(9, 22),
    }));
    // искры времени: короткие яркие черточки, бегут по течению быстрее тумана
    sparks = Array.from({ length: Math.round(34 * k) }, () => ({
      x: rnd(0, W), y: rnd(0, H), v: rnd(60, 140), len: rnd(10, 26), ph: rnd(0, 6.28), gold: Math.random() < .55,
    }));
    // отблески рун в толще воды: крупные знаки, едва проступают и гаснут
    runes = Array.from({ length: 9 }, () => ({
      ch: GLYPHS[Math.floor(Math.random() * GLYPHS.length)], x: rnd(0, W), y: rnd(0, H),
      vx: rnd(8, 16), vy: -rnd(3, 7), s: rnd(28, 70), ph: rnd(.15, .35), o: rnd(0, 6.28), teal: Math.random() < .5,
    }));
    dust = Array.from({ length: Math.round(60 * k) }, () => ({
      x: rnd(0, W), y: rnd(0, H), vx: rnd(-6, 6), vy: rnd(-8, 4), f1: rnd(.3, 1.1), f2: rnd(1.3, 2.9), o1: rnd(0, 6.28), o2: rnd(0, 6.28),
      s: rnd(9, 22), red: Math.random() < .3,
    }));
    // встречный поток Реки Обратного Течения: бьёт снизу вверх навстречу прокрутке
    streams = Array.from({ length: Math.round(46 * k) }, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(.6, 1.4), len: rnd(40, 140), w: rnd(.8, 2.2) }));
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  const wrap = (p, m = 20) => {
    if (p.x > W + m) p.x = -m; else if (p.x < -m) p.x = W + m;
    if (p.y < -m) p.y = H + m; else if (p.y > H + m) p.y = -m;
  };

  // ── Рисование зон ──
  function drawRain(dt, a) {
    ctx.lineCap = 'round';
    for (const d of rain) {
      d.y += d.v * dt;
      if (d.y - d.len > H) { d.y = rnd(-120, 0); d.x = rnd(0, W); } else if (d.y < -d.len - 130) { d.y = H + d.len; d.x = rnd(0, W); }
      const g = ctx.createLinearGradient(0, d.y - d.len, 0, d.y);
      g.addColorStop(0, 'rgba(139,0,0,0)');
      g.addColorStop(1, `rgba(220,20,20,${d.a * a})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = d.w;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - d.len);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      ctx.globalAlpha = a * .9;
      ctx.drawImage(S.ember, d.x - 4, d.y - 4, 8, 8);
      ctx.globalAlpha = 1;
    }
  }

  function drawEmbers(dt, t, a) {
    for (const e of embers) {
      e.y -= e.vy * dt;
      if (e.y < -20) { e.y = H + 20; e.x = rnd(0, W); } else if (e.y > H + 20) { e.y = -20; e.x = rnd(0, W); }
      const x = e.x + Math.sin(t * e.sf + e.ph) * e.amp;
      ctx.globalAlpha = a * (.55 + .45 * Math.sin(t * 3 * e.sf + e.ph * 3));
      ctx.drawImage(S.ember, x - e.s / 2, e.y - e.s / 2, e.s, e.s);
    }
    ctx.globalAlpha = 1;
  }

  function drawRiver(dt, t, a) {
    // поток идёт вправо-вверх, как ленты в CSS
    const fx = Math.cos(-.28), fy = Math.sin(-.28);
    for (const f of fogs) {
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x - f.s / 2 > W) f.x = -f.s / 2; else if (f.x + f.s / 2 < 0) f.x = W + f.s / 2;
      if (f.y + f.s / 2 < 0) f.y = H + f.s / 2; else if (f.y - f.s / 2 > H) f.y = -f.s / 2;
      ctx.globalAlpha = a;
      ctx.drawImage(S.fog, f.x - f.s / 2, f.y - f.s / 2, f.s, f.s * .6);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of runes) {
      r.x += r.vx * dt; r.y += r.vy * dt; wrap(r, 80);
      const k = Math.max(0, Math.sin(t * r.ph + r.o)) ** 2;
      if (k < .02) continue;
      ctx.globalAlpha = a * k * .16;
      ctx.fillStyle = r.teal ? '#8ff5cf' : '#f1d48a';
      ctx.font = `700 ${r.s}px 'Noto Serif SC', serif`;
      ctx.fillText(r.ch, r.x, r.y);
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 1 ? `rgba(200,210,220,${.11 * a})` : `rgba(215,195,140,${.12 * a})`;
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 24) {
        const y = H * (.3 + .22 * i) + x * .22 + Math.sin(x * .006 + t * .3 + i * 2) * 30;
        x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    for (const s of sparks) {
      s.x += fx * s.v * dt; s.y += fy * s.v * dt; wrap(s, 30);
      const k = .35 + .65 * Math.max(0, Math.sin(t * 2.2 + s.ph));
      ctx.strokeStyle = s.gold ? `rgba(255,226,150,${a * k})` : `rgba(170,255,230,${a * k})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - fx * s.len, s.y - fy * s.len);
      ctx.stroke();
    }
    for (const g of glints) {
      g.x += g.vx * dt; g.y += g.vy * dt; wrap(g);
      ctx.globalAlpha = a * Math.pow(.5 + .5 * Math.sin(t * g.ph + g.x * .01), 3);
      ctx.drawImage(S.glint, g.x - g.s / 2, g.y - g.s / 2, g.s, g.s);
    }
    ctx.globalAlpha = 1;
  }

  function drawDust(dt, t, a) {
    for (const p of dust) {
      p.vx = Math.max(-12, Math.min(12, p.vx + rnd(-1, 1) * dt * 8));
      p.vy = Math.max(-12, Math.min(8, p.vy + rnd(-1, 1) * dt * 8));
      p.x += p.vx * dt; p.y += p.vy * dt; wrap(p);
      // две несоизмеримые частоты: мерцание не повторяется ритмично, как у живого огонька
      const tw = Math.max(0, Math.sin(t * p.f1 + p.o1)) ** 2 * (.55 + .45 * Math.sin(t * p.f2 + p.o2));
      ctx.globalAlpha = a * (.18 + .82 * Math.max(0, tw));
      ctx.drawImage(p.red ? S.qiRed : S.qiGold, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
  }

  // ── Веса зон по положению скролла ──
  // Границу между соседними главами берём посередине зазора между ними и смешиваем фоны
  // в полосе ±45% высоты экрана вокруг неё.
  function computeWeights() {
    const mid = window.innerHeight * .5;
    const band = window.innerHeight * .45;
    const box = zoneEls.map((els) => {
      if (!els.length) return null;
      let top = Infinity, bot = -Infinity;
      for (const el of els) { const r = el.getBoundingClientRect(); top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); }
      return { top, bot };
    });
    const s = [0, 1, 2].map((k) => (box[k] && box[k + 1] ? smooth((mid - ((box[k].bot + box[k + 1].top) / 2 - band)) / (2 * band)) : 0));
    tw[0] = 1 - s[0];
    tw[1] = s[0] * (1 - s[1]);
    tw[2] = s[1] * (1 - s[2]);
    tw[3] = s[2];
    // на короткой главе соседние стыки накладываются и сумма уходит от 1 — приводим обратно
    const sum = tw[0] + tw[1] + tw[2] + tw[3];
    if (sum > 0) for (let i = 0; i < 4; i++) tw[i] /= sum;
  }

  const layers = [...document.querySelectorAll('.realm-bg .rb')]; // .rb0 … .rb3 по порядку
  function applyWeights() {
    for (let i = 0; i < 4; i++) {
      if (Math.abs(w[i] - applied[i]) > .003) {
        applied[i] = w[i];
        root.style.setProperty(`--w${i}`, w[i].toFixed(3));
        // невидимая глава не рисуется и не крутит анимации (CSS .rb.is-off)
        layers[i]?.classList.toggle('is-off', w[i] < .005);
      }
    }
  }

  // r — прохождение сцены 0..1; к последней строке поток замирает и вспыхивает холодным золотом
  function drawStreams(dt, r) {
    const fin = smooth((r - .86) / .1);
    const speed = (1 - fin) * (260 + 900 * r);
    const a = Math.min(1, r * 4);
    ctx.lineCap = 'round';
    for (const p of streams) {
      p.y -= p.v * speed * dt;
      if (p.y + p.len < 0) { p.y = H + p.len; p.x = rnd(0, W); } else if (p.y - p.len > H) { p.y = -p.len; p.x = rnd(0, W); }
      const len = p.len * (.5 + r);
      ctx.strokeStyle = fin > 0 ? `rgba(255,228,160,${(.25 + .6 * fin) * a})` : `rgba(150,240,225,${.35 * a})`;
      ctx.lineWidth = p.w;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + len);
      ctx.stroke();
    }
  }

  function renderAll(dt, t) {
    ctx.clearRect(0, 0, W, H);
    if (w[0] > .01) drawRain(dt, w[0]);
    if (w[1] > .01) drawEmbers(dt, t, w[1]);
    if (w[2] > .01) drawRiver(dt, t, w[2]);
    if (w[3] > .01) drawDust(dt, t, w[3]);
    if (scene.river > .001) drawStreams(dt, scene.river);
  }

  // «Уменьшить движение»: неподвижный кадр, перерисовывается только при прокрутке
  function still() {
    stillQueued = false;
    computeWeights();
    dirty = false;
    tw.forEach((v, i) => { w[i] = v; });
    applyWeights();
    renderAll(0, 1.7);
  }

  let last = 0, t = 0, raf = 0, dirty = true, stillQueued = false, dir = 1;
  function frame(now) {
    const real = Math.min((now - last) / 1000, .1);
    last = now;
    // откат Цикады разворачивает время частиц, быстрая прокрутка их подгоняет
    dir += ((scene.reversed ? -1.6 : 1) - dir) * (1 - Math.exp(-real * 6));
    const dt = real * dir * (1 + 1.5 * scene.velocity);
    t += dt;
    if (dirty) { dirty = false; computeWeights(); } // геометрию читаем только после прокрутки/ресайза
    const k = 1 - Math.exp(-real * 10); // лёгкое сглаживание от рывков при быстрой прокрутке
    for (let i = 0; i < 4; i++) w[i] += (tw[i] - w[i]) * k;
    applyWeights();
    renderAll(dt, t);
    raf = requestAnimationFrame(frame);
  }

  // Прокрутка, ресайз и изменение высоты глав только помечают веса устаревшими
  function invalidate() {
    dirty = true;
    if (!raf && !stillQueued) { stillQueued = true; requestAnimationFrame(still); }
  }

  function start() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (window.motion?.reduced) { still(); return; }
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  resize();
  computeWeights();
  tw.forEach((v, i) => { w[i] = v; });
  window.addEventListener('scroll', invalidate, { passive: true });
  window.addEventListener('resize', () => { resize(); invalidate(); });
  if ('ResizeObserver' in window) new ResizeObserver(invalidate).observe(document.body);
  document.addEventListener('motion:change', start);
  start();
})();
