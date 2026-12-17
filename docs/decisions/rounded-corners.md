# Cantos arredondados nas janelas: decisão

**Decisão: aprovado, com código.** `extension/roundedCorners.js` liga e desliga pela chave `round-windows`, com o raio vindo de `corner-radius` (ao vivo). O plano B (remover a opção e recomendar a extensão "Rounded Window Corners") não foi necessário.

## Como funciona

- `RoundedMaskEffect` (`Shell.GLSLEffect`, a SDF de um retângulo arredondado da paleta, copiada) vai no **ator da superfície** (primeiro filho do `Meta.WindowActor`). O ator da janela não serve: a sombra que o Mutter desenha em janelas sem CSD ficaria dentro do efeito.
- A máscara usa `get_frame_rect()` relativo a `get_buffer_rect()` e corta **só os quatro quadrados das quinas**. Fora do quadro (a sombra que o GTK desenha no buffer) e nas bordas retas o pixel passa intacto.
- No lugar do recorte entra o pixel de sombra logo fora da quina. Sem isso, a quina quadrada do GTK3 inferior revelava o fundo sem sombra (um entalhe branco sobre as listras).
- **Geometria (HiDPI).** A forma guarda o tamanho do `get_buffer_rect()` em px do palco, o quadro relativo a ele e o raio; a extensão os converte ao espaço do FBO do efeito (abaixo). Em X11 o palco está em px físicos. No Wayland com escala 2 no modo físico do Mutter a superfície ganha uma transformação de filho, então `surface.get_size()` fica em unidades da superfície enquanto `get_frame_rect()` e `get_buffer_rect()` ficam em px do palco; `k = buffer_rect / surface.get_size()` faz a ponte. O harness confere a forma (`GGC-SHAPE`) e o que chegou ao shader (`applied`) em qualquer escala.
- **Raio.** `corner-radius` está em px lógicos (CSS/GTK) e vira px de palco pela regra do tipo de cliente. **Cliente Wayland:** vezes `k = buffer_rect.width / surface.get_size()[0]`, a escala que o Mutter aplica por child transform (2 no modo físico do 43/44 com cliente em escala 2, 1 nos demais). **Cliente X11 (Xorg ou Xwayland):** vezes `get_monitor_scale` do monitor (guarda para janela sem monitor), porque o palco é físico e o xterm não tem escala própria (é o que a moldura do Mutter também faz); no modo lógico do Mutter (`scale-monitor-framebuffer`, experimental) o palco é lógico e fica 1:1. O modo lógico e a escala fracionária não foram medidos em máquina.
- **Espaço do FBO e folga.** O shader trabalha no espaço do FBO do efeito, que é o da superfície (unidades da superfície, sem o child transform) e sai 3 unidades maior por eixo (603x373 para 600x370 no Shell 42, `get_target_size()`); as coordenadas de textura 0..1 cobrem o FBO inteiro. Área, raio e quadro passam a esse espaço dividindo por `k`. A folga é derivada da regra do Clutter (`_clutter_actor_box_enlarge_for_effects`, `clutter-actor.c`, sem mudança do 42 ao 44, citada do fonte e não relida aqui; o que a confirma é a medida): para a superfície em `[0, W]`, `x2 = ceil(W + 0,75)` e `x1 = x2 - round(W) - 3`, de modo que a origem da superfície cai a `alvo - ceil(W + 0,75)` do canto do FBO (2 em cima e à esquerda, 1 embaixo e à direita para `W` inteiro). Limite: vale com a superfície a partir de 0; uma subsuperfície Wayland fora do quadro principal estende o volume de pintura e desloca a máscara. Se o Mutter mudar a regra o erro é de no máximo uma unidade da superfície por eixo, e o check de pixel é o juiz.
- **Uniforms.** Escritos uma vez por forma nova (ou pipeline novo), não por pintura: as duas locations ficam em cache e `applied` guarda o que foi escrito; `setShape` ignora forma idêntica. O tamanho do FBO só é lido nessa pintura, porque ele só muda junto com o tamanho da superfície, que reaplica a forma. O harness prova que `applied` não é recriado com a janela parada.
- **Troca de monitor e de escala.** O raio de um cliente X11 depende da escala do monitor, e a janela não muda de tamanho ao trocar de monitor nem quando a escala muda; por isso a extensão reaplica a máscara em `window-entered-monitor` (da janela) e `monitors-changed` (de todas). Cliente Wayland já acompanha por `size-changed`. O harness testa o gancho (estraga a forma e emite o sinal); a troca real de monitor ou de escala não dá para simular no shell aninhado de um monitor só, e fica suposta.
- **Check de pixel.** O harness captura a quina (`Shell.Screenshot`, `GdkPixbuf`) sobre fundo magenta e mede, ao longo da diagonal, onde a janela passa a ser opaca (cor do miolo, tolerância de 24 por canal). O esperado é `corner-radius x escala do monitor x (1 - 1/sqrt2)` px físicos da captura, tolerância de 1,5 px (3,51 px com raio 12 e escala 1; não lê nenhum uniform). Só nas quinas sem os botões do macOS nem a barra de rolagem do xterm: sem CSD/xterm em cima-direita e embaixo-direita, GTK3 embaixo-esquerda e embaixo-direita (raios 12 e 24). Matriz da rodada 3 (px físicos, medido contra esperado): u42 (Xorg), f44 e deb43 a 1x, 3,50 contra 3,51 (raio 12) e 6,50 contra 7,03 (raio 24); f44 a escala 2, 6,50-7,50 contra 7,03 (raio 12) e 13,50-14,50 contra 14,06 (raio 24). Pior desvio, 0,56 px. Provado que falha: com o raio do shader pela metade (o `GGC-SHAPE` continua dizendo 12) o harness reprova.
- **Maximização.** Qualquer estado maximizado (horizontal, vertical ou os dois, o que inclui meia tela ladrilhada) e tela cheia removem o efeito (`notify::maximized-*`, `notify::fullscreen`); `size-changed` e o tamanho da superfície reaplicam. `corner-radius=0` também remove o efeito. Só `NORMAL`, `DIALOG` e `MODAL_DIALOG`.
- O shader trata coordenadas fora de [0,1] explicitamente: a amostra da sombra só é lida dentro da textura, fora dela vira transparente.
- Conecta `window-created` (mais `map` do gerenciador, caso a superfície ainda não exista) e varre `global.get_window_actors()`.

