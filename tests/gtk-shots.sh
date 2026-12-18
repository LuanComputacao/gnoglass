#!/bin/bash
# Captura cada variante em GTK3 e GTK4 (Xvfb). Usa gtk{3,4}-widget-factory quando instalados;
# senão, a galeria tests/gtk-gallery.js (gjs).
# uso: tests/gtk-shots.sh [saída=/tmp/gnoglass-shots]
set -euo pipefail
cd "$(dirname "$0")/.."
export GIO_USE_VFS=local GVFS_DISABLE_FUSE=1  # nenhum gvfsd ativado (sobrevivia ao fim do teste)
OUT=${1:-/tmp/gnoglass-shots}; mkdir -p "$OUT"
for b in xvfb-run import xdotool; do command -v $b >/dev/null || { echo "falta: $b (xvfb, imagemagick, xdotool)"; exit 2; }; done
if command -v gtk3-widget-factory >/dev/null && command -v gtk4-widget-factory >/dev/null; then
  cmd3=gtk3-widget-factory; cmd4=gtk4-widget-factory; kind=widget-factory
else
  command -v gjs >/dev/null || { echo "falta: gtk3/gtk4-widget-factory (gtk-3-examples, gtk-4-examples) ou gjs"; exit 2; }
  cmd3="gjs tests/gtk-gallery.js 3.0"; cmd4="gjs tests/gtk-gallery.js 4.0"; kind=gallery
fi
[ -d dist ] || { echo "rode ./build.sh antes"; exit 2; }
# Tema isolado: XDG_DATA_HOME temporário; nada do usuário é tocado.
TMPDATA=$(mktemp -d); trap 'rm -rf "$TMPDATA"' EXIT
# HOME e XDG_CONFIG_HOME isolados: o ~/.config/gtk-4.0/gtk.css do host (GnoGlass aplicado) vence o GTK_THEME.
mkdir -p "$TMPDATA/home" "$TMPDATA/config"
mkdir -p "$TMPDATA/themes"; ln -s "$PWD"/dist/* "$TMPDATA/themes/"
for id in $(python3 tools/palette.py ids); do
  dir=$(python3 tools/palette.py get "$id" dir)
  for n in 3 4; do
    cmd=cmd$n
    HOME=$TMPDATA/home XDG_CONFIG_HOME=$TMPDATA/config XDG_DATA_HOME=$TMPDATA GTK_THEME=$dir GSETTINGS_BACKEND=memory GSK_RENDERER=cairo NO_AT_BRIDGE=1 \
      xvfb-run -a -s "-screen 0 1400x900x24" bash -c '
        '"${!cmd}"' & pid=$!
        sleep 3
        # sem gerenciador de janelas a janela fica em backdrop: dá foco e passa o mouse no botão fechar
        # (GTK4 mostra os 3 glifos; GTK3 só o do botão sob o mouse)
        win=$(xdotool search --onlyvisible --pid $pid | head -1)
        xdotool windowfocus "$win" mousemove 100 40 || true
        sleep 0.3; xdotool mousemove 30 23 || true
        sleep 1
        import -window root "'"$OUT/$id-gtk$n.png"'"
        kill $pid' >/dev/null 2>&1 || echo "falhou: $id gtk$n" >&2
  done
done
echo "capturas ($kind) em $OUT"; ls "$OUT"
