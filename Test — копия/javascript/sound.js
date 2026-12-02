// Звук страницы: Web Audio, шины Master → Ambient / SFX, процедурные голоса и необязательные файлы.
// По умолчанию тишина. Аудиоконтекст создаётся только после жеста пользователя и только если звук включён;
// при скрытой вкладке он останавливается. Остальные модули зовут window.sound.play(...) / .loop(...).
(() => {
  'use strict';

  // ── Слоты внешних файлов ───────────────────────────────────────────────────
  // Положите .mp3/.ogg/.wav в assets/audio/ и впишите путь: файл заменит синтез этого голоса.
  // Работает только с http(s)-сервера (со страницы file:// браузер файлы не отдаёт) — тогда остаётся синтез.
  const FILES = {
    wind: '',   // петля ветра (фон)
    pulse: '',  // глухой удар
    chime: '',  // нефритовый звон
    rustle: '', // шелест
    click: '',  // приглушённый щелчок
  };

  // ── Настройки: localStorage проверяется, мусор заменяется значениями по умолчанию ──
  const KEY = 'sound';
  const DEFAULTS = { on: false, master: 0.8, ambient: 0.5, sfx: 0.7 };
  const unit = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
  function readPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY)) || {};
      return { on: raw.on === true, master: unit(raw.master, DEFAULTS.master), ambient: unit(raw.ambient, DEFAULTS.ambient), sfx: unit(raw.sfx, DEFAULTS.sfx) };
    } catch { return { ...DEFAULTS }; }
  }
  const prefs = readPrefs();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* приватный режим */ } };
  const loud = (v) => v * v; // ползунок на слух: по квадрату

  // ── Граф ───────────────────────────────────────────────────────────────────
  let ctx = null, bus = null, noise = null, meter = null, ends = [], suspendTimer = 0;
  const buffers = {};
  const lastPlay = {};
  const MAX_VOICES = 14;

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    // Без активного жеста Chrome создаст «заблокированный» контекст и предупредит в консоли — ждём жеста
    if (navigator.userActivation && !navigator.userActivation.isActive && !navigator.userActivation.hasBeenActive) return false;
    ctx = new AC();
    const limiter = ctx.createDynamicsCompressor(); // мягкий потолок: наложение голосов не клиппует
    limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8;
    limiter.attack.value = 0.003; limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; // пассивный отвод для замера громкости (status)
    limiter.connect(meter);
    const master = ctx.createGain(); master.gain.value = 0; master.connect(limiter);
    const ambient = ctx.createGain(); ambient.gain.value = loud(prefs.ambient); ambient.connect(master);
    const sfx = ctx.createGain(); sfx.gain.value = loud(prefs.sfx); sfx.connect(master);
    bus = { master, ambient, sfx };
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); // 2 с белого шума на все шумовые голоса
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const [name, url] of Object.entries(FILES)) {
      if (!url) continue;
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => { buffers[name] = buf; if (name === 'wind') swapWindLayer(); })
        .catch(() => { /* файла нет или не декодируется — остаётся синтез */ });
    }
    return true;
  }

  const ramp = (param, v, sec) => {
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(v, now + sec);
  };
  // огибающая без щелчков: подъём от нуля, экспоненциальный спад почти до нуля
  function env(g, t, attack, peak, decay) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.gain.setValueAtTime(0, t + attack + decay + 0.01);
    return t + attack + decay;
  }
  function noiseSrc() { const s = ctx.createBufferSource(); s.buffer = noise; return s; }
  function filt(type, freq, q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
  function amp(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function tone(out, freq, t, attack, peak, decay, type = 'sine') {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain(); o.connect(g).connect(out);
    const end = env(g, t, attack, peak, decay);
    o.start(t); o.stop(end + 0.05);
    return { osc: o, end };
  }

  // ── Процедурные голоса: (выход, время, {pitch}) → время окончания ──────────
  const VOICES = {
    // нефритовый звон: негармонические обертоны колокольчика, верхние гаснут быстрее
    chime(out, t, { pitch }) {
      const f = 660 * pitch;
      return Math.max(...[[1, 1, 2.2], [2.76, 0.45, 1.4], [5.4, 0.22, 0.8], [8.93, 0.1, 0.45]]
        .map(([k, a, d]) => tone(out, f * k, t, 0.006, 0.095 * a, d).end));
    },
    // глухой пульс: синус проваливается по высоте, как удар в груди
    pulse(out, t, { pitch }) {
      const { osc, end } = tone(out, 95 * pitch, t, 0.012, 0.3, 0.38);
      osc.frequency.setValueAtTime(95 * pitch, t);
      osc.frequency.exponentialRampToValueAtTime(42 * pitch, t + 0.16);
      return end;
    },
    // шелест: короткий шум сквозь полосовой фильтр
    rustle(out, t, { pitch }) {
      const src = noiseSrc(); src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200 * pitch; bp.Q.value = 0.8;
      const g = ctx.createGain(); src.connect(bp).connect(g).connect(out);
      const end = env(g, t, 0.025, 0.12, 0.26);
      src.start(t, Math.random() * 1.5); src.stop(end + 0.05);
      return end;
    },
    // приглушённый щелчок: щепоть шума под фильтром и короткий тон
    click(out, t, { pitch }) {
      const src = noiseSrc();
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      const g = ctx.createGain(); src.connect(lp).connect(g).connect(out);
      env(g, t, 0.002, 0.07, 0.03);
      src.start(t, Math.random()); src.stop(t + 0.06);
      return tone(out, 1150 * pitch, t, 0.002, 0.025, 0.05).end;
    },
    // отзвук алой нити: мягкий щипок струны под фильтром
    thread(out, t, { pitch }) {
      const lp = filt('lowpass', 900, 0.5); lp.connect(out);
      tone(lp, 196 * pitch, t, 0.004, 0.16, 0.6, 'triangle');
      return tone(lp, 392.8 * pitch, t, 0.004, 0.05, 0.32).end;
    },
    // шелест крыльев цикады: шум под полосовым фильтром, рубленный частыми взмахами
    wings(out, t, { pitch }) {
      const src = noiseSrc(), bp = filt('bandpass', 2600 * pitch, 1.1), flap = amp(0.5), g = amp(0);
      src.connect(bp).connect(flap).connect(g).connect(out);
      const depth = amp(0.5); depth.connect(flap.gain);
      const beat = ctx.createOscillator(); beat.frequency.value = 24 * pitch; beat.connect(depth);
      const end = env(g, t, 0.03, 0.16, 0.34);
      src.start(t, Math.random() * 1.5); src.stop(end + 0.05); beat.start(t); beat.stop(end + 0.05);
      return end;
    },
    // сдвиг времени: чистый звон соскальзывает на октаву вниз, под ним мягкий низ и долгий хвост
    shift(out, t) {
      const glide = tone(out, 1760, t, 0.004, 0.04, 2.4);
      glide.osc.frequency.setValueAtTime(1760, t);
      glide.osc.frequency.exponentialRampToValueAtTime(880, t + 0.35);
      const bell = [[880, 0.05, 2.6], [1320, 0.022, 1.8], [880 * 2.76, 0.012, 1.1]].map(([f, a, d]) => tone(out, f, t + 0.05, 0.01, a, d).end);
      const low = tone(out, 110, t, 0.08, 0.09, 1.6).end;
      return Math.max(glide.end, low, ...bell);
    },
    // одиночный порыв ветра (превью ползунка фона); долгий ветер — loop('wind')
    wind(out, t) {
      const w = TEXTURES.wind(out);
      w.gain.setValueAtTime(0, t);
      w.gain.linearRampToValueAtTime(0.5, t + 0.6);
      w.gain.linearRampToValueAtTime(0, t + 1.8);
      w.stop(t + 1.9);
      return t + 1.8;
    },
  };

  // ── Петли-текстуры: возвращают { gain, stop(time) } ─────────────────────────
  const TEXTURES = {
    // кольца времени: звон за ~2,2 с поднимается почти на октаву, трепет крыльев учащается
    rings(out) {
      const now = ctx.currentTime, g = amp(0), lp = filt('lowpass', 3400, 0.5);
      lp.connect(g).connect(out);
      const tones = [[330, 0.07], [495.5, 0.05], [661.8, 0.04], [910.8, 0.016]].map(([f, a]) => {
        const og = amp(a); og.connect(lp);
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(f, now); o.frequency.exponentialRampToValueAtTime(f * 1.9, now + 2.2);
        o.connect(og); o.start(now);
        return o;
      });
      const src = noiseSrc(); src.loop = true; src.start(now, Math.random() * 1.5);
      const bp = filt('bandpass', 2800, 1.2), flap = amp(0.5), fg = amp(0.1);
      src.connect(bp).connect(flap).connect(fg).connect(g);
      const depth = amp(0.5); depth.connect(flap.gain);
      const beat = ctx.createOscillator(); beat.frequency.setValueAtTime(8, now); beat.frequency.exponentialRampToValueAtTime(34, now + 2.2);
      beat.connect(depth); beat.start(now);
      return { gain: g.gain, stop: (t) => [...tones, src, beat].forEach((n) => n.stop(t)) };
    },
    // ветер: шум под низкочастотным фильтром, срез медленно гуляет
    wind(out) {
      const src = noiseSrc(); src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.6;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
      const depth = ctx.createGain(); depth.gain.value = 160;
      lfo.connect(depth).connect(lp.frequency);
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(lp).connect(g).connect(out);
      src.start(ctx.currentTime, Math.random() * 1.5); lfo.start();
      return { gain: g.gain, stop(t) { src.stop(t); lfo.stop(t); } };
    },
  };

  const running = () => prefs.on && !!ctx && ctx.state === 'running' && !document.hidden;

  // Разовый звук. o: { pitch=1, gain=1, bus='sfx'|'ambient', pan=-1..1, muffle=Гц среза, gap=сек между повторами }
  function play(name, o = {}) {
    if (!running()) return false;
    const now = ctx.currentTime;
    const key = o.key || name;
    if (now - (lastPlay[key] ?? -Infinity) < (o.gap ?? 0.06)) return false; // без пулемётных повторов
    ends = ends.filter((e) => e > now);
    if (ends.length >= MAX_VOICES) return false;
    lastPlay[key] = now;
    const pitch = Number.isFinite(o.pitch) ? o.pitch : 1;
    const out = ctx.createGain();
    out.gain.value = unit(o.gain, 1);
    let dest = bus[o.bus === 'ambient' ? 'ambient' : 'sfx'];
    if (o.muffle) { const lp = filt('lowpass', o.muffle, 0.5); lp.connect(dest); dest = lp; } // «издалека»
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan));
      out.connect(p).connect(dest);
    } else out.connect(dest);
    const t = now + 0.005;
    let end;
    if (buffers[name]) {
      const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.playbackRate.value = pitch;
      const g = ctx.createGain(); src.connect(g).connect(out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.01);
      src.start(t);
      end = t + buffers[name].duration / pitch;
    } else if (VOICES[name]) end = VOICES[name](out, t, { pitch });
    else return false;
    ends.push(end);
    return true;
  }

  // Составные отклики: несколько голосов разом под одной защитой от частых повторов
  const CUES = {
    cicadaHover: { gap: 1.2, parts: [['wings', { gain: 0.8 }], ['chime', { pitch: 1.5, gain: 0.45, muffle: 4200 }]] },
    rewindSoft: { gap: 1, parts: [['chime', { pitch: 1.25, gain: 0.6 }]] },
    timeShift: { gap: 1, parts: [['shift', {}]] },
    // личины: Великая Любовь — светлый звон с прозрачным верхом; Небесная Очистка — ниже, глуше, с тенью удара
    personaGreat: { gap: 0.4, parts: [['chime', { pitch: 1.19, gain: 0.5 }], ['chime', { pitch: 1.78, gain: 0.2, muffle: 5000 }]] },
    personaDemon: { gap: 0.4, parts: [['chime', { pitch: 0.67, gain: 0.55, muffle: 2000 }], ['pulse', { pitch: 0.8, gain: 0.22, muffle: 500 }]] },
    // этапы пути: свиток разворачивается — щелчок и короткий шорох; сворачивается — только щелчок ниже
    stepOpen: { gap: 0.15, parts: [['click', { pitch: 0.9, gain: 0.9 }], ['rustle', { pitch: 0.6, gain: 0.45 }]] },
    stepClose: { gap: 0.15, parts: [['click', { pitch: 0.75, gain: 1 }]] },
    // чибик: сухой «тык»
    chibiPoke: { gap: 0.12, parts: [['click', { pitch: 1.7, gain: 0.9 }], ['pulse', { pitch: 3.2, gain: 0.12 }]] },
    // Кровавый Гу: глухой удар с металлическим отзвуком
    guToggle: { gap: 0.3, parts: [['pulse', { pitch: 0.7, gain: 0.4, muffle: 600 }], ['chime', { pitch: 0.42, gain: 0.28, muffle: 1400 }]] },
    guLure: { gap: 1, parts: [['pulse', { pitch: 0.75, gain: 0.28, muffle: 600 }], ['chime', { pitch: 0.45, gain: 0.18, muffle: 1200 }]] },
  };
  function cue(name) {
    const c = CUES[name];
    if (!c || !running()) return false;
    const now = ctx.currentTime, key = `cue:${name}`;
    if (now - (lastPlay[key] ?? -Infinity) < c.gap) return false;
    lastPlay[key] = now;
    c.parts.forEach(([n, o]) => play(n, { ...o, key: `${key}:${n}`, gap: 0 }));
    return true;
  }

  // Петля (фон глав, кольца отката): { set(level, sec), stop(sec) } или null, если звук сейчас не идёт.
  function loop(name, { bus: b = 'ambient', level = 1, fade = 1.5 } = {}) {
    if (!running()) return null;
    const out = ctx.createGain(); out.gain.value = 0;
    out.connect(bus[b === 'sfx' ? 'sfx' : 'ambient']);
    let stopNodes;
    if (buffers[name]) {
      const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.loop = true;
      src.connect(out); src.start();
      stopNodes = (t) => src.stop(t);
    } else if (TEXTURES[name]) {
      const tex = TEXTURES[name](out);
      tex.gain.value = 1;
      stopNodes = (t) => tex.stop(t);
    } else return null;
    ramp(out.gain, unit(level, 1), fade);
    let stopped = false;
    return {
      set(v, sec = fade) { if (!stopped) ramp(out.gain, unit(v, 0), sec); },
      stop(sec = fade) {
        if (stopped) return;
        stopped = true;
        ramp(out.gain, 0, sec);
        stopNodes(ctx.currentTime + sec + 0.05);
      },
    };
  }

  // ── Фон глав ───────────────────────────────────────────────────────────────
  // Пять слоёв на шине Ambient создаются один раз и живут вместе с контекстом. Mute и скрытая вкладка
  // гасят их через Master и останавливают контекст — при повторном включении ничего не дублируется.
  // Баланс слоёв следует весам миров из realm.js (window.scene.weights) с плавным переходом ~1,5 с.
  const MIX = { // доля слоя в главах: 0 кровавое море, 1 путь демона, 2 река времени, 3 покой
    wind: [0.6, 0.35, 0.4, 0.3],   // дыхание страницы
    drone: [0.7, 0.2, 0, 0.1],     // глубокая основа с лёгким напряжением (биения 55 и 55,35 Гц)
    ember: [0, 0.85, 0.05, 0],     // тёмный гул и тление
    flow: [0, 0, 0.8, 0],          // течение времени
    night: [0.05, 0, 0.1, 0.8],    // ночной воздух
  };
  const LEVEL = { wind: 1.0, drone: 0.22, ember: 0.65, flow: 0.45, night: 0.6 }; // калибровка слоёв по замеру
  let layers = null, mixOut = null, chimeTimer = 0, lastMix = 0;

  // Короткие события, разбросанные по тишине: буфер можно крутить петлёй без щелчка на стыке
  // room — самая длинная длительность события, чтобы оно не вылезло за конец буфера
  function sparse(sec, count, make, room = 0.1) {
    const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * sec), sr), d = b.getChannelData(0);
    for (let n = 0; n < count; n++) make(d, Math.floor(sr * (0.05 + Math.random() * (sec - 0.1 - room))), sr);
    return b;
  }
  const crackle = (d, at, sr) => { // треск угля: щепоть затухающего шума
    const len = Math.floor(sr * (0.001 + Math.random() * 0.004)), a = 0.25 + Math.random() * 0.75;
    for (let i = 0; i < len; i++) d[at + i] += (Math.random() * 2 - 1) * a * (1 - i / len) ** 2;
  };
  const GLINT = [1174.7, 1318.5, 1568, 1760];
  const glint = (d, at, sr) => { // перелив: долгий тихий синус медленно проступает и гаснет
    const len = Math.floor(sr * (1.2 + Math.random())), f = GLINT[Math.floor(Math.random() * GLINT.length)], a = 0.02 + Math.random() * 0.02;
    for (let i = 0; i < len; i++) d[at + i] += Math.sin((2 * Math.PI * f * i) / sr) * a * Math.sin((Math.PI * i) / len) ** 2;
  };
  function loopSrc(buffer) { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(ctx.currentTime, Math.random() * buffer.duration); return s; }
  function osc(type, f, to) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; }
  function slot(out) { const g = amp(0); g.connect(out); return g; } // выход слоя: его громкость и есть баланс

  const LAYERS = {
    wind(out) {
      if (buffers.wind) { const g = slot(out); const s = loopSrc(buffers.wind); s.connect(g); return { gain: g.gain, stop: (t) => s.stop(t) }; }
      return TEXTURES.wind(out);
    },
    drone(out) {
      const g = slot(out), lp = filt('lowpass', 320); lp.connect(g);
      const oscs = [[55, 0.5], [55.35, 0.5], [82.6, 0.3], [110.2, 0.14]].map(([f, a]) => { const og = amp(a); og.connect(lp); return osc('sine', f, og); });
      return { gain: g.gain, stop: (t) => oscs.forEach((o) => o.stop(t)) };
    },
    ember(out) {
      const g = slot(out);
      const lp = filt('lowpass', 170, 1.4), growl = amp(0.35); lp.connect(growl).connect(g);
      const saw = osc('sawtooth', 41.2, lp);
      const wob = amp(55); wob.connect(lp.frequency); const lfo = osc('sine', 0.11, wob); // гул медленно дышит
      const bp = filt('bandpass', 1900, 0.6), cg = amp(0.9); bp.connect(cg).connect(g);
      const cr = loopSrc(sparse(4, 26, crackle)); cr.connect(bp);
      return { gain: g.gain, stop: (t) => [saw, lfo, cr].forEach((n) => n.stop(t)) };
    },
    // течение времени: ровный мягкий поток без всплесков, срез фильтра медленно дышит,
    // под ним низкий подпор, сверху раз в несколько секунд едва слышный перелив
    flow(out) {
      const g = slot(out);
      const src = noiseSrc(); src.loop = true; src.start(ctx.currentTime, Math.random() * 1.5);
      const hp = filt('highpass', 140, 0.5), lp = filt('lowpass', 650, 0.4), sg = amp(0.5);
      src.connect(hp).connect(lp).connect(sg).connect(g);
      const sweep = amp(220); sweep.connect(lp.frequency); const breath = osc('sine', 0.045, sweep);
      const swell = amp(0.12); swell.connect(sg.gain); const tide = osc('sine', 0.031, swell);
      const lowLp = filt('lowpass', 200), low = amp(0.035); lowLp.connect(low).connect(g);
      const lows = [73.4, 110].map((f) => osc('sine', f, lowLp));
      const gl = loopSrc(sparse(17, 2, glint, 2.2)); gl.connect(g);
      return { gain: g.gain, stop: (t) => [src, breath, tide, gl, ...lows].forEach((n) => n.stop(t)) };
    },
    night(out) {
      const g = slot(out), src = noiseSrc(); src.loop = true; src.start(ctx.currentTime, Math.random() * 1.5);
      const bp = filt('bandpass', 2400, 0.4), ng = amp(0.25); src.connect(bp).connect(ng).connect(g);
      return { gain: g.gain, stop: (t) => src.stop(t) };
    },
  };

  function mixTargets() {
    const w = window.scene?.weights || [1, 0, 0, 0];
    const t = {};
    for (const [k, m] of Object.entries(MIX)) t[k] = (m[0] * w[0] + m[1] * w[1] + m[2] * w[2] + m[3] * w[3]) * LEVEL[k];
    t.flow += 0.1 * (window.scene?.river || 0) * LEVEL.flow; // сцена «Река Обратного Течения» — поток чуть плотнее
    return t;
  }
  function updateMix(sec = 1.5) {
    if (!layers || !running()) return;
    const tg = mixTargets(), now = ctx.currentTime;
    for (const k of Object.keys(layers)) layers[k].gain.setTargetAtTime(tg[k], now, sec / 3);
  }
  // Прокрутка шлёт 'scene' до 60 раз в секунду — баланс пересчитываем не чаще ~8 раз
  document.addEventListener('scene', () => {
    const now = performance.now();
    if (now - lastMix > 120) { lastMix = now; updateMix(); }
  });

  // Редкий дальний перезвон: чаще в «Покое» и на старте, реже в «Пути Демона»
  const BELL = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
  function scheduleChime() {
    clearTimeout(chimeTimer);
    chimeTimer = setTimeout(() => {
      if (!running()) return; // цепочка обрывается; новое включение запустит её снова
      const w = window.scene?.weights || [1, 0, 0, 0];
      const chance = 0.45 * w[0] + 0.2 * w[1] + 0.35 * w[2] + 0.85 * w[3];
      if (Math.random() < chance) {
        play('chime', { bus: 'ambient', gain: 0.6, pitch: 0.5 * BELL[Math.floor(Math.random() * BELL.length)], pan: Math.random() * 1.2 - 0.6, muffle: 1600, gap: 1 });
      }
      scheduleChime();
    }, 8000 + Math.random() * 12000);
  }

  function ambienceOn() {
    if (!layers) {
      mixOut = amp(1); mixOut.connect(bus.ambient);
      layers = Object.fromEntries(Object.entries(LAYERS).map(([k, make]) => [k, make(mixOut)]));
    }
    updateMix(2.5); // мягкий вход
    scheduleChime();
  }
  function ambienceOff() { clearTimeout(chimeTimer); chimeTimer = 0; }
  function swapWindLayer() { // файл ветра догрузился — меняем синтез на запись без паузы
    if (!layers) return;
    const old = layers.wind;
    layers.wind = LAYERS.wind(mixOut);
    old.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    old.stop(ctx.currentTime + 2.5);
    updateMix(2);
  }

  // ── Включение, выключение, вкладка ────────────────────────────────────────
  let wasRunning = false;
  function emit() {
    const r = running();
    if (r === wasRunning) return;
    wasRunning = r;
    if (r) ambienceOn(); else ambienceOff();
    document.dispatchEvent(new CustomEvent('sound:state', { detail: { running: r } }));
  }

  async function start() {
    if (!prefs.on || document.hidden || !init()) return;
    clearTimeout(suspendTimer);
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { return; } }
    ramp(bus.master.gain, loud(prefs.master) * 0.9, 0.35);
    emit();
  }
  function quiet(sec) { // плавно в ноль, затем остановка контекста: процессор не крутит тишину
    if (!ctx) return;
    ramp(bus.master.gain, 0, sec);
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { if (!running()) ctx.suspend(); }, sec * 1000 + 80);
    emit();
  }

  // Сохранённое «вкл» из прошлого визита запускается с первым жестом на странице
  const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend'];
  const onGesture = () => {
    if (!prefs.on) return;
    start().then(() => { if (ctx?.state === 'running') GESTURES.forEach((e) => window.removeEventListener(e, onGesture, true)); });
  };
  GESTURES.forEach((e) => window.addEventListener(e, onGesture, true));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) quiet(0.15); else start();
  });

  // ── Панель ────────────────────────────────────────────────────────────────
  const toggle = document.getElementById('sound-toggle');
  const levelsBtn = document.getElementById('sound-levels');
  const panel = document.getElementById('sound-panel');
  const sliders = panel ? [...panel.querySelectorAll('input[data-bus]')] : [];
  const note = panel?.querySelector('.sound-panel__note');

  function syncUI() {
    toggle?.setAttribute('aria-pressed', String(prefs.on));
    if (toggle) toggle.title = prefs.on ? 'Mute' : 'Turn sound on';
    sliders.forEach((s) => {
      const v = Math.round(prefs[s.dataset.bus] * 100);
      s.value = v;
      s.style.setProperty('--v', `${v}%`);
      const out = s.parentElement.querySelector('output');
      if (out) out.textContent = `${v}%`;
    });
    if (note) note.textContent = prefs.on ? 'Quiet sounds generated in your browser.' : 'Sound is off. Levels apply once you turn it on.';
  }

  function setOn(on) {
    prefs.on = on;
    save();
    syncUI();
    if (on) start().then(() => play('chime', { gain: 0.8 }));
    else quiet(0.3);
  }

  function applyLevel(name) {
    if (!ctx) return;
    if (name === 'master') { if (running()) ramp(bus.master.gain, loud(prefs.master) * 0.9, 0.08); }
    else ramp(bus[name].gain, loud(prefs[name]), 0.08);
  }

  function openPanel(open) {
    if (!panel) return;
    panel.hidden = !open;
    levelsBtn?.setAttribute('aria-expanded', String(open));
    if (open) sliders[0]?.focus();
  }

  toggle?.addEventListener('click', () => setOn(!prefs.on));
  levelsBtn?.addEventListener('click', () => openPanel(panel.hidden));
  sliders.forEach((s) => {
    s.addEventListener('input', () => {
      prefs[s.dataset.bus] = unit(s.valueAsNumber / 100, prefs[s.dataset.bus]);
      s.style.setProperty('--v', `${s.value}%`);
      const out = s.parentElement.querySelector('output');
      if (out) out.textContent = `${s.value}%`;
      applyLevel(s.dataset.bus);
    });
    s.addEventListener('change', () => { // отпустили ползунок: сохранить и дать послушать
      save();
      play(s.dataset.bus === 'ambient' ? 'wind' : 'chime', { bus: s.dataset.bus === 'ambient' ? 'ambient' : 'sfx', gap: 0.3 });
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel && !panel.hidden) { openPanel(false); levelsBtn?.focus(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (panel && !panel.hidden && !panel.contains(e.target) && !levelsBtn?.contains(e.target)) openPanel(false);
  });
  syncUI();

  // Громкость на выходе за последние ~46 мс: RMS и пик в dBFS
  function measure() {
    if (!meter) return {};
    const d = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(d);
    let sum = 0, peak = 0;
    for (const v of d) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    const db = (x) => (x > 0 ? Math.round(20 * Math.log10(x) * 10) / 10 : -Infinity);
    return { rmsDb: db(Math.sqrt(sum / d.length)), peakDb: db(peak) };
  }

  window.sound = {
    play,
    cue,
    loop,
    get on() { return prefs.on; },
    get running() { return running(); },
    // для отладки и проверки: где берётся каждый голос и сколько их звучит
    status() {
      return {
        on: prefs.on, state: ctx ? ctx.state : 'none', levels: { master: prefs.master, ambient: prefs.ambient, sfx: prefs.sfx },
        voices: ctx ? ends.filter((e) => e > ctx.currentTime).length : 0,
        layers: layers ? Object.keys(layers).length : 0,
        ...measure(),
        sources: Object.fromEntries(Object.keys(FILES).map((k) => [k, buffers[k] ? 'file' : 'procedural'])),
      };
    },
  };
})();