## Desempenho (shell aninhado do host, Shell 42.9, 10 janelas)

Tempo de 60 quadros da animação da visão geral (abre e fecha 4 vezes e soma os 60 primeiros intervalos entre quadros), 3 medidas alternadas de cada lado, `tests/harness/corners.js`:

| | medidas (ms) | mediana |
|---|---|---|
| antes (sem máscara, `round-windows=false`) | 956, 973, 964 | **964** |
| depois (com máscara em 10 janelas) | 972, 984, 984 | **984** |

Razão 1,021 (+2,1%; limite de reprovação: 1,20). Uma rodada anterior, com a mesma versão da máscara, deu 986 ms sem (965, 987, 986) e 973 ms com (984, 973, 973), razão 0,987: a diferença está no ruído. Quadros acima de 20 ms por rodada: sem 7, 5 e 6, com 6, 8 e 5; os números por rodada estão em `task-6-shots/harness-log.txt`. A mediana do tempo de CPU da pintura (de `before-paint` a `after-paint`) foi 2,80 ms sem e 2,70 ms com a máscara.

Ressalva: o nested é limitado pelo vsync (cerca de 16 ms por quadro), então o teste mostra que a cadência não cai, e não o custo de GPU.

Medida curta do N5 (uniforms escritos só quando a forma muda, em vez de a cada pintura), mediana de 3 de cada lado no mesmo shell aninhado, o host com outros shells aninhados rodando em paralelo:

| | visão geral, sem / com máscara (ms) | razão | janela animada, sem / com (ms) | razão |
|---|---|---|---|---|
| antes do N5 | 953 / 958 | 1,006 | 1000 / 1002 | 1,002 |
| depois do N5 | 1030 / 957 | 0,929 | 999 / 1000 | 1,001 |

