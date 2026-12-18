# Roadmap 2 — O GnoGlass nas extensões do Pop!_OS

**Status:** proposto (2026-12-18). Nenhum item aprovado ainda.
**Para:** depois da 0.3.0.
**Partes:** extensão (`extension/`) e CSS do Shell (`src/sass/gnome-shell/`).

## 1. Objetivo

O Pop!_OS 22.04 liga cinco extensões próprias por padrão. Algumas desenham com cores fixas ou estilo em linha, e por isso o vidro e as cores da variante do GnoGlass não chegam a elas.

A meta é fazer o GnoGlass cobrir o que elas desenham, sem mudar o comportamento delas e sem gravar nas configurações delas, salvo com um opt-in explícito (P4).

## 2. O que cada extensão muda no GNOME

A pesquisa foi feita em 2026-12-18, no Pop!_OS 22.04 com GNOME 42.9 em X11, lendo o código instalado em `/usr/share/gnome-shell/extensions/`.

### Pop Shell (`pop-shell@system76.com`, pacote `pop-shell`): tiling e launcher

**Tiling:**
- Em árvore: cada janela nova divide o espaço da anterior. Tem empilhamento em abas e espaçamento entre janelas.
- Vem **desligado** por padrão (`tile-by-default false`) e liga com Super+Y.
- Ao ligar, desliga o `edge-tiling` do Mutter.

**Janelas que sempre flutuam:**
- Cerca de 37 regras fixas (diálogos do Steam, Zoom, ibus, Conky…).
- As do usuário ficam em `~/.config/pop-shell/config.json`.

**Atalhos próprios** (`Main.wm.addKeybinding`):
- Super+/ abre o launcher.
- Super+Enter entra no modo de ajuste:
  - as setas movem a janela;
  - Shift+setas redimensiona;
  - Ctrl+setas troca de lugar.
- Super+hjkl ou Super+setas trocam o foco.
- Super+Shift+setas mandam a janela para outra área de trabalho ou monitor.
- Super+O alterna a orientação, Super+G alterna flutuar e Super+S alterna o empilhamento.

Os atalhos padrão alterados (Super+Q fecha, Super+D abre a visão geral, Ctrl+Super+setas troca de área de trabalho) vêm do override de sessão do Pop (`50_pop-session.gschema.override`), não da extensão.

**Launcher:**
- É um `ModalDialog` que busca janelas, apps, arquivos, contas e comandos.
- É ele que abre com a tecla Super, via Pop Cosmic.

**Alteração no Shell:**
- Alt-Tab e a visão geral passam a mostrar janelas `skip-taskbar`.
- O ponteiro pula para a janela focada.
- Há um indicador no painel.

**O que ele desenha** (folha `dark.css` ou `light.css`, escolhida procurando "dark" no nome do tema GTK e carregada **depois** do tema):
- a borda da janela ativa, com cor e raio em linha vindos das configurações dele;
- o overlay de arrastar (`.pop-shell-overlay`, azul `rgba(53,132,228,.3)`);
- as abas de empilhamento:
  - `.pop-shell-tab-active`: `#FBB86C`;
  - `.pop-shell-tab-inactive`: `#9B8E8A`;
  - `.pop-shell-tab-urgent`: `#D00`;
- as linhas do launcher: `.pop-shell-search-element`, que muda com `:select`.

### Pop Cosmic (`pop-cosmic@system76.com`, pacote `pop-cosmic`): painel e tecla Super

**Painel:**
- Esconde o botão Atividades.
- Põe à esquerda os botões "Workspaces" e "Applications" (`#panelWorkspaces` e `#panelApplications`, que são `PanelMenu.Button` comuns).
- Esconde o nome do app no painel.

**Tecla Super e visão geral:**
- Super abre o launcher do Pop Shell (`overlay-key-action 'LAUNCHER'`). Sem o Pop Shell, a tecla não faz nada.
- Super+A abre a grade de apps própria dele.
- A visão geral não abre no login, e digitar nela não busca.

**Relógio** (`clock-alignment`):
- Move o relógio para a esquerda, o centro ou a direita.
- Os banners de notificação acompanham o relógio.

