# App GnoGlass + instalador de um comando: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um comando copiado do README instala e aplica o GnoGlass, e o app GTK4/libadwaita "GnoGlass" vira o painel de tudo (variante com prévias, efeitos, reiniciar o Shell, atualizar, desinstalar).

**Architecture:**
- O `install.sh` (POSIX sh) baixa o release, põe o payload em `~/.local/share/gnoglass/`, roda o CLI (`install` + `apply auto`), cria o atalho e abre o app.
- O app (GJS, módulos ES) chama o CLI `gnoglass` como motor (`status --json`, `apply`, `install`, `uninstall`), grava o GSettings da extensão e fala com o Shell por D-Bus.
- A extensão ganha um `Restart()` por D-Bus, e o `prefs.js` vira o botão "Abrir o GnoGlass".

**Tech Stack:** GJS 1.72 (ESM), GTK 4.6, libadwaita 1.1, Cairo, Python 3.10 (stdlib), POSIX sh, gettext, GitHub Actions.

**Spec:** `docs/specs/2026-12-17-gnoglass-app-design.md` (leia antes da sua tarefa; ela é a autoridade).

## Global Constraints

- **Host do usuário:** nunca use `sudo`, `apt` ou `dnf`, nem instale pacotes. Venv em `/tmp/gnoglass-venv` (pip) é permitido. Não use o `/tmp` para imagens de VM.
- **Nenhuma janela no display real do usuário:**
  - proibidos `GGC_ON_SCREEN`, `gnome-shell --nested` e qualquer `xdotool` fora de um Xvfb;
  - GTK só em `xvfb-run`, com `unset WAYLAND_DISPLAY` e `GDK_BACKEND=x11`;
  - o Shell de teste é o `tests/nested.sh`, que já roda `--headless`.
- **Testes isolados:** HOME/XDG próprios + `dbus-run-session`. Nunca toque no dconf real, em `~/.themes`, `~/.config/gtk-4.0`, nos overrides do Flatpak, nas extensões habilitadas nem em `~/.local/share/gnoglass`.
- **`pkill -f <padrão>` mata o próprio shell que o roda:** use `ps ... | grep '[p]adrão'`.
- **Pisos:**
  - GNOME Shell 42–44, libadwaita **1.1**, GTK **4.6**, GJS **1.72**, Python **3.10**, `dash`;
  - nenhuma dependência de execução nova (só o que o Ubuntu 22.04 traz de fábrica: `gjs`, `gir1.2-gtk-4.0`, `gir1.2-adw-1`, `dconf-cli`, `libglib2.0-bin`, `python3`, `wget`; o `curl` não vem).
- **libadwaita proibida (1.2+):** `Adw.MessageDialog`, `Adw.AboutWindow`, `Adw.Banner`, `Adw.SwitchRow`, `Adw.SpinRow`, `Adw.NavigationView`, `Adw.ToolbarView`, `Adw.AlertDialog`. Use `Gtk.MessageDialog`, `Gtk.AboutDialog`, um `Gtk.Box` próprio para a faixa, `Adw.ActionRow` + `Gtk.Switch`/`Gtk.SpinButton`.
- **Imports ESM do app:** `gi://Gtk?version=4.0`, `gi://Adw?version=1`, `gi://Gio`, `gi://GLib`, `gi://GObject`, `gi://GdkPixbuf`, `cairo`, `gettext`, `system`.
- **Nomes fixos:**
  - app id `io.github.luancomputacao.GnoGlass`;
  - UUID `gnoglass@luancomputacao`;
  - D-Bus da extensão: destino `org.gnome.Shell`, caminho `/io/github/luancomputacao/GnoGlass`, interface `io.github.luancomputacao.GnoGlass`, método `Restart()`;
  - Shell: destino `org.gnome.Shell`, caminho `/org/gnome/Shell`, interface `org.gnome.Shell.Extensions` (`GetExtensionInfo(s)→a{sv}`, `EnableExtension(s)→b`, sinal `ExtensionStateChanged(s, a{sv})`);
  - sessão: destino `org.gnome.SessionManager`, caminho `/org/gnome/SessionManager`, `Logout(u)` com 0.
- **Caminhos:** payload `${XDG_DATA_HOME:-$HOME/.local/share}/gnoglass/`; atalho `${XDG_DATA_HOME}/applications/io.github.luancomputacao.GnoGlass.desktop`; ícone `${XDG_DATA_HOME}/icons/hicolor/scalable/apps/io.github.luancomputacao.GnoGlass.svg`.
- **URL do release:** `https://github.com/LuanComputacao/gnoglass/releases/latest/download`, com os arquivos `install.sh`, `gnoglass.tar.gz` e `gnoglass.tar.gz.sha256`.
- **Strings para o usuário:** texto-fonte em **inglês**, domínio gettext `gnoglass`.
  - Dentro de `_()`/`N_()`, só literal simples entre aspas: sem template literal, sem concatenação.
  - Placeholder `%s`, trocado depois da tradução (JS: `.replace('%s', x)`; Python: `_('... {x} ...').format(x=...)`).
- **Comentários no código:** português, como o resto do repo. Só o porquê, em uma linha.
- **Commits:** em inglês, prefixo convencional (`feat:`, `fix:`, `test:`, `docs:`), terminando com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Sem push. Sem criar branches além da sua. Sem remover worktrees.

---

## Mapa de arquivos

| Arquivo | Tarefa | Responsabilidade |
| :--- | :--- | :--- |
| `VERSION`, `extension/metadata.json`, `tests/build.sh`, `.gitignore` | 0 | Versão única 0.2.0, domínio gettext, checagem VERSION = version-name |
| `bin/gnoglass`, `tests/test_cli.py` | 1 | `status --json`, `apply auto`, liga a extensão no install, `installed_version`, locale, gettext |
| `extension/restart.js` (novo), `extension/extension.js`, `extension/prefs.js`, `extension/variants.js`, `palettes.json`, `tests/harness/restart.js` (novo), `tests/prefs.sh`, `tests/prefs/render.js` | 2 | `Restart()` por D-Bus, prefs → "Open GnoGlass", gettext, rótulos em inglês |
| `app/*.js`, `app/io.github.luancomputacao.GnoGlass.desktop.in`, `app/icons/io.github.luancomputacao.GnoGlass.svg`, `tests/app/*` | 3 | O app e os testes dele |
| `install.sh`, `tools/release.sh`, `tools/i18n.sh`, `po/LINGUAS`, `po/gnoglass.pot`, `po/pt_BR.po`, `tests/test_install.sh`, `tests/test_i18n.sh`, `README.md`, `CHANGELOG.md`, `docs/MAINTENANCE.md` | 4 | Distribuição, traduções (ferramenta), documentação |
| `po/pt_BR.po`, `tests/run-cli-tests.sh`, `tests/test_cli.py`, `tests/app/*`, `tests/test_install.sh`, `.github/workflows/ci.yml` | 5 | Integração: traduções pt_BR, testes pt_BR e ponta a ponta, CI |
| `tests/vm/app-e2e.sh` (novo), `tests/vm/README.md` | 6 | Ponta a ponta nas VMs |

As tarefas 1, 2, 3 e 4 rodam **em paralelo**, cada uma numa worktree (`../gnoglass-wt/<branch>`) criada a partir do commit da Tarefa 0. Nenhuma toca arquivo de outra. A 5 começa depois do merge das quatro no `master`; a 6, depois da 5.

`dist/` não é versionado. Quem precisar do tema compilado copia do repo principal (`cp -a ../../gnoglass/dist .`) ou compila (`SASSC=/tmp/gnoglass-venv/bin/pysassc bash tests/build.sh`).

---

### Task 0: Preparação (controlador, antes do fan-out)

**Files:**
- Create: `VERSION`
- Modify: `extension/metadata.json`, `tests/build.sh`, `.gitignore`

**Interfaces:**
- Produces: `VERSION` = `0.2.0`; `metadata.json` com `"version": 2`, `"version-name": "0.2.0"`, `"gettext-domain": "gnoglass"`; `.gitignore` com `.superpowers/`, `/locale/`, `extension/locale/`, `po/.labels.js`.

- [ ] **Step 1:** `printf '0.2.0\n' > VERSION`. No `metadata.json`: `"version": 2`, `"version-name": "0.2.0"` e a chave `"gettext-domain": "gnoglass"`.
- [ ] **Step 2:** no `tests/build.sh`, perto da checagem do `variants.js`, inclua:

```bash
# VERSION e o version-name da extensão andam juntos (o release confere de novo).
[ "$(cat VERSION)" = "$(python3 -c 'import json; print(json.load(open("extension/metadata.json"))["version-name"])')" ] ||
  fail "VERSION ($(cat VERSION)) difere do version-name de extension/metadata.json"
```

- [ ] **Step 3:** acrescente ao `.gitignore`: `.superpowers/`, `/locale/`, `extension/locale/`, `po/.labels.js`.
- [ ] **Step 4:** crie o venv (`python3 -m venv /tmp/gnoglass-venv && /tmp/gnoglass-venv/bin/pip install -q libsass`) e rode `SASSC=/tmp/gnoglass-venv/bin/pysassc bash tests/build.sh`. Esperado: termina sem `FALHOU`/`fail`.
- [ ] **Step 5:** commit `chore: version 0.2.0 in VERSION and metadata, gettext domain`.

---

### Task 1: CLI (`status --json`, `apply auto`, liga a extensão, versão, locale, gettext)

Worktree `../gnoglass-wt/app-cli`, branch `app-cli`.

**Files:**
- Modify: `bin/gnoglass`
- Test: `tests/test_cli.py` (roda com `bash tests/run-cli-tests.sh`)

**Interfaces:**
- Consumes: `VERSION` (Task 0).
- Produces (o app, o `install.sh` e os testes das tarefas 3–5 dependem disto, ao pé da letra):
  - `gnoglass status --json` → uma linha JSON, código 0 sempre, chaves exatamente `installed` (bool), `version` (str|null), `applied` (str|null), `gtk_theme` (str|null, sem aspas), `ext_installed` (bool), `ext_enabled` (bool). `json.dumps` padrão (`"applied": null` com um espaço).
  - `gnoglass apply auto` → aplica `macos-dark` se `color-scheme` = `'prefer-dark'` ou se `gtk-theme` contiver `dark` (sem diferenciar maiúsculas); senão, `macos-light`. Imprime `variant <id> applied (<dir>)`. Sem manifesto, código 4.
  - `install` grava `m['installed_version']` (conteúdo de `REPO/VERSION` sem espaços, `None` se faltar), põe o UUID em `enabled-extensions` sem duplicar, tira-o de `disabled-extensions` e copia o diretório de locale para `$XDG_DATA_HOME/gnoglass-cli/locale`.
  - Diretório de locale de origem: `GNOGLASS_LOCALE` (env) ou `REPO/locale`. O gettext lê dele, se existir, senão de `$XDG_DATA_HOME/gnoglass-cli/locale`.
  - Todas as mensagens ao usuário em inglês com `_()`. A ajuda é uma constante marcada com `N_()` e impressa com `_()`.

- [ ] **Step 1: testes que falham.** Acrescente ao `tests/test_cli.py`:
  - inclua `'GnoGlass-macOS-Light'` na tupla de variantes do `FAKE_DIST`, no `setUp` (hoje `('GnoGlass-Latte', 'GnoGlass-macOS-Dark')`);
  - inclua os métodos abaixo na classe `CliTest`.

