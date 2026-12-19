# GnoGlass — guia para agentes de IA

O GnoGlass é um tema de sistema para o GNOME Shell 42–44. Ele é um fork do WhiteSur com as paletas macOS e Catppuccin, e tem quatro partes:

- o comando `gnoglass` (`bin/`, em Python), que instala e aplica as variantes com backup e restauração;
- a extensão `gnoglass@luancomputacao` (`extension/`), com o vidro, os cantos e o relógio;
- o app GTK4/libadwaita **GnoGlass** (`app/`, em GJS), que é o painel de configurações;
- o instalador de um comando (`install.sh`).

Os textos de fonte ficam em inglês, com gettext no domínio `gnoglass` e tradução pt_BR em `po/`.

## Roadmap — leia antes de propor ou implementar funcionalidade nova

As próximas funcionalidades estão em **[docs/ROADMAP.md](docs/ROADMAP.md)**, cada uma com a sua especificação em `docs/roadmap/`:

1. [Atualizar o GnoGlass por dentro dele mesmo](docs/roadmap/atualizacao-pelo-gnoglass.md): checagem diária e notificação que leva ao app (0.3.0); o botão de atualizar do app já saiu na 0.2.0.
2. [O GnoGlass nas extensões do Pop!_OS](docs/roadmap/extensoes-do-pop.md): COSMIC Dock, Pop Cosmic, Pop Shell e COSMIC Workspaces. O arquivo também explica o que cada uma dessas extensões muda no GNOME.

Para mexer num item do roadmap:

- leia a especificação dele inteira;
- leve as "decisões em aberto" a quem mantém o projeto antes de codar;
- o desenho aprovado vira `docs/specs/AAAA-MM-DD-<tema>-design.md` e o plano vira `docs/plans/`;
- ao entregar, atualize o status em `docs/ROADMAP.md` e o `CHANGELOG.md`.

Uma ideia que não está no roadmap entra primeiro nele, como "proposto".

## Onde está cada coisa

- `docs/MAINTENANCE.md`: mapa do repositório (§1), regras (§3), **como testar** (§4), códigos de saída do CLI (§5), trazer correções do WhiteSur (§6) e publicar um release (§7).
- `docs/specs/`: os desenhos aprovados. `2026-12-17-gnoglass-theme-design.md` é o tema e a extensão; `2026-12-17-gnoglass-app-design.md` é o app e o instalador.
- `docs/plans/`: planos de implementação. `docs/decisions/`: decisões registradas.
- `src/` e `other/` vêm do WhiteSur (ver `UPSTREAM.md`). `dist/` é gerado pelo build.

## Restrições que valem sempre

- GNOME Shell 42, 43 e 44, com `imports` legados (sem módulos ESM do 45+).
- App: só a API da libadwaita 1.1 e do GTK 4.6. Proibidos: `Adw.MessageDialog`, `AboutWindow`, `Banner`, `SwitchRow`, `SpinRow`, `NavigationView`, `ToolbarView`, `AlertDialog` e o `button-clicked` do `Adw.Toast`.
- `install.sh`: POSIX sh (passa no `dash -n`), toda a lógica em funções e `main "$@"` na última linha; mexe só em pastas que são do GnoGlass.
- Textos visíveis com `_()`; `bash tools/i18n.sh check` precisa passar (o `.pot` em dia e o `pt_BR.po` sem string faltando nem fuzzy).
- Testes isolados:
  - HOME, XDG e dconf próprios, dentro de `dbus-run-session`;
  - nunca tocar no dconf, no `~/.themes` nem nas extensões de quem roda os testes;
  - GTK só sob `xvfb-run`; o Shell de teste é o `tests/nested.sh`, que roda headless;
  - nada de janelas de teste na tela de quem está trabalhando.
- Nenhum dado pessoal (e-mail, nome de máquina ou de rede) em arquivos versionados.
