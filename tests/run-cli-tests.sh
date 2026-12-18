#!/bin/bash
# Roda tests/test_cli.py num ambiente descartável: HOME, XDG_* e uma sessão D-Bus próprios
# (logo, dconf e Flatpak próprios). Nunca toca o sistema real. Cada teste cria o próprio HOME dentro de $ROOT.
set -euo pipefail
cd "$(dirname "$0")/.."
export GIO_USE_VFS=local GVFS_DISABLE_FUSE=1  # nenhum gvfsd ativado (sobrevivia ao fim do teste)
ROOT=$(mktemp -d /tmp/gnoglass-cli-test.XXXXXX)
trap 'rm -rf "$ROOT"' EXIT
export HOME=$ROOT/home XDG_CONFIG_HOME=$ROOT/home/.config XDG_DATA_HOME=$ROOT/home/.local/share \
       XDG_STATE_HOME=$ROOT/home/.local/state GNOGLASS_TEST_ROOT=$ROOT
# XDG_RUNTIME_DIR próprio: o dconf-service não marca o shm da sessão real (e execuções em paralelo não colidem)
mkdir -p "$XDG_CONFIG_HOME" -m 700 "$ROOT/run" && chmod 700 "$ROOT/run"
export XDG_RUNTIME_DIR=$ROOT/run
unset DBUS_SESSION_BUS_ADDRESS
if command -v msgfmt >/dev/null; then  # gettext não vem em toda imagem mínima (u42, deb43 das VMs)
    bash tools/i18n.sh compile "$ROOT/locale"
    export GNOGLASS_LOCALE=$ROOT/locale
else
    echo "msgfmt ausente: test_messages_pt_br fica de fora" >&2
fi
dbus-run-session -- python3 -m unittest "${@:-tests/test_cli.py}" -v  # args opcionais: ids de testes
