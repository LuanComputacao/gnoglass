# GnoGlass: app de instalação e configuração, distribuído por um comando

- **Data:** 2026-12-17
- **Estado:** desenho aprovado em conversa, em 4 partes; execução autorizada
- **Projeto:** `gnoglass` (https://github.com/LuanComputacao/gnoglass)
- **Base:** a v0.1.0 (tema, CLI `gnoglass` e extensão `gnoglass@luancomputacao`), descrita em `2026-12-17-gnoglass-theme-design.md`

## 1. Objetivo

A pessoa copia um comando do README, cola no terminal, aperta Enter e pronto:
- o GnoGlass está instalado e aplicado (macOS Claro ou Escuro, conforme o modo do sistema);
- o app **GnoGlass** fica no menu de aplicativos e abre sozinho no fim.

Daí em diante, o app é o painel de tudo: trocar a variante (com prévias), os efeitos, os cantos, o relógio, reiniciar o Shell, atualizar e desinstalar.

## 2. Decisões tomadas

| Tema | Decisão |
| :--- | :--- |
| Forma | App GTK4/libadwaita "GnoGlass" no menu de aplicativos (id `io.github.luancomputacao.GnoGlass`) |
| Distribuição | GitHub Releases + um comando de uma linha no README. Fora: `.deb`, extensions.gnome.org, Flathub |
| Comando | Instala tudo **e** aplica uma variante na 1ª vez (macOS Claro/Escuro conforme o modo do sistema), depois abre o app |
| Linguagem do app | GJS (módulos ES) + GTK 4 + libadwaita, chamando o CLI `gnoglass` como motor (abordagem A) |
| Piso de bibliotecas | libadwaita **1.1**, GTK **4.6**, GJS **1.72** (Ubuntu 22.04). Debian 12 tem Adw 1.2 e Fedora 38 tem Adw 1.3 |
| Idioma | Segue o sistema: texto-fonte em inglês, tradução pt_BR, gettext (domínio `gnoglass`) no app, na extensão e no CLI |
| Conteúdo do app | Variante com prévias ao vivo, efeitos, cantos, relógio, reiniciar o Shell, estado da extensão, atualizar e desinstalar. Fora: o liga/desliga do Flatpak |
| Preferências da extensão | Viram uma página com o botão "Abrir o GnoGlass" |
| Sem sudo | Nada exige root: tudo mora no HOME do usuário |

Fatos que sustentam as decisões, verificados na lista de pacotes da ISO desktop do Ubuntu 22.04.5 e no Pop!_OS 22.04:
- **Vêm de fábrica:** `gjs`, `gir1.2-gtk-4.0`, `gir1.2-adw-1` (o `gnome-shell` depende dele), `dconf-cli`, `libglib2.0-bin` e `wget`.
- **Não vem:** o `curl`. Por isso o comando tenta o `wget` e, se ele faltar, o `curl` (que é o que o Fedora tem).
- **Duplo clique em script não serve:** o Nautilus do GNOME 42 não executa script com duplo clique.

## 3. Arquitetura

```
README: sh -c "$(wget … || curl …)"
        │ baixa install.sh
        ▼
install.sh ── baixa gnoglass.tar.gz (+ .sha256) ──▶ ~/.local/share/gnoglass/   (o "payload": app, CLI, extensão, dist, traduções)
        │ roda: gnoglass install; gnoglass apply auto (só na 1ª vez)
        │ cria: atalho .desktop + ícone; abre o app
        ▼
App GnoGlass (GJS) ───── gnoglass status --json | install | apply <id> | uninstall ──▶ CLI (Python, já testado)
   │   │                                                                                 │ manifesto, backup, trava
   │   └── GSettings org.gnome.shell.extensions.gnoglass (efeitos, cantos, relógio) ──▶ extensão reage ao vivo
   └────── D-Bus org.gnome.Shell: GetExtensionInfo, ExtensionStateChanged, EnableExtension;
           /io/github/luancomputacao/GnoGlass Restart() (exposto pela extensão); org.gnome.SessionManager Logout
```

A variante é sempre aplicada pelo CLI (`apply <id>`). A extensão já **adota** a variante do manifesto (monitor do `manifest.json`), então o app **não grava** a chave `variant`: gravá-la faria a extensão rodar um segundo apply.

## 4. Distribuição e instalação

### 4.1 Release

Cada release do GitHub tem exatamente 3 arquivos:

| Arquivo | Conteúdo |
| :--- | :--- |
| `install.sh` | O instalador (o mesmo `install.sh` da raiz do repo) |
| `gnoglass.tar.gz` | Uma pasta `gnoglass/` com `VERSION`, `install.sh`, `COPYING`, `bin/gnoglass`, `app/`, `extension/` (com `locale/`), `dist/GnoGlass-*` (as 10 variantes), `palettes.json` e `locale/<lang>/LC_MESSAGES/gnoglass.mo` |
| `gnoglass.tar.gz.sha256` | Uma linha no formato do `sha256sum`: `<hash>  gnoglass.tar.gz` |

O sha256 garante que o download chegou inteiro; não garante autenticidade.

`tools/release.sh`:
1. roda o build e os testes do tema (`tests/build.sh`);
2. compila as traduções;
3. monta a pasta `gnoglass/` em `build/release/`, gera os 3 arquivos e confere que o `VERSION` bate com o `version-name` do `metadata.json`.

Um job do CI, disparado por tag `v*`, roda o mesmo script, confere `v$(cat VERSION)` = nome da tag e cria o release com os 3 arquivos.

### 4.2 O comando do README

É o primeiro bloco do README, na seção "Instalar". O botão de copiar do GitHub copia a linha inteira:

```sh
sh -c "$(wget -qO- https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh 2>/dev/null || curl -fsSL https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh)"
```

- `sh -c "$(…)"` só executa depois de baixar o script inteiro. Uma conexão que cai no meio não executa meio instalador.
- Sem rede: baixar o `gnoglass.tar.gz` da página de releases, extrair e rodar `./install.sh` dentro da pasta `gnoglass/`.
- Atualizar: o mesmo comando, ou no app, em Sistema → Atualizar o GnoGlass, que roda `install.sh --update` (baixa o release mais novo e passa a vez ao instalador dele; se a versão instalada for igual ou mais nova, não instala nada).

### 4.3 `install.sh` (POSIX sh, roda no `dash`)

Variáveis só para testes:
- `GNOGLASS_RELEASE_URL`: base do download. O padrão é `https://github.com/LuanComputacao/gnoglass/releases/latest/download`.
- `GNOGLASS_NO_LAUNCH=1`: não abre o app.

Ordem:
1. **Pré-requisitos.** O `gnome-shell --version` precisa dar major 42, 43 ou 44, e `gjs`, `tar`, `gzip` e `sha256sum` precisam existir. Se algo falhar, sai com código 1 e uma frase dizendo o motivo, antes de mudar qualquer coisa.
2. **Origem.** Rodado como arquivo (`./install.sh`, ou seja, `$0` é um arquivo chamado `install.sh`) numa pasta com `VERSION`, `bin/gnoglass` e `dist/`, usa essa pasta (tarball extraído ou clone já compilado). Via `sh -c "$(…)"`, sempre baixa: a pasta atual nunca é usada. Para baixar, `gnoglass.tar.gz` e `gnoglass.tar.gz.sha256` com `wget` ou `curl` para uma pasta temporária em `${XDG_CACHE_HOME:-$HOME/.cache}/gnoglass/`. Se o hash não bater, apaga o que baixou, sai com código 1 e mostra a alternativa manual.
   - Um clone sem `dist/` compilado sai com código 1, dizendo para rodar o build ou usar o release.
3. **Payload.** Copia para `${XDG_DATA_HOME:-$HOME/.local/share}/gnoglass/` com troca atômica: extrai em `.gnoglass.new` ao lado, renomeia o antigo para `.gnoglass.old`, renomeia o novo e apaga o velho. Uma falha no meio deixa o app anterior intacto.
4. **Tema.** Roda `<payload>/bin/gnoglass install`. Se falhar, repassa a mensagem e o código do CLI e para, sem criar o atalho.
5. **Variante.** Se `gnoglass status --json` disser `"applied": null`, roda `gnoglass apply auto`. Uma falha aqui só gera aviso: o tema fica instalado e o app mostra o erro.
6. **Atalho.** Grava `${XDG_DATA_HOME}/applications/io.github.luancomputacao.GnoGlass.desktop` (gerado de `app/io.github.luancomputacao.GnoGlass.desktop.in`, trocando `@APP_ROOT@` pelo caminho absoluto do payload) e o ícone em `${XDG_DATA_HOME}/icons/hicolor/scalable/apps/io.github.luancomputacao.GnoGlass.svg`.
7. **Abrir.** Se houver sessão gráfica (`$DISPLAY` ou `$WAYLAND_DISPLAY`) e não houver `GNOGLASS_NO_LAUNCH`, abre o app com `gio launch <desktop>`, desligado do terminal (`setsid`, sem herdar stdin). Senão, imprime "Abra o GnoGlass pelo menu de aplicativos".
8. **Fim.** Imprime a próxima etapa, conforme a sessão: no X11, "Alt+F2, digite r e Enter"; no Wayland, "saia da sessão e entre de novo".

Com `install.sh --remove`, remove só o payload, o `.desktop` e o ícone. Não mexe no tema; o tema sai pelo `gnoglass uninstall`, que o app chama antes.

## 5. O app GnoGlass

### 5.1 Arquivos (`app/`)

| Arquivo | Responsabilidade |
| :--- | :--- |
| `main.js` | `Adw.Application` (id `io.github.luancomputacao.GnoGlass`, instância única), gettext, caminhos (`APP_ROOT` = pasta-mãe de `app/`) |
| `window.js` | Janela, painel, faixa de avisos, fluxo de desinstalar, Sobre |
| `state.js` | Lógica pura, sem GTK: decide página, avisos e o que fica habilitado (5.3) |
| `preview.js` | Cartão de variante: desenho com Cairo a partir das cores do `palettes.json` |
| `cli.js` | Roda o CLI de forma assíncrona (`Gio.Subprocess`) e devolve `{code, stdout, stderr}`. Traduz os códigos 2–6 em mensagens |
| `shell.js` | D-Bus: `GetExtensionInfo`, sinal `ExtensionStateChanged`, `EnableExtension`, o `Restart()` da extensão e `Logout(0)` do `org.gnome.SessionManager` |
| `io.github.luancomputacao.GnoGlass.desktop.in` | `Name=GnoGlass`, `Comment=` em en + `Comment[pt_BR]=`, `Exec=gjs -m @APP_ROOT@/app/main.js`, `Icon=io.github.luancomputacao.GnoGlass`, `Categories=Settings;DesktopSettings;GTK;GNOME;` |
| `icons/io.github.luancomputacao.GnoGlass.svg` | Ícone do app (um painel de vidro), SVG próprio |

Caminhos:
- **CLI:** `APP_ROOT/bin/gnoglass` (`GNOGLASS_CLI` sobrescreve, para testes).
- **Dados:** paletas em `APP_ROOT/palettes.json`, versão do app em `APP_ROOT/VERSION`, traduções em `APP_ROOT/locale`.
- **Manifesto:** `$XDG_STATE_HOME/gnoglass/manifest.json`.
- **Schema da extensão:** `$XDG_DATA_HOME/gnome-shell/extensions/gnoglass@luancomputacao/schemas`. Se faltar, vale o schema padrão do sistema; é o caminho dos testes, com `GSETTINGS_SCHEMA_DIR`.

Rodando de um clone do git, `APP_ROOT` é a raiz do repo e tudo funciona igual.

**Só API de libadwaita 1.1:**
- pode: `Adw.ApplicationWindow`, `Adw.HeaderBar`, `Adw.PreferencesPage`/`Group`, `Adw.ActionRow`, `Adw.StatusPage`, `Adw.ToastOverlay`, `Adw.Clamp`;
- proibido (1.2+): `Adw.MessageDialog`, `Adw.AboutWindow`, `Adw.Banner`, `Adw.SwitchRow`, `Adw.SpinRow`, `Adw.NavigationView`, `Adw.ToolbarView`, `Adw.AlertDialog`;
- no lugar deles: diálogos com `Gtk.MessageDialog`, Sobre com `Gtk.AboutDialog`, e a faixa de aviso como um `Gtk.Box` próprio.

### 5.2 Telas

**Painel** (tema instalado). Uma `Adw.PreferencesPage` rolável, de cima para baixo:

1. **Faixa de avisos.** Zero ou mais avisos de 5.3, cada um com texto e, se houver, um botão.
2. **Variant / Variante.** Os 10 cartões, num `Gtk.FlowBox`, na ordem do `palettes.json`.
   - **O desenho** (`Gtk.DrawingArea`, 150×100): uma janelinha com fundo `base`, borda `crust`, barra de título `mantle` com os 3 botões semáforo (`#ff5f57`, `#febc2e`, `#28c840`), duas linhas de texto (`text` e `subtext`) e um botão `accent` com uma linha `onAccent`.
   - **Abaixo do desenho:** o rótulo traduzido e um ✓ na variante aplicada (`status.applied`).
   - **Clique:** roda `apply <id>`, com indicador no cartão e os cartões travados até terminar.
3. **Effects / Efeitos.** Três interruptores ligados ao GSettings (`settings.bind`):
   - `panel-blur`: "Blur behind the top bar";
   - `liquid-glass`: "Frosted glass";
   - `liquid-animations`: "Liquid animations".
4. **Windows / Janelas.**
   - `round-windows`: "Rounded window corners".
   - `corner-radius`: "Window corner radius (px)", com `Gtk.SpinButton` 0–24, sensível só com `round-windows` ligado.
5. **Top bar / Barra superior.** `clock-right`: "Clock on the right of the top bar". Com o pop-cosmic presente (mesma regra do `prefs.js` atual: a pasta `pop-cosmic@system76.com` no sistema ou no usuário; `GNOGLASS_SYSTEM_EXT_DIR` nos testes), o interruptor fica insensível e aparece a nota "On Pop!_OS, Pop's own clock alignment setting applies."
6. **System / Sistema.**
   - **"Restart GNOME Shell":**
     - No X11, com a extensão ativa, o botão "Restart" chama `Restart()`, que reinicia sem fechar as janelas.
     - No Wayland, o subtítulo explica que é preciso sair da sessão, e o botão "Log Out" chama `Logout(0)`, que abre a confirmação do próprio sistema.
     - Sem a extensão ativa no X11, o botão fica insensível e o subtítulo manda usar Alt+F2 r (o `Restart()` mora na extensão).
   - **"Uninstall GnoGlass"**, botão `destructive-action`: veja 5.4.
7. **Menu ☰ → "About GnoGlass".** `Gtk.AboutDialog` com versão (`VERSION`), licença MIT, créditos (WhiteSur, Catppuccin) e o link do repo.

**Página "Instalar"** (tema não instalado). Só aparece se alguém desinstalou o tema pelo terminal e manteve o app.
- Um `Adw.StatusPage` com "GnoGlass is not installed" e o botão "Install".
- O botão roda `install` e, se `applied` for nulo, `apply auto`. Depois volta ao painel.

**Atualização da tela:**
- Toda ação do CLI termina com um novo `status --json`.
- Um `Gio.FileMonitor` no manifesto atualiza o ✓ quando o terminal ou a paleta aplicam outra variante.
- O sinal `ExtensionStateChanged` (filtrado pelo UUID) atualiza os avisos.

### 5.3 Estado (`state.js`, função pura)

```js
// entrada
{status,      // objeto do `status --json`, ou null se o CLI falhou
 extInfo,     // a{sv} do GetExtensionInfo desempacotado; {} = o Shell não conhece a extensão; null = sem D-Bus do Shell
 diskExtVersion, // número "version" do metadata.json da extensão instalada, ou null
 session,     // 'x11' | 'wayland' | outro (XDG_SESSION_TYPE)
 appVersion,  // conteúdo de APP_ROOT/VERSION
 userThemes}  // bool: a User Themes está em enabled-extensions
// saída
{page: 'panel' | 'install' | 'error',
 notices: [{id, ...}],   // na ordem desta tabela
 canRestart: bool}       // session === 'x11' && extInfo.state === 1
```

| Condição (avaliada em ordem; cada linha pode somar um aviso) | Aviso (`id`) | Ação |
| :--- | :--- | :--- |
| `status === null` | (página `error`, com o último erro do CLI) | botão "Try Again" → novo `status --json` |
| `status.installed === false` | (página `install`, sem avisos) | — |
| `extInfo === null` | `no-shell`: não foi possível falar com o GNOME Shell | — |
| `extInfo` é `{}` (o Shell ainda não carregou a extensão) | `activate`: x11 → "Alt+F2, digite r, Enter"; wayland → "Saia da sessão e entre de novo" | wayland: botão "Log Out" |
| `extInfo.state` é 3 (ERROR) ou 4 (OUT_OF_DATE) | `ext-error`, com `extInfo.error` | — |
| `extInfo.state` é 2 (DISABLED) ou 6 (INITIALIZED) | `ext-disabled` | botão "Turn On" → `EnableExtension` |
| `extInfo.state === 1` e `diskExtVersion !== extInfo.version` | `restart`: versão nova instalada, falta reiniciar o Shell | x11: "Restart"; wayland: "Log Out" |
| `status.version` diferente de `appVersion` | `update`: versão `appVersion` pronta para instalar | botão "Update" → `install` |
| `userThemes` | `user-themes`: a User Themes também muda o tema do Shell; desative uma das duas | — |

### 5.4 Desinstalar

1. Um `Gtk.MessageDialog` pede confirmação e lista o que acontece:
   - volta o tema GTK, o esquema de cores, os botões das janelas e as configurações do Flatpak anteriores;
   - saem os temas GnoGlass, a extensão, o comando e este app.
2. Roda `gnoglass uninstall`.
   - Código 0 ou 5: roda `sh APP_ROOT/install.sh --remove` e mostra a página final "GnoGlass was removed. Your previous theme is back." Com 5, ela lista o `stderr` do CLI (o que não foi restaurado). O botão "Close" encerra o app.
   - Outro código: mostra o erro, e o app continua instalado para tentar de novo.

### 5.5 Erros no app

- **Códigos do CLI:**
  - 2: "A required tool is missing";
  - 3: "This variant is not installed";
  - 4: "GnoGlass is not installed";
  - 5: "Removed, but some settings could not be restored";
  - 6: "Another gnoglass is running; try again in a moment";
  - qualquer outro: "Something went wrong".

  Cada um vira um toast, com um botão "Details" que abre um `Gtk.MessageDialog` com o `stderr`.
- **Durante uma ação do CLI:** os controles que a disparam ficam travados e um indicador aparece. O CLI tem prazo próprio (60 s por comando externo, 120 s de trava), então o app não precisa de vigia.

### 5.6 Preferências da extensão

O `prefs.js` passa a devolver uma página com o título "GnoGlass Theme" e o botão "Open GnoGlass", que abre o app pelo `Gio.DesktopAppInfo` `io.github.luancomputacao.GnoGlass.desktop`.

Se o app não estiver instalado, a página mostra "Install the GnoGlass app with the command in the README" e o link do repo.

## 6. Mudanças no CLI (`bin/gnoglass`)

O manifesto, a trava, o backup e a restauração, o Flatpak e os códigos de saída de hoje continuam iguais. Mudam só estes pontos:

1. **`status --json`:** imprime uma linha JSON e sai com 0:
   ```json
   {"installed": true, "version": "0.2.0", "applied": "macos-dark", "gtk_theme": "GnoGlass-macOS-Dark", "ext_installed": true, "ext_enabled": true}
   ```
   - `installed`: o manifesto existe.
   - `version`: o `installed_version` do manifesto, ou `null` (não instalado ou manifesto antigo).
   - `applied`: o id da variante, ou `null`.
   - `gtk_theme`: o valor sem aspas de `gtk-theme`, ou `null`.
   - `ext_installed`: a pasta da extensão existe.
   - `ext_enabled`: o UUID está em `enabled-extensions` e não está em `disabled-extensions`.

   Um manifesto corrompido dá `installed: false`, e o aviso vai para o stderr. O `status` em texto continua igual.
2. **`install`:**
   - grava `m['installed_version']` com o conteúdo de `REPO/VERSION` (`null` se o arquivo faltar), também numa reinstalação ou atualização;
   - põe o UUID em `/org/gnome/shell/enabled-extensions`, se faltar, e o tira de `/org/gnome/shell/disabled-extensions`, se estiver lá. O backup dessas listas (`ext_lists`) já é feito na 1ª instalação e o `uninstall` já o restaura: os testes provam os dois lados;
   - copia `REPO/locale` para `$XDG_DATA_HOME/gnoglass-cli/locale`, registrando os arquivos no manifesto como os outros.
3. **`apply auto`:**
   - escolhe `macos-dark` se `color-scheme` for `'prefer-dark'` ou se `gtk-theme` contiver "dark" (sem diferenciar maiúsculas; cobre o `Pop-dark`); senão, `macos-light`;
   - aplica como `apply <id>` e imprime o id escolhido;
   - `auto` é palavra reservada, não um id de variante.
4. **gettext:**
   - `gettext.translation('gnoglass', localedir, fallback=True)`, com `localedir` = `REPO/locale` se existir, senão `$XDG_DATA_HOME/gnoglass-cli/locale`;
   - todas as mensagens para o usuário passam a ter o texto-fonte em inglês, com `_()`;
   - a ajuda (`--help`) e os códigos de saída ficam iguais em conteúdo.

## 7. Mudanças na extensão

1. **`Restart()` por D-Bus.**
   - No `enable()`, a extensão exporta, na conexão de sessão do Shell, o objeto `/io/github/luancomputacao/GnoGlass` com a interface `io.github.luancomputacao.GnoGlass` e o método `Restart()`. No `disable()`, desexporta.
   - No X11: `Meta.restart(_('Restarting…'))` no Shell 42, e `Meta.restart(_('Restarting…'), global.context)` no 43/44.
   - Fora do X11 (`Meta.is_wayland_compositor()`): responde com o erro D-Bus `org.freedesktop.DBus.Error.NotSupported`.
2. **`prefs.js`:** a página de 5.6.
3. **gettext:**
   - `"gettext-domain": "gnoglass"` no `metadata.json` e `ExtensionUtils.initTranslations()` no `init()`;
   - as notificações (`Main.notify`) e as mensagens de aviso passam por `_()`, com texto-fonte em inglês;
   - as traduções compiladas ficam em `extension/locale/`, geradas no release, e a pasta é ignorada pelo git.
4. **Rótulos das variantes em inglês,** no `palettes.json` e no `variants.js`, que continuam espelhados (o `tests/build.sh` confere):

   | id | rótulo |
   | :--- | :--- |
   | `latte` | `Catppuccin Latte (Light · Blue)` |
   | `latte-mauve` | `Catppuccin Latte Mauve (Light · Mauve)` |
   | `latte-rose` | `Catppuccin Latte Rose (Light · Rose)` |
   | `frappe` | `Catppuccin Frappé (Dark · Soft)` |
   | `macchiato` | `Catppuccin Macchiato (Dark · Balanced)` |
   | `mocha` | `Catppuccin Mocha (Dark · Deep)` |
   | `macos-light` | `macOS Light (Blue)` |
   | `macos-dark` | `macOS Dark (Blue)` |
   | `macos-graphite-light` | `macOS Light (Graphite)` |
   | `macos-graphite-dark` | `macOS Dark (Graphite)` |

   A tradução pt_BR de cada rótulo é o texto atual em português.
5. **Versão:** `metadata.json` com `"version": 2` e `"version-name": "0.2.0"`, igual ao `VERSION`. O `tests/build.sh` confere que os dois batem.

## 8. Traduções

- **`po/`:** `gnoglass.pot` + `pt_BR.po`, ambos versionados.
- **`tools/i18n.sh extract`:** gera o `.pot` com o `xgettext`, a partir de:
  - `app/*.js` e `extension/*.js` (`--language=JavaScript --keyword=_ --keyword=N_`);
  - `bin/gnoglass` (`--language=Python`);
  - os rótulos do `palettes.json`, por uma lista temporária.
- **`tools/i18n.sh update`:** faz o `msgmerge` do `pt_BR.po`.
- **`tools/i18n.sh compile <dest>`:** grava `<dest>/pt_BR/LC_MESSAGES/gnoglass.mo`.
- **`tools/i18n.sh check`:** falha se o `.pot` estiver desatualizado ou se houver string sem tradução ou fuzzy no `pt_BR.po`.
- **`.desktop`:** traduzido à mão no `.desktop.in` (`Comment[pt_BR]=`).
- **README:** continua em português. A seção "Instalar" ganha uma linha em inglês com o mesmo comando.

## 9. Testes

Nenhum teste abre janela no display do usuário nem toca no dconf, no `~/.themes`, no `~/.config` ou nas extensões reais:
- todos rodam com HOME/XDG isolados e `dbus-run-session`;
- a parte gráfica roda em `xvfb-run`, ou no Shell `--headless` que já existe.

Os testes de mensagens rodam com `LANGUAGE=en` (texto-fonte) e, depois das traduções, também com `LANGUAGE=pt_BR`.

| # | Onde | O que prova |
| :--- | :--- | :--- |
| 1 | `tests/test_cli.py` (já existe) | `status --json` (instalado, não instalado, manifesto corrompido); `install` grava a versão, liga a extensão e tira o UUID de `disabled-extensions`; `uninstall` devolve as duas listas exatamente como eram; `apply auto` com `prefer-dark`, `default` + `Pop-dark` e `default` + `Adwaita`; `apply auto` sem tema instalado dá código 4 |
| 2 | `tests/test_install.sh` (novo) | `gnome-shell` falso no PATH; servidor HTTP em 127.0.0.1 servindo um tarball de teste: instala do tarball extraído e por download; hash errado aborta sem mudar nada; Shell 41 e 45 são recusados; rodar de novo atualiza e mantém a variante; `--remove` tira payload, atalho e ícone e não toca no tema; um clone sem `dist/` sai com código 1 |
| 3 | `tests/app/run.sh` (novo), parte pura (`gjs -m`, sem tela) | a tabela de 5.3 linha a linha; o mapa de códigos do `cli.js`; o `preview.js` usa as cores do `palettes.json` |
| 4 | `tests/app/run.sh`, parte gráfica (`xvfb-run` + `dbus-run-session`) | com um CLI falso (`GNOGLASS_CLI`, que registra as chamadas) e um Shell falso no barramento de teste (dono de `org.gnome.Shell`, com `GetExtensionInfo` configurável): 10 cartões; clicar num cartão chama `apply <id>`; os interruptores gravam o GSettings (`GSETTINGS_BACKEND=memory`); o raio só fica sensível com os cantos ligados; os avisos `activate`, `update` e `ext-error` aparecem; o fluxo de desinstalar chama `uninstall` e depois `install.sh --remove`. Grava capturas PNG para revisão |
| 5 | `tests/nested.sh` + harness novo (Shell headless) | depois do `enable()`, o objeto `/io/github/luancomputacao/GnoGlass` existe; `Restart()` responde `NotSupported` no Wayland headless; depois do `disable()`, o objeto some |
| 6 | `tests/prefs.sh` (já existe, adaptado) | com o app instalado, a página mostra o botão "Open GnoGlass"; sem o app, mostra o texto com o comando do README |
| 7 | `tools/i18n.sh check` | `.pot` em dia; `pt_BR.po` sem strings faltando nem fuzzy |
| 8 | VMs `u42` (X11), `deb43` e `f44` (`tests/vm/run.sh`) | tarball de release → `install.sh` → após o novo login, a extensão aparece ENABLED e a variante aplicada é a do `auto`; no u42, `Restart()` mantém as janelas; `uninstall` devolve o tema anterior |
| 9 | CI | os itens 1, 2, 3 e 7 a cada envio; o job de release na tag `v*` |

## 10. Fora do escopo

- `.deb`, extensions.gnome.org, Flathub.
- O liga/desliga do Flatpak no app.
- GNOME 45+ (a extensão usa `imports` legados).
- Outros idiomas além de en e pt_BR (a estrutura de `po/` já permite acrescentá-los).
- Encerrar um app GnoGlass já aberto durante a atualização: a janela antiga segue até ser fechada.

## 11. Riscos e limitações

- **Primeira ativação:** a extensão nova só carrega quando o Shell reinicia. No X11, isso é Alt+F2 r (o `Restart()` ainda não existe na 1ª instalação); no Wayland, sair e entrar na sessão.
- **Instalação mínima nas VMs:** elas usam GNOME mínimo, não a instalação de fábrica de cada distro. A presença de `gjs`/`gir1.2-adw-1`/`wget` foi conferida só na lista de pacotes do Ubuntu 22.04.
- **Restart() sem autenticação:** qualquer processo do mesmo usuário pode chamá-lo no X11. É o mesmo poder do Alt+F2 r.
- **Prazo do `GetExtensionInfo`:** a chamada não depende do modo "unsafe" do Shell (ao contrário do `Eval`). Ainda assim, o app aplica um prazo de 5 s; se ele estourar, trata como `extInfo === null`.
