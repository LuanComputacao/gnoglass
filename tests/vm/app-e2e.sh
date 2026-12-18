#!/bin/bash
# Ponta a ponta do comando do README numa VM descartável (overlay novo, apagado no fim): release local servido na VM,
# instalação pelo one-liner, variante automática, extensão ligada depois de reiniciar a sessão, app aberto,
# restart do Shell (só u42, X11) e desinstalação. Um PASS/FAIL por checagem em summary.txt.
# uso: tests/vm/app-e2e.sh <f44|deb43|u42> [pasta-do-repo=este repo]   (precisa de dist/ compilado)
set -uo pipefail
. "$(dirname "$0")/lib.sh"
vm_config "${1:-}"
REPO=$(cd "${2:-$HERE/../..}" && pwd) || die "pasta do repo inválida"
[ -e "$BASE" ] || die "falta $BASE: rode tests/vm/setup.sh $VM"
need_space 3
RUN=$VMROOT/runs/app-$VM-$(date +%Y%m%d-%H%M%S)
mkdir -p "$RUN"/{logs,shots}
OVERLAY=$VMROOT/$VM-overlay.qcow2
vm_overlay "$OVERLAY"
trap 'vm_stop; rm -f "$OVERLAY"' EXIT

UUID=gnoglass@luancomputacao
DESKTOP='~/.local/share/applications/io.github.luancomputacao.GnoGlass.desktop'
PAYLOAD='~/.local/share/gnoglass'
# Barramento da sessão para gsettings/gdbus via ssh; GUI: o display da sessão (x11: DISPLAY=:0 + XAUTHORITY do Shell).
VENV='export XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus;'
if [ "$VM" = u42 ]; then
    GUI='export DISPLAY=:0; XA=$(tr "\0" "\n" < /proc/$(pgrep -u gnoglass -x gnome-shell | head -1)/environ | sed -n s/^XAUTHORITY=//p); [ -n "$XA" ] && export XAUTHORITY=$XA;'
else
    GUI='export WAYLAND_DISPLAY=wayland-0;'
fi
sv() { vm_ssh "$VENV $*"; }                 # no ambiente da sessão
sg() { vm_ssh "$VENV $GUI $*"; }            # com o display da sessão
ext_info() { sv "gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Extensions.GetExtensionInfo $UUID" 2>&1; }
wait_ext() { # espera a extensão ENABLED (state 1) por $1 s; deixa a última resposta em $RUN/logs/$2.log
    local i
    for ((i = 0; i < $1; i += 3)); do
        ext_info > "$RUN/logs/$2.log"
        grep -q "'state': <1.0>" "$RUN/logs/$2.log" && return 0
        sleep 3
    done
    return 1
}

declare -A RES; ORDER=()
check() { # nome rc [detalhe]
    ORDER+=("$1"); RES[$1]=$2
    echo "$(printf '%-22s' "$1") $([ "$2" = 0 ] && echo PASS || echo FAIL)${3:+  ($3)}" | tee -a "$RUN/summary.txt"
}

echo "repo: $REPO @ $(git -C "$REPO" rev-parse --short HEAD), vm: $VM, run: $RUN" | tee "$RUN/summary.txt"

# 1. Release no host (o dist/ já compilado), VM de pé.
(cd "$REPO" && bash tools/release.sh --no-build) > "$RUN/logs/release.log" 2>&1 || die "release.sh falhou (veja $RUN/logs/release.log)"
vm_boot "$OVERLAY" "$RUN/logs/serial.log"
{ vm_ssh 'gnome-shell --version; echo "sessão: $(tr "\0" "\n" < /proc/$(pgrep -u gnoglass -x gnome-shell | head -1)/environ | sed -n s/^XDG_SESSION_TYPE=//p)"; for b in wget curl gjs; do printf "%s: " $b; command -v $b || echo AUSENTE; done; (dpkg -l gir1.2-adw-1 gjs wget curl 2>&1 || rpm -q libadwaita gjs wget curl 2>&1) | tail -6'; } > "$RUN/logs/env.log" 2>&1
vm_shot "$RUN/shots/00-boot.png" || true

