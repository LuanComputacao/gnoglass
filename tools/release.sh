#!/usr/bin/env bash
# Monta build/release/{install.sh,gnoglass.tar.gz,gnoglass.tar.gz.sha256}. Uso: release.sh [--no-build]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

[ "${1:-}" = --no-build ] || SASSC=${SASSC:-sassc} bash tests/build.sh

ver=$(cat VERSION)
meta=$(python3 -c 'import json;print(json.load(open("extension/metadata.json"))["version-name"])')
[ "$ver" = "$meta" ] || { echo "release: VERSION ($ver) difere de version-name ($meta)" >&2; exit 1; }

dirs=$(python3 -c 'import json;print("\n".join(v["dir"] for v in json.load(open("palettes.json"))["variants"]))')
for d in $dirs; do
    [ -d "dist/$d" ] || { echo "release: dist/$d não existe: rode tests/build.sh" >&2; exit 1; }
done

R=build/release
rm -rf "$R" && mkdir -p "$R/stage/gnoglass/dist"
S=$R/stage/gnoglass
cp -r VERSION install.sh COPYING bin app extension palettes.json "$S/"
for d in $dirs; do cp -r "dist/$d" "$S/dist/"; done
find "$S" \( -name __pycache__ -o -name '*.pyc' \) -prune -exec rm -rf {} +
bash tools/i18n.sh compile "$S/locale"
cp -r "$S/locale" "$S/extension/"
tar -C "$R/stage" -czf "$R/gnoglass.tar.gz" gnoglass
(cd "$R" && sha256sum gnoglass.tar.gz > gnoglass.tar.gz.sha256)
cp install.sh "$R/"
rm -rf "$R/stage"
ls -1 "$ROOT/$R"/*