```python
    def status_json(self):
        r = run('status', '--json')
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_status_json_not_installed(self):
        self.assertEqual(self.status_json(), {'installed': False, 'version': None, 'applied': None,
                                              'gtk_theme': 'Pop-dark', 'ext_installed': False, 'ext_enabled': False})

    def test_status_json_installed_and_applied(self):
        run('install')
        run('apply', 'macos-dark')
        s = self.status_json()
        self.assertEqual(s, {'installed': True, 'version': (REPO / 'VERSION').read_text().strip(), 'applied': 'macos-dark',
                             'gtk_theme': 'GnoGlass-macOS-Dark', 'ext_installed': True, 'ext_enabled': True})

    def test_status_json_corrupt_manifest(self):
        run('install')
        (Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json').write_text('{nope')
        r = run('status', '--json')
        self.assertEqual(r.returncode, 0)
        self.assertFalse(json.loads(r.stdout)['installed'])
        self.assertTrue(r.stderr.strip())

    def test_install_records_version_also_on_reinstall(self):
        run('install')
        manifest = Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json'
        m = json.loads(manifest.read_text())
        m['installed_version'] = '0.0.1'
        manifest.write_text(json.dumps(m))
        run('install')
        self.assertEqual(self.status_json()['version'], (REPO / 'VERSION').read_text().strip())

    def test_install_enables_extension_and_uninstall_restores_lists(self):
        dconf('write', EXT_KEYS[0], "['other@x']")
        dconf('write', EXT_KEYS[1], f"['{UUID}', 'gone@y']")
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]), f"['other@x', '{UUID}']")
        self.assertEqual(dconf('read', EXT_KEYS[1]), "['gone@y']")
        run('uninstall')
        # o UUID sai das duas listas (a extensão foi apagada); o resto volta como era
        self.assertEqual(dconf('read', EXT_KEYS[0]), "['other@x']")
        self.assertEqual(dconf('read', EXT_KEYS[1]), "['gone@y']")

    def test_install_enables_extension_from_unset_lists(self):
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]), f"['{UUID}']")
        run('uninstall')
        self.assertEqual(dconf('read', EXT_KEYS[0]), '')

    def test_reinstall_does_not_duplicate_uuid(self):
        run('install')
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]).count(UUID), 1)

    def test_apply_auto(self):
        run('install')
        for scheme, gtk, want in (("'prefer-dark'", "'Adwaita'", 'macos-dark'), ("'default'", "'Pop-dark'", 'macos-dark'),
                                  ("'default'", "'Adwaita'", 'macos-light')):
            with self.subTest(scheme=scheme, gtk=gtk):
                dconf('write', KEYS[1], scheme)
                dconf('write', KEYS[0], gtk)
                r = run('apply', 'auto')
                self.assertIn(f'variant {want} applied', r.stdout)
                self.assertEqual(self.status_json()['applied'], want)

    def test_apply_auto_not_installed(self):
        self.assertEqual(run('apply', 'auto', check=False).returncode, 4)

    def test_install_copies_locale(self):
        src = Path(ROOT) / 'locale-src'
        (src / 'xx' / 'LC_MESSAGES').mkdir(parents=True, exist_ok=True)
        (src / 'xx' / 'LC_MESSAGES' / 'gnoglass.mo').write_bytes(b'fake')
        run('install', GNOGLASS_LOCALE=str(src))
        self.assertTrue((Path(ENV['XDG_DATA_HOME']) / 'gnoglass-cli' / 'locale' / 'xx' / 'LC_MESSAGES' / 'gnoglass.mo').is_file())
        run('uninstall', GNOGLASS_LOCALE=str(src))
        self.assertFalse((Path(ENV['XDG_DATA_HOME']) / 'gnoglass-cli' / 'locale').exists())

    def test_messages_are_english_source(self):
        r = run('apply', 'nope', check=False)
        self.assertEqual(r.returncode, 3)
        self.assertIn('unknown variant', r.stderr)
```

- [ ] **Step 2:** `bash tests/run-cli-tests.sh`. Esperado: os testes novos FALHAM (`status --json` vira erro de uso; `auto` é variante desconhecida; e assim por diante). Os antigos passam.
- [ ] **Step 3: gettext.** No topo do `bin/gnoglass`, depois de `REPO`:

```python
import gettext
LOCALE_SRC = Path(os.environ.get('GNOGLASS_LOCALE') or REPO / 'locale')


def _localedir():
    if LOCALE_SRC.is_dir():
        return str(LOCALE_SRC)
    data = Path(os.environ.get('XDG_DATA_HOME') or Path(os.environ.get('HOME') or Path.home()) / '.local' / 'share')
    return str(data / 'gnoglass-cli' / 'locale')


_ = gettext.translation('gnoglass', _localedir(), fallback=True).gettext


def N_(s):
    return s
```

  Mova `import gettext` para a linha de imports e o docstring de ajuda para `HELP = N_("""...""")`, em inglês. Ajuste `main()` para imprimir `_(HELP)`.
- [ ] **Step 4: mensagens em inglês.** Troque **todas** as mensagens ao usuário (`print`, `Fail(...)`, avisos no stderr) por `_()` em inglês. Exemplos fixos, que os testes e a Task 5 usam:
  - `variante desconhecida: …` → `_('unknown variant: {vid}. Options: {opts}').format(...)`;
  - `variante {vid} aplicada ({dir})` → `_('variant {vid} applied ({dir})').format(...)`;
  - `tema não instalado: rode "gnoglass install" primeiro` → `_('theme not installed: run "gnoglass install" first')`.

  Atualize os `assertIn`/`assertRegex` existentes que conferem texto em português. **Não** mude nenhum código de saída.
- [ ] **Step 5: `status --json`.** Use a forma abaixo e aceite `argv == ['status', '--json']` no `main()` (sem a trava, como o `status`):

```python
def cmd_status_json():
    p = paths()
    try:
        m = read_manifest(p)
    except Fail as e:
        m = None
        print(_('warning: {e}').format(e=e), file=sys.stderr)
    rd = lambda k: sh('dconf', 'read', k).strip() if shutil.which('dconf') else ''
    gtk = rd(KEYS['gtk'])
    enabled, disabled = (parse_strv(rd(k)) for k in EXT_LISTS)
    print(json.dumps({'installed': bool(m), 'version': (m or {}).get('installed_version'), 'applied': (m or {}).get('applied'),
                      'gtk_theme': ast.literal_eval(gtk) if gtk else None, 'ext_installed': p['ext'].is_dir(),
                      'ext_enabled': UUID in enabled and UUID not in disabled}))
```

- [ ] **Step 6: `install`.** Depois de copiar a extensão:
  - `m['installed_version'] = (REPO / 'VERSION').read_text().strip() if (REPO / 'VERSION').is_file() else None`;
  - se `LOCALE_SRC.is_dir()`, `copy_tree(p, m, LOCALE_SRC, p['data'] / 'locale', 'data')`;
  - liga a extensão.

  Para ligar, use o formato de escrita do `disable_extension`:

```python
def enable_extension():
    """Põe o UUID em enabled-extensions e o tira de disabled-extensions: o Shell carrega a extensão no próximo início.
    O backup das listas (m['ext_lists']) é o da 1ª instalação; o uninstall o restaura."""
    en_key, dis_key = EXT_LISTS
    en = parse_strv(sh('dconf', 'read', en_key).strip())
    dis = parse_strv(sh('dconf', 'read', dis_key).strip())
    if UUID not in en:
        sh('dconf', 'write', en_key, str(en + [UUID]))
    if UUID in dis:
        rest = [x for x in dis if x != UUID]
        sh('dconf', 'write', dis_key, str(rest) if rest else '@as []')
```

  Grave o manifesto antes de escrever no dconf, como o `cmd_apply` faz.
- [ ] **Step 7: `apply auto`.** No `cmd_apply(vid)`, antes de validar:

```python
    if vid == 'auto':
        scheme = sh('dconf', 'read', '/org/gnome/desktop/interface/color-scheme').strip()
        gtk = sh('dconf', 'read', '/org/gnome/desktop/interface/gtk-theme').strip()
        vid = 'macos-dark' if scheme == "'prefer-dark'" or 'dark' in gtk.lower() else 'macos-light'
```

  A falta de manifesto continua dando 4. Garanta isso com a ordem certa: sem manifesto, `auto` não pode cair no "variante desconhecida" (3).
- [ ] **Step 8:** `bash tests/run-cli-tests.sh`. Esperado: tudo passa, inclusive os testes antigos.
- [ ] **Step 9:** confira à mão o `--help` (`bin/gnoglass --help`: inglês, mesmo conteúdo) e o `status --json` numa saída real isolada (já coberta pelo teste).
- [ ] **Step 10:** commit `feat(cli): status --json, apply auto, enable the extension on install, English source strings with gettext`.

---

### Task 2: Extensão (`Restart()` por D-Bus, prefs "Open GnoGlass", gettext, rótulos em inglês)

Worktree `../gnoglass-wt/app-ext`, branch `app-ext`.

**Files:**
- Create: `extension/restart.js`, `tests/harness/restart.js`
- Modify: `extension/extension.js`, `extension/prefs.js`, `extension/variants.js`, `palettes.json`, `tests/prefs.sh`, `tests/prefs/render.js`
- Test: `bash tests/nested.sh tests/harness/restart.js`, `bash tests/prefs.sh`, regressão `tests/nested.sh` com `shell.js`, `glass.js` e `corners.js`, `tests/build.sh`

**Interfaces:**
- Consumes: `metadata.json` com `gettext-domain` (Task 0).
- Produces:
  - o objeto D-Bus dos Global Constraints;
  - `Restart()`: no X11 responde vazio e reinicia; fora do X11, erro `org.freedesktop.DBus.Error.NotSupported`;
  - `prefs.js` com o botão de nome `open-gnoglass` (app instalado) ou o link de nome `repo-link` (sem o app);
  - rótulos em inglês da spec §7.4 no `palettes.json` e no `variants.js`.

- [ ] **Step 1: harness que falha.** Crie `tests/harness/restart.js` no padrão dos outros harnesses (anexado ao `extension.js` da cópia de teste; enxerga `_extension`, `GLib`, `log`). Confira em `tests/nested.sh` e em `tests/harness/shell.js` como `_testHarness` é chamado e como `GGC-CHECK`/`GGC-DONE` são lidos.

