# Glass: guia de manutenção

Este guia diz onde está cada peça, as regras que não podem ser quebradas e por quê, e como testar. A especificação completa está em [`specs/2026-12-17-glass-theme-design.md`](specs/2026-12-17-glass-theme-design.md).

> Alvo: GNOME Shell 42 a 44 (GTK 4.6 a 4.10, libadwaita 1.1 a 1.3), API legada (`imports.gi`).

---

## 1. Onde está cada coisa

| Caminho | O que tem |
| :--- | :--- |
| `palettes.json` | As 10 variantes. Única fonte de cor. |
| `tools/palette.py` | Lê o `palettes.json`, deriva `selected_bg`, `dim_fg` e `link` (o `build.sh` o usa para gerar o `_palette.scss`). |
| `build.sh` | `palettes.json` → SCSS → `sassc` → `dist/<dir>/`. Aceita `SASSC=<caminho>`. |
| `src/sass/`, `src/main/` | SCSS do GTK3/GTK4 e do Shell 42/44 (o 43 usa o 42). |
| `src/assets/` | Só SVG. |
| `other/dash-to-dock/` | CSS do dock, compilado dentro do CSS do Shell. |
| `bin/glass-theme` | O comando: `install`, `apply`, `status`, `uninstall`. |
| `extension/` | A extensão `glass-theme@luancomputacao`: `extension.js`, `glass.js` (vidro), `effects.js`, `roundedCorners.js`, `liquid.js`, `variants.js`, `prefs.js`, `schemas/`. |
| `tests/` | Testes e capturas (seção 4). |
| `UPSTREAM.md` | Commit de origem do WhiteSur. |

---

## 2. Como adicionar uma variante

1. **`palettes.json`:** uma entrada com `id`, `dir`, `label`, `mode`, `base`, `mantle`, `crust`, `text`, `subtext`, `accent`, `onAccent`.
2. **Nome da pasta (`dir`):** começa com `Glass-`. Se `mode` é `dark`, o nome **tem de** conter `Dark`. O pop-cosmic e o pop-shell escolhem a folha escura ou clara procurando "dark" (e `adapta`, `plata`, `dracula`) no nome do tema. Uma variante clara não pode conter esses termos. Por isso as escuras do Catppuccin são `Glass-Frappe-Dark`, `Glass-Macchiato-Dark` e `Glass-Mocha-Dark`.
3. **`extension/variants.js`** e a lista `<choices>` de `variant` em `extension/schemas/org.gnome.shell.extensions.glass-theme.gschema.xml`.
4. **Paleta (`gnome-gui-control`):** o tema em `themes.js`, com as mesmas cores. O teste de coerência da paleta compara com este `palettes.json`.
5. Rode `bash tests/build.sh`: ele já roda `tests/test_palette.py` e confere `extension/variants.js` e o schema. Ele falha se o nome da pasta violar a regra do passo 2 ou se o contraste não fechar.
6. Confira as capturas (seção 4) numa variante clara e numa escura.

Não existe lista de variantes no README além dos ids: atualize-a também.

---

## 3. Regras

- **Contraste.** O build deriva `selected_bg` (fundo da seleção com texto `onAccent`), `dim_fg` (texto secundário) e `link` até 4,5:1 contra a base e o mantle. O `accent` nunca muda. O texto dim usa `color: dim_fg`, nunca `opacity`. `tests/css_contrast.py` confere o CSS compilado de GTK3, GTK4 e Shell, com alfa e `opacity` compostos. Texto sobre o accent usa `selected_fg_color`, não branco fixo.
- **Nada de PNG no tema.** Sliders e setas são CSS; semáforo é SVG com cor fixa. Nenhuma imagem pode depender da cor de destaque. `tests/build.sh` confere que todo `url()` do CSS gerado existe.
- **`$gnome_version` fica `'old'`.** GTK 4.6 a 4.10 não entendem `var()` nem `color-mix`; com `'new'` o GTK4 renderiza preto.
- **Transições.** `$glass_transition` só nos seletores da spec §13. Não mude `$button_transition` do original.
- **`disable()` não reverte o GTK.** O GNOME desliga as extensões a cada bloqueio de tela, e reverter faria os apps piscarem. Só `glass-theme uninstall` reverte.
- **O CLI manda.** A extensão lê a variante aplicada do manifesto e a adota. Ela não faz subprocess síncrono no `enable()`.
- **Testes isolados.** Nenhum teste toca o dconf, `~/.themes`, `~/.config/gtk-4.0`, os overrides do Flatpak ou as extensões reais. Os testes do CLI rodam sob `dbus-run-session` com `HOME` e `XDG_*` temporários. O Shell aninhado roda headless.
- **Backups nunca sobrescrevem.** Se o destino da restauração estiver ocupado por arquivo sem marcador, o backup vai para `<destino>.glass-backup[.N]` com aviso.
- **Sem `sudo`, sem instalar pacotes.** O comando só verifica dependências e diz o que instalar.
- **Pop.** O `apply` grava, com backup exato: `custom-background-color=false` do Dash to Dock, `hint-color-rgba` do pop-shell e `clock-alignment=RIGHT` do pop-cosmic (só uma vez, marca `clock_written`). O estilo inline dessas extensões não é vencido por CSS.
- **Folha de extensão vence a do tema** em toda propriedade em comum. Estilo de extensão de terceiros (como as miniaturas do cosmic-workspaces) é aplicado em código, não no SCSS.

