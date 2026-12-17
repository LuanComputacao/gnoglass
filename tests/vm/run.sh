#!/bin/bash
# Roda TODOS os testes do glass-theme numa VM descartável (overlay novo, apagado no fim).
# uso: tests/vm/run.sh <f44|deb43|u42> [pasta-do-repo=este repo]
# A sessão esperada: Wayland no f44 e no deb43, X11 (Xorg) no u42; sessão de outro tipo reprova (etapa g-session).
# env: GGC_THEMES=id1,id2 limita o harness; SESSIONS=glass roda só um harness (shell glass corners); SKIP_TESTS=1 pula as etapas a-f; SESSION_TIMEOUT=segundos (padrão 300) do teste de sessão real;
#      MON_SCALE=2 VM_XRES=3840 VM_YRES=2160 sobe a VM Wayland com o monitor em escala 2 (modelo monitors-2x.xml; só f44/deb43).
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
trap 'vm_stop; rm -f "$OVERLAY"; [ -n "$FOLLOW" ] && { pkill -P $FOLLOW; kill $FOLLOW; } 2>/dev/null' EXIT
FOLLOW=

declare -A RES
[ "$VM" = u42 ] && WANT_WAYLAND=false || WANT_WAYLAND=true  # Meta.is_wayland_compositor() esperado
STEPS='a-build b-palette c-cli d-gtk-shots'
note() { echo "$*" | tee -a "$RUN/summary.txt"; }

# 1. Sobe, espera ssh e a sessão GNOME.
vm_start "$OVERLAY" || die "qemu não subiu"
vm_wait_ssh 240 || die "ssh não subiu (serial: $SERIAL)"
for ((i = 0; i < 240; i += 3)); do vm_ssh 'pgrep -u glass -x gnome-shell' >/dev/null 2>&1 && break; sleep 3; done
vm_ssh 'pgrep -u glass -x gnome-shell' >/dev/null || { cp "$SERIAL" "$RUN/logs/serial.log"; die "gnome-shell não subiu para o glass"; }
sleep 10
{ vm_ssh 'gnome-shell --version; loginctl list-sessions --no-legend; for s in $(loginctl list-sessions --no-legend | cut -d" " -f1); do loginctl show-session $s -p Type -p Name -p Desktop | tr "\n" " "; echo; done; uname -r; sassc --version | head -1; (rpm -qa 2>/dev/null || dpkg -l) | grep -E "widget-factory|gtk-[34]-examples|gtk[34]-devel|sassc|mutter" '; } > "$RUN/logs/env.log" 2>&1
# Tipo de sessão logo no boot (o harness confere de novo, dentro do Shell, depois do restart do gdm).
{ echo "XDG_SESSION_TYPE do gnome-shell: $(vm_ssh 'tr "\0" "\n" < /proc/$(pgrep -u glass -x gnome-shell | head -1)/environ | sed -n s/^XDG_SESSION_TYPE=//p')"; } >> "$RUN/logs/env.log" 2>&1
[ "$VM" != u42 ] || grep -q 'gnome-shell: x11$' "$RUN/logs/env.log" || { vm_shot "$RUN/shots/00-boot-session.png"; die "u42 deveria estar em X11 e não está (veja $RUN/logs/env.log)"; }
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
if [ -z "${SKIP_TESTS:-}" ]; then  # SKIP_TESTS=1: só as sessões reais (depuração)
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
else
    STEPS=''
    vm_ssh 'cd ~/glass-theme && ./build.sh' > "$RUN/logs/a-build.log" 2>&1
fi

