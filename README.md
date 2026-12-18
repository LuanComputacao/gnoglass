# GnoGlass

Tema GTK3, GTK4 e GNOME Shell (42 a 44) no estilo macOS, com variantes Catppuccin e macOS. Vem com um comando (`gnoglass`) e uma extensão do Shell (`gnoglass@luancomputacao`).

Fork enxuto do [WhiteSur](https://github.com/vinceliuice/WhiteSur-gtk-theme) (MIT, Copyright (c) 2021 WhiteSur Developers). Veja `COPYING` e `UPSTREAM.md`.

## Instalar

Cole no terminal e aperte Enter:

```sh
sh -c "$(wget -qO- https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh 2>/dev/null || curl -fsSL https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh)"
```

Pronto. O comando baixa o GnoGlass, instala o tema e a extensão, aplica o macOS Claro ou Escuro (conforme o modo do seu sistema) e abre o app **GnoGlass**, que fica no menu de aplicativos. A barra superior muda depois de um último passo, que o próprio comando mostra: no X11, `Alt+F2`, digite `r` e Enter; no Wayland, saia da sessão e entre de novo.

Quem já tem o Glass 0.2.0 instalado pode rodar o mesmo comando: o instalador remove o Glass antigo (o tema de antes volta por um instante), mantém a variante escolhida e instala o GnoGlass no lugar.

Não precisa de `sudo`. Funciona no Ubuntu, Pop!_OS, Debian e Fedora com GNOME 42, 43 ou 44.

*English: paste the command above in a terminal and press Enter. It installs GnoGlass, applies a light or dark variant that matches your system, and opens the GnoGlass app.*

- **Atualizar:** rode o mesmo comando, ou use o app GnoGlass, em Sistema → Atualizar o GnoGlass.
- **Sem internet na hora de instalar:** baixe o `gnoglass.tar.gz` em [Releases](https://github.com/LuanComputacao/gnoglass/releases), extraia e rode `./install.sh` dentro da pasta `gnoglass`.
- **Desinstalar:** no app GnoGlass, em Sistema → Desinstalar o GnoGlass. O tema anterior volta.

| Calendário, escuro (Mocha) | Calendário, claro (Latte) |
| :---: | :---: |
| ![Shell escuro](docs/images/shell-mocha-calendar.png) | ![Shell claro](docs/images/shell-latte-calendar.png) |

| GTK4, escuro (Mocha) | GTK4, claro (Latte) |
| :---: | :---: |
| ![GTK4 escuro](docs/images/gtk4-mocha.png) | ![GTK4 claro](docs/images/gtk4-latte.png) |

## Variantes

Latte, Latte Mauve, Latte Rose, Frappé, Macchiato, Mocha, macOS Claro, macOS Escuro, Grafite Claro e Grafite Escuro. As cores ficam em `palettes.json`. As pastas em `~/.themes` se chamam `GnoGlass-*`; as escuras do Catppuccin terminam em `-Dark`.

## Requisitos

- Para usar: GNOME Shell 42, 43 ou 44. O resto (`gjs`, `python3`, `dconf-cli`, `libglib2.0-bin`) vem no GNOME; o comando diz o que faltar.
- Para compilar do código: `sassc`.
- Opcional: Flatpak.

## Compilar do código

```bash
./build.sh && bin/gnoglass install && gnome-extensions enable gnoglass@luancomputacao
```

Ou, no clone já compilado, `./install.sh` instala tudo como o comando acima (app, tema, extensão). Nada usa `sudo`. O `install` copia o tema para `~/.themes`, o comando para `~/.local/bin` e a extensão para `~/.local/share/gnome-shell/extensions`. Antes, ele guarda o estado atual para a desinstalação restaurar. Se a extensão não aparecer, saia e entre na sessão. A instalação pelo clone fica em inglês, a menos que se compile o locale antes: `bash tools/i18n.sh compile locale`.

## Trocar de variante

- No app **GnoGlass** (menu de aplicativos); as preferências da extensão abrem o app.
- No terminal: `gnoglass apply macos-dark` (ids: `latte`, `latte-mauve`, `latte-rose`, `frappe`, `macchiato`, `mocha`, `macos-light`, `macos-dark`, `macos-graphite-light`, `macos-graphite-dark`, ou `auto` para seguir o modo claro/escuro do sistema).
- Pela paleta do `gnome-gui-control`, com "Aplicar tema ao sistema" ligado.

`gnoglass status` mostra a variante aplicada.

## Desinstalação

Pelo app GnoGlass (Sistema → Desinstalar o GnoGlass) ou, no terminal:

```bash
gnoglass uninstall
```

Restaura configurações, arquivos movidos e o override do Flatpak, e remove só o que o `install` criou. Com o manifesto corrompido, use `gnoglass uninstall --force`. É um modo de recuperação: o override do Flatpak volta com o mesmo conteúdo, reformatado, e podem sobrar pastas vazias em `~/.local`.

## Códigos de saída do comando

0 ok. 1 uso ou erro inesperado (`GNOGLASS_DEBUG=1` mostra o traceback). 2 dependência faltando. 3 variante não instalada ou desconhecida. 4 tema não instalado. 5 desinstalado, mas algum backup não pôde ser restaurado. 6 ocupado: outro `gnoglass` segurou a trava por mais de 120 s.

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
bash tests/test_install.sh            # install.sh com CLI falso e servidor local
bash tests/test_i18n.sh               # tools/i18n.sh
gjs tests/test_liquid.js              # geometria da pílula líquida dos menus
bash tests/gtk-shots.sh [pasta]       # capturas GTK3/GTK4 no Xvfb
bash tests/nested.sh tests/harness/shell.js   # Shell headless num monitor virtual
bash tests/vm/run.sh f44              # VM: f44, deb43 ou u42
```

O CI (`.github/workflows/ci.yml`) roda `tests/build.sh`, `tests/run-cli-tests.sh` e `tests/test_liquid.js`; capturas e VMs são locais. As imagens deste README saem de `tests/gtk-shots.sh` e `tests/nested.sh`. Mais detalhes em [`docs/MAINTENANCE.md`](docs/MAINTENANCE.md) e na [especificação](docs/specs/2026-12-17-glass-theme-design.md).

## Licença

MIT. Veja `COPYING`.