```js
// Harness de tests/nested.sh: o objeto D-Bus do Restart() aparece no enable(), responde NotSupported
// no Wayland (o Shell de teste é --headless --wayland) e some no disable().
function _testHarness() {
    if (!GLib.getenv('GNOGLASS_ISOLATED')) {
        log('GGC-CHECK FALHOU: fora do ambiente isolado de tests/nested.sh');
        return;
    }
    const {Gio} = imports.gi;
    const PATH = '/io/github/luancomputacao/GnoGlass', IFACE = 'io.github.luancomputacao.GnoGlass';
    const failures = [];
    const check = (ok, what) => { if (!ok) { failures.push(what); log(`GGC-CHECK problema: ${what}`); } };
    // Assíncrono: o próprio Shell responde pelo barramento; uma chamada síncrona travaria o loop.
    const call = (iface, method, cb) => Gio.DBus.session.call('org.gnome.Shell', PATH, iface, method, null, null,
        Gio.DBusCallFlags.NONE, 5000, null, (conn, res) => {
            let out = null, err = null;
            try { out = conn.call_finish(res); } catch (e) { err = e; }
            cb(out, err);
        });
    const hasIface = (out, err) => !err && out.deepUnpack()[0].includes(IFACE);
    call('org.freedesktop.DBus.Introspectable', 'Introspect', (out, err) => {
        check(hasIface(out, err), `interface ${IFACE} exportada após enable()`);
        call(IFACE, 'Restart', (_o, err2) => {
            check(err2 && Gio.DBusError.get_remote_error(err2) === 'org.freedesktop.DBus.Error.NotSupported',
                'Restart() responde NotSupported no Wayland');
            _extension.disable();
            call('org.freedesktop.DBus.Introspectable', 'Introspect', (out3, err3) => {
                check(!hasIface(out3, err3), 'interface some após disable()');
                _extension.enable();
                log(failures.length ? `GGC-CHECK FALHOU: ${failures.join('; ')}` : 'GGC-CHECK ok');
                log('GGC-DONE');
            });
        });
    });
}
```

- [ ] **Step 2:** `bash tests/nested.sh tests/harness/restart.js` (copie o `dist/` antes). Esperado: FAIL ("interface … exportada após enable()").
- [ ] **Step 3: `extension/restart.js`.**

```js
/* exported RestartService */
const {Gio, GLib, Meta} = imports.gi;
const Config = imports.misc.config;
const _ = imports.gettext.domain('gnoglass').gettext;

const OBJECT_PATH = '/io/github/luancomputacao/GnoGlass';
const IFACE_XML = '<node><interface name="io.github.luancomputacao.GnoGlass"><method name="Restart"/></interface></node>';

// Restart() para o app GnoGlass: o Alt+F2 r sem teclado. Só no X11; no Wayland o Shell não reinicia.
var RestartService = class {
    export() {
        this._impl = Gio.DBusExportedObject.wrapJSObject(IFACE_XML, this);
        this._impl.export(Gio.DBus.session, OBJECT_PATH);
    }

    unexport() {
        this._impl?.unexport();
        this._impl = null;
    }

    RestartAsync(_params, invocation) {
        if (Meta.is_wayland_compositor()) {
            invocation.return_dbus_error('org.freedesktop.DBus.Error.NotSupported',
                'GNOME Shell can only restart on X11; log out instead');
            return;
        }
        invocation.return_value(null);
        // Depois de responder: o restart troca o processo e a resposta se perderia.
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            const msg = _('Restarting…');
            if (parseInt(Config.PACKAGE_VERSION.split('.')[0]) >= 43)
                Meta.restart(msg, global.context);
            else
                Meta.restart(msg);
            return GLib.SOURCE_REMOVE;
        });
    }
};
```

- [ ] **Step 4: `extension.js`.**
  - Importe `const {RestartService} = Me.imports.restart;`.
  - No **início** de `_enable()`, antes de qualquer retorno antecipado: `this._restart = new RestartService(); this._restart.export();`.
  - No `disable()`: `this._restart?.unexport(); this._restart = null;`.
  - Inicialize `this._restart = null` no construtor.
  - gettext: `const _ = imports.gettext.domain('gnoglass').gettext;` no topo e `ExtensionUtils.initTranslations('gnoglass');` no `init()`.
  - Mensagens em inglês:
    - `'Tema não instalado. Rode: gnoglass install'` → `_('GnoGlass is not installed. Open the GnoGlass app or run the install command again.')`;
    - `` `gnoglass apply passou de ${WATCHDOG_SECONDS}s; seguindo sem esperar` `` → `_('gnoglass apply took more than %s s; moving on without waiting').replace('%s', WATCHDOG_SECONDS)`;
    - `'gnoglass apply falhou'` → `_('gnoglass apply failed')`;
    - `` `Não consegui rodar gnoglass: ${e.message}` `` → `_('Could not run gnoglass: %s').replace('%s', e.message)`.
  - Procure nos harnesses e testes (`rg -n "Tema não instalado|apply falhou|Não consegui" tests`) e atualize o que conferir esses textos.
- [ ] **Step 5:** `bash tests/nested.sh tests/harness/restart.js`. Esperado: `GGC-CHECK ok`, zero `JS ERROR` da gnoglass.
- [ ] **Step 6: `prefs.js` (substitua o arquivo inteiro).**

```js
/* exported init, buildPrefsWidget */
const {Gio, Gtk} = imports.gi;
const ExtensionUtils = imports.misc.extensionUtils;
const _ = imports.gettext.domain('gnoglass').gettext;

const APP_DESKTOP = 'io.github.luancomputacao.GnoGlass.desktop';
const REPO_URL = 'https://github.com/LuanComputacao/gnoglass';

function init() {
    ExtensionUtils.initTranslations('gnoglass');
}

// Os ajustes moram no app GnoGlass; aqui só o atalho para ele.
function buildPrefsWidget() {
    const root = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 14,
        margin_top: 20, margin_bottom: 24, margin_start: 24, margin_end: 24});
    const title = new Gtk.Label({label: 'GnoGlass', halign: Gtk.Align.START});
    title.add_css_class('title-2');
    root.append(title);
    const app = Gio.DesktopAppInfo.new(APP_DESKTOP);
    if (app) {
        root.append(new Gtk.Label({label: _('All GnoGlass settings live in the GnoGlass app.'), halign: Gtk.Align.START, wrap: true}));
        const button = new Gtk.Button({label: _('Open GnoGlass'), halign: Gtk.Align.START, name: 'open-gnoglass'});
        button.add_css_class('suggested-action');
        button.connect('clicked', () => app.launch([], null));
        root.append(button);
    } else {
        root.append(new Gtk.Label({label: _('Install the GnoGlass app with the command in the README:'),
            halign: Gtk.Align.START, wrap: true}));
        root.append(new Gtk.LinkButton({uri: REPO_URL, label: REPO_URL, halign: Gtk.Align.START, name: 'repo-link'}));
    }
    return root;
}
```

- [ ] **Step 7: `tests/prefs.sh` e `tests/prefs/render.js`.**
  - Reescreva as conferências para o prefs novo, em duas rodadas:
    - **"com app":** grave um `.desktop` mínimo em `$WORK/data/applications/io.github.luancomputacao.GnoGlass.desktop` (`[Desktop Entry]`, `Type=Application`, `Name=GnoGlass`, `Exec=true`);
    - **"sem app":** sem esse arquivo.
  - O `render.js` imprime `botão Open GnoGlass: sim|não` e `link do repo: sim|não`, procurando widgets pelos nomes `open-gnoglass` e `repo-link`.
  - O `prefs.sh` exige `sim/não` na rodada com app, `não/sim` na rodada sem app e `PREFS-CHECK ok`.
  - Tire as conferências antigas (switches, dropdown, User Themes, nota do Pop), que mudaram para o app (Task 3).
  - Mantenha `xvfb-run`, `GSETTINGS_BACKEND=memory`, `XDG_DATA_HOME=$WORK/data` e as capturas `.png`.
- [ ] **Step 8:** `bash tests/prefs.sh`. Esperado: `PREFS-CHECK ok`.
- [ ] **Step 9: rótulos.** Troque o `label` de cada variante no `palettes.json` e no `extension/variants.js` pela tabela da spec §7.4 (ids e `dir` intactos). Rode `SASSC=/tmp/gnoglass-venv/bin/pysassc bash tests/build.sh` e `python3 tests/test_palette.py`. Esperado: ambos ok.
- [ ] **Step 10: regressão.** `bash tests/nested.sh tests/harness/shell.js`, `… glass.js` e `… corners.js`. Esperado: `GGC-CHECK ok` em cada um.
- [ ] **Step 11:** commit `feat(extension): Restart() over D-Bus, prefs open the GnoGlass app, gettext and English labels`.

---

### Task 3: O app GnoGlass

Worktree `../gnoglass-wt/app-ui`, branch `app-ui`.

**Files:**
- Create: `app/main.js`, `app/window.js`, `app/state.js`, `app/preview.js`, `app/cli.js`, `app/shell.js`, `app/io.github.luancomputacao.GnoGlass.desktop.in`, `app/icons/io.github.luancomputacao.GnoGlass.svg`
- Test (create): `tests/app/run.sh`, `tests/app/state.test.js`, `tests/app/cli.test.js`, `tests/app/preview.test.js`, `tests/app/fake-cli.sh`, `tests/app/fake-shell.js`, `tests/app/ui-smoke.js`

**Interfaces:**
- Consumes:
  - o contrato do `status --json` e do `apply auto` (Task 1);
  - o `Restart()` (Task 2);
  - `APP_ROOT/install.sh --remove` (Task 4);
  - `palettes.json` (campos `id`, `dir`, `label`, `mode`, `base`, `mantle`, `crust`, `text`, `subtext`, `accent`, `onAccent`);
  - o schema `org.gnome.shell.extensions.gnoglass` (chaves `variant`, `round-windows`, `corner-radius`, `clock-right`, `panel-blur`, `liquid-glass`, `liquid-animations`).

  O app roda isolado nos testes com CLI e Shell falsos, sem precisar das tarefas 1, 2 e 4.
- Produces:
  - `app/state.js`: `export function decide({status, extInfo, diskExtVersion, session, appVersion, userThemes}) → {page: 'panel'|'install'|'error', notices: Array<{id, ...}>, canRestart: boolean}` e as constantes `ENABLED=1, DISABLED=2, ERROR=3, OUT_OF_DATE=4, INITIALIZED=6`.
  - `app/cli.js`:
    - `export function runCli(cmd, args) → Promise<{code:number, stdout:string, stderr:string}>`: 127 se o executável não existir, 1 se morrer por sinal;
    - `export function messageFor(code) → string`.
  - `app/shell.js`:
    - `getExtensionInfo(uuid, timeoutMs=5000) → Promise<object|null>`: `{}` = desconhecida; `null` = sem Shell ou prazo estourado;
    - `watchExtension(uuid, onChange) → () => void`;
    - `enableExtension(uuid) → Promise<boolean>`;
    - `restartShell() → Promise<void>` (rejeita com `Error(message)`);
    - `logout() → Promise<void>`;
    - `userThemesActive() → boolean`;
    - `popCosmicPresent() → boolean`, portado de `extension/prefs.js` (`GNOGLASS_SYSTEM_EXT_DIR`);
    - `sessionType() → string`.
  - `app/preview.js`:
    - `export const TRAFFIC = {close: '#ff5f57', min: '#febc2e', max: '#28c840'}`;
    - `hexToRgb(hex) → [r, g, b]` (0..1);
    - `cardColors(variant) → {base, border, header, text, subtext, accent, onAccent, close, min, max}`;
    - `drawCard(cr, colors)`, com a geometria fixa de 150×100 do Step 5;
    - `createCard(variant, {onClicked}) → Gtk.Button`.
  - `app/window.js`:
    - `export function makePaths(appRoot) → {appRoot, cli, installSh, palettes, version, locale, manifest, extDir}`;
    - `export const GnoGlassWindow` (subclasse de `Adw.ApplicationWindow`; construtor `{application, paths}`), com os métodos `refresh() → Promise`, `applyVariant(id) → Promise`, `confirmUninstall() → Promise`.
  - Overrides só para testes, lidos em `makePaths`: `GNOGLASS_CLI`, `GNOGLASS_INSTALL_SH`, `GNOGLASS_LOCALE_DIR`.
  - **Nomes de widget (os testes da Task 5 também usam):**
    - páginas do `Gtk.Stack`: `page-panel`, `page-install`, `page-error`, `page-removed`;
    - cartões: `card-<id>`; marca de aplicada: `check-<id>`;
    - interruptores e raio: `switch-panel-blur`, `switch-liquid-glass`, `switch-liquid-animations`, `switch-round-windows`, `switch-clock-right`, `spin-corner-radius`, e a nota do Pop `note-pop`;
    - avisos: `notice-<id>`, com o botão `notice-<id>-button`;
    - botões: `button-restart`, `button-logout`, `button-uninstall`, `button-install`, `button-retry`, `button-close`;
    - diálogo de desinstalar: `dialog-uninstall`.

