#!/bin/bash
# Roda como root dentro da VM (via cloud-init). Fedora 38 (GNOME 44), EOL: repositórios no archive.
set -eux
. /usr/local/sbin/gnoglass-common.sh
for f in fedora fedora-updates; do
    sed -i -e 's|^metalink=|#metalink=|' \
        -e 's|^#baseurl=http://download.example/pub/fedora/linux|baseurl=https://archives.fedoraproject.org/pub/archive/fedora/linux|' \
        /etc/yum.repos.d/$f.repo
done
for f in /etc/yum.repos.d/*.repo; do  # só fedora e updates; o resto (cisco, testing, modular) fica desligado
    case $f in */fedora.repo | */fedora-updates.repo) ;; *) sed -i 's/^enabled=1/enabled=0/' "$f" ;; esac
done
DNF="dnf -y --setopt=install_weak_deps=False"
$DNF install gnome-shell gdm gnome-session-wayland-session mesa-dri-drivers xorg-x11-server-Xwayland \
    dconf sassc python3 rsync xorg-x11-server-Xvfb xorg-x11-xauth ImageMagick xdotool gjs \
    dbus-daemon adwaita-icon-theme dejavu-sans-fonts glibc-langpack-en kernel-modules
# widget-factory reais: o pacote que fornece o binário (descoberto com dnf provides no teste)
dnf provides '*/gtk3-widget-factory' '*/gtk4-widget-factory' || true
$DNF install /usr/bin/gtk3-widget-factory /usr/bin/gtk4-widget-factory
command -v glib-compile-schemas || $DNF install glib2-devel
gnoglass_gnome_config /etc/gdm/custom.conf
systemctl enable gdm
dnf clean all
touch /etc/cloud/cloud-init.disabled   # sem seed nas próximas execuções, o cloud-init não procura datasource
sync
fstrim -av || true
touch /var/lib/gnoglass-provisioned
