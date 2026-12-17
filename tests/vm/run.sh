#!/bin/bash
# Roda TODOS os testes do glass-theme numa VM descartável (overlay novo, apagado no fim).
# uso: tests/vm/run.sh <f44|deb43> [pasta-do-repo=este repo]
# env: GGC_THEMES=id1,id2 limita o harness; SESSION_TIMEOUT=segundos (padrão 300) do teste de sessão real.
set -uo pipefail
. "$(dirname "$0")/lib.sh"
vm_config "${1:-}"
REPO=$(cd "${2:-$HERE/../..}" && pwd) || die "pasta do repo inválida"
SESSION_TIMEOUT=${SESSION_TIMEOUT:-300}
[ -e "$BASE" ] || die "falta $BASE: rode tests/vm/setup.sh $VM"
need_space 3
RUN=$VMROOT/runs/$VM-$(date +%Y%m%d-%H%M%S)
mkdir -p "$RUN"/{logs,shots,gtk-shots}
OVERLAY=$VMROOT/$VM-overlay.qcow2
rm -f "$OVERLAY"
"$QEMU_IMG" create -q -f qcow2 -b "$BASE" -F qcow2 "$OVERLAY" 2>/dev/null ||
    "$QEMU_IMG" create -q -f qcow2 -b "$BASE" "$OVERLAY" || die "overlay não criado"
trap 'vm_stop; rm -f "$OVERLAY"; kill $FOLLOW 2>/dev/null' EXIT
FOLLOW=

declare -A RES
STEPS='a-build b-palette c-cli d-gtk-shots'
note() { echo "$*" | tee -a "$RUN/summary.txt"; }

# 1. Sobe, espera ssh e a sessão GNOME.
vm_start "$OVERLAY" || die "qemu não subiu"
vm_wait_ssh 240 || die "ssh não subiu (serial: $SERIAL)"
for ((i = 0; i < 240; i += 3)); do vm_ssh 'pgrep -u glass -x gnome-shell' >/dev/null 2>&1 && break; sleep 3; done
vm_ssh 'pgrep -u glass -x gnome-shell' >/dev/null || { cp "$SERIAL" "$RUN/logs/serial.log"; die "gnome-shell não subiu para o glass"; }
sleep 10
{ vm_ssh 'gnome-shell --version; loginctl list-sessions --no-legend; for s in $(loginctl list-sessions --no-legend | cut -d" " -f1); do loginctl show-session $s -p Type -p Name -p Desktop | tr "\n" " "; echo; done; uname -r; sassc --version | head -1; (rpm -qa 2>/dev/null || dpkg -l) | grep -E "widget-factory|gtk-[34]-examples|gtk[34]-devel|sassc|mutter" '; } > "$RUN/logs/env.log" 2>&1
vm_shot "$RUN/shots/00-boot-session.png" || true

# 2. Copia o repo (sem .git, dist, build, __pycache__) e registra o commit.
{ git -C "$REPO" rev-parse HEAD; git -C "$REPO" status --short | head -20; } > "$RUN/commit.txt" 2>&1
echo "repo: $REPO @ $(head -1 "$RUN/commit.txt")" | tee "$RUN/summary.txt"
vm_rsync --delete --exclude=.git --exclude=dist --exclude=build --exclude=__pycache__ "$REPO/" vm:glass-theme/ \
    || die "rsync falhou"

