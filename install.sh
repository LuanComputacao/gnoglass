#!/bin/sh
# Instalador do GnoGlass: baixa o release (ou usa esta pasta), instala o app, o tema e a extensão, aplica uma
# variante na 1ª vez e abre o app. Sem sudo; tudo no HOME. Uso: install.sh [--remove | --update]
# Só para testes: GNOGLASS_RELEASE_URL (base do download), GNOGLASS_NO_LAUNCH=1 (não abre o app).
set -eu

APP_ID=io.github.luancomputacao.GnoGlass
RELEASE_URL=${GNOGLASS_RELEASE_URL:-https://github.com/LuanComputacao/gnoglass/releases/latest/download}
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
PAYLOAD=$DATA/gnoglass
DESKTOP=$DATA/applications/$APP_ID.desktop
ICON=$DATA/icons/hicolor/scalable/apps/$APP_ID.svg
DL=${XDG_CACHE_HOME:-$HOME/.cache}/gnoglass/dl
ITEMS='VERSION install.sh COPYING bin app extension dist palettes.json locale'

t() { # t <inglês> <português>: segue o idioma do sistema
    case "${LANGUAGE:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in pt*) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac
}
die() { t "$1" "$2" | sed 's/^/GnoGlass: /' >&2; exit 1; }

fetch() { # fetch <url> <arquivo>: wget (Ubuntu/Debian) ou curl (Fedora)
    if command -v wget >/dev/null 2>&1 && wget -q -O "$2" "$1"; then return 0; fi
    command -v curl >/dev/null 2>&1 && curl -fsSL -o "$2" "$1"
}

check_requirements() {
    for bin in gnome-shell gjs tar gzip sha256sum; do
        command -v "$bin" >/dev/null 2>&1 ||
            die "missing $bin. GnoGlass needs GNOME Shell 42, 43 or 44." "falta $bin. O GnoGlass precisa do GNOME Shell 42, 43 ou 44."
    done
    major=$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9][0-9]*\).*/\1/p')
    case "$major" in
        42 | 43 | 44) ;;
        *) die "GNOME Shell ${major:-?} is not supported. GnoGlass needs GNOME Shell 42, 43 or 44." \
               "GNOME Shell ${major:-?} não é suportado. O GnoGlass precisa do GNOME Shell 42, 43 ou 44." ;;
    esac
}

find_source() { # define SRC: esta pasta (./install.sh de um tarball extraído ou clone compilado) ou o download
    SRC=
    case "$0" in
        install.sh | */install.sh)
            here=$(cd "$(dirname "$0")" && pwd)
            if [ -f "$here/VERSION" ] && [ -f "$here/bin/gnoglass" ]; then
                [ -d "$here/dist" ] || die "no compiled theme in $here/dist: run tests/build.sh first, or use the release." \
                                           "sem tema compilado em $here/dist: rode tests/build.sh antes, ou use o release."
                SRC=$here
                return 0
            fi ;;
    esac
    download
}

download() { # baixa e confere o release; define SRC=$DL/gnoglass
    rm -rf "$DL" && mkdir -p "$DL"
    if ! fetch "$RELEASE_URL/gnoglass.tar.gz" "$DL/gnoglass.tar.gz" || ! fetch "$RELEASE_URL/gnoglass.tar.gz.sha256" "$DL/gnoglass.tar.gz.sha256"; then
        rm -rf "$DL"
        die "download failed. Without internet: get gnoglass.tar.gz from the Releases page, extract it and run ./install.sh inside the gnoglass folder." \
            "o download falhou. Sem internet: baixe o gnoglass.tar.gz na página de Releases, extraia e rode ./install.sh dentro da pasta gnoglass."
    fi
    # compara o hash direto: o nome de arquivo escrito no .sha256 não é confiável
    want=$(cut -d' ' -f1 "$DL/gnoglass.tar.gz.sha256")
    got=$(sha256sum "$DL/gnoglass.tar.gz" | cut -d' ' -f1)
    if [ -z "$want" ] || [ "$want" != "$got" ]; then
        rm -rf "$DL"
        die "the download is corrupt (checksum mismatch); nothing was changed. Try again." \
            "o download veio corrompido (checksum não bate); nada foi alterado. Tente de novo."
    fi
    tar -xzf "$DL/gnoglass.tar.gz" -C "$DL"
    SRC=$DL/gnoglass
}

install_payload() { # troca atômica: o app anterior fica intacto se algo falhar antes do último mv
    [ "$SRC" = "$PAYLOAD" ] && return 0
    mkdir -p "$DATA"
    rm -rf "$DATA/.gnoglass.new" "$DATA/.gnoglass.old"
    mkdir "$DATA/.gnoglass.new"
    for item in $ITEMS; do
        [ -e "$SRC/$item" ] && cp -a "$SRC/$item" "$DATA/.gnoglass.new/"
    done
    [ -d "$PAYLOAD" ] && mv "$PAYLOAD" "$DATA/.gnoglass.old"
    if ! mv "$DATA/.gnoglass.new" "$PAYLOAD"; then
        [ -d "$DATA/.gnoglass.old" ] && mv "$DATA/.gnoglass.old" "$PAYLOAD"
        die "could not install into $PAYLOAD; the previous app was kept." \
            "não deu para instalar em $PAYLOAD; o app anterior foi mantido."
    fi
    rm -rf "$DATA/.gnoglass.old" "$DL"
}