A diferença está no ruído (o "sem" da visão geral oscilou com a carga do host); o vsync limita a medida, então ela mostra que o N5 não piora a cadência, e não o ganho de CPU por pintura.

### Custos de GPU (dois, documentados)

1. **Perda de culling.** Um efeito no ator da superfície impede o Clutter de descartar o que fica atrás de uma janela mascarada: as janelas por baixo voltam a ser pintadas por inteiro, mesmo cobertas.
2. **Um FBO por janela mascarada.** O efeito pinta a superfície num framebuffer fora da tela e o refaz a cada redesenho da janela; o custo cresce com a área e com a taxa de redesenho.

Medida com uma janela que redesenha o tempo todo (galeria GTK3 com `animate`: barra de progresso e `queue_draw` a cada quadro), 3 medidas alternadas de cada lado, tempo dos 60 primeiros intervalos entre pinturas, no shell aninhado do host (sem GPU dedicada, vsync de 60 Hz):

| | medidas (ms) | mediana | CPU de pintura (mediana) |
|---|---|---|---|
| sem máscara | 1000, 1001, 1014 | **1001** | 2,31 ms |
| com máscara | 1001, 1000, 1000 | **1000** | 2,11 ms |

Razão 0,999; o limite do harness é 1,2. O vsync mascara a diferença: o dado diz que a cadência se mantém com uma janela em redesenho contínuo, não que o custo de GPU é zero. Numa GPU fraca, com janelas grandes ou muitas janelas animadas, o custo pode aparecer; só uma medida em hardware real (contadores de GPU) fecha isso.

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
- **Tiling:** janelas lado a lado do Pop Shell continuam arredondadas, exceto as que o Mutter marca como maximizadas na vertical ou na horizontal (meia tela), que ficam sem máscara. Não foi medido o recorte de uma janela ladrilhada com a borda de foco ligada além do que está nas capturas.

## VMs (sessão real Wayland, Xwayland)

`tests/vm/run.sh` ganhou a sessão `corners` (instala o `xterm` na VM descartável, usa os widget-factory reais). Resultado, tudo PASS (build, palette, cli, gtk-shots, prefs, shell, glass, corners; `GGC-CHECK ok`, zero `JS ERROR` da glass-theme):

- Fedora 38 / GNOME 44 (`f44`), commit `45a2811f`; a sessão `corners` rodou de novo em `04fc71ad`. Capturas: `task-6-shots/vm-f44/`.
- Debian 12 / GNOME 43 (`deb43`), idem. Capturas: `task-6-shots/vm-deb43/`.

Nas VMs o X11 é sempre **cliente do Xwayland dentro de uma sessão Wayland**. Uma sessão Xorg de verdade (palco em px físicos, `Meta.is_wayland_compositor()` falso) foi medida na VM `u42` (Shell 42), e o Wayland com escala 2 na VM f44 a escala 2: ver a matriz do check de pixel acima. O Xorg a 2x não foi medido.

O xterm X11 real (moldura do Mutter) fica com as quinas de baixo redondas nas duas versões (`vm-*/crop-cmp-x11.png`, esquerda sem e direita com a máscara). Nas VMs o FPS é só informativo (llvmpipe), sem critério. Os widget-factory nas VMs abrem maiores que a tela de 1344x756, então os cantos de baixo deles ficam fora da captura; os cantos GTK foram avaliados no host.

## O que o host não cobre

O Xwayland do shell aninhado isolado não atende clientes X11: sem `systemd` no barramento isolado o Shell falha em "iniciar os serviços X11" e o cliente fica preso no `connect()`. Um dublê de `org.freedesktop.systemd1` resolve esse passo, mas o Xwayland continuou sem aceitar conexões, e deixei de lado. No host a janela sem CSD é a galeria GTK3 sem decoração (`gtk-gallery.js 3.0 square`); o X11 de verdade (xterm) roda nas VMs, como cliente do Xwayland numa sessão Wayland; a sessão Xorg é a `u42`.

## Se um dia reprovar

Remover `roundedCorners.js` e a chamada em `extension.js`, e trocar o switch das preferências por um aviso recomendando "Rounded Window Corners" (suporta GNOME 40 a 44). Corrigir a spec (`docs/specs/`).
