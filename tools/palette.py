#!/usr/bin/env python3
"""Paletas do GnoGlass e derivação de cores com contraste garantido (WCAG AA)."""
import argparse
import json
import sys
from pathlib import Path

AA = 4.5
# Vidro do Shell: a tinta cobre o desfoque com esta opacidade (lida por _glass-effects.scss via
# $glass_tint_alpha) e o desfoque escurece o fundo com este brilho (Shell.BlurEffect em extension/glass.js).
GLASS_TINT_ALPHA = 0.9
GLASS_BRIGHTNESS = 0.9
FIELDS = ('base', 'mantle', 'crust', 'text', 'subtext', 'accent', 'onAccent')


def load():
    return json.loads((Path(__file__).resolve().parent.parent / 'palettes.json').read_text('utf-8'))['variants']


def _rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def _hex(c):
    return '#%02x%02x%02x' % tuple(round(x) for x in c)


def _lum(h):
    def lin(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in _rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(hex_a, hex_b):
    hi, lo = sorted((_lum(hex_a), _lum(hex_b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def _mix(src, dst, t):
    return _hex(a + (b - a) * t for a, b in zip(_rgb(src), _rgb(dst)))


def glass_backdrops(base):
    """Os dois piores fundos efetivos do vidro: a tinta sobre preto puro e sobre branco puro (já
    escurecido pelo brilho do desfoque) atrás do menu."""
    black = _mix('#000000', base, GLASS_TINT_ALPHA)
    white = _mix(_mix('#000000', '#ffffff', GLASS_BRIGHTNESS), base, GLASS_TINT_ALPHA)
    return [black, white]


def _push(color, target, fixed, step):
    """Mistura `color` em direção a `target`, de `step` em `step`, até contrastar 4,5 com `fixed`
    (uma cor ou uma lista: contra todas)."""
    fixed = [fixed] if isinstance(fixed, str) else fixed
    worst = lambda c: min(contrast(c, f) for f in fixed)
    t = 0.0
    while worst(color if t == 0 else _mix(color, target, t)) < AA and t < 1:
        t = min(1.0, t + step)
    out = color if t == 0 else _mix(color, target, t)
    assert worst(out) >= AA, f'{color} não chega a 4,5 contra {fixed}'
    return out


def derive(v):
    d = {k: (v[k].lower() if k in FIELDS else v[k]) for k in v}
    on, acc = d['onAccent'], d['accent']
    if contrast(on, acc) >= AA:
        d['selected_bg'] = acc
    else:
        d['selected_bg'] = _push(acc, '#000000' if _lum(on) > 0.5 else '#ffffff', on, 0.01)
    d['dim_fg'] = _push(d['subtext'], d['text'], [d['base'], d['mantle']], 0.05)
    # Accent como cor de texto (links, .accent do libadwaita): o accent cru não chega a 4,5 em várias variantes.
    d['link'] = _push(acc, d['text'], [d['base'], d['mantle']], 0.02)
    # Texto dim dentro do vidro: a base efetiva é a tinta por cima do fundo, nos dois extremos.
    d['glass_dim_fg'] = _push(d['dim_fg'], d['text'], glass_backdrops(d['base']), 0.05)
    return d


def scss(v):
    d = derive(v)
    rows = [('base', 'base'), ('mantle', 'mantle'), ('crust', 'crust'), ('text', 'text'),
            ('subtext', 'subtext'), ('dim_fg', 'dim_fg'), ('link', 'link'), ('glass_dim_fg', 'glass_dim_fg'), ('accent', 'accent'),
            ('on_accent', 'onAccent'), ('selected_bg', 'selected_bg')]
    lines = ['// Gerado por tools/palette.py a partir de palettes.json. Não edite.',
             f"$variant: '{d['mode']}';"]
    lines += [f'$glass_{name}: {d[key]};' for name, key in rows]
    lines.append(f'$glass_tint_alpha: {GLASS_TINT_ALPHA};')
    return '\n'.join(lines) + '\n'


def main():
    p = argparse.ArgumentParser(prog='palette.py')
    sub = p.add_subparsers(dest='cmd', required=True)
    sub.add_parser('ids')
    g = sub.add_parser('get')
    g.add_argument('id')
    g.add_argument('field')
    sub.add_parser('scss').add_argument('id')
    sub.add_parser('json').add_argument('id')
    a = p.parse_args()
    variants = load()
    if a.cmd == 'ids':
        print('\n'.join(v['id'] for v in variants))
        return 0
    v = next((x for x in variants if x['id'] == a.id), None)
    if v is None:
        print(f'variante desconhecida: {a.id}', file=sys.stderr)
        return 3
    if a.cmd == 'get':
        d = derive(v)
        if a.field not in d:
            print(f'campo desconhecido: {a.field}', file=sys.stderr)
            return 1
        print(d[a.field])
    elif a.cmd == 'scss':
        sys.stdout.write(scss(v))
    else:
        print(json.dumps(derive(v), ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
