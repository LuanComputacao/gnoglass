#!/bin/bash
# Roda a extensão glass-theme num GNOME Shell aninhado 100% isolado e captura a tela a cada
# "GGC-SHOT <nome>" que o harness logar. Nada toca o dconf, ~/.themes ou as extensões reais.
#
# uso: bash tests/nested.sh tests/harness/shell.js
# env: GGC_THEMES=id1,id2 limita as variantes; GGC_WITHOUT_POP=1 habilita só a glass-theme; SASSC=... para gerar dist/ se faltar.
# saída: $ROOT/shots/*.png (ROOT impresso no fim) e as linhas GGC-* do log.
# Padrão: Shell headless num monitor virtual (GPU quando há). Nenhuma janela aparece, nada toma o mouse ou o
# teclado do usuário, e o próprio Shell grava as capturas (Shell.Screenshot).
# GGC_ON_SCREEN=1: janela aninhada na sessão X11 atual, para assistir; a captura usa "import".
set -u
cd "$(dirname "$0")/.."
HARNESS=${1:?uso: bash tests/nested.sh tests/harness/<nome>.js}
UUID=glass-theme@luancomputacao
SIZE=1344x756
for bin in gnome-shell dbus-run-session convert glib-compile-schemas dconf ${GGC_ON_SCREEN:+xwininfo import}; do
    command -v "$bin" >/dev/null || { echo "falta o programa: $bin" >&2; exit 1; }
done
[ -z "${GGC_ON_SCREEN:-}" ] || [ -n "${DISPLAY:-}" ] || { echo "GGC_ON_SCREEN precisa de uma sessão X11" >&2; exit 1; }
[ -d dist/Glass-macOS-Dark/gnome-shell/42 ] || ./build.sh || exit 1

# 1. Raiz descartável: dconf, extensões e estado novos. Exportar ANTES do dbus-run-session.
ROOT=$(mktemp -d "${TMPDIR:-/tmp}/glass-nested.XXXXXX")
export XDG_CONFIG_HOME=$ROOT/config XDG_DATA_HOME=$ROOT/share XDG_STATE_HOME=$ROOT/state
export XDG_CACHE_HOME=$ROOT/cache GGC_WORK=$ROOT
export GLASS_THEME_THEMES_DIR=$PWD/dist GLASS_THEME_NO_APPLY=1 GLASS_THEME_ISOLATED=$ROOT
export REAL_BUS=${DBUS_SESSION_BUS_ADDRESS:-}
export GIO_USE_VFS=local GVFS_DISABLE_FUSE=1  # sem gvfsd no barramento de teste (sobrevivia ao fim do teste)
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_STATE_HOME" "$XDG_CACHE_HOME" "$ROOT/shots"
[ -n "${GGC_ON_SCREEN:-}" ] || export GGC_SHOT_DIR=$ROOT/shots

# 2. Fundos desfocados (claro e escuro) atrás do Shell, para ver a translucidez.
convert -size $SIZE xc:'#11111b' \
    -fill '#94e2d5' -draw 'ellipse 230,260 330,110 0,360' -fill '#cba6f7' -draw 'ellipse 690,430 430,120 0,360' \
    -fill '#f5c2e7' -draw 'ellipse 1120,300 300,120 0,360' -fill '#89b4fa' -draw 'ellipse 420,640 280,80 0,360' \
    -fill '#f38ba8' -draw 'ellipse 1000,620 220,70 0,360' -blur 0x80 -modulate 100,120 "$ROOT/bg-dark.png"
convert -size $SIZE xc:'#eff1f5' \
    -fill '#89b4fa' -draw 'ellipse 230,250 330,120 0,360' -fill '#f5c2e7' -draw 'ellipse 1120,320 320,130 0,360' \
    -fill '#cba6f7' -draw 'ellipse 690,520 420,110 0,360' -fill '#fab387' -draw 'ellipse 1050,680 260,70 0,360' \
    -blur 0x90 "$ROOT/bg-light.png"

# 3. Cópia de teste da extensão, com o harness chamado logo depois do enable().
EXT=$XDG_DATA_HOME/gnome-shell/extensions/$UUID
mkdir -p "$EXT"
cp -r extension/. "$EXT/"
rm -f "$EXT/schemas/gschemas.compiled"
glib-compile-schemas "$EXT/schemas/" || exit 1
sed -i 's/^        _extension.enable();/        _extension.enable(); _testHarness();/' "$EXT/extension.js"
grep -q '_testHarness();' "$EXT/extension.js" || { echo "não achei '_extension.enable();' em extension.js"; exit 1; }
# Cada log('GGC-SHOT x') do harness vira _ggcShot(...): loga e, no headless, o Shell grava a tela.
sed -E "s/\blog\(([\x27\`])GGC-SHOT /_ggcShot(\1GGC-SHOT /g" "$HARNESS" >> "$EXT/extension.js"
[ "$(grep -c 'GGC-SHOT ' "$HARNESS")" = "$(grep -c '_ggcShot(.GGC-SHOT ' "$EXT/extension.js")" ] || { echo "nem todo GGC-SHOT virou _ggcShot"; exit 1; }
cat tests/harness/shot.js >> "$EXT/extension.js"

