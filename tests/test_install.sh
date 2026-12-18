#!/usr/bin/env bash
# Testa o install.sh com um CLI falso, arquivos de app falsos e um servidor HTTP local (127.0.0.1).
# Tudo em HOME/XDG descartáveis; nunca toca o HOME real.
set -u
REPO=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d)
FAILS=0
trap 'kill $SRVPID 2>/dev/null; rm -rf "$T"' EXIT

ok() { echo "ok $1"; }
bad() { echo "FALHOU $1: $2"; FAILS=$((FAILS + 1)); }

WORK=$T/work SRV=$T/srv STUBS=$T/stubs
mkdir -p "$WORK/gnoglass/bin" "$WORK/gnoglass/app/icons" "$WORK/gnoglass/dist/GnoGlass-macOS-Dark" "$SRV" "$STUBS"
mk_fixture() { # mk_fixture <versão>
    echo "$1" > "$WORK/gnoglass/VERSION"
    cp "$REPO/install.sh" "$WORK/gnoglass/install.sh"
    cp "$REPO/COPYING" "$REPO/palettes.json" "$WORK/gnoglass/"
    cat > "$WORK/gnoglass/bin/gnoglass" <<'CLI'
#!/bin/sh
echo "$*" >> "$FAKE_DIR/calls.log"
[ "$1" = status ] && cat "$FAKE_DIR/status.json"
[ "$1" = apply ] && sed -i 's/"applied": null/"applied": "macos-light"/' "$FAKE_DIR/status.json"
[ -f "$FAKE_DIR/code.$1" ] && exit "$(cat "$FAKE_DIR/code.$1")"
exit 0
CLI
    chmod +x "$WORK/gnoglass/bin/gnoglass"
    echo 'Exec=gjs -m "@APP_ROOT@/app/main.js"' > "$WORK/gnoglass/app/io.github.luancomputacao.GnoGlass.desktop.in"
    echo '<svg/>' > "$WORK/gnoglass/app/icons/io.github.luancomputacao.GnoGlass.svg"
    echo '[Desktop Entry]' > "$WORK/gnoglass/dist/GnoGlass-macOS-Dark/index.theme"
}
publish() { # publica o tarball e o install.sh em $SRV
    tar -C "$WORK" -czf "$SRV/gnoglass.tar.gz" gnoglass
    (cd "$SRV" && sha256sum gnoglass.tar.gz > gnoglass.tar.gz.sha256)
    cp "$REPO/install.sh" "$SRV/"
}
mk_fixture 0.2.0
publish