# 3. Etapas (a) a (d), como glass, com a saída guardada.
step() { # nome comando...
    local n=$1; shift
    echo "== $n"
    vm_ssh "cd ~/glass-theme && $*" > "$RUN/logs/$n.log" 2>&1
    RES[$n]=$?
}
step a-build 'bash tests/build.sh'
step b-palette "python3 -m unittest discover -s tests -p 'test_palette.py'"
step c-cli 'bash tests/run-cli-tests.sh'
# GDK_BACKEND=x11: com a sessão Wayland de pé, o GTK abriria as janelas nela (wayland-0) e o Xvfb sairia preto.
step d-gtk-shots 'GDK_BACKEND=x11 bash tests/gtk-shots.sh ~/glass-shots'
vm_rsync vm:glass-shots/ "$RUN/gtk-shots/" 2>/dev/null
ngtk=$(ls "$RUN/gtk-shots" | wc -l)
grep -q 'capturas (widget-factory)' "$RUN/logs/d-gtk-shots.log" || RES[d-gtk-shots]=99  # caiu na galeria gjs: não vale
[ "$ngtk" -ge 20 ] || RES[d-gtk-shots]=98
# captura preta = janela fora do Xvfb: não vale
for f in "$RUN"/gtk-shots/*.png; do [ "$(identify -format '%[fx:mean>0.01?1:0]' "$f")" = 1 ] || { RES[d-gtk-shots]=97; echo "preta: $f" >> "$RUN/logs/d-gtk-shots.log"; }; done
[ -f "$REPO/tests/prefs.sh" ] && { step f-prefs 'bash tests/prefs.sh ~/glass-prefs/prefs'; vm_rsync vm:glass-prefs/ "$RUN/prefs/" 2>/dev/null; STEPS="$STEPS f-prefs"; }

# 4. Sessão real: instala, aplica, anexa o harness, habilita, reinicia a sessão e captura a cada GGC-SHOT.
vm_ssh "cd ~/glass-theme && GGC_THEMES='${GGC_THEMES:-}' bash -s" < "$HERE/session-prep.sh" > "$RUN/logs/e0-session-prep.log" 2>&1
RES[e0-session-prep]=$?
vm_rsync vm:ggc-work/harness.diff "$RUN/logs/" 2>/dev/null
LIVE=$RUN/logs/shell-live.log
if [ "${RES[e0-session-prep]}" -eq 0 ]; then
    old=$(vm_ssh 'pgrep -u glass -x gnome-shell | head -1')
    vm_ssh 'sudo journalctl -f -o cat --since now _COMM=gnome-shell' > "$LIVE" 2>&1 &
    FOLLOW=$!
    vm_ssh 'sudo systemctl restart --no-block gdm'
    t0=$SECONDS
    # espera o gnome-shell novo (o log de uma extensão carregada mostra GGC-INFO)
    for ((i = 0; i < 150; i++)); do
        new=$(vm_ssh 'pgrep -u glass -x gnome-shell | head -1' 2>/dev/null)
        [ -n "$new" ] && [ "$new" != "$old" ] && break
        sleep 2
    done
    echo "gnome-shell $old -> ${new:-?} após $((SECONDS - t0)) s" | tee "$RUN/logs/e-restart.log"
    for ((i = 0; i < 150; i++)); do grep -q 'GGC-' "$LIVE" && break; sleep 1; done  # o relógio de SESSION_TIMEOUT só corre depois que o harness fala
    t1=$SECONDS; n=0
    while ((SECONDS - t1 < SESSION_TIMEOUT)); do
        mapfile -t names < <(grep -o 'GGC-SHOT [A-Za-z0-9_.-]*' "$LIVE" | cut -d' ' -f2)
        while [ $n -lt ${#names[@]} ]; do
            vm_shot "$RUN/shots/${names[$n]}.png" || echo "falhou a captura de ${names[$n]}" >&2
            n=$((n + 1))
        done
        grep -q 'GGC-DONE' "$LIVE" && break
        sleep 0.1
    done
    grep -q 'GGC-DONE' "$LIVE" || echo "AVISO: sem GGC-DONE em ${SESSION_TIMEOUT} s" | tee -a "$LIVE"
    kill $FOLLOW 2>/dev/null; FOLLOW=
    vm_shot "$RUN/shots/99-final.png" || true
    # Logs completos do shell e estado da extensão.
    vm_ssh 'sudo journalctl -b -o short-precise --no-pager _COMM=gnome-shell' > "$RUN/logs/shell-full.log" 2>&1
    vm_ssh 'export XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus; gnome-extensions info glass-theme@luancomputacao; gsettings get org.gnome.desktop.interface gtk-theme' > "$RUN/logs/ext-info.log" 2>&1
fi

# 5. Resumo.
verdict() { [ "$1" = 0 ] && echo PASS || echo "FAIL (rc=$1)"; }
note ""
note "== Resumo $VM ($(date '+%F %T')), commit $(head -1 "$RUN/commit.txt")"
for k in $STEPS; do note "$(printf '%-18s' "$k") $(verdict "${RES[$k]:-255}")"; done
note "d-gtk-shots: $ngtk capturas em $RUN/gtk-shots"
if [ -s "$LIVE" ]; then
    ok=0; grep -q 'GGC-CHECK ok' "$LIVE" && grep -q 'GGC-DONE' "$LIVE" && ! grep 'JS ERROR' "$LIVE" | grep -q 'glass-theme' && ok=1
    note "$(printf '%-18s' e-session) $([ $ok = 1 ] && echo PASS || echo FAIL)  ($(ls "$RUN"/shots | wc -l) capturas em $RUN/shots)"
    grep -E 'JS ERROR|GGC-CHECK|GGC-INFO|ABORTADO|AVISO' "$LIVE" | cut -c1-240 | tee -a "$RUN/summary.txt"
else
    note "$(printf '%-18s' e-session) FAIL (sem log; prep rc=${RES[e0-session-prep]:-?}, veja logs/e0-session-prep.log)"
fi
echo "resultados em $RUN"
