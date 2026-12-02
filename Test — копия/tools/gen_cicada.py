#!/usr/bin/env python3
"""Генерирует cicada-art.js: Цикада Весны и Осени (春秋蝉) с кольцами времени.
Графика вынесена из index.html; страница монтирует её через CicadaArt.mount(el, prefix).
Запуск из корня проекта: python tools/gen_cicada.py"""
import json, math, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "javascript", "cicada-art.js")
P = "__P__"  # префикс id: у героя в шапке и у летящей копии свои градиенты и маски
SHAPE_DEFS = []  # формы, которые используются несколько раз через <use>

def cub(p0, p1, p2, p3, t):
    u = 1 - t
    return (u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
            u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1])
def qpt(c, t):
    B, C, T = c; u = 1 - t
    return (u*u*B[0] + 2*u*t*C[0] + t*t*T[0], u*u*B[1] + 2*u*t*C[1] + t*t*T[1])
def lerp(a, b, t): return (a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t)
def fmt(p): return f"{p[0]:.1f} {p[1]:.1f}"
def mir(p): return (400 - p[0], p[1])

FORE = dict(start=(158, 128), base=(160, 134),
            segs=[((96, 92), (24, 150), (20, 272)), ((16, 372), (58, 452), (118, 474)), ((152, 402), (170, 272), (164, 150))])
HIND = dict(start=(162, 158), base=(164, 170),
            segs=[((124, 176), (80, 236), (86, 336)), ((90, 396), (126, 426), (158, 404)), ((172, 340), (172, 236), (166, 168))])

def path_d(w, f):
    d = "M" + fmt(f(w['start']))
    for c1, c2, e in w['segs']:
        d += " C" + " ".join(fmt(f(p)) for p in (c1, c2, e))
    return d + " Z"

def perimeter(w, n=30):
    pts, cur = [], w['start']
    for c1, c2, e in w['segs']:
        pts += [cub(cur, c1, c2, e, i / n) for i in range(n)]
        cur = e
    return pts

def veins(w, f, k=11):
    per = perimeter(w)
    cum = [0]
    for a, b in zip(per, per[1:]): cum.append(cum[-1] + math.dist(a, b))
    B = w['base']
    targets = [per[next(j for j, c in enumerate(cum) if c >= cum[-1] * (.05 + .9 * i / (k - 1)))] for i in range(k)]
    curves = []
    for T in targets:
        ln = math.dist(B, T)
        C = ((B[0]+T[0])/2 - (T[1]-B[1])/ln*ln*.07, (B[1]+T[1])/2 + (T[0]-B[0])/ln*ln*.07)
        curves.append((B, C, T))
    main = " ".join(f"M{fmt(f(B))} Q{fmt(f(C))} {fmt(f(T))}" for B, C, T in curves)
    minor = []  # вторичные жилки: ответвляются между главными, как у настоящего крыла
    for i in range(k - 1):
        s = qpt(curves[i], .42)
        e = lerp(lerp(targets[i], targets[i+1], .5), B, .04)
        c = lerp(lerp(s, e, .5), qpt(curves[i+1], .6), .25)
        minor.append(f"M{fmt(f(s))} Q{fmt(f(c))} {fmt(f(e))}")
    def lattice(frs):
        # микроточки в узлах убраны: r=1.1 в viewBox 700 меньше пикселя, а весили ~21% файла
        return " ".join("M" + " L".join(fmt(f(qpt(c, fr))) for c in curves) for fr in frs)
    cross = lattice((.24, .4, .55, .7, .84))
    fine = lattice((.32, .47, .62, .77, .92))
    return main, " ".join(minor), cross, fine

