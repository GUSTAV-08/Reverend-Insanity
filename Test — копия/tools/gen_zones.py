#!/usr/bin/env python3
"""Генерирует фоновую графику зон: blood-zone*.svg (гравюра «тянущиеся руки» + кровь),
river-zone.svg (ленты Реки Времени), moon.svg, stars.svg, clouds.svg.
Пишет в other-html-svg/. Запуск: python tools/gen_zones.py"""
import math, os, random

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "other-html-svg")
def save(name, parts):
    with open(os.path.join(OUT, name), "w", encoding="utf8", newline="\n") as f:
        f.write("\n".join(parts))
    print(name, sum(len(p) for p in parts), "bytes")

def f2(p): return f"{p[0]:.1f} {p[1]:.1f}"

def smooth_closed(pts):
    n = len(pts); d = f"M{f2(pts[0])}"
    for i in range(n):
        p0, p1, p2, p3 = pts[i-1], pts[i], pts[(i+1) % n], pts[(i+2) % n]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        d += f" C{f2(c1)} {f2(c2)} {f2(p2)}"
    return d + " Z"

def blob(cx, cy, r, rng, n=10, irr=.3, sq=1.0):
    return smooth_closed([(cx + math.cos(2*math.pi*i/n)*r*(1+rng.uniform(-irr, irr)),
                           cy + math.sin(2*math.pi*i/n)*r*sq*(1+rng.uniform(-irr, irr))) for i in range(n)])

# ───────────── Зона крови: монохромная гравюра ─────────────
DEPTH = [  # base, shade, highlight — от дальнего слоя к ближнему
    ("#2c0101", "#0c0000", "#4e0505"),
    ("#4a0303", "#160000", "#820b0b"),
    ("#6e0707", "#1e0000", "#c41a1a"),
]

def cubic(p0, p1, p2, p3, t):
    u = 1 - t
    return (u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
            u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1])

def hand(o, P, th, w, col, rng):
    base, shade, hi = col
    dv = (math.cos(th), math.sin(th)); pv = (-dv[1], dv[0])
    Pc = (P[0] + dv[0]*w*.7, P[1] + dv[1]*w*.7)
    deg = math.degrees(th)
    o.append(f'<ellipse cx="{Pc[0]:.1f}" cy="{Pc[1]:.1f}" rx="{w*.85:.1f}" ry="{w*.76:.1f}" transform="rotate({deg:.1f} {f2(Pc)})" fill="{base}" stroke="{shade}" stroke-width="1.4"/>')
    hd = []
    for k in range(4):  # штриховка ладони
        a = (k - 1.5) * .28
        s = (Pc[0] + pv[0]*w*a*1.2 - dv[0]*w*.4, Pc[1] + pv[1]*w*a*1.2 - dv[1]*w*.4)
        e = (s[0] + dv[0]*w*.7, s[1] + dv[1]*w*.7)
        hd.append(f"M{f2(s)} L{f2(e)}")
    o.append(f'<path d="{" ".join(hd)}" stroke="{shade}" stroke-width=".9" stroke-opacity=".7"/>')
    def finger(b, ang, lens, widths, curl):
        pts = [b]
        for k, L in enumerate(lens):
            ang += curl * (k + 1) * .5
            pts.append((pts[-1][0] + math.cos(ang)*L, pts[-1][1] + math.sin(ang)*L))
        for k in range(len(lens)):  # тень, тело, блик — как штрих гравёра
            a, b2 = pts[k], pts[k+1]
            o.append(f'<path d="M{f2(a)} L{f2(b2)}" stroke="{shade}" stroke-width="{widths[k]+1.8:.1f}" stroke-linecap="round"/>')
            o.append(f'<path d="M{f2(a)} L{f2(b2)}" stroke="{base}" stroke-width="{widths[k]:.1f}" stroke-linecap="round"/>')
            o.append(f'<path d="M{f2(a)} L{f2(b2)}" stroke="{hi}" stroke-width="{max(.7, widths[k]*.28):.1f}" stroke-linecap="round" stroke-opacity=".6"/>')
        for k in range(1, len(pts) - 1):
            o.append(f'<circle cx="{pts[k][0]:.1f}" cy="{pts[k][1]:.1f}" r="{widths[k-1]*.46:.1f}" fill="{base}" stroke="{hi}" stroke-width=".8" stroke-opacity=".75"/>')
        t = pts[-1]; c = (t[0] + math.cos(ang)*w*.16, t[1] + math.sin(ang)*w*.16)
        o.append(f'<path d="M{f2(t)} L{f2(c)}" stroke="{hi}" stroke-width="1" stroke-linecap="round"/>')  # коготь
    for off, spr, lf in zip((-.62, -.21, .21, .62), (-.36, -.12, .1, .32), (.92, 1.1, 1.04, .8)):
        b = (Pc[0] + dv[0]*w*.7 + pv[0]*off*w, Pc[1] + dv[1]*w*.7 + pv[1]*off*w)
        L = lf * w * 2.1
        finger(b, th + spr + rng.uniform(-.12, .12), (L*.45, L*.32, L*.25), (w*.36, w*.29, w*.22), rng.uniform(-.38, .38))
    side = rng.choice((-1, 1))
    b = (Pc[0] - dv[0]*w*.1 + pv[0]*side*w*.74, Pc[1] - dv[1]*w*.1 + pv[1]*side*w*.74)
    finger(b, th + side*.95, (w*.62, w*.46), (w*.34, w*.27), side*rng.uniform(.05, .3))