# 2. release -> ~/release; servidor local (a VM não vê o GitHub: este release ainda não foi publicado).
vm_rsync --delete "$REPO/build/release/" vm:release/ || die "rsync do release falhou"
vm_ssh 'setsid nohup python3 -m http.server --bind 127.0.0.1 8765 --directory ~/release > ~/http.log 2>&1 < /dev/null &'
for i in 1 2 3 4 5 6 7 8 9 10; do
    vm_ssh "python3 -c \"import urllib.request as u; u.urlopen('http://127.0.0.1:8765/install.sh')\"" 2>/dev/null && break; sleep 1
done || die "servidor http da VM não respondeu"

# 3. Modo do sistema: u42 escuro, o resto claro. O gtk-theme de antes fica guardado para a desinstalação.
[ "$VM" = u42 ] && SCHEME=prefer-dark WANT=macos-dark || SCHEME=default WANT=macos-light
sv "gsettings set org.gnome.desktop.interface color-scheme $SCHEME"
GTK_BEFORE=$(sv 'gsettings get org.gnome.desktop.interface gtk-theme')
echo "color-scheme=$SCHEME, gtk-theme antes: $GTK_BEFORE, variante esperada: $WANT" | tee -a "$RUN/logs/env.log"

# 4. O comando do README, só com a URL trocada.
INSTALL='GNOGLASS_RELEASE_URL=http://127.0.0.1:8765 sh -c "$(wget -qO- http://127.0.0.1:8765/install.sh 2>/dev/null || curl -fsSL http://127.0.0.1:8765/install.sh)"'
sv "cd; $INSTALL" > "$RUN/logs/install.log" 2>&1; rc=$?
check install-rc $rc "rc=$rc, veja logs/install.log"
sv "$PAYLOAD/bin/gnoglass status --json" > "$RUN/logs/status-after-install.json" 2>&1
applied=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("applied"))' "$RUN/logs/status-after-install.json" 2>/dev/null)
[ "$applied" = "$WANT" ]; check auto-variant $? "applied=$applied, esperado $WANT"
sv "test -f $DESKTOP"; check desktop $? ".desktop em ~/.local/share/applications"

# 5. Reinicia a sessão pelo gdm (como o run.sh) e espera o Shell com a extensão.
vm_session_restart "$RUN/logs/restart.log" boot
wait_ext 120 ext-info; check ext-enabled $? "$(tr -d '\n' < "$RUN/logs/ext-info.log" | cut -c1-160)"
vm_shot "$RUN/shots/01-after-session-restart.png" || true

# 6. Abre o app na sessão, como o instalador faz (gio launch desacoplado); a saída do app vai para logs/app.log.
sg "setsid gio launch $DESKTOP < /dev/null > ~/app.log 2>&1 &"
sleep 10  # o gjs na VM (llvmpipe) leva alguns segundos para mapear a janela
python3 -I "$HERE/qmp.py" "$SOCK" keydown esc; python3 -I "$HERE/qmp.py" "$SOCK" keyup esc  # sai da visão geral, se estiver nela
sleep 2
vm_shot "$RUN/shots/app-panel.png" || echo "falhou a captura do app" >&2
sv 'pgrep -af "[g]js.*app/main.js"' > "$RUN/logs/app-ps.log" 2>&1; check app-running $? "$(head -1 "$RUN/logs/app-ps.log" | cut -c1-100)"
sv 'cat ~/app.log' > "$RUN/logs/app.log" 2>&1; rc_applog=$?
sv 'sudo journalctl -b --no-pager -o short-precise _UID=$(id -u)' > "$RUN/logs/journal-user.log" 2>&1; rc_journal=$?
# erro de JS do app (os Gtk-WARNING da VM mínima, como o a11y bus ausente, não contam): stderr do app ou entrada do journal do próprio gjs (os JS ERROR do Shell não contam)
{ grep -E 'JS ERROR|Gjs-CRITICAL|Gjs-WARNING|^(Type|Reference|Syntax)Error' "$RUN/logs/app.log"; grep -E 'JS ERROR' "$RUN/logs/journal-user.log" | grep -E 'gjs|GnoGlass|app/main.js'; } > "$RUN/logs/app-errors.log"
# os dois logs precisam ter sido lidos de fato: log vazio por falha de leitura não pode virar PASS
[ $rc_applog = 0 ] && [ $rc_journal = 0 ] && [ -s "$RUN/logs/journal-user.log" ] && [ ! -s "$RUN/logs/app-errors.log" ]; check app-no-js-error $? "$(wc -l < "$RUN/logs/app-errors.log") linhas em logs/app-errors.log"