---

## 4. Como testar

Todos os comandos rodam na raiz do repo. Nenhum abre janela na tela.

| Comando | O que faz |
| :--- | :--- |
| `SASSC=sassc bash tests/build.sh` | Compila as 10 variantes, confere arquivos, `url()`, transições, sliders e contraste. |
| `python3 -m unittest tests/test_palette.py` | Formato e derivação das paletas, nomes das pastas. |
| `bash tests/run-cli-tests.sh` | `tests/test_cli.py` num ambiente descartável. Compara o estado antes e depois de `install` → `apply` → `uninstall`: precisa ser idêntico. |
| `bash tests/gtk-shots.sh [pasta]` | Uma captura GTK3 e GTK4 por variante no Xvfb (`/tmp/glass-shots`). Usa o widget-factory se houver, senão `tests/gtk-gallery.js`. |
| `bash tests/nested.sh tests/harness/shell.js` | Shell aninhado, headless, num monitor virtual. O próprio Shell grava as capturas; o caminho sai no fim (`capturas: …`). Procure `JS ERROR` no log. |
| `bash tests/prefs.sh` | Renderiza as preferências no Xvfb. |
| `bash tests/vm/run.sh <vm>` | Tudo acima numa VM com GNOME real: `f44` (Fedora 38, Shell 44, Wayland), `deb43` (Debian 12, Shell 43), `u42` (Ubuntu 22.04, Shell 42, Xorg). Detalhes em `tests/vm/README.md`. |

Variáveis úteis:
- `GGC_THEMES=mocha,latte` limita as variantes do `nested.sh`.
- `GGC_WITHOUT_POP=1` habilita só a glass-theme.
- `SASSC=<caminho>` escolhe o compilador. Sem `sassc`, um `pysassc` de um venv serve.
- **Nunca** defina `GGC_ON_SCREEN`: abre a janela aninhada na sessão do usuário e toma o mouse e o teclado.
- Rode um script de captura por vez.

Os harnesses ficam em `tests/harness/` (`shell.js`, `glass.js`, `corners.js`). Para uma nova captura, logue `GGC-SHOT <nome>`.

Imagens do README: rode `tests/nested.sh` (calendário) e `tests/gtk-shots.sh` (GTK4), recorte e copie em PNG para `docs/images/`. As capturas do Shell mostram o `~/Desktop` e a rede Wi-Fi de quem as gerou: recorte só a área do calendário.

---

## 5. Códigos de saída do comando

0 ok. 1 uso ou erro inesperado. 2 dependência faltando. 3 variante não instalada ou desconhecida. 4 tema não instalado. 5 desinstalado, mas algum backup não pôde ser restaurado. 6 ocupado (trava por mais de 120 s). `glass-theme --help` é a referência.

`GLASS_THEME_LOCK_TIMEOUT`, `GLASS_THEME_CMD_TIMEOUT` e `GLASS_THEME_DEBUG` existem para testes e diagnóstico. A extensão trata 6 como erro genérico.

`uninstall --force` é o modo de recuperação para manifesto corrompido. Ele reconstrói o que dá a partir de `manifest.orig.json` e da pasta de backup. O override do Flatpak volta com o mesmo conteúdo, reformatado, e podem sobrar pastas vazias em `~/.local`.

---

## 6. Trazer correções do WhiteSur

O projeto divergiu muito do upstream; a atualização é por cherry-pick manual.

```bash
git fetch upstream
git log --oneline d5782652d412137e26fb8ff55b55a5572e4c6995..upstream/master -- src/sass/gtk src/sass/gnome-shell/_widgets-42-0.scss src/sass/gnome-shell/_widgets-44-0.scss
git cherry-pick <commit>
```

Depois do cherry-pick: `SASSC=sassc bash tests/build.sh`, confira as capturas e atualize o commit de origem em `UPSTREAM.md`. O remote `upstream` aponta para o WhiteSur e não há `origin`.

---

## 7. Publicar um release

1. Atualize `version-name` em `extension/metadata.json` e o `CHANGELOG.md`.
2. Rode a seção 4 inteira, inclusive `tests/vm/run.sh` nas três VMs.
3. `git tag -a vX.Y.Z -m "Glass X.Y.Z"`.

### Passos do release (`install.sh` de um comando)

1. Suba `VERSION` e o `version` + `version-name` do `extension/metadata.json`.
2. No `CHANGELOG.md`, troque "não publicada" pela data.
3. `bash tools/i18n.sh check`.
4. Commit, `git tag vX.Y.Z`, `git push origin master vX.Y.Z`. O job de release do CI cria o release com `install.sh`, `glass.tar.gz` e `glass.tar.gz.sha256` (`bash tools/release.sh` monta os mesmos arquivos em `build/release/`).
