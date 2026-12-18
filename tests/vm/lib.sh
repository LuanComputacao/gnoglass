# Funções comuns de tests/vm. Use com: source "$(dirname "$0")/lib.sh"; vm_config <f44|deb43|u42>
VMROOT=${GNOGLASS_VM_ROOT:-/media/luancomputacao/workspace/gnoglass-vm}
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# A raiz do host está cheia: nada vai para /tmp nem /var/tmp.
mkdir -p "$VMROOT/tmp"
export TMPDIR=$VMROOT/tmp
QEMU_IMG=$(command -v qemu-img || echo "$HOME/Android/Sdk/emulator/qemu-img")
KEY=$VMROOT/id_gnoglass
MIN_FREE_GB=4

die() { echo "ERRO: $*" >&2; exit 1; }

# need_space <GB que o próximo passo deve usar>: aborta se sobrariam menos de $MIN_FREE_GB livres.
need_space() {
    local free_mb
    free_mb=$(df -BM --output=avail "$VMROOT" | tail -1 | tr -dc 0-9)
    [ $((free_mb - $1 * 1024)) -ge $((MIN_FREE_GB * 1024)) ] ||
        die "só há $((free_mb / 1024)) GB livres em $VMROOT; o passo usa ~$1 GB e devem sobrar $MIN_FREE_GB GB"
}

vm_config() {
    VM=$1
    case $VM in
    f44)
        PORT=2244 VNC=44 DISK=12G NEED_GB=5
        IMG_FILE=Fedora-Cloud-Base-38-1.6.x86_64.qcow2
        BASE_URL=https://archives.fedoraproject.org/pub/archive/fedora/linux/releases/38/Cloud/x86_64/images
        SUMS_FILE=Fedora-Cloud-38-1.6-x86_64-CHECKSUM ;;
    deb43)
        PORT=2243 VNC=43 DISK=10G NEED_GB=5
        IMG_FILE=debian-12-genericcloud-amd64.qcow2
        BASE_URL=https://cloud.debian.org/images/cloud/bookworm/latest
        SUMS_FILE=SHA512SUMS ;;
    u42)  # Ubuntu 22.04 (GNOME 42) em sessão Xorg: o host real do usuário (Pop!_OS 22.04, X11)
        PORT=2242 VNC=42 DISK=12G NEED_GB=5
        IMG_FILE=jammy-server-cloudimg-amd64.img
        BASE_URL=https://cloud-images.ubuntu.com/jammy/current
        SUMS_FILE=SHA256SUMS ;;
    *) die "VM desconhecida: ${1:-} (use f44, deb43 ou u42)" ;;
    esac
    DL=$VMROOT/dl-$VM BASE=$VMROOT/$VM-base.qcow2
    SOCK=$VMROOT/$VM.qmp PIDF=$VMROOT/$VM.pid SERIAL=$VMROOT/$VM-serial.log
}

vm_ssh() {
    ssh -i "$KEY" -p "$PORT" -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
        -o LogLevel=ERROR -o ConnectTimeout=5 -o ServerAliveInterval=15 gnoglass@127.0.0.1 "$@"
}
vm_rsync() { # args do rsync; use "vm:" como prefixo do lado remoto
    rsync -az -e "ssh -i $KEY -p $PORT -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR" \
        "${@/#vm:/gnoglass@127.0.0.1:}"
}