# 7. Só no u42 (X11): o Shell reinicia sem derrubar as janelas.
if [ "$VM" = u42 ]; then
    sg 'setsid xterm < /dev/null > /dev/null 2>&1 &'
    sleep 3
    n0=$(sv 'sudo journalctl -b -o cat _COMM=gnome-shell | grep -c "GNOME Shell started"')
    sg 'xdotool search --class xterm' > "$RUN/logs/xterm-before.log" 2>&1 || echo "AVISO: xterm não achado antes do Restart" | tee -a "$RUN/logs/xterm-before.log"
    sv 'gdbus call --session --dest org.gnome.Shell --object-path /io/github/luancomputacao/GnoGlass --method io.github.luancomputacao.GnoGlass.Restart' > "$RUN/logs/restart-call.log" 2>&1
    for ((i = 0; i < 120; i += 3)); do  # o Shell novo escreve "GNOME Shell started" de novo
        [ "$(sv 'sudo journalctl -b -o cat _COMM=gnome-shell | grep -c "GNOME Shell started"' 2>/dev/null)" -gt "$n0" ] 2>/dev/null && break
        sleep 3
    done
    n1=$(sv 'sudo journalctl -b -o cat _COMM=gnome-shell | grep -c "GNOME Shell started"')
    wait_ext 90 ext-info-restart; rc=$?
    [ "$n1" -gt "$n0" ] 2>/dev/null || { rc=1; echo "o Shell não reiniciou (inícios no journal: $n0 -> $n1)" >> "$RUN/logs/ext-info-restart.log"; }
    sleep 3
    vm_shot "$RUN/shots/02-after-shell-restart.png" || true
    sg 'xdotool search --class xterm' > "$RUN/logs/xterm-after.log" 2>&1; check restart-keeps-windows $? "$(wc -l < "$RUN/logs/xterm-after.log") janela(s) xterm; antes: $(wc -l < "$RUN/logs/xterm-before.log")"
    check restart-ext-enabled $rc "inícios do Shell $n0->$n1; $(tr -d '\n' < "$RUN/logs/ext-info-restart.log" | cut -c1-120)"
fi

# 8. Desinstala (o app fecha antes) e confere.
sv 'kill $(pgrep -f "[g]js.*app/main.js") 2>/dev/null; sleep 1; true'
sv "$PAYLOAD/bin/gnoglass uninstall; echo \"uninstall rc=\$?\"; sh $PAYLOAD/install.sh --remove" > "$RUN/logs/uninstall.log" 2>&1
GTK_AFTER=$(sv 'gsettings get org.gnome.desktop.interface gtk-theme')
GTK_INST=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("gtk_theme") or "")' "$RUN/logs/status-after-install.json" 2>/dev/null)
# o install precisa ter trocado o tema (GnoGlass-*) e o valor de antes precisa ter sido lido
[ -n "$GTK_BEFORE" ] && [ "${GTK_INST#GnoGlass-}" != "$GTK_INST" ] && [ "$GTK_AFTER" = "$GTK_BEFORE" ]
check uninstall-restores-gtk $? "antes=$GTK_BEFORE instalado=$GTK_INST depois=$GTK_AFTER"
sv "[ ! -e $PAYLOAD ] && [ ! -e $DESKTOP ]"; check uninstall-removes-app $? "payload e .desktop"
vm_shot "$RUN/shots/03-after-uninstall.png" || true

# 9. Resumo; a VM desliga e o overlay some no trap.
sv 'sudo journalctl -b -o short-precise --no-pager _COMM=gnome-shell' > "$RUN/logs/shell-full.log" 2>&1
vm_stop clean; rm -f "$OVERLAY"
fails=0; for k in "${ORDER[@]}"; do [ "${RES[$k]}" = 0 ] || fails=$((fails + 1)); done
echo "== $VM: $((${#ORDER[@]} - fails))/${#ORDER[@]} PASS; resultados em $RUN" | tee -a "$RUN/summary.txt"
[ $fails = 0 ]
