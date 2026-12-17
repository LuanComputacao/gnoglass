#!/bin/bash
# Compila todas as variantes e confere a saída. Sai != 0 na primeira falha.
set -euo pipefail
cd "$(dirname "$0")/.."
./build.sh
fail() { echo "FALHOU: $*" >&2; exit 1; }
for id in $(python3 tools/palette.py ids); do
  dir=dist/$(python3 tools/palette.py get "$id" dir)
  for f in index.theme gtk-3.0/gtk.css gtk-4.0/gtk.css colors.json; do
    [ -s "$dir/$f" ] || fail "$id: falta $f"
  done
  # Todo url() relativo do CSS gerado precisa existir em dist/.
  for css in "$dir"/gtk-3.0/gtk.css "$dir"/gtk-4.0/gtk.css; do
    grep -o 'url("[^"]*")' "$css" | sed 's/url("\(.*\)")/\1/' | grep -v '^file:\|^resource:' | sort -u |
      while read -r rel; do [ -e "$(dirname "$css")/$rel" ] || fail "$id: $css aponta para $rel, que não existe"; done
  done
  # Nenhuma imagem pode depender da cor de destaque: só SVG nos assets.
  if find "$dir" -name '*.png' | grep -q .; then fail "$id: há PNG em $dir"; fi
  # A cor da seleção derivada precisa estar no CSS.
  sel=$(python3 -c "import json,sys;print(json.load(open('$dir/colors.json'))['selected_bg'])")
  grep -qi "$sel" "$dir/gtk-3.0/gtk.css" || fail "$id: selected_bg $sel ausente do gtk-3.0"
done
python3 -m unittest tests/test_palette.py
echo "build ok: $(python3 tools/palette.py ids | wc -l) variantes"
