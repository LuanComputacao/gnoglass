#!/bin/bash
# Roda como root dentro da VM (via cloud-init). Debian 12 (GNOME 43).
set -eux
. /usr/local/sbin/gnoglass-common.sh
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends linux-image-amd64 gnome-shell gdm3 gnome-session gnome-settings-daemon \
    libgl1-mesa-dri xwayland dconf-cli dconf-gsettings-backend libglib2.0-bin libglib2.0-dev-bin \
    sassc python3 rsync xvfb xauth xdotool imagemagick gjs dbus-daemon dbus-user-session \
    adwaita-icon-theme fonts-dejavu-core locales gtk-3-examples gtk-4-examples
# o kernel cloud não tem DRM (sem /dev/dri o Shell não sobe): troca pelo kernel genérico
apt-get purge -y 'linux-image-*-cloud-amd64' linux-image-cloud-amd64 || true
update-grub
gnoglass_gnome_config /etc/gdm3/daemon.conf
systemctl enable gdm3
apt-get clean
touch /etc/cloud/cloud-init.disabled
sync
fstrim -av || true
touch /var/lib/gnoglass-provisioned
