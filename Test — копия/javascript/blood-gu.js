// 血蛊 · Blood Gu: сегментированное насекомое, преследующее курсор (или палец).
// Рисуется на фиксированном canvas позади контента; переключатель #blood-toggle включает и выключает.
// Все углы сегментов смотрят вперёд, по ходу движения (к голове); хвост рисуется назад.
(() => {
  'use strict';

  const canvas = document.getElementById('blood-gu');
  const toggle = document.getElementById('blood-toggle');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const CFG = {
    N: 18,               // сегментов
    HEAD_R: 14,
    TAIL_R: 3.2,
    SEG_DIST: 16,
    MAX_STRETCH: 1.25,   // жёсткий предел: сегмент не отрывается дальше SEG_DIST × 1.25
    HEAD_FRICTION: 0.8,
    HEAD_SPRING: 0.1,
    HEAD_MAX_SPEED: 25,
    BODY_STIFF: 0.38,
    BODY_FRICTION: 0.72,
    LEG_LENGTH: 18,
    LEG_KNEE_RATIO: 0.5,
    TRAIL_EVERY: 3,      // снимок следа раз в 3 шага физики (20 Гц)
    TRAIL_LEN: 10,       // ≈ полсекунды следа
    MAX_DPR: 2,
  };
  const STEP = 1 / 60;   // физика с фиксированным шагом: одинаково на 60 и 144 Гц

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ─── Canvas с учётом devicePixelRatio ──────────────────────────────────────
  let W = 0, H = 0;
  function resize() {
    if (canvas.hidden && W) return; // выключенный Гу не перевыделяет холст на каждый ресайз
    const dpr = Math.min(window.devicePixelRatio || 1, CFG.MAX_DPR);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ─── Свечение спрайтами вместо shadowBlur ──────────────────────────────────
  // shadowBlur считался ~35 раз за кадр и сильно просаживал Safari и телефоны.
  // Радиальный градиент рисуется один раз, дальше только drawImage.
  function glowSprite(size, rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, `rgba(${rgb},.85)`);
    gr.addColorStop(0.4, `rgba(${rgb},.35)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }
  const GLOW = glowSprite(64, '204,0,0');
  const GLOW_HOT = glowSprite(32, '255,40,0');
  let glowK = 1; // накал сцены (scene.js) усиливает свечение
  function glow(sprite, x, y, radius, alpha) {
    ctx.globalAlpha = Math.min(1, alpha * glowK);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }

  // ─── Указатель ─────────────────────────────────────────────────────────────
  const mouse = { x: 0, y: 0 };
  const aim = { x: 0, y: 0 };      // куда Гу смотрит и ползёт: курсор, приманка или нить
  let lastInput = -Infinity;
  let lure = null;                 // { px, py, until } — в координатах страницы
  const IDLE_MS = 2500;
  const setPointer = (x, y) => { mouse.x = x; mouse.y = y; lastInput = performance.now(); };
  // pointer* покрывает мышь, перо и касание; touchmove оставлен только потому, что во время
  // прокрутки пальцем браузер шлёт pointercancel и pointermove прекращаются
  window.addEventListener('pointermove', (e) => setPointer(e.clientX, e.clientY), { passive: true });
  window.addEventListener('pointerdown', (e) => setPointer(e.clientX, e.clientY), { passive: true });
  window.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) setPointer(t.clientX, t.clientY); }, { passive: true });

  // Личина читается при смене атрибута, а не на каждом шаге физики
  let demon = false;
  const readPersona = () => { demon = document.body.dataset.persona === 'demon'; };
  new MutationObserver(readPersona).observe(document.body, { attributes: true, attributeFilter: ['data-persona'] });
  readPersona();

  // ─── Цепочка сегментов ─────────────────────────────────────────────────────
  const segs = Array.from({ length: CFG.N }, (_, i) => {
    const t = i / (CFG.N - 1); // 0 = голова, 1 = хвост
    return { x: 0, y: 0, vx: 0, vy: 0, angle: 0, px: 0, py: 0, pa: 0, idx: i, t, r: lerp(CFG.HEAD_R, CFG.TAIL_R, t), legPhase: (i / CFG.N) * Math.PI * 2 };
  });

  // Цель выбирается один раз за кадр, до шагов физики: никаких запросов к DOM внутри цикла
  // Рывок при откате Цикады: несколько шагов Гу бросается в случайную сторону
  let jerk = 0, jerkA = 0;
  document.addEventListener('rewind:start', () => { jerk = 36; jerkA = Math.random() * Math.PI * 2; });

  function updateAim(now) {
    if (jerk > 0) { aim.x = segs[0].x + Math.cos(jerkA) * 420; aim.y = segs[0].y + Math.sin(jerkA) * 420; return; }
    if (lure && now < lure.until) { // приманка (чибик): Гу кружит вокруг точки, она едет со страницей
      const a = now / 320;
      aim.x = lure.px - window.scrollX + Math.cos(a) * 70;
      aim.y = lure.py - window.scrollY + Math.sin(a) * 70;
      // голова доползла до приманки — один раз за приманку сообщаем странице (реплика чибика)
      if (!lure.near && Math.hypot(segs[0].x - (lure.px - window.scrollX), segs[0].y - (lure.py - window.scrollY)) < 110) {
        lure.near = true;
        document.dispatchEvent(new CustomEvent('gu:near'));
      }
      return;
    }
    lure = null;
    if (now - lastInput < IDLE_MS) { aim.x = mouse.x; aim.y = mouse.y; return; }
    // в простое Гу идёт к концу алой нити (её отмечает page.js классом .thread-on)
    const sec = document.querySelector('.thread-on');
    if (!sec) { aim.x = mouse.x; aim.y = mouse.y; return; }
    const r = sec.getBoundingClientRect();
    aim.x = r.left + r.width / 2;
    aim.y = clamp(r.bottom + 60, H * 0.15, H * 0.85);
  }

  function placeAtCenter() {
    setPointer(W / 2, H / 2);
    lastInput = -Infinity; // стартуем в простое: сразу идём к нити, если она есть
    segs.forEach((s, i) => { s.px = s.x = W / 2 - i * CFG.SEG_DIST; s.py = s.y = H / 2; s.vx = s.vy = 0; });
  }

  function stepPhysics() {
    const h = segs[0];
    const spring = demon ? CFG.HEAD_SPRING * 1.35 : CFG.HEAD_SPRING; // «Небесная Очистка»: Гу быстрее и злее
    const heat = 1 + 0.35 * (window.scene?.intensity || 0) + (jerk > 0 ? 1.6 : 0);
    if (jerk > 0) jerk--;
    const maxSpeed = (demon ? CFG.HEAD_MAX_SPEED * 1.45 : CFG.HEAD_MAX_SPEED) * heat;
    h.vx = (h.vx + (aim.x - h.x) * spring) * CFG.HEAD_FRICTION;
    h.vy = (h.vy + (aim.y - h.y) * spring) * CFG.HEAD_FRICTION;
    const speed = Math.hypot(h.vx, h.vy);
    if (speed > maxSpeed) { h.vx *= maxSpeed / speed; h.vy *= maxSpeed / speed; }
    h.x += h.vx;
    h.y += h.vy;
    if (speed > 0.3) h.angle = Math.atan2(h.vy, h.vx); // на месте не дёргаем направление

    const maxD = CFG.SEG_DIST * CFG.MAX_STRETCH;
    for (let i = 1; i < CFG.N; i++) {
      const p = segs[i - 1], c = segs[i];
      let dx = c.x - p.x, dy = c.y - p.y;
      let d = Math.hypot(dx, dy) || 0.001;
      c.vx = (c.vx + (p.x + (dx / d) * CFG.SEG_DIST - c.x) * CFG.BODY_STIFF) * CFG.BODY_FRICTION;
      c.vy = (c.vy + (p.y + (dy / d) * CFG.SEG_DIST - c.y) * CFG.BODY_STIFF) * CFG.BODY_FRICTION;
      c.x += c.vx;
      c.y += c.vy;
      // жёсткое ограничение длины: на высокой скорости тело не рвётся на куски
      dx = c.x - p.x; dy = c.y - p.y; d = Math.hypot(dx, dy) || 0.001;
      if (d > maxD) {
        c.x = p.x + (dx / d) * maxD;
        c.y = p.y + (dy / d) * maxD;
        c.vx *= 0.5; c.vy *= 0.5;
      }
      c.angle = Math.atan2(p.y - c.y, p.x - c.x); // вперёд, к предыдущему сегменту — как у головы
    }
  }

  // ─── След: снимки тела вместо стирания через destination-out ──────────────
  // destination-out оставлял вечные разводы (альфа 1–2 из 255 не обнуляется) и таял
  // по-разному на 60 и 144 Гц. Теперь холст очищается целиком, а след — это несколько
  // прошлых поз тела, привязанных к шагам физики.
  const trail = [];
  let stepCount = 0;
  function snapshot() {
    const pts = new Float32Array(CFG.N * 2);
    segs.forEach((s, i) => { pts[i * 2] = s.x; pts[i * 2 + 1] = s.y; });
    trail.push(pts);
    if (trail.length > CFG.TRAIL_LEN) trail.shift();
  }
  function drawTrail() {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    trail.forEach((pts, k) => {
      const age = (k + 1) / trail.length; // 1 — самый свежий
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 1; i < CFG.N; i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
      ctx.strokeStyle = `rgba(80,0,0,${(0.1 * age).toFixed(3)})`;
      ctx.lineWidth = CFG.HEAD_R * 2.4 * (0.6 + 0.4 * age);
      ctx.stroke();
    });
  }

  // ─── Рисование ─────────────────────────────────────────────────────────────
  function segColor(t, alpha = 1) {
    return `rgba(${Math.round(lerp(220, 60, clamp(t, 0, 1)))},0,0,${alpha})`;
  }

  function drawLeg(ox, oy, angle, side, time, seg) {
    const len = CFG.LEG_LENGTH * lerp(1.1, 0.5, seg.t);
    const knee = CFG.LEG_KNEE_RATIO;
    const phase = time * 3.5 + seg.legPhase + (side > 0 ? Math.PI : 0); // правая сторона — в противофазе
    const swing = Math.sin(phase) * 0.35;
    const lift = Math.max(0, Math.sin(phase + 0.6)) * len * 0.35;

    const baseA = angle + side * (Math.PI / 2) + swing;
    const kneeX = ox + Math.cos(baseA) * len * knee;
    const kneeY = oy + Math.sin(baseA) * len * knee - lift;
    const tipA = baseA + side * 0.5 + swing * 0.5; // голень загибается назад, к хвосту
    const tipX = kneeX + Math.cos(tipA) * len * (1 - knee);
    const tipY = kneeY + Math.sin(tipA) * len * (1 - knee) + lift * 0.5;

    ctx.strokeStyle = `rgba(160,0,0,${lerp(0.75, 0.3, seg.t)})`;
    ctx.lineWidth = lerp(1.8, 0.8, seg.t);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(tipX, tipY);
    if (seg.t < 0.75) { // коготки на кончике — тем же путём
      const claw = len * 0.18;
      for (const ca of [-0.4, 0, 0.4]) {
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX + Math.cos(tipA + ca) * claw, tipY + Math.sin(tipA + ca) * claw);
      }
    }
    ctx.stroke();
  }

  // Спинной шип в локальных координатах сегмента (+x — вперёд): гребень смотрит назад, к хвосту
  function drawSpine(r, t, bright) {
    const h = r * lerp(2.2, 0.8, t);
    const w = r * 0.45;
    ctx.beginPath();
    ctx.moveTo(r * 0.25, -w);
    ctx.lineTo(-h, 0);
    ctx.lineTo(r * 0.25, w);
    ctx.closePath();
    const g = ctx.createLinearGradient(r * 0.25, 0, -h, 0);
    g.addColorStop(0, `rgba(120,0,0,${bright})`);
    g.addColorStop(1, `rgba(220,30,0,${bright * 0.6})`);
    ctx.fillStyle = g;
    ctx.fill();
  }

  function drawMandibles(head, time) {
    const r = head.r;
    const openT = clamp(Math.hypot(head.vx, head.vy) / 8, 0, 1);
    const chomp = Math.abs(Math.sin(time * 4)) * 0.15 * (1 - openT);
    const spread = lerp(0.15, 0.55, openT) + chomp;

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(head.angle + side * spread);

      const len1 = r * 1.55, len2 = r * 1.1;
      const joint = { x: len1, y: side * Math.sin(0.2) * len1 };
      const tip = { x: joint.x + Math.cos(-side * 0.7) * len2, y: joint.y + Math.sin(-side * 0.7) * len2 };

      ctx.strokeStyle = 'rgba(200,0,0,0.85)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = r * 0.38;
      ctx.beginPath();
      ctx.moveTo(r * 0.5, 0);
      ctx.lineTo(joint.x, joint.y);
      ctx.stroke();
      ctx.lineWidth = r * 0.18;
      ctx.beginPath();
      ctx.moveTo(joint.x, joint.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();

      // зубец на внутренней стороне: нормаль (perpX, perpY) × side смотрит к оси головы
      const perpX = tip.y - joint.y, perpY = joint.x - tip.x;
      const pLen = Math.hypot(perpX, perpY) || 1;
      const toothX = lerp(joint.x, tip.x, 0.4), toothY = lerp(joint.y, tip.y, 0.4);
      ctx.lineWidth = r * 0.08;
      ctx.strokeStyle = 'rgba(255,60,0,0.7)';
      ctx.beginPath();
      ctx.moveTo(toothX, toothY);
      ctx.lineTo(toothX + (perpX / pLen) * r * 0.55 * side, toothY + (perpY / pLen) * r * 0.55 * side);
      ctx.stroke();

      glow(GLOW_HOT, tip.x, tip.y, r * 0.6, 0.8);
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, r * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = '#ff2200';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawAntennae(head, time) {
    const r = head.r;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const a1 = head.angle + side * 0.35;
      const a2 = a1 + side * (0.6 + Math.sin(time * 2.5 + side * 1.3) * 0.3);
      const j = { x: head.x + Math.cos(a1) * r * 2.8, y: head.y + Math.sin(a1) * r * 2.8 };
      const tip = { x: j.x + Math.cos(a2) * r * 2.2, y: j.y + Math.sin(a2) * r * 2.2 };

      ctx.strokeStyle = 'rgba(160,0,0,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(head.x + Math.cos(head.angle) * r * 0.7, head.y + Math.sin(head.angle) * r * 0.7);
      ctx.lineTo(j.x, j.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(180,0,0,0.45)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(j.x, j.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();

      glow(GLOW_HOT, tip.x, tip.y, 7, 0.7);
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#cc0000';
      ctx.fill();
    }
  }

  function drawHead(seg) {
    glow(GLOW, seg.x, seg.y, seg.r * 3.4, 0.9);
    ctx.save();
    ctx.translate(seg.x, seg.y);
    ctx.rotate(seg.angle);

    const rw = seg.r * 1.55, rh = seg.r;
    const g = ctx.createRadialGradient(rw * 0.2, -rh * 0.2, 0, 0, 0, rw * 1.4); // блик спереди
    g.addColorStop(0, '#ff1a00');
    g.addColorStop(0.35, '#8b0000');
    g.addColorStop(0.75, '#3a0000');
    g.addColorStop(1, '#0a0000');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(220,50,0,0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-rw * 0.6, 0);
    ctx.lineTo(rw * 0.6, 0);
    ctx.stroke();

    // направление на цель в локальных координатах головы (поворот на -angle)
    const dx = aim.x - seg.x, dy = aim.y - seg.y;
    const d = Math.hypot(dx, dy) || 1;
    const cos = Math.cos(seg.angle), sin = Math.sin(seg.angle);
    const lx = (dx * cos + dy * sin) / d;
    const ly = (-dx * sin + dy * cos) / d;

    for (const side of [-1, 1]) {
      const ex = rw * 0.28, ey = side * rh * 0.42, er = seg.r * 0.28;
      glow(GLOW_HOT, ex, ey, er * 2.2, 0.55);
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fillStyle = '#1a0000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex, ey, er * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = '#cc0000';
      ctx.fill();

      const px = ex + lx * er * 0.24, py = ey + ly * er * 0.24; // зрачок смотрит на цель
      ctx.beginPath();
      ctx.arc(px, py, er * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = '#000';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px - er * 0.1, py - er * 0.12, er * 0.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,100,100,0.7)';
      ctx.fill();
    }

    drawSpine(seg.r, 0, 0.85);
    ctx.restore();
  }

  function drawBodySeg(seg) {
    const { r, t } = seg;
    glow(GLOW, seg.x, seg.y, r * lerp(3.2, 1.8, t), lerp(0.55, 0.25, t));
    ctx.save();
    ctx.translate(seg.x, seg.y);
    ctx.rotate(seg.angle);

    const rw = r * lerp(1.35, 1.0, t);
    const rh = r * lerp(0.95, 0.75, t);
    const g = ctx.createRadialGradient(rw * 0.15, -rh * 0.2, 0, 0, 0, rw * 1.5); // блик спереди сегмента
    g.addColorStop(0, segColor(t, 1));
    g.addColorStop(0.5, segColor(t * 1.3, 0.9));
    g.addColorStop(1, 'rgba(8,0,0,0.95)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(60,0,0,0.6)'; // шов: дуга на задней кромке, под следующим сегментом
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw * 0.75, rh * 0.9, 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();

    if (seg.idx % 2 === 0 && t < 0.85) drawSpine(r, t, lerp(0.9, 0.4, t));

    if (t > 0.1 && t < 0.7) { // боковые бугорки
      ctx.fillStyle = `rgba(${Math.round(lerp(160, 80, t))},0,0,0.8)`;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(0, side * rh * 0.82, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawTail() {
    const tail = segs[CFG.N - 1], prev = segs[CFG.N - 2];
    ctx.save();
    ctx.translate(tail.x, tail.y);
    ctx.rotate(Math.atan2(tail.y - prev.y, tail.x - prev.x)); // жало смотрит назад, от тела
    const len = tail.r * 2.8;
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(100,0,0,0.9)');
    g.addColorStop(1, 'rgba(200,20,0,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = tail.r * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.restore();
  }

  function render(time) {
    ctx.clearRect(0, 0, W, H); // полная очистка: никаких остаточных разводов
    drawTrail();

    for (let i = CFG.N - 1; i >= 1; i--) { // лапки под телом
      const seg = segs[i];
      if (seg.t > 0.9) continue;
      const pairs = seg.idx < 4 ? 1 : seg.idx < 12 ? 2 : 1;
      for (let p = 0; p < pairs; p++) {
        const off = p / pairs;
        const ox = seg.x + Math.cos(seg.angle) * seg.r * lerp(-0.4, 0.4, off);
        const oy = seg.y + Math.sin(seg.angle) * seg.r * lerp(-0.4, 0.4, off);
        drawLeg(ox, oy, seg.angle, -1, time + p * 0.5, seg);
        drawLeg(ox, oy, seg.angle, 1, time + p * 0.5, seg); // противофазу добавляет сам drawLeg
      }
    }

    drawTail();
    for (let i = CFG.N - 1; i >= 1; i--) drawBodySeg(segs[i]);
    drawAntennae(segs[0], time);
    drawMandibles(segs[0], time);
    drawHead(segs[0]);
  }

  // ─── Цикл и переключатель ──────────────────────────────────────────────────
  let raf = 0, last = 0, acc = 0, time = 0;

  // Интерполяция: рисуем позу между двумя последними шагами физики (alpha = acc / STEP),
  // поэтому на 120/144 Гц каждый кадр свой, а сама физика остаётся на ровных 60 Гц.
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); // кратчайший поворот a → b
  function renderLerp(alpha) {
    for (const s of segs) {
      s.sx = s.x; s.sy = s.y; s.sa = s.angle;
      s.x = lerp(s.px, s.x, alpha); s.y = lerp(s.py, s.y, alpha); s.angle = s.pa + turn(s.pa, s.angle) * alpha;
    }
    render(time - STEP + acc);
    for (const s of segs) { s.x = s.sx; s.y = s.sy; s.angle = s.sa; } // физика продолжает с настоящей позы
  }

  function frame(now) {
    glowK = 0.8 + 0.5 * (window.scene?.intensity || 0);
    acc += Math.min((now - last) / 1000, 0.1); // после паузы не «догоняем» физику
    last = now;
    if (acc >= STEP) {
      updateAim(now);                           // DOM читается один раз за кадр
      while (acc >= STEP) {
        for (const s of segs) { s.px = s.x; s.py = s.y; s.pa = s.angle; }
        stepPhysics();
        if (++stepCount % CFG.TRAIL_EVERY === 0) snapshot();
        time += STEP;
        acc -= STEP;
      }
    }
    renderLerp(acc / STEP);
    raf = requestAnimationFrame(frame);
  }

  function setEnabled(on, save = true) {
    cancelAnimationFrame(raf);
    canvas.hidden = !on;
    if (on) {
      resize(); // пока Гу был выключен, ресайзы пропускались — подгоняем холст сейчас
      last = performance.now();
      acc = 0;
      raf = requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, W, H);
      trail.length = 0;
    }
    toggle?.setAttribute('aria-pressed', String(on));
    if (save) try { localStorage.setItem('blood-gu', on ? 'on' : 'off'); } catch { /* приватный режим */ }
    heartbeat();
  }

  // ─── Сердцебиение: двойной толчок в такт пульсу амулета ───────────────────
  // CSS @keyframes heartbeat идёт 2,6 с с ударами на 12% и 38%; фазу берём у самой CSS-анимации,
  // а если её нет (Motion: still) — держим тот же ритм сами. Цепочка таймеров живёт, только пока
  // Гу включён и звук действительно играет (не mute, вкладка видна).
  const BEAT = 2.6, HITS = [[0.12, 0.26], [0.38, 0.18]]; // [доля цикла, громкость]
  let beatTimer = 0;
  function beatPhase() {
    const a = toggle?.getAnimations?.({ subtree: true }).find((x) => x.animationName === 'heartbeat');
    return a && typeof a.currentTime === 'number' ? (a.currentTime / 1000) % BEAT : (performance.now() / 1000) % BEAT;
  }
  function heartbeat() {
    clearTimeout(beatTimer);
    if (canvas.hidden || !window.sound?.running) return;
    const ph = beatPhase();
    let wait = Infinity, gain = 0;
    for (const [at, g] of HITS) {
      let d = at * BEAT - ph;
      if (d < 0.02) d += BEAT;
      if (d < wait) { wait = d; gain = g; }
    }
    beatTimer = setTimeout(() => {
      window.sound?.play('pulse', { gain, pitch: 0.85, muffle: 420, key: 'gu-beat', gap: 0.3 });
      heartbeat();
    }, wait * 1000);
  }
  document.addEventListener('sound:state', heartbeat);

  // Сохраняется только явный клик по кнопке; без него Гу следует режиму анимаций (window.motion)
  function savedChoice() {
    try { const v = localStorage.getItem('blood-gu'); return v ? v === 'on' : null; } catch { return null; }
  }
  const initialState = () => savedChoice() ?? !window.motion?.reduced;
  document.addEventListener('motion:change', () => { if (savedChoice() === null) setEnabled(!window.motion.reduced, false); });

  // Публичный API. lure(x, y, ms): x/y — координаты экрана (clientX/clientY), их пересчитываем
  // в координаты страницы, чтобы приманка ехала вместе с контентом при прокрутке.
  window.bloodGu = {
    lure(x, y, ms) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const dur = Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10000) : 2000;
      // near: Гу уже у приманки — тогда «приполз» не объявляем (повторные тычки не в счёт)
      const near = Math.hypot(segs[0].x - x, segs[0].y - y) < 110;
      lure = { px: x + window.scrollX, py: y + window.scrollY, until: performance.now() + dur, near };
      if (!canvas.hidden) window.sound?.cue('guLure'); // Гу почуял приманку
    },
  };

  resize();
  placeAtCenter();
  window.addEventListener('resize', resize);
  toggle?.addEventListener('click', () => {
    setEnabled(toggle.getAttribute('aria-pressed') !== 'true');
    window.sound?.cue('guToggle');
  });
  setEnabled(initialState(), false);
})();