def arm(o, E, th, L, w0, depth, rng):
    col = DEPTH[depth]; base, shade, hi = col
    bend = rng.uniform(-.35, .35)
    P = (E[0] + math.cos(th)*L, E[1] + math.sin(th)*L)
    c1 = (E[0] + math.cos(th+bend)*L*.35, E[1] + math.sin(th+bend)*L*.35)
    c2 = (P[0] - math.cos(th-bend*.6)*L*.35, P[1] - math.sin(th-bend*.6)*L*.35)
    N = 26; C, T, Wd = [], [], []
    for i in range(N + 1):
        t = i / N
        C.append(cubic(E, c1, c2, P, t))
        a, b = cubic(E, c1, c2, P, max(0, t-.01)), cubic(E, c1, c2, P, min(1, t+.01))
        T.append(math.atan2(b[1]-a[1], b[0]-a[0]))
        Wd.append(w0 * (1 - .4*t + .14*math.exp(-((t-.45)/.08)**2)) / 2)  # локоть чуть шире
    nrm = [(-math.sin(a), math.cos(a)) for a in T]
    # светлая сторона — та, что смотрит вверх
    sgn = -1 if nrm[N//2][1] > 0 else 1
    Lp = [(C[i][0] + nrm[i][0]*Wd[i], C[i][1] + nrm[i][1]*Wd[i]) for i in range(N+1)]
    Rp = [(C[i][0] - nrm[i][0]*Wd[i], C[i][1] - nrm[i][1]*Wd[i]) for i in range(N+1)]
    o.append(f'<path d="M{" L".join(f2(p) for p in Lp + Rp[::-1])} Z" fill="{base}" stroke="{shade}" stroke-width="1.6"/>')
    hd = []
    for i in range(1, N):  # штриховка теневой стороны — одним путём
        n = (nrm[i][0]*-sgn, nrm[i][1]*-sgn); tg = (math.cos(T[i]), math.sin(T[i]))
        s = (C[i][0] + n[0]*Wd[i]*.05, C[i][1] + n[1]*Wd[i]*.05)
        e = (C[i][0] + n[0]*Wd[i]*.92 + tg[0]*Wd[i]*.35, C[i][1] + n[1]*Wd[i]*.92 + tg[1]*Wd[i]*.35)
        hd.append(f"M{f2(s)} L{f2(e)}")
    o.append(f'<path d="{" ".join(hd)}" stroke="{shade}" stroke-width="1" stroke-opacity=".8"/>')
    rim = [(C[i][0] + nrm[i][0]*sgn*Wd[i]*.62, C[i][1] + nrm[i][1]*sgn*Wd[i]*.62) for i in range(3, N+1)]
    o.append(f'<path d="M{" L".join(f2(p) for p in rim)}" fill="none" stroke="{hi}" stroke-width="1.5" stroke-linecap="round" stroke-opacity=".85"/>')
    ten = [(C[i][0] + nrm[i][0]*sgn*Wd[i]*.18, C[i][1] + nrm[i][1]*sgn*Wd[i]*.18) for i in range(6, N-2)]
    o.append(f'<path d="M{" L".join(f2(p) for p in ten)}" fill="none" stroke="{shade}" stroke-width=".8" stroke-opacity=".5"/>')
    hand(o, P, T[-1], w0 * .72, col, rng)

def perimeter_point(W, H, u, m=60):
    per = 2*(W + H); s = u * per
    if s < W: return (s, -m)
    s -= W
    if s < H: return (W + m, s)
    s -= H
    if s < W: return (W - s, H + m)
    return (-m, H - (s - W))

def blood(W, H, seed, name):
    rng = random.Random(seed)
    cx, cy, mn = W/2, H/2, min(W, H)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">',
         '<defs>',
         '<radialGradient id="bg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#000"/><stop offset=".35" stop-color="#050000"/><stop offset=".7" stop-color="#240202"/><stop offset="1" stop-color="#4a0505"/></radialGradient>',
         '<pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0 V7" stroke="#5a0606" stroke-width="1.1" stroke-opacity=".4"/></pattern>',
         '<radialGradient id="edgeG" cx=".5" cy=".5" r=".7"><stop offset=".35" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient>',
         f'<mask id="edges"><rect width="{W}" height="{H}" fill="url(#edgeG)"/></mask>',
         '<radialGradient id="vig" cx=".5" cy=".5" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>',
         '<radialGradient id="pool" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#140000"/><stop offset=".7" stop-color="#2e0101"/><stop offset="1" stop-color="#5e0606"/></radialGradient>',
         '</defs>',
         f'<rect width="{W}" height="{H}" fill="url(#bg)"/>',
         f'<rect width="{W}" height="{H}" fill="url(#hatch)" mask="url(#edges)"/>']
    counts = (16, 14, 10) if W > H else (14, 12, 9)
    for depth, cnt, ws, Ls in ((0, counts[0], 1.55, 1.25), (1, counts[1], 1.15, 1.0), (2, counts[2], .9, .82)):
        clear = mn * (.16, .2, .24)[depth]
        for i in range(cnt):
            E = perimeter_point(W, H, (i + rng.random()) / cnt + depth * .37 % 1)
            th = math.atan2(cy - E[1], cx - E[0]) + rng.uniform(-.45, .45)
            L = rng.uniform(.2, .36) * mn * Ls
            d_center = math.hypot(cx - E[0], cy - E[1])
            L = min(L, max(mn * .12, d_center - clear))  # ладони не лезут в колонку текста
            arm(o, E, th, L, rng.uniform(30, 46) * ws, depth, rng)
        if depth == 1:  # между слоями: тонкие потёки сверху и лужи
            for _ in range(5):
                x = rng.uniform(.04, .96) * W; Ld = rng.uniform(.08, .3) * H; s = rng.uniform(2.5, 6); r = s * 2.2
                y0 = Ld - math.sqrt(r*r - s*s)
                o.append(f'<path d="M{x-s*1.6:.1f} -10 C{x-s*1.5:.1f} {Ld*.3:.1f} {x-s:.1f} {Ld*.6:.1f} {x-s:.1f} {y0:.1f} A{r:.1f} {r:.1f} 0 1 0 {x+s:.1f} {y0:.1f} C{x+s:.1f} {Ld*.6:.1f} {x+s*1.5:.1f} {Ld*.3:.1f} {x+s*1.6:.1f} -10 Z" fill="#4a0303" stroke="#140000" stroke-width="1"/>')
                o.append(f'<path d="M{x-r*.45:.1f} {Ld-r*1.2:.1f} Q{x-r*.65:.1f} {Ld-r*.6:.1f} {x-r*.35:.1f} {Ld-r*.15:.1f}" stroke="#ff8a7a" stroke-opacity=".35" stroke-width="1.2" fill="none" stroke-linecap="round"/>')
            for _ in range(4):
                px, py = rng.choice([(rng.uniform(0, .25)*W, rng.uniform(.6, 1)*H), (rng.uniform(.75, 1)*W, rng.uniform(.6, 1)*H)])
                o.append(f'<path d="{blob(px, py, rng.uniform(60, 130), rng, sq=.55)}" fill="url(#pool)" stroke="#6e0808" stroke-width="1.2" stroke-opacity=".7"/>')
                o.append(f'<path d="M{px-30:.1f} {py-12:.1f} q24 -10 52 -4" stroke="#ffb0a0" stroke-opacity=".28" stroke-width="2" fill="none" stroke-linecap="round"/>')
    # брызги и влажная морось по краям
    for _ in range(9):
        px, py = perimeter_point(W, H, rng.random(), m=-rng.uniform(40, mn*.2))
        o.append(f'<path d="{blob(px, py, rng.uniform(8, 20), rng, n=8, irr=.35)}" fill="#6a0707"/>')
        for _ in range(rng.randint(8, 16)):
            a = rng.uniform(0, 2*math.pi); dd = rng.uniform(20, 120); rr = rng.uniform(1.2, 4.5)
            x, y = px + math.cos(a)*dd, py + math.sin(a)*dd
            o.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rr*1.8:.1f}" ry="{rr:.1f}" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})" fill="#7a0a0a"/>')
    buckets = {.3: [], .5: [], .75: []}
    for _ in range(420):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        if math.hypot((x-cx)/W, (y-cy)/H) < .28: continue
        r = rng.uniform(.5, 1.8)
        buckets[rng.choice(list(buckets))].append(f"M{x-r:.1f} {y:.1f}a{r:.1f} {r:.1f} 0 1 0 {2*r:.1f} 0a{r:.1f} {r:.1f} 0 1 0 {-2*r:.1f} 0")
    for op, ds in buckets.items():
        o.append(f'<path d="{"".join(ds)}" fill="#8b0d0d" fill-opacity="{op}"/>')
    for _ in range(26):  # влажные блики-точки
        x, y = perimeter_point(W, H, rng.random(), m=-rng.uniform(20, mn*.25))
        o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{rng.uniform(.8, 1.8):.1f}" fill="#ffc4b8" fill-opacity=".55"/>')
    o.append(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    o.append('</svg>')
    save(name, o)

blood(1600, 1000, 11, "blood-zone.svg")
blood(1000, 1700, 23, "blood-zone-portrait.svg")

# ───────────── Река Времени (бесшовная по горизонтали) ─────────────
def river(W=1600, H=1200, seed=5):
    rng = random.Random(seed)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none">',
         '<defs><linearGradient id="b1" x1="0" x2="1"><stop offset="0" stop-color="#3fd0c0" stop-opacity="0"/><stop offset=".3" stop-color="#3fd0c0"/><stop offset=".62" stop-color="#d8c47a"/><stop offset="1" stop-color="#3fd0c0" stop-opacity="0"/></linearGradient>',
         '<linearGradient id="b2" x1="0" x2="1"><stop offset="0" stop-color="#9fb8c8" stop-opacity="0"/><stop offset=".5" stop-color="#cfe0e8"/><stop offset="1" stop-color="#9fb8c8" stop-opacity="0"/></linearGradient></defs>']
    def curve(y0, A, k, ph, step=16):
        return [(x, y0 + A * math.sin(2*math.pi*k*x/W + ph)) for x in range(0, W + step, step)]
    y, i = 60, 0
    while y < H - 40:
        A = rng.uniform(18, 52); k = rng.choice([1, 1, 2, 3]); ph = rng.uniform(0, 6.28); th = rng.uniform(26, 70)
        top = curve(y, A, k, ph); bot = curve(y + th, A * rng.uniform(.8, 1.2), k, ph + rng.uniform(-.4, .4))
        d = "M" + " L".join(f"{x:.0f} {yy:.0f}" for x, yy in top) + " L" + " L".join(f"{x:.0f} {yy:.0f}" for x, yy in bot[::-1]) + " Z"
        o.append(f'<path d="{d}" fill="url(#{"b1" if i % 3 else "b2"})" opacity="{rng.uniform(.14, .27):.2f}"/>')
        y += rng.uniform(38, 78); i += 1
    for j in range(26):
        pts = curve(rng.uniform(20, H - 20), rng.uniform(14, 60), rng.choice([1, 2, 3]), rng.uniform(0, 6.28), 12)
        col = "#d8b565" if j % 2 else "#cfe0e8"
        o.append(f'<path d="M' + " L".join(f"{x:.0f} {yy:.0f}" for x, yy in pts) + f'" fill="none" stroke="{col}" stroke-opacity="{rng.uniform(.25, .5):.2f}" stroke-width="{rng.uniform(.8, 1.6):.1f}"/>')
    o.append('</svg>')
    save("river-zone.svg", o)
