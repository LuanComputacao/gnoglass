#!/bin/bash
# Testes do app GnoGlass: partes puras (gjs -m) e um cenário de interface por processo, sob Xvfb,
# com CLI falso, Shell falso (D-Bus de sessão de teste) e HOME/XDG isolados. Nada toca o dconf nem a tela do usuário.
# uso: bash tests/app/run.sh   (capturas em $GNOGLASS_APP_SHOTS; padrão: pasta temporária)
set -u
cd "$(dirname "$0")/../.."
ROOT=$PWD
export ADW_DISABLE_PORTAL=1 GTK_USE_PORTAL=0 NO_AT_BRIDGE=1 GIO_USE_VFS=local GVFS_DISABLE_FUSE=1 GSK_RENDERER=cairo GDK_BACKEND=x11 LANGUAGE=en
unset WAYLAND_DISPLAY

if [ "${1:-}" = --scenario ]; then
    # Dentro do dbus-run-session: prepara o cenário, sobe o Shell falso, roda a interface.
    S=$2
    export SCENARIO=$S FAKE_DIR=$WORK/fake-$S OUT=$SHOTS
    mkdir -p "$FAKE_DIR" "$OUT" "$WORK/sys-plain"
    export HOME=$WORK/home-$S XDG_DATA_HOME=$WORK/home-$S/data XDG_STATE_HOME=$WORK/home-$S/state XDG_CONFIG_HOME=$WORK/home-$S/config XDG_CACHE_HOME=$WORK/home-$S/cache
    mkdir -p "$XDG_DATA_HOME" "$XDG_STATE_HOME" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
    export GSETTINGS_BACKEND=memory GSETTINGS_SCHEMA_DIR=$WORK/schemas
    export GNOGLASS_CLI=$ROOT/tests/app/fake-cli.sh GNOGLASS_INSTALL_SH=$ROOT/tests/app/fake-install.sh
    export GNOGLASS_SYSTEM_EXT_DIR=$WORK/sys-plain XDG_SESSION_TYPE=x11
    OKST='{"installed": true, "version": "0.2.0", "applied": "macos-dark", "gtk_theme": "GnoGlass-macOS-Dark", "ext_installed": true, "ext_enabled": true}'
    export FAKE_EXT_INFO='{"state":1,"version":2}'
    echo "$OKST" > "$FAKE_DIR/status.json"
    EXT=$XDG_DATA_HOME/gnome-shell/extensions/gnoglass@luancomputacao
    mkdir -p "$EXT"; echo '{"version": 2}' > "$EXT/metadata.json"
    case $S in
        activate-x11) export FAKE_EXT_INFO='{}' ;;
        update-wayland) export XDG_SESSION_TYPE=wayland; echo "${OKST/0.2.0\", \"applied/0.1.0\", \"applied}" > "$FAKE_DIR/status.json" ;;
        ext-error-pop) export FAKE_EXT_INFO='{"state":3,"error":"boom","version":2}'
            mkdir -p "$WORK/sys-pop/pop-cosmic@system76.com"; export GNOGLASS_SYSTEM_EXT_DIR=$WORK/sys-pop ;;
        not-installed) echo '{"installed": false, "version": null, "applied": null}' > "$FAKE_DIR/status.json"
            echo '{"installed": true, "version": "0.2.0", "applied": null, "gtk_theme": null, "ext_installed": true, "ext_enabled": true}' > "$FAKE_DIR/status.after-install.json" ;;
        uninstall-5) echo 5 > "$FAKE_DIR/code.uninstall" ;;
        uninstall-fail) echo 1 > "$FAKE_DIR/code.uninstall" ;;
        update-fail) echo 1 > "$FAKE_DIR/code.update" ;;
        remove-fail) echo 1 > "$FAKE_DIR/code.remove" ;;
        pt-br) export LANGUAGE=pt_BR GNOGLASS_LOCALE_DIR=$WORK/locale ;;
        cli-error) touch "$FAKE_DIR/status.fail" ;;
    esac
    gjs -m tests/app/fake-shell.js & SHELL_PID=$!
    for _ in $(seq 100); do [ -e "$FAKE_DIR/ready" ] && break; sleep 0.1; done
    # Arquivo, não pipe: os daemons da sessão (a11y) herdam o stdout e seguram o pipe aberto.
    timeout 90 xvfb-run -a -s "-screen 0 1400x2000x24" gjs -m tests/app/ui-smoke.js > "$WORK/out-$S.txt" 2>&1
    RC=$?
    grep -E 'APP-CHECK|^(capture|.*@file)|Gjs-CRITICAL|JS ERROR' "$WORK/out-$S.txt"
    grep -q "^APP-CHECK ok $S\$" "$WORK/out-$S.txt" || RC=1
    kill $SHELL_PID 2>/dev/null
    exit "$RC"
fi

for bin in gjs xvfb-run dbus-run-session glib-compile-schemas; do command -v "$bin" >/dev/null || { echo "falta: $bin" >&2; exit 1; }; done
export WORK=$(mktemp -d /tmp/gnoglass-app.XXXXXX)
trap 'rm -rf "$WORK"' EXIT
export SHOTS=${GNOGLASS_APP_SHOTS:-$WORK/shots}
mkdir -p "$SHOTS" "$WORK/schemas"
bash tools/i18n.sh compile "$WORK/locale" || exit 1
cp extension/schemas/*.xml "$WORK/schemas/"
glib-compile-schemas "$WORK/schemas" || exit 1

# Barramento sem serviços ativáveis: o portal e o a11y do host não sobem (e atrasam cada janela em 30 s).
cat > "$WORK/bus.conf" <<'XML'
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir=/tmp</listen>
  <auth>EXTERNAL</auth>
  <policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy>
</busconfig>
XML
fail=0
for t in state cli preview; do
    GNOGLASS_TEST_OUT=$SHOTS gjs -m tests/app/$t.test.js || fail=1
done
for s in ${GNOGLASS_APP_SCENARIOS:-panel-ok activate-x11 update-wayland ext-error-pop uninstall uninstall-5 uninstall-fail update-fail remove-fail not-installed cli-error pt-br}; do
    dbus-run-session --config-file="$WORK/bus.conf" -- bash "$0" --scenario "$s" || fail=1
done
[ $fail = 0 ] && echo "APP-TESTS ok" || { echo "APP-TESTS FALHOU"; exit 1; }
