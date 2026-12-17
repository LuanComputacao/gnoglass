# Glass

Tema GTK3, GTK4 e GNOME Shell (42 a 44) no estilo macOS, com variantes Catppuccin e macOS. Vem com um comando (`glass-theme`) e uma extensão do Shell (`glass-theme@luancomputacao`).

Fork enxuto do [WhiteSur](https://github.com/vinceliuice/WhiteSur-gtk-theme) (MIT, Copyright (c) 2021 WhiteSur Developers). Veja `COPYING` e `UPSTREAM.md`.

| Calendário, escuro (Mocha) | Calendário, claro (Latte) |
| :---: | :---: |
| ![Shell escuro](docs/images/shell-mocha-calendar.png) | ![Shell claro](docs/images/shell-latte-calendar.png) |

| GTK4, escuro (Mocha) | GTK4, claro (Latte) |
| :---: | :---: |
| ![GTK4 escuro](docs/images/gtk4-mocha.png) | ![GTK4 claro](docs/images/gtk4-latte.png) |

## Variantes

Latte, Latte Mauve, Latte Rose, Frappé, Macchiato, Mocha, macOS Claro, macOS Escuro, Grafite Claro e Grafite Escuro. As cores ficam em `palettes.json`. As pastas em `~/.themes` se chamam `Glass-*`; as escuras do Catppuccin terminam em `-Dark`.

## Requisitos

- GNOME Shell 42, 43 ou 44.
- Para compilar: `sudo apt install sassc`.
- Para o comando: `python3`, `dconf-cli` e `libglib2.0-bin` (o comando diz o que falta).
- Opcional: Flatpak.

## Instalação

```bash
./build.sh && bin/glass-theme install && gnome-extensions enable glass-theme@luancomputacao
```

Nada usa `sudo`. O `install` copia o tema para `~/.themes`, o comando para `~/.local/bin` e a extensão para `~/.local/share/gnome-shell/extensions`. Antes, ele guarda o estado atual para a desinstalação restaurar. Se a extensão não aparecer, saia e entre na sessão.

## Trocar de variante

- Nas preferências da extensão (`gnome-extensions prefs glass-theme@luancomputacao`).
- No terminal: `glass-theme apply macos-dark` (ids: `latte`, `latte-mauve`, `latte-rose`, `frappe`, `macchiato`, `mocha`, `macos-light`, `macos-dark`, `macos-graphite-light`, `macos-graphite-dark`).
- Pela paleta do `gnome-gui-control`, com "Aplicar tema ao sistema" ligado.

`glass-theme status` mostra a variante aplicada.

## Desinstalação

```bash
glass-theme uninstall
```

Restaura configurações, arquivos movidos e o override do Flatpak, e remove só o que o `install` criou. Com o manifesto corrompido, use `glass-theme uninstall --force`. É um modo de recuperação: o override do Flatpak volta com o mesmo conteúdo, reformatado, e podem sobrar pastas vazias em `~/.local`.

## Códigos de saída do comando

0 ok. 1 uso ou erro inesperado (`GLASS_THEME_DEBUG=1` mostra o traceback). 2 dependência faltando. 3 variante não instalada ou desconhecida. 4 tema não instalado. 5 desinstalado, mas algum backup não pôde ser restaurado. 6 ocupado: outro `glass-theme` segurou a trava por mais de 120 s.

## Limitações

- **GTK4 e Flatpak** só mudam de variante ao reabrir o app.
- **GTK4/libadwaita:** o ajuste vem de `~/.config/gtk-4.0/gtk.css`, que o GNOME não suporta oficialmente e pode mudar entre as versões 1.1 e 1.3.
- **VS Code, Chrome e outros apps Electron** desenham os próprios botões, e o comando não mexe neles.
  - VS Code: em `settings.json`, `"window.titleBarStyle": "native"`.
  - Chrome: Configurações, Aparência, "Usar tema GTK".
- **Janelas sem translucidez:** o vidro fosco vale só no Shell. Os apps GTK não têm desfoque atrás.
- **Pop Shell:** a borda de foco da janela ativa (`active-hint`) não acompanha os cantos arredondados.
- **GNOME 44:** a validação visual vem de VM (Fedora 38), não de uma máquina real. O Xorg a 2x, a escala fracionária e a troca de monitor não foram medidos.
- **Desinstalação e Flatpak:** se você acrescentou ao override, depois do `apply`, uma entrada `~/.themes:ro` ou `xdg-config/gtk-4.0:ro` idêntica à nossa, o `uninstall` a remove, e o arquivo é regravado sem comentários.
- **User Themes:** a extensão disputa o tema do Shell com ela. Deixe só uma ativa.
- **`disable()` não reverte o GTK.** Só o `uninstall` reverte.
- Marca: sem logo, fonte ou ícones da Apple. "macOS" descreve a inspiração.
- Fora do escopo: Firefox, GDM, GTK2, outros desktops, ícones, cursor e fonte.

## Testes

```bash
SASSC=sassc bash tests/build.sh      # compila as 10 variantes e confere contraste
bash tests/run-cli-tests.sh           # comando em HOME, dconf e Flatpak descartáveis
bash tests/prefs.sh                   # preferências da extensão no Xvfb
bash tests/gtk-shots.sh [pasta]       # capturas GTK3/GTK4 no Xvfb
bash tests/nested.sh tests/harness/shell.js   # Shell headless num monitor virtual
bash tests/vm/run.sh f44              # VM: f44, deb43 ou u42
```

O CI (`.github/workflows/ci.yml`) roda `tests/build.sh` e `tests/run-cli-tests.sh`; capturas e VMs são locais. As imagens deste README saem de `tests/gtk-shots.sh` e `tests/nested.sh`. Mais detalhes em [`docs/MAINTENANCE.md`](docs/MAINTENANCE.md) e na [especificação](docs/specs/2026-12-17-glass-theme-design.md).

## Licença

MIT. Veja `COPYING`.
