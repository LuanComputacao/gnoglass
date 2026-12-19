# Roadmap 1 — Atualizar o GnoGlass por dentro dele mesmo

**Status:** proposto. A direção foi aprovada em 2026-12-18 (notificação + app); falta aprovar o desenho final. Parte já saiu na 0.2.0 (ver §1).
**Para:** 0.3.0.
**Partes:** CLI, extensão, app e preferências. O `install.sh` não muda.

## 1. Objetivo

**O que a 0.2.0 já entregou:**

- `install.sh --update`: baixa o release mais recente, confere o `sha256`, nunca volta de versão (compara com `sort -V`) e roda o `install.sh` do release novo com `GNOGLASS_NO_LAUNCH=1`. Testes 14, 14b e 14c de `tests/test_install.sh`.
- No app, a linha **Atualizar o GnoGlass** (grupo Sistema, `button-update`), que roda esse `--update` com a interface travada (`_busy`). O erro vai para o toast com **Detalhes**; no fim, um toast diz "GnoGlass atualizado para X. Reabra esta janela para ver as novidades." ou "O GnoGlass X já é a versão mais recente.". Cenários `panel-ok` (o clique chama o `--update`) e `update-fail` de `tests/app/run.sh`.

**O que falta:** ninguém fica sabendo que saiu versão nova. A pessoa precisa abrir o app e clicar em **Atualizar** às cegas, e o clique baixa o pacote inteiro (~1,4 MB) só para descobrir que não há nada novo.

A meta é avisar quando houver versão nova e atualizar com um clique, com o mesmo nível de confiança do comando do README:

- HTTPS até o github.com;
- `sha256` conferido antes de qualquer escrita;
- a guarda de pasta alheia e o rollback do `install.sh`.

## 2. Decisões

| Ponto | Decisão |
|---|---|
| Onde aparece | **Notificação do GNOME + app.** A extensão confere uma vez por dia e mostra uma notificação "GnoGlass X.Y.Z disponível" com o botão **Atualizar**. O app e as preferências ganham a opção de procurar atualização na hora. *(aprovado em 2026-12-18)* |
| O que o clique em **Atualizar** faz | **Em aberto. Recomendado:** abre o app GnoGlass, que atualiza mostrando o progresso e, no fim, oferece reiniciar o Shell (X11) ou sair da sessão (Wayland). A alternativa é atualizar em segundo plano e mandar uma segunda notificação. |
| Checagem automática | Ligada por padrão, com um interruptor para desligar (§6). Uma vez a cada 24 h; a primeira, 5 min depois do login, para não pesar no início da sessão. |
| Quem fala com a rede | A checagem fica no CLI (Python, `urllib`); o download continua no `install.sh --update` (`wget`/`curl`), que já existe. A extensão e o app só chamam os dois. Assim, ninguém usa Soup, que muda de API entre o GNOME 42 (Soup 2.4) e o 43/44 (Soup 3). |
| Como descobre a versão nova | Pelo redirecionamento de `https://github.com/LuanComputacao/gnoglass/releases/latest`, que responde `302` para `…/releases/tag/vX.Y.Z` (conferido em 2026-12-18). Não usa a API do GitHub, então não há JSON nem limite de requisições. |
| Como instala | Pelo `install.sh --update` que saiu na 0.2.0: ele baixa o release e roda o `install.sh` do **release novo**, com `GNOGLASS_NO_LAUNCH=1`. É o mesmo caminho do comando do README; nada de lógica de instalação duplicada nem comando `update` novo no CLI. |

## 3. Fluxo de quem usa

1. Login. Cinco minutos depois, a extensão roda `gnoglass check-update --json` em segundo plano. Sem internet, nada acontece.
2. Existe versão nova que ainda não foi avisada: aparece a notificação "GnoGlass 0.3.0 disponível", com o texto "Você está na 0.2.0" e o botão **Atualizar**. Cada versão é avisada uma vez só.
3. **Atualizar** abre o app GnoGlass, que mostra "Atualizando o GnoGlass…" com um spinner e trava a interface. Para isso o app roda o mesmo `install.sh --update` do botão que já existe.
4. **Deu certo:**
   - o app mostra "GnoGlass atualizado para 0.3.0";
   - aparece o aviso **Reabrir o GnoGlass**, porque o app aberto ainda é o código antigo;
   - aparece o aviso que já existe de reiniciar o Shell (X11) ou sair da sessão (Wayland), porque a extensão no disco é mais nova que a que está rodando.
