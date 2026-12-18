#!/bin/sh
# CLI falso: registra a chamada e responde conforme $FAKE_DIR.
echo "$*" >> "$FAKE_DIR/calls.log"
case "$1" in
    status) [ -f "$FAKE_DIR/status.fail" ] && { echo "status quebrado" >&2; exit 1; }
            cat "$FAKE_DIR/status.json" ;;
    install) [ -f "$FAKE_DIR/status.after-install.json" ] && cp "$FAKE_DIR/status.after-install.json" "$FAKE_DIR/status.json" ;;
esac
exit "$(cat "$FAKE_DIR/code.$1" 2>/dev/null || echo 0)"