migrate_old_glass() { # Glass 0.2.0 (comando glass-theme): o uninstall dele devolve o tema de antes; depois o GnoGlass entra
    old=
    for c in "$DATA/glass/bin/glass-theme" "$HOME/.local/bin/glass-theme"; do
        [ -x "$c" ] && { old=$c; break; }
    done
    old_variant=
    [ -n "$old" ] || return 0
    st=$("$old" status --json 2>/dev/null) || st=
    old_variant=$(printf '%s' "$st" | sed -n 's/.*"applied": "\([^"]*\)".*/\1/p')
    rc=0
    # comando velho que sobrou sem instalação (o uninstall dele daria 4): só limpa os arquivos
    case $st in *'"installed": false'*) ;; *) "$old" uninstall || rc=$? ;; esac
    case $rc in
        0) ;;
        5) t "warning: some backup of the old Glass could not be restored." "aviso: algum backup do Glass antigo não pôde ser restaurado." >&2 ;;
        *) rm -rf "$DL"
           die "the old Glass could not be removed; nothing of GnoGlass was installed. You can run 'glass-theme uninstall' by hand." \
               "o Glass antigo não pôde ser removido; nada do GnoGlass foi instalado. Dá para rodar 'glass-theme uninstall' à mão." ;;
    esac
    [ -f "$DATA/glass/bin/glass-theme" ] && rm -rf "$DATA/glass"
    rm -f "$HOME/.local/bin/glass-theme"
    rm -f "$DATA/applications/io.github.luancomputacao.Glass.desktop" "$DATA/icons/hicolor/scalable/apps/io.github.luancomputacao.Glass.svg"
    rm -rf "$DATA/.glass.new" "$DATA/.glass.old" "${XDG_CACHE_HOME:-$HOME/.cache}/glass-theme"
    t "Glass found: it was removed (your previous theme came back) and GnoGlass takes its place." \
      "Glass encontrado: ele foi removido (o tema de antes voltou) e o GnoGlass entra no lugar."
}

is_ours() { [ ! -e "$PAYLOAD" ] || [ -f "$PAYLOAD/bin/gnoglass" ]; } # só mexemos no que é nosso

main() {
    if [ "${1:-}" = --remove ]; then
        rm -rf "$DATA/.gnoglass.new" "$DATA/.gnoglass.old"
        rm -f "$DESKTOP" "$ICON"
        if is_ours; then
            rm -rf "$PAYLOAD"
            t "The GnoGlass app was removed." "O app GnoGlass foi removido."
            return 0
        fi
        t "$PAYLOAD is not a GnoGlass installation; it was left untouched." "$PAYLOAD não é uma instalação do GnoGlass; não foi tocado." >&2
        return 1
    fi
    is_ours || die "$PAYLOAD exists and is not a GnoGlass installation; I will not touch it. Move it away and try again." \
                   "$PAYLOAD existe e não é uma instalação do GnoGlass; não vou mexer nele. Mova-o e tente de novo."
    if [ "${1:-}" = --update ]; then # baixa sempre (mesmo rodando do app instalado) e passa a vez ao instalador do release
        check_requirements
        download
        cur=$(cat "$PAYLOAD/VERSION" 2>/dev/null || echo 0) new=$(cat "$SRC/VERSION")
        # nunca volta de versão: um clone instalado pode estar à frente do release
        if [ "$(printf '%s\n%s\n' "$cur" "$new" | sort -V | tail -n 1)" = "$cur" ]; then
            rm -rf "$DL"
            t "GnoGlass $cur is already the latest version." "O GnoGlass $cur já é a versão mais recente."
            return 0
        fi
        GNOGLASS_NO_LAUNCH=1 exec sh "$SRC/install.sh"
    fi
    check_requirements
    find_source
    migrate_old_glass
    install_payload
    cli=$PAYLOAD/bin/gnoglass
    "$cli" install || exit $?
    if ! state=$("$cli" status --json); then
        t "warning: could not read the current state; pick a variant in the GnoGlass app." \
          "aviso: não deu para ler o estado; escolha a variante no app GnoGlass." >&2
    elif printf '%s' "$state" | grep -q '"applied": null'; then
        "$cli" apply "${old_variant:-auto}" || t "warning: could not apply a variant; pick one in the GnoGlass app." \
                               "aviso: não deu para aplicar uma variante; escolha uma no app GnoGlass." >&2
    fi
    mkdir -p "$(dirname "$DESKTOP")" "$(dirname "$ICON")"
    # shortcut: um caminho com | ou & quebra o sed; HOME assim é raro (trocar por awk se aparecer)
    sed "s|@APP_ROOT@|$PAYLOAD|g" "$PAYLOAD/app/$APP_ID.desktop.in" > "$DESKTOP.tmp" && mv "$DESKTOP.tmp" "$DESKTOP"
    cp "$PAYLOAD/app/icons/$APP_ID.svg" "$ICON"
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA/applications" 2>/dev/null || true
    t "GnoGlass $(cat "$PAYLOAD/VERSION") installed." "GnoGlass $(cat "$PAYLOAD/VERSION") instalado."
    if [ "${XDG_SESSION_TYPE:-}" = wayland ]; then
        t "Last step: log out and back in so the top bar changes too." "Último passo: saia da sessão e entre de novo para a barra superior mudar também."
    else
        t "Last step: press Alt+F2, type r and press Enter so the top bar changes too." "Último passo: aperte Alt+F2, digite r e Enter para a barra superior mudar também."
    fi
    if [ -z "${GNOGLASS_NO_LAUNCH:-}" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
        setsid gio launch "$DESKTOP" </dev/null >/dev/null 2>&1 &
    else
        t "Open GnoGlass from the applications menu." "Abra o GnoGlass pelo menu de aplicativos."
    fi
}

main "$@"
