// Цикада в шапке: монтирует графику из cicada-art.js и ведёт кольца времени.
// Ровный ход; при наведении на круг — резкий рывок со вспышкой и плавное возвращение к ритму.
// Кольца — отдельные <svg>-слои, их вращает style.transform (композитинг, без перерисовки SVG).
(() => {
  'use strict';

  const header = document.querySelector('header');
  const emblem = document.querySelector('.emblem');
  if (!header || !emblem) return;
  if (!window.CicadaArt) { console.warn('cicada.js: нет window.CicadaArt — подключите javascript/cicada-art.js раньше'); return; }

  const { rings } = window.CicadaArt.mount(emblem, 'hero-');

  const BASE = { b: 2, s: -3, t: 1.4 };        // градусов в секунду: спокойный ритм
  const KICK = { b: 760, s: -980, t: 420 };    // рывок при наведении
  const RING_R = 332 / 700;                    // радиус внешнего кольца относительно стороны эмблемы
  const ang = { b: 0, s: 0, t: 0 };
  const vel = { b: 0, s: 0, t: 0 };
  let glow = 0, burstOn = false, inside = false, cooldown = 0, last = 0, raf = 0;
  let visible = false, paused = false;
  const still = () => window.motion?.reduced; // «уменьшить движение»: кольца стоят, рывка нет

  // Хитбокс кешируется: getBoundingClientRect не дёргается на каждый pointermove
  let hit = null;
  const measure = () => {
    const r = emblem.getBoundingClientRect();
    hit = { x: r.left + r.width / 2, y: r.top + r.height / 2, R: Math.min(r.width, r.height) * RING_R };
  };
  const invalidate = () => { hit = null; };
  window.addEventListener('scroll', invalidate, { passive: true });
  window.addEventListener('resize', invalidate);

  function setBurst(on, value) {
    if (on !== burstOn) { burstOn = on; emblem.classList.toggle('is-burst', on); }
    emblem.style.setProperty('--burst', on ? value.toFixed(3) : '0');
  }

  function trigger() {
    const now = performance.now();
    if (now < cooldown) return;
    cooldown = now + 1400;
    for (const k of Object.keys(vel)) vel[k] = KICK[k];
    glow = 1;
    window.sound?.cue('cicadaHover'); // рывок колец слышен: шелест и нефритовый отзвук
  }

  function check(e) {
    if (!hit) measure();
    const isIn = Math.hypot(e.clientX - hit.x, e.clientY - hit.y) < hit.R;
    if (isIn && !inside && !still()) trigger();
    inside = isIn;
  }
  header.addEventListener('pointermove', check, { passive: true });
  header.addEventListener('pointerdown', (e) => { inside = false; check(e); }, { passive: true });
  header.addEventListener('pointerleave', () => { inside = false; });

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const decay = Math.exp(-dt / 0.75);
    for (const k of Object.keys(ang)) {
      vel[k] = Math.abs(vel[k]) < 0.05 ? 0 : vel[k] * decay;
      ang[k] = (ang[k] + (BASE[k] + vel[k]) * dt) % 360;
      rings[k].style.transform = `rotate(${ang[k].toFixed(2)}deg)`;
    }
    if (glow > 0) {
      glow *= Math.exp(-dt / 0.9);
      if (glow < 0.02) glow = 0;                 // гаснет до нуля, без вечного хвоста
      setBurst(glow > 0, glow);                  // в покое DOM больше не трогаем
    }
    raf = requestAnimationFrame(frame);
  }

  function run() {
    cancelAnimationFrame(raf);
    header.classList.toggle('is-paused', !visible); // CSS-анимации рун, делений и крыльев вне экрана стоят
    if (visible && !paused && !still()) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else {
      // при остановке гасим вспышку, чтобы класс is-burst не залипал до возвращения в шапку
      glow = 0;
      for (const k of Object.keys(vel)) vel[k] = 0;
      setBurst(false, 0);
    }
  }

  // Крутим только пока шапка на экране и не идёт откат (на время отката работает летящая копия)
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(header);
  document.addEventListener('rewind:start', () => { paused = true; run(); });
  document.addEventListener('rewind:end', () => { paused = false; invalidate(); run(); });
  document.addEventListener('motion:change', run);
})();