5. **Deu errado:** o erro aparece no toast com **Detalhes**, como os outros erros do app. A instalação anterior continua intacta, porque o `install.sh` só troca o payload depois de baixar e conferir tudo, e desfaz a troca se ela falhar.
6. **No app, a qualquer momento:** o botão **Atualizar** da linha "Atualizar o GnoGlass" primeiro roda `check-update`. Sem versão nova, responde na hora com o toast "O GnoGlass está atualizado (0.3.0)", sem baixar nada; com versão nova, segue para o `install.sh --update`. Quando o app abre, a linha mostra "0.3.0 disponível" se a checagem achar versão nova.

## 4. Componentes

### 4.1 CLI (`bin/gnoglass`)

**`check-update [--json]`:**

- Faz um GET em `releases/latest` **sem seguir o redirecionamento**, lê o `Location` e tira a versão de `/releases/tag/v<versão>`.
- Detalhes da requisição:
  - timeout de 10 s;
  - `User-Agent: gnoglass/<versão instalada>`;
  - nenhum outro dado é enviado.
  - Só para testes: `GNOGLASS_LATEST_URL` troca a URL.
- Compara com a versão instalada (`installed_version` do manifesto; na falta dela, o `VERSION` do payload). A comparação é numérica, por partes (`0.10.0` > `0.9.0`). Pré-releases não entram, porque `releases/latest` já os ignora.
- A saída com `--json` é `{"current": "0.2.0", "latest": "0.3.0", "available": true}`. Sem `--json`, sai uma frase traduzida.
- Falha de rede, `Location` ausente ou versão ilegível: sai com o **código 7 (rede ou release indisponível)**, novo na tabela de `docs/MAINTENANCE.md` §5, com o motivo no stderr.

**Sem comando `update`:** a instalação é o `install.sh --update` da 0.2.0, que já baixa para uma pasta própria do cache, confere o hash, respeita a guarda de pasta alheia, troca o payload de forma atômica e roda o `install.sh` do release novo. Um `gnoglass update` só repetiria isso.

### 4.2 Extensão

**Chaves GSettings novas:**

- `check-updates` (`b`, padrão `true`);
- `update-notified` (`s`, padrão `''`): a última versão avisada.

**Checagem:**

- Primeira checagem 300 s depois do `enable()`, depois a cada 24 h (`GLib.timeout_add_seconds`).
- Roda `<payload>/bin/gnoglass check-update --json` com `Gio.Subprocess` assíncrono e um `Gio.Cancellable`. Nunca bloqueia o Shell.
- Falhas vão só para o log, sem aviso.
- Sem payload (a extensão foi instalada à mão, a partir do clone), não checa.

**Notificação** (API `MessageTray` do GNOME 42–44):

- source "GnoGlass", com o ícone `io.github.luancomputacao.GnoGlass`;
- título "GnoGlass %s disponível" e texto "Você está na %s";
- uma ação, **Atualizar**, que abre o app com o argumento `--update` (o mesmo comando do `Exec` do `.desktop`);
- depois de mostrar, grava `update-notified`.

**D-Bus:** `CheckUpdate()` na interface `io.github.luancomputacao.GnoGlass`, ao lado do `Restart()`. Dispara a checagem na hora, ignorando o `update-notified`. Serve aos testes e a quem quiser.

**`disable()`:** cancela o timer, o subprocesso e a source da notificação.

**Strings:** todas com `_()`, traduzidas no `po/pt_BR.po`.

### 4.3 App

**Argumento `--update`:** ao abrir com ele, o app começa a atualização direto, sem confirmar de novo (o clique na notificação já foi a confirmação). Com o app já aberto, a instância que está rodando recebe o pedido e faz o mesmo.

**Botão Atualizar (já existe):** passa a rodar `check-update --json` antes do `install.sh --update` e responde como no §3, passo 6. Não ganha item de menu separado: seria um segundo lugar fazendo a mesma coisa. Continua com `_busy` e com os erros no toast com **Detalhes**; o spinner fica no lugar da página.

**Reabrir:**

- hoje, depois de atualizar, só um toast pede para reabrir a janela;
- passa a ser um aviso **Reabrir o GnoGlass**, com botão: o app guarda a versão com que abriu e, se o `VERSION` no disco ficar diferente, mostra o aviso;
- o botão abre o app novo e fecha o antigo.

**Correção necessária no aviso `update` que já existe:** hoje ele aparece quando a versão instalada é só **diferente** do `VERSION` do payload (`status.version !== appVersion`, em `app/state.js`). Se a instalada for mais nova (instalada de um clone à frente do release, por exemplo), o aviso oferece instalar a versão mais velha. Isso é um downgrade. O aviso passa a aparecer só quando o payload for **mais novo** que a versão instalada.

