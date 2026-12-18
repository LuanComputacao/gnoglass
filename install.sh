#!/bin/sh
# Instalador do Glass: baixa o release (ou usa esta pasta), instala o app, o tema e a extensão, aplica uma
# variante na 1ª vez e abre o app. Sem sudo; tudo no HOME. Uso: install.sh [--remove | --update]
# Só para testes: GLASS_RELEASE_URL (base do download), GLASS_NO_LAUNCH=1 (não abre o app).
set -eu

APP_ID=io.github.luancomputacao.Glass
RELEASE_URL=${GLASS_RELEASE_URL:-https://github.com/LuanComputacao/glass-theme/releases/latest/download}
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
PAYLOAD=$DATA/glass
DESKTOP=$DATA/applications/$APP_ID.desktop
ICON=$DATA/icons/hicolor/scalable/apps/$APP_ID.svg
DL=${XDG_CACHE_HOME:-$HOME/.cache}/glass-theme/dl
ITEMS='VERSION install.sh COPYING bin app extension dist palettes.json locale'

t() { # t <inglês> <português>: segue o idioma do sistema
    case "${LANGUAGE:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in pt*) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac
}
die() { t "$1" "$2" | sed 's/^/Glass: /' >&2; exit 1; }

fetch() { # fetch <url> <arquivo>: wget (Ubuntu/Debian) ou curl (Fedora)
    if command -v wget >/dev/null 2>&1 && wget -q -O "$2" "$1"; then return 0; fi
    command -v curl >/dev/null 2>&1 && curl -fsSL -o "$2" "$1"
}

check_requirements() {
    for bin in gnome-shell gjs tar gzip sha256sum; do
        command -v "$bin" >/dev/null 2>&1 ||
            die "missing $bin. Glass needs GNOME Shell 42, 43 or 44." "falta $bin. O Glass precisa do GNOME Shell 42, 43 ou 44."
    done
    major=$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9][0-9]*\).*/\1/p')
    case "$major" in
        42 | 43 | 44) ;;
        *) die "GNOME Shell ${major:-?} is not supported. Glass needs GNOME Shell 42, 43 or 44." \
               "GNOME Shell ${major:-?} não é suportado. O Glass precisa do GNOME Shell 42, 43 ou 44." ;;
    esac
}

find_source() { # define SRC: esta pasta (./install.sh de um tarball extraído ou clone compilado) ou o download
    SRC=
    case "$0" in
        install.sh | */install.sh)
            here=$(cd "$(dirname "$0")" && pwd)
            if [ -f "$here/VERSION" ] && [ -f "$here/bin/glass-theme" ]; then
                [ -d "$here/dist" ] || die "no compiled theme in $here/dist: run tests/build.sh first, or use the release." \
                                           "sem tema compilado em $here/dist: rode tests/build.sh antes, ou use o release."
                SRC=$here
                return 0
            fi ;;
    esac
    download
}

download() { # baixa e confere o release; define SRC=$DL/glass
    rm -rf "$DL" && mkdir -p "$DL"
    if ! fetch "$RELEASE_URL/glass.tar.gz" "$DL/glass.tar.gz" || ! fetch "$RELEASE_URL/glass.tar.gz.sha256" "$DL/glass.tar.gz.sha256"; then
        rm -rf "$DL"
        die "download failed. Without internet: get glass.tar.gz from the Releases page, extract it and run ./install.sh inside the glass folder." \
            "o download falhou. Sem internet: baixe o glass.tar.gz na página de Releases, extraia e rode ./install.sh dentro da pasta glass."
    fi
    # compara o hash direto: o nome de arquivo escrito no .sha256 não é confiável
    want=$(cut -d' ' -f1 "$DL/glass.tar.gz.sha256")
    got=$(sha256sum "$DL/glass.tar.gz" | cut -d' ' -f1)
    if [ -z "$want" ] || [ "$want" != "$got" ]; then
        rm -rf "$DL"
        die "the download is corrupt (checksum mismatch); nothing was changed. Try again." \
            "o download veio corrompido (checksum não bate); nada foi alterado. Tente de novo."
    fi
    tar -xzf "$DL/glass.tar.gz" -C "$DL"
    SRC=$DL/glass
}