# 4. Shell aninhado na sessão D-Bus própria. O bash -c confere o isolamento antes de gravar qualquer chave.
LOG=$ROOT/shell.log
set -m  # grupo de processos próprio: o trap encerra também o que o barramento de teste ativou
dbus-run-session -- bash -c '
    set -e
    [ "$DBUS_SESSION_BUS_ADDRESS" != "$REAL_BUS" ] || { echo "ABORTADO: barramento D-Bus real" >&2; exit 1; }
    case "$XDG_CONFIG_HOME" in "$GLASS_THEME_ISOLATED"/*) ;; *) echo "ABORTADO: XDG_CONFIG_HOME fora da raiz de teste" >&2; exit 1;; esac
    [ -z "$(dconf read /org/gnome/shell/enabled-extensions)" ] || { echo "ABORTADO: dconf não está vazio" >&2; exit 1; }
    if [ -n "${GGC_WITHOUT_POP:-}" ]; then  # só a nossa extensão: testa o relógio movido por ela
        export GNOME_SHELL_SESSION_MODE=user  # o modo "pop" liga as extensões do Pop por conta própria
        gsettings set org.gnome.shell enabled-extensions "[\"glass-theme@luancomputacao\"]"
    else  # o CLI grava clock-alignment=RIGHT quando há pop-cosmic (R21); aqui, no dconf isolado
        gsettings set org.gnome.shell enabled-extensions "[\"pop-cosmic@system76.com\",\"cosmic-dock@system76.com\",\"pop-shell@system76.com\",\"glass-theme@luancomputacao\"]"
        dconf write /org/gnome/shell/extensions/pop-cosmic/clock-alignment "\"RIGHT\""
    fi
    gsettings set org.gnome.shell disable-user-extensions false
    if [ -n "${GGC_ON_SCREEN:-}" ]; then MUTTER_DEBUG_DUMMY_MODE_SPECS=1344x756 exec gnome-shell --nested --wayland
    else exec gnome-shell --headless --wayland --virtual-monitor 1344x756; fi
' < /dev/null > "$LOG" 2>&1 &
SPID=$!
set +m
# espera o grupo inteiro sair (o Shell leva um instante para fechar); depois de 5 s, SIGKILL
trap 'kill -- -$SPID 2>/dev/null; for _ in $(seq 50); do kill -0 -- -$SPID 2>/dev/null || break; sleep 0.1; done; kill -9 -- -$SPID 2>/dev/null' EXIT INT TERM

# 5. Uma captura por marcador, até GGC-DONE (ou 5 min).
WID=; n=0
for _ in $(seq 3000); do
    mapfile -t names < <(grep -o 'GGC-SHOT [A-Za-z0-9_.-]*' "$LOG" | cut -d' ' -f2)
    while [ -n "${GGC_ON_SCREEN:-}" ] && [ $n -lt ${#names[@]} ]; do
        [ -n "$WID" ] || WID=$(xwininfo -root -tree | grep -E " ${SIZE}\+" | grep -v 'has no name' | head -1 | awk '{print $1}')
        import -window "$WID" "$ROOT/shots/${names[$n]}.png"
        n=$((n + 1))
    done
    grep -q 'GGC-DONE' "$LOG" && break
    grep -q 'ABORTADO' "$LOG" && break
    sleep 0.1
done
grep -q 'GGC-DONE' "$LOG" || echo "AVISO: o harness não terminou (sem GGC-DONE)"

grep -E 'ABORTADO|GGC-|JS ERROR|JS WARNING' "$LOG" | cut -c1-220
echo "capturas: $ROOT/shots ($(ls "$ROOT"/shots | wc -l) arquivos)"
# JS ERROR da nossa extensão reprova; erros de outras extensões só aparecem acima.
if grep -E 'JS ERROR' "$LOG" | grep -q 'glass-theme'; then echo "GGC-CHECK FALHOU: JS ERROR da glass-theme"; exit 1; fi
grep -q 'GGC-CHECK ok' "$LOG" && grep -q 'GGC-DONE' "$LOG"