# 4. Sessão real, uma vez por harness (shell.js, glass.js e corners.js): instala, aplica, anexa o harness, habilita, reinicia
# a sessão (gdm) e captura a cada GGC-SHOT. Capturas em shots/<harness>/, logs em logs/<harness>-*.log.
# Erros do glass-theme: tests/vm/glass-errors.py (roda na VM) conta, no journal do gnome-shell em execução (PID atual),
# os JS ERROR cuja entrada inteira (mensagem + pilha) cita glass-theme. Resultado em logs/<harness>-glass-errors.log.
session() { # harness (shell|glass|corners)
    local h=$1 old new i k t0 t1 live n=0 names
    live=$RUN/logs/$h-live.log
    mkdir -p "$RUN/shots/$h"
    vm_ssh "cd ~/glass-theme && GGC_THEMES='${GGC_THEMES:-}' bash -s $h" < "$HERE/session-prep.sh" > "$RUN/logs/$h-prep.log" 2>&1
    RES[e-$h]=$?
    vm_rsync vm:ggc-work/harness.diff "$RUN/logs/$h-harness.diff" 2>/dev/null
    [ "${RES[e-$h]}" -eq 0 ] || return
    RES[e-$h]=1
    old=$(vm_ssh 'pgrep -u glass -x gnome-shell | head -1')
    vm_ssh 'sudo journalctl -f -o cat --since now _COMM=gnome-shell' > "$live" 2>&1 &
    FOLLOW=$!
    t0=$SECONDS
    # stop + espera a sessão antiga sumir + start: um `restart` seco corre contra o fim da sessão e o login
    # automático falha ("Session never registered"), caindo no greeter. Tenta até 3 vezes. O rm e o dconf desfazem
    # a trava anti-crash do Shell (matar o Shell logo depois de subir o faz ligar disable-user-extensions).
    for attempt in 1 2 3; do
        vm_ssh 'sudo systemctl stop gdm; for i in $(seq 30); do pgrep -u glass -x gnome-shell >/dev/null || break; sleep 1; done; sleep 3; rm -f /run/user/$(id -u)/gnome-shell-disable-extensions; DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus dconf write /org/gnome/shell/disable-user-extensions false; sudo systemctl start --no-block gdm'
        for ((i = 0; i < 30; i++)); do  # espera o gnome-shell novo do glass
            new=$(vm_ssh 'pgrep -u glass -x gnome-shell | head -1' 2>/dev/null)
            [ -n "$new" ] && [ "$new" != "$old" ] && break 2
            sleep 2
        done
        echo "$h: tentativa $attempt sem sessão do glass" | tee -a "$RUN/logs/restart.log"
    done
    echo "$h: gnome-shell $old -> ${new:-?} após $((SECONDS - t0)) s" | tee -a "$RUN/logs/restart.log"
    # Shell morto (crash) encerra a espera na hora, em vez de esperar o timeout. kill -0 sai 1 se o processo
    # sumiu; 255 é falha do ssh, que não conta como crash.
    shell_dead() { [ -n "${new:-}" ] && { vm_ssh "kill -0 $new" 2>/dev/null; [ $? = 1 ]; }; }
    for ((i = 0; i < 150; i++)); do grep -q 'GGC-' "$live" && break; ((i % 10 == 9)) && shell_dead && break; sleep 1; done  # SESSION_TIMEOUT só corre depois que o harness fala
    t1=$SECONDS k=0
    while ((SECONDS - t1 < SESSION_TIMEOUT)); do
        if ((++k % 30 == 0)) && shell_dead; then
            echo "AVISO: o gnome-shell $new morreu antes do GGC-DONE (crash?)" | tee -a "$live"; break
        fi
        mapfile -t names < <(grep -o 'GGC-SHOT [A-Za-z0-9_.-]*' "$live" | cut -d' ' -f2)
        while [ $n -lt ${#names[@]} ]; do
            vm_shot "$RUN/shots/$h/${names[$n]}.png" || echo "falhou a captura de ${names[$n]}" >&2
            n=$((n + 1))
        done
        grep -q 'GGC-DONE' "$live" && break
        sleep 0.1
    done
    grep -q 'GGC-DONE' "$live" || echo "AVISO: sem GGC-DONE em ${SESSION_TIMEOUT} s" | tee -a "$live"
    pkill -P $FOLLOW 2>/dev/null; kill $FOLLOW 2>/dev/null; FOLLOW=  # o ssh é filho do subshell: mata os dois
    vm_shot "$RUN/shots/$h/99-final.png" || true
    vm_ssh 'sudo journalctl -b -o short-precise --no-pager _COMM=gnome-shell' > "$RUN/logs/$h-shell-full.log" 2>&1
    vm_ssh 'export XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus; gnome-extensions info glass-theme@luancomputacao; gsettings get org.gnome.desktop.interface gtk-theme' > "$RUN/logs/$h-ext-info.log" 2>&1
    vm_ssh 'python3 ~/glass-theme/tests/vm/glass-errors.py' > "$RUN/logs/$h-glass-errors.log" 2>&1; local gerr=$?
    grep -q "GGC-INFO sessao: .*is_wayland_compositor=$WANT_WAYLAND\$" "$live" || { echo "FALHOU: sessão não é a esperada (Meta.is_wayland_compositor() deveria ser $WANT_WAYLAND)" | tee -a "$live"; gerr=1; }
    grep -q 'GGC-CHECK ok' "$live" && grep -q 'GGC-DONE' "$live" && [ $gerr = 0 ] && RES[e-$h]=0
    return 0
}
if [ "${MON_SCALE:-1}" = 2 ]; then  # monitor 2x (o restart do gdm de cada harness lê o monitors.xml)
    [ -n "${VM_XRES:-}" ] && [ -n "${VM_YRES:-}" ] || die "MON_SCALE=2 exige VM_XRES e VM_YRES (modo físico; o logico é metade). Ex.: 3840 2160"
    # A taxa do modo preferido vem do EDID (muda com a resolução): lê a atual do Mutter e preenche o modelo.
    rate=$(vm_ssh 'export XDG_RUNTIME_DIR=/run/user/$(id -u); gdbus call --session --dest org.gnome.Mutter.DisplayConfig --object-path /org/gnome/Mutter/DisplayConfig --method org.gnome.Mutter.DisplayConfig.GetCurrentState' |
        python3 -c "import re,sys; print(re.search(r\"'${VM_XRES}x${VM_YRES}@([0-9.]+)'[^{]*{'is-current'\", sys.stdin.read()).group(1))") || die "não achei a taxa do modo ${VM_XRES}x${VM_YRES}"
    sed -e "s|<width>[0-9]*</width>|<width>$VM_XRES</width>|" -e "s|<height>[0-9]*</height>|<height>$VM_YRES</height>|" \
        -e "s|<rate>[0-9.]*</rate>|<rate>$rate</rate>|" "$HERE/monitors-2x.xml" | vm_ssh 'mkdir -p ~/.config; cat > ~/.config/monitors.xml'
    echo "monitor em escala 2: modo ${VM_XRES}x${VM_YRES}@$rate" | tee -a "$RUN/logs/env.log"
fi
SESSIONS=${SESSIONS:-shell glass corners}
for h in $SESSIONS; do session $h; done

# 5. Resumo.
verdict() { [ "$1" = 0 ] && echo PASS || echo "FAIL (rc=$1)"; }
note ""
note "== Resumo $VM ($(date '+%F %T')), commit $(head -1 "$RUN/commit.txt")"
for k in $STEPS $(for h in $SESSIONS; do echo e-$h; done); do note "$(printf '%-18s' "$k") $(verdict "${RES[$k]:-255}")"; done
[ -z "${SKIP_TESTS:-}" ] && note "d-gtk-shots: $ngtk capturas em $RUN/gtk-shots"
for h in $SESSIONS; do
    note "-- $h: $(ls "$RUN/shots/$h" 2>/dev/null | wc -l) capturas em $RUN/shots/$h; JS ERROR do gnome-shell atual: $(tail -1 "$RUN/logs/$h-glass-errors.log" 2>/dev/null)"
    grep -E 'JS ERROR|GGC-CHECK|GGC-FPS|ABORTADO|AVISO' "$RUN/logs/$h-live.log" 2>/dev/null | cut -c1-240 | sort | uniq -c | tee -a "$RUN/summary.txt"
done
echo "resultados em $RUN"