**Configuração:** um grupo "Atualizações" com o interruptor **Procurar atualizações automaticamente** (`check-updates`).

### 4.4 Preferências da extensão (`prefs.js`)

O mesmo interruptor `check-updates`, ao lado do botão "Open GnoGlass" que já existe.

### 4.5 `install.sh`

Nenhuma mudança. O `--update` (0.2.0), a guarda de pasta alheia, o `sha256` e o rollback já cobrem a atualização.

## 5. Erros e casos-limite

| Caso | Comportamento |
|---|---|
| Sem internet ou GitHub fora do ar | Na checagem em segundo plano, silêncio (só log). No app, um toast com o motivo. Código 7. |
| Proxy corporativo | O `urllib` só respeita `https_proxy` do ambiente, não o proxy configurado no GNOME. Fica documentado como limitação. |
| A atualização falha no meio | O `install.sh` não toca no payload antes de conferir o hash e desfaz a troca se o segundo `mv` falhar. O app mostra o erro, e a versão anterior continua funcionando. |
| Duas atualizações ao mesmo tempo | A trava do CLI (código 6) e o `_busy` do app impedem. |
| Wayland | O código novo da extensão só roda depois de sair da sessão. O app mostra o aviso de sair da sessão, que já existe. |
| `releases/latest` muda de formato | O `check-update` sai com código 7 e o motivo. A alternativa documentada é a API (`api.github.com/repos/…/releases/latest`, campo `tag_name`). |
| Versão instalada mais nova que o release (clone de desenvolvimento) | `available: false`. Nunca oferece downgrade. |

## 6. Privacidade

- Uma requisição por dia para o github.com, só com o IP e `User-Agent: gnoglass/<versão>`. Nenhum identificador nem dado do sistema.
- Dá para desligar no app, nas preferências ou com `gsettings set org.gnome.shell.extensions.gnoglass check-updates false`.
- O README ganha um parágrafo dizendo isso.

## 7. Testes

| # | Onde | O que prova |
|---|---|---|
| 1 | `tests/test_cli.py` | Com um servidor HTTP em 127.0.0.1 (`GNOGLASS_LATEST_URL`) respondendo `302` para `…/tag/v9.9.9`:<br>• `check-update --json` dá `available: true`;<br>• com a mesma versão, dá `available: false`;<br>• com uma versão mais velha, dá `false`;<br>• `0.10.0` > `0.9.0`;<br>• sem servidor, código 7. |
| 2 | `tests/test_install.sh` | Já coberto na 0.2.0 pelos casos 14, 14b e 14c (`--update` instala o release novo, hash errado não muda nada, nunca volta de versão). Nada novo. |
| 3 | `tests/nested.sh` + harness novo | Com um CLI falso, `CheckUpdate()`:<br>• mostra uma notificação com a ação **Atualizar**;<br>• uma segunda chamada da checagem diária não repete o aviso;<br>• com `check-updates` desligado, não checa;<br>• depois do `disable()`, o timer e a source somem. |
| 4 | `tests/app/run.sh` | Cenários novos (o `update-fail` já existe):<br>• `check-update-available` e `check-update-none`: o botão checa antes e, sem versão nova, não chama o `install.sh --update`;<br>• `update-run`: trava a UI, chama `install.sh --update` e mostra **Reabrir**;<br>• `update-arg`: `--update` começa sozinho;<br>• `no-downgrade`: com a instalada mais nova que o payload, não aparece o aviso `update`. |
| 5 | VMs (`tests/vm/`) | Instala a 0.2.0 e serve localmente um release "0.2.1". Depois:<br>• `CheckUpdate()` por D-Bus mostra a notificação;<br>• **Atualizar** roda até o fim;<br>• `status --json` mostra 0.2.1;<br>• a extensão continua ENABLED depois de reiniciar a sessão. |
| 6 | `tools/i18n.sh check` | As strings novas estão no `.pot` e traduzidas no `pt_BR.po`. |

## 8. Fora do escopo

- Instalar sem clique (atualização automática silenciosa).
- Canais (beta/pré-release).
- Assinatura dos releases (GPG ou minisign): o `sha256` garante integridade, não autoria, igual ao comando do README.
- Atualização incremental (delta).
- GNOME 45+.

## 9. Riscos

- O app aberto durante a troca do payload segue rodando o código antigo até ser reaberto; o aviso **Reabrir** cobre isso. Os módulos JS do app precisam estar todos carregados na abertura, sem `import()` tardio, para a troca não quebrar a janela aberta.
- Se o GitHub mudar o redirecionamento, a checagem para (código 7) até a alternativa da API entrar.