def wing(w, m, kind, side_d, delay, idx):
    f = mir if m else (lambda p: p)
    d = path_d(w, f)
    mv, mn, cv, fv = veins(w, f)
    rim = "M" + fmt(f(w['start']))
    for c1, c2, e in w['segs'][:2]:
        rim += " C" + " ".join(fmt(f(p)) for p in (c1, c2, e))
    b = f(w['base'])
    gloss = ""
    if kind == "fore":
        gx, rot = (330, 9) if m else (70, -9)
        gloss = f'<ellipse class="gloss" cx="{gx}" cy="215" rx="8" ry="62" transform="rotate({rot} {gx} 215)"/>'
    # Контур крыла один раз в общих <defs>, дальше только <use>: меньше файл, и шаблон
    # лежит вне анимируемой группы (WebKit не путается в кэше слоёв)
    pid, cid = f"{P}wp{idx}", f"{P}wc{idx}"
    SHAPE_DEFS.append(f'<path id="{pid}" d="{d}"/>')
    SHAPE_DEFS.append(f'<clipPath id="{cid}"><use href="#{pid}"/></clipPath>')
    return f'''<g class="wing wing-{kind}" style="--d:{side_d};--delay:{delay}s;transform-origin:{b[0]}px {b[1]}px"><g class="shiver" style="transform-origin:{b[0]}px {b[1]}px">
<use href="#{pid}" class="w-spring" fill="url(#{P}wSpring)"/><use href="#{pid}" class="w-autumn" fill="url(#{P}wAutumn)"/>
<g clip-path="url(#{cid})"><g transform="rotate(-22 {b[0]:.0f} 300)"><rect class="sheen" style="--sd:{delay*2.3:.1f}s" x="{b[0]-45:.0f}" y="20" width="90" height="580" fill="url(#{P}sheen)"/></g></g>
<path d="{fv}" class="vein vein--fine"/><path d="{cv}" class="vein vein--cross"/><path d="{mn}" class="vein vein--minor"/><path d="{mv}" class="vein"/>{gloss}<use href="#{pid}" class="w-edge"/><path d="{rim}" class="w-rim"/></g></g>'''

# ── брюшко: сегменты дерево/нефрит, тени между ними и хитин ──
def half_w(y):
    t = min(1.0, max(0.0, (y - 205) / (448 - 205)))
    return 50 * (1 - t) ** 0.55 + 3
ys = [205, 238, 272, 306, 340, 374, 408, 438, 454]
seg_paths, abdomen = [], []
for i in range(len(ys) - 1):
    y0, y1 = ys[i], ys[i + 1]
    L = [(200 - half_w(y0 + (y1-y0)*s/6), y0 + (y1-y0)*s/6) for s in range(7)]
    R = [(200 + half_w(y0 + (y1-y0)*s/6), y0 + (y1-y0)*s/6) for s in range(7)]
    d = "M" + " L".join(fmt(p) for p in L) + f" Q200 {y1+5} {fmt(R[-1])} L" + " L".join(fmt(p) for p in reversed(R)) + f" Q200 {y0+5} {fmt(L[0])} Z"
    seg_paths.append(d)
    SHAPE_DEFS.append(f'<path id="{P}seg{i}" d="{d}"/>')
    abdomen.append(f'<use href="#{P}seg{i}" fill="url(#{P}{"wood" if i % 2 == 0 else "jadeV"})" stroke="#d8b565" stroke-width=".9" stroke-opacity=".65"/>')
    abdomen.append(f'<use href="#{P}seg{i}" fill="url(#{P}segShade)"/>')  # объём: тень сверху, блик посередине
    if i:  # тень, которую верхний сегмент отбрасывает на нижний
        abdomen.append(f'<path d="M{fmt(L[0])} Q200 {y0+7} {fmt(R[0])}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="3.2" stroke-linecap="round"/>')
THORAX = "M138 120 Q200 94 262 120 L254 206 Q200 224 146 206 Z"
HEAD = '<ellipse cx="200" cy="92" rx="52" ry="34"/>'
body_clip = f'<clipPath id="{P}body">{"".join(f"<use href=\"#{P}seg{i}\"/>" for i in range(len(seg_paths)))}<path d="{THORAX}"/>{HEAD}</clipPath>'

# ── кольца: 12 земных ветвей и 10 небесных стволов ──
def ring(chars, r, size):
    # dominant-baseline=central: знак центрируется на середине кольца, а не стоит на базовой линии
    return "\n".join(f'<text class="rune" style="--i:{i}" x="350" y="{350 - r}" transform="rotate({360*i/len(chars):.1f} 350 350)" text-anchor="middle" dominant-baseline="central" font-size="{size}">{ch}</text>' for i, ch in enumerate(chars))
