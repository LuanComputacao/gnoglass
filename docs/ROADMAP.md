# Roadmap

Funcionalidades planejadas e ainda não implementadas. Cada uma tem a sua especificação em `docs/roadmap/`.

**Como um item anda:**

1. **proposto:** a especificação está em `docs/roadmap/`.
2. **aprovado:** o desenho foi aprovado por quem mantém o projeto e virou `docs/specs/AAAA-MM-DD-<tema>-design.md`.
3. **em andamento:** existe um plano em `docs/plans/`.
4. **entregue:** a versão foi publicada.

Ao entregar, atualize o status aqui, o `CHANGELOG.md` e a especificação, que fica como registro.

| # | Funcionalidade | Status | Versão | Especificação |
|---|---|---|---|---|
| 1 | Avisar quando sair versão nova: a extensão checa o GitHub uma vez por dia e notifica, e o clique abre o app, que atualiza. O botão **Atualizar o GnoGlass** e o `install.sh --update` já saíram na 0.2.0 | proposto (direção aprovada em 2026-12-18) | 0.3.0 | [roadmap/atualizacao-pelo-gnoglass.md](roadmap/atualizacao-pelo-gnoglass.md) |
| 2 | O GnoGlass nas extensões do Pop!_OS (COSMIC Dock, grade de apps do Pop Cosmic, Pop Shell, COSMIC Workspaces) | proposto | depois da 0.3.0 | [roadmap/extensoes-do-pop.md](roadmap/extensoes-do-pop.md) |

## Decisões em aberto

- **Item 1:** o que o clique em **Atualizar** na notificação faz. O recomendado é abrir o app e atualizar lá, com progresso. A alternativa é atualizar em segundo plano e mandar uma segunda notificação.
- **Item 1 (revisão de 2026-12-18):** a especificação passou a reaproveitar o `install.sh --update` da 0.2.0 (sem `gnoglass update` no CLI) e o botão que já existe no app (sem item de menu **Procurar atualização**). Falta quem mantém o projeto aprovar.
- **Item 2:**
  - P1 (dock translúcida) começa por confirmar, com captura, que o estilo em linha da COSMIC Dock esconde o vidro;
  - P4 (gravar a cor da borda do Pop Shell) só entra com opt-in.