install_payload() { # troca atômica: o app anterior fica intacto se algo falhar antes do último mv
    [ "$SRC" = "$PAYLOAD" ] && return 0
    mkdir -p "$DATA"
    rm -rf "$DATA/.glass.new" "$DATA/.glass.old"
    mkdir "$DATA/.glass.new"
    for item in $ITEMS; do
        [ -e "$SRC/$item" ] && cp -a "$SRC/$item" "$DATA/.glass.new/"
    done
    [ -d "$PAYLOAD" ] && mv "$PAYLOAD" "$DATA/.glass.old"
    if ! mv "$DATA/.glass.new" "$PAYLOAD"; then
        [ -d "$DATA/.glass.old" ] && mv "$DATA/.glass.old" "$PAYLOAD"
        die "could not install into $PAYLOAD; the previous app was kept." \
            "não deu para instalar em $PAYLOAD; o app anterior foi mantido."
    fi
    rm -rf "$DATA/.glass.old" "$DL"
}

is_ours() { [ ! -e "$PAYLOAD" ] || [ -f "$PAYLOAD/bin/glass-theme" ]; } # só mexemos no que é nosso

main() {
    if [ "${1:-}" = --remove ]; then
        rm -rf "$DATA/.glass.new" "$DATA/.glass.old"
        rm -f "$DESKTOP" "$ICON"
        if is_ours; then
            rm -rf "$PAYLOAD"
            t "The GnoGlass app was removed." "O app GnoGlass foi removido."
            return 0
        fi
        t "$PAYLOAD is not a Glass installation; it was left untouched." "$PAYLOAD não é uma instalação do Glass; não foi tocado." >&2
        return 1
    fi
    is_ours || die "$PAYLOAD exists and is not a Glass installation; I will not touch it. Move it away and try again." \
                   "$PAYLOAD existe e não é uma instalação do Glass; não vou mexer nele. Mova-o e tente de novo."
    if [ "${1:-}" = --update ]; then # baixa sempre (mesmo rodando do app instalado) e passa a vez ao instalador do release
        check_requirements
        download
        cur=$(cat "$PAYLOAD/VERSION" 2>/dev/null || echo 0) new=$(cat "$SRC/VERSION")
        # nunca volta de versão: um clone instalado pode estar à frente do release
        if [ "$(printf '%s\n%s\n' "$cur" "$new" | sort -V | tail -n 1)" = "$cur" ]; then
            rm -rf "$DL"
            t "Glass $cur is already the latest version." "O Glass $cur já é a versão mais recente."
            return 0
        fi
        GLASS_NO_LAUNCH=1 exec sh "$SRC/install.sh"
    fi
    check_requirements
    find_source
    install_payload
    cli=$PAYLOAD/bin/glass-theme
    "$cli" install || exit $?
    if ! state=$("$cli" status --json); then
        t "warning: could not read the current state; pick a variant in the GnoGlass app." \
          "aviso: não deu para ler o estado; escolha a variante no app GnoGlass." >&2
    elif printf '%s' "$state" | grep -q '"applied": null'; then
        "$cli" apply auto || t "warning: could not apply a variant; pick one in the GnoGlass app." \
                               "aviso: não deu para aplicar uma variante; escolha uma no app GnoGlass." >&2
    fi
    mkdir -p "$(dirname "$DESKTOP")" "$(dirname "$ICON")"
    # shortcut: um caminho com | ou & quebra o sed; HOME assim é raro (trocar por awk se aparecer)
    sed "s|@APP_ROOT@|$PAYLOAD|g" "$PAYLOAD/app/$APP_ID.desktop.in" > "$DESKTOP.tmp" && mv "$DESKTOP.tmp" "$DESKTOP"
    cp "$PAYLOAD/app/icons/$APP_ID.svg" "$ICON"
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA/applications" 2>/dev/null || true
    t "Glass $(cat "$PAYLOAD/VERSION") installed." "Glass $(cat "$PAYLOAD/VERSION") instalado."
    if [ "${XDG_SESSION_TYPE:-}" = wayland ]; then
        t "Last step: log out and back in so the top bar changes too." "Último passo: saia da sessão e entre de novo para a barra superior mudar também."
    else
        t "Last step: press Alt+F2, type r and press Enter so the top bar changes too." "Último passo: aperte Alt+F2, digite r e Enter para a barra superior mudar também."
    fi
    if [ -z "${GLASS_NO_LAUNCH:-}" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
        setsid gio launch "$DESKTOP" </dev/null >/dev/null 2>&1 &
    else
        t "Open GnoGlass from the applications menu." "Abra o GnoGlass pelo menu de aplicativos."
    fi
}

main "$@"
