# Glass: tema do sistema no estilo macOS (fork do WhiteSur)

- **Data:** 2026-12-17
- **Estado:** desenho aprovado em conversa; aguardando revisão desta especificação
- **Projetos:** `../glass-theme` (novo) e `gnome-gui-control` (a paleta, integração na fase 4)

## 1. Objetivo

Deixar o GNOME inteiro com o aspecto do macOS e da paleta: apps, barra superior, menus, dock e janelas com cantos arredondados e botões semáforo. As 10 variantes de cor são as mesmas da paleta, e trocar o tema na paleta pode trocar o tema do sistema.

O ponto de partida é um fork organizado do [WhiteSur](https://github.com/vinceliuice/WhiteSur-gtk-theme) (MIT), reduzido ao que usamos e corrigindo as reclamações recorrentes dos usuários dele.

## 2. Decisões tomadas

| Tema | Decisão |
| :--- | :--- |
| Base | Fork do WhiteSur, **com o histórico** (o original vira o remote `upstream`) |
| Local | Projeto separado `../glass-theme`, versionado com semver |
| Alvo | GNOME Shell 42 a 44 (GTK 4.6 a 4.10, libadwaita 1.1 a 1.3). Ambiente de desenvolvimento: Pop!_OS 22.04, GNOME 42.9, X11 |
| Escopo do fork | Apps GTK3 + GTK4/libadwaita, GNOME Shell, Flatpak e dock |
| Fora do escopo | Firefox, tela de login (GDM), GTK2, Cinnamon, XFCE, Metacity, LabWC, Unity, Plank, Shell < 42 ou > 44 |
| Variantes | As 8 da paleta + macOS Grafite Claro e Escuro (seção 4.2) |
| Arquitetura | Opção A: tema + comando `glass-theme` + extensão aplicadora no projeto novo. A paleta só sincroniza |
| Botões das janelas | À esquerda (`close,minimize,maximize:appmenu`), como no macOS |
| Relógio | À direita da barra superior |

## 3. Arquitetura

```
gnome-gui-control (paleta)                 glass-theme (projeto novo)
┌───────────────────────────┐               ┌──────────────────────────────────────┐
│ tema escolhido na paleta  │  escreve a    │ extensão glass-theme@luancomputacao  │
│ + "Aplicar tema ao        │──────────────▶│  · carrega o tema do Shell           │
│    sistema" (opcional)    │  variant      │  · barra de vidro, relógio à direita │
└───────────────────────────┘ (gsettings)   │  · cantos arredondados (fase 5)      │
                                            │  · ao mudar variant ──┐              │
                                            └───────────────────────┼──────────────┘
                                                                    ▼
                                            ┌──────────────────────────────────────┐
                                            │ ~/.local/bin/glass-theme apply <id>  │
                                            │  GTK3 · GTK4/libadwaita · botões ·   │
                                            │  Flatpak · backup/restauração        │
                                            └──────────────────────────────────────┘
```

- **Dependência num sentido só:** a paleta conhece a glass-theme (opcionalmente); a glass-theme não conhece a paleta.
- **A lógica de aplicar fica num lugar só**, o comando `glass-theme`. A extensão o chama; ele pode ser testado sem o Shell.
- **Os ids das variantes são os mesmos da paleta.**

## 4. Projeto `glass-theme`

### 4.1 Estrutura

```
glass-theme/
├─ COPYING               MIT: aviso do WhiteSur mantido + o nosso
├─ UPSTREAM.md           commit de origem do WhiteSur e como trazer correções
├─ CHANGELOG.md
├─ palettes.json         as 10 variantes (única fonte de cor)
├─ src/
│  ├─ gtk/               SCSS do GTK3/GTK4 vindo do fork, limpo
│  ├─ shell/42/          SCSS do Shell 42 (também usado pelo 43)
│  ├─ shell/44/          SCSS do Shell 44
│  ├─ shell/_pop.scss    sobreposições para pop-cosmic, cosmic-dock e pop-shell
│  ├─ dock/              Cosmic Dock e Dash to Dock
│  └─ assets/            só SVG (botões semáforo, ícones da barra lateral)
├─ bin/glass-theme       o comando (bash)
├─ build.sh              palettes.json → SCSS → sassc → dist/
├─ extension/            extensão glass-theme@luancomputacao
├─ tests/                seção 8
└─ docs/                 guia de manutenção (como o docs/LAYOUT.md da paleta)
```

O que sai do WhiteSur:
- **Alvos e versões fora do escopo:** tudo o que a seção 2 lista como fora.
- **Lixo versionado:** os tarballs de `release/`.
- **Opções de instalação sem uso:** Nord, Monterey, opacidade, altura do painel, `--round`, `--black`, `--darker`, `--dialog`, HD, fixed e alt.

### 4.2 Paletas

`palettes.json` tem uma entrada por variante: `id`, `dir`, `label`, `mode` (`light` ou `dark`), `base`, `mantle`, `crust`, `text`, `subtext`, `accent` e `onAccent`. As 8 primeiras copiam o `themes.js` da paleta; as duas novas são:

| id | dir | Base | Mantle | Crust | Text | Subtext | Accent | onAccent |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `macos-graphite-light` | `Glass-Graphite-Light` | `#f2f2f7` | `#e5e5ea` | `#d1d1d6` | `#1d1d1f` | `#6e6e73` | `#6e6e73` | `#ffffff` |
| `macos-graphite-dark` | `Glass-Graphite-Dark` | `#2c2c2e` | `#1c1c1e` | `#000000` | `#f5f5f7` | `#98989d` | `#636366` | `#ffffff` |

Nomes das pastas das outras variantes: `Glass-Latte`, `Glass-Latte-Mauve`, `Glass-Latte-Rose`, `Glass-Frappe-Dark`, `Glass-Macchiato-Dark`, `Glass-Mocha-Dark`, `Glass-macOS-Light` e `Glass-macOS-Dark`.

**Contraste garantido no build.** Contraste medido nas paletas atuais (WCAG):

| Variante | texto/base | secundário/base | onAccent/accent |
| :--- | :---: | :---: | :---: |
| latte, latte-mauve, latte-rose | 7,06 | **4,37** | 4,91 / 5,41 / 6,21 |
| frappe, macchiato, mocha | 8,06 a 11,34 | 5,55 a 7,37 | 5,34 a 8,17 |
| macos-light | 15,08 | 4,54 | **4,02** |
| macos-dark | 12,80 | 4,85 | **3,65** |
| graphite light / dark | 15,08 / 12,80 | 4,54 / 4,85 | 5,07 / 5,99 |

Regra:
- O build **não** altera `accent`, que continua igual em ícones, bordas e foco.
- Ele **deriva** `selected_bg` (fundo da seleção com texto `onAccent`, usado também como `accent_bg_color` do libadwaita e como `$primary_color`), `dim_fg` (texto secundário, contra a base e o mantle) e `link` (accent como cor de texto: links e `accent_color` do libadwaita, contra a base e o mantle). Cada um é escurecido ou clareado em passos pequenos até chegar a **4,5:1**. O `accent` em si nunca muda. O texto dim do GTK usa `color: dim_fg`, nunca `opacity`.
- Resultado: o azul do macOS fica um pouco mais escuro só no fundo da seleção, e o texto secundário do Latte, um pouco mais forte.
- A paleta (extensão) não muda. O texto dela sobre a pílula é de 18 px.

### 4.3 Build

- `build.sh [ids...]` gera, para cada variante, um arquivo `_palette.scss` com as variáveis. As cores derivadas (bordas, hover, cabeçalho, `selected_bg`, `dim_fg`) saem de funções Sass.
- Em seguida compila com `sassc` para `dist/<dir>/`:
  - `gtk-3.0/gtk.css`;
  - `gtk-4.0/gtk.css`;
  - `gnome-shell/42/gnome-shell.css` e `gnome-shell/44/gnome-shell.css`;
  - `index.theme`;
  - os SVG necessários;
  - `colors.json`, com as cores derivadas (`selected_bg`, `dim_fg` etc.), que o teste de contraste lê.

  O CSS do dock (`src/dock/`) é compilado dentro do CSS do Shell; não há arquivo separado.
- **Imagens:** sliders e setas de combobox, que no original eram PNG com a cor de destaque embutida, passam a ser desenhados em CSS. Os botões semáforo viram SVG com cores fixas (vermelho, amarelo e verde do macOS). Nenhuma imagem depende da cor de destaque.
- **Erros:** o build para no primeiro erro do `sassc` e mostra a variante e o arquivo. Sem `sassc` instalado, ele diz o comando para instalar (`sudo apt install sassc`) e para.

## 5. O comando `glass-theme`

```
glass-theme install            build (se preciso) + copia dist/ para ~/.themes + backup
glass-theme apply <id>         aplica a variante no sistema
glass-theme status             variante aplicada, estado do backup, o que está instalado
glass-theme uninstall          restaura o estado anterior e remove só o que é nosso
glass-theme uninstall --force  com o manifesto corrompido: restaura o que os backups permitirem
```

Princípios:
- **Nada de `sudo`** e **nada de instalar pacotes**. Tudo fica no usuário.
- **Mensagens de erro dizem o que fazer.**
- **O comando se instala** em `~/.local/bin/glass-theme`. A extensão o chama por caminho absoluto, porque o `PATH` do Shell pode não incluir essa pasta.

### 5.1 Backup e restauração

No primeiro `install`, antes de qualquer mudança, ele grava `~/.local/state/glass-theme/manifest.json` com:
- **Configurações:**
  - `org.gnome.desktop.interface gtk-theme` e `color-scheme`;
  - `org.gnome.desktop.wm.preferences button-layout`.

  Para cada chave, o manifesto guarda **se havia valor do usuário** (`dconf read`): o `uninstall` repõe o valor ou faz `gsettings reset`, deixando o dconf como estava.
- **Arquivos:** o `~/.config/gtk-4.0/gtk.css` que já existia é **movido** para `~/.local/state/glass-theme/backup/`, nunca apagado; se for um link simbólico (GNU stow), o próprio link é movido e volta como link. O CLI não toca no `gtk-dark.css` (suposto: o GTK4 só carrega o `gtk.css` do usuário para o tema; o CLI é a fonte da verdade). O mesmo backup vale para um `Glass-*`, `~/.local/bin/glass-theme`, `palettes.json` ou pasta da extensão que já existissem antes e **não** foram instalados por nós.
- **Flatpak:** o conteúdo anterior de `~/.local/share/flatpak/overrides/global`, ou a anotação de que ele não existia. O `apply` guarda também o hash do que escreveu, o que acrescentou ao `filesystems` e o `GTK_THEME` anterior.
- **Extensão:** o valor original de `enabled-extensions` e `disabled-extensions`, e uma cópia imutável do manifesto (`manifest.orig.json`).
- **O que criamos:** a lista de arquivos e pastas (`~/.themes/Glass-*`, `~/.local/bin/glass-theme`, o `gtk.css` nosso).

Regras:
- **`install` repetido não refaz o backup**, para preservar o estado original. Ele atualiza o tema, o comando, a paleta e a extensão (upgrade): copia para uma pasta ao lado e troca, o que funciona com os symlinks do `dist/`.
- **`uninstall`** restaura as configurações, os arquivos movidos e o Flatpak, e remove só o que está na lista do que criamos. Por fim apaga o manifesto.
  - **Extensão ativa:** antes de apagar os arquivos, se o Shell estiver no barramento, chama `org.gnome.Shell.Extensions.DisableExtension` e espera; tira o UUID de `enabled-extensions` e `disabled-extensions` (mesmo que já estivesse lá antes do `install`, porque apagamos a extensão; a chave volta a "sem valor" se era o único item e não havia valor antes) e roda `dconf reset -f /org/gnome/shell/extensions/glass-theme/`. Sem o Shell no barramento, só o dconf. Se a pasta da extensão já existia antes e não é nossa, nada disso é feito.
  - **Flatpak:** se o `overrides/global` é idêntico ao que escrevemos, volta o backup exato. Se o usuário mexeu depois (por exemplo no Flatseal), o `uninstall` tira só o que acrescentamos (`~/.themes:ro`, `xdg-config/gtk-4.0:ro`, o `GTK_THEME` Glass-*, que volta ao valor anterior) e preserva o resto. O `apply` marca `edited` no manifesto quando o arquivo já difere do último hash gravado (ou, no 1º `apply`, do backup): um `apply` posterior, como o da sync da paleta, não "limpa" a edição. Manifesto de um CLI antigo, sem hash, mas já aplicado, conta como editado e a lista do que acrescentamos sai do backup. Limite: se o usuário acrescentar, depois do `apply`, uma entrada igual à nossa, o `uninstall` a remove; o caminho cirúrgico regrava o arquivo e descarta comentários e CRLF.
  - **Sobras de troca interrompida** (`.<nome>.glass-old`/`.glass-new`): o próximo `install` e o `uninstall` as apagam.
  - Só diz "estado anterior restaurado" se tudo foi restaurado; backup que sumiu vira aviso e saída 5.
- **Se algo falhar no meio**, o manifesto continua lá e o `uninstall` pode ser repetido.
- **Manifesto corrompido:** `status`, `apply`, `install` e `uninstall` dizem o caminho e sugerem `glass-theme uninstall --force`, que reconstrói o que dá a partir do `manifest.orig.json` (dconf e Flatpak originais) e da pasta de backup. Limite: pastas vazias que criamos podem sobrar.
- **Trava:** `install`, `apply` e `uninstall` pegam um `flock` na pasta de estado; dois comandos não gravam o manifesto ao mesmo tempo. Quem espera a trava tenta por até 120 s e depois sai com 6 (`GLASS_THEME_LOCK_TIMEOUT=<s>` muda o prazo, para testes). Cada `dconf` e `gsettings` tem prazo de 60 s (`GLASS_THEME_CMD_TIMEOUT`), para o CLI nunca travar para sempre.
- **Saídas:** 0 ok, 1 uso ou erro inesperado (uma linha; `GLASS_THEME_DEBUG=1` mostra o traceback), 2 dependência faltando, 3 variante não instalada ou desconhecida, 4 tema não instalado, 5 desinstalado com restauração parcial, 6 ocupado (a trava não liberou no prazo). Tudo também no `--help`.

### 5.2 `apply <id>`

| Alvo | Ação | Efeito |
| :--- | :--- | :--- |
| GTK3 | `gtk-theme` = `<dir>` | Ao vivo |
| GTK4/libadwaita | `~/.config/gtk-4.0/gtk.css` com um `@import` do `gtk-4.0/gtk.css` da variante (arquivo nosso, sem links simbólicos) | Ao reabrir o app |
| Claro/escuro | `color-scheme` = `prefer-dark` ou `default`, conforme o `mode` | Ao vivo nos apps que respeitam |
| Botões | `button-layout` = `close,minimize,maximize:appmenu` | Ao vivo |
| Flatpak | `flatpak override --user`: leitura de `~/.themes` e `xdg-config/gtk-4.0`, mais `GTK_THEME=<dir>`. Pulado se o Flatpak não estiver instalado | Ao reabrir o app |

Com o `pop-cosmic` presente, o `apply` só grava `clock-alignment` = `RIGHT` **na primeira vez** (marca `clock_written` no manifesto) e só se `clock-right` da extensão não for `false`. Os applies seguintes não desfazem o que o usuário escolheu nas Configurações do Pop.

O `apply` grava a variante aplicada no manifesto (`status` a mostra) e falha com mensagem clara se a variante não estiver instalada.

**Limite documentado:** VS Code, Chrome e outros apps Electron desenham os próprios botões. O README ensina a ligar a barra nativa em cada um (VS Code: `window.titleBarStyle: native`; Chrome: tema GTK nas configurações). O comando não altera a configuração desses apps.

## 6. Extensão `glass-theme@luancomputacao`

Configurações (`org.gnome.shell.extensions.glass-theme`):
- `variant`: os 10 ids; padrão `macos-dark`;
- `round-windows`: bool, padrão `true` (fase 5);
- `corner-radius`: int, padrão 12;
- `clock-right`: bool, padrão `true` (as preferências o desativam com o pop-cosmic instalado: no Pop vale o alinhamento do relógio do próprio Pop);
- `panel-blur`: bool, padrão `true`.

**`enable()`:**
1. Verifica se a variante está instalada em `~/.themes/<dir>`. Se não estiver, mostra uma notificação com o comando de instalação e para.
2. Guarda a folha de estilo atual e carrega `gnome-shell/<42|44>/gnome-shell.css` com `Main.setThemeStylesheet` + `Main.loadTheme`. A versão sai de `Config.PACKAGE_VERSION`: 42 e 43 usam `42`; 44 usa `44`.
3. **Desfoque na barra superior:** `Shell.BlurEffect` em modo `BACKGROUND`. A barra é um retângulo de ponta a ponta, então não precisa da máscara.
4. **Relógio à direita:** move o `dateMenu` para a área direita da barra. Com o pop-cosmic ativo, quem posiciona o relógio é ele (o CLI grava `clock-alignment`): a extensão não o move e, se o pop-cosmic for ligado ou desligado com ela ativa, acompanha o estado ao vivo (`extension-state-changed`): solta o relógio onde o Pop o pôs, ou o assume ao ser desligado.
5. **Variante aplicada pelo terminal:** o CLI manda. Se a variante aplicada no manifesto for diferente de `variant`, a extensão a adota (grava `variant` sem disparar o apply) e recarrega o CSS. Isso vale no `enable()` e a cada mudança do manifesto, por um `Gio.FileMonitor`; mudanças que chegam com um apply da própria extensão em andamento são ignoradas (o CLI regrava o manifesto com a variante antiga no meio do apply). O monitor exige que a pasta de estado exista, o que o `install` garante.
6. **Cantos arredondados** (fase 5).
7. **Miniaturas do cosmic-workspaces** (só com ele ativo): a caixa e o indicador laranja do espaço ativo ganham as cores do tema (`colors.json`) em estilo linha. A folha de uma extensão vence a do tema em toda propriedade em comum, mesmo com mais especificidade e `!important`, então regras no SCSS não bastam.

Se um passo do `enable()` lançar, a extensão desfaz o que já fez (inclusive descarrega o CSS) e relança o erro.

**Mudança de `variant`:** chama `glass-theme apply <id>` com `Gio.Subprocess` assíncrono e, ao terminar, recarrega o CSS do Shell. Um apply por vez: pedidos que chegam durante um viram um só (o último, que mantém o recarregamento pedido pelos anteriores). O processo nunca é morto: um `disable()` só descarta o resultado dele, e o próximo apply espera ele sair. Se o comando falhar, mostra uma notificação com a mensagem de erro dele. Se o CLI nem puder ser executado (fora do `~/.local/bin`), o Shell troca de CSS mesmo assim, carregando direto do tema instalado.

**`disable()`:** restaura a folha de estilo anterior, remove o desfoque, devolve o relógio ao lugar, remove os efeitos das janelas e o monitor do manifesto. **Nunca reverte o GTK.** O GNOME desliga as extensões a cada bloqueio de tela, e reverter faria os apps piscarem. A reversão do GTK é só com `glass-theme uninstall`.

**Convívio com o Pop:** `pop-cosmic`, `cosmic-dock` e `pop-shell` carregam folhas de estilo próprias. As sobreposições ficam em `src/shell/_pop.scss`, compilado junto com o CSS do Shell, e as capturas no shell aninhado verificam (seção 8). Se a User Themes estiver ativa, a extensão avisa nas preferências que as duas disputam o tema do Shell.

**Cantos arredondados (fase 5, aprovada no teste de viabilidade; ver `docs/decisions/rounded-corners.md`):**
- A técnica é a máscara GLSL da paleta (`RoundedMaskEffect`, copiada, não compartilhada), em `extension/roundedCorners.js`. O efeito vai no **ator da superfície** (primeiro filho do `Meta.WindowActor`), não no ator da janela: a sombra que o Mutter desenha em janelas sem CSD fica de fora.
- A máscara usa o **retângulo do quadro** (`get_frame_rect`) relativo ao do buffer (`get_buffer_rect`) e corta **só os quatro quadrados das quinas**; tudo fora do quadro passa intacto, então a sombra que o GTK desenha no próprio buffer continua. No lugar do recorte entra o pixel de sombra logo fora da quina, para a sombra acompanhar o arco.
- Ignora janelas em qualquer estado maximizado (inclui meia tela ladrilhada) e em tela cheia (o efeito é removido e volta ao restaurar). Só `NORMAL`, `DIALOG` e `MODAL_DIALOG`. A máscara trabalha no espaço do FBO do efeito (a superfície, com 3 unidades a mais por eixo no Shell 42), com a folga derivada da regra do Clutter (`alvo - ceil(W + 0,75)`: 2 em cima e à esquerda), e os uniforms são escritos só quando a forma muda. O raio vira px de palco pela escala do cliente no Wayland (`buffer_rect` / tamanho da superfície) e pela escala do monitor em X11 (Xorg ou Xwayland), reaplicada quando a janela troca de monitor ou os monitores/escala mudam.
- Liga e desliga pela chave `round-windows`; o raio (`corner-radius`) vale ao vivo.
- Limites conhecidos: a borda de foco do Pop Shell é outro ator e não é cortada (ver a decisão). Verificado por um check de pixel na quina (px físicos, tolerância de 1,5; pior desvio 0,56) no Xorg real (`u42`), no Wayland e no Xwayland a 1x (`f44`, `deb43`) e no Wayland e Xwayland a 2x (`f44`); o Xorg a 2x, o modo lógico do Mutter (escala fracionária) e uma troca real de monitor ou de escala não foram medidos. Custos de GPU: perda de culling das janelas atrás de uma mascarada e um FBO por janela mascarada, refeito a cada redesenho; medidos com uma janela em redesenho contínuo (razão 0,999 no aninhado, limitado pelo vsync).
- Plano B, se um teste futuro reprovar: remover o código e a opção, e recomendar a extensão livre "Rounded Window Corners" (GNOME 40 a 44) nas preferências.

## 7. Integração com a paleta (fase 4)

- A paleta ganha os temas `macos-graphite-light` e `macos-graphite-dark`: `themes.js`, bloco CSS, schema e README. O teste visual é o `dev/harness/themes.js`, e as cores são as da seção 4.2.
- A paleta ganha a configuração `apply-to-system` (bool, padrão `false`) e a opção "Aplicar tema ao sistema" nas preferências. O schema da glass-theme só existe na pasta da extensão (`schemas/`), não no source padrão, então `SettingsSchemaSource.get_default().lookup` devolve `null`. A busca é por `Gio.SettingsSchemaSource.new_from_directory`:
  - no Shell, em `Main.extensionManager.lookup('glass-theme@luancomputacao').dir/schemas`;
  - nas preferências (outro processo), em `GLib.get_user_data_dir()/gnome-shell/extensions/<uuid>/schemas` e `/usr/share/gnome-shell/extensions/<uuid>/schemas`.

  A opção só aparece se o schema for achado.
- **Com a opção ligada,** trocar o tema na paleta escreve a `variant` da glass-theme com o mesmo id. Ligar a opção também sincroniza. O `enable()` não sincroniza: no desbloqueio, isso desfaria um `glass-theme apply` feito no terminal, conforme a ordem das extensões.
- **Coerência das cores:** um teste em `dev/` compara `themes.js` com `../glass-theme/palettes.json` quando o projeto estiver ao lado, e falha se as cores divergirem ou se o arquivo não tiver o formato `{"variants": [...]}`. O teste de integração é `GGC_GLASS=1 dev/nested.sh dev/harness/sync.js` (as duas extensões no layout real, dconf isolado, sem `GSETTINGS_SCHEMA_DIR`) mais `dev/prefs.sh` (o switch aparece).

## 8. Testes

| Teste | Garante | Onde |
| :--- | :--- | :--- |
| `tests/build.sh` | As 10 variantes compilam sem erro para GTK3, GTK4, Shell 42/44 e dock | CI (GitHub Actions) e local |
| `tests/css_contrast.py` (chamado por `tests/build.sh`) | contraste efetivo do `gtk.css` compilado (GTK3 e GTK4, alfa e opacity compostos sobre a base e o mantle): link, texto sobre o accent (libadwaita, seleção, suggested), dim-label, subtítulos e placeholder ≥ 4,5:1 nas 10 variantes | CI e local |
| `tests/test_palette.py` (chamado por `tests/build.sh`) | texto/base, `dim_fg`/base e `onAccent`/`selected_bg` ≥ 4,5:1 nas 10 variantes, nas cores derivadas por `tools/palette.py`; nomes das pastas escuras com "Dark" (R35) | CI e local |
| `tests/run-cli-tests.sh` (`tests/test_cli.py`) | Roda `install` → `apply` (todas as variantes) → `uninstall` num ambiente isolado: `dbus-run-session` com `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME` e `XDG_STATE_HOME` temporários (dconf e Flatpak isolados). Compara o estado antes e depois: configurações (com a diferença entre "valor do usuário" e "padrão") e árvore de arquivos. **Precisa ser idêntico.** Também cobre `install` repetido e `uninstall` repetido | CI e local |
| `tests/gtk-shots.sh` | `gtk3-widget-factory` e `gtk4-widget-factory` no Xvfb, uma captura por variante, para revisão visual | Local |
| `tests/nested.sh` + harnesses | Shell aninhado (mesmo mecanismo de `dev/nested.sh` da paleta) com barra, menu do sistema, calendário, notificação, OSD e dock, uma captura por variante; checagem de `JS ERROR` da extensão. Roda headless num monitor virtual (GPU quando há), sem janela na tela do usuário; o Shell grava as capturas. `GGC_ON_SCREEN=1` abre a janela aninhada para assistir | Local |

**Limitação:** só o GNOME 42.9 está disponível localmente. O SCSS do Shell 44 é compilado no CI, mas a validação visual dele precisa de uma máquina ou VM com GNOME 44 antes de a fase 3 ser declarada pronta para o 44.

## 9. Reclamações do WhiteSur e como ficam

| Reclamação (issues de exemplo) | Aqui |
| :--- | :--- |
| Script de instalação falha, atualiza o sistema, erros vagos (#1198, #1398, #1432) | Comando sem `sudo`, só verifica dependências, mensagens com a ação a tomar (seção 5) |
| Desinstalar não restaura (Flatpak, HD) (#1239, #1147) | Manifesto e restauração exata, provados por `tests/run-cli-tests.sh` (seção 5.1) |
| Erro do `sassc` (`transparentize`) (#1286) | Teste de build no CI das 10 variantes |
| Texto ilegível na seleção (Nautilus claro) (#1090) | `selected_bg` e `dim_fg` derivados com contraste mínimo, mais `tests/test_palette.py` (seção 4.2) |
| Quebra a cada versão nova do GNOME (#1237, #1035) | Alvo fixo 42 a 44, com capturas por versão |
| Botões das janelas não mudam em alguns apps (#1087, #1192) | GTK3/4 e Flatpak cobertos; Electron e Chrome documentados como limite com instruções (seção 5.2) |
| Dock com espaçamento exagerado (#1068) | CSS próprio do dock, verificado por captura |
| Imagens com cor errada em cores de destaque novas | Sem imagens dependentes da cor de destaque (seção 4.3) |

## 10. Fases

Cada fase termina usável e testada. As fases 1 a 3 entregam valor mesmo sem as seguintes.

| Fase | Entrega | Pronto quando |
| :--- | :--- | :--- |
| 0. Fork | `../glass-theme` clonado do WhiteSur com histórico, `upstream` configurado, commits de limpeza do que está fora do escopo, `COPYING`, `UPSTREAM.md` e esta especificação copiada para `docs/` | Repositório limpo e o build original ainda compila o GTK3 de uma variante |
| 1. Apps | `palettes.json`, `build.sh`, GTK3 e GTK4 das 10 variantes, imagens em CSS/SVG, `tests/build.sh` e `tests/test_palette.py` | Build e contraste verdes; capturas do widget-factory revisadas |
| 2. Comando | `bin/glass-theme` (install, apply, status, uninstall), Flatpak, `tests/run-cli-tests.sh` | Teste de instalação isolada verde; `apply` funciona na máquina real |
| 3. Shell | SCSS 42/44, dock, `_pop.scss`, extensão (tema do Shell, variante, barra de vidro, relógio), harnesses do shell aninhado | Capturas de todas as variantes revisadas no 42; sem `JS ERROR`; bloquear e desbloquear a tela não pisca os apps |
| 4. Paleta | Temas Grafite e "Aplicar tema ao sistema" na paleta, teste de coerência das cores | Trocar o tema na paleta troca o sistema |
| 5. Cantos | Teste de viabilidade e depois implementação ou plano B | Decisão registrada; se implementado, sem artefatos nas janelas GTK3, GTK4, X11 e tiling |
| 6. Docs e 0.1.0 | README com imagens, guia de manutenção, CHANGELOG, tag `v0.1.0` | Documentação revisada |

## 11. Riscos e limitações

- **GNOME 44 sem teste visual local** (seção 8).
- **Ajustes de libadwaita** via `~/.config/gtk-4.0/gtk.css` não são suportados oficialmente e podem mudar entre as versões 1.1 e 1.3. As capturas do `gtk4-widget-factory` detectam quebras.
- **Apps GTK4 e Flatpak** só mudam de variante ao serem reabertos.
- **Marca:** não usamos o logo da Apple, a fonte SF Pro nem ícones da Apple. Os rótulos "macOS" (já usados na paleta) descrevem a inspiração; se for preciso, renomeamos as variantes sem mudar os ids.
- **Divergência do upstream:** com o corte grande, trazer correções do WhiteSur exige cherry-pick manual. O `UPSTREAM.md` registra o processo.
- **Cantos arredondados:** o risco técnico maior está isolado na fase 5, com plano B.

## 12. Fora do escopo (por ora)

Firefox, tela de login, GTK2, outros desktops, ícones, cursor e fonte (pacotes de terceiros, como os ícones WhiteSur e a fonte Inter, ficam a critério do usuário), menu global, ampliação de ícones no dock e GNOME fora do intervalo 42 a 44.

## 13. Efeitos Liquid Glass (adendo, aprovado em 2026-12-17)

O usuário escolheu "Shell + transições GTK". Os apps GTK ficam sem translucidez, ou seja, sem desfoque atrás das janelas: isso continua **fora do escopo**.

- **Vidro fosco no Shell.** A técnica é a mesma da paleta (`gnome-gui-control`, `docs/LAYOUT.md` §3.2): desfoque real recortado nos cantos arredondados, mais a borda especular. Superfícies:
  - barra superior;
  - menus `BoxPointer`: menus da barra, configurações rápidas (`aggregateMenu` no 42, `quickSettings` no 43/44) e calendário;
  - banners de notificação;
  - OSD de volume e brilho;
  - Alt+Tab;
  - fundo do dock.

  O desfoque só existe enquanto a superfície está visível.
- **Animações** (`St.Settings.get().enable_animations` é respeitado):
  - os menus abrem com mola, em escala e opacidade, e fecham com um fade curto;
  - seleção líquida nos menus: a pílula estica em direção ao próximo item (no máximo 1,35 linha, sem rastro numa passada rápida) e balança ao assentar, com a geometria de `liquid.js` da paleta, tanto com o mouse quanto com o teclado;
  - o OSD entra com mola;
  - transições de hover no CSS do Shell (`transition-duration`).
- **GTK3/GTK4.** Só CSS: transições de 150 a 250 ms em botões, linhas, check, radio, switch (o botão desliza com leve overshoot), entry e abas. O GTK já desliga as transições quando as animações estão desativadas.
- **Chaves novas** (schema da extensão):
  - `liquid-glass` (b, `true`): vidro fosco;
  - `liquid-animations` (b, `true`): mola e seleção líquida.

  As duas viram switches nas preferências e valem ao vivo.
- **`disable()`.** Desfaz tudo: protótipos restaurados, efeitos e pílulas removidos, sinais desconectados. O ciclo enable→disable→enable não deixa resto.
- **Testes.** Num harness aninhado sobre um fundo listrado, conferir:
  - que o desfoque aparece sob cada superfície;
  - que os cantos não ficam quadrados nem com halo;
  - que a pílula se move;
  - a taxa de quadros na abertura de menu, com e sem efeitos;
  - que não há `JS ERROR`;
  - que nada sobra depois do `disable()`.
