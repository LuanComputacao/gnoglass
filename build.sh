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
  label=$(python3 tools/palette.py get "$id" label)
  printf '[Desktop Entry]\nType=X-GNOME-Metatheme\nName=%s\nComment=Glass — %s\nEncoding=UTF-8\n\n[X-GNOME-Metatheme]\nGtkTheme=%s\nMetacityTheme=%s\nButtonLayout=close,minimize,maximize:appmenu\n' \
    "$(basename "$dir")" "$label" "$(basename "$dir")" "$(basename "$dir")" > "$dir/index.theme"
done
echo "dist: ${#ids[@]} variante(s)"
