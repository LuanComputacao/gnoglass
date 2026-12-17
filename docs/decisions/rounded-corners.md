# Cantos arredondados nas janelas: decisão

**Decisão: aprovado, com código.** `extension/roundedCorners.js` liga e desliga pela chave `round-windows`, com o raio vindo de `corner-radius` (ao vivo). O plano B (remover a opção e recomendar a extensão "Rounded Window Corners") não foi necessário.

## Como funciona

- `RoundedMaskEffect` (`Shell.GLSLEffect`, a SDF de um retângulo arredondado da paleta, copiada) vai no **ator da superfície** (primeiro filho do `Meta.WindowActor`). O ator da janela não serve: a sombra que o Mutter desenha em janelas sem CSD ficaria dentro do efeito.
- A máscara usa `get_frame_rect()` relativo a `get_buffer_rect()` e corta **só os quatro quadrados das quinas**. Fora do quadro (a sombra que o GTK desenha no buffer) e nas bordas retas o pixel passa intacto.
- No lugar do recorte entra o pixel de sombra logo fora da quina. Sem isso, a quina quadrada do GTK3 inferior revelava o fundo sem sombra (um entalhe branco sobre as listras).
- Janelas maximizadas e em tela cheia perdem o efeito (`notify::maximized-*`, `notify::fullscreen`); `size-changed` e o tamanho da superfície reaplicam. Só `NORMAL`, `DIALOG` e `MODAL_DIALOG`.
- Conecta `window-created` (mais `map` do gerenciador, caso a superfície ainda não exista) e varre `global.get_window_actors()`.

## Desempenho (shell aninhado do host, Shell 42.9, 10 janelas)

Tempo de 60 quadros da animação da visão geral (abre e fecha 4 vezes e soma os 60 primeiros intervalos entre quadros), 3 medidas alternadas de cada lado, `tests/harness/corners.js`:

| | medidas (ms) | mediana |
|---|---|---|
| antes (sem máscara, `round-windows=false`) | 956, 973, 964 | **964** |
| depois (com máscara em 10 janelas) | 972, 984, 984 | **984** |

Razão 1,021 (+2,1%; limite de reprovação: 1,20). Uma rodada anterior, com a mesma versão da máscara, deu 986 ms sem (965, 987, 986) e 973 ms com (984, 973, 973), razão 0,987: a diferença está no ruído. Quadros acima de 20 ms por rodada: sem 7, 5 e 6, com 6, 8 e 5; os números por rodada estão em `task-6-shots/harness-log.txt`. A mediana do tempo de CPU da pintura (de `before-paint` a `after-paint`) foi 2,80 ms sem e 2,70 ms com a máscara.

Ressalva: o nested é limitado pelo vsync (cerca de 16 ms por quadro), então o teste mostra que a cadência não cai, e não o custo de GPU. O custo extra esperado é um buffer fora da tela por janela visível, na resolução dela. Isso não foi medido em GPU.

## Critérios

