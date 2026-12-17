#!/usr/bin/env python3
"""Contraste efetivo (alfa e opacity compostos sobre o fundo) do gtk.css COMPILADO: links, texto
sobre o accent e texto dim. uso: css_contrast.py <dist/Variante>. Sai != 0 se algo ficar < 4,5."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import palette

AA = 4.5


def parse_color(c, under, named):
    c = c.strip()
    if c.startswith('@'): return parse_color(named[c[1:]], under, named)
    if c.startswith('#'): return c.lower()
    if c in ('white', 'black'): return {'white': '#ffffff', 'black': '#000000'}[c]
    m = re.match(r'rgba?\(([^)]*)\)$', c)
    assert m, f'cor não suportada: {c}'
    r, g, b, *a = [float(x) for x in re.split(r'[,\s]+', m.group(1).strip())]
    return palette._mix(under, palette._hex((r, g, b)), a[0] if a else 1)


def rules(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    named = dict(re.findall(r'@define-color\s+(\w+)\s+([^;]+);', css))
    return named, [(s.strip(), b) for s, b in re.findall(r'([^{};]+)\{([^{}]*)\}', css)]


def decl(body, prop):
    m = re.findall(r'(?:^|;|\s)' + prop + r':\s*([^;]+)', body)
    return m[-1].strip() if m else None


def effective_color(rs, named, sel_re, bg, default='#000000'):
    """Cor (já composta com `opacity` sobre bg) da última regra cujo seletor casa `sel_re`."""
    color, opacity, matched = default, None, False
    for sel, body in rs:
        if any(re.fullmatch(sel_re, s.strip()) for s in sel.split(',')):
            matched = True
            color = decl(body, 'color') or color
            o = decl(body, 'opacity')
            opacity = float(o) if o else opacity
    assert matched, f'sem regra para {sel_re}'
    fg = parse_color(color, bg, named)
    return palette._mix(bg, fg, 1 if opacity is None else opacity)


def effective_bg(rs, named, sel_re, bg):
    out = None
    for sel, body in rs:
        if any(re.fullmatch(sel_re, s.strip()) for s in sel.split(',')):
            c = decl(body, 'background-color')
            out = parse_color(c.replace('!important', ''), bg, named) if c else out
    assert out, f'sem background-color para {sel_re}'
    return out


def shell_accent(d, v, colors, base):
    """Varre toda regra do CSS do Shell cujo fundo e do accent (contraste com o accent < 1,3 ou == selected_bg) e confere
    color x background-color e selected-color x selection-background-color/selected-background-color.
    Fora do teste (limites): :grayed (tecla indisponivel, equivale a disabled), .window-close/.screenshot-ui-close-button (vermelho fixo, nao accent; branco sobre ele < 4,5 e outro assunto), regra sem `color` proprio (a cor herdada nao e confiavel), :insensitive/:disabled,
    fundos que nao sao cor solida/rgba (transparent, gradient, RGB(#x, n%), gray), `color` em outra regra do cascade."""
    named, rs = rules((d / 'gnome-shell' / v / 'gnome-shell.css').read_text())
    out, seen = [], 0
    pairs = (('color', 'background-color'), ('selected-color', 'selection-background-color'),
             ('selected-color', 'selected-background-color'))
    for sel, body in rs:
        sels = [s.strip() for s in sel.split(',') if not re.search(r':(insensitive|disabled|grayed)|window-close|close-button', s)]
        if not sels: continue
        icon = any(re.search(r'StIcon|-icon|\.icon', s) for s in sels)
        for fp, bp in pairs:
            f, b = decl(body, fp), decl(body, bp)
            if not (f and b): continue
            try:
                bgc = parse_color(b.replace('!important', ''), base, named)
                fgc = parse_color(f.replace('!important', ''), bgc, named)
            except (AssertionError, KeyError, ValueError, TypeError):
                continue
            if not (palette.contrast(bgc, colors['accent']) < 1.3 or bgc == colors['selected_bg'].lower()): continue
            seen += 1
            r, need = palette.contrast(fgc, bgc), 3.0 if icon else AA
            if r < need:
                out.append(f"{d.name} shell {v} [{fp}/{bp}] {' | '.join(sels)[:80]}: {r:.2f}:1 < {need} ({fgc} sobre {bgc})")
    assert seen, f'{d.name} shell {v}: nenhuma regra de accent encontrada (criterio quebrado)'
    return out


def main(d):
    d = Path(d)
    colors = json.loads((d / 'colors.json').read_text())
    base, mantle = colors['base'], colors['mantle']
    bad = []

    def check(what, fg, *bgs):
        for bg in bgs:
            r = palette.contrast(fg, bg)
            if r < AA: bad.append(f'{d.name} {what}: {r:.2f}:1 ({fg} sobre {bg})')

    for gtk in ('gtk-3.0', 'gtk-4.0'):
        named, rs = rules((d / gtk / 'gtk.css').read_text())
        check(f'{gtk} link', effective_color(rs, named, r'link|\*:link', base), base, mantle)
        for sel in (r'\.dim-label', r'headerbar \.subtitle'):
            check(f'{gtk} {sel}', effective_color(rs, named, sel, base, colors['text']), base, mantle)
        if gtk == 'gtk-4.0':
            check('gtk-4.0 row label.subtitle', effective_color(rs, named, r'row label\.subtitle', base, colors['text']), base, mantle)
            check('gtk-4.0 placeholder', effective_color(rs, named, r'entry > text > placeholder', base, colors['text']), base, mantle)
            check('gtk-4.0 accent_color (libadwaita .accent)', parse_color('@accent_color', base, named), base, mantle)
            # texto sobre o accent: libadwaita (accent_fg/accent_bg) e seleção
            check('gtk-4.0 accent_fg/accent_bg', parse_color('@accent_fg_color', base, named), parse_color('@accent_bg_color', base, named))
        check(f'{gtk} selected_fg/selected_bg', parse_color('@theme_selected_fg_color', base, named), parse_color('@theme_selected_bg_color', base, named))
        check(f'{gtk} button.suggested-action',
              effective_color(rs, named, r'button\.suggested-action', base, colors['text']),
              effective_bg(rs, named, r'button\.suggested-action', base))
    # CSS do Shell 42 (também usado no 43) e 44: toggle rápido ligado, texto x fundo.
    for v in ('42', '44'):
        named, rs = rules((d / 'gnome-shell' / v / 'gnome-shell.css').read_text())
        sels = [r'\.quick-toggle:checked' + s for s in ('', ':hover', ':active')]
        sels += [r'\.quick-toggle-menu \.header \.icon\.active'] if v == '42' else \
                [r'\.quick-menu-toggle \.quick-toggle-arrow:checked' + s for s in ('', ':hover', ':active')]
        for sel in sels:
            check(f'shell {v} {sel}', effective_color(rs, named, sel, base, colors['text']), effective_bg(rs, named, sel, base))
    for v in ('42', '44'):
        bad += shell_accent(d, v, colors, base)
    print(f'{d.name}: contraste ok' if not bad else '\n'.join(bad))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
