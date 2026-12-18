#!/bin/bash
# Cria a base provisionada de uma VM descartável: baixa e confere a imagem oficial, gera a chave ssh e o seed
# do cloud-init, provisiona (pacotes, login automático; Wayland, ou Xorg no u42) e deixa $VMROOT/<vm>-base.qcow2.
# uso: tests/vm/setup.sh <f44|deb43|u42>      (refazer: apague <vm>-base.qcow2)
set -euo pipefail
. "$(dirname "$0")/lib.sh"
vm_config "${1:-}"
[ -e "$BASE" ] && { echo "$BASE já existe; apague-o para refazer."; exit 0; }
mkdir -p "$DL" "$VMROOT/seeds"

# 1. Chave nova, só para estas VMs (nunca as de ~/.ssh).
[ -e "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C gnoglass-vm -f "$KEY"

# 2. Download + checksum oficial. A imagem é dado não confiável: pasta própria, sem rodar nada de dentro dela.
need_space "$NEED_GB"
cd "$DL"
curl -fsSL -o "$SUMS_FILE" "$BASE_URL/$SUMS_FILE"
[ -s "$IMG_FILE" ] || curl -fsSL --retry 3 -C - -o "$IMG_FILE" "$BASE_URL/$IMG_FILE"
case $VM in
f44) grep "($IMG_FILE)" "$SUMS_FILE" | sha256sum -c - ;;
u42) grep " \*\?$IMG_FILE\$" "$SUMS_FILE" | sha256sum -c - ;;
*) grep " $IMG_FILE\$" "$SUMS_FILE" | sha512sum -c - ;;
esac
cd - >/dev/null

# 3. Base = cópia da imagem original (que fica em dl-<vm>/), maior e já com o disco crescido.
need_space "$NEED_GB"
trap 'vm_stop; rm -f "$BASE.tmp"' EXIT # o .tmp tem vários GB: não deixar em erro
cp "$DL/$IMG_FILE" "$BASE.tmp"
"$QEMU_IMG" resize -f qcow2 "$BASE.tmp" "$DISK" >/dev/null

# 4. Seed do cloud-init: usuário, chave e o script de provisionamento.
SEED=$VMROOT/seeds/$VM
mkdir -p "$SEED"
{ cat "$HERE/cloud-init/common-provision.sh" "$HERE/cloud-init/$VM-provision.sh"; } | grep -v 'gnoglass-common.sh' |
    sed 's/^/      /' > "$SEED/script.txt"
awk -v pub="$(cat "$KEY.pub")" -v vm="$VM" -v script="$SEED/script.txt" '
    /@SCRIPT@/ { while ((getline l < script) > 0) print l; next }
    { gsub(/@PUBKEY@/, pub); gsub(/@VM@/, vm); print }' "$HERE/cloud-init/user-data.in" > "$SEED/user-data"
printf 'instance-id: gnoglass-%s\nlocal-hostname: gnoglass-%s\n' "$VM" "$VM" > "$SEED/meta-data"
cloud-localds "$SEED/seed.iso" "$SEED/user-data" "$SEED/meta-data"

# 5. Primeira inicialização: o cloud-init cria o usuário e roda o provisionamento.
vm_start "$BASE.tmp" "$SEED/seed.iso"
vm_wait_ssh 300 || die "ssh não subiu em 300 s (veja $SERIAL)"
echo "ssh ok; provisionando (log: ssh gnoglass@127.0.0.1 -p $PORT tail -f /var/log/gnoglass-provision.log)"
for ((i = 0; i < 1800; i += 10)); do
    vm_ssh 'test -e /var/lib/gnoglass-provisioned' 2>/dev/null && break
    vm_ssh 'grep -qx FAILED /var/log/gnoglass-provision.log' 2>/dev/null &&
        { vm_ssh 'tail -30 /var/log/gnoglass-provision.log' || true; die "provisionamento falhou"; }
    sleep 10
done
vm_ssh 'test -e /var/lib/gnoglass-provisioned' || die "provisionamento não terminou em 30 min"
vm_ssh 'sudo cp /var/log/gnoglass-provision.log /home/gnoglass/ && sudo chown gnoglass /home/gnoglass/gnoglass-provision.log' || true
vm_ssh 'cat /home/gnoglass/gnoglass-provision.log' > "$VMROOT/$VM-provision.log" || true
vm_stop clean
trap - EXIT

# 6. Compacta (descarta blocos liberados) e publica a base.
"$QEMU_IMG" convert -O qcow2 "$BASE.tmp" "$BASE"
rm -f "$BASE.tmp"
echo "pronto: $BASE ($(du -h "$BASE" | cut -f1))"
