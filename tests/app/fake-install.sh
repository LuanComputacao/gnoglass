#!/bin/sh
# install.sh falso: registra a chamada; sai com o código de $FAKE_DIR/code.update (--update) ou code.remove (--remove), padrão 0.
echo "install.sh $*" >> "$FAKE_DIR/calls.log"
case "$1" in --update) k=update ;; *) k=remove ;; esac
[ -f "$FAKE_DIR/code.$k" ] && { echo "$k quebrado" >&2; exit "$(cat "$FAKE_DIR/code.$k")"; }
exit 0