river()

# ───────────── Луна, звёзды, облака для зоны Покоя ─────────────
def moon(seed=3):
    rng = random.Random(seed); C, R = 300, 150
    o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">', '<defs>',
         '<radialGradient id="halo"><stop offset=".46" stop-color="#fff0cd" stop-opacity=".26"/><stop offset=".62" stop-color="#f0dcaa" stop-opacity=".09"/><stop offset="1" stop-color="#f0dcaa" stop-opacity="0"/></radialGradient>',
         '<radialGradient id="disc" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="#f6eed4"/><stop offset=".5" stop-color="#d6c89f"/><stop offset=".85" stop-color="#9b8c63"/><stop offset="1" stop-color="#6f6243"/></radialGradient>',
         '<linearGradient id="term" x1=".15" y1=".1" x2="1" y2=".95"><stop offset=".5" stop-color="#0a0500" stop-opacity="0"/><stop offset="1" stop-color="#0a0500" stop-opacity=".6"/></linearGradient>',
         f'<clipPath id="dc"><circle cx="{C}" cy="{C}" r="{R}"/></clipPath>', '</defs>',
         f'<circle cx="{C}" cy="{C}" r="300" fill="url(#halo)"/>',
         f'<circle cx="{C}" cy="{C}" r="{R}" fill="url(#disc)"/>', '<g clip-path="url(#dc)">']
    for _ in range(6):  # моря
        a = rng.uniform(0, 2*math.pi); d = rng.uniform(0, R*.6)
        o.append(f'<path d="{blob(C + math.cos(a)*d, C + math.sin(a)*d, rng.uniform(22, 55), rng, irr=.35)}" fill="#8a7b56" fill-opacity=".42"/>')
    for _ in range(300):  # зерно реголита
        a = rng.uniform(0, 2*math.pi); d = R * math.sqrt(rng.random())
        o.append(f'<circle cx="{C + math.cos(a)*d:.1f}" cy="{C + math.sin(a)*d:.1f}" r="{rng.uniform(.4, 1.3):.1f}" fill="{rng.choice(["#fff8e0", "#6f6243"])}" fill-opacity="{rng.uniform(.15, .45):.2f}"/>')
    for _ in range(24):  # кратеры: тень сверху-слева, свет на нижнем-правом краю
        a = rng.uniform(0, 2*math.pi); d = R * .85 * math.sqrt(rng.random()); rr = rng.uniform(3, 18)
        x, y = C + math.cos(a)*d, C + math.sin(a)*d
        o.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rr:.1f}" fill="#6a5c3c" fill-opacity=".38"/>')
        o.append(f'<path d="M{x+rr*math.cos(math.radians(-20)):.1f} {y+rr*math.sin(math.radians(-20)):.1f} A{rr:.1f} {rr:.1f} 0 0 1 {x+rr*math.cos(math.radians(120)):.1f} {y+rr*math.sin(math.radians(120)):.1f}" fill="none" stroke="#fffbe6" stroke-opacity=".5" stroke-width="{max(.6, rr*.16):.1f}"/>')
        o.append(f'<path d="M{x+rr*math.cos(math.radians(160)):.1f} {y+rr*math.sin(math.radians(160)):.1f} A{rr:.1f} {rr:.1f} 0 0 1 {x+rr*math.cos(math.radians(290)):.1f} {y+rr*math.sin(math.radians(290)):.1f}" fill="none" stroke="#3c2f18" stroke-opacity=".45" stroke-width="{max(.6, rr*.2):.1f}"/>')
    o.append(f'<rect x="{C-R}" y="{C-R}" width="{2*R}" height="{2*R}" fill="url(#term)"/></g>')
    o.append(f'<circle cx="{C}" cy="{C}" r="{R}" fill="none" stroke="#fff5d6" stroke-opacity=".35"/>')
    o.append('</svg>')
    save("moon.svg", o)
