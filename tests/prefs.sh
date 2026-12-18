#!/bin/bash
# Renderiza extension/prefs.js sem sessão gráfica (Xvfb), como o GNOME 42 o abre, e confere o resultado.
# uso: bash tests/prefs.sh [saída-sem-.png]   (grava <saída>.png, com o app, e <saída>-sem-app.png)
# Nada toca o dconf (GSETTINGS_BACKEND=memory); a presença do app vem de um .desktop em XDG_DATA_HOME de teste.
set -u
cd "$(dirname "$0")/.."
export GIO_USE_VFS=local GVFS_DISABLE_FUSE=1  # nenhum gvfsd ativado (sobrevivia ao fim do teste)
for bin in gjs xvfb-run glib-compile-schemas; do command -v "$bin" >/dev/null || { echo "falta: $bin" >&2; exit 1; }; done
WORK=$(mktemp -d /tmp/gnoglass-prefs.XXXXXX); trap 'rm -rf "$WORK"' EXIT
OUT=${1:-$WORK/prefs}
SCHEMAS=$WORK/schemas; mkdir -p "$SCHEMAS" "$(dirname "$OUT")" "$WORK/com/applications" "$WORK/sem"
cp extension/schemas/*.xml "$SCHEMAS/"
glib-compile-schemas "$SCHEMAS" || exit 1
printf '[Desktop Entry]\nType=Application\nName=GnoGlass\nExec=true\n' > "$WORK/com/applications/io.github.luancomputacao.GnoGlass.desktop"
run() {  # run <png> <XDG_DATA_HOME>
    GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR=$SCHEMAS GSK_RENDERER=cairo XDG_DATA_HOME=$2 \
        timeout 60 xvfb-run -a -s "-screen 0 1600x1400x24" gjs tests/prefs/render.js "$PWD/extension" "$PWD/tests/prefs/stub" "$1" 2>&1 |
        grep -viE 'libEGL|dbus|portal|accessibility|^$'
}
echo "== com o app"; run "$OUT.png" "$WORK/com" | tee "$WORK/a.txt"
echo "== sem o app"; run "$OUT-sem-app.png" "$WORK/sem" | tee "$WORK/b.txt"
! grep -q 'PREFS-CHECK FALHOU' "$WORK"/[ab].txt &&
    grep -q 'botão Open GnoGlass: sim' "$WORK/a.txt" && grep -q 'link do repo: não' "$WORK/a.txt" &&
    grep -q 'botão Open GnoGlass: não' "$WORK/b.txt" && grep -q 'link do repo: sim' "$WORK/b.txt" &&
    echo "PREFS-CHECK ok"
