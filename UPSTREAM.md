# Origem (upstream)

Este projeto é um fork enxuto do [WhiteSur-gtk-theme](https://github.com/vinceliuice/WhiteSur-gtk-theme) (MIT).

- Commit de origem: `d5782652d412137e26fb8ff55b55a5572e4c6995`
- Data do commit: Fri Sep 11 16:07:05 2026 +0800
- Remote `upstream` aponta para o WhiteSur; não há `origin`.

## Como buscar correções

```bash
git fetch upstream
git log --oneline d5782652d412137e26fb8ff55b55a5572e4c6995..upstream/master -- src/sass/gtk src/sass/gnome-shell/_widgets-42-0.scss src/sass/gnome-shell/_widgets-44-0.scss
```

Depois, `git cherry-pick` manual dos commits relevantes.

## O que foi removido e por quê

Tudo o que está fora do alvo (GTK3/GTK4 e GNOME Shell 42 a 44). Detalhes na seção 4.1 da spec em `docs/specs/2026-12-17-gnoglass-theme-design.md`.

- `release/`, instalador (`install.sh`, `tweaks.sh`, `libs/`, scripts auxiliares): o novo build e o novo comando os substituem.
- GTK2, metacity, xfwm4, labwc, cinnamon e unity: outros ambientes.
- `other/` exceto `dash-to-dock`: gdm, firefox, plank, zen e theme-switcher.
- Fontes do Shell 3.28, 46, 47 e 48.
- Variantes `-alt`, `-small` e `-nord` dos botões de janela.

Mantidos por dependência: `widgets-40-0/` (subpasta importada pelos widgets 42 e 44) e `extensions-40-0` (usado nos Shell 42 e 44).
