# VMs descartáveis para os testes do gnoglass

Três VMs QEMU/KVM com GNOME real (login automático), para o que o host não cobre: widget-factory reais,
`sassc` real, o Shell 43/44 (Wayland) e o Shell 42 em sessão Xorg (o Mutter como compositor X11, como no host do usuário).

| VM | Sistema | GNOME | ssh (127.0.0.1) | VNC (127.0.0.1) |
|---|---|---|---|---|
| `f44` | Fedora 38 Cloud (EOL: repositórios no archive) | 44 | 2244 | :44 (5944) |
| `deb43` | Debian 12 genericcloud | 43 | 2243 | :43 (5943) |
| `u42` | Ubuntu 22.04 cloud (jammy), sessão **Xorg** (`WaylandEnable=false`) | 42.9 | 2242 | :42 (5942) |

Tudo mora em `/media/luancomputacao/workspace/gnoglass-vm/` (`GNOGLASS_VM_ROOT` muda). Nada usa `/tmp`; antes de cada
download ou imagem os scripts abortam se sobrariam menos de 4 GB livres. Nada escuta fora de localhost.

## Criar (uma vez por VM, ~10 min)

    bash tests/vm/setup.sh f44        # ou deb43, u42

Baixa a imagem oficial e confere o checksum, gera uma chave ssh nova (`id_gnoglass`), provisiona pelo cloud-init
(usuário `gnoglass`, pacotes mínimos, GDM com login automático Wayland, sem bloqueio de tela) e deixa
`<vm>-base.qcow2`. A imagem original fica em `dl-<vm>/`.

## Rodar

    bash tests/vm/run.sh f44 [pasta-do-repo]      # padrão: este repo

Cada execução usa um overlay novo (apagado no fim). Copia o repo (sem `.git`, `dist`, `build`) e roda, como `gnoglass`:
`tests/build.sh` (sassc real), `test_palette.py`, `tests/run-cli-tests.sh`, `tests/gtk-shots.sh` (widget-factory
reais) e `tests/prefs.sh`. Depois, na sessão real, uma vez para `tests/harness/shell.js`, outra para
`tests/harness/glass.js` (Task 10) e outra para `tests/harness/corners.js` (Task 6; a VM ganha um `xterm` para a janela X11 sem CSD): `gnoglass install` + `apply macos-dark`, harness anexado à
extensão, `systemctl stop gdm` + espera + `start` (um `restart` seco corre contra o fim da sessão e o login automático falha) e uma captura (`screendump` via QMP) a cada
`GGC-SHOT`. Resultado em `gnoglass-vm/runs/<vm>-<data-hora>/` (`summary.txt`, `logs/`, `shots/shell/`, `shots/glass/`, `gtk-shots/`, `prefs/`).

O `u42` confere o tipo de sessão (`XDG_SESSION_TYPE=x11` do gnome-shell no boot e `Meta.is_wayland_compositor()` falso, registrado
em `GGC-INFO sessao:` no log de cada harness); a VM em Wayland aceita só `true`, e a sessão do tipo errado reprova. No Xorg o Shell
nasce em 640x480 e muda de modo depois: o harness só começa quando o palco chega a 1000 px de largura.

Variáveis: `GGC_THEMES=latte,macos-dark` limita o harness; `SESSIONS=glass` roda só um harness (`shell`, `glass`, `corners`); `SKIP_TESTS=1` pula as
etapas a-f (só as sessões); `SESSION_TIMEOUT=300` (s, conta a partir da primeira linha
do harness).

Os harnesses são ajustados só na cópia da VM (`session-prep.sh [shell|glass]`): sem o ambiente isolado do
`nested.sh`, sem os schemas do dock do Pop, sem a visão geral de abertura do GNOME 44, com 0,5 s de pausa após cada
`GGC-SHOT` (o screendump chega depois), com a medição de FPS só informativa (`GGC_FPS_INFO`: llvmpipe) e com as
animações do Shell reabilitadas (na VM algo as inibe, `enable_animations` fica false).

Ajustes só do ambiente da VM: `GDK_BACKEND=x11` no `gtk-shots.sh` (com a sessão Wayland de pé o GTK abriria as
janelas nela e o Xvfb sairia preto; o runner reprova capturas pretas) e kernel genérico no Debian (o kernel cloud
não tem DRM, e sem `/dev/dri` o Shell não sobe).

## Ponta a ponta do comando do README

    bash tests/vm/app-e2e.sh f44      # ou deb43, u42 (precisa de dist/ compilado)

Monta o release local (`tools/release.sh --no-build`), sobe a VM com overlay novo, serve `build/release/` na própria VM
(`python3 -m http.server` em 127.0.0.1:8765) e roda o one-liner do README com a URL trocada (`GNOGLASS_RELEASE_URL`).
Antes, põe o modo do sistema (`u42`: escuro; `deb43`/`f44`: claro). Checagens, uma linha PASS/FAIL cada em
`gnoglass-vm/runs/app-<vm>-<data-hora>/summary.txt`:

- `install-rc`, `auto-variant` (`macos-dark` no u42, `macos-light` nos outros), `desktop`;
- `ext-enabled`: depois de reiniciar a sessão pelo gdm, a extensão está ENABLED (`'state': <1.0>`);
- `app-running`, `app-no-js-error`: o app abre com `gio launch` (captura em `shots/app-panel.png`);
- só no `u42` (X11): `restart-keeps-windows`, `restart-ext-enabled`: o `Restart()` D-Bus da extensão reinicia o Shell e o
  `xterm` aberto continua lá;
- `uninstall-restores-gtk`, `uninstall-removes-app`: `gnoglass uninstall` + `install.sh --remove`.

Nada é instalado na VM para passar: sem `gjs`, `gir1.2-adw-1`/`libadwaita`, `wget` ou `curl`, o one-liner falha e isso é
o achado. O `xterm` e o `xdotool` do `u42` vêm do provisionamento (são só do teste).

## Espiar e depurar

    bash tests/vm/vm.sh f44 up | ssh | shot <arquivo.png> | down    # overlay de depuração
    vncviewer 127.0.0.1:5944            # só enquanto uma execução está de pé

## Apagar

    rm gnoglass-vm/<vm>-base.qcow2 gnoglass-vm/dl-<vm>/*     # uma VM
    rm -r gnoglass-vm                                      # tudo
