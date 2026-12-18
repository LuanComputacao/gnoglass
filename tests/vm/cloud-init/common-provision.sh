# Parte comum (sourced pelos provision.sh de cada distro): sessão automática do usuário gnoglass.
# Login automático (Wayland; o 2º argumento false dá sessão Xorg), sem bloqueio de tela nem idle, tudo no dconf DA VM.
gnoglass_gnome_config() { # <caminho do daemon.conf do GDM> [true|false = WaylandEnable]
    mkdir -p "$(dirname "$1")" /etc/dconf/profile /etc/dconf/db/local.d
    cat > "$1" <<CONF
[daemon]
WaylandEnable=${2:-true}
AutomaticLoginEnable=true
AutomaticLogin=gnoglass
CONF
    printf 'user-db:user\nsystem-db:local\n' > /etc/dconf/profile/user
    cat > /etc/dconf/db/local.d/00-gnoglass <<CONF
[org/gnome/desktop/screensaver]
lock-enabled=false
idle-activation-enabled=false
[org/gnome/desktop/session]
idle-delay=uint32 0
[org/gnome/settings-daemon/plugins/power]
sleep-inactive-ac-type='nothing'
sleep-inactive-battery-type='nothing'
[org/gnome/desktop/lockdown]
disable-lock-screen=true
[org/gnome/shell]
welcome-dialog-last-shown-version='999'
CONF
    dconf update
    systemctl set-default graphical.target
}
