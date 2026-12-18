# Changelog

## Não lançado

- **O Glass passa a se chamar GnoGlass.** Repositório `LuanComputacao/gnoglass`, comando `gnoglass`, extensão `gnoglass@luancomputacao`, schema `org.gnome.shell.extensions.gnoglass`, app `io.github.luancomputacao.GnoGlass`, temas `GnoGlass-*`, pastas `~/.local/share/gnoglass` (app) e `~/.local/share/gnoglass-cli` (dados do comando), variáveis `GNOGLASS_*`.
- Migração: o instalador do GnoGlass encontra o Glass 0.2.0, roda o `glass-theme uninstall` dele (o tema de antes volta), remove o app velho e reaplica a mesma variante no GnoGlass. Se o uninstall velho falhar, nada do GnoGlass é instalado.
- App: botão **Atualizar o GnoGlass** (Sistema) baixa e instala o release mais recente (`install.sh --update`); nunca volta de versão.
- Ícone novo do app: um gnomo nas cores do Catppuccin Macchiato.
- Seleção líquida dos menus mais curta (360 ms) e com teto de esticada (1,35 linha): passar o mouse rápido por uma lista não deixa mais rastro.

## 0.2.0 — 2026-12-18

- Instalação por um comando (`wget`/`curl` + `install.sh`): baixa o release, confere o checksum, instala app, tema e extensão, aplica uma variante na 1ª vez e abre o app Glass. `install.sh --remove` tira o app.
- App **Glass** (GTK4/libadwaita) para trocar de variante, ajustar a extensão e desinstalar.
- Comando: `status --json`, `apply auto` (segue o modo claro/escuro do sistema) e a extensão ligada pelo `install`.
- A extensão reinicia por D-Bus (`Restart()`); as preferências da extensão abrem o app.
- Interface em inglês e pt_BR (gettext, `tools/i18n.sh`); `tools/release.sh` monta o release.

## 0.1.0 — 2026-12-17

Primeira versão. Fork enxuto do WhiteSur para GNOME 42 a 44.

### Tema (GTK3, GTK4 e Shell)
- 10 variantes geradas de `palettes.json`: Latte, Latte Mauve, Latte Rose, Frappé, Macchiato, Mocha, macOS Claro, macOS Escuro, Grafite Claro e Grafite Escuro.
- `build.sh` compila GTK3, GTK4 e Shell 42/44 (o 43 usa o 42) com `sassc`. Nenhuma imagem depende da cor de destaque: sliders e setas são CSS, botões semáforo são SVG.
- Contraste garantido no build: `selected_bg`, `dim_fg` e `link` são derivados até 4,5:1, e `tests/css_contrast.py` confere o CSS compilado.
- Sobreposições para pop-cosmic, cosmic-dock e pop-shell. As pastas escuras do Catppuccin terminam em `-Dark`, porque o Pop escolhe a folha escura pelo nome do tema.
- Transições de 150 a 250 ms nos widgets GTK, com mola no switch.

### Comando `glass-theme`
- `install`, `apply <id>`, `status` e `uninstall [--force]`, sem `sudo` e sem instalar pacotes.
- Backup e restauração exatos de dconf, `~/.config/gtk-4.0/gtk.css`, override do Flatpak e extensões. O teste de ida e volta exige estado idêntico.
- Trava contra execuções simultâneas e prazo para `dconf` e `gsettings`. Códigos de saída de 0 a 6.

### Extensão `glass-theme@luancomputacao`
- Carrega o CSS do Shell da variante, com desfoque na barra e relógio à direita.
- Vidro fosco nos menus, calendário, notificações, OSD, Alt+Tab e dock, com mola e seleção líquida nos menus.
- Cantos arredondados nas janelas, com raio ajustável. Verificados por check de pixel no Xorg a 1x e no Wayland a 1x e 2x; Xorg a 2x, escala fracionária e troca de monitor não foram medidos.
- Preferências para variante, vidro, animações, relógio e cantos.
- `disable()` nunca reverte o GTK.

### Integração com a paleta
- A paleta ganhou os temas Grafite e a opção "Aplicar tema ao sistema".

### Testes
- `tests/build.sh`, `tests/run-cli-tests.sh`, `tests/gtk-shots.sh`, `tests/nested.sh` (Shell headless, sem janela na tela) e `tests/prefs.sh`.
- `tests/vm/run.sh` roda tudo em VMs: Fedora 38 (Shell 44), Debian 12 (Shell 43) e Ubuntu 22.04 (Shell 42, Xorg).
