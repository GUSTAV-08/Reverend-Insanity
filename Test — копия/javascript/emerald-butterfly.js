// Изумрудная бабочка — финальный аккорд страницы. Каждый пятый тычок по чибику (page.js) зовёт
// window.emeraldButterfly.fly({ x, y }): бабочка пролетает от края до края экрана и исчезает за ним.
//
// РИСУНОК готовится один раз, по кусочкам в простое (первый полёт не дёргается):
//   крыло — попиксельный «шейдер» по трём полям расстояний (до жилок, до внешнего края, до любого края):
//   обсидианово-бархатная кайма и хвостики-«ложечки»; светящиеся полупрозрачные окна ячеек — от изумруда
//   у жилок к мятно-нефритовому свету в центре; объёмная тень ячеек; жилки с тёмным телом и светлой
//   сердцевиной; полулуния и капли вдоль края; чешуйки рядами по направлению роста; у корня бархатный
//   ворс и золотисто-изумрудная звёздная пыльца, переходящая в чешуйки; золотой штрих передней кромки,
//   янтарь на ложечках хвостиков, глазок у анального угла; нефритово-бирюзовая окантовка и бахрома.
//   К каждому крылу — холодный и тёплый слои отлива, слой тени и ореол (светят окна, а не кайма).
//   Тело — бархатная грудь с ворсом и плечевыми крышечками, голова с пушком, щупиками, хоботком-спиралью
//   и фасеточными глазами; восемь светящихся полупрозрачных сегментов брюшка.
// ПОЛЁТ, каждый кадр:
//   крыло — гибкая пластина: рисуется вертикальными полосами, у каждой свой угол (кончик запаздывает на
//   пружине, изгиб бежит к краю), с перспективой — поднятое к зрителю крыло крупнее опущенного; свет и
//   отлив считаются для каждой полосы, поэтому блик скользит по крылу. Полосы складываются аддитивно во
//   временный холст — без швов; на быстром ударе вниз несколько подкадров дают размытие движения.
//   Ритм — серии взмахов (резкий упругий удар вниз, плавный подъём) и планирование на раскрытых крыльях.
//   Корпус — на пружинах: курс, крен на виражах, подскок и рывок вперёд на ударе вниз, проседание в
//   планировании; брюшко гнётся по сегментам, лапки поджаты, усики пружинят в потоке.
//   Воздух — на каждом ударе с кончиков крыльев срываются вихри; пыльца, боке и шёлковые нити
//   (изумрудная и золотая, вьются друг вокруг друга) уносятся этим потоком; мягкий широкий шлейф —
//   в холсте низкого разрешения; звёздочки-блики вспыхивают на кромках, когда крыло ловит свет.
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const MAX_DPR = 2;
  const RES = 440;           // пикселей на единицу крыла в заготовках
  const PAD = 0.12;          // поля заготовки крыла (окантовка, бахрома)
  const HALO_PAD = 0.34;     // поля ореола
  const HINGE = 0.034;       // крылья крепятся к бокам груди
  const CAM = 4;             // расстояние до «камеры» в длинах крыла: перспектива взмаха
  const TRAIL_SCALE = 0.25;  // разрешение холста шлейфа относительно экрана
  const DOWN = 0.42;         // доля цикла на удар вниз (он быстрее подъёма)
  const PH_GLIDE = 0.66;     // фаза подъёма, где крылья замирают при планировании (лёгкая «галочка»)

  const rnd = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (t) => t * t * (3 - 2 * t);
  const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const irid = (th, peak, w) => Math.exp(-(((th - peak) / w) ** 2)); // отлив вокруг «угла зеркала»

  // Рисунок детерминирован: при каждом открытии страницы — одна и та же выверенная бабочка
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let R = mulberry32(1285);
  const rr = (a, b) => a + R() * (b - a);

  // Значимый шум для шейдера крыла
  function hash2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  const fbm = (x, y) => 0.5 * vnoise(x, y) + 0.3 * vnoise(x * 2.03 + 17.1, y * 2.03 - 9.2) + 0.2 * vnoise(x * 4.1 - 5.3, y * 4.1 + 3.7);

  // ── Контуры крыльев: правая сторона, корень в (0,0), голова к −y, размах к +x ─────────────
  // C — кубическая (две контрольные и конец), Q — квадратичная; fringe — внешний край с бахромой
  const OUTLINES = {
    fore: {
      start: [0, -0.02],
      segs: [
        { t: 'C', p: [[0.1, -0.3], [0.5, -0.66], [0.99, -0.71]] },                    // передняя кромка
        { t: 'Q', p: [[1.05, -0.705], [1.045, -0.64]], fringe: true },               // вершина
        { t: 'C', p: [[1.03, -0.46], [0.96, -0.27], [0.87, -0.13]], fringe: true },  // внешний край
        { t: 'C', p: [[0.62, -0.01], [0.3, 0.06], [0.01, 0.03]] },                   // задний край
      ],
    },
    hind: {
      start: [0, 0.02],
      segs: [
        { t: 'C', p: [[0.22, -0.07], [0.56, -0.06], [0.73, 0.1]] },                  // кромка под передним крылом
        { t: 'Q', p: [[0.83, 0.18], [0.79, 0.27]], fringe: true },                   // фестоны
        { t: 'Q', p: [[0.83, 0.35], [0.74, 0.39]], fringe: true },
        { t: 'Q', p: [[0.75, 0.47], [0.66, 0.5]], fringe: true },
        { t: 'C', p: [[0.665, 0.6], [0.66, 0.72], [0.672, 0.83]], fringe: true },     // хвостик парусника
        { t: 'C', p: [[0.69, 0.93], [0.65, 1.0], [0.615, 0.985]], fringe: true },     // его «ложечка»
        { t: 'C', p: [[0.575, 0.965], [0.59, 0.88], [0.598, 0.8]], fringe: true },
        { t: 'C', p: [[0.6, 0.7], [0.585, 0.62], [0.578, 0.55]], fringe: true },
        { t: 'Q', p: [[0.5, 0.585], [0.43, 0.52]], fringe: true },
        { t: 'C', p: [[0.3, 0.47], [0.09, 0.33], [0.02, 0.12]] },                    // внутренний край
      ],
    },
  };

  const cubicAt = (p0, p1, p2, p3, t) => {
    const v = 1 - t;
    return [0, 1].map((i) => v * v * v * p0[i] + 3 * v * v * t * p1[i] + 3 * v * t * t * p2[i] + t * t * t * p3[i]);
  };
  const quadAt = (p0, p1, p2, t) => { const v = 1 - t; return [0, 1].map((i) => v * v * p0[i] + 2 * v * t * p1[i] + t * t * p2[i]); };

  function addSeg(p, s) {
    if (s.t === 'C') p.bezierCurveTo(s.p[0][0], s.p[0][1], s.p[1][0], s.p[1][1], s.p[2][0], s.p[2][1]);
    else p.quadraticCurveTo(s.p[0][0], s.p[0][1], s.p[1][0], s.p[1][1]);
  }
  function outlinePath(o) {
    const p = new Path2D();
    p.moveTo(o.start[0], o.start[1]);
    for (const s of o.segs) addSeg(p, s);
    p.closePath();
    return p;
  }
  // только внешний (бахромчатый) край — от него считается ширина бархатной каймы
  function marginPath(o) {
    const p = new Path2D();
    let cur = o.start, open = false;
    for (const s of o.segs) {
      if (s.fringe) { if (!open) p.moveTo(cur[0], cur[1]); addSeg(p, s); open = true; } else open = false;
      cur = s.p[s.p.length - 1];
    }
    return p;
  }
  function firstSegPath(o) { const p = new Path2D(); p.moveTo(o.start[0], o.start[1]); addSeg(p, o.segs[0]); return p; }

  // Точки вдоль бахромчатого края с внешней нормалью (обход по часовой: нормаль = (ty, −tx))
  function rimPoints(o, step) {
    const pts = [];
    let cur = o.start;
    for (const s of o.segs) {
      const P = [cur, ...s.p];
      const f = s.t === 'C' ? (t) => cubicAt(P[0], P[1], P[2], P[3], t) : (t) => quadAt(P[0], P[1], P[2], t);
      if (s.fringe) {
        let len = 0, prev = f(0);
        for (let i = 1; i <= 24; i++) { const q = f(i / 24); len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
        const n = Math.max(2, Math.ceil(len / step));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n, q = f(t), a = f(Math.max(0, t - 0.01)), b = f(Math.min(1, t + 0.01));
          const tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1;
          pts.push({ x: q[0], y: q[1], nx: ty / L, ny: -tx / L });
        }
      }
      cur = s.p[s.p.length - 1];
    }
    return pts;
  }

  // ── Крылья: жилкование парусника и параметры «шейдера» ─────────────────────────────────
  // Дискальная ячейка в середине; от её края радиальные жилки к кромке (одна уходит в хвостик).
  // Жилка: [начало, контрольная, конец] или [начало, к1, к2, конец]
  const WINGS = {
    fore: {
      key: 'fore', outline: OUTLINES.fore, box: [-0.02, -0.73, 1.07, 0.08], rootY: 0, len: 1.05, strips: 34,
      cell: [[0.04, -0.04], [0.2, -0.22], [0.47, -0.37], [0.56, -0.24], [0.24, -0.05]],
      veins: [
        [[0.03, -0.05], [0.17, -0.31], [0.47, -0.535]],        // Sc
        [[0.3, -0.276], [0.44, -0.44], [0.625, -0.62]],        // R1
        [[0.4, -0.331], [0.57, -0.51], [0.775, -0.675]],       // R2
        [[0.47, -0.37], [0.7, -0.575], [0.935, -0.71]],        // R3
        [[0.488, -0.344], [0.77, -0.53], [1.05, -0.655]],      // R4
        [[0.51, -0.312], [0.79, -0.44], [1.04, -0.53]],        // R5
        [[0.528, -0.286], [0.78, -0.35], [1.01, -0.42]],       // M1
        [[0.546, -0.26], [0.77, -0.285], [0.975, -0.32]],      // M2
        [[0.56, -0.24], [0.76, -0.225], [0.945, -0.235]],      // M3
        [[0.4, -0.145], [0.66, -0.165], [0.91, -0.17]],        // Cu1
        [[0.27, -0.068], [0.52, -0.085], [0.78, -0.075]],      // Cu2
        [[0.03, 0], [0.3, -0.01], [0.62, -0.045]],             // 2A
      ],
      band: 0.22, arch: 0.045, costa: 0.026, r0: 0.11, r1: 0.31, heart: [0.52, -0.3, 0.09],
      lunD: 0.066, lunBow: 0.022, lunW: 0.013, lunGold: 0, dotD: 0.03, lime: 1, limeSheen: 0.5, tq: 0.22,
      hairDir: -0.6, hairSpread: 0.62, seed: 0, seedPost: 911,
    },
    hind: {
      key: 'hind', outline: OUTLINES.hind, box: [-0.02, -0.08, 0.86, 1.01], rootY: 0.02, len: 0.8, strips: 30,
      cell: [[0.04, 0.04], [0.3, 0.03], [0.42, 0.12], [0.37, 0.26], [0.12, 0.17]],
      veins: [
        [[0.03, 0.02], [0.3, -0.035], [0.615, 0.015]],         // Sc+R1 вдоль кромки
        [[0.3, 0.03], [0.55, 0.04], [0.735, 0.1]],             // Rs
        [[0.36, 0.075], [0.6, 0.15], [0.795, 0.27]],           // M1
        [[0.42, 0.12], [0.6, 0.25], [0.745, 0.39]],            // M2
        [[0.4, 0.176], [0.55, 0.33], [0.665, 0.5]],            // M3
        [[0.37, 0.26], [0.52, 0.36], [0.62, 0.46], [0.628, 0.95]], // Cu1 — в хвостик
        [[0.3, 0.235], [0.42, 0.38], [0.45, 0.53]],            // Cu2
        [[0.03, 0.06], [0.2, 0.3], [0.37, 0.5]],               // 2A
        [[0.02, 0.08], [0.08, 0.22], [0.18, 0.38]],            // 3A
      ],
      band: 0.19, arch: 0.04, costa: 0.02, r0: 0.09, r1: 0.27, heart: [0.36, 0.2, 0.07],
      lunD: 0.058, lunBow: 0.018, lunW: 0.012, lunGold: 0.85, dotD: 0.026, lime: 0, limeSheen: 0.25, tq: 0.45,
      hairDir: 0.62, hairSpread: 0.72, seed: 11.3, seedPost: 1717,
    },
  };

  function veinPath(def) {
    const p = new Path2D();
    p.moveTo(def.cell[0][0], def.cell[0][1]);
    for (const q of def.cell.slice(1)) p.lineTo(q[0], q[1]);
    p.closePath();
    for (const v of def.veins) {
      p.moveTo(v[0][0], v[0][1]);
      if (v.length === 4) p.bezierCurveTo(v[1][0], v[1][1], v[2][0], v[2][1], v[3][0], v[3][1]);
      else p.quadraticCurveTo(v[1][0], v[1][1], v[2][0], v[2][1]);
    }
    return p;
  }

  function canvasFor(def, pad, scale = RES, read = false) {
    const [x0, y0, x1, y1] = def.box;
    const c = document.createElement('canvas');
    c.width = Math.ceil((x1 - x0 + pad * 2) * scale);
    c.height = Math.ceil((y1 - y0 + pad * 2) * scale);
    const g = c.getContext('2d', read ? { willReadFrequently: true } : undefined);
    const ox = (pad - x0) * scale, oy = (pad - y0) * scale;
    g.setTransform(scale, 0, 0, scale, ox, oy);
    return { c, g, ox, oy, res: scale };
  }
  function canvasBox(x0, y0, x1, y1) {
    const c = document.createElement('canvas');
    c.width = Math.ceil((x1 - x0) * RES);
    c.height = Math.ceil((y1 - y0) * RES);
    const g = c.getContext('2d');
    const ox = -x0 * RES, oy = -y0 * RES;
    g.setTransform(RES, 0, 0, RES, ox, oy);
    return { c, g, ox, oy, res: RES };
  }

  // ── Поля расстояний (Felzenszwalb–Huttenlocher) ──────────────────────────────────────
  function edt1d(f, n, d, v, z) {
    let k = 0;
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const dq = q - v[k];
      d[q] = dq * dq + f[v[k]];
    }
  }
  // Максимум по окну 2r+1 за O(n) (ван Херк — Гил — Верман): полуширина ячейки вокруг точки
  function maxLine(a, n, r, g, h, out) {
    const k = 2 * r + 1;
    for (let s = 0; s < n; s += k) {
      const e = Math.min(n, s + k);
      g[s] = a[s];
      for (let i = s + 1; i < e; i++) g[i] = g[i - 1] > a[i] ? g[i - 1] : a[i];
      h[e - 1] = a[e - 1];
      for (let i = e - 2; i >= s; i--) h[i] = h[i + 1] > a[i] ? h[i + 1] : a[i];
    }
    for (let i = 0; i < n; i++) {
      const p = h[i - r < 0 ? 0 : i - r], q = g[i + r >= n ? n - 1 : i + r];
      out[i] = p > q ? p : q;
    }
  }
  function maxFilter(src, W, H, r) {
    const m = Math.max(W, H), a = new Float32Array(m), g = new Float32Array(m), h = new Float32Array(m), o = new Float32Array(m);
    const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const off = y * W;
      for (let x = 0; x < W; x++) a[x] = src[off + x];
      maxLine(a, W, r, g, h, o);
      for (let x = 0; x < W; x++) tmp[off + x] = o[x];
    }
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) a[y] = tmp[y * W + x];
      maxLine(a, H, r, g, h, o);
      for (let y = 0; y < H; y++) out[y * W + x] = o[y];
    }
    return out;
  }

  function edt(seed, W, H) {
    const N = W * H, g = new Float64Array(N);
    for (let i = 0; i < N; i++) g[i] = seed[i] ? 0 : 1e20;
    const m = Math.max(W, H), f = new Float64Array(m), d = new Float64Array(m), z = new Float64Array(m + 1), v = new Int32Array(m);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) f[y] = g[y * W + x];
      edt1d(f, H, d, v, z);
      for (let y = 0; y < H; y++) g[y * W + x] = d[y];
    }
    const out = new Float32Array(N);
    for (let y = 0; y < H; y++) {
      const o = y * W;
      for (let x = 0; x < W; x++) f[x] = g[o + x];
      edt1d(f, W, d, v, z);
      for (let x = 0; x < W; x++) out[o + x] = Math.sqrt(d[x]);
    }
    return out;
  }

  // Маски крыла: покрытие (со сглаженным краем), затравки для полей, средняя линия хорды по столбцам
  function raster(def) {
    const { c, g, ox, oy } = canvasFor(def, PAD, RES, true);
    const W = c.width, H = c.height, N = W * H;
    const read = () => g.getImageData(0, 0, W, H).data;
    g.fillStyle = '#fff';
    g.fill(def._path);
    const d0 = read(), cov = new Float32Array(N);
    for (let i = 0; i < N; i++) cov[i] = d0[i * 4 + 3] / 255;
    const seeds = (path) => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
      g.setTransform(RES, 0, 0, RES, ox, oy);
      g.lineWidth = 1.1 / RES; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
      g.stroke(path);
      const dd = read(), s = new Uint8Array(N);
      for (let i = 0; i < N; i++) s[i] = dd[i * 4 + 3] > 80 ? 1 : 0;
      return s;
    };
    // средняя линия: по ней полосы крыла стыкуются точно при перспективе
    const yc = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      let sw = 0, sy = 0;
      for (let y = 0; y < H; y++) { const cv = cov[y * W + x]; if (cv > 0) { sw += cv; sy += cv * y; } }
      yc[x] = sw > 0.5 ? (sy / sw - oy) / RES : NaN;
    }
    let first = 0;
    while (first < W && Number.isNaN(yc[first])) first++;
    for (let x = 0; x < W; x++) if (Number.isNaN(yc[x])) yc[x] = x < first ? yc[first] : yc[x - 1];
    const sm = new Float32Array(W), K = 10;
    for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let j = Math.max(0, x - K); j <= Math.min(W - 1, x + K); j++) { s += yc[j]; n++; }
      sm[x] = s / n;
    }
    return {
      W, H, ox, oy, cov, sV: seeds(def._veins), sO: seeds(def._margin), sA: seeds(def._path),
      yc: { arr: sm, x0: (0.5 - ox) / RES, step: 1 / RES },
    };
  }

  const ycAt = (Y, x) => Y.arr[clamp(Math.round((x - Y.x0) / Y.step), 0, Y.arr.length - 1)];

  function allocImages(S) {
    S.baseImg = new ImageData(S.W, S.H);
    S.coolImg = new ImageData(S.W, S.H);
    S.warmImg = new ImageData(S.W, S.H);
    S.haloImg = new ImageData(S.W, S.H);
  }

  // ── «Шейдер» крыла: строки [y0, y1) ─────────────────────────────────────────────────
  function shadeRows(S, def, y0, y1) {
    const { W, ox, oy, cov, dV, dO, dA, mV } = S;
    const base = S.baseImg.data, cool = S.coolImg.data, warm = S.warmImg.data, halo = S.haloImg.data;
    const inv = 1 / RES, gx = def.heart[0], gy = def.heart[1], gr2 = def.heart[2];
    for (let py = y0; py < y1; py++) {
      const y = (py + 0.5 - oy) * inv, ry = y - def.rootY;
      for (let px = 0; px < W; px++) {
        const i = py * W + px, c = cov[i];
        if (c <= 0) continue;
        const x = (px + 0.5 - ox) * inv;
        const v = dV[i] * inv, o = dO[i] * inv, e = dA[i] * inv;
        const r = Math.sqrt(x * x + ry * ry);
        // шум: крупные пятна цвета, средние, штрихи чешуек по направлению роста, ряды чешуек
        const n1 = fbm(x * 4.6 + def.seed, y * 4.6);
        const n2 = vnoise(x * 21 + 3.1, y * 21 - 7.7);
        const st = vnoise(Math.atan2(ry, x) * 230, r * 38);
        const row = (r * 170 + n2 * 1.3) % 1;
        const tex = 0.8 + 0.2 * st - (row < 0.2 ? 0.16 * (1 - row * 5) : 0);

        // окна: кайма шире у жилок и уже в центре ячеек — граница света идёт арками
        const open = sstep(0.004, 0.055, v);
        const band = def.band - def.arch * open + 0.016 * (n2 - 0.5);
        const edgeIn = sstep(def.costa, def.costa + 0.035, e);
        const rootIn = sstep(def.r0, def.r1, r);
        const win = sstep(band - 0.026, band + 0.034, o) * edgeIn * rootIn;
        // свет ячейки нормирован её полушириной: узкие и широкие ячейки светятся одинаково к середине,
        // у жилок мембрана гаснет мягко
        const cellHalf = Math.max(mV[i] * inv, 0.014);
        const cellL = 0.52 + 0.48 * Math.pow(sstep(0, 0.72 * cellHalf, v), 0.9);
        const hx = x - gx, hy = y - gy;
        const L = clamp(cellL * (0.7 + 0.3 * Math.exp(-(hx * hx + hy * hy) / gr2)) * (0.86 + 0.24 * n1), 0, 1);

        // свет мембраны: глубокий изумруд → изумруд → мятный нефрит → почти белая мята в сердце ячейки
        let wr, wg, wb;
        if (L < 0.35) { const t = L / 0.35; wr = 5 + 9 * t; wg = 56 + 70 * t; wb = 40 + 44 * t; }
        else if (L < 0.62) { const t = (L - 0.35) / 0.27; wr = 14 + 24 * t; wg = 126 + 68 * t; wb = 84 + 42 * t; }
        else if (L < 0.86) { const t = (L - 0.62) / 0.24; wr = 38 + 76 * t; wg = 194 + 46 * t; wb = 126 + 58 * t; }
        else { const t = (L - 0.86) / 0.14; wr = 114 + 80 * t; wg = 240 + 15 * t; wb = 184 + 40 * t; }
        const tq = clamp(def.tq + (n1 - 0.5) * 0.8 + 0.25 * (n2 - 0.5), 0, 1) * 0.24;     // бирюза пятнами
        wr *= 1 - 0.5 * tq; wg *= 1 - 0.05 * tq; wb = lerp(wb, Math.min(255, wb * 1.3 + 18), tq);
        if (def.lime) {                                                                   // салат к вершине
          const lx = x - 0.86, ly = y + 0.56, lm = Math.exp(-(lx * lx + ly * ly) / 0.03) * 0.5 * L;
          wr = lerp(wr, wr * 1.5 + 40, lm); wb = lerp(wb, wb * 0.7, lm);
        }
        const halfW = 0.0068 - 0.004 * clamp(r / 0.95, 0, 1);
        const ao = (0.66 + 0.34 * sstep(halfW, halfW + 0.016, v)) * (0.9 + 0.1 * tex);    // ячейки «вспухают» между жилками
        wr *= ao; wg *= ao; wb *= ao;

        // бархат каймы: почти чёрный изумруд с чешуйчатой фактурой; окна подсвечивают его изнутри
        const vel = (0.6 + 0.4 * tex) * (0.85 + 0.3 * n2);
        let vr = 2 + 5 * vel, vg = 10 + 15 * vel, vb = 7 + 10 * vel;
        const bleed = (1 - win) * Math.exp(-Math.max(0, band - o) / 0.028) * edgeIn * rootIn;
        vr += 14 * bleed; vg += 92 * bleed; vb += 62 * bleed;
        const gold = Math.exp(-r / 0.07) * (0.5 + 0.5 * st);                              // тёплое золото у корня
        vr += 64 * gold; vg += 48 * gold; vb += 12 * gold;
        let cr = vr + (wr - vr) * win, cg = vg + (wg - vg) * win, cb = vb + (wb - vb) * win;

        // жилки: тёмное тело и тонкая светлая сердцевина; к краю тоньше
        const vein = 0.94 * (1 - sstep(halfW * 0.55, halfW * 1.45, v));
        const core = 1 - sstep(0, halfW * 0.55, v);
        cr += (lerp(11, 4, win) - cr) * vein; cg += (lerp(50, 34, win) - cg) * vein; cb += (lerp(34, 23, win) - cb) * vein;
        const ck = core * (0.03 + 0.45 * win) * (1 - 0.35 * Math.min(1, r));
        cr += 165 * ck; cg += 240 * ck; cb += 200 * ck;

        // полулуния и капли вдоль внешнего края; у хвостиков — с золотом
        const dd = o - (def.lunD + def.lunBow * open);
        const lun = Math.exp(-(dd * dd) / (def.lunW * def.lunW)) * sstep(0.01, 0.032, v) * (1 - win) * edgeIn;
        const d2 = o - def.dotD;
        const dot = Math.exp(-(d2 * d2) / 0.000036) * sstep(0.026, 0.05, v);
        const lg = def.lunGold * sstep(0.3, 0.55, y);
        const l3 = lun * lun * lun;
        cr += lun * (60 + 135 * lg) + dot * 70 + 55 * l3;
        cg += lun * (215 - 40 * lg) + dot * 170 + 60 * l3;
        cb += lun * (165 - 95 * lg) + dot * 130 + 50 * l3;

        const q = i * 4;
        base[q] = cr; base[q + 1] = cg; base[q + 2] = cb;
        base[q + 3] = 255 * c * (0.975 - 0.15 * win * L * L);                            // окна полупрозрачны
        // холодный отлив: нефрит в окнах, сине-бирюзовый атлас на бархате
        const cs = clamp(win * (0.25 + 0.75 * L) * 0.85 + (1 - win) * 0.07 * (0.35 + 0.65 * st) + lun * 0.7 + dot * 0.35, 0, 1);
        cool[q] = 40 + 80 * win; cool[q + 1] = 200 + 55 * win; cool[q + 2] = 215 - 25 * win; cool[q + 3] = 255 * c * cs;
        // тёплый отлив: золото у корня и на жилках, салат в окнах
        const ws = clamp(core * (0.25 + 0.6 * win) + win * L * L * def.limeSheen + gold * 1.1 + lun * lg * 0.8, 0, 1);
        const gk = clamp((r - 0.1) * 2, 0, 1);
        warm[q] = 255 - 50 * gk; warm[q + 1] = 206 + 49 * gk; warm[q + 2] = 120 + 20 * gk; warm[q + 3] = 255 * c * ws;
        // источник ореола: светят окна
        halo[q] = 70; halo[q + 1] = 255; halo[q + 2] = 170; halo[q + 3] = 255 * c * (0.1 + 0.9 * win * L);
      }
    }
  }

  // ── Дорисовка крыла поверх шейдера ─────────────────────────────────────────────────
  // Бархатный ворс у корня
  function rootHair(g, def) {
    g.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
      const d = Math.pow(R(), 1.6) * 0.2, a = def.hairDir + rr(-1, 1) * def.hairSpread;
      const x = Math.cos(a) * d, y = def.rootY + Math.sin(a) * d;
      const L = rr(0.016, 0.05) * (1.1 - d * 2.5), dir = a + rr(-0.3, 0.3);
      const t = R();
      g.strokeStyle = t < 0.6 ? `rgba(2,${rr(22, 40) | 0},${rr(16, 28) | 0},${rr(0.5, 0.85)})`
        : t < 0.86 ? `rgba(${rr(50, 110) | 0},${rr(170, 230) | 0},${rr(130, 175) | 0},${rr(0.2, 0.45)})`
          : `rgba(245,${rr(196, 226) | 0},${rr(120, 160) | 0},${rr(0.3, 0.55)})`;
      g.lineWidth = rr(0.0014, 0.0028);
      g.beginPath(); g.moveTo(x, y);
      const e = dir + rr(-0.25, 0.25);
      g.quadraticCurveTo(x + Math.cos(dir) * L * 0.5, y + Math.sin(dir) * L * 0.5, x + Math.cos(e) * L, y + Math.sin(e) * L);
      g.stroke();
    }
  }
  // Золотисто-изумрудная звёздная пыльца: густая у корня, редеет и зеленеет к середине крыла
  function goldDust(g, def, n, strong) {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const d = Math.pow(R(), 1.9) * 0.34, a = def.hairDir + rr(-1, 1) * (def.hairSpread + 0.15);
      const x = Math.cos(a) * d, y = def.rootY + Math.sin(a) * d, k = d / 0.34;
      const sz = rr(0.0011, 0.0032) * (1 - 0.5 * k);
      const t = R();
      const col = t < 0.75 - 0.6 * k ? (R() < 0.7 ? '255,212,118' : '255,236,175') : t < 0.95 ? '140,255,200' : '255,170,80';
      g.fillStyle = `rgba(${col},${rr(0.3, 0.85) * (1 - 0.7 * k) * strong})`;
      g.beginPath(); g.arc(x, y, sz, 0, TAU); g.fill();
      if (R() < 0.1) {
        const hr = sz * rr(4, 7), hg = g.createRadialGradient(x, y, 0, x, y, hr);
        hg.addColorStop(0, `rgba(${col},${0.3 * strong})`); hg.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = hg; g.beginPath(); g.arc(x, y, hr, 0, TAU); g.fill();
      }
      if (R() < 0.022) { // микро-звёздочка
        const L = sz * rr(5, 8);
        g.strokeStyle = `rgba(255,240,200,${0.5 * strong})`; g.lineWidth = sz * 0.35;
        g.beginPath(); g.moveTo(x - L, y); g.lineTo(x + L, y); g.moveTo(x, y - L); g.lineTo(x, y + L); g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  // Тёплый золотисто-янтарный штрих по передней кромке
  function costaGold(g, def, a) {
    const gr = g.createLinearGradient(0, 0, 0.95, -0.7);
    gr.addColorStop(0, `rgba(255,214,120,${a})`); gr.addColorStop(0.45, `rgba(240,190,95,${a * 0.55})`); gr.addColorStop(1, 'rgba(255,220,140,0)');
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = gr; g.lineWidth = 0.014; g.stroke(def._costa);
    g.lineWidth = 0.004; g.stroke(def._costa);
    g.globalCompositeOperation = 'source-over';
  }
  // Янтарь на ложечках хвостиков
  function tailGold(g, a) {
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(0.628, 0.935, 0, 0.628, 0.935, 0.085);
    gr.addColorStop(0, `rgba(255,200,105,${a})`); gr.addColorStop(0.45, `rgba(240,160,70,${a * 0.4})`); gr.addColorStop(1, 'rgba(240,160,70,0)');
    g.fillStyle = gr; g.fillRect(0.5, 0.8, 0.26, 0.26);
    g.globalCompositeOperation = 'source-over';
  }
  // Глазок у анального угла: нефритовый свет в золотом кольце, тёмный зрачок
  function eyespot(g) {
    const x = 0.47, y = 0.468, r = 0.026;
    g.fillStyle = 'rgba(1,14,9,.85)'; g.beginPath(); g.arc(x, y, r * 1.15, 0, TAU); g.fill();
    g.globalCompositeOperation = 'lighter';
    const jg = g.createRadialGradient(x - 0.004, y - 0.004, 0, x, y, r);
    jg.addColorStop(0, 'rgba(170,255,225,.9)'); jg.addColorStop(0.45, 'rgba(60,220,180,.55)'); jg.addColorStop(1, 'rgba(20,120,100,0)');
    g.fillStyle = jg; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,196,100,.55)'; g.lineWidth = 0.0055; g.beginPath(); g.arc(x, y, r * 0.98, 0, TAU); g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(2,20,13,.9)'; g.beginPath(); g.arc(x + 0.002, y + 0.003, r * 0.32, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x - 0.006, y - 0.007, r * 0.12, 0, TAU); g.fill();
  }
  // Внутреннее свечение кромки — светящаяся нефритово-бирюзовая окантовка изнутри
  function innerRim(g, def) {
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(40,200,170,.13)'; g.lineWidth = 0.024; g.stroke(def._path);
    g.strokeStyle = 'rgba(130,255,215,.22)'; g.lineWidth = 0.008; g.stroke(def._path);
    g.globalCompositeOperation = 'source-over';
  }
  function outlineGlow(g, def) {
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(100,250,200,.62)'; g.lineWidth = 0.005;
    g.shadowBlur = 0.022 * RES; g.shadowColor = 'rgba(40,225,180,.85)';
    g.stroke(def._path);
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(215,255,235,.42)'; g.lineWidth = 0.0018; g.stroke(def._path);
  }
  // Бахрома: тонкие реснички по внешнему краю — тёмные с пучками светлых между жилками
  function fringe(g, rim) {
    g.lineCap = 'round';
    g.lineWidth = 0.0016;
    rim.forEach((q, i) => {
      const L = rr(0.008, 0.017), a = Math.atan2(q.ny, q.nx) + rr(-0.25, 0.25);
      g.strokeStyle = Math.sin(i * 0.42) > 0.35 ? `rgba(190,255,230,${rr(0.25, 0.5)})` : `rgba(4,34,22,${rr(0.45, 0.7)})`;
      g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x + Math.cos(a) * L, q.y + Math.sin(a) * L); g.stroke();
    });
  }

  function layerFrom(S, img) {
    const c = document.createElement('canvas');
    c.width = S.W; c.height = S.H;
    const g = c.getContext('2d');
    g.putImageData(img, 0, 0);
    g.setTransform(RES, 0, 0, RES, S.ox, S.oy);
    return { c, g, ox: S.ox, oy: S.oy, res: RES };
  }
  // уменьшенная вдвое копия слоя (для мелкого экрана: без мерцания жилок)
  function half(L) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(L.c.width / 2); c.height = Math.ceil(L.c.height / 2);
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(L.c, 0, 0, L.c.width / 2, L.c.height / 2);
    return { c, ox: L.ox / 2, oy: L.oy / 2, res: L.res / 2 };
  }
  // Размытый силуэт (ореол, тень): приём со смещённой тенью — работает и без ctx.filter
  function blurred(def, src, pad, scale, layers) {
    const L = canvasFor(def, pad, scale);
    const g = L.g, far = 30000, k = scale / src.res;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const [color, blur] of layers) {
      g.shadowColor = color; g.shadowBlur = blur; g.shadowOffsetX = far;
      g.drawImage(src.c, L.ox - src.ox * k - far, L.oy - src.oy * k, src.c.width * k, src.c.height * k);
    }
    return { c: L.c, ox: L.ox, oy: L.oy, res: scale };
  }

  function finalizeWing(S, def) {
    const base = layerFrom(S, S.baseImg), cool = layerFrom(S, S.coolImg), warm = layerFrom(S, S.warmImg), haloSrc = layerFrom(S, S.haloImg);
    R = mulberry32(def.seedPost);
    let g = base.g;
    g.save(); g.clip(def._path);
    rootHair(g, def);
    goldDust(g, def, 1600, 1);
    if (def.key === 'fore') costaGold(g, def, 0.5); else { tailGold(g, 0.75); eyespot(g); }
    innerRim(g, def);
    g.restore();
    outlineGlow(g, def);
    fringe(g, def._rim);
    // холодный отлив: вспышка окантовки
    g = cool.g;
    g.save(); g.clip(def._path);
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(100,255,215,.4)'; g.lineWidth = 0.02; g.stroke(def._path);
    g.restore();
    // тёплый отлив: золото кромки, хвостиков и пыльцы
    g = warm.g;
    g.save(); g.clip(def._path);
    if (def.key === 'fore') costaGold(g, def, 0.95); else tailGold(g, 1);
    goldDust(g, def, 500, 0.85);
    g.restore();
    // тень (тот же силуэт, чёрный): освещение полосы = «смесь» крыла и тени
    const shade = { c: document.createElement('canvas'), ox: S.ox, oy: S.oy, res: RES };
    shade.c.width = S.W; shade.c.height = S.H;
    const sg = shade.c.getContext('2d');
    sg.drawImage(base.c, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = '#000805';
    sg.fillRect(0, 0, S.W, S.H);
    const strip = (L) => ({ c: L.c, ox: L.ox, oy: L.oy, res: L.res });
    const out = {
      key: def.key, rootY: def.rootY, len: def.len, strips: def.strips, rim: def._rim, yc: S.yc,
      base: [strip(base)], cool: [strip(cool)], warm: [strip(warm)], shade: [shade],
      halo: blurred(def, haloSrc, HALO_PAD, RES / 2, [['rgba(70,255,165,.9)', 0.13 * RES / 2], ['rgba(140,255,205,.75)', 0.035 * RES / 2]]),
      shadow: def.key === 'fore' ? blurred(def, base, 0.2, RES / 2, [['rgba(0,10,6,.95)', 0.05 * RES / 2]]) : null,
    };
    for (const k of ['base', 'cool', 'warm', 'shade']) out[k].push(half(out[k][0]));
    return out;
  }

  // ── Тело ─────────────────────────────────────────────────────────────────────────────
  // Грудь: бархат с ворсом, зачёсанным назад и наружу, плечевые крышечки, воротничок, внутренний свет
  function paintThorax() {
    R = mulberry32(3301);
    const { c, g, ox, oy } = canvasBox(-0.16, -0.15, 0.16, 0.2);
    g.lineCap = 'round';
    g.shadowBlur = 0.03 * RES; g.shadowColor = 'rgba(40,200,130,.55)';
    const th = g.createRadialGradient(-0.02, -0.01, 0, 0, 0.02, 0.12);
    th.addColorStop(0, '#2b8a62'); th.addColorStop(0.35, '#0e4f36'); th.addColorStop(0.75, '#052a1c'); th.addColorStop(1, '#021710');
    g.fillStyle = th;
    g.beginPath(); g.ellipse(0, 0.02, 0.07, 0.108, 0, 0, TAU); g.fill();
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'lighter';
    const inner = g.createRadialGradient(0, 0.03, 0, 0, 0.03, 0.075);
    inner.addColorStop(0, 'rgba(90,255,170,.3)'); inner.addColorStop(1, 'rgba(20,120,80,0)');
    g.fillStyle = inner; g.beginPath(); g.ellipse(0, 0.03, 0.06, 0.09, 0, 0, TAU); g.fill();
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 1300; i++) {
      const a = rr(0, TAU), d = Math.sqrt(R()) * 1.02;
      const px = Math.cos(a) * d * 0.07, py = 0.02 + Math.sin(a) * d * 0.108;
      const dir = Math.atan2(0.9 + Math.sin(a) * 0.3, Math.cos(a) * 1.1) + rr(-0.45, 0.45);
      const L = rr(0.01, 0.026) * (0.6 + 0.6 * d), t = R();
      g.strokeStyle = t < 0.62 ? `rgba(2,${rr(26, 44) | 0},${rr(18, 30) | 0},${rr(0.45, 0.85)})`
        : t < 0.9 ? `rgba(${rr(60, 120) | 0},${rr(200, 245) | 0},${rr(150, 190) | 0},${rr(0.18, 0.42)})`
          : `rgba(240,${rr(195, 225) | 0},${rr(110, 150) | 0},${rr(0.25, 0.5)})`;
      g.lineWidth = rr(0.0012, 0.0026);
      const e = dir + rr(-0.2, 0.2);
      g.beginPath(); g.moveTo(px, py);
      g.quadraticCurveTo(px + Math.cos(dir) * L * 0.5 + rr(-0.003, 0.003), py + Math.sin(dir) * L * 0.5, px + Math.cos(e) * L, py + Math.sin(e) * L);
      g.stroke();
    }
    for (const sd of [-1, 1]) { // плечевые крышечки у основания крыльев
      const tx = sd * 0.058, ty = -0.03;
      const tg = g.createRadialGradient(tx - sd * 0.008, ty - 0.006, 0, tx, ty, 0.034);
      tg.addColorStop(0, 'rgba(120,235,180,.75)'); tg.addColorStop(0.45, 'rgba(18,96,64,.85)'); tg.addColorStop(1, 'rgba(3,30,20,0)');
      g.fillStyle = tg;
      g.beginPath(); g.ellipse(tx, ty, 0.034, 0.02, sd * 0.6, 0, TAU); g.fill();
      for (let i = 0; i < 70; i++) {
        const a = sd > 0 ? rr(-0.5, 0.9) : Math.PI - rr(-0.5, 0.9);
        const px = tx + rr(-0.014, 0.014), py = ty + rr(-0.008, 0.008), L = rr(0.012, 0.03);
        g.strokeStyle = R() < 0.35 ? `rgba(245,214,140,${rr(0.3, 0.6)})` : `rgba(110,230,175,${rr(0.2, 0.45)})`;
        g.lineWidth = rr(0.0012, 0.002);
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); g.stroke();
      }
    }
    for (let i = 0; i < 150; i++) { // воротничок у головы
      const a = rr(Math.PI * 1.08, Math.PI * 1.92), px = Math.cos(a) * 0.05, py = -0.075 + Math.sin(a) * 0.022;
      const L = rr(0.008, 0.02);
      g.strokeStyle = R() < 0.4 ? `rgba(250,220,150,${rr(0.3, 0.6)})` : `rgba(90,225,165,${rr(0.25, 0.5)})`;
      g.lineWidth = rr(0.0012, 0.002);
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(220,255,230,.12)';                         // блик спинки
    g.beginPath(); g.ellipse(-0.02, -0.008, 0.02, 0.055, -0.15, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(140,255,210,.32)'; g.lineWidth = 0.004;  // контровой свет
    g.beginPath(); g.ellipse(0, 0.02, 0.068, 0.105, 0, 2.3, 3.9); g.stroke();
    return { c, ox, oy, res: RES };
  }

  // Голова: пушок, щупики, хоботок-спираль, большие фасеточные глаза с бликом и контровым светом
  function paintHead() {
    R = mulberry32(5150);
    const { c, g, ox, oy } = canvasBox(-0.1, -0.22, 0.1, -0.07);
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(214,170,90,.85)'; g.lineWidth = 0.0024;  // хоботок свёрнут спиралью
    g.beginPath();
    for (let k = 0; k <= 60; k++) {
      const a = (k / 60) * TAU * 2.2, rad = 0.0015 + (k / 60) * 0.0105;
      const x = Math.cos(a) * rad, y = -0.168 + Math.sin(a) * rad * 0.8;
      if (k) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
    const hd = g.createRadialGradient(-0.012, -0.136, 0, 0, -0.124, 0.05);
    hd.addColorStop(0, '#1f7a55'); hd.addColorStop(0.55, '#08402b'); hd.addColorStop(1, '#021710');
    g.fillStyle = hd; g.beginPath(); g.ellipse(0, -0.124, 0.047, 0.038, 0, 0, TAU); g.fill();
    for (let i = 0; i < 300; i++) {
      const a = rr(0, TAU), d = Math.sqrt(R());
      const px = Math.cos(a) * d * 0.045, py = -0.124 + Math.sin(a) * d * 0.036, L = rr(0.005, 0.013);
      g.strokeStyle = R() < 0.6 ? `rgba(3,34,22,${rr(0.4, 0.8)})` : `rgba(${rr(80, 150) | 0},${rr(210, 250) | 0},${rr(160, 200) | 0},${rr(0.15, 0.4)})`;
      g.lineWidth = rr(0.001, 0.002);
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L); g.stroke();
    }
    for (const sd of [-1, 1]) { // щупики
      const pg = g.createLinearGradient(0, -0.145, 0, -0.19);
      pg.addColorStop(0, 'rgba(20,90,60,.95)'); pg.addColorStop(1, 'rgba(150,240,190,.9)');
      g.fillStyle = pg;
      g.beginPath(); g.ellipse(sd * 0.011, -0.165, 0.0075, 0.023, sd * -0.14, 0, TAU); g.fill();
      for (let i = 0; i < 26; i++) {
        const py = rr(-0.185, -0.148), px = sd * (0.011 + rr(-0.005, 0.005)), L = rr(0.006, 0.012);
        g.strokeStyle = R() < 0.3 ? `rgba(250,220,150,${rr(0.3, 0.6)})` : `rgba(140,240,190,${rr(0.25, 0.5)})`;
        g.lineWidth = 0.0012;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + sd * rr(0.002, 0.006), py - L); g.stroke();
      }
    }
    for (const sd of [-1, 1]) { // фасеточные глаза
      const ex = sd * 0.035, ey = -0.128, er = 0.0245;
      const eg = g.createRadialGradient(ex - sd * 0.006, ey - 0.007, 0, ex, ey, er);
      eg.addColorStop(0, '#5fe8a8'); eg.addColorStop(0.3, '#16784f'); eg.addColorStop(0.72, '#06301f'); eg.addColorStop(1, '#020f09');
      g.fillStyle = eg; g.beginPath(); g.arc(ex, ey, er, 0, TAU); g.fill();
      g.save();
      g.beginPath(); g.arc(ex, ey, er * 0.98, 0, TAU); g.clip();
      g.globalCompositeOperation = 'lighter';
      const stp = 0.0036;
      for (let row = -8; row <= 8; row++) {
        for (let col = -8; col <= 8; col++) {
          const fx = ex + (col + (row & 1) * 0.5) * stp, fy = ey + row * stp * 0.866;
          const dx = fx - ex, dy = fy - ey;
          if (dx * dx + dy * dy > er * er) continue;
          const sx = fx - (ex - sd * 0.008), sy = fy - (ey - 0.009);
          const sp = Math.exp(-(sx * sx + sy * sy) / 0.00012);
          g.fillStyle = `rgba(120,255,190,${0.05 + 0.06 * (1 - Math.hypot(dx, dy) / er)})`;
          g.beginPath(); g.arc(fx, fy, stp * 0.42, 0, TAU); g.fill();
          g.fillStyle = `rgba(220,255,235,${0.04 + 0.55 * sp})`;
          g.beginPath(); g.arc(fx - stp * 0.12, fy - stp * 0.12, stp * 0.18, 0, TAU); g.fill();
        }
      }
      g.restore();
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.ellipse(ex - sd * 0.008, ey - 0.01, 0.0072, 0.0042, sd * -0.6, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.45)';
      g.beginPath(); g.arc(ex + sd * 0.007, ey + 0.009, 0.0024, 0, TAU); g.fill();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(120,255,200,.6)'; g.lineWidth = 0.0032;
      g.beginPath();
      if (sd > 0) g.arc(ex, ey, er * 0.93, -0.2, 1.5); else g.arc(ex, ey, er * 0.93, Math.PI - 1.5, Math.PI + 0.2);
      g.stroke();
      g.globalCompositeOperation = 'source-over';
    }
    return { c, ox, oy, res: RES };
  }

  // Брюшко: восемь полупрозрачных сегментов с мятно-изумрудным внутренним светом
  const ABD = [[0.04, 0.065], [0.045, 0.072], [0.047, 0.074], [0.046, 0.072], [0.043, 0.067], [0.038, 0.063], [0.031, 0.056], [0.022, 0.052]]; // [полуширина, длина]
  function paintAbdSeg(i) {
    R = mulberry32(7000 + i);
    const [w, h] = ABD[i], k = i / (ABD.length - 1), ry = h * 0.62;
    const { c, g, ox, oy } = canvasBox(-w - 0.03, -h * 0.78, w + 0.03, h * 0.78);
    g.lineCap = 'round';
    const sg = g.createRadialGradient(-w * 0.3, -ry * 0.25, 0, 0, 0, w * 1.15);
    sg.addColorStop(0, `rgb(${lerp(120, 90, k) | 0},${lerp(240, 225, k) | 0},${lerp(180, 165, k) | 0})`);
    sg.addColorStop(0.22, `rgb(${lerp(34, 22, k) | 0},${lerp(170, 150, k) | 0},${lerp(112, 100, k) | 0})`);
    sg.addColorStop(0.52, `rgb(8,${lerp(88, 76, k) | 0},${lerp(58, 50, k) | 0})`);
    sg.addColorStop(0.82, '#042a1a');
    sg.addColorStop(1, '#020f08');
    g.fillStyle = sg;
    g.beginPath(); g.ellipse(0, 0, w, ry, 0, 0, TAU); g.fill();
    g.globalCompositeOperation = 'lighter';
    const inner = g.createRadialGradient(0, ry * 0.1, 0, 0, ry * 0.1, w * 0.9);
    inner.addColorStop(0, 'rgba(80,255,170,.2)'); inner.addColorStop(1, 'rgba(30,150,100,0)');
    g.fillStyle = inner; g.beginPath(); g.ellipse(0, ry * 0.1, w * 0.9, ry * 0.9, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(160,255,210,.16)'; g.lineWidth = 0.003;
    g.beginPath(); g.moveTo(-w * 0.8, ry * 0.45); g.quadraticCurveTo(0, ry * 0.62, w * 0.8, ry * 0.45); g.stroke();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(1,20,12,.5)'; g.lineWidth = 0.006;           // мягкая перетяжка между сегментами
    g.beginPath(); g.moveTo(-w * 0.95, -ry * 0.62); g.quadraticCurveTo(0, -ry * 0.95, w * 0.95, -ry * 0.62); g.stroke();
    const side = g.createLinearGradient(-w, 0, w, 0);                   // бока темнее: объём цилиндра
    side.addColorStop(0, 'rgba(1,18,11,.55)'); side.addColorStop(0.3, 'rgba(1,18,11,0)');
    side.addColorStop(0.7, 'rgba(1,18,11,0)'); side.addColorStop(1, 'rgba(1,18,11,.6)');
    g.fillStyle = side; g.beginPath(); g.ellipse(0, 0, w, ry, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(2,30,18,.35)'; g.lineWidth = 0.003;          // спинная линия
    g.beginPath(); g.moveTo(0, -ry * 0.8); g.lineTo(0, ry * 0.8); g.stroke();
    for (const sd of [-1, 1]) {                                         // дыхальца
      g.fillStyle = 'rgba(2,24,14,.8)'; g.beginPath(); g.arc(sd * w * 0.8, -0.002, 0.0036, 0, TAU); g.fill();
      g.fillStyle = 'rgba(200,255,230,.8)'; g.beginPath(); g.arc(sd * w * 0.8, -0.002, 0.0019, 0, TAU); g.fill();
    }
    for (let j = 0; j < 16; j++) {                                      // волоски по бокам
      const sd = j % 2 ? 1 : -1, yy = rr(-ry * 0.6, ry * 0.6);
      g.strokeStyle = R() < 0.5 ? `rgba(170,255,210,${rr(0.2, 0.4)})` : `rgba(3,30,20,${rr(0.4, 0.7)})`;
      g.lineWidth = rr(0.0012, 0.002);
      g.beginPath(); g.moveTo(sd * w * 0.9, yy); g.lineTo(sd * (w * 0.9 + rr(0.008, 0.02)), yy + rr(0.002, 0.012)); g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(235,255,240,.2)';                               // блик
    g.beginPath(); g.ellipse(-w * 0.32, -ry * 0.2, w * 0.2, ry * 0.4, 0, 0, TAU); g.fill();
    if (i === ABD.length - 1) {                                         // светящийся кончик
      const tg = g.createRadialGradient(0, ry * 0.6, 0, 0, ry * 0.6, 0.022);
      tg.addColorStop(0, 'rgba(170,255,210,.7)'); tg.addColorStop(1, 'rgba(40,180,120,0)');
      g.fillStyle = tg; g.beginPath(); g.arc(0, ry * 0.6, 0.022, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    return { c, ox, oy, res: RES, len: h };
  }

  // ── Спрайты свечения ─────────────────────────────────────────────────────────────────
  function radialSprite(w, h, rgb, stops) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.scale(1, h / w);
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    for (const [o, a] of stops) gr.addColorStop(o, `rgba(${rgb},${a})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
    return c;
  }
  function multiSprite(size, stops) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }
  // Дымное облако: клубы мягких пятен под круглой маской, затем окраска
  function smokeSprite(size, rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), m = size / 2;
    for (let i = 0; i < 30; i++) {
      const a = rr(0, TAU), d = rr(0, size * 0.28), x = m + Math.cos(a) * d, y = m + Math.sin(a) * d, r = rr(size * 0.08, size * 0.26);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(255,255,255,${rr(0.15, 0.35)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(m, m, 0, m, m, m);
    mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.6, 'rgba(0,0,0,.6)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, size, size);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = `rgb(${rgb})`;
    g.fillRect(0, 0, size, size);
    return c;
  }
  // Звёздочка-блик: тонкие лучи крестом, короче по диагоналям, мягкий ореол
  function starSprite(size, rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), m = size / 2;
    g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(m, m, 0, m, m, m * 0.55);
    halo.addColorStop(0, `rgba(${rgb},.5)`); halo.addColorStop(0.4, `rgba(${rgb},.13)`); halo.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = halo;
    g.fillRect(0, 0, size, size);
    const ray = (ang, len, thick, a) => {
      g.save(); g.translate(m, m); g.rotate(ang);
      const lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, `rgba(${rgb},0)`); lg.addColorStop(0.5, `rgba(240,255,240,${a})`); lg.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = lg;
      g.beginPath(); g.ellipse(0, 0, len, thick, 0, 0, TAU); g.fill();
      g.restore();
    };
    ray(0, m * 0.96, size * 0.012, 0.85);
    ray(Math.PI / 2, m * 0.96, size * 0.012, 0.85);
    ray(Math.PI / 4, m * 0.5, size * 0.008, 0.4);
    ray(-Math.PI / 4, m * 0.5, size * 0.008, 0.4);
    const core = g.createRadialGradient(m, m, 0, m, m, size * 0.06);
    core.addColorStop(0, 'rgba(245,255,245,.9)'); core.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);
    return c;
  }
  // Боке: мягкий диск со светлым ободком, как огонёк не в фокусе
  function bokehSprite(size, rgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), m = size / 2;
    const gr = g.createRadialGradient(m, m, 0, m, m, m);
    gr.addColorStop(0, `rgba(${rgb},.3)`); gr.addColorStop(0.55, `rgba(${rgb},.36)`); gr.addColorStop(0.8, `rgba(${rgb},.55)`);
    gr.addColorStop(0.9, `rgba(${rgb},.22)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, size, size);
    return c;
  }

  const DUST_RGB = ['205,255,225', '215,255,150', '90,240,170', '255,226,150']; // мята, салат, изумруд, золото

  function sprites(A) {
    R = mulberry32(4242);
    A.aura = multiSprite(256, [[0, 'rgba(120,255,180,.42)'], [0.3, 'rgba(40,215,150,.18)'], [1, 'rgba(10,120,80,0)']]);
    A.bodyGlow = radialSprite(64, 160, '80,255,170', [[0, 0.55], [0.35, 0.22], [1, 0]]);
    A.club = radialSprite(64, 40, '225,255,170', [[0, 1], [0.35, 0.7], [0.7, 0.2], [1, 0]]);
    const STAMP = [[0, 1], [0.22, 0.75], [0.5, 0.3], [0.78, 0.08], [1, 0]];
    A.stamp = ['170,255,210', '50,226,150', '22,160,135', '255,222,140'].map((rgb) => radialSprite(64, 64, rgb, STAMP));
    A.smoke = ['80,235,165', '30,170,140'].map((rgb) => [0, 1, 2, 3].map(() => smokeSprite(128, rgb)));
    A.mote = DUST_RGB.map((rgb) => radialSprite(24, 24, rgb, [[0, 1], [0.25, 0.85], [0.55, 0.22], [1, 0]]));
    A.spark = DUST_RGB.map((rgb) => radialSprite(64, 64, rgb, [[0, 0.9], [0.18, 0.55], [0.45, 0.16], [1, 0]]));
    A.bokeh = DUST_RGB.map((rgb) => bokehSprite(96, rgb));
    A.star = [starSprite(96, '170,255,215'), starSprite(96, '255,230,160')];
  }

  // ── Подготовка: по кусочкам в простое, чтобы первый полёт не дёрнулся ─────────────────────
  let art = null, queue = null;
  function buildQueue() {
    const A = {};
    const jobs = [() => {
      for (const d of Object.values(WINGS)) {
        d._path = outlinePath(d.outline);
        d._margin = marginPath(d.outline);
        d._costa = firstSegPath(d.outline);
        d._veins = veinPath(d);
        d._rim = rimPoints(d.outline, 0.0055);
      }
    }];
    for (const def of [WINGS.fore, WINGS.hind]) {
      const S = {};
      jobs.push(() => Object.assign(S, raster(def)));
      jobs.push(() => { S.dV = edt(S.sV, S.W, S.H); S.sV = null; });
      jobs.push(() => { S.mV = maxFilter(S.dV, S.W, S.H, Math.round(0.06 * RES)); });
      jobs.push(() => { S.dO = edt(S.sO, S.W, S.H); S.sO = null; });
      jobs.push(() => { S.dA = edt(S.sA, S.W, S.H); S.sA = null; allocImages(S); });
      const CH = 12;
      for (let k = 0; k < CH; k++) jobs.push(() => shadeRows(S, def, Math.floor((S.H * k) / CH), Math.floor((S.H * (k + 1)) / CH)));
      jobs.push(() => {
        A[def.key] = finalizeWing(S, def);
        for (const k of Object.keys(S)) delete S[k];
      });
    }
    jobs.push(() => { A.thorax = paintThorax(); A.head = paintHead(); });
    jobs.push(() => { A.abd = ABD.map((_, i) => paintAbdSeg(i)); });
    jobs.push(() => { sprites(A); art = A; });
    return jobs;
  }
  function prepare() {
    if (!art) {
      if (!queue) queue = buildQueue();
      while (queue.length) queue.shift()();
    }
    return art;
  }
  function warmUp() {
    if (art || queue) return;
    queue = buildQueue();
    const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
    const step = (deadline) => {
      if (!queue.length) return; // prepare() уже всё доделал
      do { queue.shift()(); } while (queue.length && deadline.timeRemaining() > 8);
      if (queue.length) idle(step, { timeout: 2000 });
    };
    idle(step, { timeout: 2000 });
  }
  const chibiEl = document.getElementById('chibi');
  if (chibiEl && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); warmUp(); }
    }, { rootMargin: '2400px 0px' });
    io.observe(chibiEl);
  }
  // и просто в спокойную минуту после загрузки — чтобы к пятому тычку всё было готово
  const later = () => setTimeout(warmUp, 3000);
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });

  // ── Поза: проекция гибкого крыла ─────────────────────────────────────────────────────
  // Таблица по размаху x: смещение вдоль размаха, масштаб перспективы, угол полосы.
  // Угол полосы = угол корня + изгиб·(x/длина)²: кончик запаздывает за корнем на пружине.
  const TX0 = -0.4, TDX = 0.04, TN = 48;
  const newTable = () => ({ px: new Float32Array(TN), k: new Float32Array(TN), th: new Float32Array(TN), sweep: 0 });
  function fillTable(T, th0, flex, len, sweep) {
    const j0 = Math.round(-TX0 / TDX), c0 = Math.cos(th0), s0 = Math.sin(th0);
    for (let j = 0; j <= j0; j++) {
      const x = TX0 + j * TDX;
      T.px[j] = x * c0; T.k[j] = CAM / (CAM - x * s0); T.th[j] = th0;
    }
    let px = 0, pz = 0;
    for (let j = j0 + 1; j < TN; j++) {
      const u = clamp((TX0 + (j - 0.5) * TDX) / len, 0, 1.3);
      const th = clamp(th0 + flex * u * u, -1.3, 1.52);
      px += TDX * Math.cos(th); pz += TDX * Math.sin(th);
      T.px[j] = px; T.k[j] = CAM / (CAM - pz); T.th[j] = th;
    }
    T.sweep = sweep;
  }
  let SP = 0, SK = 1, STH = 0; // результат sampleT (без лишних объектов в горячем цикле)
  function sampleT(T, x) {
    let f = (x - TX0) / TDX;
    if (f < 0) f = 0; else if (f > TN - 1.0001) f = TN - 1.0001;
    const j = f | 0, u = f - j;
    SP = T.px[j] + (T.px[j + 1] - T.px[j]) * u;
    SK = T.k[j] + (T.k[j + 1] - T.k[j]) * u;
    STH = T.th[j] + (T.th[j + 1] - T.th[j]) * u;
  }
  // Точка крыла (в единицах крыла) → экран
  function wingWorld(s, T, side, wx, wy, out) {
    sampleT(T, wx);
    const lx = side * (HINGE + SP) * SK, ly = (wy + SP * T.sweep) * SK;
    const c = Math.cos(s.rot), sn = Math.sin(s.rot);
    out[0] = s.x + (lx * c - ly * sn) * s.size;
    out[1] = s.y + (lx * sn + ly * c) * s.size;
    return out;
  }

  const LEN = { fore: WINGS.fore.len, hind: WINGS.hind.len };
  const WKEYS = ['fR', 'fL', 'hR', 'hL'];
  function makePose() {
    const set = () => ({ fR: newTable(), fL: newTable(), hR: newTable(), hL: newTable() });
    return { ...set(), mean: set(), ghosts: [set(), set(), set(), set()], ng: 0, w0: 1, gw: [0, 0, 0, 0] };
  }
  const MEAN = { fR: [0.3, 0], fL: [0.3, 0], hR: [0.27, 0], hL: [0.27, 0], sf: 0, sh: 0 }; // средняя поза взмаха
  // ang: { fR: [угол корня, изгиб], …, sf, sh } — текущий кадр; prev — прошлый (для размытия движения)
  function buildPose(P, ang, prev, roll) {
    const put = (D, a, k) => {
      fillTable(D.fR, a.fR[0] + roll, a.fR[1], LEN.fore, a.sf);
      fillTable(D.fL, a.fL[0] - roll, a.fL[1], LEN.fore, a.sf);
      fillTable(D.hR, a.hR[0] + roll, a.hR[1], LEN.hind, a.sh);
      fillTable(D.hL, a.hL[0] - roll, a.hL[1], LEN.hind, a.sh);
    };
    put(P, ang);
    put(P.mean, MEAN);
    P.ng = 0; P.w0 = 1;
    if (!prev) return P;
    let d = 0;
    for (const k of WKEYS) d = Math.max(d, Math.abs(ang[k][0] + ang[k][1] - prev[k][0] - prev[k][1]));
    P.ng = Math.min(3, Math.floor(d / 0.12)); // подкадры: чем быстрее крыло, тем больше
    // веса затухают назад во времени: текущая поза главная, след — мягкий мазок, а не копии
    let sum = 1;
    for (let j = 0; j < P.ng; j++) { P.gw[j] = 1 - (j + 1) / (P.ng + 1.5); sum += P.gw[j]; }
    P.w0 = 1 / sum;
    for (let j = 0; j < P.ng; j++) {
      P.gw[j] /= sum;
      const k = ((j + 1) / P.ng) * 0.5; // доля шага назад во времени (выдержка — полкадра)
      const mix = { sf: lerp(ang.sf, prev.sf, k), sh: lerp(ang.sh, prev.sh, k) };
      for (const w of WKEYS) mix[w] = [lerp(ang[w][0], prev[w][0], k), lerp(ang[w][1], prev[w][1], k)];
      put(P.ghosts[j], mix);
    }
    return P;
  }

  // Свет — в экране сверху-слева и к зрителю; в теле бабочки он поворачивается с курсом
  const LS = [-0.42, -0.55, 0.72];
  function lightFor(rot) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const lx = LS[0] * c + LS[1] * s, ly = -LS[0] * s + LS[1] * c, lz = LS[2];
    const hn = Math.hypot(lx, ly, lz + 1);
    return { lx, lz, hx: lx / hn, hz: (lz + 1) / hn };
  }

  // ── Лапки, брюшко, усики (рисуются вживую) ───────────────────────────────────────────
  const LEGS = [ // тазик, колено, голень, конец лапки; ширины бедра, голени, лапки
    { j: [[0.024, -0.07], [0.086, -0.1], [0.072, -0.162], [0.054, -0.214]], w: [0.0085, 0.0062, 0.0042] },
    { j: [[0.03, -0.004], [0.116, 0.02], [0.106, 0.108], [0.088, 0.176]], w: [0.0092, 0.0068, 0.0044] },
    { j: [[0.028, 0.052], [0.108, 0.088], [0.094, 0.194], [0.07, 0.274]], w: [0.0092, 0.0068, 0.0044] },
  ];
  function drawLegs(g, s) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const side of [-1, 1]) {
      LEGS.forEach((leg, li) => {
        const sw = s.legs * (0.6 + li * 0.25) * side;
        const [cx0, cy0] = leg.j[0];
        const pts = leg.j.map(([x, y], k) => { // колено и лапка отстают от рывков корпуса
          const a = sw * k * 0.35, dx = x - cx0, dy = y - cy0;
          return [side * (cx0 + dx * Math.cos(a) - dy * Math.sin(a)), cy0 + dx * Math.sin(a) + dy * Math.cos(a)];
        });
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 3; k++) { // мягкий отсвет — лапка читается и на тёмном бархате
          g.strokeStyle = 'rgba(70,230,160,.16)'; g.lineWidth = leg.w[k] * 2.6;
          g.beginPath(); g.moveTo(pts[k][0], pts[k][1]); g.lineTo(pts[k + 1][0], pts[k + 1][1]); g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
        for (let k = 0; k < 3; k++) {
          g.strokeStyle = '#03231a'; g.lineWidth = leg.w[k];
          g.beginPath(); g.moveTo(pts[k][0], pts[k][1]); g.lineTo(pts[k + 1][0], pts[k + 1][1]); g.stroke();
        }
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 3; k++) { // блик хитина со стороны света
          g.strokeStyle = 'rgba(160,255,205,.7)'; g.lineWidth = leg.w[k] * 0.34;
          g.beginPath(); g.moveTo(pts[k][0] - 0.0012, pts[k][1] - 0.0012); g.lineTo(pts[k + 1][0] - 0.0012, pts[k + 1][1] - 0.0012); g.stroke();
        }
        g.fillStyle = 'rgba(225,220,150,.5)'; // суставы
        for (let k = 1; k < 3; k++) { g.beginPath(); g.arc(pts[k][0], pts[k][1], leg.w[k] * 0.45, 0, TAU); g.fill(); }
        g.globalCompositeOperation = 'source-over';
        const [ax, ay] = pts[2], [bx, by] = pts[3], tx = bx - ax, ty = by - ay, tl = Math.hypot(tx, ty) || 1;
        g.strokeStyle = 'rgba(1,16,10,.8)'; g.lineWidth = 0.0012;
        for (let k = 1; k < 4; k++) { // членики лапки
          const mx = ax + tx * k / 4, my = ay + ty * k / 4;
          g.beginPath(); g.moveTo(mx - ty / tl * 0.003, my + tx / tl * 0.003); g.lineTo(mx + ty / tl * 0.003, my - tx / tl * 0.003); g.stroke();
        }
        const [qx, qy] = pts[1], ux = ax - qx, uy = ay - qy; // шипики голени
        for (let k = 1; k < 4; k++) {
          const mx = qx + ux * k / 4, my = qy + uy * k / 4;
          g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + side * 0.006, my + 0.004); g.stroke();
        }
        g.strokeStyle = 'rgba(200,230,170,.6)'; g.lineWidth = 0.0011; // коготки
        for (const d of [-1, 1]) {
          g.beginPath(); g.moveTo(bx, by);
          g.quadraticCurveTo(bx + tx / tl * 0.006 + d * ty / tl * 0.003, by + ty / tl * 0.006 - d * tx / tl * 0.003, bx + tx / tl * 0.004 + d * ty / tl * 0.005, by + ty / tl * 0.004 - d * tx / tl * 0.005);
          g.stroke();
        }
      });
    }
  }

  const ABD_POS = ABD.map(() => [0, 0, 0]);
  function drawAbdomen(g, a, s) {
    // цепочка сегментов от шарнира под грудью: каждый чуть довёрнут — брюшко гнётся, как живое
    let x = 0, y = 0.094, ang = Math.PI / 2;
    for (let i = 0; i < ABD.length; i++) {
      ang += s.abdLat * (0.1 + i * 0.035);
      const L = ABD[i][1] * 0.76 * s.abdLen;
      ABD_POS[i][0] = x + Math.cos(ang) * L * 0.5; ABD_POS[i][1] = y + Math.sin(ang) * L * 0.5; ABD_POS[i][2] = ang;
      x += Math.cos(ang) * L; y += Math.sin(ang) * L;
    }
    for (let i = ABD.length - 1; i >= 0; i--) {
      g.save();
      g.translate(ABD_POS[i][0], ABD_POS[i][1]);
      g.rotate(ABD_POS[i][2] - Math.PI / 2);
      drawPart(g, a.abd[i]);
      g.restore();
    }
  }

  const ANT = { base: [0.017, -0.158], c1: [0.032, -0.3], c2: [0.105, -0.47], tip: [0.218, -0.598] };
  const ANT_N = 16;
  const antPts = Array.from({ length: ANT_N + 1 }, () => [0, 0]);
  function drawAntennae(g, a, s) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const bend = side > 0 ? s.antR : s.antL;
      const bx = ANT.base[0] * side, by = ANT.base[1];
      const rot = (p, k) => { // изгиб растёт к концу усика
        const an = bend * k * side, cs = Math.cos(an), sn = Math.sin(an), x = p[0] * side - bx, y = p[1] - by;
        return [bx + x * cs - y * sn, by + x * sn + y * cs];
      };
      const p0 = [bx, by], p1 = rot(ANT.c1, 0.3), p2 = rot(ANT.c2, 0.65), p3 = rot(ANT.tip, 1);
      for (let i = 0; i <= ANT_N; i++) { const q = cubicAt(p0, p1, p2, p3, i / ANT_N); antPts[i][0] = q[0]; antPts[i][1] = q[1]; }
      const path = new Path2D();
      path.moveTo(antPts[0][0], antPts[0][1]);
      for (let i = 1; i <= ANT_N; i++) path.lineTo(antPts[i][0], antPts[i][1]);
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(110,255,190,.14)'; g.lineWidth = 0.018; g.stroke(path);
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < ANT_N; i++) { // тёмный контур, сужается к концу
        g.strokeStyle = 'rgba(4,34,22,.95)'; g.lineWidth = lerp(0.0078, 0.0046, i / ANT_N);
        g.beginPath(); g.moveTo(antPts[i][0], antPts[i][1]); g.lineTo(antPts[i + 1][0], antPts[i + 1][1]); g.stroke();
      }
      for (let i = 0; i < ANT_N; i++) { // светлая сердцевина, к концу теплеет
        const k = i / ANT_N;
        g.strokeStyle = `rgba(${lerp(170, 235, k) | 0},255,${lerp(215, 170, k) | 0},.9)`; g.lineWidth = lerp(0.0034, 0.0022, k);
        g.beginPath(); g.moveTo(antPts[i][0], antPts[i][1]); g.lineTo(antPts[i + 1][0], antPts[i + 1][1]); g.stroke();
      }
      g.fillStyle = 'rgba(6,46,30,.6)'; // кольца члеников
      for (let i = 2; i < ANT_N; i += 1) { g.beginPath(); g.arc(antPts[i][0], antPts[i][1], 0.0024, 0, TAU); g.fill(); }
      // булава по касательной
      const ang = Math.atan2(p3[1] - antPts[ANT_N - 2][1], p3[0] - antPts[ANT_N - 2][0]);
      g.save();
      g.translate(p3[0], p3[1]); g.rotate(ang);
      g.fillStyle = 'rgba(4,34,22,.95)';
      g.beginPath(); g.ellipse(-0.008, 0, 0.022, 0.0078, 0, 0, TAU); g.fill();
      const cg = g.createLinearGradient(-0.03, 0, 0.014, 0);
      cg.addColorStop(0, 'rgba(120,240,170,.9)'); cg.addColorStop(0.6, 'rgba(225,255,160,.95)'); cg.addColorStop(1, 'rgba(255,226,140,.95)');
      g.fillStyle = cg;
      g.beginPath(); g.ellipse(-0.008, 0, 0.019, 0.0056, 0, 0, TAU); g.fill();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.85;
      g.drawImage(a.club, -0.042, -0.022, 0.07, 0.044);
      g.globalAlpha = 1;
      g.restore();
      g.globalCompositeOperation = 'source-over';
    }
  }

  function drawPart(g, part) {
    g.drawImage(part.c, -part.ox / part.res, -part.oy / part.res, part.c.width / part.res, part.c.height / part.res);
  }

  // ── Рендер бабочки: всё в холсте тела (оси бабочки), затем одним поворотом на экран ──────
  function makeRenderer(a) {
    const lc = document.createElement('canvas'), tc = document.createElement('canvas');
    const lx = lc.getContext('2d'), tx = tc.getContext('2d');
    const prep = () => { for (const g of [lx, tx]) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium'; } };
    prep();
    let w = 0, h = 0, cx = 0, cy = 0, U = 0;
    const BB = { x0: 0, y0: 0, x1: 0, y1: 0 };
    const bbReset = () => { BB.x0 = BB.y0 = Infinity; BB.x1 = BB.y1 = -Infinity; };

    // Слой крыла полосами: каждая полоса — своё аффинное отображение (угол, перспектива, наклон),
    // стыки совпадают по средней линии хорды. Полосы ложатся в tc аддитивно — без швов.
    function strips(L, Y, T, side, n, alphaOf, offX = 0, offY = 0) {
      const img = L.c, res = L.res, ox = L.ox, oy = L.oy, Wi = img.width, Hi = img.height;
      const xa = -ox / res, xb = (Wi - ox) / res;
      let pX = 0, pK = 0, pTh = 0, pY = 0, pS = 0, pU = 0, pXu = 0;
      for (let i = 0; i <= n; i++) {
        const u = (Wi * i) / n, x = xa + ((xb - xa) * i) / n;
        sampleT(T, x);
        const X = cx + side * (HINGE + SP + offX) * SK * U;
        const yr = ycAt(Y, x), sh = SP * T.sweep + offY;
        if (i > 0) {
          const al = alphaOf((pTh + STH) * 0.5);
          if (al > 0.012 && Math.abs(X - pX) > 0.02) {
            const kM = (pK + SK) * 0.5;
            const C = pK * (pY + pS) - kM * pY;
            const A = (SK * (yr + sh) - kM * yr - C) / (x - pXu);
            const am = (X - pX) / (u - pU), b = (U * A) / res, d = (U * kM) / res;
            const f = cy + U * (C - (kM * oy) / res - A * (ox / res + pXu));
            tx.globalAlpha = al > 1 ? 1 : al;
            tx.setTransform(am, b, 0, d, pX - pU * am, f);
            tx.drawImage(img, pU, 0, u - pU, Hi, pU, 0, u - pU, Hi);
            const yA = f + b * pU, yB = f + b * u;
            if (pX < BB.x0) BB.x0 = pX; if (X < BB.x0) BB.x0 = X;
            if (pX > BB.x1) BB.x1 = pX; if (X > BB.x1) BB.x1 = X;
            BB.y0 = Math.min(BB.y0, yA, yB); BB.y1 = Math.max(BB.y1, yA + d * Hi, yB + d * Hi);
          }
        }
        pX = X; pK = SK; pTh = STH; pY = yr; pS = sh; pU = u; pXu = x;
      }
    }
    // перенести собранное в tc на холст тела и очистить
    function flush(op, alpha) {
      const x0 = Math.max(0, Math.floor(BB.x0) - 2), y0 = Math.max(0, Math.floor(BB.y0) - 2);
      const x1 = Math.min(w, Math.ceil(BB.x1) + 2), y1 = Math.min(h, Math.ceil(BB.y1) + 2);
      if (x1 <= x0 || y1 <= y0) return;
      lx.setTransform(1, 0, 0, 1, 0, 0);
      lx.globalCompositeOperation = op; lx.globalAlpha = alpha;
      lx.drawImage(tc, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      lx.globalCompositeOperation = 'source-over'; lx.globalAlpha = 1;
      tx.setTransform(1, 0, 0, 1, 0, 0);
      tx.clearRect(x0, y0, x1 - x0, y1 - y0);
    }
    // Крыло: освещённость полосы = смесь слоя крыла и слоя тени (сумма весов = 1, силуэт не «дышит»);
    // подкадры размытия делят вес поровну; поверх — отливы под углом полосы
    function wing(Wd, key, side, P, light, Q) {
      const lvl = U < Wd.base[0].res * 0.58 ? 1 : 0;
      const base = Wd.base[lvl], shade = Wd.shade[lvl], cool = Wd.cool[lvl], warm = Wd.warm[lvl];
      const n = Math.max(14, Math.round(Wd.strips * Q)), ns = Math.max(8, Math.round(n / 3));
      const lit = (th) => clamp(0.35 + 0.8 * (-side * Math.sin(th) * light.lx + Math.cos(th) * light.lz), 0.35, 1);
      bbReset();
      tx.globalCompositeOperation = 'lighter';
      const T = P[key], w0 = P.w0;
      strips(base, Wd.yc, T, side, n, (th) => lit(th) * w0);
      strips(shade, Wd.yc, T, side, n, (th) => (1 - lit(th)) * w0);
      for (let j = 0; j < P.ng; j++) { // подкадры размытия — из мягкой половинной копии
        const G = P.ghosts[j][key], wj = P.gw[j];
        strips(Wd.base[1], Wd.yc, G, side, ns, (th) => lit(th) * wj);
        strips(Wd.shade[1], Wd.yc, G, side, ns, (th) => (1 - lit(th)) * wj);
      }
      strips(cool, Wd.yc, T, side, n, (th) => {
        const nh = Math.max(0, -side * Math.sin(th) * light.hx + Math.cos(th) * light.hz);
        return 0.1 + 0.62 * Math.pow(nh, 18) + 0.26 * irid(th, 0.12, 0.32);
      });
      strips(warm, Wd.yc, T, side, n, (th) => 0.05 + 0.5 * irid(th, 0.98, 0.26));
      flush('source-over', 1);
    }

    return {
      draw(ctx, s, P, dpr, Q) {
        U = s.size * dpr;
        w = Math.ceil(3 * U) + 8; h = Math.ceil(3.3 * U) + 8;
        cx = Math.round(1.5 * U) + 4; cy = Math.round(1.42 * U) + 4;
        if (lc.width < w || lc.height < h) {
          lc.width = tc.width = Math.max(lc.width, w);
          lc.height = tc.height = Math.max(lc.height, h);
          prep();
        }
        for (const g of [lx, tx]) {
          g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
          g.clearRect(0, 0, w, h);
        }
        const light = lightFor(s.rot), one = () => 1;
        wing(a.hind, 'hR', 1, P, light, Q);
        wing(a.hind, 'hL', -1, P, light, Q);
        // мягкая тень передних крыльев на задних — глубина между ними
        bbReset();
        tx.globalCompositeOperation = 'lighter';
        strips(a.fore.shadow, a.fore.yc, P.fR, 1, 16, one, 0.012, 0.045);
        strips(a.fore.shadow, a.fore.yc, P.fL, -1, 16, one, 0.012, 0.045);
        flush('source-atop', 0.5);
        wing(a.fore, 'fR', 1, P, light, Q);
        wing(a.fore, 'fL', -1, P, light, Q);
        // тело поверх крыльев
        lx.setTransform(U, 0, 0, U, cx, cy);
        drawLegs(lx, s);
        drawAbdomen(lx, a, s);
        drawPart(lx, a.thorax);
        drawPart(lx, a.head);
        drawAntennae(lx, a, s);
        // ореолы — позади всего: светят окна крыльев, вдоль тела — мягкое сияние
        bbReset();
        tx.globalCompositeOperation = 'lighter';
        const ha = () => 0.85 * s.glow;
        strips(a.hind.halo, a.hind.yc, P.hR, 1, 14, ha);
        strips(a.hind.halo, a.hind.yc, P.hL, -1, 14, ha);
        strips(a.fore.halo, a.fore.yc, P.fR, 1, 14, ha);
        strips(a.fore.halo, a.fore.yc, P.fL, -1, 14, ha);
        flush('destination-over', 1);
        lx.setTransform(U, 0, 0, U, cx, cy);
        lx.globalCompositeOperation = 'destination-over';
        lx.globalAlpha = 0.5 * s.glow;
        lx.drawImage(a.bodyGlow, -0.17, -0.28, 0.34, 0.9);
        lx.globalAlpha = 1;
        lx.globalCompositeOperation = 'source-over';
        // на экран одним поворотом
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = s.alpha ?? 1;
        ctx.translate(s.x * dpr, s.y * dpr);
        ctx.rotate(s.rot);
        ctx.drawImage(lc, 0, 0, w, h, -cx, -cy, w, h);
        ctx.restore();
      },
      dispose() { lc.width = lc.height = tc.width = tc.height = 0; },
    };
  }

  // ── Взмахи ──────────────────────────────────────────────────────────────────────────
  // Фаза 0 — крылья вверху; удар вниз (DOWN цикла) быстрее подъёма. Серии взмахов сменяются
  // планированием: крылья «причаливают» к лёгкой галочке и замирают, затем снова разгоняются.
  // Кончики — пружины за корнем (запаздывают, хлещут на развороте); задние крылья догоняют передние.
  const FLEX_F = { w: TAU * 11, z: 0.32 }, FLEX_H = { w: TAU * 9, z: 0.38 };
  const wshape = (ph) => {
    ph -= Math.floor(ph);
    return ph < DOWN ? Math.cos((Math.PI * ph) / DOWN) : -Math.cos((Math.PI * (ph - DOWN)) / (1 - DOWN));
  };
  function flapper() {
    const root = (ph, amp) => 0.37 + 0.95 * amp * wshape(ph);
    const st = {
      ph: rnd(0.5, 0.62), rate: 0, freq: rnd(4.1, 4.6), amp: 0.92, ampT: 0.92,
      mode: 'flap', strokes: 3 + ((Math.random() * 3) | 0), glideT: 0, gl: 0,
      power: 0, stroke: false, t: 0,
      out: { fR: [0, 0], fL: [0, 0], hR: [0, 0], hL: [0, 0], sf: 0, sh: 0 },
    };
    st.rate = st.freq;
    const r0 = root(st.ph, st.amp);
    const w = { fR: [r0, 0, r0, 0], fL: [r0, 0, r0, 0], hR: [r0 * 0.93 - 0.03, 0, r0 * 0.93 - 0.03, 0], hL: [r0 * 0.93 - 0.03, 0, r0 * 0.93 - 0.03, 0] };
    const hr = { R: [r0 * 0.93 - 0.03, 0], L: [r0 * 0.93 - 0.03, 0] };
    const drive = (q, target, hh, F) => { // q: [корень, скорость корня, кончик, скорость кончика]
      const rv = (target - q[0]) / hh;
      q[0] = target; q[1] = rv;
      q[3] += (F.w * F.w * (q[0] - q[2]) + 2 * F.z * F.w * (rv - q[3])) * hh;
      q[2] += q[3] * hh;
    };
    const follow = (q, target, hh) => { const ww = TAU * 14; q[1] += (ww * ww * (target - q[0]) - 2 * 0.85 * ww * q[1]) * hh; q[0] += q[1] * hh; };
    const burst = (climb) => {
      st.strokes = 3 + ((Math.random() * 4) | 0) + (climb > 0.3 ? 2 : 0);
      st.freq = rnd(4, 4.8) + Math.max(0, climb) * 0.5;
      st.ampT = rnd(0.84, 1);
    };
    return {
      st,
      update(dt, climb) {
        st.stroke = false;
        const n = Math.max(1, Math.ceil(dt / 0.004)), hh = dt / n;
        let peak = 0;
        for (let i = 0; i < n; i++) {
          st.t += hh;
          const fr = st.ph - Math.floor(st.ph);
          if (st.mode === 'glide') {
            st.rate = 0;
            if ((st.glideT -= hh) <= 0) { st.mode = 'flap'; burst(climb); }
          } else if (st.mode === 'toGlide' && fr >= DOWN && fr < PH_GLIDE) {
            st.rate = Math.min(st.rate, (PH_GLIDE - fr) * 11 + 0.004); // мягко причаливаем к позе
            if (PH_GLIDE - fr < 0.003) { st.mode = 'glide'; st.rate = 0; }
          } else st.rate += (st.freq - st.rate) * (1 - Math.exp(-hh / 0.07));
          st.ph += st.rate * hh;
          const nf = st.ph - Math.floor(st.ph);
          if (nf < fr && st.mode === 'flap' && --st.strokes <= 0) { // вершина взмаха: продолжать или планировать
            if (Math.random() < 0.72 - 0.35 * climb) { st.mode = 'toGlide'; st.glideT = rnd(0.3, 0.7); } else burst(climb);
          }
          if (fr < 0.05 && nf >= 0.05 && st.mode !== 'glide') st.stroke = true;
          st.amp += (st.ampT - st.amp) * (1 - Math.exp(-hh / 0.25));
          st.gl += ((st.mode === 'glide' ? 1 : 0) - st.gl) * (1 - Math.exp(-hh / 0.12));
          const trem = st.gl * (0.022 * Math.sin(st.t * 14.1) + 0.012 * Math.sin(st.t * 8.3 + 1)); // дрожь в планировании
          drive(w.fR, root(st.ph, st.amp) + trem, hh, FLEX_F);
          drive(w.fL, root(st.ph - 0.012, st.amp * 0.985) + trem * 0.9, hh, FLEX_F); // левое чуть отстаёт
          follow(hr.R, w.fR[0] * 0.93 - 0.03, hh);
          follow(hr.L, w.fL[0] * 0.93 - 0.03, hh);
          drive(w.hR, hr.R[0], hh, FLEX_H);
          drive(w.hL, hr.L[0], hh, FLEX_H);
          if (-w.fR[1] > peak) peak = -w.fR[1];
        }
        st.power = clamp(peak / ((0.95 * st.amp * Math.PI * Math.max(st.freq, 1)) / DOWN), 0, 1.2);
        st.out.sf = 0.06 * wshape(st.ph - 0.08) * (1 - st.gl); // взмах чуть вперёд-назад в плоскости крыла
        st.out.sh = 0.035 * wshape(st.ph - 0.12) * (1 - st.gl);
        for (const k of WKEYS) { st.out[k][0] = w[k][0]; st.out[k][1] = w[k][2] - w[k][0]; }
        return st;
      },
    };
  }

  // ── Воздух: вихри с кончиков крыльев + медленное вихревое течение ────────────────────
  function makeAir() {
    const vs = [];
    const out = [0, 0];
    return {
      get n() { return vs.length; },
      shed(x, y, g, core, vx, vy) {
        if (vs.length >= 24) vs.shift();
        vs.push({ x, y, g, c2: core * core, vx, vy, age: 0, life: rnd(1.3, 1.9), f: 0 });
      },
      update(dt) {
        for (let i = vs.length - 1; i >= 0; i--) { vs[i].age += dt; if (vs[i].age >= vs[i].life) vs.splice(i, 1); }
        for (const v of vs) { const k = v.age / v.life; v.f = smooth(Math.min(1, v.age / 0.2)) * (1 - k) * (1 - k); }
        for (const v of vs) { // пара вихрей увлекает друг друга и уходит назад
          let u = 0, w = 0;
          for (const o of vs) {
            if (o === v) continue;
            const dx = v.x - o.x, dy = v.y - o.y, kk = (o.g * o.f) / (dx * dx + dy * dy + o.c2);
            u -= dy * kk; w += dx * kk;
          }
          const drag = Math.exp(-dt * 1.4);
          v.vx *= drag; v.vy *= drag;
          v.x += (v.vx + u) * dt; v.y += (v.vy + w) * dt;
        }
      },
      vel(x, y, t) {
        let u = 0, w = 0;
        for (let i = 0; i < vs.length; i++) {
          const v = vs[i], dx = x - v.x, dy = y - v.y, k = (v.g * v.f) / (dx * dx + dy * dy + v.c2);
          u -= dy * k; w += dx * k;
        }
        // ротор потенциала ψ = 2800·sin(a1)·cos(b1) + 700·sin(a2)·sin(b2): течение без источников
        const a1 = 0.0062 * x + t * 0.7, b1 = 0.0055 * y - t * 0.5, a2 = 0.014 * x - t * 0.9 + 1.3, b2 = 0.012 * y + t * 0.6;
        const s1 = Math.sin(a1), c1 = Math.cos(a1), s2 = Math.sin(b1), c2 = Math.cos(b1);
        const s3 = Math.sin(a2), c3 = Math.cos(a2), s4 = Math.sin(b2), c4 = Math.cos(b2);
        out[0] = u - 2800 * 0.0055 * s1 * s2 + 700 * 0.012 * s3 * c4;
        out[1] = w - (2800 * 0.0062 * c1 * c2 + 700 * 0.014 * c3 * s4);
        return out;
      },
    };
  }

  const perFrame = (n, dt) => { const v = n * dt * 60; return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0); };

  // ── Шлейф: широкий, мягкий, без «сопла» ──────────────────────────────────────────────
  // Пятна света тянутся от передних и задних крыльев (точка крепления гуляет вдоль кромки),
  // из-под тела поднимаются дымные облака, на ударе вниз — выдохи у кончиков. Холст в 1/4
  // разрешения, растянутый на экран, даёт мягкие края без жёсткого стержня.
  function makeTrail(span, air) {
    const cv = document.createElement('canvas');
    const tc = cv.getContext('2d');
    let W = 0, H = 0;
    const fit = () => {
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.max(1, Math.ceil(W * TRAIL_SCALE));
      cv.height = Math.max(1, Math.ceil(H * TRAIL_SCALE));
      tc.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    };
    fit();
    const anchors = [
      { fore: true, side: 1, ph: 0 }, { fore: true, side: -1, ph: Math.PI },
      { fore: false, side: 1, ph: 1.9 }, { fore: false, side: -1, ph: 1.9 + Math.PI },
    ];
    const pts = [], puffs = [], P = [0, 0];
    let clock = 0, puffClock = 0;
    const drift = (q, dt, t, couple) => {
      const v = air.vel(q.x, q.y, t), k = 1 - Math.exp(-dt * couple);
      q.vx += (v[0] - q.vx) * k; q.vy += (v[1] - q.vy) * k - 4 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
    };
    return {
      fit,
      get count() { return pts.length + puffs.length; },
      emit(s, pose, f, dt) {
        clock += dt;
        const rx = Math.cos(s.rot), ry = Math.sin(s.rot), fx = Math.sin(s.rot), fy = -Math.cos(s.rot), wt = dt * 60;
        for (const an of anchors) {
          const k = 0.5 + 0.5 * Math.sin(clock * (an.fore ? 3.1 : 2.4) + an.ph);
          const T = an.fore ? (an.side > 0 ? pose.fR : pose.fL) : (an.side > 0 ? pose.hR : pose.hL);
          if (an.fore) wingWorld(s, T, an.side, 0.62 + 0.34 * k, -0.36 - 0.26 * k, P);
          else wingWorld(s, T, an.side, 0.52 + 0.12 * k, 0.4 + 0.42 * k, P);
          const out = rnd(12, 26) * (0.7 + 0.4 * f.power);
          pts.push({
            x: P[0], y: P[1], vx: rx * an.side * out - fx * 18, vy: ry * an.side * out - fy * 18,
            age: 0, life: rnd(1.3, 1.9), w0: span * rnd(0.07, 0.11), wt, gold: Math.random() < 0.12,
          });
        }
        puffClock -= dt;
        if (puffClock <= 0) {
          puffClock = rnd(0.04, 0.07);
          const lx = rnd(-0.12, 0.12), ly = rnd(0.05, 0.35);
          puffs.push({
            x: s.x + (lx * rx - ly * fx) * s.size, y: s.y + (lx * ry - ly * fy) * s.size,
            vx: -s.vx * 0.08 + rnd(-12, 12), vy: -s.vy * 0.08 + rnd(-12, 6) - 6, age: 0, life: rnd(1.6, 2.4),
            r0: span * 0.15, r1: span * rnd(0.45, 0.7), rot: rnd(0, TAU), spin: rnd(-0.5, 0.5),
            kind: (Math.random() * 4) | 0, tint: Math.random() < 0.6 ? 0 : 1, a: 0.09,
          });
        }
        if (f.stroke) { // выдохи у кончиков на ударе вниз
          for (const side of [1, -1]) {
            wingWorld(s, side > 0 ? pose.fR : pose.fL, side, 0.82, -0.42, P);
            const out = rnd(30, 50);
            puffs.push({
              x: P[0], y: P[1], vx: rx * side * out - fx * 20, vy: ry * side * out - fy * 20, age: 0, life: rnd(0.9, 1.3),
              r0: span * 0.07, r1: span * 0.36, rot: rnd(0, TAU), spin: rnd(-1, 1),
              kind: (Math.random() * 4) | 0, tint: 0, a: 0.1,
            });
          }
        }
      },
      update(dt, t) {
        for (let i = pts.length - 1; i >= 0; i--) {
          const q = pts[i];
          if ((q.age += dt) >= q.life) { pts.splice(i, 1); continue; }
          drift(q, dt, t, 1.2);
        }
        for (let i = puffs.length - 1; i >= 0; i--) {
          const q = puffs[i];
          if ((q.age += dt) >= q.life) { puffs.splice(i, 1); continue; }
          drift(q, dt, t, 1.0);
        }
      },
      render(ctx, a) {
        tc.clearRect(0, 0, W, H);
        tc.globalCompositeOperation = 'lighter';
        for (const q of pts) {
          const k = q.age / q.life;
          // у самой бабочки пятно почти прозрачно (нет «сопла»), набирает силу позади и тает
          const fade = smooth(Math.min(1, q.age / 0.22)) * Math.pow(1 - k, 1.7);
          const rad = (q.w0 + span * 0.4 * Math.pow(k, 0.8)) * 0.5;
          tc.globalAlpha = 0.11 * fade * q.wt;
          tc.drawImage(a.stamp[q.gold ? 3 : k < 0.33 ? 0 : k < 0.66 ? 1 : 2], q.x - rad, q.y - rad, rad * 2, rad * 2);
        }
        for (const q of puffs) {
          const k = q.age / q.life, rad = lerp(q.r0, q.r1, 1 - (1 - k) * (1 - k));
          tc.globalAlpha = q.a * smooth(Math.min(1, q.age / 0.25)) * Math.pow(1 - k, 1.5);
          tc.save();
          tc.translate(q.x, q.y);
          tc.rotate(q.rot + q.spin * q.age);
          tc.drawImage(a.smoke[q.tint][q.kind], -rad, -rad, rad * 2, rad * 2);
          tc.restore();
        }
        tc.globalAlpha = 1;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(cv, 0, 0, W, H);
        ctx.restore();
      },
    };
  }

  // ── Шёлковые нити: с каждого кончика две — изумрудная и золотая, вьются друг вокруг друга ──
  const JADE_A = [175, 255, 215], JADE_B = [40, 205, 150], GOLD_A = [255, 234, 165], GOLD_B = [215, 165, 80];
  function makeSilk(span, air) {
    const strands = [];
    for (const fore of [true, false]) for (const side of [1, -1]) for (const k of [0, 1]) strands.push({ fore, side, k, pts: [], ax: NaN, ay: 0 });
    const P = [0, 0], M = [0, 0];
    let clock = 0;
    return {
      get count() { let n = 0; for (const st of strands) n += st.pts.length; return n; },
      emit(s, pose, dt) {
        clock += dt;
        const rx = Math.cos(s.rot), ry = Math.sin(s.rot), fx = Math.sin(s.rot), fy = -Math.cos(s.rot);
        const sm = 1 - Math.exp(-dt / 0.08);
        for (const st of strands) {
          // точка вылета — у кончика средней позы, взмах лишь слегка её качает: нить идёт плавной дугой
          const key = (st.fore ? 'f' : 'h') + (st.side > 0 ? 'R' : 'L');
          const wx = st.fore ? 1.0 : 0.625, wy = st.fore ? -0.64 : 0.95;
          wingWorld(s, pose[key], st.side, wx, wy, P);
          wingWorld(s, pose.mean[key], st.side, wx, wy, M);
          const px = M[0] + (P[0] - M[0]) * 0.22, py = M[1] + (P[1] - M[1]) * 0.22;
          if (Number.isNaN(st.ax)) { st.ax = px; st.ay = py; }
          st.ax += (px - st.ax) * sm; st.ay += (py - st.ay) * sm;
          // спираль в проекции: две нити одного кончика перекрещиваются
          const off = span * (st.fore ? 0.02 : 0.016) * Math.sin(clock * (st.fore ? 6.5 : 5.5) + st.k * Math.PI + (st.side > 0 ? 0 : 1.1));
          st.pts.push({
            x: st.ax + rx * off, y: st.ay + ry * off,
            vx: -fx * 26 + rx * st.side * 10, vy: -fy * 26 + ry * st.side * 10, age: 0, life: st.fore ? 1.5 : 1.25,
          });
        }
      },
      update(dt, t) {
        const k = 1 - Math.exp(-dt * 1.2);
        for (const st of strands) {
          const pts = st.pts;
          let cut = 0;
          for (let i = 0; i < pts.length; i++) {
            const q = pts[i];
            if ((q.age += dt) >= q.life) { cut = i + 1; continue; }
            const v = air.vel(q.x, q.y, t), kk = k * smooth(Math.min(1, q.age / 0.35)); // молодая нить ещё не во власти вихрей
            q.vx += (v[0] - q.vx) * kk; q.vy += (v[1] - q.vy) * kk;
            q.x += q.vx * dt; q.y += q.vy * dt;
          }
          if (cut) pts.splice(0, cut);
        }
      },
      render(ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
        const CH = 6;
        for (const st of strands) {
          const pts = st.pts, n = pts.length;
          if (n < 4) continue;
          const A = st.k ? GOLD_A : JADE_A, B = st.k ? GOLD_B : JADE_B;
          for (let e = n - 1; e > 0; e -= CH) {
            const b = Math.max(0, e - CH), q = pts[(b + e) >> 1], k = q.age / q.life;
            const al = smooth(Math.min(1, q.age / 0.16)) * Math.pow(1 - k, 1.5);
            if (al < 0.01) continue;
            ctx.beginPath();
            ctx.moveTo(pts[b].x, pts[b].y);
            for (let i = b + 1; i < e; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
            ctx.lineTo(pts[e].x, pts[e].y);
            ctx.strokeStyle = `rgb(${lerp(A[0], B[0], k) | 0},${lerp(A[1], B[1], k) | 0},${lerp(A[2], B[2], k) | 0})`;
            ctx.globalAlpha = al * 0.15; ctx.lineWidth = 4 + 6 * k; ctx.stroke();      // мягкое свечение нити
            ctx.globalAlpha = al * 0.6; ctx.lineWidth = 0.9 + 0.8 * k; ctx.stroke();    // сама нить
          }
        }
        ctx.restore();
      },
    };
  }

  // ── Пыльца, боке и блики ──────────────────────────────────────────────────────────────
  // Пыльца срывается с крыльев (сильнее на ударе вниз) и уносится вихрями; золотая осыпается от
  // корней; мягкие искры и боке разной величины, немного боке — перед бабочкой (глубина);
  // звёздочки вспыхивают на кромке, когда крыло поворачивается к свету.
  function makeDust(span, air) {
    const motes = [], sparks = [], bokeh = [], glints = [];
    const P = [0, 0];
    let glintCool = 0;
    const pickCol = () => { const r = Math.random(); return r < 0.38 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 2 : 3; };
    const flow = (q, dt, t, couple, fall) => {
      const v = air.vel(q.x, q.y, t), k = 1 - Math.exp(-dt * couple);
      q.vx += (v[0] - q.vx) * k; q.vy += (v[1] - q.vy) * k + fall * dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
    };
    const age = (list, dt, fn) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i];
        if ((q.age += dt) >= q.life) { list.splice(i, 1); continue; }
        fn(q);
      }
    };
    return {
      get count() { return motes.length + sparks.length + bokeh.length + glints.length; },
      emit(s, pose, f, dt, a, light, Q) {
        const boost = (0.55 + 0.9 * Math.min(1.2, f.power)) * Q;
        const rx = Math.cos(s.rot), ry = Math.sin(s.rot);
        let side = 1;
        const onWing = (u0, u1) => { // случайная точка крыла: от корня к кромке
          const fore = Math.random() < 0.6;
          side = Math.random() < 0.5 ? 1 : -1;
          const Wd = fore ? a.fore : a.hind, T = fore ? (side > 0 ? pose.fR : pose.fL) : (side > 0 ? pose.hR : pose.hL);
          const q = Wd.rim[(Math.random() * Wd.rim.length) | 0], u = rnd(u0, u1);
          return wingWorld(s, T, side, q.x * u, q.y * u + Wd.rootY * (1 - u), P);
        };
        for (let i = perFrame(2.6 * boost, dt); i > 0 && motes.length < 540; i--) {
          onWing(0.25, 1);
          const out = rnd(5, 24);
          motes.push({
            x: P[0], y: P[1], vx: -s.vx * rnd(0.02, 0.06) + rx * side * out + rnd(-8, 8), vy: -s.vy * rnd(0.02, 0.06) + ry * side * out + rnd(-12, 6),
            age: 0, life: rnd(1.2, 3), r: rnd(0.5, 1.8), tw: rnd(3, 9), ph: rnd(0, TAU), col: pickCol(), star: Math.random() < 0.07, fall: 0,
          });
        }
        for (let i = perFrame(0.6 * Q, dt); i > 0 && motes.length < 600; i--) { // золотая пыльца от корней
          onWing(0.04, 0.3);
          motes.push({
            x: P[0], y: P[1], vx: -s.vx * 0.04 + rnd(-6, 6), vy: -s.vy * 0.04 + rnd(-4, 4),
            age: 0, life: rnd(2, 3.4), r: rnd(0.6, 1.5), tw: rnd(4, 10), ph: rnd(0, TAU), col: 3, star: Math.random() < 0.2, fall: rnd(8, 16),
          });
        }
        for (let i = perFrame(0.8 * boost, dt); i > 0 && sparks.length < 160; i--) {
          onWing(0.4, 1);
          const out = rnd(6, 26);
          sparks.push({
            x: P[0], y: P[1], vx: -s.vx * rnd(0.03, 0.08) + rx * side * out, vy: -s.vy * rnd(0.03, 0.08) + ry * side * out + rnd(-10, 4),
            age: 0, life: rnd(0.6, 1.5), r: rnd(2.2, 5.5), tw: rnd(4, 10), ph: rnd(0, TAU), col: pickCol(),
          });
        }
        for (let i = perFrame(0.06 * boost, dt); i > 0 && bokeh.length < 70; i--) {
          onWing(0.3, 1.05);
          const front = Math.random() < 0.15, out = rnd(8, 30);
          bokeh.push({
            x: P[0], y: P[1], vx: -s.vx * rnd(0.04, 0.1) + rx * side * out, vy: -s.vy * rnd(0.04, 0.1) + ry * side * out + rnd(-8, 8),
            age: 0, life: rnd(1.6, 3), r: front ? rnd(14, 30) : rnd(4, 16), front, col: pickCol(), ph: rnd(0, TAU),
          });
        }
        glintCool -= dt;
        let flash = 0;
        for (const [k, sd] of [['fR', 1], ['fL', -1]]) {
          const th = pose[k].th[30], nh = Math.max(0, -sd * Math.sin(th) * light.hx + Math.cos(th) * light.hz);
          flash = Math.max(flash, Math.pow(nh, 18) + 0.8 * irid(th, 0.98, 0.26));
        }
        if (glintCool <= 0 && glints.length < 24 && Math.random() < (0.04 + 0.3 * flash) * dt * 60) {
          glintCool = rnd(0.05, 0.16);
          const fore = Math.random() < 0.7;
          side = Math.random() < 0.5 ? 1 : -1;
          const Wd = fore ? a.fore : a.hind, q = Wd.rim[(Math.random() * Wd.rim.length) | 0];
          wingWorld(s, fore ? (side > 0 ? pose.fR : pose.fL) : (side > 0 ? pose.hR : pose.hL), side, q.x, q.y, P);
          glints.push({
            x: P[0], y: P[1], vx: -s.vx * 0.05 + rnd(-6, 6), vy: -s.vy * 0.05 + rnd(-8, 2),
            age: 0, life: rnd(0.45, 0.95), size: rnd(9, 22), rot: rnd(0, TAU), spin: rnd(-1.2, 1.2), warm: Math.random() < 0.35,
          });
        }
      },
      update(dt, t) {
        age(motes, dt, (m) => flow(m, dt, t, m.fall ? 1.2 : 1.8, m.fall));
        age(sparks, dt, (q) => flow(q, dt, t, 1.4, -5));
        age(bokeh, dt, (q) => flow(q, dt, t, 1, -3));
        age(glints, dt, (q) => { q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt; });
      },
      renderBack(ctx, a) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const q of bokeh) {
          if (q.front) continue;
          const k = q.age / q.life;
          ctx.globalAlpha = 0.26 * smooth(Math.min(1, q.age / 0.4)) * Math.pow(1 - k, 1.2) * (0.85 + 0.15 * Math.sin(q.age * 3 + q.ph));
          const r = q.r * (1 + 0.25 * k);
          ctx.drawImage(a.bokeh[q.col], q.x - r, q.y - r, r * 2, r * 2);
        }
        for (const m of motes) {
          const k = m.age / m.life;
          const fade = smooth(Math.min(1, m.age / 0.15)) * Math.pow(1 - k, 1.3);
          const tw = 0.55 + 0.45 * Math.sin(m.age * m.tw + m.ph);
          if (m.star) {
            ctx.globalAlpha = 0.5 * fade * tw;
            const r = m.r * 4.5;
            ctx.drawImage(a.star[m.col === 3 ? 1 : 0], m.x - r, m.y - r, r * 2, r * 2);
          } else {
            ctx.globalAlpha = 0.75 * fade * tw;
            const r = m.r * 2.6;
            ctx.drawImage(a.mote[m.col], m.x - r, m.y - r, r * 2, r * 2);
          }
        }
        for (const q of sparks) {
          const k = q.age / q.life;
          ctx.globalAlpha = 0.5 * smooth(Math.min(1, q.age / 0.1)) * Math.pow(1 - k, 1.4) * (0.65 + 0.35 * Math.sin(q.age * q.tw + q.ph));
          const r = q.r * 2.2 * (1 + 0.4 * k);
          ctx.drawImage(a.spark[q.col], q.x - r, q.y - r, r * 2, r * 2);
        }
        ctx.restore();
      },
      renderFront(ctx, a) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const q of glints) {
          const sc = Math.pow(Math.sin(Math.PI * (q.age / q.life)), 0.8);
          ctx.globalAlpha = 0.55 * sc; // не выше: без белого пересвета
          const r = q.size * (0.35 + 0.65 * sc);
          ctx.save();
          ctx.translate(q.x, q.y);
          ctx.rotate(q.rot);
          ctx.drawImage(a.star[q.warm ? 1 : 0], -r, -r, r * 2, r * 2);
          ctx.restore();
        }
        for (const q of bokeh) {
          if (!q.front) continue;
          const k = q.age / q.life;
          ctx.globalAlpha = 0.12 * smooth(Math.min(1, q.age / 0.5)) * Math.pow(1 - k, 1.2);
          const r = q.r * (1 + 0.3 * k);
          ctx.drawImage(a.bokeh[q.col], q.x - r, q.y - r, r * 2, r * 2);
        }
        ctx.restore();
      },
    };
  }

  // ── Полёт ────────────────────────────────────────────────────────────────────────────
  let active = null;

  function makeCanvas() {
    const canvas = document.createElement('canvas');
    canvas.id = 'emerald-butterfly';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    const view = { canvas, ctx, dpr: 1 };
    view.fit = () => {
      view.dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.round(window.innerWidth * view.dpr);
      canvas.height = Math.round(window.innerHeight * view.dpr);
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    };
    view.fit();
    return view;
  }

  const sound = (name, o) => window.sound?.play(name, o);
  const panAt = (x) => clamp((x / window.innerWidth) * 2 - 1, -0.9, 0.9);

  function fly(opts = {}) {
    if (active) return false;
    let a;
    try { a = prepare(); } catch (e) { console.warn('emerald butterfly: заготовка не удалась', e); return false; } // тычок по чибику не ломаем
    const W = window.innerWidth, H = window.innerHeight;
    const span = clamp(W * 0.19, 140, 290);  // полный размах на экране
    const size = span / 2.15;                 // пикселей на единицу крыла
    const still = !!window.motion?.reduced;
    const view = makeCanvas();
    const { canvas, ctx } = view;
    const rend = makeRenderer(a);

    // «Уменьшить движение»: бабочка неподвижно проявляется рядом с чибиком и тает
    if (still) {
      const x = clamp((opts.x ?? W / 2) + span * 1.05, span, W - span);
      const y = clamp((opts.y ?? H / 2) - span * 0.6, span, H - span);
      const pose = buildPose(makePose(), { fR: [0.14, 0], fL: [0.17, 0], hR: [0.1, 0], hL: [0.13, 0], sf: 0, sh: 0 }, null, 0);
      rend.draw(ctx, { x, y, rot: -0.25, size, glow: 1, abdLat: 0.02, abdLen: 1, legs: 0, antR: 0.05, antL: 0.05 }, pose, view.dpr, 1);
      rend.dispose();
      canvas.style.opacity = '0';
      canvas.style.transition = 'opacity .5s ease';
      requestAnimationFrame(() => { canvas.style.opacity = '1'; });
      sound('chime', { pitch: 2.1, gain: 0.28, muffle: 6500, pan: panAt(x), key: 'bfly', gap: 0.5 });
      const fade = setTimeout(() => { canvas.style.transition = 'opacity .7s ease'; canvas.style.opacity = '0'; }, 1900);
      const done = () => { canvas.remove(); active = null; };
      active = { still: true, timer: setTimeout(done, 2600), fade };
      return true;
    }

    const ltr = opts.dir ? opts.dir > 0 : Math.random() < 0.5;
    const x0 = ltr ? -span * 1.25 : W + span * 1.25, x1 = ltr ? W + span * 1.35 : -span * 1.35;
    const y0 = clamp(opts.y ?? H * 0.7, H * 0.32, H * 0.85);
    const y1 = rnd(H * 0.1, H * 0.32);
    const CP = [[x0, y0], [lerp(x0, x1, 0.33), y0 - H * rnd(0.22, 0.38)], [lerp(x0, x1, 0.67), y1 + H * rnd(0.18, 0.32)], [x1, y1]];
    const ph = [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)];
    const D = clamp(W / 280, 4.2, 6.2);       // секунды пролёта
    const bez = (u, i) => { const v = 1 - u; return v * v * v * CP[0][i] + 3 * v * v * u * CP[1][i] + 3 * v * u * u * CP[2][i] + u * u * u * CP[3][i]; };
    const env = (u) => Math.sin(Math.PI * clamp(u, 0, 1));
    const pos = (u, out) => { // путь + плавные петли, затухающие у краёв
      const e = env(u);
      out[0] = bez(u, 0) + Math.sin(u * TAU * 1.7 + ph[2]) * W * 0.018 * e;
      out[1] = bez(u, 1) + (Math.sin(u * TAU * 1.4 + ph[0]) * H * 0.04 + Math.sin(u * TAU * 3.1 + ph[1]) * H * 0.012) * e;
      return out;
    };

    const flap = flapper();
    const air = makeAir();
    const trail = makeTrail(span, air);
    const silk = makeSilk(span, air);
    const dust = makeDust(span, air);
    const pose = makePose();
    const tgt = [0, 0], tgt2 = [0, 0], tip = [0, 0];
    pos(0, tgt); pos(0.01, tgt2);
    // корпус — ведомая точка на критически задемпфированной пружине: путь без изломов, с инерцией
    let fx = tgt[0], fy = tgt[1], fvx = (tgt2[0] - tgt[0]) / (D * 0.01), fvy = (tgt2[1] - tgt[1]) / (D * 0.01);
    const B = { hd: Math.atan2(fvy, fvx), hv: 0, roll: 0, rv: 0, sink: 0, sinkV: 0, aR: 0.06, aRv: 0, aL: 0.06, aLv: 0 };
    let t = 0, p = 0, last = performance.now(), dtS = 1 / 60, nextFlap = 0.25, gone = 0, out = false, powS = 0.3, settle = 0;
    let prevAng = null, Q = 1, cpu = 8, cool = 0;
    const onResize = () => { view.fit(); trail.fit(); };
    const finish = () => {
      window.removeEventListener('resize', onResize);
      rend.dispose();
      canvas.remove();
      active = null;
    };
    // сбой в кадре не должен оставить «вечную» бабочку: холст убираем, следующая сможет вылететь
    const frame = (now) => { try { step(now); } catch (e) { finish(); throw e; } };

    sound('chime', { pitch: 2.1, gain: 0.26, muffle: 6500, pan: ltr ? -0.85 : 0.85, key: 'bfly', gap: 0.5 });

    function step(now) {
      const tStart = performance.now();
      let raw = (now - last) / 1000;
      last = now;
      if (!(raw > 0) || raw > 0.25) raw = 1 / 60;   // вкладка спала — без прыжка
      dtS += (Math.min(raw, 1 / 20) - dtS) * 0.3;  // сглаженный шаг: неровный rAF не дёргает движение
      const dt = dtS;
      t += dt;
      const W2 = window.innerWidth, H2 = window.innerHeight;

      let s = null, light = null;
      if (!out) {
        const sp = Math.hypot(fvx, fvy) + 1;
        const climb = clamp(-fvy / sp, -1, 1);
        const f = flap.update(dt, climb);
        powS += (f.power - powS) * (1 - Math.exp(-dt * 7));
        p = Math.min(1, p + (dt / D) * (0.8 + 0.42 * powS - 0.12 * f.gl)); // на ударах вперёд, в планировании медленнее
        pos(p, tgt);
        if (p >= 1) { // конец пути — всегда за текущим краем: окно могли расширить во время полёта
          settle += dt;
          tgt[0] = ltr ? Math.max(tgt[0], W2 + span * 1.4) : Math.min(tgt[0], -span * 1.4);
        }
        const n = Math.max(1, Math.ceil(dt * 120)), hh = dt / n;
        for (let i = 0; i < n; i++) {
          const wf = TAU * 0.9;
          fvx += (wf * wf * (tgt[0] - fx) - 2 * wf * fvx) * hh;
          fvy += (wf * wf * (tgt[1] - fy) - 2 * wf * fvy) * hh;
          fx += fvx * hh; fy += fvy * hh;
          const wh = TAU * 1.5;                                                          // курс за скоростью
          B.hv += (wh * wh * angDiff(Math.atan2(fvy, fvx), B.hd) - 2 * 0.9 * wh * B.hv) * hh;
          B.hd += B.hv * hh;
          const wr = TAU * 1.7;                                                          // крен на вираже
          B.rv += (wr * wr * (clamp(B.hv * 0.24, -0.5, 0.5) - B.roll) - 2 * 0.62 * wr * B.rv) * hh;
          B.roll += B.rv * hh;
          const ws = TAU * 0.8;                                                          // проседание в планировании
          B.sinkV += (ws * ws * (0.06 * f.gl - 0.02 * powS - B.sink) - 2 * ws * B.sinkV) * hh;
          B.sink += B.sinkV * hh;
          const wa = TAU * 3.1, aT = 0.04 + 0.08 * powS;                                // усики пружинят в потоке
          const kick = f.stroke ? 9 : 0;
          B.aRv += (wa * wa * (aT + B.hv * 0.05 - B.aR) - 2 * 0.22 * wa * B.aRv + kick) * hh; B.aR += B.aRv * hh;
          B.aLv += (wa * wa * (aT - B.hv * 0.05 - B.aL) - 2 * 0.24 * wa * B.aLv + kick * 1.1) * hh; B.aL += B.aLv * hh;
        }
        const live = 1 - f.gl;
        const bounce = -0.042 * f.amp * live * Math.cos(TAU * (f.ph - 0.45));          // подскок на ударе вниз
        const surge = 0.03 * f.amp * live * Math.sin(TAU * (f.ph - 0.2));              // и рывок вперёд
        const depth = 1 + 0.17 * env(p) + 0.012 * Math.sin(t * 1.9);                   // ближе к «камере» к середине
        const sz = size * depth;
        s = {
          x: fx + Math.cos(B.hd) * surge * sz,
          y: fy + Math.sin(B.hd) * surge * sz + (bounce + B.sink) * sz,
          vx: fvx, vy: fvy, size: sz,
          rot: B.hd + Math.PI / 2 + 0.04 * Math.sin(t * 2.3) + 0.015 * live * Math.sin(TAU * f.ph), // рыскание
          glow: 0.9 + 0.1 * Math.sin(t * 2.7),
          abdLat: -B.hv * 0.12 + 0.03 * Math.sin(t * 1.3),
          abdLen: 1 - 0.07 * live * Math.sin(TAU * (f.ph - 0.3)),
          legs: 0.12 * live * f.amp * Math.sin(TAU * (f.ph - 0.6)) + B.hv * 0.05,
          antR: B.aR, antL: B.aL,
        };
        const roll = B.roll + 0.03 * live * Math.sin(TAU * f.ph + 0.6);
        buildPose(pose, f.out, prevAng, roll);
        if (!prevAng) prevAng = { fR: [0, 0], fL: [0, 0], hR: [0, 0], hL: [0, 0], sf: 0, sh: 0 };
        for (const k of WKEYS) { prevAng[k][0] = f.out[k][0]; prevAng[k][1] = f.out[k][1]; }
        prevAng.sf = f.out.sf; prevAng.sh = f.out.sh;
        light = lightFor(s.rot);
        if (f.stroke) { // с кончиков срываются вихри: пара гонит воздух назад
          for (const side of [1, -1]) {
            wingWorld(s, side > 0 ? pose.fR : pose.fL, side, 0.95, -0.55, tip);
            air.shed(tip[0], tip[1], -side * 30 * span, span * 0.12, -fvx * 0.12, -fvy * 0.12 + 8);
          }
        }
        trail.emit(s, pose, f, dt);
        silk.emit(s, pose, dt);
        dust.emit(s, pose, f, dt, a, light, Q);
        if (t > nextFlap && f.mode !== 'glide') { // едва слышный шелест, панорама следует за бабочкой
          nextFlap = t + rnd(0.8, 1.1);
          sound('wings', { pitch: rnd(1.4, 1.7), gain: 0.22, pan: panAt(s.x), key: 'bfly-w', gap: 0.5 });
        }
        if (p >= 1 && (s.x < -span || s.x > W2 + span || s.y < -span || s.y > H2 + span || settle > 4)) {
          out = true; // ушла за край
          sound('chime', { pitch: 2.6, gain: 0.14, muffle: 5000, pan: ltr ? 0.85 : -0.85, key: 'bfly', gap: 0.5 });
        }
      } else gone += dt;

      ctx.clearRect(0, 0, W2, H2);
      air.update(dt);
      trail.update(dt, t);
      trail.render(ctx, a);
      silk.update(dt, t);
      silk.render(ctx);
      dust.update(dt, t);
      dust.renderBack(ctx, a);
      if (s) {
        ctx.save(); // мягкая аура вокруг всей бабочки
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.2 * s.glow;
        ctx.drawImage(a.aura, s.x - s.size * 1.2, s.y - s.size * 1.1, s.size * 2.4, s.size * 2.4);
        ctx.restore();
        rend.draw(ctx, s, pose, view.dpr, Q);
      }
      dust.renderFront(ctx, a);

      // бабочка за краем, шлейф и пыльца догорели — убираем холст
      if (out && ((trail.count === 0 && silk.count === 0 && dust.count === 0) || gone > 3.4)) { finish(); return; }
      // качество подстраивается под машину: меньше полос и частиц, если кадр тяжёлый
      cpu += (performance.now() - tStart - cpu) * 0.1;
      if ((cool -= dt) <= 0) {
        if (cpu > 14 && Q > 0.5) { Q = Math.max(0.5, Q - 0.1); cool = 0.4; }
        else if (cpu < 7 && Q < 1) { Q = Math.min(1, Q + 0.05); cool = 0.6; }
      }
      active.raf = requestAnimationFrame(frame);
      active.state = s
        ? { x: Math.round(s.x), y: Math.round(s.y), p: +p.toFixed(3), particles: dust.count, trail: trail.count + silk.count }
        : { x: null, y: null, p: 1, particles: dust.count, trail: trail.count + silk.count };
    }

    window.addEventListener('resize', onResize);
    active = { raf: requestAnimationFrame(frame), state: null, dir: ltr ? 1 : -1, span };
    return true;
  }

  window.emeraldButterfly = {
    fly,
    get active() { return !!active; },
    // для проверки: где сейчас бабочка, сколько пыльцы и точек шлейфа
    state() { return active ? { ...(active.state || {}), still: !!active.still, dir: active.dir, span: active.span } : null; },
  };
})();
