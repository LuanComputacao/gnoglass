#!/bin/bash
# Renderiza extension/prefs.js sem sessão gráfica (Xvfb), como o GNOME 42 o abre, e confere o resultado.
# uso: bash tests/prefs.sh [saída-sem-.png]   (grava <saída>.png, <saída>-user-themes.png e <saída>-pop.png)
# Nada toca o dconf: GSETTINGS_BACKEND=memory e um schema de teste para a User Themes. A presença do
# pop-cosmic vem de pastas de teste (GLASS_THEME_SYSTEM_EXT_DIR e XDG_DATA_HOME), não do host.
set -u
cd "$(dirname "$0")/.."
export GIO_USE_VFS=local GVFS_DISABLE_FUSE=1  # nenhum gvfsd ativado (sobrevivia ao fim do teste)
for bin in gjs xvfb-run glib-compile-schemas; do command -v "$bin" >/dev/null || { echo "falta: $bin" >&2; exit 1; }; done
WORK=$(mktemp -d /tmp/glass-prefs.XXXXXX); trap 'rm -rf "$WORK"' EXIT
OUT=${1:-$WORK/prefs}
SCHEMAS=$WORK/schemas; mkdir -p "$SCHEMAS" "$(dirname "$OUT")" "$WORK/sys-plain" "$WORK/sys-pop/pop-cosmic@system76.com" "$WORK/data"
cp extension/schemas/*.xml "$SCHEMAS/"
cat > "$SCHEMAS/org.gnome.shell.extensions.user-theme.gschema.xml" <<'XML'
<schemalist><schema id="org.gnome.shell.extensions.user-theme" path="/org/gnome/shell/extensions/user-theme/"><key name="name" type="s"><default>""</default></key></schema></schemalist>
XML
glib-compile-schemas "$SCHEMAS" || exit 1
run() {  # run <png> <user-themes: 1|""> <pasta de extensões do sistema>
    GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR=$SCHEMAS GSK_RENDERER=cairo GLASS_THEME_SYSTEM_EXT_DIR=$3 XDG_DATA_HOME=$WORK/data \
        timeout 60 xvfb-run -a -s "-screen 0 1600x1400x24" gjs tests/prefs/render.js "$PWD/extension" "$PWD/tests/prefs/stub" "$1" "$2" 2>&1 |
        grep -viE 'libEGL|dbus|portal|accessibility|^$'
}
echo "== sem User Themes"; run "$OUT.png" "" "$WORK/sys-plain" | tee "$WORK/a.txt"
echo "== com User Themes"; run "$OUT-user-themes.png" 1 "$WORK/sys-plain" | tee "$WORK/b.txt"
echo "== com pop-cosmic"; run "$OUT-pop.png" "" "$WORK/sys-pop" | tee "$WORK/c.txt"
! grep -q 'PREFS-CHECK FALHOU' "$WORK"/[abc].txt &&
    grep -q 'aviso User Themes: não' "$WORK/a.txt" && grep -q 'aviso User Themes: sim' "$WORK/b.txt" &&
    grep -q 'switches: 5' "$WORK/a.txt" && grep -q 'switch "Vidro fosco": sim' "$WORK/a.txt" &&
    grep -q 'switch "Animações líquidas": sim' "$WORK/a.txt" && grep -q 'liquid-glass=false' "$WORK/a.txt" &&
    grep -q '10 itens' "$WORK/a.txt" && grep -q 'após set_string(latte): "Catppuccin Latte (Claro' "$WORK/a.txt" &&
    grep -q 'relógio: switch sensível, nota do Pop: não' "$WORK/a.txt" &&
    grep -q 'relógio: switch insensível, nota do Pop: sim' "$WORK/c.txt" &&
    echo "PREFS-CHECK ok"