**Grade de apps** (`CosmicAppsDialog`):
- É um `ModalDialog` com pastas, que gravam em `org.gnome.desktop.app-folders`, e uma seção "Disponível para instalar" da Pop Shop.
- As cores são fixas no `dark.css` (fundo `#36322f`) e no `light.css`, carregados por cima do tema.

**D-Bus:** exporta `com.System76.Cosmic` (`GestureLeft/Right/Up/Down`, `Toggle…`), que os gestos do Touchégg chamam.

**O que não muda:** não grava nenhuma chave padrão do GNOME. Só grava `app-folders`.

### COSMIC Dock (`cosmic-dock@system76.com`): o Dash to Dock com outros padrões

**A dock:**
- Fixa, embaixo, ocupando a largura toda e reservando esse espaço da tela.
- Uma dock por monitor, atalhos Super+1…9 e prévias de janela.

**Relação com o GNOME e com o Dash to Dock:**
- Esconde o dash da visão geral e passa a ser o único dash.
- Não tem schema próprio: usa as chaves de `org.gnome.shell.extensions.dash-to-dock`.
- Desliga-se sozinha se o Dash to Dock original estiver ativo.

**Fundo:** com `transparency-mode` diferente de `DEFAULT`, ela pinta o fundo **em linha** no `.dash-background`. Pega a cor do tema, mas troca o alfa pelo `background-opacity`. No Pop, o comum é `FIXED` com `1.0`, ou seja, opaco. Nenhuma regra de CSS do tema vence esse estilo em linha.

### COSMIC Workspaces (`cosmic-workspaces@system76.com`): áreas de trabalho verticais

É derivada da extensão "Vertical Overview".

**Visão geral:**
- As áreas de trabalho ficam empilhadas na vertical.
- A coluna de miniaturas fica sempre visível, à esquerda ou à direita (`workspace-picker-left`, chave do pop-cosmic).
- Os gestos e o indicador de troca também ficam verticais.

**Painel:** com `panel-in-overview` ligado (o padrão), ele mantém o estilo normal na visão geral. No GNOME padrão, o painel fica transparente lá.

**Folha própria:**
- `.workspace-thumbnails`: `rgba(32,32,32,0.65)`, aplicada sempre;
- indicador: borda `#FBB86C`;
- raio de 24 px.

### Pop X11 Gestures (`popx11gestures@system76.com`): gestos no X11

- No GNOME 42 os gestos de touchpad só existem no Wayland. Esta extensão traz o deslizar com 4 dedos para cima e para baixo no X11, para trocar de área de trabalho com animação 1:1.
- Os gestos vêm do daemon Touchégg (D-Bus `unix:abstract=touchegg`) e alimentam o `SwipeTracker` do próprio Shell.
- Os outros gestos (4 dedos para os lados, 3 dedos, pinça) vêm da configuração do Touchégg, que chama o Pop Cosmic e o Pop Shell.
- Ao ligar, reescreve `~/.config/touchegg/touchegg.conf`.
- Não desenha nada próprio; não interessa ao tema.

### Como dependem umas das outras

- A tecla Super passa pelo Pop Cosmic e chega no launcher do Pop Shell.
- O COSMIC Workspaces consulta o COSMIC Dock (`extensionManager.lookup`) para não ficar por cima dela.
- O Pop Cosmic fecha a grade de apps chamando a dock.
- Os gestos do Touchégg chamam o D-Bus do Pop Cosmic e o do Pop Shell.

## 3. O que o GnoGlass já faz (0.2.0)

- **Dock:** vidro atrás do `.dash-background` do Dash to Dock e da COSMIC Dock (`extension/effects.js`, `_attachDock`).
- **Miniaturas** do COSMIC Workspaces e indicador da área ativa na cor da variante, em estilo em linha (`extension/extension.js`, `_syncPop`).
- **Relógio:** quando o Pop Cosmic está ativo, quem posiciona é ele; o GnoGlass só acompanha (`extension/extension.js`, relógio).
- **Diálogos:** o estilo de `.modal-dialog` do tema já vale para o launcher do Pop Shell e para a grade do Pop Cosmic, mas as cores fixas das folhas deles ganham dele (P2 e P3).