printf '#!/bin/sh\necho "GNOME Shell ${FAKE_SHELL_VERSION:-42.9}"\n' > "$STUBS/gnome-shell"
printf '#!/bin/sh\nexit 0\n' > "$STUBS/gjs"
chmod +x "$STUBS"/*

PORT=$(python3 -c "import socket;s=socket.socket();s.bind(('127.0.0.1',0));print(s.getsockname()[1]);s.close()")
python3 -m http.server --bind 127.0.0.1 "$PORT" --directory "$SRV" >/dev/null 2>&1 &
SRVPID=$!
URL=http://127.0.0.1:$PORT
for _ in $(seq 50); do curl -s -o /dev/null "$URL/" && break; sleep 0.1; done

new_env() { # novo HOME/XDG e estado do CLI falso para um caso
    E=$(mktemp -d -p "$T")
    export HOME=$E/home XDG_DATA_HOME=$E/home/.local/share XDG_CACHE_HOME=$E/home/.cache FAKE_DIR=$E/fake
    mkdir -p "$HOME" "$FAKE_DIR"
    echo '{"installed": true, "version": "0.2.0", "applied": null, "gtk_theme": null, "ext_installed": true, "ext_enabled": true}' > "$FAKE_DIR/status.json"
    export GNOGLASS_NO_LAUNCH=1 GNOGLASS_RELEASE_URL=$URL PATH=$STUBS:$ORIG_PATH
    unset XDG_SESSION_TYPE FAKE_SHELL_VERSION
}
ORIG_PATH=$PATH
DESK=io.github.luancomputacao.GnoGlass.desktop
ICONF=io.github.luancomputacao.GnoGlass.svg

# 1: o comando do README, ao pé da letra
new_env
sh -c "$(wget -qO- "$URL/install.sh" 2>/dev/null || curl -fsSL "$URL/install.sh")" >"$E/out" 2>&1
rc=$?
if [ $rc -eq 0 ] && [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ] &&
    grep -qxF "Exec=gjs -m \"$XDG_DATA_HOME/gnoglass/app/main.js\"" "$XDG_DATA_HOME/applications/$DESK" &&
    ! grep -q @APP_ROOT@ "$XDG_DATA_HOME/applications/$DESK" &&
    [ -f "$XDG_DATA_HOME/icons/hicolor/scalable/apps/$ICONF" ] &&
    [ "$(tr '\n' ',' < "$FAKE_DIR/calls.log")" = "install,status --json,apply auto," ]; then ok 1
else bad 1 "rc=$rc $(cat "$E/out") calls=$(cat "$FAKE_DIR/calls.log" 2>/dev/null)"; fi

# 2: sem wget (o stub falha) -> curl
new_env
printf '#!/bin/sh\nexit 1\n' > "$STUBS/wget"; chmod +x "$STUBS/wget"
sh -c "$(curl -fsSL "$URL/install.sh")" >"$E/out" 2>&1
rc=$?
rm -f "$STUBS/wget"
if [ $rc -eq 0 ] && [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ]; then ok 2; else bad 2 "rc=$rc $(cat "$E/out")"; fi

# 3: hash errado
new_env
cp "$SRV/gnoglass.tar.gz.sha256" "$T/sha.good"
printf '%064d  gnoglass.tar.gz\n' 0 > "$SRV/gnoglass.tar.gz.sha256"
sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
cp "$T/sha.good" "$SRV/gnoglass.tar.gz.sha256"
if [ $rc -eq 1 ] && [ ! -e "$XDG_DATA_HOME/gnoglass" ] && [ ! -e "$XDG_DATA_HOME/applications/$DESK" ] && [ ! -e "$XDG_CACHE_HOME/gnoglass/dl" ]; then ok 3
else bad 3 "rc=$rc $(cat "$E/out")"; fi

# 4: Shell fora do suporte
for v in 41.0 45.0; do
    new_env
    FAKE_SHELL_VERSION=$v sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
    if [ $rc -eq 1 ] && [ ! -e "$XDG_DATA_HOME/gnoglass" ] && [ ! -e "$XDG_DATA_HOME/applications/$DESK" ] && grep -q 42 "$E/out"; then ok "4 ($v)"
    else bad "4 ($v)" "rc=$rc $(cat "$E/out")"; fi
done

# 5: atualização (variante já aplicada)
new_env
sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
mk_fixture 0.2.1; publish
sed -i 's/"applied": null/"applied": "mocha"/' "$FAKE_DIR/status.json"
: > "$FAKE_DIR/calls.log"
sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
if [ $rc -eq 0 ] && [ "$(cat "$XDG_DATA_HOME/gnoglass/VERSION")" = 0.2.1 ] && ! grep -q 'apply auto' "$FAKE_DIR/calls.log" &&
    [ ! -e "$XDG_DATA_HOME/.gnoglass.new" ] && [ ! -e "$XDG_DATA_HOME/.gnoglass.old" ]; then ok 5
else bad 5 "rc=$rc $(cat "$E/out")"; fi
mk_fixture 0.2.0; publish

# 6: --remove
new_env
sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
mkdir -p "$HOME/.themes"; : > "$HOME/.themes/x"
sh "$XDG_DATA_HOME/gnoglass/install.sh" --remove >"$E/out" 2>&1; rc=$?
if [ $rc -eq 0 ] && [ ! -e "$XDG_DATA_HOME/gnoglass" ] && [ ! -e "$XDG_DATA_HOME/applications/$DESK" ] &&
    [ ! -e "$XDG_DATA_HOME/icons/hicolor/scalable/apps/$ICONF" ] && [ -e "$HOME/.themes/x" ]; then ok 6
else bad 6 "rc=$rc $(cat "$E/out")"; fi

# 7: modo local, sem rede (porta fechada)
new_env
mkdir -p "$E/x" && tar -xzf "$SRV/gnoglass.tar.gz" -C "$E/x"
(cd "$E/x/gnoglass" && GNOGLASS_RELEASE_URL=http://127.0.0.1:1 ./install.sh) >"$E/out" 2>&1; rc=$?
if [ $rc -eq 0 ] && [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ] && [ -f "$XDG_DATA_HOME/applications/$DESK" ]; then ok 7
else bad 7 "rc=$rc $(cat "$E/out")"; fi

# 8: clone sem dist/
new_env
mkdir -p "$E/clone/bin"
echo 0.2.0 > "$E/clone/VERSION"; cp "$REPO/install.sh" "$E/clone/"; cp "$WORK/gnoglass/bin/gnoglass" "$E/clone/bin/"
(cd "$E/clone" && ./install.sh) >"$E/out" 2>&1; rc=$?
if [ $rc -eq 1 ] && grep -q build "$E/out"; then ok 8; else bad 8 "rc=$rc $(cat "$E/out")"; fi

# 9: CLI ocupado
new_env
echo 6 > "$FAKE_DIR/code.install"
sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
if [ $rc -eq 6 ] && [ ! -e "$XDG_DATA_HOME/applications/$DESK" ]; then ok 9; else bad 9 "rc=$rc $(cat "$E/out")"; fi

# 9b: falha no 2º mv da troca -> o app anterior continua e sai com 1
new_env
sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
mk_fixture 0.2.1; publish
REALMV=$(command -v mv)
printf '#!/bin/sh\n[ "$1" = "$XDG_DATA_HOME/.gnoglass.new" ] && exit 1\nexec %s "$@"\n' "$REALMV" > "$STUBS/mv"; chmod +x "$STUBS/mv"
sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
rm -f "$STUBS/mv"
if [ $rc -eq 1 ] && [ "$(cat "$XDG_DATA_HOME/gnoglass/VERSION")" = 0.2.0 ]; then ok 9b; else bad 9b "rc=$rc $(cat "$E/out")"; fi
mk_fixture 0.2.0; publish

# 12: $XDG_DATA_HOME/gnoglass alheio -> a instalação recusa e não toca nos dados
new_env
mkdir -p "$XDG_DATA_HOME/gnoglass"; echo x > "$XDG_DATA_HOME/gnoglass/dados.txt"
sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
if [ $rc -ne 0 ] && [ -f "$XDG_DATA_HOME/gnoglass/dados.txt" ] && grep -q 'not a GnoGlass installation' "$E/out" && [ ! -e "$XDG_DATA_HOME/applications/$DESK" ]; then ok 12
else bad 12 "rc=$rc $(cat "$E/out")"; fi

# 13: --remove com pasta alheia -> mantém os dados, remove só o .desktop e o ícone
new_env
mkdir -p "$XDG_DATA_HOME/gnoglass" "$XDG_DATA_HOME/applications" "$XDG_DATA_HOME/icons/hicolor/scalable/apps"
echo x > "$XDG_DATA_HOME/gnoglass/dados.txt"
touch "$XDG_DATA_HOME/applications/$DESK" "$XDG_DATA_HOME/icons/hicolor/scalable/apps/$ICONF"
sh "$REPO/install.sh" --remove >"$E/out" 2>&1; rc=$?
if [ $rc -ne 0 ] && [ -f "$XDG_DATA_HOME/gnoglass/dados.txt" ] && grep -q 'not a GnoGlass installation' "$E/out" &&
    [ ! -e "$XDG_DATA_HOME/applications/$DESK" ] && [ ! -e "$XDG_DATA_HOME/icons/hicolor/scalable/apps/$ICONF" ]; then ok 13
else bad 13 "rc=$rc $(cat "$E/out")"; fi

# 14: --update a partir do app instalado baixa o release novo e instala por cima
new_env
sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
mk_fixture 0.2.1; publish
sh "$XDG_DATA_HOME/gnoglass/install.sh" --update >"$E/out" 2>&1; rc=$?
if [ $rc -eq 0 ] && [ "$(cat "$XDG_DATA_HOME/gnoglass/VERSION")" = 0.2.1 ] && [ ! -e "$XDG_CACHE_HOME/gnoglass/dl" ] &&
    [ ! -e "$XDG_DATA_HOME/.gnoglass.new" ] && [ ! -e "$XDG_DATA_HOME/.gnoglass.old" ]; then ok 14; else bad 14 "rc=$rc $(cat "$E/out")"; fi
mk_fixture 0.2.0; publish

# 14b: --update com checksum ruim -> nada muda
new_env
sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
mk_fixture 0.2.1; publish
echo 0000 > "$SRV/gnoglass.tar.gz.sha256"
sh "$XDG_DATA_HOME/gnoglass/install.sh" --update >"$E/out" 2>&1; rc=$?
if [ $rc -eq 1 ] && [ "$(cat "$XDG_DATA_HOME/gnoglass/VERSION")" = 0.2.0 ]; then ok 14b; else bad 14b "rc=$rc $(cat "$E/out")"; fi
mk_fixture 0.2.0; publish

# 14c: --update com o instalado igual ou mais novo que o release -> não reinstala nem volta de versão
for v in 0.2.0 0.2.10; do
    new_env
    sh -c "$(cat "$REPO/install.sh")" >/dev/null 2>&1
    echo "$v" > "$XDG_DATA_HOME/gnoglass/VERSION"; : > "$FAKE_DIR/calls.log"
    rel=0.2.9; [ "$v" = 0.2.0 ] && rel=0.2.0; mk_fixture $rel; publish
    sh "$XDG_DATA_HOME/gnoglass/install.sh" --update >"$E/out" 2>&1; rc=$?
    if [ $rc -eq 0 ] && [ "$(cat "$XDG_DATA_HOME/gnoglass/VERSION")" = "$v" ] && [ ! -s "$FAKE_DIR/calls.log" ] &&
        grep -q 'already the latest' "$E/out" && [ ! -e "$XDG_CACHE_HOME/gnoglass/dl" ]; then ok "14c ($v)"
    else bad "14c ($v)" "rc=$rc $(cat "$E/out")"; fi
done
mk_fixture 0.2.0; publish

# 15: Glass 0.2.0 instalado -> o instalador roda o uninstall dele, limpa o app velho e reaplica a variante com o CLI novo
old_glass() { # old_glass <código do uninstall> [status json]: CLI velho falso + payload, .desktop e ícone velhos
    new_env
    st=${2:-}; [ -n "$st" ] || st='{"applied": "mocha"}'
    echo "$st" > "$FAKE_DIR/old-status.json"
    mkdir -p "$HOME/.local/bin" "$XDG_DATA_HOME/glass/bin" "$XDG_DATA_HOME/applications" "$XDG_DATA_HOME/icons/hicolor/scalable/apps"
    cat > "$HOME/.local/bin/glass-theme" <<CLI
#!/bin/sh
echo "\$*" >> "$FAKE_DIR/old.log"
[ "\$1" = status ] && cat "$FAKE_DIR/old-status.json"
[ "\$1" = uninstall ] && exit $1
exit 0
CLI
    chmod +x "$HOME/.local/bin/glass-theme"; cp "$HOME/.local/bin/glass-theme" "$XDG_DATA_HOME/glass/bin/glass-theme"
    : > "$XDG_DATA_HOME/applications/io.github.luancomputacao.Glass.desktop"
    : > "$XDG_DATA_HOME/icons/hicolor/scalable/apps/io.github.luancomputacao.Glass.svg"
    sh -c "$(cat "$REPO/install.sh")" >"$E/out" 2>&1; rc=$?
}
old_gone() { [ ! -e "$XDG_DATA_HOME/glass" ] && [ ! -e "$XDG_DATA_HOME/applications/io.github.luancomputacao.Glass.desktop" ] &&
    [ ! -e "$XDG_DATA_HOME/icons/hicolor/scalable/apps/io.github.luancomputacao.Glass.svg" ]; }
old_glass 0
if [ $rc -eq 0 ] && grep -qx uninstall "$FAKE_DIR/old.log" && old_gone && [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ] &&
    grep -qx 'apply mocha' "$FAKE_DIR/calls.log" && ! grep -q 'apply auto' "$FAKE_DIR/calls.log"; then ok 15
else bad 15 "rc=$rc $(cat "$E/out")"; fi

# 15b: o uninstall do Glass velho falha -> nada do GnoGlass é instalado e o app velho fica
old_glass 1
if [ $rc -ne 0 ] && [ ! -e "$XDG_DATA_HOME/gnoglass" ] && [ -f "$XDG_DATA_HOME/glass/bin/glass-theme" ] && [ ! -e "$XDG_CACHE_HOME/gnoglass/dl" ]; then ok 15b
else bad 15b "rc=$rc $(cat "$E/out")"; fi

# 15c: uninstall com código 5 (algum backup não voltou) -> avisa e segue
old_glass 5
if [ $rc -eq 0 ] && old_gone && [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ] && grep -q 'backup' "$E/out"; then ok 15c
else bad 15c "rc=$rc $(cat "$E/out")"; fi

# 15d: sobrou só o comando velho, sem instalação -> não roda o uninstall dele (daria 4), limpa e instala
old_glass 4 '{"installed": false, "version": null, "applied": null}'
if [ $rc -eq 0 ] && ! grep -qx uninstall "$FAKE_DIR/old.log" && old_gone && [ ! -e "$HOME/.local/bin/glass-theme" ] &&
    [ -f "$XDG_DATA_HOME/gnoglass/VERSION" ] && grep -qx 'apply auto' "$FAKE_DIR/calls.log"; then ok 15d
else bad 15d "rc=$rc $(cat "$E/out")"; fi

# 10: release (precisa do app/ e do dist/ do repo)
if [ -f "$REPO/app/main.js" ] && [ "$(ls "$REPO/dist" 2>/dev/null | grep -c '^GnoGlass-')" -ge 10 ]; then
    R=$REPO/build/release
    if bash "$REPO/tools/release.sh" --no-build >"$T/rel.out" 2>&1 &&
        [ -f "$R/install.sh" ] && [ -f "$R/gnoglass.tar.gz" ] && (cd "$R" && sha256sum -c --status gnoglass.tar.gz.sha256); then
        L=$(tar -tzf "$R/gnoglass.tar.gz"); miss=
        for f in VERSION install.sh bin/gnoglass app/main.js extension/metadata.json palettes.json dist/GnoGlass-macOS-Dark/index.theme; do
            echo "$L" | grep -qxF "gnoglass/$f" || miss="$miss $f"
        done
        if [ -z "$miss" ] && ! echo "$L" | grep -qE '^gnoglass/(\.git|src|tests)(/|$)'; then ok 10; else bad 10 "faltam:$miss ou sobra .git/src/tests"; fi
    else bad 10 "$(cat "$T/rel.out")"; fi
else echo "SKIP release: app/ ou dist/ ausente neste ramo"; fi

# 11: ponta a ponta com o CLI real (dconf próprio, dentro de dbus-run-session), local, sem rede
if command -v dbus-run-session >/dev/null && command -v dconf >/dev/null; then
    new_env
    P=$E/payload/gnoglass; mkdir -p "$P/dist" "$E/run" "$E/sysext" "$HOME/.config"; chmod 700 "$E/run"
    cp -r "$REPO/bin" "$REPO/extension" "$REPO/app" "$P/"
    cp "$REPO/install.sh" "$REPO/VERSION" "$REPO/COPYING" "$REPO/palettes.json" "$P/"
    bash "$REPO/tools/i18n.sh" compile "$P/locale" >/dev/null 2>&1
    for d in GnoGlass-macOS-Light GnoGlass-macOS-Dark; do
        mkdir -p "$P/dist/$d/gtk-3.0" "$P/dist/$d/gtk-4.0" "$P/dist/$d/assets"
        echo "/* $d */" | tee "$P/dist/$d/gtk-3.0/gtk.css" > "$P/dist/$d/gtk-4.0/gtk.css"
        echo '[Desktop Entry]' > "$P/dist/$d/index.theme"
        echo '{"selected_bg": "#0975e3"}' > "$P/dist/$d/colors.json"
        echo '<svg/>' > "$P/dist/$d/assets/a.svg"
    done
    cat > "$E/e2e.sh" <<'SH'
