#!/usr/bin/env python3
"""Isometric architecture diagrams for Aura (1920x1080).

Writes two HTML pages and renders each to a 2x PNG with headless Chrome:
  system-architecture.{html,png}  how Aura works, from monitoring stations to a wrist
  aws-architecture.{html,png}     which AWS service does what

Run:  python3 docs/architecture/gen_iso.py
"""
import html
import math
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
esc = html.escape
C = math.cos(math.radians(30))

# palette
VIOLET, PINK, TEAL, BLUE, ORANGE, YELLOW, NAVY = "#6d5ef5", "#ec4899", "#14b892", "#4f8ff7", "#f59e0b", "#fbbf24", "#1f1b4d"
RED, GREEN, GREY = "#e0474c", "#7aa116", "#9aa3b5"
# Indian AQI band colours (as on the map)
AQI = {"good": "#3fa34d", "sat": "#a3cf4a", "mod": "#f2c12e", "poor": "#f08a24", "vpoor": "#e0474c", "severe": "#8e2c48"}
# AWS service-category colours
LAMBDA, DDB, S3C, APIGW, SEC, INTEG, MGMT, LOC = "#f07b14", "#5a6cf0", "#6aa121", "#8c4fff", "#dd344c", "#e7157b", "#d6247a", "#0fa37f"


def shade(hexc, f):
    r, g, b = int(hexc[1:3], 16), int(hexc[3:5], 16), int(hexc[5:7], 16)
    if f < 1:
        r, g, b = int(r * f), int(g * f), int(b * f)
    else:
        r, g, b = int(r + (255 - r) * (f - 1)), int(g + (255 - g) * (f - 1)), int(b + (255 - b) * (f - 1))
    return f"#{r:02x}{g:02x}{b:02x}"