## 4. Itens

Regra comum: as folhas dessas extensões entram **depois** da folha do tema e vencem em empate de especificidade. Onde a especificidade não resolver, a cor vai em estilo em linha, aplicado só com a extensão ativa e com o vidro do GnoGlass ligado, e removido no `disable()`. É o mesmo padrão do `_syncPop`.

**P1 — Dock translúcida de verdade** *(prioridade alta; primeiro, confirmar)*

- Com `transparency-mode FIXED` e `background-opacity 1.0`, o fundo em linha opaco da COSMIC Dock deve esconder o vidro que o GnoGlass põe atrás. Antes de qualquer código, confirmar com uma captura.
- Correção proposta: com o vidro ligado, o GnoGlass reaplica no `.dash-background` a cor da variante com o alfa do vidro, em linha.
  - Refaz isso quando a dock repinta (sinais da dock, ou `notify::style` do ator).
  - Devolve o estilo original ao desligar.
- Nunca grava as chaves `dash-to-dock`.

**P2 — Grade de apps do Pop Cosmic com o vidro e as cores da variante** *(média)*

- Alvos: `.cosmic-applications-dialog` (fundo e caixa), `-search-entry`, `-folder-title`, `-available`, `.cosmic-base-folder-button` e o editor de pastas (`.cosmic-folder-edit-*`).
- Os fundos e textos vão na cor da variante. Os ícones e o "running dot" seguem o tema.

**P3 — Pop Shell nas cores da variante** *(média)*

- Abas de empilhamento: a ativa no accent, a inativa num tom neutro da paleta e a urgente no vermelho da paleta.
- Overlay de arrastar no accent com alfa.
- Linha selecionada do launcher (`.pop-shell-search-element:select`) no `selected_bg` da variante.
- A borda da janela ativa fica com a cor que a pessoa escolheu no Pop Shell (ver P4).

**P4 — Borda ativa do Pop Shell na cor do GnoGlass** *(baixa; opt-in)*

- Interruptor novo no app e nas preferências, **desligado por padrão**: "Borda do Pop Shell na cor do GnoGlass".
- Ligado:
  - guarda o valor atual de `org.gnome.shell.extensions.pop-shell hint-color-rgba`;
  - grava o accent da variante nessa chave;
  - acompanha as trocas de variante.
- Desligado, devolve o valor guardado.
- É o único item que grava a configuração de outra extensão, por isso fica atrás do opt-in.

**P5 — Painel na visão geral com o COSMIC Workspaces** *(baixa; verificar)*

- Com `panel-in-overview` ligado, o painel fica com o estilo normal na visão geral.
- Conferir por captura se o vidro e o blur do painel do GnoGlass ficam certos nesse caso. Só corrigir se houver defeito visível.

## 5. Testes

**Shell headless no host** (`tests/nested.sh`):
- Ligar as extensões do Pop que já estão no sistema (`/usr/share/gnome-shell/extensions/`), com dconf próprio.
- Com o harness de capturas (`tests/harness/`), registrar:
  - P1: a dock;
  - P2: a grade de apps aberta;
  - P3: abas de empilhamento e launcher;
  - P5: a visão geral.
- Cada captura com o GnoGlass ligado e desligado, numa variante clara e numa escura.

**VMs:** as imagens (`u42`, `deb43`, `f44`) não têm as extensões do Pop. Para elas:
- copiar as pastas das extensões para `~/.local/share/gnome-shell/extensions/` do overlay;
- compilar os schemas;
- só no `u42`, que é X11 e GNOME 42 como o Pop 22.04.

**Regressão:** desligar o GnoGlass devolve exatamente o visual de antes (o estilo em linha removido), e o `JS ERROR` do Shell fica em zero.

**P4:** ligar grava o accent; trocar a variante atualiza; desligar devolve o valor guardado. Testado no CLI ou na extensão com GSettings em memória.

## 6. Fora do escopo

- Mudar o comportamento dessas extensões (atalhos, tiling, launcher, gestos).
- Dash to Panel.
- O COSMIC novo (Pop!_OS 24.04), que não é GNOME.
- Temas para o Touchégg, que desenha fora do Shell.
