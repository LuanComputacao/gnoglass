#!/bin/bash
# Compila todas as variantes e confere a saída. Sai != 0 na primeira falha.
set -euo pipefail
cd "$(dirname "$0")/.."
./build.sh
fail() { echo "FALHOU: $*" >&2; exit 1; }
for id in $(python3 tools/palette.py ids); do
  dir=dist/$(python3 tools/palette.py get "$id" dir)
  for f in index.theme gtk-3.0/gtk.css gtk-4.0/gtk.css gnome-shell/42/gnome-shell.css gnome-shell/44/gnome-shell.css colors.json; do
    [ -s "$dir/$f" ] || fail "$id: falta $f"
  done
  # Todo url() relativo do CSS gerado precisa existir em dist/.
  for css in "$dir"/gtk-3.0/gtk.css "$dir"/gtk-4.0/gtk.css "$dir"/gnome-shell/{42,44}/gnome-shell.css; do
    grep -o 'url("[^"]*")' "$css" | sed 's/url("\(.*\)")/\1/' | grep -v '^file:\|^resource:' | sort -u |
      while read -r rel; do [ -e "$(dirname "$css")/$rel" ] || fail "$id: $css aponta para $rel, que não existe"; done
  done
  # Transições do Liquid Glass: uma regra de button com `transition: all 200ms <ease_out>` e o
  # botão do switch com a mola.
  for gtk in gtk-3.0 gtk-4.0; do
    python3 - "$dir/$gtk/gtk.css" <<'PY' || fail "$id: $gtk/gtk.css sem transition de 200ms em button ou sem mola no switch"
import re, sys
css = open(sys.argv[1]).read()
rules = re.findall(r'([^{}]+)\{([^{}]*)\}', css)
ease = r'transition:\s*all 200ms cubic-bezier\(0\.25, 0\.46, 0\.45, 0\.94\)'
button = any(re.search(r'(^|[\s,>])button([\s,.:>{]|$)', sel) and re.search(ease, body) for sel, body in rules)
spring = any('slider' in sel and 'switch' in sel and re.search(r'transition:\s*all 250ms cubic-bezier\(0\.34, 1\.56, 0\.64, 1\)', body) for sel, body in rules)
sys.exit(0 if button and spring else 1)
PY
  done
  # Slider do Shell, nas 10 variantes: preenchimento (sobre o trilho, sobre a base) x trilho >= 3:1 (WCAG 1.4.11).
  for v in 42 44; do
    python3 - "$dir" "$v" <<'PY' || fail "$id: slider do shell $v com preenchimento x trilho < 3:1"
import json, re, sys
sys.path.insert(0, 'tools')
import palette
d, v = sys.argv[1:]
colors = json.load(open(f'{d}/colors.json'))
css = open(f'{d}/gnome-shell/{v}/gnome-shell.css').read()
def color(prop, under):  # compõe a cor (com alfa) sobre `under`
    m = re.search(r'\.slider\s*\{[^}]*?' + prop + r':\s*(rgba?\([^)]*\)|#[0-9a-fA-F]{6}|white)', css, re.S)
    assert m, prop
    c = m.group(1)
    if c == 'white': return '#ffffff'
    if c.startswith('#'): return c
    r, g, b, *a = [float(x) for x in re.findall(r'[\d.]+', c)]
    return palette._mix(under, palette._hex((r, g, b)), a[0] if a else 1)
trough = color('-barlevel-background-color', colors['base'])
fill = color('-barlevel-active-background-color', trough)
ratio = palette.contrast(fill, trough)
print(f"slider {d} {v}: {ratio:.2f}:1")
sys.exit(0 if ratio >= 3 else 1)
PY
  done
  # Contraste efetivo do CSS compilado (alfa e opacity compostos): links, texto sobre o accent, texto dim.
  python3 tests/css_contrast.py "$dir" >&2 || fail "$id: contraste do gtk.css abaixo de 4,5:1 (acima)"
  # Nenhuma imagem pode depender da cor de destaque: só SVG nos assets.
  if find "$dir" -name '*.png' | grep -q .; then fail "$id: há PNG em $dir"; fi
  # A cor da seleção derivada precisa estar no CSS.
  sel=$(python3 -c "import json,sys;print(json.load(open('$dir/colors.json'))['selected_bg'])")
  grep -qi "$sel" "$dir/gtk-3.0/gtk.css" || fail "$id: selected_bg $sel ausente do gtk-3.0"
  for v in 42 44; do
    grep -qi "$sel" "$dir/gnome-shell/$v/gnome-shell.css" || fail "$id: selected_bg $sel ausente do gnome-shell $v"
    grep -qi "$sel" "$dir/gnome-shell/$v/assets/toggle-on.svg" || fail "$id: toggle-on.svg do shell $v sem a cor de destaque"
  done
done
# extension/variants.js e o schema precisam espelhar palettes.json.
for id in $(python3 tools/palette.py ids); do
  grep -q "id: '$id', dir: '$(python3 tools/palette.py get "$id" dir)'" extension/variants.js || fail "$id ausente ou divergente em extension/variants.js"
  grep -q "<choice value=\"$id\"/>" extension/schemas/*.gschema.xml || fail "$id ausente das choices do schema"
done
glib-compile-schemas --strict --dry-run extension/schemas || fail "schema da extensão inválido"
# VERSION e o version-name da extensão andam juntos (o release confere de novo).
[ "$(cat VERSION)" = "$(python3 -c 'import json; print(json.load(open("extension/metadata.json"))["version-name"])')" ] ||
  fail "VERSION ($(cat VERSION)) difere do version-name de extension/metadata.json"
python3 -m unittest tests/test_palette.py
echo "build ok: $(python3 tools/palette.py ids | wc -l) variantes"
