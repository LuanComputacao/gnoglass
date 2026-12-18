#!/bin/bash
# Roda DENTRO da VM, como glass, na pasta gnoglass/ copiada: instala e aplica o tema com o CLI, anexa o harness
# na extensão instalada (como tests/nested.sh) e a habilita. O harness é ajustado só nesta cópia, para a sessão real:
# sem o ambiente isolado do nested.sh, sem os schemas do dock do Pop, com pausa extra após cada GGC-SHOT.
# uso: session-prep.sh [shell|glass|corners]  (harness em tests/harness/<nome>.js; padrão shell)
# env: GGC_THEMES=id1,id2 limita as variantes.
set -eu
cd ~/gnoglass
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
UUID=gnoglass@luancomputacao
EXT=~/.local/share/gnome-shell/extensions/$UUID
H=tests/harness/${1:-shell}.js
[ -f "$H" ] || { echo "sem $H: nada a rodar"; exit 3; }
# Estado limpo a cada harness (`install` sobre uma instalação anterior falha: symlinks dos assets já existem).
# Só na VM descartável: o apagão abaixo nunca pode rodar no host.
case $(hostname) in gnoglass-*) ;; *) echo "ABORTADO: fora da VM"; exit 9 ;; esac
rm -rf ~/.themes ~/.local/share/gnoglass ~/.local/share/gnoglass-cli ~/.local/state/gnoglass "$EXT" ~/.config/gtk-4.0/gtk.css
bin/gnoglass install
bin/gnoglass apply macos-dark
bin/gnoglass status || true

# O harness dos cantos usa um xterm (janela X11 sem CSD): instala na VM descartável se faltar.
if [ "${1:-}" = corners ] && ! command -v xterm >/dev/null; then
    { sudo dnf -y install xterm || sudo apt-get install -y xterm; } >/dev/null 2>&1 || echo "AVISO: xterm não instalado; a janela X11 vira a galeria GTK3 sem CSD"
fi

# O provisionamento desliga a tela de bloqueio (lockdown); isso esconde o item "Lock" do menu do sistema do Shell 42,
# que o harness shell.js usa para testar o destaque de foco. O dconf do usuário vence o da VM. Idle e lock-enabled seguem desligados.
dconf write /org/gnome/desktop/lockdown/disable-lock-screen false

mkdir -p ~/ggc-work
SIZE=1344x756
convert -size $SIZE xc:'#11111b' \
    -fill '#94e2d5' -draw 'ellipse 230,260 330,110 0,360' -fill '#cba6f7' -draw 'ellipse 690,430 430,120 0,360' \
    -fill '#f5c2e7' -draw 'ellipse 1120,300 300,120 0,360' -fill '#89b4fa' -draw 'ellipse 420,640 280,80 0,360' \
    -fill '#f38ba8' -draw 'ellipse 1000,620 220,70 0,360' -blur 0x80 -modulate 100,120 ~/ggc-work/bg-dark.png
convert -size $SIZE xc:'#eff1f5' \
    -fill '#89b4fa' -draw 'ellipse 230,250 330,120 0,360' -fill '#f5c2e7' -draw 'ellipse 1120,320 320,130 0,360' \
    -fill '#cba6f7' -draw 'ellipse 690,520 420,110 0,360' -fill '#fab387' -draw 'ellipse 1050,680 260,70 0,360' \
    -blur 0x90 ~/ggc-work/bg-light.png

# Em X11 o Xorg abre a sessão em 640x480 e só depois o Shell vai para o modo do monitor; o harness monta fundo e listras
# com o tamanho do palco, então só começa quando o palco já tem o tamanho final (no Wayland roda de imediato).
sed -i 's/^        _extension.enable();/        _extension.enable(); { const ggcGo = () => (global.stage.width < 1000 ? GLib.SOURCE_CONTINUE : (_testHarness(), GLib.SOURCE_REMOVE)); if (ggcGo() === GLib.SOURCE_CONTINUE) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, ggcGo); }/' "$EXT/extension.js"
grep -q '_testHarness()' "$EXT/extension.js" || { echo "não achei '_extension.enable();' em extension.js"; exit 1; }
# A 1ª linha do harness registra o tipo de sessão que o Shell vê; run.sh a confere (u42 = X11, as outras = Wayland).
sed -e 's|^function _testHarness() {|& log("GGC-INFO sessao: XDG_SESSION_TYPE=" + GLib.getenv("XDG_SESSION_TYPE") + " is_wayland_compositor=" + imports.gi.Meta.is_wayland_compositor());|' \
    -e "s|GLib.getenv('GNOGLASS_ISOLATED')|'vm'|" \
    -e "s|GLib.getenv('GGC_WORK')|'$HOME/ggc-work'|" \
    -e "s|GLib.getenv('XDG_STATE_HOME')|(GLib.getenv('XDG_STATE_HOME') \|\| '$HOME/.local/state')|" \
    -e "s|^\( *const dock = \)new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'});|\1Gio.SettingsSchemaSource.get_default().lookup('org.gnome.shell.extensions.dash-to-dock', true) ? new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'}) : {set_boolean() {}, set_string() {}};|" \
    -e "s|^\(    const shot = name => at(1300, () => log(\`GGC-SHOT \${name}\`)\));|    const shot = name => { at(1300, () => log(\`GGC-SHOT \${name}\`)); at(500, () => {}); };|" \
    -e "s|^\( *at(300, () => Main.overview.hide());\)|\1 at(2500, () => {}); // llvmpipe: a animação de esconder é lenta|" \
    -e "s|^    for (const id of ids) {|    at(1, () => Main.overview.hide()); at(3000, () => {}); // GNOME 44 abre a sessão na visão geral\n    for (const id of ids) {|" \
    -e "s|GLib.getenv('GGC_FPS_INFO')|'1'|" \
    -e "s|^\( *\)check(St.Settings.get().enable_animations,|\1for (let i = 0; i < 8 \&\& !St.Settings.get().enable_animations; i++) St.Settings.get().uninhibit_animations(); // na VM algo inibe as animações do Shell\n\1check(St.Settings.get().enable_animations,|" \
    "$H" > ~/ggc-work/shell-vm.js
[ -z "${GGC_THEMES:-}" ] || sed -i "s|GLib.getenv('GGC_THEMES')|'$GGC_THEMES'|" ~/ggc-work/shell-vm.js
cat ~/ggc-work/shell-vm.js >> "$EXT/extension.js"
diff "$H" ~/ggc-work/shell-vm.js > ~/ggc-work/harness.diff || true
grep -c 'dash-to-dock.*lookup\|at(500' ~/ggc-work/shell-vm.js || true

gsettings set org.gnome.shell enabled-extensions "['$UUID']"
gsettings set org.gnome.shell disable-user-extensions false
gsettings get org.gnome.shell enabled-extensions
