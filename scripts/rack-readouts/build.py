"""Build the rack-display readout sprite sheet with Glaxnimate.

Each project gets a 192x48 looping readout (1.5 s, 12 frames at 8 fps).
Glaxnimate renders all fifteen as one tall animation; ffmpeg then tiles
the frames into a COLS x (FRAMES / COLS) grid of blocks so the sheet
stays under 4096 px wide for phone GPUs. Each block is the full stack of
rows (order follows ROWS below); the scene steps frames by UV offset.

Run where the Glaxnimate render extra is installed:
    python build.py <out-dir>
Writes <out-dir>/readouts.png and prints the layout.
"""

import base64
import json
import pathlib
import subprocess
import sys
import tempfile
import zipfile

from glaxnimate_mcp.render import render_media

W, H, LOOP, FPS = 192, 48, 1500, 8
FRAMES = LOOP * FPS // 1000
COLS = 6


def anim(target, prop, values, discrete=False, **extra):
    a = {"target_id": target, "property": prop, "values": values,
         "duration_ms": LOOP, "repeat_count": "indefinite", **extra}
    if discrete:
        a["calc_mode"] = "discrete"
    return a


def fill_in(ids, steps, on_at):
    """Discrete opacity: element i turns on at step on_at(i), off at loop end."""
    return [anim(t, "opacity", ["1" if k >= on_at(i) else "0" for k in range(steps)], True)
            for i, t in enumerate(ids)]


def econos():
    c = "#b58fe0"
    svg = (f'<line x1="52" y1="43" x2="136" y2="43" stroke="{c}" stroke-opacity="0.4" stroke-width="1.5"/>'
           f'<rect id="e1" x="62" y="22" width="16" height="20" fill="{c}"/>'
           f'<rect id="e2" x="86" y="12" width="16" height="30" fill="{c}" fill-opacity="0.75"/>'
           f'<rect id="e3" x="110" y="30" width="16" height="12" fill="{c}" fill-opacity="0.5"/>')
    hs = {"e1": [20, 32, 14, 26, 20], "e2": [30, 16, 26, 10, 30], "e3": [12, 24, 34, 18, 12]}
    out = []
    for t, h in hs.items():
        out += [anim(t, "height", [str(v) for v in h]), anim(t, "y", [str(42 - v) for v in h])]
    return svg, out


def ocaml_lob():
    c = "#ffab2e"
    asks = {"a1": [30, 42, 22, 36, 30, 26], "a2": [44, 30, 50, 40, 34, 44],
            "a3": [24, 36, 28, 18, 40, 24], "a4": [38, 22, 44, 30, 26, 38]}
    bids = {"b1": [36, 24, 40, 30, 44, 36], "b2": [20, 38, 26, 46, 22, 20],
            "b3": [46, 30, 36, 24, 40, 46], "b4": [28, 44, 20, 38, 32, 28]}
    ys = [7, 16, 25, 34]
    svg = '<line x1="96" y1="4" x2="96" y2="44" stroke="#ffffff" stroke-opacity="0.3"/>'
    svg += "".join(f'<rect id="{t}" x="98" y="{y}" width="{w[0]}" height="7" fill="{c}"/>'
                   for (t, w), y in zip(asks.items(), ys))
    svg += '<g transform="translate(94,0) scale(-1,1)">' + "".join(
        f'<rect id="{t}" x="0" y="{y}" width="{w[0]}" height="7" fill="{c}" fill-opacity="0.5"/>'
        for (t, w), y in zip(bids.items(), ys)) + "</g>"
    return svg, [anim(t, "width", [str(v) for v in w], True) for t, w in {**asks, **bids}.items()]


def qforge():
    c = "#ff5240"
    a = [(60, 12), (60, 24), (60, 36)]
    b = [(96, 18), (96, 30)]
    out = (132, 24)
    lines = [(p, q) for p in a for q in b] + [(q, out) for q in b]
    svg = f'<g stroke="{c}" stroke-opacity="0.35" stroke-width="1.2">' + "".join(
        f'<line x1="{p[0]}" y1="{p[1]}" x2="{q[0]}" y2="{q[1]}"/>' for p, q in lines) + "</g>"
    svg += f'<g fill="{c}">' + "".join(f'<circle cx="{x}" cy="{y}" r="3.5"/>' for x, y in a + b)
    svg += f'<circle cx="{out[0]}" cy="{out[1]}" r="4.5"/></g>'
    svg += '<circle id="q1" r="2.5" fill="#ffffff"/><circle id="q2" r="2.5" fill="#ffffff"/>'
    return svg, [
        anim("q1", "motion-path", [0, 1], motion_path="M60 12 L96 30 L132 24"),
        anim("q2", "motion-path", [0, 1], motion_path="M60 36 L96 18 L132 24"),
    ]