- [ ] **Step 1: teste da lógica (falha).** Crie `tests/app/state.test.js`:

```js
// Tabela da spec §5.3, linha a linha. gjs -m, sem tela.
import System from 'system';
import {decide} from '../../app/state.js';

const status = {installed: true, version: '0.2.0', applied: 'macos-dark', gtk_theme: 'GnoGlass-macOS-Dark', ext_installed: true, ext_enabled: true};
const base = {status, extInfo: {state: 1, version: 2}, diskExtVersion: 2, session: 'x11', appVersion: '0.2.0', userThemes: false};
const cases = [
    // nome, mudanças, página, avisos, canRestart
    ['tudo em ordem', {}, 'panel', '', true],
    ['CLI falhou', {status: null}, 'error', '', true],
    ['não instalado', {status: {...status, installed: false}}, 'install', '', true],
    ['sem D-Bus do Shell', {extInfo: null}, 'panel', 'no-shell', false],
    ['extensão não carregada (x11)', {extInfo: {}}, 'panel', 'activate', false],
    ['extensão com erro', {extInfo: {state: 3, error: 'boom', version: 2}}, 'panel', 'ext-error', false],
    ['extensão desatualizada', {extInfo: {state: 4, error: '', version: 2}}, 'panel', 'ext-error', false],
    ['extensão desligada', {extInfo: {state: 2, version: 2}}, 'panel', 'ext-disabled', false],
    ['extensão só iniciada', {extInfo: {state: 6, version: 2}}, 'panel', 'ext-disabled', false],
    ['versão nova no disco', {diskExtVersion: 3}, 'panel', 'restart', true],
    ['versão do disco desconhecida', {diskExtVersion: null}, 'panel', '', true],
    ['app mais novo que o tema', {status: {...status, version: '0.1.0'}}, 'panel', 'update', true],
    ['manifesto sem versão', {status: {...status, version: null}}, 'panel', 'update', true],
    ['User Themes ligada', {userThemes: true}, 'panel', 'user-themes', true],
    ['wayland não reinicia', {session: 'wayland'}, 'panel', '', false],
    ['vários avisos, na ordem', {extInfo: {}, status: {...status, version: '0.1.0'}, userThemes: true}, 'panel', 'activate,update,user-themes', false],
];
let failed = 0;
for (const [name, change, page, notices, canRestart] of cases) {
    const r = decide({...base, ...change});
    const got = [r.page, r.notices.map(n => n.id).join(','), r.canRestart];
    if (JSON.stringify(got) !== JSON.stringify([page, notices, canRestart])) {
        failed++;
        print(`FALHOU ${name}: ${JSON.stringify(got)}`);
    }
}
const err = decide({...base, extInfo: {state: 3, error: 'boom', version: 2}}).notices[0];
if (err.message !== 'boom') { failed++; print('FALHOU ext-error sem a mensagem do Shell'); }
const act = decide({...base, extInfo: {}, session: 'wayland'}).notices[0];
if (act.session !== 'wayland') { failed++; print('FALHOU activate sem a sessão'); }
const upd = decide({...base, status: {...status, version: '0.1.0'}}).notices[0];
if (upd.version !== '0.2.0') { failed++; print('FALHOU update sem a versão do app'); }
print(failed ? `STATE-TEST FALHOU (${failed})` : 'STATE-TEST ok');
System.exit(failed ? 1 : 0);
```

- [ ] **Step 2:** `gjs -m tests/app/state.test.js`. Esperado: erro de import (`app/state.js` não existe).
- [ ] **Step 3: `app/state.js`.**

```js
// Decide o que o painel mostra. Pura: sem GTK, sem D-Bus, sem arquivos (tests/app/state.test.js).
export const ENABLED = 1, DISABLED = 2, ERROR = 3, OUT_OF_DATE = 4, INITIALIZED = 6;

export function decide({status, extInfo, diskExtVersion, session, appVersion, userThemes}) {
    const canRestart = session === 'x11' && extInfo?.state === ENABLED;
    if (status === null)
        return {page: 'error', notices: [], canRestart};
    if (!status.installed)
        return {page: 'install', notices: [], canRestart};
    const notices = [];
    if (extInfo === null)
        notices.push({id: 'no-shell'});
    else if (Object.keys(extInfo).length === 0)
        notices.push({id: 'activate', session});
    else if (extInfo.state === ERROR || extInfo.state === OUT_OF_DATE)
        notices.push({id: 'ext-error', message: extInfo.error || ''});
    else if (extInfo.state === DISABLED || extInfo.state === INITIALIZED)
        notices.push({id: 'ext-disabled'});
    else if (extInfo.state === ENABLED && diskExtVersion !== null && diskExtVersion !== extInfo.version)
        notices.push({id: 'restart', session});
    if (status.version !== appVersion)
        notices.push({id: 'update', version: appVersion});
    if (userThemes)
        notices.push({id: 'user-themes'});
    return {page: 'panel', notices, canRestart};
}
```

- [ ] **Step 4:** `gjs -m tests/app/state.test.js`. Esperado: `STATE-TEST ok`.
- [ ] **Step 5: `cli.js` e `preview.js`, com testes primeiro.**

  `tests/app/cli.test.js`, rodando um `GLib.MainLoop` até as promessas resolverem:
  - `runCli('/bin/sh', ['-c', 'echo out; echo err >&2; exit 3'])` → `{code: 3, stdout: 'out\n', stderr: 'err\n'}`;
  - `runCli('/nao/existe', [])` → `code` 127;
  - `messageFor` dá, para cada código:
    - 2 → `A required tool is missing`;
    - 3 → `This variant is not installed`;
    - 4 → `GnoGlass is not installed`;
    - 5 → `Removed, but some settings could not be restored`;
    - 6 → `Another gnoglass is running; try again in a moment`;
    - 1 e 99 → `Something went wrong`.

  Imprime `CLI-TEST ok`.

  `app/cli.js`:

```js
import Gio from 'gi://Gio';
import Gettext from 'gettext';

const _ = Gettext.domain('gnoglass').gettext;
const N_ = s => s;
const MESSAGES = {
    2: N_('A required tool is missing'),
    3: N_('This variant is not installed'),
    4: N_('GnoGlass is not installed'),
    5: N_('Removed, but some settings could not be restored'),
    6: N_('Another gnoglass is running; try again in a moment'),
};

export function messageFor(code) {
    return _(MESSAGES[code] ?? N_('Something went wrong'));
}

// Roda sem travar a janela. O CLI tem prazo próprio (60 s por comando, 120 s de trava): sem vigia aqui.
export function runCli(cmd, args) {
    return new Promise(resolve => {
        let proc;
        try {
            proc = Gio.Subprocess.new([cmd, ...args], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (e) {
            resolve({code: 127, stdout: '', stderr: e.message});
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            try {
                const [, stdout, stderr] = p.communicate_utf8_finish(res);
                resolve({code: p.get_if_exited() ? p.get_exit_status() : 1, stdout: stdout ?? '', stderr: stderr ?? ''});
            } catch (e) {
                resolve({code: 1, stdout: '', stderr: e.message});
            }
        });
    });
}
```

  `tests/app/preview.test.js`:
  - para cada variante do `palettes.json`, confere que `cardColors(v)` mapeia `base→base`, `crust→border`, `mantle→header`, `text`, `subtext`, `accent` e `onAccent`;
  - `hexToRgb('#ff8000')` ≈ `[1, 0.502, 0]`;
  - desenha cada variante num `Cairo.ImageSurface(ARGB32, 150, 100)`, grava `$GNOGLASS_TEST_OUT/card-<id>.png` (se a variável existir; senão, num tmp), relê com `GdkPixbuf` e confere os pixels:
    - (75, 15) = `mantle`;
    - (120, 85) = `base`;
    - (44, 71) = `onAccent`;
    - (66, 71) = `accent`;
    - tolerância de ±2 por canal.

  Imprime `PREVIEW-TEST ok`.

  `app/preview.js`, com a geometria fixa que o teste confere:
  - janela: retângulo arredondado de (6, 6) a (144, 94), raio 8, preenchido de `base`, contorno de 1 px em `border`;
  - barra de título: de y 6 a 24, preenchida de `header`, recortada pela janela;
  - botões semáforo: centros em (18, 15), (30, 15) e (42, 15), raio 4, cores `close`, `min` e `max`;
  - linhas de texto: retângulos (16, 34, 90, 6) em `text` e (16, 46, 64, 6) em `subtext`, raio 3;
  - botão: pílula (16, 62, 56, 18), raio 9, em `accent`, com a linha (26, 69, 36, 4) em `onAccent`.

  `createCard(variant, {onClicked})` monta:
  - um `Gtk.Button` (`name` = `card-<id>`, classe `flat`) com uma caixa vertical: `Gtk.DrawingArea` 150×100 (`set_draw_func` chama `drawCard`), o rótulo `_(variant.label)` e um `Gtk.Image` `object-select-symbolic` (`name` = `check-<id>`, visível só na variante aplicada);
  - a função `setApplied(bool)` exposta como propriedade JS do botão.
- [ ] **Step 6:** `gjs -m tests/app/cli.test.js` e `gjs -m tests/app/preview.test.js`. Esperado: `CLI-TEST ok` e `PREVIEW-TEST ok`.
- [ ] **Step 7: `app/shell.js`.**
  - Chamadas assíncronas com `Gio.DBus.session.call(...)`, nos destinos, caminhos e interfaces dos Global Constraints.
  - `getExtensionInfo`: `recursiveUnpack()[0]`; qualquer erro ou prazo estourado → `null`; um `a{sv}` vazio → `{}`.
  - `watchExtension`: `signal_subscribe('org.gnome.Shell', 'org.gnome.Shell.Extensions', 'ExtensionStateChanged', '/org/gnome/Shell', null, NONE, cb)`, filtrando pelo UUID; devolve a função que faz o `signal_unsubscribe`.
  - `restartShell`: chama `Restart` no objeto da extensão; um erro vira `Error(Gio.DBusError.strip_remote_error(e) ? e.message : e.message)`.
  - `logout`: `Logout` com `new GLib.Variant('(u)', [0])`.
  - `userThemesActive` e `popCosmicPresent`: copie a lógica do `extension/prefs.js` atual (`git show HEAD:extension/prefs.js`, funções `_userThemesActive` e `_popCosmicPresent`).
  - `sessionType`: `GLib.getenv('XDG_SESSION_TYPE') || ''`.
- [ ] **Step 8: `app/window.js` e `app/main.js`.**

  `makePaths(appRoot)`:

```js
export function makePaths(appRoot) {
    const state = GLib.getenv('XDG_STATE_HOME') || GLib.build_filenamev([GLib.get_home_dir(), '.local', 'state']);
    return {
        appRoot,
        cli: GLib.getenv('GNOGLASS_CLI') || `${appRoot}/bin/gnoglass`,
        installSh: GLib.getenv('GNOGLASS_INSTALL_SH') || `${appRoot}/install.sh`,
        palettes: `${appRoot}/palettes.json`,
        version: `${appRoot}/VERSION`,
        locale: GLib.getenv('GNOGLASS_LOCALE_DIR') || `${appRoot}/locale`,
        manifest: `${state}/gnoglass/manifest.json`,
        extDir: GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', 'gnoglass@luancomputacao']),
    };
}
```

  `GnoGlassWindow` (siga a spec §5.2, §5.4 e §5.5):
  - **Janela:**
    - `Adw.ApplicationWindow` de 640×760, título "GnoGlass";
    - `Adw.HeaderBar` com um `Gtk.MenuButton` (`open-menu-symbolic`) com "About GnoGlass" (`Gtk.AboutDialog`: `program_name` GnoGlass, `version` do `VERSION`, `license_type` MIT, `website` do repo, créditos "WhiteSur", "Catppuccin") e um `Gtk.Spinner` visível durante as ações;
    - `Adw.ToastOverlay` envolvendo um `Gtk.Stack` com as 4 páginas.
  - **Configurações:**
    - se `${extDir}/schemas/gschemas.compiled` existir: `Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false)`;
    - senão: `Gio.SettingsSchemaSource.get_default()` (testes, com `GSETTINGS_SCHEMA_DIR`);
    - schema ausente com `page === 'panel'` → mostra `page-install`.
  - **`page-panel`:** `Adw.PreferencesPage` com:
    - a caixa de avisos (um `Gtk.Box` por aviso, com `name` `notice-<id>`, classe `card`, um `Gtk.Label` com quebra de linha e, se houver ação, um botão `notice-<id>-button`);
    - os grupos "Variant", "Effects", "Windows", "Top bar" e "System", com os textos da spec §5.2;
    - os interruptores com `settings.bind(key, switch, 'active', DEFAULT)`;
    - o raio com `bind` de `corner-radius` e a sensibilidade ligada a `round-windows` (`bind(..., 'sensitive', GET)`);
    - a nota do Pop com `name` `note-pop`.
  - **Avisos:** textos em inglês (fonte):

    | Aviso | Texto | Botão |
    | :--- | :--- | :--- |
    | `no-shell` | `Could not talk to GNOME Shell. Variants still apply; the extension status is unknown.` | — |
    | `activate`, x11 | `One more step: press Alt+F2, type r and press Enter to turn on the GnoGlass extension.` | — |
    | `activate`, wayland | `One more step: log out and back in to turn on the GnoGlass extension.` | `Log Out` |
    | `ext-error` | `The GnoGlass extension failed: %s` | — |
    | `ext-disabled` | `The GnoGlass extension is turned off.` | `Turn On` (`enableExtension`) |
    | `restart`, x11 | `A new version of the extension is installed. Restart GNOME Shell to load it.` | `Restart` |
    | `restart`, wayland | `A new version of the extension is installed. Log out and back in to load it.` | `Log Out` |
    | `update` | `GnoGlass %s is ready to install.` | `Update` (`install` e `refresh`) |
    | `user-themes` | `The User Themes extension also changes the Shell theme; turn one of them off.` | — |

  - **System:**
    - row "Restart GNOME Shell":
      - no x11: `button-restart` "Restart", sensível só com `canRestart`. Sem `canRestart`, o subtítulo é `Turn on the extension first (Alt+F2, r, Enter).`;
      - fora do x11: `button-logout` "Log Out" e o subtítulo `On Wayland, log out and back in instead.`;
    - row "Uninstall GnoGlass": `button-uninstall`, classe `destructive-action`.
  - **`refresh()`:**
    1. `runCli(paths.cli, ['status', '--json'])`; o JSON é lido com `JSON.parse`, e um erro dá `status = null` e guarda o `stderr`;
    2. `getExtensionInfo(UUID)`;
    3. `diskExtVersion` do `${extDir}/metadata.json` (`null` se faltar);
    4. `sessionType()`, `VERSION` e `userThemesActive()`;
    5. `decide(...)`, depois troca de página, refaz os avisos e marca `check-<id>` pelo `status.applied`.
  - **Atualização ao vivo:** no `constructor`, um `Gio.FileMonitor` no `paths.manifest` e o `watchExtension(UUID, ...)` chamam `refresh()`; os dois são cancelados no `close-request`.
  - **`applyVariant(id)`:** `busy` → `runCli(cli, ['apply', id])`. Com código ≠ 0, toast `messageFor(code)`, cujo botão "Details" abre um `Gtk.MessageDialog` com o `stderr`. Depois, `refresh()`.
  - **`page-install`:** `Adw.StatusPage` "GnoGlass is not installed", com o botão `button-install`. Ele roda `install`; se depois o `status` disser `applied: null`, roda `apply auto`; no fim, `refresh()`.
  - **`page-error`:** `Adw.StatusPage` "Could not read the GnoGlass status", com a descrição = `stderr` e o botão `button-retry` → `refresh()`.
  - **Desinstalar:**
    - o `button-uninstall` abre um `Gtk.MessageDialog` modal (`name` `dialog-uninstall`), com o texto da spec §5.4 e os botões "Cancel" e "Uninstall" (`destructive-action`);
    - "Uninstall" chama `confirmUninstall()`: `runCli(cli, ['uninstall'])`. Com 0 ou 5, roda `runCli('sh', [paths.installSh, '--remove'])` e mostra `page-removed` ("GnoGlass was removed. Your previous theme is back.", mais o `stderr` quando o código for 5, e o botão `button-close` → `application.quit()`). Com outro código, toast de erro.

  `app/main.js`:

```js
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import Adw from 'gi://Adw?version=1';
import Gettext from 'gettext';
import System from 'system';
import {GnoGlassWindow, makePaths} from './window.js';

const appRoot = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]));
const paths = makePaths(appRoot);
Gettext.bindtextdomain('gnoglass', paths.locale);
Gettext.textdomain('gnoglass');
GLib.set_prgname('io.github.luancomputacao.GnoGlass'); // WM_CLASS = id do .desktop: o Shell associa a janela ao atalho
GLib.set_application_name('GnoGlass');

const app = new Adw.Application({application_id: 'io.github.luancomputacao.GnoGlass'});
app.connect('activate', () => (app.active_window ?? new GnoGlassWindow({application: app, paths})).present());
System.exit(app.run([System.programInvocationName, ...ARGV]));
```

  (Se o `Gtk` ficar sem uso no `main.js`, tire o import.)
- [ ] **Step 9: `.desktop.in` e ícone.**

```ini
[Desktop Entry]
Type=Application
Name=GnoGlass
Comment=Install and configure the GnoGlass theme
Comment[pt_BR]=Instale e configure o tema GnoGlass
Exec=gjs -m "@APP_ROOT@/app/main.js"
Icon=io.github.luancomputacao.GnoGlass
Terminal=false
Categories=Settings;DesktopSettings;GTK;GNOME;
Keywords=theme;gnoglass;macos;catppuccin;
Keywords[pt_BR]=tema;gnoglass;macos;catppuccin;
StartupNotify=true
```

  O ícone é um SVG próprio de 128×128: um quadrado arredondado com gradiente azul e um "painel de vidro" translúcido. Sem texto, sem imagem externa.
- [ ] **Step 10: testes da interface.**

  `tests/app/fake-cli.sh`:

```sh
#!/bin/sh
# CLI falso: registra a chamada e responde conforme $FAKE_DIR.
echo "$*" >> "$FAKE_DIR/calls.log"
case "$1" in
    status) [ -f "$FAKE_DIR/status.fail" ] && { echo "status quebrado" >&2; exit 1; }
            cat "$FAKE_DIR/status.json" ;;
    install) [ -f "$FAKE_DIR/status.after-install.json" ] && cp "$FAKE_DIR/status.after-install.json" "$FAKE_DIR/status.json" ;;
esac
exit "$(cat "$FAKE_DIR/code.$1" 2>/dev/null || echo 0)"
```

  O `GNOGLASS_INSTALL_SH` aponta para outro script falso, que grava `remove $*` em `$FAKE_DIR/calls.log`.

  `tests/app/fake-shell.js` (`gjs -m`):
  - é dono de `org.gnome.Shell` e de `org.gnome.SessionManager` no barramento de teste (`Gio.bus_own_name`);
  - exporta `/org/gnome/Shell` (`org.gnome.Shell.Extensions`: `GetExtensionInfo(s)→a{sv}` a partir de `FAKE_EXT_INFO` em JSON, números como `d` e strings como `s`; `EnableExtension(s)→b`), `/io/github/luancomputacao/GnoGlass` (`Restart()`) e `/org/gnome/SessionManager` (`Logout(u)`);
  - grava cada chamada em `$FAKE_DIR/shell-calls.log`;
  - roda até ser morto.

  `tests/app/ui-smoke.js` (`gjs -m`, um cenário por processo, escolhido por `SCENARIO`):
  1. cria `Adw.Application` (id de teste `io.github.luancomputacao.GnoGlass.Test`) e um `GnoGlassWindow` com `makePaths(<raiz do repo>)`;
  2. espera o `refresh()`;
  3. procura widgets pelo `name`, descendo a árvore (`get_first_child`/`get_next_sibling`);
  4. confere o cenário, grava a captura `$OUT/<cenário>.png` (como `tests/prefs/render.js`: `Gtk.WidgetPaintable` → `Gtk.Snapshot` → `get_renderer().render_texture` → `save_to_png`);
  5. imprime `APP-CHECK ok <cenário>` ou `APP-CHECK FALHOU <cenário>: …` e sai.

  | Cenário | Preparação | Confere |
  | :--- | :--- | :--- |
  | `panel-ok` | status instalado 0.2.0, `applied` `macos-dark`; `FAKE_EXT_INFO={"state":1,"version":2}`; `metadata.json` falso com `"version": 2` em `$XDG_DATA_HOME/gnome-shell/extensions/gnoglass@luancomputacao/`; x11 | página `page-panel`; nenhum `notice-*`; 10 `card-*`; só `check-macos-dark` visível; clicar `card-latte` grava `apply latte` em `calls.log`; desligar `switch-panel-blur` deixa `panel-blur` = false no GSettings; desligar `switch-round-windows` deixa `spin-corner-radius` insensível; `button-restart` sensível, e clicar nele grava `Restart` em `shell-calls.log` |
  | `activate-x11` | `FAKE_EXT_INFO={}`; x11 | `notice-activate` visível; `button-restart` insensível |
  | `update-wayland` | status com `version` 0.1.0; estado 1; wayland | `notice-update`; clicar `notice-update-button` grava `install`; `button-logout` visível, e clicar nele grava `Logout` |
  | `ext-error-pop` | `FAKE_EXT_INFO={"state":3,"error":"boom","version":2}`; `GNOGLASS_SYSTEM_EXT_DIR` com `pop-cosmic@system76.com/` | o texto de `notice-ext-error` contém `boom`; `switch-clock-right` insensível; `note-pop` visível |
  | `uninstall` | como `panel-ok` | `button-uninstall` abre `dialog-uninstall` (feche-o); `confirmUninstall()` grava `uninstall` e depois `remove --remove`; `page-removed` visível |
  | `not-installed` | `installed: false`; `status.after-install.json` com `applied: null` | `page-install`; clicar `button-install` grava `install` e depois `apply auto` |
  | `cli-error` | `status.fail` | `page-error`; clicar `button-retry` chama `status` de novo |

  `tests/app/run.sh`:
  - roda as 3 partes puras (`gjs -m`);
  - depois, para cada cenário, `dbus-run-session -- bash -c '<fake-shell em segundo plano>; xvfb-run -a -s "-screen 0 1400x1000x24" gjs -m tests/app/ui-smoke.js'`;
  - ambiente:
    - HOME/XDG isolados em `mktemp -d /tmp/gnoglass-app.XXXXXX` (com `trap` de limpeza);
    - `GSETTINGS_BACKEND=memory`;
    - `GSETTINGS_SCHEMA_DIR` = cópia compilada de `extension/schemas`;
    - `GSK_RENDERER=cairo`, `GDK_BACKEND=x11`, `unset WAYLAND_DISPLAY`;
    - `GIO_USE_VFS=local`, `GVFS_DISABLE_FUSE=1`, `LANGUAGE=en`;
    - `GNOGLASS_CLI=tests/app/fake-cli.sh`, `GNOGLASS_INSTALL_SH` = o script falso, `XDG_SESSION_TYPE` por cenário;
    - mate o fake-shell no fim de cada cenário;
  - as capturas vão para `$GNOGLASS_APP_SHOTS` (padrão: `$WORK/shots`, mantido se a variável vier definida);
  - termina com `APP-TESTS ok` se todos os `APP-CHECK` passarem e as partes puras derem ok. Senão, código 1.
