#!/usr/bin/env python3
"""Generate web/kiara-dark.css — COLOR-ONLY dark layer (v0.10.32).

Mohammad 2026-12-31: dark theme looked like a different UI from light.
Root cause: this generator used to re-issue EVERY rule of the old
kiara-app.html prototype (layout geometry included: .stage size,
.scr-native scale, nav geometry, the `*` reset) under html.kdark, while
the light theme is styled by the newer kiara-shell/home/pages/duel sheets.

Now: extract ONLY color-bearing declarations (background/color/border-color/
box-shadow/outline-color/fill/stroke/caret/text-decoration/custom props)
from ALL current stylesheets — kiara-app.html inline style, kiara-shell.css,
kiara-home.css, kiara-pages.css, kiara-duel.css — remap the palette to
warm charcoal (gold brand kept), scope under html.kdark. No width/height/
position/margin/padding/font/transform/display ever reaches the dark layer,
so dark is exactly the light UI with different colors. Rules already
authored for dark (selector contains .kdark) are skipped — they live in
their own sheets. @media (prefers-color-scheme: ...) is dropped: the
in-app toggle is the only theme authority (system dark must never darken
the light theme; see color-scheme in MANUAL + shell).

Run once per design update:  python3 web/build_dark.py
Output is committed; the Gradle task only injects the <link>.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "kiara-dark.css"
SOURCES = ["kiara-shell.css", "kiara-home.css", "kiara-pages.css", "kiara-duel.css"]

# ---- palette maps -----------------------------------------------------------
SURF = {  # backgrounds / panels / borders (bg-map)
    "#f7f6f3": "#161411", "#faf9f6": "#1d1a16", "#f8f7f2": "#1b1916",
    "#fffdf7": "#232019", "#fffdf8": "#232019", "#fffef9": "#232019",
    "#fffdf6": "#232019", "#fffeF9".lower(): "#161411",
    "#fcfbf6": "#201d17", "#f5f3ec": "#1b1915", "#f3f0e8": "#211e18",
    "#f0ebdd": "#2b2721", "#e9e2d0": "#302b23", "#efe8d8": "#302b23",
    "#e7e3d9": "#2e2a23", "#e5e2da": "#35312a", "#e0ddd5": "#36322b",
    "#dcd9d1": "#383329", "#d2d0c8": "#3b362d", "#cfcbc2": "#3b362d",
    "#d8d5cd": "#3b362d", "#ffffff": "#232019", "#fff": "#232019",
    "#f5f1e7": "#221e18", "#f1ede2": "#1e1a15", "#ebe5d8": "#2b2721",
    "#fef7cc": "#3a3117", "#ffe9a8": "#3d3418", "#fff6d8": "#383016",
    "#fff3d6": "#33290e", "#f1ead6": "#35301f", "#f3eedf": "#2b2721",
    "#e8e4dc": "#161411", "#ece6da": "#2b2721", "#ece6d8": "#2b2721",
    "#e5dfd3": "#35312a", "#efe9db": "#2b2721", "#f6e9e6": "#33231f",
    "#eaf7e2": "#24351c", "#fde8e4": "#3d211b",
    "#8a6d1f": "#e7b93c",
}
INK = {  # text / glyphs (fg-map)
    "#1c1a17": "#f0ede5", "#29261f": "#e9e5db", "#2e2a24": "#e9e5db",
    "#363535": "#454037", "#4a453c": "#d8d3c8", "#55503f": "#d0cabb",
    "#75705f": "#a9a395", "#6e675a": "#a9a395", "#70695d": "#a9a395",
    "#9c968b": "#918b7f", "#8b8578": "#9c968b", "#a09a8d": "#b3ac9e",
    "#5c564a": "#c2bcae", "#8a8578": "#a79e8c",
    "#ffffff": "#f0ede5", "#fff": "#f0ede5", "#fffdf7": "#f0ede5",
    # amber/brown ink on cream -> bright gold ink on charcoal
    "#664d00": "#ffd34d", "#7a5b00": "#ffd34d", "#b57e00": "#ffd34d",
    "#96690a": "#ffd34d", "#8a6d1f": "#e7b93c", "#4a3706": "#ffd34d",
    "#9b7a18": "#e7b93c", "#7a5a05": "#ffd34d", "#5c430b": "#ffd34d",
}
GOLD_KEEP = {"#fec60d", "#fece01", "#ffcf35", "#ffd34d", "#ffc24b", "#ff9a1f",
             "#f0a900", "#ffb700", "#fdce23", "#e7a902", "#ff6a00",
             "#ffb400", "#f5b301", "#ffc613", "#e4c55a", "#dfa806"}

# Gold cards are "islands": the card and everything inside it keep the light
# colours (dark ink on gold, white bubbles), so nothing there is re-mapped.
ISLAND_CLASSES = ("kp-hero", "kp-auth-hero", "kp-profile-hero", "kp-prog-hero",
                  "kp-goal-hero", "kp-time-hero", "kp-quiz-hero", "kp-help-hero",
                  "kp-topic-hero", "kp-saved", "kp-bookpage-hero", "kh-wotd", "kd-hero")
ISLAND = re.compile(r"\.(%s)(?![\w-])" % "|".join(ISLAND_CLASSES))

# properties allowed into the dark layer (color-bearing only)
BG_PROP = re.compile(r"^(background(-color|-image)?|border(-top|-right|-bottom|-left|-inline|-block)?(-color)?|box-shadow|fill|stroke|outline(-color)?|-webkit-text-decoration(-color)?|text-decoration-color|column-rule-color)$", re.I)
FG_PROP = re.compile(r"^(color|text-shadow|caret-color|-webkit-text-fill-color|accent-color)$", re.I)
# border/outline shorthands carry width+style: re-emit color only
SHORTHAND_COLOR = re.compile(r"^(border(-top|-right|-bottom|-left|-inline|-block)?|outline|column-rule)$", re.I)


def _lum(r, g, b):
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0


def map_hex(h: str, surf: bool) -> str:
    h6 = h.lower()
    if len(h6) == 4:
        h6 = "#" + "".join(c * 2 for c in h6[1:])
    if len(h6) != 7:
        return h
    if h6 in GOLD_KEEP:
        return h6
    table = SURF if surf else {**SURF, **INK}
    if h6 in table:
        return table[h6]
    # generic fallback so future palette additions still theme correctly:
    r, g, b = (int(h6[i:i + 2], 16) for i in (1, 3, 5))
    lum = _lum(r, g, b)
    if surf and lum > 0.72:  # light surface -> warm charcoal, keep tint order
        return "#232019" if lum > 0.9 else "#2b2721"
    if not surf and lum < 0.30 and max(r, g, b) - min(r, g, b) < 60:
        return "#e9e5db"  # dark neutral ink -> warm light ink
    return h6


def map_rgba(m: re.Match, surf: bool) -> str:
    body = m.group(0)
    vals = [v.strip() for v in body[body.find("(") + 1:body.rfind(")")].split(",")]
    if len(vals) < 3:
        return body
    try:
        r, g, b = (int(float(v)) for v in vals[:3])
        a = float(vals[3]) if len(vals) > 3 else 1.0
    except ValueError:
        return body
    key = (r, g, b)
    if key == (255, 255, 255):
        if surf:
            if a >= 0.85:
                return "rgba(42,38,31,%.2f)" % min(a, 0.95)
            return "rgba(240,237,229,%.2f)" % (a * 0.22)
        return "rgba(240,237,229,%.2f)" % a
    if key == (248, 247, 244):
        return "rgba(26,23,18,%.2f)" % min(a, 0.98)
    if key == (120, 105, 70):
        return "rgba(0,0,0,%.2f)" % min(a * 1.8, 0.55) if surf else body
    if key == (255, 150, 40):
        return "rgba(255,150,40,%.2f)" % (a * 0.55)
    if key == (255, 183, 0):
        return "rgba(255,183,0,%.2f)" % (a * 0.7)
    if surf and _lum(r, g, b) < 0.2 and a <= 0.15:
        return "rgba(240,237,229,%.2f)" % min(a * 1.6, 0.4)
    if surf and _lum(r, g, b) > 0.85 and a > 0.5:
        return "rgba(35,32,25,%.2f)" % a
    return body


HEX = re.compile(r"#[0-9a-fA-F]{3,8}\b")
RGBA = re.compile(r"rgba?\([^)]*\)")
GOLD_BG = re.compile(
    r"background[^;]*(?:fec60d|fece01|ffcf35|ffd34d|ffc24b|ff9a1f|f0a900|ffb700|"
    r"fdce23|e7a902|ff6a00|var\(--(?:kp-vivid|gold|ang)\b|255,\s*207,\s*53|255,\s*206,\s*1|255,\s*195,\s*0|255,\s*183,\s*0)", re.I)


def split_decls(body: str):
    out, buf, depth = [], "", 0
    for ch in body:
        if ch == ";" and depth == 0:
            out.append(buf); buf = ""
        else:
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            buf += ch
    out.append(buf)
    return out


def gold_kept(body: str) -> bool:
    for decl in split_decls(body):
        if ":" in decl and BG_PROP.match(decl.split(":", 1)[0].strip()):
            if GOLD_BG.search(decl):
                return True
    return False


def map_value(val: str, surf: bool) -> str:
    val = RGBA.sub(lambda m: map_rgba(m, surf), val)
    return HEX.sub(lambda m: map_hex(m.group(0), surf), val)


def extract_color(val: str):
    """Pull the color token out of a border/outline shorthand."""
    m = RGBA.search(val) or HEX.search(val)
    if m:
        return m.group(0)
    m = re.search(r"var\(--[\w-]+\)|currentColor|transparent", val)
    return m.group(0) if m else None


def map_body(body: str, keep_ink: bool = False) -> str:
    parts = []
    for decl in split_decls(body):
        if ":" not in decl:
            continue
        prop, val = decl.split(":", 1)
        pname = prop.strip().lower()
        if val.strip().lower().startswith("inherit"):
            continue  # light rule already inherits; a stronger dark copy would beat button colours
        if pname.startswith("--"):
            if pname in ("--ink", "--mut", "--kp-ink", "--kp-mut", "--kp-amber"):
                parts.append(prop.strip() + ":" + map_value(val, False))
            elif pname == "--dark":
                parts.append(prop.strip() + ":#454037")
            elif pname in ("--gold", "--gold-d", "--ang", "--kp-vivid"):
                continue  # brand gold identical in both themes
            elif HEX.search(val) or RGBA.search(val):
                parts.append(prop.strip() + ":" + map_value(val, True))
        elif SHORTHAND_COLOR.match(pname):
            col = extract_color(val)
            if col and "var(" not in col:
                base = pname if pname != "outline" else "outline"
                parts.append(base + "-color:" + map_value(col, True)
                             + (" !important" if "!important" in val else ""))
        elif BG_PROP.match(pname):
            if "url(" in val:
                continue  # image plates identical in both themes (MANUAL filters)
            parts.append(prop.strip() + ":" + map_value(val, True))
        elif FG_PROP.match(pname):
            # gold surface: say the light ink out loud, or a generic dark
            # rule / inherited ivory would win over it
            parts.append(prop.strip() + ":" + (val if keep_ink else map_value(val, False)))
        # everything else (layout/typography/motion) stays light-theme only
    return ";".join(parts)


def prefix_sel(sel: str):
    parts = []
    for p in sel.split(","):
        p = p.strip()
        if not p or ".kdark" in p or ISLAND.search(p):
            continue  # authored for dark already, or part of a gold island
        if p in (":root", "html"):
            parts.append("html.kdark")
        elif p in ("body", "html body"):
            parts.append("html.kdark body")
        elif p.startswith("html "):
            parts.append("html.kdark " + p[5:])
        else:
            parts.append("html.kdark " + p)
    return ", ".join(parts)


def transform(css: str) -> str:
    out, i, n = [], 0, len(css)
    while i < n:
        m = re.match(r"\s+", css[i:])
        if m:
            i += m.end(); continue
        if css.startswith("/*", i):
            j = css.find("*/", i)
            i = n if j < 0 else j + 2
            continue
        if css[i] == "@":
            j = css.find("{", i)
            semi = css.find(";", i)
            if j < 0 or (0 <= semi < j):
                i = (semi + 1) if semi >= 0 else n
                continue
            name = css[i:j].strip()
            depth, k = 0, j
            while k < n:
                if css[k] == "{":
                    depth += 1
                elif css[k] == "}":
                    depth -= 1
                    if depth == 0:
                        break
                k += 1
            # @keyframes/@font-face/@property: theme-independent, skip.
            # @media (prefers-color-scheme): dropped on purpose — the in-app
            # toggle alone decides the theme.
            if name.startswith(("@media", "@supports")) and "prefers-color-scheme" not in name:
                inner = transform(css[j + 1:k])
                if inner:
                    out.append(name + "{" + inner + "}")
            i = k + 1
            continue
        j = css.find("{", i)
        if j < 0:
            break
        sel = css[i:j].strip()
        depth, k = 0, j
        while k < n:
            if css[k] == "{":
                depth += 1
            elif css[k] == "}":
                depth -= 1
                if depth == 0:
                    break
            k += 1
        body = css[j + 1:k]
        psel = prefix_sel(sel) if sel else ""
        if psel:
            mapped = map_body(body, gold_kept(body))
            if mapped:
                out.append(psel + "{" + mapped + "}")
        i = k + 1
    return "\n".join(out)


ISLAND_SEL = ", ".join("html.kdark ." + c for c in ISLAND_CLASSES)

MANUAL = """
/* ---- manual dark adjustments (glyphs, chrome) ---- */
html.kdark { color-scheme: dark; }
html.kdark, html.kdark body { background: #161411 !important; }
html.kdark .chev { filter: brightness(0) invert(.87); }
html.kdark .nitem.active span { color: var(--gold) !important; }
html.kdark #scr-home .pill, html.kdark .gbtn, html.kdark #scr-quiz .qcoin,
html.kdark .mseg button.on, html.kdark #scr-remind .mtime.on,
html.kdark #scr-remind .mdays button.on { color: #29261F !important; }
html.kdark svg[fill="#1C1A17"] { fill: #F0EDE5; }
/* gold islands: light-theme variables and ink for everything inside */
%ISLANDS% {
  color: #1C1A17;
  --ink: #1C1A17; --mut: #75705F;
  --kp-ink: #1C1A17; --kp-mut: #8A8578; --kp-card: #FFF; --kp-bg: #FFFEF9;
  --kp-line: #F1EAD6; --kp-soft: #FFF3D6; --kp-amber: #B57E00;
}
html.kdark .kp-hero svg[fill="#1C1A17"] { fill: #1C1A17; }
html.kdark .kp-hero .chev { filter: none; }
html.kdark #scr-words .vsearch .vbg {
  filter: invert(.9) hue-rotate(180deg) saturate(.55) brightness(.88) drop-shadow(rgba(0,0,0,.5) 0 12px 16px);
}
html.kdark #scr-words .vfolder .vfac {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.8) drop-shadow(rgba(0,0,0,.5) 0 16px 18px);
}
html.kdark #scr-words .vboard { filter: invert(.9) hue-rotate(180deg) brightness(.8); }
html.kdark #scr-progress .phero .pbg {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.8) drop-shadow(rgba(0,0,0,.5) 0 18px 30px);
}
html.kdark #scr-progress .tile .tbg, html.kdark #scr-progress .wcard .tbg {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.8) drop-shadow(rgba(0,0,0,.5) 0 16px 26px);
}
html.kdark #scr-progress .discwrap .disc {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.8);
}
html.kdark #scr-home .week .day img.chip:not(#h-daytoday) {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.85);
}
html.kdark #scr-goal .gday img:not(.ktoday) {
  filter: invert(.9) hue-rotate(180deg) saturate(.5) brightness(.85);
}
"""

HEADER = """/* GENERATED by web/build_dark.py — do not edit by hand.
   COLOR-ONLY dark layer: same UI as light, only colors change.
   No layout properties belong in this file. */
"""


def main() -> int:
    html = (ROOT / "web" / "kiara-app.html").read_text(encoding="utf-8")
    chunks = ["\n".join(re.findall(r"<style[^>]*>(.*?)</style>", html, re.S))]
    for name in SOURCES:
        chunks.append((ROOT / "web" / name).read_text(encoding="utf-8"))
    dark = HEADER + "\n".join(transform(c) for c in chunks) + MANUAL.replace("%ISLANDS%", ISLAND_SEL)
    # hard guard: geometry must never leak back into the dark layer
    bad = re.findall(r"(?<![-\w])(width|height|min-width|max-width|min-height|max-height|"
                     r"margin|padding|position|top|left|right|bottom|inset|font-size|"
                     r"font-weight|transform|display|flex|gap|border-radius)\s*:", dark)
    if bad:
        print("REFUSING: layout properties in dark layer:", sorted(set(bad)))
        return 1
    OUT.write_text(dark, encoding="utf-8")
    print(f"kiara-dark.css: {len(dark) // 1024} KB, {dark.count('{')} rules -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