# 60 делений через 6°, длинное — каждые 30°: вдвое меньше перерисовок при волне свечения
ticks = "".join(f'<line class="tick" style="--i:{i}" x1="350" y1="95" x2="350" y2="{104 if i % 5 else 112}" transform="rotate({i*6} 350 350)"/>' for i in range(60))

def leg(side, i):
    f = mir if side else (lambda p: p)
    y = 152 + 17 * i
    Pt = [f(p) for p in [(150, y), (112 - 9*i, y + 20 + 6*i), (90 - 12*i, y + 62 + 10*i), (80 - 12*i, y + 112 + 10*i)]]
    out = "".join(f'<path d="M{fmt(Pt[k])} L{fmt(Pt[k+1])}" stroke="{c}" stroke-width="{wd}" stroke-linecap="round" fill="none"/>'
                  for k, (c, wd) in enumerate((("#4a2a14", 5.2), ("#3a210f", 3.8), ("#2a170c", 2.4))))
    out += f'<path d="M{fmt(Pt[0])} L{fmt(Pt[1])} M{fmt(Pt[1])} L{fmt(Pt[2])}" stroke="#d8b565" stroke-opacity=".35" stroke-width=".8" fill="none"/>'
    out += "".join(f'<circle cx="{q[0]:.1f}" cy="{q[1]:.1f}" r="{rr}" fill="#1b5a49" stroke="#f1d48a" stroke-width=".9"/>' for q, rr in zip(Pt[:3], (3.4, 2.9, 2.3)))
    t = Pt[3]; dx = 1 if side else -1
    return out + f'<path d="M{fmt(t)} l{dx*5} 6 M{fmt(t)} l{dx} 7 M{fmt(t)} l{-dx*4} 6" stroke="#d8b565" stroke-width="1" stroke-linecap="round" fill="none"/>'

def antenna(side):
    f = mir if side else (lambda p: p)
    Pt = [f(p) for p in [(176, 70), (156, 48), (136, 34), (118, 33), (106, 38)]]
    out = "".join(f'<path d="M{fmt(Pt[k])} L{fmt(Pt[k+1])}" stroke="#d8b565" stroke-width="{2.2 - k*.4:.1f}" stroke-linecap="round" fill="none"/>' for k in range(4))
    out += "".join(f'<circle cx="{q[0]:.1f}" cy="{q[1]:.1f}" r="{rr}" fill="#2a170c" stroke="#f1d48a" stroke-width=".8"/>' for q, rr in zip(Pt[:4], (2.6, 2.2, 1.9, 1.6)))
    return out + f'<circle cx="{Pt[4][0]:.1f}" cy="{Pt[4][1]:.1f}" r="3.1" fill="#9ff7d3" stroke="#f1d48a" stroke-width=".8"/>'

WINGS = [wing(HIND, False, "hind", 1, 0.8, 0), wing(HIND, True, "hind", -1, 1.4, 1),
         wing(FORE, False, "fore", 1, 0, 2), wing(FORE, True, "fore", -1, 0.5, 3)]

# Кольца — отдельные <svg>-слои: их вращает CSS transform на самом элементе (композитинг
# на видеокарте), а не setAttribute внутри большого SVG, который пришлось бы перерисовывать
RING_ATTRS = 'viewBox="0 0 700 700" aria-hidden="true" focusable="false"'
RINGS = f'''<svg class="ring-layer ring-glow-layer" {RING_ATTRS}><defs><radialGradient id="{P}ringGlow"><stop offset=".78" stop-color="#ffe9a6" stop-opacity="0"/><stop offset=".92" stop-color="#ffe9a6" stop-opacity=".45"/><stop offset="1" stop-color="#ffe9a6" stop-opacity="0"/></radialGradient></defs><circle class="ring-glow" cx="350" cy="350" r="348" fill="url(#{P}ringGlow)"/></svg>
<svg class="ring-layer ring ring--branches" {RING_ATTRS} fill="#d8b565" font-family="'Noto Serif SC', serif" font-weight="700">
<circle cx="350" cy="350" r="332" fill="none" stroke="#d8b565" stroke-width=".8" opacity=".6"/>
<circle cx="350" cy="350" r="298" fill="none" stroke="#d8b565" stroke-width=".8" opacity=".6"/>
{ring("子丑寅卯辰巳午未申酉戌亥", 316, 24)}</svg>
<svg class="ring-layer ring ring--stems" {RING_ATTRS} fill="#7fe3c4" font-family="'Noto Serif SC', serif" font-weight="700">
<circle cx="350" cy="350" r="280" fill="none" stroke="#7fe3c4" stroke-width=".8" opacity=".6"/>
<circle cx="350" cy="350" r="250" fill="none" stroke="#7fe3c4" stroke-width=".8" opacity=".6"/>
{ring("甲乙丙丁戊己庚辛壬癸", 264, 20)}</svg>
<svg class="ring-layer ring ring--ticks" {RING_ATTRS} stroke="#d8b565" stroke-width=".9">{ticks}</svg>'''