| Critério | Resultado | Captura (`task-6-shots/`) |
|---|---|---|
| Sem canto quadrado nem halo, GTK3 (CSD) | OK: os cantos de baixo, quadrados no GTK3, ficam redondos; os de cima já eram redondos do tema | `crop-cmp-gtk3.png` (esquerda sem, direita com) |
| Idem, GTK4 | OK: sem diferença visível (o CSD do GTK4 já é redondo), sem artefato | `crop-cmp-gtk4.png` |
| Idem, janela sem CSD | OK: quinas quadradas ficam redondas e suavizadas, sem halo | host: galeria GTK3 sem decoração, `crop-cmp-x11.png`; VM f44: xterm X11 real com moldura do Mutter, `vm-f44/crop-cmp-x11.png` (embaixo quadrado sem a máscara, redondo com ela; a sombra do Mutter continua) |
| Sombra do GTK visível | OK: a diferença entre com e sem máscara fica só dentro de ~13 px das quinas (componentes conexos da diferença); no resto da sombra, zero | `on-gtk3.png`, `off-gtk3.png` e o `crop-cmp-gtk3.png` |
| Maximizada sem máscara | OK: o efeito sai (checado no harness) e a captura mostra a janela de ponta a ponta | `maximized.png`; volta em `unmaximized.png` |
| Tela cheia sem máscara | OK (efeito removido, checado no harness) | `fullscreen.png` |
| Sem `JS ERROR` | OK para a glass-theme. O único `JS ERROR` é `this._app.appInfo is null`, do menu de aplicativo do Shell para janelas do gjs sem `.desktop`, que existe sem a nossa extensão | `nested-run.log` |
| Fluidez com 10 janelas | OK, tabela acima | `harness-log.txt` |
| Raio ao vivo | OK (24 px) | `r24.png`, `crop-r24.png` |
| Redimensionar | OK, a máscara acompanha | `resized.png` |
| Vidro (Task 10) | Sem artefato visível com o menu do sistema aberto ao lado de uma janela mascarada; o desfoque do clone exatamente sobre um canto mascarado não foi isolado numa captura (suposto: o clone pinta o ator com o efeito, como pinta qualquer descendente do `uiGroup`) | `under-glass-menu.png` |

## Interações

- **Pop Shell:** a borda de foco (`hint-color-rgba`) é um ator separado, que a máscara não corta. Ela sobra com o raio dela (padrão 5) e deixa uma cunha de fundo de 2 a 3 px entre ela e o arco de 12 px. Mudar `active-hint-border-radius` com a janela já aberta não alterou a borda na captura (`crop-pop-hint-r5.png` e `crop-pop-hint-r14.png` iguais); não investiguei se vale só para janelas novas. Fica como limite conhecido.
- **Tiling:** janelas lado a lado do Pop Shell continuam arredondadas (só maximizada e tela cheia desligam). Não foi medido o recorte de uma janela ladrilhada com a borda de foco ligada além do que está nas capturas.

## VMs (sessão real Wayland, Xwayland)

`tests/vm/run.sh` ganhou a sessão `corners` (instala o `xterm` na VM descartável, usa os widget-factory reais). Resultado, tudo PASS (build, palette, cli, gtk-shots, prefs, shell, glass, corners; `GGC-CHECK ok`, zero `JS ERROR` da glass-theme):

- Fedora 38 / GNOME 44 (`f44`), commit `45a2811f`; a sessão `corners` rodou de novo em `04fc71ad`. Capturas: `task-6-shots/vm-f44/`.
- Debian 12 / GNOME 43 (`deb43`), idem. Capturas: `task-6-shots/vm-deb43/`.

O xterm X11 real (moldura do Mutter) fica com as quinas de baixo redondas nas duas versões (`vm-*/crop-cmp-x11.png`, esquerda sem e direita com a máscara). Nas VMs o FPS é só informativo (llvmpipe), sem critério. Os widget-factory nas VMs abrem maiores que a tela de 1344x756, então os cantos de baixo deles ficam fora da captura; os cantos GTK foram avaliados no host.

## O que o host não cobre

O Xwayland do shell aninhado isolado não atende clientes X11: sem `systemd` no barramento isolado o Shell falha em "iniciar os serviços X11" e o cliente fica preso no `connect()`. Um dublê de `org.freedesktop.systemd1` resolve esse passo, mas o Xwayland continuou sem aceitar conexões, e deixei de lado. No host a janela sem CSD é a galeria GTK3 sem decoração (`gtk-gallery.js 3.0 square`); o X11 de verdade (xterm) roda nas VMs, sessão real Wayland com Xwayland.

## Se um dia reprovar

Remover `roundedCorners.js` e a chamada em `extension.js`, e trocar o switch das preferências por um aviso recomendando "Rounded Window Corners" (suporta GNOME 40 a 44). Corrigir a spec (`docs/specs/`).
