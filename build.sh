#!/bin/bash
# Gera dist/<pasta>/ para cada variante de palettes.json (todas, ou só as dadas).
# uso: ./build.sh [ids...]
set -euo pipefail
cd "$(dirname "$0")"
SASSC=${SASSC:-sassc}
command -v "$SASSC" >/dev/null || { echo "falta o sassc: sudo apt install sassc" >&2; exit 2; }
ids=("$@"); [ ${#ids[@]} -gt 0 ] || mapfile -t ids < <(python3 tools/palette.py ids)
for id in "${ids[@]}"; do
  dir=dist/$(python3 tools/palette.py get "$id" dir)
  tmp=build/$id
  rm -rf "$dir" "$tmp"; mkdir -p "$dir"/gtk-3.0 "$dir"/gtk-4.0 "$tmp"
  python3 tools/palette.py scss "$id" > "$tmp/_palette.scss"
  python3 tools/palette.py json "$id" > "$dir/colors.json"
  for gtk in gtk-3.0 gtk-4.0; do
    "$SASSC" -t expanded -I "$tmp" -I src/sass "src/main/$gtk/gtk.scss" "$dir/$gtk/gtk.css" ||
      { echo "erro do sassc em $id ($gtk)" >&2; exit 1; }
    mkdir -p "$dir/$gtk/assets"
    cp -r src/assets/gtk/scalable "$dir/$gtk/assets/"
    cp src/assets/gtk/titlebutton/*.svg "$dir/$gtk/assets/"
  done
  # GNOME Shell: 42 (também serve ao 43) e 44. Os SVG com cor de destaque embutida
  # (checkbox, toggle, more-results) são recoloridos com selected_bg; nada de PNG.
  mode=$(python3 tools/palette.py get "$id" mode)
  sel=$(python3 -c "import json;print(json.load(open('$dir/colors.json'))['selected_bg'])")
  for v in 42 44; do
    assets=$dir/gnome-shell/$v/assets; mkdir -p "$assets"
    "$SASSC" -t expanded -I "$tmp" -I src/sass "src/main/gnome-shell/gnome-shell-$v.scss" "$dir/gnome-shell/$v/gnome-shell.css" ||
      { echo "erro do sassc em $id (gnome-shell $v)" >&2; exit 1; }
    cp src/assets/gnome-shell/common-assets/*.svg "$assets/"
    cp src/assets/gnome-shell/assets-$([ "$mode" = dark ] && echo Dark || echo Light)/*.svg "$assets/"
    for f in checkbox toggle-on more-results; do
      sed "s/#0860f2/$sel/Ig" "src/assets/gnome-shell/theme/$f.svg" > "$assets/$f.svg"
    done
  done
  label=$(python3 tools/palette.py get "$id" label)
  printf '[Desktop Entry]\nType=X-GNOME-Metatheme\nName=%s\nComment=GnoGlass — %s\nEncoding=UTF-8\n\n[X-GNOME-Metatheme]\nGtkTheme=%s\nMetacityTheme=%s\nButtonLayout=close,minimize,maximize:appmenu\n' \
    "$(basename "$dir")" "$label" "$(basename "$dir")" "$(basename "$dir")" > "$dir/index.theme"
done
echo "dist: ${#ids[@]} variante(s)"