dconf write /org/gnome/desktop/interface/color-scheme "'prefer-dark'"
dconf write /org/gnome/desktop/interface/gtk-theme "'Adwaita'"
cd "$P" && ./install.sh || { echo "install.sh rc=$?"; exit 1; }
sj=$("$HOME/.local/bin/gnoglass" status --json) || exit 1
[ -d "$HOME/.themes/GnoGlass-macOS-Dark" ] || { echo "sem tema"; exit 1; }
case $sj in *'"applied": "macos-dark"'*'"ext_enabled": true'*) ;; *) echo "status: $sj"; exit 1 ;; esac
[ -f "$XDG_DATA_HOME/applications/io.github.luancomputacao.GnoGlass.desktop" ] || { echo "sem .desktop"; exit 1; }
[ "$(dconf read /org/gnome/desktop/interface/gtk-theme)" = "'GnoGlass-macOS-Dark'" ] || { echo "gtk-theme não mudou"; exit 1; }
"$HOME/.local/bin/gnoglass" uninstall || exit 1
sh "$XDG_DATA_HOME/gnoglass/install.sh" --remove || exit 1
[ "$(dconf read /org/gnome/desktop/interface/gtk-theme)" = "'Adwaita'" ] || { echo "gtk-theme não voltou"; exit 1; }
[ ! -e "$HOME/.themes/GnoGlass-macOS-Dark" ] && [ ! -e "$XDG_DATA_HOME/gnoglass" ] || { echo "sobrou arquivo"; exit 1; }
SH
    XDG_RUNTIME_DIR=$E/run XDG_CONFIG_HOME=$HOME/.config XDG_STATE_HOME=$HOME/.local/state GNOGLASS_SYSTEM_EXT_DIR=$E/sysext \
        GIO_USE_VFS=local GVFS_DISABLE_FUSE=1 P=$P DBUS_SESSION_BUS_ADDRESS= \
        dbus-run-session -- bash "$E/e2e.sh" >"$E/out" 2>&1; rc=$?
    if [ $rc -eq 0 ]; then ok 11; else bad 11 "rc=$rc $(cat "$E/out")"; fi
elif [ -n "${CI:-}" ]; then bad 11 "sem dbus-run-session/dconf no CI"
else echo "SKIP 11: sem dbus-run-session/dconf"; fi

[ $FAILS -eq 0 ] && echo "INSTALL-TESTS ok" || { echo "INSTALL-TESTS: $FAILS falha(s)"; exit 1; }