- [ ] **Step 11:** `bash tests/app/run.sh` (defina `GNOGLASS_APP_SHOTS=/tmp/gnoglass-app-shots`). Esperado: `APP-TESTS ok`. **Abra as capturas** (Read nos PNG) e confira:
  - os cartões desenhados, com cores diferentes;
  - os textos sem corte;
  - a faixa de aviso visível nos cenários que a pedem.
- [ ] **Step 12:** commit `feat(app): GnoGlass app (panel, variant previews, notices, uninstall) with tests`.

---

### Task 4: Distribuição (`install.sh`, release, ferramenta de traduções, README)

Worktree `../gnoglass-wt/app-dist`, branch `app-dist`.

**Files:**
- Create: `install.sh`, `tools/release.sh`, `tools/i18n.sh`, `po/LINGUAS`, `po/gnoglass.pot`, `po/pt_BR.po`, `tests/test_install.sh`, `tests/test_i18n.sh`
- Modify: `README.md`, `CHANGELOG.md`, `docs/MAINTENANCE.md`

**Interfaces:**
- Consumes:
  - `bin/gnoglass install`, `status --json` (`"applied": null`) e `apply auto` (Task 1; aqui, só por um CLI falso);
  - `app/io.github.luancomputacao.GnoGlass.desktop.in` com `@APP_ROOT@` e `app/icons/io.github.luancomputacao.GnoGlass.svg` (Task 3; aqui, arquivos falsos nos testes).
- Produces:
  - `install.sh [--remove]`, com as variáveis `GNOGLASS_RELEASE_URL` e `GNOGLASS_NO_LAUNCH`, código de saída 1 nos erros próprios e o código do CLI quando o `install` falhar;
  - `tools/release.sh [--no-build]` → `build/release/{install.sh,gnoglass.tar.gz,gnoglass.tar.gz.sha256}`;
  - `tools/i18n.sh extract|update|compile <dest>|check` (`I18N_ROOT` muda a raiz; só testes).

- [ ] **Step 1: teste do instalador (falha).** Crie `tests/test_install.sh` (bash). Fixture:
  - `$WORK/gnoglass/`: `VERSION` (0.2.0), cópia do `install.sh` do repo, `COPYING`, `bin/gnoglass` falso e `palettes.json` do repo;
  - `app/io.github.luancomputacao.GnoGlass.desktop.in` com `Exec=gjs -m "@APP_ROOT@/app/main.js"`;
  - `app/icons/io.github.luancomputacao.GnoGlass.svg` (`<svg/>`);
  - `dist/GnoGlass-macOS-Dark/index.theme`.

  O `bin/gnoglass` falso grava os argumentos em `$FAKE_DIR/calls.log`, responde `status --json` a partir de `$FAKE_DIR/status.json` e sai com o código de `$FAKE_DIR/code.<cmd>`, se existir. Antes de cada caso, `status.json` = `{"installed": true, "version": "0.2.0", "applied": null, "gtk_theme": null, "ext_installed": true, "ext_enabled": true}`; `apply` grava `"applied": "macos-light"` nele.

  O tarball é `tar -C $WORK -czf $SRV/gnoglass.tar.gz gnoglass`, com `(cd $SRV && sha256sum gnoglass.tar.gz > gnoglass.tar.gz.sha256)`; o `install.sh` também vai para `$SRV`. O servidor é `python3 -m http.server --bind 127.0.0.1 0 --directory $SRV` em segundo plano; a porta sai do log dele, ou de uma porta escolhida antes pelo Python com `bind(('127.0.0.1', 0))`.

  Ambiente:
  - HOME/XDG isolados por caso, `GNOGLASS_NO_LAUNCH=1`;
  - `PATH` com um diretório de stubs na frente: um `gnome-shell` que imprime `GNOME Shell ${FAKE_SHELL_VERSION:-42.9}`.

  Casos:
  1. **README ao pé da letra:**
     - roda `sh -c "$(wget -qO- $URL/install.sh 2>/dev/null || curl -fsSL $URL/install.sh)"` com `GNOGLASS_RELEASE_URL=$URL`;
     - existem `$XDG_DATA_HOME/gnoglass/VERSION`, o `.desktop` (com `Exec=gjs -m "$XDG_DATA_HOME/gnoglass/app/main.js"`, sem `@APP_ROOT@`) e o ícone;
     - o `calls.log` tem `install`, `status --json` e `apply auto`, nessa ordem.
  2. **Sem `wget`:** um stub `wget` que sai com 1 → instala pelo `curl`.
  3. **Hash errado:** um `.sha256` com outro hash → código 1; não existem `$XDG_DATA_HOME/gnoglass`, o `.desktop` nem `$XDG_CACHE_HOME/gnoglass/dl`.
  4. **Shell fora do suporte:** `FAKE_SHELL_VERSION=41.0` e `45.0` → código 1, nada criado; a mensagem cita `42`.
  5. **Atualização:**
     - um 2º tarball com `VERSION` 0.2.1 e `status.json` com `"applied": "mocha"`;
     - depois de rodar, o payload tem `VERSION` 0.2.1 e o `calls.log` desta rodada **não** tem `apply auto`;
     - não sobram `.gnoglass.new` nem `.gnoglass.old`.
  6. **`--remove`:** com um arquivo-marcador em `$HOME/.themes/x`, `sh $XDG_DATA_HOME/gnoglass/install.sh --remove` remove o payload, o `.desktop` e o ícone, e o marcador continua lá.
  7. **Modo local:** extrai o tarball e roda `./install.sh` de dentro de `gnoglass/`, com `GNOGLASS_RELEASE_URL` apontando para uma porta fechada → instala.
  8. **Clone sem `dist/`:** uma pasta com `VERSION`, `install.sh` e `bin/gnoglass`, mas sem `dist/` → `./install.sh` sai com 1 e a mensagem cita `build`.
  9. **CLI ocupado:** `code.install` = 6 → o `install.sh` sai com 6 e não cria o `.desktop`.
  10. **Release:** só se `app/main.js` e `dist/` (10 variantes) existirem no repo; senão, imprime `SKIP release: …`. Roda `bash tools/release.sh --no-build` e confere:
      - os 3 arquivos em `build/release`;
      - `sha256sum -c`;
      - `tar -tzf` com `gnoglass/VERSION`, `gnoglass/install.sh`, `gnoglass/bin/gnoglass`, `gnoglass/app/main.js`, `gnoglass/extension/metadata.json`, `gnoglass/palettes.json` e `gnoglass/dist/GnoGlass-macOS-Dark/index.theme`;
      - nada de `gnoglass/.git`, `gnoglass/src`, `gnoglass/tests`.

  Cada caso imprime `ok N` ou `FALHOU N: …`; o fim é `INSTALL-TESTS ok` ou código 1.
- [ ] **Step 2:** `bash tests/test_install.sh`. Esperado: FALHA (o `install.sh` não existe).
- [ ] **Step 3: `install.sh`.** Implemente nesta estrutura. Todo o corpo fica em funções e só roda na última linha, o que protege contra um download cortado.