svg = f'''<svg class="cicada-art" viewBox="0 0 700 700" aria-hidden="true" focusable="false">
<defs>
{"".join(SHAPE_DEFS)}
<linearGradient id="{P}wSpring" gradientUnits="userSpaceOnUse" x1="0" y1="120" x2="0" y2="480"><stop offset="0" stop-color="#40f2c4"/><stop offset=".55" stop-color="#1fb592"/><stop offset="1" stop-color="#8fe6a6"/></linearGradient>
<linearGradient id="{P}wAutumn" gradientUnits="userSpaceOnUse" x1="0" y1="120" x2="0" y2="480"><stop offset="0" stop-color="#f4c455"/><stop offset=".5" stop-color="#e07a2c"/><stop offset="1" stop-color="#9a1616"/></linearGradient>
<linearGradient id="{P}sheen" x1="0" x2="1"><stop offset="0" stop-color="#bfffee" stop-opacity="0"/><stop offset=".45" stop-color="#c8fff0" stop-opacity=".5"/><stop offset=".58" stop-color="#ffd890" stop-opacity=".42"/><stop offset="1" stop-color="#ffd890" stop-opacity="0"/></linearGradient>
<linearGradient id="{P}wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#24120a"/><stop offset=".5" stop-color="#7a4823"/><stop offset="1" stop-color="#24120a"/></linearGradient>
<linearGradient id="{P}jadeV" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#15463a"/><stop offset=".5" stop-color="#6fd1ab"/><stop offset="1" stop-color="#15463a"/></linearGradient>
<linearGradient id="{P}segShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".32" stop-color="#000" stop-opacity="0"/><stop offset=".6" stop-color="#fff6d8" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
<radialGradient id="{P}thoraxShade" cx=".5" cy=".3" r=".75"><stop offset="0" stop-color="#fff6d8" stop-opacity=".16"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
<pattern id="{P}chitin" width="10" height="8.66" patternUnits="userSpaceOnUse"><path d="M0 4.33 L2.5 0 L7.5 0 L10 4.33 L7.5 8.66 L2.5 8.66 Z" fill="none" stroke="#fff0c8" stroke-width=".45"/><circle cx="5" cy="4.33" r=".55" fill="#000" fill-opacity=".35"/></pattern>
<radialGradient id="{P}core"><stop offset="0" stop-color="#fff6b8"/><stop offset=".35" stop-color="#9ff7d3"/><stop offset=".75" stop-color="#2fd1a0" stop-opacity=".5"/><stop offset="1" stop-color="#2fd1a0" stop-opacity="0"/></radialGradient>
<radialGradient id="{P}eye" cx=".35" cy=".3"><stop offset="0" stop-color="#d8fff0"/><stop offset=".4" stop-color="#3fb995"/><stop offset="1" stop-color="#0c2f26"/></radialGradient>
</defs>

<g class="cicada-body" transform="translate(150 75)">
{body_clip}
<ellipse class="core-glow" cx="200" cy="320" rx="46" ry="92" fill="url(#{P}core)"/>
{chr(10).join(WINGS)}
<g class="legs">{"".join(leg(sd, i) for sd in (0, 1) for i in range(3))}</g>
<g class="antennae">{antenna(0) + antenna(1)}</g>
{chr(10).join(abdomen)}
<path class="channel" d="M200 206 L200 322" stroke="#9ff7d3" stroke-width="6" stroke-opacity=".25" stroke-linecap="round" fill="none"/>
<path class="channel" d="M200 206 L200 322" stroke="#e6fff4" stroke-width="1.6" stroke-linecap="round" fill="none"/>
<ellipse class="core-halo" cx="200" cy="322" rx="50" ry="92" fill="url(#{P}core)"/>
<ellipse class="core" cx="200" cy="322" rx="19" ry="56" fill="url(#{P}core)"/>
<circle class="core-ring" cx="200" cy="322" r="26" fill="none" stroke="#f1d48a" stroke-width="1" stroke-dasharray="2 5"/>
<ellipse class="core-hot" cx="200" cy="318" rx="5" ry="15" fill="#fffbe0" opacity=".95"/>
<path d="{THORAX}" fill="url(#{P}jadeV)" stroke="#d8b565" stroke-width="1" stroke-opacity=".7"/>
<path d="{THORAX}" fill="url(#{P}thoraxShade)"/>
<path d="M200 106 L200 214 M168 128 Q176 170 168 204 M232 128 Q224 170 232 204" fill="none" stroke="#2a170c" stroke-width="2.2" stroke-opacity=".8"/>
<path d="M150 140 Q200 120 250 140" fill="none" stroke="#fff6c8" stroke-width="1" stroke-opacity=".35"/>
<ellipse cx="200" cy="92" rx="52" ry="34" fill="url(#{P}wood)" stroke="#d8b565" stroke-width="1" stroke-opacity=".7"/>
<rect class="chitin" x="140" y="56" width="120" height="400" fill="url(#{P}chitin)" clip-path="url(#{P}body)"/>
<path d="M170 78 Q200 66 230 78 M176 96 Q200 106 224 96" fill="none" stroke="#d8b565" stroke-width=".8" stroke-opacity=".6"/>
<circle cx="158" cy="86" r="17" fill="url(#{P}eye)" stroke="#d8b565" stroke-width="1" stroke-opacity=".8"/>
<circle cx="242" cy="86" r="17" fill="url(#{P}eye)" stroke="#d8b565" stroke-width="1" stroke-opacity=".8"/>
<circle cx="152" cy="80" r="4" fill="#fff" opacity=".8"/><circle cx="236" cy="80" r="4" fill="#fff" opacity=".8"/>
<circle cx="200" cy="68" r="3.6" fill="url(#{P}eye)" stroke="#d8b565" stroke-width=".7"/><circle cx="186" cy="75" r="3" fill="url(#{P}eye)" stroke="#d8b565" stroke-width=".7"/><circle cx="214" cy="75" r="3" fill="url(#{P}eye)" stroke="#d8b565" stroke-width=".7"/>
<path d="M156 66 Q170 58 186 60" fill="none" stroke="#fff6c8" stroke-width="1.2" stroke-opacity=".4" stroke-linecap="round"/>
</g>
</svg>'''

html = f'<div class="cicada-layers">\n{RINGS}\n{svg}\n</div>'

js = f'''// Сгенерировано tools/gen_cicada.py: правьте генератор, а не этот файл.
// CicadaArt.mount(el, prefix) вставляет цикаду в el; prefix разводит id у разных копий.
// rings.b / .s / .t — отдельные <svg>-слои колец: вращайте их через style.transform.
window.CicadaArt = (() => {{
  'use strict';
  const HTML = {json.dumps(html, ensure_ascii=False)};
  function mount(el, prefix) {{
    el.innerHTML = HTML.split('{P}').join(prefix);
    return {{
      root: el.querySelector('.cicada-layers'),
      rings: {{ b: el.querySelector('.ring--branches'), s: el.querySelector('.ring--stems'), t: el.querySelector('.ring--ticks') }},
    }};
  }}
  return {{ mount }};
}})();
'''
with open(OUT, "w", encoding="utf8", newline="\n") as fh:
    fh.write(js)
print("cicada-art.js", len(js), "bytes")