moon()

def stars(seed=9, S=800):
    rng = random.Random(seed)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}">']
    for _ in range(150):
        x, y, r = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(.35, 1.2)
        o.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.2f}" fill="{rng.choice(["#fffaf0", "#f1d48a", "#cfe0e8"])}" fill-opacity="{rng.uniform(.2, .8):.2f}"/>')
    for _ in range(7):  # пара звёзд с лучиками
        x, y = rng.uniform(0, S), rng.uniform(0, S)
        o.append(f'<path d="M{x-5:.0f} {y:.0f} H{x+5:.0f} M{x:.0f} {y-5:.0f} V{y+5:.0f}" stroke="#fffaf0" stroke-opacity=".45" stroke-width=".6"/><circle cx="{x:.0f}" cy="{y:.0f}" r="1.3" fill="#fffaf0"/>')
    o.append('</svg>')
    save("stars.svg", o)
stars()

def clouds(seed=4, W=1600, H=500):
    rng = random.Random(seed)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none">',
         '<defs><filter id="b" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="16"/></filter></defs>', '<g filter="url(#b)">']
    for _ in range(9):
        x, y = rng.uniform(0, W), rng.uniform(.25, .75) * H
        rx, ry = rng.uniform(150, 330), rng.uniform(18, 46)
        op = rng.uniform(.08, .2); col = rng.choice(["#cfc4a8", "#a89a7c", "#d8cfb8"])
        for dx in (-W, 0, W):  # копии по краям: шов при прокрутке не виден
            o.append(f'<ellipse cx="{x+dx:.0f}" cy="{y:.0f}" rx="{rx:.0f}" ry="{ry:.0f}" fill="{col}" fill-opacity="{op:.2f}"/>')
    o.append('</g></svg>')
    save("clouds.svg", o)
clouds()