```sh
#!/bin/sh
# Instalador do GnoGlass: baixa o release (ou usa esta pasta), instala o app, o tema e a extensão, aplica uma
# variante na 1ª vez e abre o app. Sem sudo; tudo no HOME. Uso: install.sh [--remove]
# Só para testes: GNOGLASS_RELEASE_URL (base do download), GNOGLASS_NO_LAUNCH=1 (não abre o app).
set -eu

APP_ID=io.github.luancomputacao.GnoGlass
RELEASE_URL=${GNOGLASS_RELEASE_URL:-https://github.com/LuanComputacao/gnoglass/releases/latest/download}
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
PAYLOAD=$DATA/gnoglass
DESKTOP=$DATA/applications/$APP_ID.desktop
ICON=$DATA/icons/hicolor/scalable/apps/$APP_ID.svg
DL=${XDG_CACHE_HOME:-$HOME/.cache}/gnoglass/dl
ITEMS='VERSION install.sh COPYING bin app extension dist palettes.json locale'

t() { # t <inglês> <português>: segue o idioma do sistema
    case "${LANGUAGE:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in pt*) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac
}
die() { t "$1" "$2" | sed 's/^/GnoGlass: /' >&2; exit 1; }

fetch() { # fetch <url> <arquivo>: wget (Ubuntu/Debian) ou curl (Fedora)
    if command -v wget >/dev/null 2>&1 && wget -q -O "$2" "$1"; then return 0; fi
    command -v curl >/dev/null 2>&1 && curl -fsSL -o "$2" "$1"
}

check_requirements() {
    for bin in gnome-shell gjs tar gzip sha256sum; do
        command -v "$bin" >/dev/null 2>&1 ||
            die "missing $bin. GnoGlass needs GNOME Shell 42, 43 or 44." "falta $bin. O GnoGlass precisa do GNOME Shell 42, 43 ou 44."
    done
    major=$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9][0-9]*\).*/\1/p')
    case "$major" in
        42 | 43 | 44) ;;
        *) die "GNOME Shell ${major:-?} is not supported. GnoGlass needs GNOME Shell 42, 43 or 44." \
               "GNOME Shell ${major:-?} não é suportado. O GnoGlass precisa do GNOME Shell 42, 43 ou 44." ;;
    esac
}

find_source() { # define SRC: esta pasta (./install.sh de um tarball extraído ou clone compilado) ou o download
    SRC=
    case "$0" in
        install.sh | */install.sh)
            here=$(cd "$(dirname "$0")" && pwd)
            if [ -f "$here/VERSION" ] && [ -f "$here/bin/gnoglass" ]; then
                [ -d "$here/dist" ] || die "no compiled theme in $here/dist: run tests/build.sh first, or use the release." \
                                           "sem tema compilado em $here/dist: rode tests/build.sh antes, ou use o release."
                SRC=$here
                return 0
            fi ;;
    esac
    rm -rf "$DL" && mkdir -p "$DL"
    if ! fetch "$RELEASE_URL/gnoglass.tar.gz" "$DL/gnoglass.tar.gz" || ! fetch "$RELEASE_URL/gnoglass.tar.gz.sha256" "$DL/gnoglass.tar.gz.sha256"; then
        rm -rf "$DL"
        die "download failed. Without internet: get gnoglass.tar.gz from the Releases page, extract it and run ./install.sh inside the gnoglass folder." \
            "o download falhou. Sem internet: baixe o gnoglass.tar.gz na página de Releases, extraia e rode ./install.sh dentro da pasta gnoglass."
    fi
    if ! (cd "$DL" && sha256sum -c --status gnoglass.tar.gz.sha256); then
        rm -rf "$DL"
        die "the download is corrupt (checksum mismatch); nothing was changed. Try again." \
            "o download veio corrompido (checksum não bate); nada foi alterado. Tente de novo."
    fi
    tar -xzf "$DL/gnoglass.tar.gz" -C "$DL"
    SRC=$DL/gnoglass
}

install_payload() { # troca atômica: o app anterior fica intacto se algo falhar antes do último mv
    [ "$SRC" = "$PAYLOAD" ] && return 0
    mkdir -p "$DATA"
    rm -rf "$DATA/.gnoglass.new" "$DATA/.gnoglass.old"
    mkdir "$DATA/.gnoglass.new"
    for item in $ITEMS; do
        [ -e "$SRC/$item" ] && cp -a "$SRC/$item" "$DATA/.gnoglass.new/"
    done
    [ -d "$PAYLOAD" ] && mv "$PAYLOAD" "$DATA/.gnoglass.old"
    mv "$DATA/.gnoglass.new" "$PAYLOAD"
    rm -rf "$DATA/.gnoglass.old" "$DL"
}

main() {
    if [ "${1:-}" = --remove ]; then
        rm -rf "$PAYLOAD" "$DATA/.gnoglass.new" "$DATA/.gnoglass.old"
        rm -f "$DESKTOP" "$ICON"
        t "The GnoGlass app was removed." "O app GnoGlass foi removido."
        return 0
    fi
    check_requirements
    find_source
    install_payload
    cli=$PAYLOAD/bin/gnoglass
    "$cli" install || exit $?
    if "$cli" status --json | grep -q '"applied": null'; then
        "$cli" apply auto || t "warning: could not apply a variant; pick one in the GnoGlass app." \
                               "aviso: não deu para aplicar uma variante; escolha uma no app GnoGlass." >&2
    fi
    mkdir -p "$(dirname "$DESKTOP")" "$(dirname "$ICON")"
    # shortcut: um caminho com | ou & quebra o sed; HOME assim é raro (trocar por awk se aparecer)
    sed "s|@APP_ROOT@|$PAYLOAD|g" "$PAYLOAD/app/$APP_ID.desktop.in" > "$DESKTOP.tmp" && mv "$DESKTOP.tmp" "$DESKTOP"
    cp "$PAYLOAD/app/icons/$APP_ID.svg" "$ICON"
    command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$DATA/applications" 2>/dev/null || true
    t "GnoGlass $(cat "$PAYLOAD/VERSION") installed." "GnoGlass $(cat "$PAYLOAD/VERSION") instalado."
    if [ "${XDG_SESSION_TYPE:-}" = wayland ]; then
        t "Last step: log out and back in so the top bar changes too." "Último passo: saia da sessão e entre de novo para a barra superior mudar também."
    else
        t "Last step: press Alt+F2, type r and press Enter so the top bar changes too." "Último passo: aperte Alt+F2, digite r e Enter para a barra superior mudar também."
    fi
    if [ -z "${GNOGLASS_NO_LAUNCH:-}" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
        setsid gio launch "$DESKTOP" </dev/null >/dev/null 2>&1 &
    else
        t "Open GnoGlass from the applications menu." "Abra o GnoGlass pelo menu de aplicativos."
    fi
}

main "$@"
```

- [ ] **Step 4:** `bash tests/test_install.sh` (casos 1–9; o 10 pode dar SKIP) e `dash -n install.sh`. Se existir `checkbashisms`, rode `checkbashisms install.sh`. Esperado: `INSTALL-TESTS ok`.
- [ ] **Step 5: `tools/i18n.sh` e teste (teste primeiro).**

  `tests/test_i18n.sh` monta uma árvore de fixture em `mktemp -d` com:
  - `app/a.js` com `_('Hello app')`;
  - `extension/b.js` com `_('Hello ext')`;
  - `bin/gnoglass` com `_('Hello cli')`;
  - `palettes.json` com uma variante cujo `label` é `Fixture Label`;
  - `po/LINGUAS` com `pt_BR`.

  Com `I18N_ROOT=<fixture>`:
  1. `tools/i18n.sh extract` gera o `po/gnoglass.pot` com os 4 msgids;
  2. crie o `po/pt_BR.po` (`msginit --no-translator -l pt_BR`) e traduza os 4 com Python;
  3. `check` passa;
  4. `compile $tmp/loc` gera `$tmp/loc/pt_BR/LC_MESSAGES/gnoglass.mo`;
  5. acrescente `_('New string')` em `app/a.js` → `check` falha (`.pot` desatualizado);
  6. rode `extract` e `update` → `check` falha (string sem tradução);
  7. marque uma entrada como `#, fuzzy` → `check` falha.

  Imprime `I18N-TESTS ok`.

  `tools/i18n.sh` (bash, `set -euo pipefail`, `ROOT=${I18N_ROOT:-<repo>}`):
  - **`extract`:**
    1. gera o `po/.labels.js` com `N_("<label>");` por variante, a partir do `palettes.json` (via `python3` + `json.dumps`);
    2. roda `xgettext -o po/gnoglass.pot --from-code=UTF-8 --add-location=file --sort-output --package-name=gnoglass -L JavaScript -k_ -kN_` sobre `app/*.js extension/*.js po/.labels.js` (globs que não casam são ignorados);
    3. depois, `xgettext -j` com `-L Python` sobre `bin/gnoglass`;
    4. apaga o `po/.labels.js`.
  - **`update`:** `msgmerge -q --update --backup=none po/<lang>.po po/gnoglass.pot` para cada idioma do `po/LINGUAS`.
  - **`compile <dest>`:** `msgfmt --check -o <dest>/<lang>/LC_MESSAGES/gnoglass.mo po/<lang>.po`.
  - **`check`:**
    - gera o `.pot` num arquivo temporário e o compara com `po/gnoglass.pot`, ignorando a linha `POT-Creation-Date`;
    - para cada idioma, falha se `msgfmt --check --statistics -o /dev/null` mencionar `untranslated` ou `fuzzy`, ou se `msgcmp po/<lang>.po po/gnoglass.pot` falhar.

  Rode `bash tests/test_i18n.sh`. Esperado: `I18N-TESTS ok`.
- [ ] **Step 6: `po/`.**
  - `po/LINGUAS` com `pt_BR`;
  - `po/gnoglass.pot` gerado por `tools/i18n.sh extract` no repo; neste ramo ele só tem o que já usa `_()`, e a Task 5 o regenera;
  - `po/pt_BR.po` criado por `msginit --no-translator -l pt_BR -i po/gnoglass.pot -o po/pt_BR.po`, com o cabeçalho `Content-Type: text/plain; charset=UTF-8`.

  As traduções são da Task 5.
- [ ] **Step 7: `tools/release.sh`.**
  1. Sem `--no-build`, roda `SASSC=${SASSC:-sassc} bash tests/build.sh`.
  2. Confere que `VERSION` = `version-name` do `extension/metadata.json`; senão, sai com 1.
  3. Confere que `dist/` tem as 10 pastas do `palettes.json`.
  4. Monta `build/release/stage/gnoglass/`:
     - copia `VERSION`, `install.sh`, `COPYING`, `bin/`, `app/`, `extension/`, `palettes.json` e só as pastas de `dist/` listadas no `palettes.json`;
     - roda `tools/i18n.sh compile <stage>/gnoglass/locale` e copia `locale/` para `<stage>/gnoglass/extension/locale/`.
  5. `tar -C build/release/stage -czf build/release/gnoglass.tar.gz gnoglass`.
  6. `(cd build/release && sha256sum gnoglass.tar.gz > gnoglass.tar.gz.sha256)`.
  7. `cp install.sh build/release/`.
  8. Apaga o `stage` e imprime os 3 caminhos.

  O caso 10 do `test_install.sh` cobre isto depois do merge.
- [ ] **Step 8: README.** A seção "Instalação" vira "Instalar" e fica **logo depois do parágrafo de abertura**, antes das imagens, com este texto:

````markdown
## Instalar

Cole no terminal e aperte Enter:

```sh
sh -c "$(wget -qO- https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh 2>/dev/null || curl -fsSL https://github.com/LuanComputacao/gnoglass/releases/latest/download/install.sh)"
```

Pronto. O comando baixa o GnoGlass, instala o tema e a extensão, aplica o macOS Claro ou Escuro (conforme o modo do seu sistema) e abre o app **GnoGlass**, que fica no menu de aplicativos. A barra superior muda depois de um último passo, que o próprio comando mostra: no X11, `Alt+F2`, digite `r` e Enter; no Wayland, saia da sessão e entre de novo.

Não precisa de `sudo`. Funciona no Ubuntu, Pop!_OS, Debian e Fedora com GNOME 42, 43 ou 44.

*English: paste the command above in a terminal and press Enter. It installs GnoGlass, applies a light or dark variant that matches your system, and opens the GnoGlass app.*

