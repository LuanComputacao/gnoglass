#!/bin/sh
# install.sh falso: registra a chamada; sai com o código de $FAKE_DIR/code.remove (padrão 0).
echo "remove $*" >> "$FAKE_DIR/calls.log"
[ -f "$FAKE_DIR/code.remove" ] && { echo "remove quebrado" >&2; exit "$(cat "$FAKE_DIR/code.remove")"; }
exit 0
