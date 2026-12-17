#!/bin/bash
# Roda tests/test_cli.py num ambiente descartável: HOME, XDG_* e uma sessão D-Bus próprios
# (logo, dconf e Flatpak próprios). Nunca toca o sistema real.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(mktemp -d /tmp/glass-cli-test.XXXXXX)
export HOME=$ROOT/home XDG_CONFIG_HOME=$ROOT/home/.config XDG_DATA_HOME=$ROOT/home/.local/share \
       XDG_STATE_HOME=$ROOT/home/.local/state GLASS_TEST_ROOT=$ROOT
mkdir -p "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_STATE_HOME"
unset DBUS_SESSION_BUS_ADDRESS
dbus-run-session -- python3 -m unittest tests/test_cli.py -v
rm -rf "$ROOT"