- **Atualizar:** rode o mesmo comando.
- **Sem internet na hora de instalar:** baixe o `gnoglass.tar.gz` em [Releases](https://github.com/LuanComputacao/gnoglass/releases), extraia e rode `./install.sh` dentro da pasta `gnoglass`.
- **Desinstalar:** no app GnoGlass, em Sistema → Desinstalar o GnoGlass. O tema anterior volta.
````

  Ajuste o resto do README:
  - **"Trocar de variante":** primeiro o app GnoGlass; depois o terminal (`gnoglass apply <id>`, incluindo `auto`) e a paleta.
  - **"Requisitos":** para usar, só o GNOME 42–44; para compilar, `sassc`.
  - **"Compilar do código":** os comandos antigos (`./build.sh && bin/gnoglass install`) e `./install.sh` dentro do clone compilado.
  - **"Desinstalação":** o app e o `gnoglass uninstall`.
  - **"Códigos de saída do comando":** continua igual.
- [ ] **Step 9:** `CHANGELOG.md` ganha `## 0.2.0 — não publicada` com:
  - o comando de instalação;
  - o app GnoGlass;
  - `status --json`, `apply auto`, a extensão ligada no install;
  - `Restart()` por D-Bus;
  - as preferências da extensão abrindo o app;
  - inglês + pt_BR.

  `docs/MAINTENANCE.md` ganha "Publicar um release":
  1. subir `VERSION` e o `version` + `version-name` do `metadata.json`;
  2. trocar "não publicada" pela data no `CHANGELOG`;
  3. `bash tools/i18n.sh check`;
  4. commit, `git tag vX.Y.Z`, `git push origin master vX.Y.Z`. O job de release do CI cria o release com os 3 arquivos.
- [ ] **Step 10:** commit `feat: one-command installer, release and translation tooling, README install section`.

---

### Task 5: Integração (traduções pt_BR, testes ponta a ponta locais, CI)

Depois do merge de `app-cli`, `app-ext`, `app-ui` e `app-dist` no `master` (feito pelo controlador). Worktree `../gnoglass-wt/app-int`, branch `app-int`.

**Files:**
- Modify: `po/gnoglass.pot`, `po/pt_BR.po`, `tests/run-cli-tests.sh`, `tests/test_cli.py`, `tests/app/run.sh`, `tests/app/ui-smoke.js`, `tests/test_install.sh`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: tudo das tarefas 1–4.
- Produces: `tools/i18n.sh check` passando no repo; CI com os jobs `test` e `release`.

- [ ] **Step 1: traduções.**
  1. `bash tools/i18n.sh extract && bash tools/i18n.sh update`.
  2. Traduza **todas** as entradas do `po/pt_BR.po` para português do Brasil, com acentos.
  3. Onde já havia texto em português antes da v0.2.0, reaproveite-o ao pé da letra. Referências:
     - `git show e72e1578:bin/` (o CLI);
     - `git show e72e1578:extension/prefs.js` (rótulos das prefs);
     - `git show e72e1578:extension/extension.js` (notificações);
     - `git show e72e1578:palettes.json` (rótulos das variantes).
  4. Strings novas: tom do README, frases curtas, sem gerúndio desnecessário. Exemplos: `Open GnoGlass` → `Abrir o GnoGlass`; `Uninstall GnoGlass` → `Desinstalar o GnoGlass`.
- [ ] **Step 2:** `bash tools/i18n.sh check`. Esperado: sai com 0.
- [ ] **Step 3: testes pt_BR.**
  - `tests/run-cli-tests.sh` compila as traduções antes (`bash tools/i18n.sh compile "$ROOT/locale"`) e exporta `GNOGLASS_LOCALE=$ROOT/locale`.
  - Em `tests/test_cli.py`, inclua:

```python
    def test_messages_pt_br(self):
        r = run('apply', 'nope', check=False, LANGUAGE='pt_BR')
        self.assertEqual(r.returncode, 3)
        self.assertIn('variante desconhecida', r.stderr)
```

  - `tests/app/run.sh` compila para `$WORK/locale` e roda o cenário novo `pt-br` (`LANGUAGE=pt_BR`, `GNOGLASS_LOCALE_DIR=$WORK/locale`), que confere o rótulo do grupo `Effects` traduzido (`Efeitos`) e o texto de um cartão (`macOS Escuro (Azul)`).
- [ ] **Step 4: ponta a ponta local com o CLI real** (caso 11 do `tests/test_install.sh`), dentro de `dbus-run-session` com `XDG_RUNTIME_DIR` próprio, como no `run-cli-tests.sh`:
  1. monte um payload com o `bin/gnoglass`, o `extension/`, o `app/`, o `palettes.json` e o `VERSION` reais, e um `dist/` mínimo com `GnoGlass-macOS-Light` e `GnoGlass-macOS-Dark` (como o fixture do `test_cli.py`: `gtk-3.0/gtk.css`, `gtk-4.0/gtk.css`, `index.theme`, `colors.json`, `assets/`);
  2. grave `color-scheme` = `'prefer-dark'` no dconf de teste;
  3. rode `./install.sh` no modo local e confira:
     - `~/.themes/GnoGlass-macOS-Dark` existe;
     - `status --json` dá `"applied": "macos-dark"` e `"ext_enabled": true`;
     - o `.desktop` existe.
  4. desinstale (`gnoglass uninstall` e `install.sh --remove`) e confira que `gtk-theme` voltou ao valor de antes.
- [ ] **Step 5:** confira que o caso 10 (release) **rodou**, sem SKIP: copie ou compile o `dist/` antes.
- [ ] **Step 6: CI.** Em `.github/workflows/ci.yml`:
  - **dependências:** acrescente `gjs gir1.2-gtk-4.0 gir1.2-adw-1 xvfb gettext`;
  - **passos do job `test`:** build, `run-cli-tests.sh`, `bash tests/test_install.sh`, `bash tests/test_i18n.sh`, `bash tools/i18n.sh check`, `bash tests/app/run.sh`;
  - **job `release`:**

```yaml
  release:
    if: startsWith(github.ref, 'refs/tags/v')
    needs: test
    runs-on: ubuntu-22.04
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - name: Dependências
        run: sudo apt-get update && sudo apt-get install -y sassc gettext python3
      - name: Versão da tag
        run: test "${GITHUB_REF_NAME}" = "v$(cat VERSION)"
      - name: Pacote
        run: SASSC=sassc bash tools/release.sh
      - name: Publicar
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          notes=$(awk -v v="## $(cat VERSION)" 'index($0, v) == 1 {on=1; next} /^## / {on=0} on' CHANGELOG.md)
          gh release create "$GITHUB_REF_NAME" build/release/install.sh build/release/gnoglass.tar.gz build/release/gnoglass.tar.gz.sha256 \
            --title "GnoGlass $(cat VERSION)" --notes "$notes"
```

  Valide o YAML com `/usr/bin/python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"`.
- [ ] **Step 7: bateria completa** (anote o resultado de cada um no relatório):
  - `SASSC=/tmp/gnoglass-venv/bin/pysassc bash tests/build.sh`;
  - `python3 tests/test_palette.py`;
  - `bash tests/run-cli-tests.sh`;
  - `bash tests/test_install.sh`;
  - `bash tests/test_i18n.sh`;
  - `bash tools/i18n.sh check`;
  - `bash tests/app/run.sh`;
  - `bash tests/prefs.sh`;
  - `bash tests/nested.sh tests/harness/{shell,glass,corners,restart}.js`, um por vez.

  Esperado: tudo ok. No fim, nenhum processo de teste órfão (`ps -ef | grep '[d]bus-daemon --nofork'` só com os barramentos da sessão real).
- [ ] **Step 8:** commit `feat: pt_BR translation, end-to-end install test, CI runs the app and installer tests and publishes releases`.

---

### Task 6: Ponta a ponta nas VMs

Depois da Task 5, no `master`, numa worktree `../gnoglass-wt/app-vm`, branch `app-vm`. **Uma VM por vez.**

**Files:**
- Create: `tests/vm/app-e2e.sh`
- Modify: `tests/vm/README.md`

**Interfaces:**
- Consumes:
  - `tools/release.sh --no-build`;
  - o `lib.sh` das VMs (`vm_ssh`, `vm_rsync`, o overlay novo, a checagem de disco, o reinício de sessão pelo gdm que o `run.sh` já usa);
  - `qmp.py` (screendump).
- Produces: `bash tests/vm/app-e2e.sh <f44|deb43|u42>` → `gnoglass-vm/runs/app-<vm>-<data-hora>/summary.txt` com um PASS/FAIL por checagem e as capturas.

- [ ] **Step 1:** leia `tests/vm/README.md`, `tests/vm/lib.sh` e a função `session()` do `tests/vm/run.sh`; reuse o boot, o reinício pelo gdm e a espera do Shell sem duplicar código (extraia para o `lib.sh` o que for preciso).
- [ ] **Step 2: `tests/vm/app-e2e.sh <vm>`.**
  1. **No host:** `bash tools/release.sh --no-build` (o `dist/` precisa estar compilado).
  2. **Sobe a VM** com overlay novo e copia `build/release/` para `~/release` na VM.
  3. **Na VM, como `glass`:** `python3 -m http.server --bind 127.0.0.1 8765 --directory ~/release` em segundo plano.
  4. **Modo do sistema**, com `gsettings` no barramento da sessão (`DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus`):
     - `u42`: `color-scheme` = `prefer-dark` → espera `macos-dark`;
     - `deb43` e `f44`: `default` → espera `macos-light`.

     Guarde o `gtk-theme` de antes.
  5. **O comando do README, ao pé da letra, só com a URL trocada:**

     ```sh
     GNOGLASS_RELEASE_URL=http://127.0.0.1:8765 sh -c "$(wget -qO- http://127.0.0.1:8765/install.sh 2>/dev/null || curl -fsSL http://127.0.0.1:8765/install.sh)"
     ```

     Checagens (cada uma vira linha PASS/FAIL):
     - **`install-rc`:** código 0;
     - **`auto-variant`:** `status --json` com o `applied` esperado;
     - **`desktop`:** o `.desktop` existe.
  6. **Reinicia a sessão** pelo gdm, como o `run.sh`, e espera o Shell. Checagem **`ext-enabled`:**

     ```sh
     gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
       --method org.gnome.Shell.Extensions.GetExtensionInfo gnoglass@luancomputacao
     ```

     Precisa conter `'state': <1.0>`.
  7. **Abre o app na sessão** com `gio launch`: no x11, `DISPLAY=:0`; nas outras, `WAYLAND_DISPLAY=wayland-0` + o barramento da sessão. Espera 5 s, tira o screendump (QMP) para `shots/app-panel.png` e confere:
     - **`app-running`:** o processo `gjs` com `app/main.js` está vivo;
     - **`app-no-js-error`:** `journalctl --user -b` sem `JS ERROR` vindo do app.
  8. **Só no `u42`:**
     1. abre um `xterm`;
     2. chama `Restart` (`gdbus call --session --dest org.gnome.Shell --object-path /io/github/luancomputacao/GnoGlass --method io.github.luancomputacao.GnoGlass.Restart`);
     3. espera o Shell voltar (`GetExtensionInfo` com state 1).

     Checagens:
     - **`restart-keeps-windows`:** o `xterm` continua lá (`xdotool search --class xterm` dentro da VM);
     - **`restart-ext-enabled`:** a extensão continua ENABLED.
  9. **Desinstala:** `~/.local/share/gnoglass/bin/gnoglass uninstall` e `sh ~/.local/share/gnoglass/install.sh --remove`. Checagens:
     - **`uninstall-restores-gtk`:** `gtk-theme` volta ao valor de antes;
     - **`uninstall-removes-app`:** sem payload nem `.desktop`.
  10. **Desliga a VM** e apaga o overlay.
- [ ] **Step 3:** rode `bash tests/vm/app-e2e.sh u42`, depois `deb43`, depois `f44`. Esperado: todas as checagens PASS.

  Se a VM não tiver o `gir1.2-adw-1`/`libadwaita`, o `gjs`, o `wget` ou o `curl`, **não** instale por conta própria para fazer passar. Reporte como achado (o comando foi desenhado para o que vem de fábrica). As imagens das VMs são mínimas, então essa falta pode ser do ambiente.

  Abra as capturas do app (Read) e descreva o que aparece.
- [ ] **Step 4:** documente o `app-e2e.sh` no `tests/vm/README.md`.
- [ ] **Step 5:** commit `test(vm): end-to-end install, auto variant, restart and uninstall on u42, deb43 and f44`.

---

### Revisão final (controlador)

Revisão de toda a branch desde `e72e1578` contra a spec, em opus/high:
- segurança do `install.sh` (download, hash, `rm -rf` só em caminhos nossos);
- libadwaita 1.1;
- strings fora do gettext;
- testes que não provam o que dizem.

Depois:
1. uma rodada de correções e uma re-revisão com escopo;
2. **pedir ao usuário** para enviar o `master` e a tag `v0.2.0`, que publicam o release e fazem o comando do README funcionar. Sem esse release, o comando do README dá 404.
