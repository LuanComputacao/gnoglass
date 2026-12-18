#!/usr/bin/env bash
# Ferramenta de traduções do Glass. Uso: i18n.sh extract | update | compile <dest> | check
# I18N_ROOT muda a raiz (só testes).
set -euo pipefail
ROOT=${I18N_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}
cd "$ROOT"
DOMAIN=glass-theme
POT=po/$DOMAIN.pot

trap 'rm -f po/.labels.js' EXIT
langs() { grep -v '^\s*\(#\|$\)' po/LINGUAS; }

extract() { # extract [destino]: gera o .pot (JS do app e da extensão, rótulos das paletas, CLI em Python)
    local out=${1:-$POT}
    mkdir -p po
    python3 -c '
import json, sys
for v in json.load(open("palettes.json"))["variants"]:
    print("N_(%s);" % json.dumps(v["label"]))' > po/.labels.js
    local js=() f
    for f in app/*.js extension/*.js po/.labels.js; do [ -e "$f" ] && js+=("$f"); done
    rm -f "$out"
    xgettext -o "$out" --from-code=UTF-8 --add-location=file --sort-output --package-name=$DOMAIN \
        -L JavaScript -k_ -kN_ "${js[@]}"
    [ -f bin/glass-theme ] && xgettext -j -o "$out" --from-code=UTF-8 --add-location=file --sort-output \
        --package-name=$DOMAIN -L Python -k_ -kN_ bin/glass-theme
    rm -f po/.labels.js
}

case "${1:-}" in
    extract) extract ;;
    update)
        for l in $(langs); do msgmerge -q --update --backup=none "po/$l.po" "$POT"; done ;;
    compile)
        [ -n "${2:-}" ] || { echo "uso: i18n.sh compile <dest>" >&2; exit 1; }
        for l in $(langs); do
            mkdir -p "$2/$l/LC_MESSAGES"
            msgfmt --check -o "$2/$l/LC_MESSAGES/$DOMAIN.mo" "po/$l.po"
        done ;;
    check)
        tmp=$(mktemp -d); trap 'rm -rf "$tmp"; rm -f po/.labels.js' EXIT
        extract "$tmp/new.pot"
        if ! diff <(grep -v '^"POT-Creation-Date' "$POT") <(grep -v '^"POT-Creation-Date' "$tmp/new.pot") >/dev/null; then
            echo "i18n: $POT desatualizado: rode tools/i18n.sh extract e update" >&2; exit 1
        fi
        rc=0
        for l in $(langs); do
            if ! stats=$(msgfmt --check --statistics -o /dev/null "po/$l.po" 2>&1); then
                echo "i18n: $l: $stats" >&2; rc=1
            else case "$stats" in *untranslated* | *fuzzy*) echo "i18n: $l: $stats" >&2; rc=1 ;; esac; fi
            msgcmp "po/$l.po" "$POT" || { echo "i18n: $l diverge do .pot" >&2; rc=1; }
        done
        exit $rc ;;
    *) echo "uso: i18n.sh extract | update | compile <dest> | check" >&2; exit 1 ;;
esac
