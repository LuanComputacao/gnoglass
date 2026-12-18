#!/bin/bash
# Roda como root dentro da VM (via cloud-init). Ubuntu 22.04 (GNOME 42) em sessão Xorg.
set -eux
. /usr/local/sbin/gnoglass-common.sh
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends linux-image-generic gnome-shell gdm3 gnome-session gnome-settings-daemon \
    xserver-xorg xserver-xorg-core x11-xserver-utils libgl1-mesa-dri dconf-cli dconf-gsettings-backend libglib2.0-bin \
    libglib2.0-dev-bin sassc python3 rsync xvfb xauth xdotool xterm imagemagick gjs dbus-daemon dbus-user-session \
    adwaita-icon-theme fonts-dejavu-core locales gtk-3-examples gtk-4-examples
# o kernel cloud (kvm) não tem DRM, e sem /dev/dri o Shell não sobe: o genérico entra e o kvm sai
apt-get purge -y 'linux-image-*-kvm' linux-image-kvm 'linux-modules-*-kvm' || true
update-grub
gnoglass_gnome_config /etc/gdm3/custom.conf false   # Ubuntu lê custom.conf; WaylandEnable=false = sessão Xorg
install -d /var/lib/AccountsService/users
printf '[User]\nSession=gnome-xorg\nXSession=gnome-xorg\nSystemAccount=false\n' > /var/lib/AccountsService/users/gnoglass
systemctl enable gdm3
apt-get clean
touch /etc/cloud/cloud-init.disabled
sync
fstrim -av || true
touch /var/lib/gnoglass-provisioned
