#!/bin/sh
# install.sh falso: só registra a chamada.
echo "remove $*" >> "$FAKE_DIR/calls.log"