class Scene:
    def __init__(self, S=20.0, OX=960, OY=150, G=13, W=10, T=0.55):
        self.S, self.OX, self.OY, self.G, self.W, self.T = S, OX, OY, G, W, T
        self.out, self.labels, self.pipes, self.badges = [], [], [], []
        self.gid = 0

    # projection
    def P(self, X, Y, Z=0.0):
        return (self.OX + (X - Y) * C * self.S, self.OY + (X + Y) * 0.5 * self.S - Z * self.S)

    def pts(self, *ps):
        return " ".join(f"{x:.1f},{y:.1f}" for x, y in ps)

    def add(self, depth, svg):
        self.out.append((depth, svg))

    # primitives
    def box(self, X, Y, Z, w, d, h, color, top=None, depth=None):
        P, pts = self.P, self.pts
        top = top or shade(color, 1.35)
        s = (f'<polygon points="{pts(P(X+w,Y,Z),P(X+w,Y+d,Z),P(X+w,Y+d,Z+h),P(X+w,Y,Z+h))}" fill="{shade(color,0.8)}"/>'
             f'<polygon points="{pts(P(X,Y+d,Z),P(X+w,Y+d,Z),P(X+w,Y+d,Z+h),P(X,Y+d,Z+h))}" fill="{color}"/>'
             f'<polygon points="{pts(P(X,Y,Z+h),P(X+w,Y,Z+h),P(X+w,Y+d,Z+h),P(X,Y+d,Z+h))}" fill="{top}"/>')
        self.add(depth if depth is not None else X + Y + w + d + Z * 0.01, s)

    def cyl(self, X, Y, Z, r, h, color, bias=0.0, top=None, stroke=None):
        S = self.S
        cx, cy = self.P(X, Y, Z + h)
        bx, by = self.P(X, Y, Z)
        rx, ry = 1.2247 * r * S, 0.7071 * r * S
        st = f' stroke="{stroke}" stroke-width="1.5"' if stroke else ""
        s = (f'<path d="M{cx-rx:.1f},{cy:.1f} L{bx-rx:.1f},{by:.1f} A{rx:.1f},{ry:.1f} 0 0 0 {bx+rx:.1f},{by:.1f} L{cx+rx:.1f},{cy:.1f} Z" fill="{color}"{st}/>'
             f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{top or shade(color,1.4)}"{st}/>')
        self.add(X + Y + 2 * r + bias + Z * 0.01, s)

    def disk_stack(self, X, Y, r, n, color, gap=0.42, h=0.3):
        """A database: stacked disks."""
        for i in range(n):
            self.cyl(X, Y, i * gap, r, h, color if i % 2 == 0 else shade(color, 1.12), bias=i * 0.001)

    def glass(self, X, Y, Z, r, h, fill_h, color):
        self.cyl(X, Y, Z, r, fill_h, color)
        S = self.S
        cx, cy = self.P(X, Y, Z + h)
        bx, by = self.P(X, Y, Z)
        rx, ry = 1.2247 * r * S, 0.7071 * r * S
        s = (f'<path d="M{cx-rx:.1f},{cy:.1f} L{bx-rx:.1f},{by:.1f} A{rx:.1f},{ry:.1f} 0 0 0 {bx+rx:.1f},{by:.1f} L{cx+rx:.1f},{cy:.1f} Z" fill="#ffffff" fill-opacity="0.35" stroke="#d9d6f3"/>'
             f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="#ffffff" fill-opacity="0.6" stroke="#d9d6f3"/>')
        self.add(X + Y + 2 * r + 0.02, s)

    def sphere(self, X, Y, Z, r, color, bias=0.0):
        self.gid += 1
        x, y = self.P(X, Y, Z + r)
        g = f"g{self.gid}"
        s = (f'<defs><radialGradient id="{g}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="{shade(color,1.5)}"/>'
             f'<stop offset="1" stop-color="{shade(color,0.78)}"/></radialGradient></defs>'
             f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*self.S:.1f}" fill="url(#{g})"/>')
        self.add(X + Y + 2 * r + bias, s)

    def face_y(self, X0, Y0, Ztop, inner, depth):
        """Draw `inner` (local units: u along +X, v downward from Ztop) on the plane Y=Y0, facing the viewer's left."""
        S = self.S
        e, f = self.P(X0, Y0, Ztop)
        self.add(depth, f'<g transform="matrix({C*S:.3f},{0.5*S:.3f},0,{S:.3f},{e:.1f},{f:.1f})">{inner}</g>')

    def face_x(self, X0, Y0, Ztop, inner, depth):
        """Draw `inner` on the plane X=X0 (u runs towards -Y, v downward), facing the viewer's right."""
        S = self.S
        e, f = self.P(X0, Y0, Ztop)
        self.add(depth, f'<g transform="matrix({C*S:.3f},{-0.5*S:.3f},0,{S:.3f},{e:.1f},{f:.1f})">{inner}</g>')

    def face_top(self, X0, Y0, Z, inner, depth):
        """Draw `inner` lying on the plane Z (u along +X, w along +Y)."""
        S = self.S
        e, f = self.P(X0, Y0, Z)
        self.add(depth, f'<g transform="matrix({C*S:.3f},{0.5*S:.3f},{-C*S:.3f},{0.5*S:.3f},{e:.1f},{f:.1f})">{inner}</g>')

    def plate(self, gx, gy, tint="#fbfaff", edge="#dcd7f2", side="#e8e5f7", dashed=False):
        G, W, T, P, pts = self.G, self.W, self.T, self.P, self.pts
        X, Y = gx * G, gy * G
        dash = ' stroke-dasharray="7 6"' if dashed else ""
        s = (f'<polygon points="{pts(P(X+W,Y,0),P(X+W,Y+W,0),P(X+W,Y+W,-T),P(X+W,Y,-T))}" fill="{edge}"/>'
             f'<polygon points="{pts(P(X,Y+W,0),P(X+W,Y+W,0),P(X+W,Y+W,-T),P(X,Y+W,-T))}" fill="{side}"/>'
             f'<polygon points="{pts(P(X,Y,0),P(X+W,Y,0),P(X+W,Y+W,0),P(X,Y+W,0))}" fill="{tint}" stroke="{shade(edge,0.9)}" stroke-width="1.2"{dash}/>')
        self.add(-1000 + X + Y, s)

    def tag(self, X, Y, Z, text, dy=-10, accent=None):
        """Small single-line pill naming one object."""
        x, y = self.P(X, Y, Z)
        textw = len(text) * 8.5
        tw = textw + (38 if accent else 24)
        left, top = x - tw / 2, y + dy - 26
        dot = f'<circle cx="{left+14:.1f}" cy="{top+13:.1f}" r="4.5" fill="{accent}"/>' if accent else ""
        tx = left + (26 if accent else 12)
        self.labels.append(f'<g><rect x="{left:.1f}" y="{top:.1f}" width="{tw:.1f}" height="26" rx="13" fill="#fff" stroke="#e6e3f3" filter="url(#sh)"/>{dot}'
                           f'<text x="{tx:.1f}" y="{top+17.5:.1f}" class="tg" textLength="{textw:.1f}" lengthAdjust="spacingAndGlyphs">{esc(text)}</text></g>')

    def caption(self, gx, gy, title, sub, color, inset=1.6):
        """Plate caption near its front corner: name, one line of detail."""
        X, Y = gx * self.G + self.W - inset, gy * self.G + self.W - inset
        x, y = self.P(X, Y, 0)
        self.labels.append(f'<text x="{x:.1f}" y="{y-8:.1f}" text-anchor="middle" class="cap" style="fill:{color}">{esc(title)}</text>'
                           f'<text x="{x:.1f}" y="{y+10:.1f}" text-anchor="middle" class="csub">{esc(sub)}</text>')

    def pipe(self, points, color, n=None, at=0.5, dashed=False, Z=0.12):
        sp = [self.P(*p, Z) for p in points]
        d = "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in sp)
        da = ' stroke-dasharray="14 9"' if dashed else ""
        self.pipes.append(f'<g class="pipe"><path d="{d}" stroke="{color}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"{da}/>'
                          + ("" if dashed else f'<path d="{d}" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-dasharray="0 13" opacity="0.95"/>')
                          + "</g>")
        (ax, ay), (bx, by) = sp[-2], sp[-1]
        ang = math.atan2(by - ay, bx - ax)
        L, Wd = 15, 8
        p1 = (bx - L * math.cos(ang) + Wd * math.sin(ang), by - L * math.sin(ang) - Wd * math.cos(ang))
        p2 = (bx - L * math.cos(ang) - Wd * math.sin(ang), by - L * math.sin(ang) + Wd * math.cos(ang))
        self.pipes.append(f'<polygon points="{bx+4*math.cos(ang):.1f},{by+4*math.sin(ang):.1f} {p1[0]:.1f},{p1[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}" fill="{color}"/>')
        if n is not None:
            segs = [(sp[i], sp[i + 1]) for i in range(len(sp) - 1)]
            t = at * sum(math.dist(a, b) for a, b in segs)
            for a, b in segs:
                seg = math.dist(a, b)
                if t <= seg:
                    px, py = a[0] + (b[0] - a[0]) * t / seg, a[1] + (b[1] - a[1]) * t / seg
                    break
                t -= seg
            self.badges.append(f'<g class="badge"><circle cx="{px:.1f}" cy="{py:.1f}" r="16" fill="{NAVY}" stroke="#fff" stroke-width="3"/>'
                               f'<text x="{px:.1f}" y="{py+5.8:.1f}" text-anchor="middle" class="bn">{n}</text></g>')

    # composite objects
    def lambda_box(self, X, Y, w=1.5, h=1.5, color=LAMBDA, text="λ", size=0.95):
        self.box(X, Y, 0, w, w, h, color)
        self.face_y(X, Y + w, h, f'<text x="{w/2:.2f}" y="{h*0.72:.2f}" text-anchor="middle" font-size="{size}" font-weight="800" fill="#fff" font-family="Inter,system-ui">{esc(text)}</text>',
                    X + Y + 2 * w + 0.002)

    def monitor(self, X, Y, w, h, z0=0.5, frame="#2b2a4a", screen="#1e1d3a", inner="", stand=True):
        """Upright screen on the plane Y=const, with local drawing area w x h (units)."""
        if stand:
            self.box(X + w / 2 - 0.4, Y - 0.4, 0, 0.8, 0.8, z0, "#4b4a6b")
        self.box(X - 0.15, Y - 0.35, z0, w + 0.3, 0.35, h + 0.3, frame, top=shade(frame, 1.3))
        self.face_y(X, Y + 0.001, z0 + h + 0.15, f'<rect x="0" y="0" width="{w}" height="{h}" fill="{screen}"/>{inner}', X + Y + w + 0.5)

    def tower(self, X, Y, color, h=2.6):
        """A monitoring station: cabin + mast + sensor head."""
        self.box(X, Y, 0, 1.2, 1.2, 0.9, "#e9e7f5", top="#ffffff")
        self.box(X + 0.5, Y + 0.5, 0.9, 0.22, 0.22, h - 0.9, "#8a88a8")
        self.sphere(X + 0.61, Y + 0.61, h - 0.15, 0.32, color, bias=0.5)

    def satellite(self, X, Y, Z):
        self.box(X - 2.0, Y + 0.1, Z + 0.25, 1.6, 0.6, 0.05, BLUE, top="#7fb0ff", depth=X + Y + 3)
        self.box(X + 1.2, Y + 0.1, Z + 0.25, 1.6, 0.6, 0.05, BLUE, top="#7fb0ff", depth=X + Y + 3.1)
        self.box(X - 0.4, Y, Z, 1.0, 0.8, 0.8, "#c9cde0", top="#eef0f8", depth=X + Y + 3.05)

    def flame(self, X, Y, s=1.0):
        x, y = self.P(X, Y, 0)
        k = s * self.S
        self.add(X + Y + 1, f'<path d="M{x:.1f},{y-1.9*k:.1f} C{x+0.9*k:.1f},{y-1.1*k:.1f} {x+0.7*k:.1f},{y-0.2*k:.1f} {x:.1f},{y:.1f} C{x-0.7*k:.1f},{y-0.2*k:.1f} {x-0.8*k:.1f},{y-1.0*k:.1f} {x:.1f},{y-1.9*k:.1f} Z" fill="{ORANGE}"/>'
                             f'<path d="M{x:.1f},{y-1.0*k:.1f} C{x+0.4*k:.1f},{y-0.6*k:.1f} {x+0.35*k:.1f},{y-0.1*k:.1f} {x:.1f},{y:.1f} C{x-0.35*k:.1f},{y-0.1*k:.1f} {x-0.4*k:.1f},{y-0.6*k:.1f} {x:.1f},{y-1.0*k:.1f} Z" fill="#fde68a"/>')

    def watch(self, X, Y, aqi="382", color=AQI["vpoor"]):
        self.box(X + 0.35, Y - 0.25, 0, 1.0, 0.3, 0.6, "#3b3a5a")          # strap below
        self.box(X, Y - 0.35, 0.6, 1.7, 0.4, 2.0, "#2b2a4a", top="#4a4970")
        inner = (f'<rect x="0" y="0" width="1.4" height="1.7" rx="0.22" fill="#0b0b14"/>'
                 f'<circle cx="0.7" cy="0.78" r="0.5" fill="none" stroke="#3a3a4a" stroke-width="0.12"/>'
                 f'<path d="M0.2,0.78 A0.5,0.5 0 1 1 1.13,1.02" fill="none" stroke="{color}" stroke-width="0.13" stroke-linecap="round"/>'
                 f'<text x="0.7" y="0.9" text-anchor="middle" font-size="0.34" font-weight="800" fill="#fff" font-family="Inter,system-ui">{aqi}</text>'
                 f'<text x="0.7" y="1.52" text-anchor="middle" font-size="0.2" font-weight="700" fill="{color}" font-family="Inter,system-ui">POOR AIR AHEAD</text>')
        self.face_y(X + 0.15, Y + 0.051, 2.45, inner, X + Y + 2.5)

    def phone(self, X, Y):
        self.box(X, Y - 0.3, 0, 1.6, 0.3, 3.0, "#d9dbe6", top="#eef0f6")
        inner = ('<rect x="0" y="0" width="1.36" height="2.7" rx="0.15" fill="#f6f7fb"/>'
                 '<text x="0.15" y="0.45" font-size="0.3" font-weight="800" fill="#111" font-family="Inter,system-ui">Aura</text>'
                 '<rect x="0.12" y="0.7" width="1.12" height="0.8" rx="0.1" fill="#fff"/>'
                 '<circle cx="0.3" cy="0.95" r="0.1" fill="#22c55e"/>'
                 '<text x="0.48" y="1.0" font-size="0.17" font-weight="700" fill="#16a34a" font-family="Inter,system-ui">Connected</text>'
                 '<text x="0.2" y="1.3" font-size="0.12" fill="#555" font-family="Inter,system-ui">live CPCB / DPCC</text>'
                 '<rect x="0.12" y="1.7" width="1.12" height="0.5" rx="0.1" fill="#fff"/>')
        self.face_y(X + 0.12, Y + 0.001, 2.88, inner, X + Y + 2.3)

    def mini_city(self, X0, Y0, n=4, step=1.1, seed=7):
        cols = [AQI["vpoor"], AQI["poor"], AQI["mod"], AQI["vpoor"], AQI["poor"], AQI["severe"], AQI["mod"], AQI["poor"],
                AQI["sat"], AQI["vpoor"], AQI["poor"], AQI["mod"], AQI["poor"], AQI["vpoor"], AQI["mod"], AQI["poor"]]
        hs = [1.6, 0.9, 1.2, 2.2, 0.7, 1.4, 1.0, 1.8, 0.6, 1.3, 2.0, 0.8, 1.1, 1.5, 0.9, 1.2]
        k = 0
        for i in range(n):
            for j in range(n):
                self.box(X0 + i * step, Y0 + j * step, 0, 0.8, 0.8, hs[k % 16], "#d8d5e6", top=cols[(k * 5 + seed) % 16])
                k += 1


    def region(self, X0, Y0, X1, Y1, label, color=ORANGE, where="top"):
        """A floor outline grouping several plates (e.g. the AWS cloud boundary)."""
        P, pts = self.P, self.pts
        s = (f'<polygon points="{pts(P(X0,Y0,-0.62),P(X1,Y0,-0.62),P(X1,Y1,-0.62),P(X0,Y1,-0.62))}" fill="{color}" fill-opacity="0.045" '
             f'stroke="{color}" stroke-width="2.4" stroke-linejoin="round"/>')
        self.add(-3000, s)
        corner = {"top": (X0, Y0), "left": (X0, Y1), "right": (X1, Y0), "bottom": (X1, Y1)}[where]
        x, y = P(*corner, 0)
        tw = len(label) * 9.2 + 30
        ty = y - 58 if where == "top" else (y + 14 if where == "bottom" else y - 15)
        tx = x - tw / 2 if where in ("top", "bottom") else (x - tw - 14 if where == "left" else x + 14)
        self.labels.append(f'<g><rect x="{tx:.1f}" y="{ty:.1f}" width="{tw:.1f}" height="30" rx="15" fill="{color}"/>'
                           f'<text x="{tx+tw/2:.1f}" y="{ty+20.5:.1f}" text-anchor="middle" class="rg">{esc(label)}</text></g>')

    def render(self, kicker, title, sub, steps, legend, footnote=""):
        draw = "".join(s for _, s in sorted(self.out, key=lambda t: t[0]))
        svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080" role="img" aria-label="{esc(title)}">
<defs><filter id="sh" x="-10%" y="-30%" width="120%" height="170%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#5b4fd6" flood-opacity="0.13"/></filter></defs>
<style>
.tg{{font:650 14.5px Inter,system-ui,sans-serif;fill:#14122b}}
.cap{{font:800 18px Inter,system-ui,sans-serif;letter-spacing:.005em}} .csub{{font:500 13.5px Inter,system-ui,sans-serif;fill:#55546e}}
.rg{{font:800 14.5px Inter,system-ui,sans-serif;fill:#fff;letter-spacing:.03em}}
.bn{{font:800 16px Inter,system-ui,sans-serif;fill:#fff}}
</style>
<g>{draw}</g><g>{"".join(self.pipes)}</g><g>{"".join(self.labels)}</g><g>{"".join(self.badges)}</g>
</svg>'''
        step_html = "".join(f'<div class="st"><span class="cn">{i+1}</span><div><b>{esc(t)}</b><p>{d}</p></div></div>' for i, (t, d) in enumerate(steps))
        leg = "".join(
            f'<div class="li"><span class="sw" style="background:{"repeating-linear-gradient(90deg,"+c+" 0 9px,transparent 9px 14px)" if dash else c}"></span>{esc(t)}</div>'
            for t, c, dash in legend)
        foot = f'<div class="foot">{footnote}</div>' if footnote else ""
        return f'''<!doctype html><html><head><meta charset="utf-8"><title>{esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
*{{margin:0;padding:0;box-sizing:border-box}} body{{width:1920px;height:1080px;overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#14122b}}
#root{{position:relative;width:1920px;height:1080px;background:radial-gradient(1300px 820px at 64% 46%,#fdfcff,#f0eefa)}}
svg{{position:absolute;inset:0}}
.col{{position:absolute;left:50px;top:42px;width:470px}}
.kick{{font-weight:800;font-size:14px;letter-spacing:.15em;color:{ORANGE}}}
h1{{font-size:40px;font-weight:800;letter-spacing:-.02em;line-height:1.06;margin:10px 0 12px}}
.sub{{font-size:16px;line-height:1.45;color:#4b4a63;margin-bottom:18px}}
.sth{{font-weight:800;font-size:13px;letter-spacing:.14em;color:{VIOLET};margin-bottom:10px}}
.st{{display:flex;gap:11px;margin-bottom:9px}} .st b{{font-size:15.5px;font-weight:800}} .st p{{font-size:13.5px;line-height:1.36;color:#4b4a63;margin-top:1px}}
.cn{{width:27px;height:27px;border-radius:50%;background:{NAVY};color:#fff;font-size:14px;font-weight:800;display:grid;place-items:center;flex:none;margin-top:1px}}
.legend{{position:absolute;left:50px;bottom:34px;width:470px;background:#fff;border:1px solid #e6e3f3;border-radius:14px;padding:13px 18px;box-shadow:0 4px 18px rgba(91,79,214,.08)}}
.legend h3{{font-size:12.5px;letter-spacing:.14em;color:{VIOLET};margin-bottom:6px}}
.lg{{display:grid;grid-template-columns:1fr 1fr;column-gap:16px}} .li{{display:flex;align-items:center;gap:10px;font-size:13px;color:#3b3a52;margin:4px 0}}
.sw{{width:30px;height:7px;border-radius:4px;flex:none}}
.foot{{position:absolute;right:44px;bottom:36px;max-width:760px;text-align:right;font-size:14.5px;line-height:1.45;color:#4b4a63;background:#fff;border:1px solid #e6e3f3;border-radius:12px;padding:10px 16px;box-shadow:0 4px 18px rgba(91,79,214,.08)}}
.foot b{{color:#14122b}}
</style></head><body><div id="root">
{svg}
<div class="col"><div class="kick">{esc(kicker)}</div><h1>{esc(title)}</h1><div class="sub">{sub}</div>
<div class="sth">STEP BY STEP</div>{step_html}</div>
<div class="legend"><h3>WHAT THE PIPES CARRY</h3><div class="lg">{leg}</div></div>
{foot}
</div></body></html>'''


# ================================================================== SYSTEM: how Aura works
def system():
    s = Scene(S=31.0, OX=1252, OY=-14)
    hl = dict(tint="#efebff", edge="#cfc7f4", side="#e2dcfb")
    s.plate(1, 0); s.plate(0, 1); s.plate(1, 1, **hl); s.plate(2, 1); s.plate(1, 2)
    s.region(12.2, 12.2, 23.8, 23.8, "AWS · ap-south-1 (Mumbai)", where="left")

    # (1,0) government stations
    for (x, y, c) in [(14.4, 1.4, AQI["vpoor"]), (18.4, 1.2, AQI["poor"]), (14.8, 5.2, AQI["mod"]), (19.4, 5.0, AQI["vpoor"])]:
        s.tower(x, y, c)
    s.tag(17.6, 3.2, 3.4, "CPCB / DPCC monitors", dy=-6)
    s.caption(1, 0, "Government stations", "~70 live monitors · PM2.5 · PM10 · gases", AQI["vpoor"])

    # (0,1) satellites + model
    s.satellite(4.0, 14.6, 4.2)
    for (x, y) in [(1.8, 18.6), (3.0, 19.6), (1.6, 20.4)]:
        s.flame(x, y, 0.62)
    s.glass(6.4, 17.4, 0, 0.62, 2.4, 1.6, BLUE)
    s.glass(8.0, 17.4, 0, 0.62, 2.0, 1.1, TEAL)
    s.tag(4.0, 14.6, 5.2, "NASA FIRMS fires", dy=-4)
    s.tag(7.2, 17.4, 2.6, "CAMS model", dy=-6)
    s.caption(0, 1, "Satellites + model", "fires · wind · forecast", BLUE)

    # (1,1) Aura core
    cx, cy = 17.6, 17.4
    ring = [AQI["vpoor"], AQI["poor"], AQI["mod"], AQI["vpoor"], AQI["poor"], AQI["severe"], AQI["mod"], AQI["poor"], AQI["vpoor"],
            AQI["poor"], AQI["mod"], AQI["poor"], AQI["vpoor"], AQI["mod"], AQI["poor"], AQI["vpoor"], AQI["poor"]]
    for i, c in enumerate(ring[:12]):
        a = 2 * math.pi * i / 12
        s.sphere(cx + 2.05 * math.cos(a), cy + 2.05 * math.sin(a), 0.0, 0.3, c)
    for i, c in enumerate(ring[12:]):
        a = 2 * math.pi * i / 5 + 0.3
        s.sphere(cx + 0.9 * math.cos(a), cy + 0.9 * math.sin(a), 0.0, 0.3, c)
    x0, y0 = s.P(cx, cy, 0)
    s.add(cx + cy + 2.4, f'<ellipse cx="{x0:.1f}" cy="{y0-5:.1f}" rx="{3.1*s.S:.1f}" ry="{1.8*s.S:.1f}" fill="{VIOLET}" fill-opacity="0.07" stroke="{VIOLET}" stroke-opacity="0.45" stroke-width="2"/>')
    s.lambda_box(13.8, 13.6, 1.5, 1.6)
    s.disk_stack(21.6, 14.6, 0.75, 4, DDB)
    s.tag(17.6, 17.4, 1.2, "17 neighbourhoods", dy=-34)
    s.tag(14.5, 14.3, 1.7, "every 30 min", dy=-8)
    s.tag(21.6, 14.6, 1.6, "history", dy=-8)
    s.caption(1, 1, "Aura on AWS", "clean · fuse · forecast · keep", ORANGE)

    # (2,1) watch + phone
    s.watch(28.4, 15.6)
    s.phone(31.6, 16.0)
    s.tag(29.2, 15.4, 3.1, "Apple Watch", dy=-4)
    s.tag(32.4, 15.8, 3.1, "iPhone", dy=-4)
    s.caption(2, 1, "On your wrist", "trip · warning ahead · cleaner route", VIOLET)

    # (1,2) live map
    s.mini_city(14.0, 27.0, n=4, step=1.15)
    s.monitor(19.0, 29.8, 3.4, 2.1, z0=0.4, inner=(
        '<rect x="0.15" y="0.12" width="3.1" height="0.3" fill="#2d2c4f"/>'
        '<text x="0.25" y="0.34" font-size="0.21" font-weight="800" fill="#fff" font-family="Inter,system-ui">AURA · LIVE</text>'
        f'<rect x="0.2" y="0.6" width="0.9" height="0.55" rx="0.08" fill="{AQI["vpoor"]}"/><text x="0.65" y="0.98" text-anchor="middle" font-size="0.3" font-weight="800" fill="#fff" font-family="Inter,system-ui">382</text>'
        f'<rect x="1.25" y="0.6" width="0.9" height="0.55" rx="0.08" fill="{AQI["mod"]}"/><text x="1.7" y="0.98" text-anchor="middle" font-size="0.3" font-weight="800" fill="#fff" font-family="Inter,system-ui">142</text>'
        f'<rect x="2.3" y="0.6" width="0.9" height="0.55" rx="0.08" fill="{AQI["poor"]}"/><text x="2.75" y="0.98" text-anchor="middle" font-size="0.3" font-weight="800" fill="#fff" font-family="Inter,system-ui">269</text>'
        '<polyline points="0.3,1.85 0.8,1.65 1.3,1.75 1.8,1.45 2.3,1.5 2.8,1.3 3.2,1.55" fill="none" stroke="#7c6cf7" stroke-width="0.07"/>'))
    s.tag(16.0, 28.8, 2.4, "Live 3D map", dy=-6)
    s.caption(1, 2, "In your browser", "every neighbourhood · its stations · forecast", TEAL)

    # pipes
    s.pipe([(16.4, 9.4), (16.4, 13.6)], TEAL, 1, 0.45)
    s.pipe([(9.4, 15.4), (13.4, 15.4)], BLUE, 2, 0.45)
    s.pipe([(19.6, 16.2), (20.9, 15.2)], YELLOW, 3, 0.2)
    s.pipe([(15.8, 23.4), (15.8, 26.6)], VIOLET, 4, 0.5)
    s.pipe([(26.6, 14.6), (23.4, 14.6)], PINK, 5, 0.5)
    s.pipe([(23.4, 18.4), (26.6, 18.4)], ORANGE, 6, 0.5)
    s.pipe([(30.0, 23.3), (30.0, 24.6), (21.6, 24.6), (21.6, 26.7)], PINK, 7, 0.32, dashed=True)

    steps = [
        ("Measure", "Delhi's government stations report PM2.5, PM10 and gases; OpenAQ adds units."),
        ("Add context", "NASA satellites flag fires; the CAMS model adds wind and a forecast."),
        ("Fuse and keep", "Every 30 min Aura maps stations onto 17 neighbourhoods and keeps the history."),
        ("Show", "The 3D map colours each neighbourhood and lists the stations behind it."),
        ("Track", "On a trip the watch sends its position; Aura finds the zone."),
        ("Warn", "Poor air ahead taps the wrist, with a route that cuts exposure."),
        ("Share", "A paired watch appears live on the signed-in map."),
    ]
    legend = [("Measurements", TEAL, False), ("Fires + model forecast", BLUE, False), ("Kept history", YELLOW, False),
              ("Live data to the map", VIOLET, False), ("Trip position", PINK, False), ("Warning + cleaner route", ORANGE, False),
              ("Watch live on the map", PINK, True)]
    foot = "Every value says what it is: <b>measured</b>, <b>modelled</b> (no station nearby), <b>forecast</b> or <b>what-if</b>."
    return s.render("AURA · SYSTEM ARCHITECTURE", "From a government station to your wrist",
                    "Delhi's monitoring stations become a live, neighbourhood-level map and a warning on an Apple Watch.",
                    steps, legend, foot)


# ================================================================== AWS: which service does what
def aws():
    s = Scene(S=21.2, OX=985, OY=178)
    out = dict(tint="#f4f5f8", edge="#d7dae3", side="#e6e8ef", dashed=True)
    hl = dict(tint="#efebff", edge="#cfc7f4", side="#e2dcfb")
    s.plate(0, 0, **out); s.plate(1, 0); s.plate(2, 0, **hl); s.plate(3, 0)
    s.plate(0, 1, **out); s.plate(1, 1); s.plate(2, 1, **hl); s.plate(3, 1)
    s.plate(2, 2, **out)
    s.region(11.6, -1.4, 49.4, 24.0, "AWS Cloud · ap-south-1 (Mumbai)", where="bottom")

    # (0,0) open data — everything at the back
    s.tower(1.2, 1.2, AQI["vpoor"]); s.tower(3.8, 0.9, AQI["poor"])
    s.satellite(6.6, 2.2, 3.2)
    s.glass(1.6, 4.6, 0, 0.55, 1.9, 1.2, BLUE)
    s.flame(4.2, 5.0, 0.6)
    s.caption(0, 0, "Open data", "CPCB · OpenAQ · CAMS · FIRMS", "#6b7280", inset=1.8)

    # (1,0) ingestion
    s.cyl(15.6, 1.4, 0, 1.0, 0.45, INTEG)
    x, y = s.P(15.6, 1.4, 0.45)
    s.add(15.6 + 1.4 + 2.2, f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x:.1f}" y2="{y-10:.1f}" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'
                            f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{x+11:.1f}" y2="{y+4:.1f}" stroke="#fff" stroke-width="3" stroke-linecap="round"/>')
    s.lambda_box(18.6, 1.0, 1.9, 1.9)
    s.box(17.0, 5.8, 0, 0.9, 0.9, 0.6, SEC)
    s.tag(15.6, 1.4, 0.5, "EventBridge", dy=-14, accent=INTEG)
    s.tag(19.55, 1.95, 1.9, "λ AirIngest", dy=-12, accent=LAMBDA)
    s.tag(17.45, 6.25, 0.6, "SSM keys", dy=-12, accent=SEC)
    s.caption(1, 0, "Ingestion", "every 30 min", LAMBDA, inset=1.8)

    # (2,0) data
    s.disk_stack(28.4, 2.2, 0.95, 5, DDB)
    s.disk_stack(31.8, 1.6, 0.7, 4, shade(DDB, 1.15))
    s.cyl(31.6, 5.4, 0, 0.9, 1.0, S3C)
    s.cyl(31.6, 5.4, 1.0, 1.0, 0.12, shade(S3C, 0.85), bias=0.01)
    s.tag(29.4, 1.8, 2.1, "DynamoDB", dy=-12, accent=DDB)
    s.tag(31.6, 5.4, 1.2, "S3 archive", dy=-10, accent=S3C)
    s.caption(2, 0, "Data", "7-day history · archive", DDB, inset=1.8)

    # (3,0) operations
    s.monitor(40.2, 2.6, 2.8, 1.7, z0=0.3, inner=(
        '<polyline points="0.2,1.35 0.6,1.0 1.0,1.15 1.4,0.6 1.8,0.8 2.2,0.4 2.6,0.7" fill="none" stroke="#22c55e" stroke-width="0.08"/>'
        '<rect x="0.2" y="0.16" width="0.8" height="0.2" fill="#ff9900"/>'))
    s.sphere(45.4, 1.8, 0.0, 0.45, RED)
    for i in range(4):
        s.box(44.6, 4.6, i * 0.26, 1.7, 1.7, 0.2, "#9aa7c7" if i % 2 else "#b9c3dc")
    s.tag(41.6, 2.6, 2.4, "CloudWatch", dy=-10, accent=MGMT)
    s.tag(45.4, 1.8, 1.0, "alarms", dy=-10, accent=RED)
    s.tag(45.45, 5.45, 1.1, "CDK", dy=-8, accent="#6b7a99")
    s.caption(3, 0, "Operations", "alarms → email · X-Ray", MGMT, inset=1.8)

    # (0,1) browser
    s.monitor(2.4, 15.6, 3.6, 2.2, z0=0.4, inner=(
        f'<rect x="0.25" y="0.3" width="0.9" height="0.55" rx="0.08" fill="{AQI["vpoor"]}"/><rect x="1.3" y="0.3" width="0.9" height="0.55" rx="0.08" fill="{AQI["mod"]}"/>'
        f'<rect x="2.35" y="0.3" width="0.9" height="0.55" rx="0.08" fill="{AQI["poor"]}"/>'
        '<polyline points="0.3,1.85 0.8,1.6 1.3,1.75 1.8,1.4 2.3,1.45 2.8,1.25 3.3,1.5" fill="none" stroke="#7c6cf7" stroke-width="0.07"/>'))
    s.caption(0, 1, "Browser", "3D map · dashboard", "#6b7280", inset=1.8)

    # (1,1) website
    s.lambda_box(14.2, 13.8, 1.7, 1.7)
    s.cyl(18.6, 14.4, 0, 0.8, 0.8, S3C)
    s.box(17.2, 17.8, 0, 1.6, 1.6, 0.9, "#ece7ff", top="#f8f6ff")
    s.tag(15.05, 14.65, 1.7, "λ Next.js", dy=-10, accent=LAMBDA)
    s.tag(18.6, 14.4, 0.9, "S3 assets", dy=-10, accent=S3C)
    s.tag(18.0, 18.6, 0.9, "CloudFront (ready)", dy=-8, accent=APIGW)
    s.caption(1, 1, "Website", "Next.js, streamed", APIGW, inset=1.8)

    # (2,1) API & identity
    s.box(26.8, 13.6, 0, 0.5, 0.5, 2.0, APIGW); s.box(29.2, 13.6, 0, 0.5, 0.5, 2.0, APIGW)
    s.box(26.8, 13.6, 2.0, 2.9, 0.5, 0.45, APIGW)
    for x in (27.0, 28.3, 29.6, 30.9, 32.2):
        s.lambda_box(x, 16.6, 0.95, 0.95, size=0.6)
    s.box(32.4, 13.6, 0, 1.0, 1.0, 0.9, SEC)
    s.box(34.15, 17.95, 0, 0.28, 0.28, 0.85, shade(LOC, 0.8)); s.sphere(34.3, 18.1, 0.85, 0.38, LOC)
    s.tag(28.25, 13.85, 2.45, "API Gateway", dy=-10, accent=APIGW)
    s.tag(29.6, 17.1, 0.95, "5 API Lambdas", dy=-8, accent=LAMBDA)
    s.tag(32.9, 14.1, 0.9, "Cognito", dy=-8, accent=SEC)
    s.tag(34.3, 18.1, 1.6, "Location", dy=-8, accent=LOC)
    s.caption(2, 1, "API & identity", "24 routes · Cognito JWT", APIGW, inset=1.8)

    # (3,1) events & realtime
    s.box(39.8, 13.4, 0, 3.2, 0.8, 0.6, INTEG)
    for i in range(4):
        s.box(40.0 + i * 0.8, 16.4, 0, 0.55, 0.55, 0.55, shade(INTEG, 1.25))
    s.sphere(45.8, 13.6, 0.0, 0.62, VIOLET)
    s.sphere(45.8, 17.0, 0.0, 0.5, INTEG)
    s.tag(41.4, 13.8, 0.6, "EventBridge bus", dy=-8, accent=INTEG)
    s.tag(41.4, 16.7, 0.55, "SQS + DLQs", dy=-6, accent=INTEG)
    s.tag(45.8, 13.6, 1.25, "AppSync", dy=-8, accent=VIOLET)
    s.tag(45.8, 17.0, 1.0, "SNS", dy=-8, accent=INTEG)
    s.caption(3, 1, "Events & realtime", "batched · retried", INTEG, inset=1.8)

    # (2,2) watch + phone
    s.watch(28.0, 28.4)
    s.phone(31.2, 28.8)
    s.caption(2, 2, "Apple Watch + iPhone", "SwiftUI · pairs by code", "#6b7280", inset=1.8)

    # pipes (each crosses one gap, away from captions)
    s.pipe([(9.4, 4.0), (14.4, 4.0)], TEAL, 1, 0.45)
    s.pipe([(21.0, 3.6), (27.0, 3.6)], BLUE, 2, 0.5)
    s.pipe([(35.2, 5.6), (39.8, 5.6)], MGMT, None, dashed=True)
    s.pipe([(28.0, 9.4), (28.0, 13.0)], BLUE, 3, 0.45)
    s.pipe([(9.4, 16.6), (13.8, 16.6)], VIOLET, 4, 0.45)
    s.pipe([(20.2, 15.6), (26.4, 15.6)], VIOLET, None)
    s.pipe([(29.6, 26.4), (29.6, 19.2)], PINK, 5, 0.42)
    s.pipe([(35.2, 15.6), (39.4, 15.6)], INTEG, 6, 0.5)
    s.pipe([(41.0, 23.2), (41.0, 24.8), (5.0, 24.8), (5.0, 23.4)], VIOLET, 7, 0.16, dashed=True)
    s.pipe([(43.2, 23.2), (43.2, 29.6), (36.6, 29.6)], ORANGE, 8, 0.55, dashed=True)

    steps = [
        ("Pull", "EventBridge starts AirIngest every 30 min; keys from SSM; every call within our budgets."),
        ("Store", "The fused snapshot goes to DynamoDB (latest + 7 days) and S3 (archive)."),
        ("Read", "API Lambdas read one DynamoDB item; users never reach a data provider."),
        ("Browse", "The browser loads the Next.js site from Lambda, which calls the API."),
        ("Trip", "The watch calls the API with a Cognito token; Location supplies routes."),
        ("Emit", "Trip and alert events go through EventBridge into SQS, in small batches."),
        ("Sync", "AppSync Events moves the watch live on the signed-in dashboard."),
        ("Notify", "SNS pushes alerts to the watch through APNs."),
    ]
    legend = [("Open data in (HTTPS)", TEAL, False), ("Reads and writes", BLUE, False), ("Browser requests", VIOLET, False),
              ("Watch requests (JWT)", PINK, False), ("Domain events", INTEG, False), ("Metrics and logs", MGMT, True),
              ("Realtime to the dashboard", VIOLET, True), ("Push to the watch", ORANGE, True)]
    return s.render("AURA · AWS ARCHITECTURE", "Serverless on AWS, in Mumbai",
                    "13 AWS services in three CDK stacks. Mumbai, because CPCB's data service refused US regions and it is closest to Aura's users.",
                    steps, legend)


def write_and_render(name, page):
    path = os.path.join(HERE, f"{name}.html")
    with open(path, "w") as fh:
        fh.write(page)
    png = os.path.join(HERE, f"{name}.png")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1920,1080",
                    "--force-device-scale-factor=2", "--virtual-time-budget=4000", f"--screenshot={png}", f"file://{path}"],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print("wrote", png)


if __name__ == "__main__":
    write_and_render("system-architecture", system())
    write_and_render("aws-architecture", aws())
