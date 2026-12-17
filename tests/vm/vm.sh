#!/bin/bash
# Depuração manual: tests/vm/vm.sh <f44|deb43> up | ssh [cmd...] | shot <arquivo.png> | down
# `up` sobe um overlay novo (<vm>-dev.qcow2); `down` desliga e apaga. A sessão GNOME fica de pé para espiar (VNC ou shot).
set -euo pipefail
. "$(dirname "$0")/lib.sh"
vm_config "${1:-}"; cmd=${2:-}; shift 2 || true
DEV=$VMROOT/$VM-dev.qcow2
case $cmd in
up) need_space 3; rm -f "$DEV"; "$QEMU_IMG" create -q -f qcow2 -b "$BASE" -F qcow2 "$DEV" 2>/dev/null || "$QEMU_IMG" create -q -f qcow2 -b "$BASE" "$DEV"
    vm_start "$DEV"; vm_wait_ssh 240 && echo "ssh ok: bash tests/vm/vm.sh $VM ssh" ;;
ssh) vm_ssh "$@" ;;
shot) vm_shot "${1:?arquivo.png}" ;;
down) vm_stop; rm -f "$DEV" ;;
*) die "uso: vm.sh <vm> up|ssh|shot|down" ;;
esac