def micromatch():
    c, light = "#ff6b6b", "#ffc2c2"
    xs = [52 + 16 * i for i in range(6)]
    svg = f'<g fill="none" stroke="{c}" stroke-opacity="0.4">' + "".join(
        f'<rect x="{x}" y="17" width="14" height="14"/>' for x in xs) + "</g>"
    ids = [f"m{i}" for i in range(6)]
    svg += "".join(f'<rect id="{t}" x="{x}" y="17" width="14" height="14" fill="{c if i % 2 == 0 else light}"/>'
                   for i, (t, x) in enumerate(zip(ids, xs)))
    return svg, fill_in(ids, 8, lambda i: i + 1)


def staija():
    c = "#1fd99b"
    svg = (f'<path d="M52 42 H76 V32 H100 V22 H124 V12 H140" fill="none" stroke="{c}" stroke-width="2"/>'
           '<rect id="s1" width="8" height="8" fill="#ffffff"/>')
    return svg, [anim("s1", "translate", ["56 34", "80 24", "104 14", "128 4"], True)]


def studysprint():
    c = "#a6e22e"
    svg = (f'<line x1="72" y1="42" x2="120" y2="42" stroke="{c}" stroke-opacity="0.5" stroke-width="2"/>'
           f'<path id="st" d="M96 42 V14" stroke="{c}" stroke-width="3" fill="none" stroke-dasharray="28" stroke-dashoffset="28"/>'
           f'<path id="l1" d="M96 30 Q84 20 78 28 Q88 34 96 30Z" fill="{c}" opacity="0"/>'
           f'<path id="l2" d="M96 22 Q108 12 114 20 Q104 26 96 22Z" fill="{c}" opacity="0"/>')
    return svg, [anim("st", "stroke-dashoffset", ["28", "0", "0", "0"]),
                 anim("l1", "opacity", ["0", "0", "1", "1"]),
                 anim("l2", "opacity", ["0", "0", "0", "1"])]


def capitol_alpha():
    svg = ('<line x1="52" y1="18" x2="140" y2="18" stroke="#ffffff" stroke-opacity="0.35" stroke-dasharray="3 3"/>'
           '<path id="ca" d="M52 18 L64 15 L76 21 L88 19 L100 26 L112 24 L124 32 L140 36" pathLength="100" '
           'fill="none" stroke="#ff3b5c" stroke-width="2.2" stroke-dasharray="100" stroke-dashoffset="100"/>')
    return svg, [anim("ca", "stroke-dashoffset", ["100", "0", "0"])]


def datafest():
    c = "#6fb3bd"
    svg = (f'<line x1="66" y1="43" x2="126" y2="43" stroke="{c}" stroke-opacity="0.4"/>'
           f'<rect id="d1" x="74" y="42" width="16" height="0" fill="{c}" fill-opacity="0.5"/>'
           f'<rect id="d2" x="102" y="42" width="16" height="0" fill="{c}"/>')
    h1, h2 = [0, 10, 10, 10], [0, 12, 30, 30]
    return svg, [anim("d1", "height", [str(v) for v in h1]), anim("d1", "y", [str(42 - v) for v in h1]),
                 anim("d2", "height", [str(v) for v in h2]), anim("d2", "y", [str(42 - v) for v in h2])]


def linuxbenchhub():
    c = "#b06bff"
    rows = {"k1": (10, 1, [10, 50, 74, 80, 80]), "k2": (21, 0.7, [10, 62, 70, 72, 72]),
            "k3": (32, 0.45, [10, 40, 58, 86, 86])}
    svg = "".join(f'<rect id="{t}" x="52" y="{y}" width="10" height="7" fill="{c}" fill-opacity="{o}"/>'
                  for t, (y, o, _) in rows.items())
    return svg, [anim(t, "width", [str(v) for v in w]) for t, (_, _, w) in rows.items()]


def clearhash():
    c = "#3dff6a"
    pattern = [1, 0.4, 1, 1, 0.4, 1]
    xs = [58 + 12 * i for i in range(6)]
    svg = "".join(f'<rect x="{x}" y="10" width="10" height="8" fill="{c}" fill-opacity="{o}"/>'
                  for x, o in zip(xs, pattern))
    ids = [f"h{i}" for i in range(6)]
    svg += "".join(f'<rect id="{t}" x="{x}" y="26" width="10" height="8" fill="{c}" fill-opacity="{o}"/>'
                   for t, x, o in zip(ids, xs, pattern))
    svg += ('<path id="hc" d="M134 22 L139 27 L148 16" pathLength="100" fill="none" stroke="#ffffff" '
            'stroke-width="2.5" stroke-dasharray="100" stroke-dashoffset="100"/>')
    return svg, fill_in(ids, 8, lambda i: i + 1) + [
        anim("hc", "stroke-dashoffset", ["100"] * 7 + ["0"], True)]