# vm_start <disco.qcow2> [seed.iso]: tudo escuta só em 127.0.0.1.
vm_start() {
    [ -e "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && die "$VM já está rodando (pid $(cat "$PIDF"))"
    rm -f "$SOCK" "$PIDF"
    local seed=()
    [ -n "${2:-}" ] && seed=(-drive "file=$2,if=virtio,format=raw,readonly=on")
    qemu-system-x86_64 -enable-kvm -cpu host -smp 4 -m 6G \
        -drive "file=$1,if=virtio,format=qcow2,discard=unmap" "${seed[@]}" \
        -device virtio-vga,xres=${VM_XRES:-1344},yres=${VM_YRES:-756} \
        -netdev "user,id=n0,hostfwd=tcp:127.0.0.1:$PORT-:22" -device virtio-net-pci,netdev=n0 \
        -qmp "unix:$SOCK,server,nowait" -display none -vnc "127.0.0.1:$VNC" \
        -serial "file:$SERIAL" -pidfile "$PIDF" -daemonize
}

vm_wait_ssh() { # timeout em segundos
    local i
    for ((i = 0; i < $1; i += 3)); do
        vm_ssh true 2>/dev/null && return 0
        sleep 3
    done
    return 1
}

vm_stop() { # desligamento limpo (ssh), depois força via QMP
    [ -e "$PIDF" ] || return 0
    local pid i; pid=$(cat "$PIDF")
    kill -0 "$pid" 2>/dev/null || { rm -f "$PIDF" "$SOCK"; return 0; }
    [ "${1:-}" = clean ] && { vm_ssh 'sudo poweroff' 2>/dev/null || true; for ((i = 0; i < 60; i++)); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done; }
    kill -0 "$pid" 2>/dev/null && { python3 -I "$HERE/qmp.py" "$SOCK" quit 2>/dev/null || kill "$pid"; sleep 1; }
    rm -f "$PIDF" "$SOCK"
}

# vm_shot <arquivo.png>: screendump via QMP (PPM no QEMU 6.2) convertido para PNG.
vm_shot() {
    local ppm; ppm=$(mktemp "$TMPDIR/shot.XXXXXX.ppm")
    python3 -I "$HERE/qmp.py" "$SOCK" screendump "$ppm" && convert "$ppm" "$1"
    local rc=$?; rm -f "$ppm"; return $rc
}

# vm_overlay <arquivo>: overlay novo sobre a base (o chamador apaga no fim).
vm_overlay() {
    rm -f "$1"
    "$QEMU_IMG" create -q -f qcow2 -b "$BASE" -F qcow2 "$1" 2>/dev/null ||
        "$QEMU_IMG" create -q -f qcow2 -b "$BASE" "$1" || die "overlay não criado"
}

# vm_boot <overlay> [onde copiar o serial se o Shell não subir]: sobe, espera o ssh e o gnome-shell do gnoglass.
vm_boot() {
    local i
    vm_start "$1" || die "qemu não subiu"
    vm_wait_ssh 240 || die "ssh não subiu (serial: $SERIAL)"
    for ((i = 0; i < 240; i += 3)); do vm_ssh 'pgrep -u gnoglass -x gnome-shell' >/dev/null 2>&1 && break; sleep 3; done
    vm_ssh 'pgrep -u gnoglass -x gnome-shell' >/dev/null || { [ -n "${2:-}" ] && cp "$SERIAL" "$2"; die "gnome-shell não subiu para o gnoglass"; }
    sleep 10
}

# vm_session_restart <log> <rótulo>: reinicia a sessão pelo gdm; define OLD_SHELL e NEW_SHELL (vazio se não voltou).
# stop + espera a sessão antiga sumir + start: um `restart` seco corre contra o fim da sessão e o login
# automático falha ("Session never registered"), caindo no greeter. Tenta até 3 vezes. O rm e o dconf desfazem
# a trava anti-crash do Shell (matar o Shell logo depois de subir o faz ligar disable-user-extensions).
vm_session_restart() {
    local attempt i t0=$SECONDS
    OLD_SHELL=$(vm_ssh 'pgrep -u gnoglass -x gnome-shell | head -1') NEW_SHELL=
    for attempt in 1 2 3; do
        vm_ssh 'sudo systemctl stop gdm; for i in $(seq 30); do pgrep -u gnoglass -x gnome-shell >/dev/null || break; sleep 1; done; sleep 3; rm -f /run/user/$(id -u)/gnome-shell-disable-extensions; DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus dconf write /org/gnome/shell/disable-user-extensions false; sudo systemctl start --no-block gdm'
        for ((i = 0; i < 30; i++)); do  # espera o gnome-shell novo do gnoglass
            NEW_SHELL=$(vm_ssh 'pgrep -u gnoglass -x gnome-shell | head -1' 2>/dev/null)
            [ -n "$NEW_SHELL" ] && [ "$NEW_SHELL" != "$OLD_SHELL" ] && break 2
            sleep 2
        done
        echo "$2: tentativa $attempt sem sessão do gnoglass" | tee -a "$1"
    done
    echo "$2: gnome-shell $OLD_SHELL -> ${NEW_SHELL:-?} após $((SECONDS - t0)) s" | tee -a "$1"
}
