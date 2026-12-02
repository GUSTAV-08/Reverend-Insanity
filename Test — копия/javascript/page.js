// Нить-свиток, откат времени (цикада), личины, талисманы и чибик.
(() => {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const sections = [...document.querySelectorAll('.container > section')].slice(0, -1); // у последнего нити нет
  const upBtn = document.getElementById('cicada-up');
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } },
  };
  let busy = false; // идёт откат: кнопка и прокрутка заблокированы

  // ── Нить: заполняется алым по мере прокрутки ─────────────────────────────
  let gap = 120;
  let queued = false;
  function readGap() { gap = parseFloat(getComputedStyle(root).getPropertyValue('--gap')) || 120; }

  const lastFill = new Map();
  const threadStep = new Map(); // звук нити: четверти заполнения, а не каждый пиксель
  const eternal = document.querySelector('.eternal');
  const river = document.querySelector('.river-scene');
  const riverLines = river ? [...river.querySelectorAll('.river-scene__lines li')] : [];
  let riverStep = -1;
  // Искра бежит по нити, когда секция пройдена целиком
  const sparks = new Map(sections.map((s) => {
    const i = document.createElement('i');
    i.className = 'thread-spark';
    i.setAttribute('aria-hidden', 'true');
    s.append(i);
    return [s, i];
  }));
  function spark(s) {
    if (busy || window.motion?.reduced) return;
    const el = sparks.get(s);
    el.classList.remove('run');
    void el.offsetWidth; // перезапуск анимации
    el.classList.add('run');
  }

  function updateThread() {
    queued = false;
    const line = window.innerHeight * 0.6; // «линия чтения»
    // Сначала все чтения, потом все записи: чередование вызывало пересчёт layout на каждой секции
    const fills = sections.map((s) => Math.min(1, Math.max(0, (line - s.getBoundingClientRect().bottom) / gap)));
    const sy = window.scrollY;
    const rr = river?.getBoundingClientRect();
    let active = null;
    sections.forEach((s, i) => {
      const f = fills[i].toFixed(3);
      if (lastFill.get(s) !== f) { // секции выше и ниже экрана стоят на 0 или 1 — их не трогаем
        if (f === '1.000' && lastFill.has(s)) spark(s);
        lastFill.set(s, f);
        s.style.setProperty('--fill', f);
        s.classList.toggle('thread-lit', fills[i] > 0);
      }
      const step = Math.floor(fills[i] * 4);
      if (threadStep.has(s) && step !== threadStep.get(s) && step > 0 && !busy) {
        // шорох растёт с каждой четвертью, на полном заполнении — отзвук струны
        window.sound?.play(step === 4 ? 'thread' : 'rustle', step === 4 ? { gain: 0.8, gap: 0.25 } : { gain: 0.7, pitch: 0.75 + step * 0.12, gap: 0.09 });
      }
      threadStep.set(s, step);
      if (fills[i] > 0 && fills[i] < 1) active = s;
    });
    sections.forEach((s) => s.classList.toggle('thread-on', s === active)); // сюда ползёт Гу в простое
    eternal?.classList.toggle('is-lit', fills[fills.length - 1] >= 1);
    // Река Обратного Течения: прогресс прохождения липкой сцены → строка монолога и встречный поток
    if (rr) {
      const span = rr.height - window.innerHeight;
      const rp = span > 0 ? Math.min(1, Math.max(0, -rr.top / span)) : 0;
      const inView = rr.top < window.innerHeight && rr.bottom > 0;
      if (window.scene) window.scene.river = inView && !busy ? Math.max(rp, 0.001) : 0;
      const step = Math.min(riverLines.length - 1, Math.floor(rp * riverLines.length * 1.02));
      if (step !== riverStep) {
        riverStep = step;
        riverLines.forEach((li, i) => li.classList.toggle('is-on', i === step));
      }
    }
    upBtn.classList.toggle('is-visible', busy || sy > 600);
    if (sy <= 1250) root.style.setProperty('--sy', Math.min(sy, 1200)); // параллакс цикады в шапке
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(updateThread); } };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', () => { readGap(); queue(); });
  // Высота страницы меняется без скролла (раскрытый талисман, веха, подгрузка картинки) — нить тоже
  if ('ResizeObserver' in window) new ResizeObserver(queue).observe(document.querySelector('.container'));
  readGap();
  updateThread();

  // ── Откат времени ─────────────────────────────────────────────────────────
  const stage = document.getElementById('rewind-stage');
  const flash = stage.querySelector('.flash');
  const flyer = stage.querySelector('.flyer');
  let flyArt = null;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const play = (el, frames, opts) => el.animate(frames, { fill: 'forwards', ...opts }).finished;
  const haptic = (p) => { try { if (typeof navigator.vibrate === 'function') navigator.vibrate(p); } catch { /* нет поддержки */ } };
  const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

  // Блокировка прокрутки: overflow + перехват колеса, касаний и клавиш (iOS игнорирует overflow на html)
  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
  const stopScroll = (e) => e.preventDefault();
  const stopKeys = (e) => { if (SCROLL_KEYS.has(e.key)) e.preventDefault(); };
  // Непассивные слушатели висят только на время отката: постоянно они отключали бы
  // потоковую прокрутку в композиторе, и скролл на телефонах становился «вязким»
  function lockScroll(on) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    window[method]('wheel', stopScroll, { passive: false });
    window[method]('touchmove', stopScroll, { passive: false });
    window[method]('keydown', stopKeys);
    if (on) root.style.setProperty('--sbw', `${window.innerWidth - root.clientWidth}px`); // без скачка вёрстки
    root.classList.toggle('scroll-locked', on);
  }

  // Траектория: дуга от точки a к точке b через «подъём», с масштабом и креном
  function flightFrames(a, b, s0, s1, size, bank, steps = 28) {
    const ctrl = { x: a.x + (b.x - a.x) * 0.15, y: Math.min(a.y, b.y) - window.innerHeight * 0.22 };
    const frames = [];
    for (let i = 0; i <= steps; i++) {
      const t = easeInOut(i / steps), u = 1 - t;
      const x = u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x;
      const y = u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y;
      const sc = s0 + (s1 - s0) * t;
      const rot = bank * Math.sin(Math.PI * t) + bank * 0.4 * (1 - t);
      frames.push({ transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(${sc.toFixed(4)}) rotate(${rot.toFixed(2)}deg)` });
    }
    return frames;
  }

  // Раскрутка колец летящей цикады: скорость растёт до пика, потом гаснет.
  // Угол зависит от реального dt, поэтому на 60 и 144 Гц кольца крутятся одинаково.
  let stopSpin = null;
  let rewindHum = null; // звон колец времени на время отката (sound.js)
  let lastLife = null;  // секция, до которой дочитали перед откатом
  function spinRings(rings, durationMs) {
    const ang = { b: 0, s: 0, t: 0 }, dir = { b: 1, s: -1.3, t: 0.6 };
    const t0 = performance.now();
    let last = t0, raf = 0, on = true;
    (function step(now) {
      if (!on) return;
      const p = Math.min(1, (now - t0) / durationMs);
      const v = 40 + 1500 * Math.sin(Math.PI * Math.min(1, p * 1.1)) ** 2; // град/с
      const dt = (now - last) / 1000; last = now;
      for (const k of Object.keys(ang)) {
        ang[k] = (ang[k] + v * dir[k] * dt) % 360;
        rings[k].style.transform = `rotate(${ang[k].toFixed(1)}deg)`;
      }
      if (p < 1) raf = requestAnimationFrame(step); // дошли до конца — цикл гаснет сам, stopSpin только страхует
    })(t0);
    return () => { on = false; cancelAnimationFrame(raf); };
  }

  function resetFlyer() { // каждый откат начинается с чистой цикады
    flyer.classList.remove('flying', 'charging');
    flyer.style.opacity = '';
    if (flyArt) Object.values(flyArt.rings).forEach((r) => { r.style.transform = ''; });
  }

  async function rewindCinematic() {
    if (!flyArt) flyArt = window.CicadaArt?.mount(flyer, 'fly-');
    if (!flyArt) {
      console.warn('page.js: нет window.CicadaArt — откат без полёта');
      return rewindSoft();
    }
    resetFlyer();

    const size = Math.min(window.innerWidth, window.innerHeight, 720) * 0.86;
    flyer.style.width = flyer.style.height = `${size}px`;
    const r = upBtn.getBoundingClientRect();
    const home = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const s0 = (r.width * 1.25) / size; // крылья цикады ≈ размер медальона
    const out = flightFrames(home, center, s0, 1, size, -14);

    // 1. Цикада оживает и вылетает из медальона.
    // Стартовая поза ставится до показа сцены: ни одного кадра полноразмерной цикады в углу.
    flyer.style.transform = out[0].transform;
    stage.classList.add('on');
    flyer.classList.add('flying');
    upBtn.classList.add('is-empty');
    haptic(12);
    window.sound?.play('wings', { gain: 0.9, gap: 0 });
    rewindHum = window.sound?.loop('rings', { bus: 'sfx', level: 0.6, fade: 1.8 }) || null; // нарастает вместе с кольцами
    await play(flyer, out, { duration: 1150, easing: 'linear' });
    flyer.classList.remove('flying');

    // 2. Активация: кольца проявляются и раскручиваются, ядро разгорается
    flyer.classList.add('charging');
    stopSpin = spinRings(flyArt.rings, 2600);
    await wait(700);

    // 3. Вспышка; на пике — перемотка в начало
    haptic([30, 40, 80]);
    await play(flash, [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.5, 0, .9, .4)' });
    window.sound?.cue('timeShift'); // пик вспышки: акцент сдвига времени, кольца гаснут, пока цикада летит домой
    rewindHum?.stop(1.4);
    rewindHum = null;
    window.scrollTo({ top: 0, behavior: 'instant' });
    updateThread();
    flyer.classList.remove('charging');
    await wait(160);

    // 4. Свет рассеивается, цикада возвращается в медальон
    const r2 = upBtn.getBoundingClientRect();
    const back = { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 };
    await Promise.all([
      play(flash, [{ opacity: 1 }, { opacity: 0 }], { duration: 1200, easing: 'cubic-bezier(.2, .6, .3, 1)' }),
      play(flyer, flightFrames(center, back, 1, s0, size, 10), { duration: 1050, delay: 150, easing: 'linear' }),
    ]);
    upBtn.classList.remove('is-empty');
    await play(flyer, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
  }

  // «Уменьшить анимацию»: короткое мягкое затухание без полёта и тряски
  async function rewindSoft() {
    window.sound?.cue('rewindSoft'); // без полёта — один мягкий отзвук
    stage.classList.add('on');
    await play(flash, [{ opacity: 0 }, { opacity: 0.85 }], { duration: 220, easing: 'ease-in' });
    window.scrollTo({ top: 0, behavior: 'instant' });
    updateThread();
    await play(flash, [{ opacity: 0.85 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  }

  async function rewind() {
    if (busy || window.scrollY < 4) return; // повторные нажатия во время отката игнорируются
    lastLife = [...sections].reverse().find((s) => s.classList.contains('thread-lit')) || null; // где оборвалась жизнь
    busy = true;
    upBtn.setAttribute('aria-disabled', 'true');
    lockScroll(true);
    document.dispatchEvent(new CustomEvent('rewind:start')); // цикада в шапке ставится на паузу
    try {
      await (window.motion?.reduced ? rewindSoft() : rewindCinematic());
      document.dispatchEvent(new CustomEvent('rewind:done'));
    } finally {
      // уборка выполняется всегда, даже если сцена прервалась ошибкой
      stopSpin?.();
      stopSpin = null;
      rewindHum?.stop(0.4); // если сцена прервалась до вспышки
      rewindHum = null;
      [flash, flyer].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
      resetFlyer();
      upBtn.classList.remove('is-empty');
      stage.classList.remove('on');
      lockScroll(false);
      upBtn.removeAttribute('aria-disabled');
      busy = false;
      updateThread();
      document.dispatchEvent(new CustomEvent('rewind:end'));
    }
  }
  upBtn.addEventListener('click', rewind);
  // Наведение и фокус на медальон: шелест крыльев и нефритовый отзвук (повтор не чаще раза в 1,2 с)
  const hoverCicada = () => { if (!busy && upBtn.classList.contains('is-visible')) window.sound?.cue('cicadaHover'); };
  upBtn.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hoverCicada(); });
  upBtn.addEventListener('focus', hoverCicada);

  // ── Переключатель анимаций: системное «уменьшить движение» можно переопределить ──
  const motionBtn = document.getElementById('motion-toggle');
  function syncMotion() {
    const on = !window.motion.reduced;
    motionBtn.setAttribute('aria-pressed', String(on));
    motionBtn.textContent = on ? 'Motion: on' : 'Motion: still';
    motionBtn.title = on ? 'Stop the animations'
      : window.motion.system ? 'Your system asks for reduced motion. Click to play the animations anyway.' : 'Play the animations';
  }
  if (motionBtn && window.motion) {
    motionBtn.addEventListener('click', () => window.motion.set(window.motion.reduced));
    document.addEventListener('motion:change', syncMotion);
    syncMotion();
  }

  // ── Личины: Великая Любовь / Небесная Очистка ────────────────────────────
  const personaBtns = [...document.querySelectorAll('.persona .persona__btn')];
  function setPersona(p) {
    body.dataset.persona = p;
    personaBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.persona === p)));
    store.set('persona', p);
  }
  // Волна смены личины расходится от нажатой кнопки (View Transitions; без поддержки — мгновенно)
  personaBtns.forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.persona;
    if (p === body.dataset.persona) return;
    window.sound?.cue(p === 'demon' ? 'personaDemon' : 'personaGreat');
    countCycle('m');
    if (!document.startViewTransition || window.motion?.reduced) { setPersona(p); return; }
    const r = b.getBoundingClientRect();
    root.style.setProperty('--vx', `${Math.round(r.left + r.width / 2)}px`);
    root.style.setProperty('--vy', `${Math.round(r.top + r.height / 2)}px`);
    document.startViewTransition(() => setPersona(p));
  }));
  const savedPersona = store.get('persona');
  if (savedPersona === 'demon' || savedPersona === 'great') setPersona(savedPersona);

  // ── Проявление: портреты, оттиск печатей, световой проход по ключевым фразам ──
  const seen = document.querySelectorAll('.reveal, p[data-seal], .sweep:not(.river-scene .sweep)');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-seen');
      io.unobserve(e.target);
    }), { threshold: 0.35 });
    seen.forEach((el) => io.observe(el));
  } else seen.forEach((el) => el.classList.add('is-seen'));

  // ── Медальон заводится от прогресса страницы, иероглифы за портретами плывут ──
  const dial = upBtn.querySelector('.medal-dial');
  const oct = upBtn.querySelector('.medal-oct');
  const glyphs = [...document.querySelectorAll('.portrait-glyph')];
  document.addEventListener('scene', ({ detail }) => {
    if (window.motion?.reduced) return;
    const a = detail.progress * 360 * 3;
    dial.style.transform = `rotate(${a.toFixed(1)}deg)`;
    oct.style.transform = `rotate(${(-a / 3).toFixed(1)}deg)`;
    const mid = window.innerHeight / 2;
    const ys = glyphs.map((g) => { const r = g.parentElement.getBoundingClientRect(); return (r.top + r.height / 2 - mid) * -0.18; });
    glyphs.forEach((g, i) => { g.style.transform = `translateY(${ys[i].toFixed(1)}px)`; });
  });

  // ── Память перерождений: каждый завершённый откат — новая жизнь ──
  const rebirth = document.querySelector('.rebirth');
  const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const cnNum = (n) => (n <= 10 ? (n === 10 ? '十' : CN[n]) : n < 20 ? `十${CN[n % 10]}` : `${CN[Math.floor(n / 10)]}十${CN[n % 10]}`);
  function showRebirth(stamp) {
    const n = Math.min(99, parseInt(store.get('rebirths'), 10) || 0);
    if (!rebirth || n < 1) return;
    rebirth.textContent = `${cnNum(n + 1)}世`;
    rebirth.title = `Life ${n + 1}`;
    rebirth.hidden = false;
    if (stamp) { rebirth.classList.remove('stamp'); void rebirth.offsetWidth; rebirth.classList.add('stamp'); }
  }
  document.addEventListener('rewind:done', () => {
    store.set('rebirths', String((parseInt(store.get('rebirths'), 10) || 0) + 1));
    showRebirth(true);
  });
  showRebirth(false);

  // ── След прошлого витка: нефритовый узел на нити там, где оборвалась прошлая жизнь ──
  let lifeNote = null;
  document.addEventListener('rewind:done', () => {
    document.querySelectorAll('.past-life').forEach((s) => s.classList.remove('past-life'));
    lifeNote?.remove();
    if (!lastLife) return;
    lastLife.classList.add('past-life');
    lifeNote = document.createElement('span');
    lifeNote.className = 'past-life__note';
    lifeNote.textContent = 'Your last life ended here.';
    lastLife.append(lifeNote);
  });

  // ── Счётчик визита: откаты и смены личины (sessionStorage — только эта вкладка) ──
  const cyclesEl = document.querySelector('.cycles');
  const session = {
    get() { try { const v = JSON.parse(sessionStorage.getItem('cycles')) || {}; return { r: Number.isInteger(v.r) ? v.r : 0, m: Number.isInteger(v.m) ? v.m : 0 }; } catch { return { r: 0, m: 0 }; } },
    set(v) { try { sessionStorage.setItem('cycles', JSON.stringify(v)); } catch { /* приватный режим */ } },
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function countCycle(kind) {
    const c = session.get();
    if (kind) { c[kind] += 1; session.set(c); }
    if (!cyclesEl) return;
    const parts = [];
    if (c.r) parts.push(`${plural(c.r, 'life', 'lives')} rewound`);
    if (c.m) parts.push(`${plural(c.m, 'mask', 'masks')} changed`);
    cyclesEl.hidden = !parts.length;
    cyclesEl.textContent = parts.length ? `This visit: ${parts.join(', ')}.` : '';
  }
  document.addEventListener('rewind:done', () => countCycle('r'));
  countCycle();

  // ── Талисманы: описание по наведению, фокусу и тапу ──────────────────────
  document.querySelectorAll('.talisman').forEach((t) => {
    t.addEventListener('click', () => {
      const open = t.getAttribute('aria-expanded') !== 'true';
      t.setAttribute('aria-expanded', String(open));
      window.sound?.play('rustle', { gain: 0.6, pitch: open ? 1.15 : 0.9, key: 'talisman', gap: 0.12 });
    });
  });

  // ── Полка ↔ путь: раскрытый этап подсвечивает свои Гу, раскрытый талисман — свой этап ──
  const talismans = [...document.querySelectorAll('.talisman[data-gu]')];
  const steps = [...document.querySelectorAll('.step')];
  function syncLinks() {
    const openStep = steps.find((d) => d.open);
    const stepGu = (openStep?.dataset.gu || '').split(' ').filter(Boolean);
    const openTal = talismans.filter((t) => t.getAttribute('aria-expanded') === 'true');
    const talSteps = new Set(openTal.map((t) => Number(t.dataset.step)));
    talismans.forEach((t) => t.classList.toggle('is-linked', stepGu.includes(t.dataset.gu)));
    steps.forEach((d, i) => d.classList.toggle('is-linked', talSteps.has(i + 1)));
  }
  talismans.forEach((t) => t.addEventListener('click', syncLinks));
  steps.forEach((d) => d.addEventListener('toggle', syncLinks));

  // ── Печати: пояснение по наведению, фокусу и тапу ─────────────────────────
  const SEALS = {
    死: 'Death. Fang Yuan calls it nature’s law, the one thing that makes every life equal.',
    月: 'Moon. Gu Yue, his clan name, means “ancient moon”. Here he wants to become the real one, above the heavens.',
    心: 'Heart and mind. In his view a person is held back by mindset, not by talent.',
    己: 'Self. Even a demon who wears every mask refuses to lose the face beneath.',
  };
  const seals = [];
  document.querySelectorAll('blockquote p[data-seal]').forEach((p, i) => {
    const ch = p.dataset.seal;
    if (!SEALS[ch]) return;
    const wrap = document.createElement('span');
    wrap.className = 'seal';
    const btn = document.createElement('button');
    btn.className = 'seal-btn';
    btn.type = 'button';
    btn.setAttribute('aria-label', `Seal ${ch}`);
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-describedby', `seal-tip-${i}`);
    const tip = document.createElement('span');
    tip.className = 'seal-tip';
    tip.id = `seal-tip-${i}`;
    tip.setAttribute('role', 'tooltip');
    const han = document.createElement('b');
    han.lang = 'zh';
    han.textContent = ch;
    tip.append(han, SEALS[ch]);
    wrap.append(btn, tip);
    p.append(wrap);
    seals.push(wrap);
    btn.addEventListener('click', () => {
      const open = !wrap.classList.contains('is-open');
      seals.forEach((w) => { w.classList.remove('is-open'); w.firstChild.setAttribute('aria-expanded', 'false'); });
      wrap.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      if (open) window.sound?.play('click', { pitch: 1.3, gain: 0.6, key: 'seal', gap: 0.15 });
    });
  });
  const closeSeals = () => seals.forEach((w) => { w.classList.remove('is-open'); w.firstChild.setAttribute('aria-expanded', 'false'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSeals(); });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.seal')) closeSeals(); });

  // ── Этапы пути: отзвук свитка ─────────────────────────────────────────────
  // При открытии нового шага прежний закрывается сам (name="ascent") — звучит только открытие
  document.querySelectorAll('.step').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) window.sound?.cue('stepOpen');
    else if (!document.querySelector('.step[open]')) window.sound?.cue('stepClose');
  }));

  // ── Чибик: фраза в облачке, Гу на пару секунд подползает к нему ──────────
  const chibi = document.getElementById('chibi');
  const bubble = document.getElementById('chibi-bubble');
  const PHRASES = {
    calm: [
      'Benefits.', 'I am merely a humble Rank 9 Venerable.', 'All for Eternal Life.',
      'Righteous or demonic, both are only paths.', 'Morality is a leash for the weak.',
      'Pity is a luxury.', 'What do I gain from this?', 'Every Gu has its price.',
      'The strong devour the weak. That is all.', 'I will not bow, not even to Heaven.',
      'Little Beast King? Those were simpler times.', 'The Wolf King Chang Shan Yin sends his regards.',
      'Wu Yi Hai? Never heard of him.', 'Five hundred years. I have heard every sermon.',
      'Refine Gu. Refine Human. Refine Heaven.', 'A C-grade aptitude is only a beginning.',
    ],
    rapid: [ // серия быстрых тычков
      'Every poke costs primeval essence.', 'Persistent. I can respect that.',
      'Again? You would make a fine Gu worm.', 'Patience. Even Spring Autumn Cicada waits for its moment.',
      'Five rebirths, and still someone pokes me.',
    ],
    gu: [ // Кровавый Гу подполз к чибику
      'Ah, a Blood Gu. Useful.', 'Come, little Gu. You are a tool as well.', 'Even you seek benefits.',
    ],
    butterfly: [ // каждый пятый тычок: пролетает изумрудная бабочка
      'Beautiful. And just as fleeting.', 'Let it go. Freedom has its own price.',
      'Even a butterfly follows its own path.', 'Spring passes, autumn passes. It keeps flying.',
    ],
  };
  const lastPick = {};
  let bubbleTimer = 0, pokes = [], chibiClicks = 0;
  function say(pool) {
    const list = PHRASES[pool];
    let i;
    do { i = Math.floor(Math.random() * list.length); } while (list.length > 1 && i === lastPick[pool]);
    lastPick[pool] = i;
    bubble.textContent = list[i];
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 3200);
  }
  chibi.addEventListener('click', () => {
    window.sound?.cue('chibiPoke');
    const now = performance.now();
    pokes = pokes.filter((t) => now - t < 2500);
    pokes.push(now);
    // Счётчик тычков: каждый пятый (5, 10, 15…) выпускает изумрудную бабочку через весь экран.
    // Если прошлая бабочка ещё летит, тычок остаётся обычным — новая не перебивает полёт.
    chibiClicks += 1;
    const r0 = chibi.getBoundingClientRect();
    const fifth = chibiClicks % 5 === 0 && window.emeraldButterfly && !window.emeraldButterfly.active
      && window.emeraldButterfly.fly({ x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 });
    say(fifth ? 'butterfly' : pokes.length >= 4 ? 'rapid' : 'calm');
    const r = chibi.getBoundingClientRect();
    window.bloodGu?.lure(r.left + r.width / 2, r.top + r.height / 2, 2500);
  });
  // blood-gu.js шлёт gu:near, когда Гу приполз к приманке издалека; реплика редкая — не чаще раза в 10 с
  // Если Гу пришёл почти сразу, его реплика ждёт, пока прежняя провисит 1,2 с; новый тычок её отменяет.
  let lastGuLine = -Infinity;
  document.addEventListener('gu:near', () => {
    const now = performance.now();
    if (now - lastGuLine < 10000) return;
    lastGuLine = now;
    const poke = pokes[pokes.length - 1] ?? -Infinity;
    setTimeout(() => { if ((pokes[pokes.length - 1] ?? -Infinity) === poke) say('gu'); }, Math.max(0, 1200 - (now - poke)));
  });
})();