def halberd():
    c = "#f5c542"
    shield = "M122 8 L136 13 V25 Q136 36 122 41 Q108 36 108 25 V13 Z"
    svg = (f'<path id="hf" d="{shield}" fill="{c}" fill-opacity="0"/>'
           f'<path d="{shield}" fill="none" stroke="{c}" stroke-width="2.2"/>'
           '<path id="ar" d="M50 25 H72 M65 18 L72 25 L65 32" fill="none" stroke="#ffffff" stroke-width="2.2"/>')
    return svg, [anim("ar", "translate", ["0 0", "34 0", "34 0"]),
                 anim("ar", "opacity", ["1", "1", "0", "0"], True),
                 anim("hf", "fill-opacity", ["0", "0", "0.6", "0"])]


def quarry():
    c = "#ff8a1f"
    path = "M52 32 H84 L90 8 L96 32 H140"
    svg = (f'<path d="{path}" fill="none" stroke="{c}" stroke-opacity="0.55" stroke-width="2"/>'
           f'<circle id="qd" r="3.5" fill="{c}"/>')
    return svg, [anim("qd", "motion-path", [0, 1], motion_path=path)]


def tcg_cabt_lab():
    c = "#2d7be5"
    svg = "".join(f'<g transform="translate({x},24)"><rect id="c{i}" x="-8" y="-12" width="16" height="24" rx="2" fill="{c}"/></g>'
                  for i, x in enumerate((72, 96, 120)))
    out = []
    for i in range(3):
        v = ["1 1"] * 5
        v[i + 1] = "0.05 1"
        out.append(anim(f"c{i}", "scale", v))
    return svg, out


def vgc_rulebreak():
    c = "#c8f542"
    ids = [f"v{i}" for i in range(8)]
    svg = "".join(f'<rect id="{t}" x="{56 + 10 * i}" y="17" width="7" height="14" fill="{c}"/>'
                  for i, t in enumerate(ids))
    # Pips run out right to left: pip i is lit while step < 8 - i.
    return svg, [anim(t, "opacity", ["1" if k < 8 - i else "0" for k in range(9)], True)
                 for i, t in enumerate(ids)]


def tradetell():
    svg = ('<path d="M52 32 L62 26 L72 30 L82 18 L92 22 L102 14 L112 20 L122 12 L132 18 L140 16" '
           'fill="none" stroke="#ee5a36" stroke-width="2"/>'
           '<line id="tp" x1="52" y1="6" x2="52" y2="42" stroke="#ffffff" stroke-opacity="0.85" stroke-width="1.5"/>')
    return svg, [anim("tp", "translate", ["0 0", "88 0"])]


ROWS = {
    "econos": econos, "ocaml-lob": ocaml_lob, "qforge": qforge, "micromatch": micromatch,
    "staija": staija, "studysprint": studysprint, "capitol-alpha": capitol_alpha,
    "datafest-2026": datafest, "linuxbenchhub": linuxbenchhub, "clearhash": clearhash,
    "halberd": halberd, "quarry": quarry, "tcg-cabt-lab": tcg_cabt_lab,
    "vgc-rulebreak": vgc_rulebreak, "tradetell": tradetell,
}


def main(out_dir: str) -> None:
    out = pathlib.Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    body, animations = "", []
    for row, build in enumerate(ROWS.values()):
        frag, anims = build()
        body += f'<g transform="translate(0,{row * H})">{frag}</g>'
        animations += anims
    total_h = H * len(ROWS)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {total_h}" width="{W}" height="{total_h}">{body}</svg>'
    scale = 2
    result = render_media(svg=svg, animations=animations, format="zip", width=W * scale,
                          height=total_h * scale, fps=FPS, duration_ms=LOOP)
    with tempfile.TemporaryDirectory() as tmp:
        archive = pathlib.Path(tmp) / "frames.zip"
        archive.write_bytes(base64.b64decode(result["data_base64"]))
        zipfile.ZipFile(archive).extractall(tmp)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i",
                        f"{tmp}/frame-%05d.png", "-vf", f"tile={COLS}x{FRAMES // COLS}",
                        "-frames:v", "1", str(out / "readouts.png")], check=True)
    print(json.dumps({"frames": FRAMES, "cols": COLS, "fps": FPS, "rows": list(ROWS), "cell": [W * scale, H * scale]}))


if __name__ == "__main__":
    main(sys.argv[1])
