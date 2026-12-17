#!/bin/bash
# Renderiza extension/prefs.js sem sessão gráfica (Xvfb), como o GNOME 42 o abre, e confere o resultado.
# uso: bash tests/prefs.sh [saída-sem-.png]   (grava <saída>.png e <saída>-user-themes.png)
# Nada toca o dconf: GSETTINGS_BACKEND=memory e um schema de teste para a User Themes.
set -u
cd "$(dirname "$0")/.."
OUT=${1:-/tmp/glass-prefs/prefs}
for bin in gjs xvfb-run glib-compile-schemas; do command -v "$bin" >/dev/null || { echo "falta: $bin" >&2; exit 1; }; done
SCHEMAS=$(mktemp -d /tmp/glass-prefs-schemas.XXXXXX); trap 'rm -rf "$SCHEMAS"' EXIT
mkdir -p "$(dirname "$OUT")"
cp extension/schemas/*.xml "$SCHEMAS/"
cat > "$SCHEMAS/org.gnome.shell.extensions.user-theme.gschema.xml" <<'XML'
<schemalist><schema id="org.gnome.shell.extensions.user-theme" path="/org/gnome/shell/extensions/user-theme/"><key name="name" type="s"><default>""</default></key></schema></schemalist>
XML
glib-compile-schemas "$SCHEMAS" || exit 1
run() {
    GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR=$SCHEMAS GSK_RENDERER=cairo \
        timeout 60 xvfb-run -a -s "-screen 0 1600x1400x24" gjs tests/prefs/render.js "$PWD/extension" "$PWD/tests/prefs/stub" "$1" ${2:-} 2>&1 |
        grep -viE 'libEGL|dbus|portal|accessibility|^$'
}
echo "== sem User Themes"; run "$OUT.png" | tee /tmp/glass-prefs-a.txt
echo "== com User Themes"; run "$OUT-user-themes.png" 1 | tee /tmp/glass-prefs-b.txt
! grep -q 'PREFS-CHECK FALHOU' /tmp/glass-prefs-a.txt /tmp/glass-prefs-b.txt &&
    grep -q 'aviso User Themes: não' /tmp/glass-prefs-a.txt && grep -q 'aviso User Themes: sim' /tmp/glass-prefs-b.txt &&
    grep -q 'switches: 5' /tmp/glass-prefs-a.txt && grep -q 'switch "Vidro fosco": sim' /tmp/glass-prefs-a.txt &&
    grep -q 'switch "Animações líquidas": sim' /tmp/glass-prefs-a.txt && grep -q 'liquid-glass=false' /tmp/glass-prefs-a.txt &&
    grep -q '10 itens' /tmp/glass-prefs-a.txt && grep -q 'após set_string(latte): "Catppuccin Latte (Claro' /tmp/glass-prefs-a.txt &&
    echo "PREFS-CHECK ok"
