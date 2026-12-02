// Дирижёр сцены: общий прогресс, скорость прокрутки и накал для всех модулей.
// window.scene читают циклы realm.js и blood-gu.js; событие 'scene' получают те, у кого своего цикла нет.
// Личина не дублируется: источник истины — body[data-persona].
(() => {
  'use strict';

  const MOOD = [0.25, 0.75, 0.55, 0.3]; // накал каждого мира: тишина, решимость, перелом, покой
  const s = window.scene = {
    progress: 0,     // 0..1 по всей странице
    velocity: 0,     // 0..1, сглаженная скорость прокрутки
    intensity: 0,    // 0..1, накал текущего места
    reversed: false, // идёт откат Цикады
    river: 0,        // 0..1, прохождение сцены «Река Обратного Течения» (пишет page.js)
    weights: null,   // веса четырёх миров (ссылку отдаёт realm.js)
  };

  let lastY = window.scrollY, lastT = 0, raf = 0;
  function tick(now) {
    const dt = Math.max((now - lastT) / 1000, 1 / 60);
    lastT = now;
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    s.progress = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
    const raw = window.motion?.reduced || s.reversed ? 0 : Math.min(1, Math.abs(y - lastY) / dt / 2500);
    lastY = y;
    // быстро разгоняется под рукой, медленно успокаивается, когда читаешь
    s.velocity += (raw - s.velocity) * Math.min(1, dt * (raw > s.velocity ? 8 : 2.5));
    if (s.velocity < 0.002) s.velocity = 0;
    const w = s.weights || [1, 0, 0, 0];
    const mood = w[0] * MOOD[0] + w[1] * MOOD[1] + w[2] * MOOD[2] + w[3] * MOOD[3];
    s.intensity = Math.min(1, mood + 0.35 * s.velocity + 0.4 * s.river);
    document.dispatchEvent(new CustomEvent('scene', { detail: s }));
    raf = s.velocity > 0 ? requestAnimationFrame(tick) : 0; // в покое цикл засыпает
  }
  const wake = () => { if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); } };

  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', wake);
  document.addEventListener('rewind:start', () => { s.reversed = true; s.velocity = 0; wake(); });
  document.addEventListener('rewind:end', () => { s.reversed = false; lastY = window.scrollY; wake(); });
  wake();
})();
