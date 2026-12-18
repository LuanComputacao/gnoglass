/* exported init, enable, disable */

const {Gio, GLib, GObject, Shell} = imports.gi;
const Main = imports.ui.main;
const Config = imports.misc.config;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();
const {VARIANTS} = Me.imports.variants;
const {Effects} = Me.imports.effects;
const {RoundedCorners} = Me.imports.roundedCorners;
const {RestartService} = Me.imports.restart;
const _ = imports.gettext.domain('glass-theme').gettext;

// Os testes apontam para dist/ e desligam o CLI; no uso normal vale ~/.themes.
const THEMES_DIR = GLib.getenv('GLASS_THEME_THEMES_DIR') || GLib.build_filenamev([GLib.get_home_dir(), '.themes']);
// let: o harness de tests/nested.sh reatribui os dois para exercitar o apply real.
let NO_APPLY = GLib.getenv('GLASS_THEME_NO_APPLY') === '1';
let WATCHDOG_SECONDS = parseInt(GLib.getenv('GLASS_THEME_WATCHDOG_SECONDS') || '120', 10); // teste: prazo curto
let CLI = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'glass-theme']);
const MANIFEST = GLib.build_filenamev([
    GLib.getenv('XDG_STATE_HOME') || GLib.build_filenamev([GLib.get_home_dir(), '.local', 'state']),
    'glass-theme', 'manifest.json']);
const POP_COSMIC = 'pop-cosmic@system76.com';
const COSMIC_WORKSPACES = 'cosmic-workspaces@system76.com';

// Avisos no máximo uma vez por sessão do Shell: sobrevivem a disable()/enable() (bloqueio de tela).
let _warnedMissing = false;
let _warnedError = false;

class GlassThemeExtension {
    constructor() {
        this._settings = null;
        this._restart = null;
        this._signals = [];
        this._prevStylesheet = null;
        this._themeLoaded = false;
        this._blur = null;
        this._effects = null;
        this._effectsStartupId = 0;
        this._corners = null;
        this._clock = null;
        this._clockIdle = 0;
        this._startupId = 0;
        this._variantSignal = 0;
        this._monitor = null;
        this._monitorId = 0;
        this._extSignal = 0;
        this._popStyled = [];
        this._gen = 0; // sobe a cada disable(): o resultado de um apply de antes dele é descartado
        this._pending = null;
        this._running = false;
        this._watchdogs = new Set(); // vigias dos applies em andamento
    }

    enable() {
        this._settings = ExtensionUtils.getSettings();
        this._prevStylesheet = Main.getThemeStylesheet();
        try {
            this._enable();
        } catch (e) {
            this.disable(); // o Shell não chama disable() de quem lançou no enable(): desfaz o que já foi feito
            throw e;
        }
    }

    _enable() {
        try {
            this._restart = new RestartService();
            this._restart.export();
        } catch (e) {
            logError(e, 'glass-theme: Restart() no D-Bus'); // sem o D-Bus o tema continua
            this._restart = null;
        }
        // Sinais antes de qualquer retorno antecipado: instalar o tema depois e trocar a variante
        // nas prefs tem de funcionar sem reabilitar a extensão.
        this._variantSignal = this._settings.connect('changed::variant', () => this._onVariantChanged());
        this._signals = [
            this._variantSignal,
            this._settings.connect('changed::panel-blur', () => this._syncBlur()),
            this._settings.connect('changed::clock-right', () => this._syncClock()),
            this._settings.connect('changed::round-windows', () => this._syncCorners()),
        ];

        // O CLI manda: se o terminal aplicou outra variante, a extensão a adota (sem reaplicar nem
        // disparar o apply), agora e a cada mudança do manifesto. Manifesto ausente (CLI não
        // instalado ou desinstalado) = nada a reconciliar.
        const manifest = this._readManifest();
        this._adoptManifest(manifest);
        try {
            this._monitor = Gio.File.new_for_path(MANIFEST).monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._monitorId = this._monitor.connect('changed', () => {
                if (this._adoptManifest(this._readManifest()) && this._loadTheme())
                    this._decorate();
            });
        } catch (e) {
            logError(e, 'glass-theme: monitor do manifesto'); // sem monitor, o apply do terminal só vale no próximo enable()
        }
        // O estado do pop-cosmic e do cosmic-workspaces muda ao vivo (o usuário os liga e desliga).
        this._extSignal = Main.extensionManager.connect('extension-state-changed', (_m, ext) => {
            if (ext.uuid === COSMIC_WORKSPACES)
                this._syncPop();
            if (ext.uuid === POP_COSMIC)
                this._syncClock();
        });

        if (!this._loadTheme())
            return;
        this._decorate();
        if (manifest && !manifest.applied)
            this._apply(this._variant(), false);
    }

    disable() {
        // O apply em andamento não é morto (deixaria o CLI pela metade): _running segura o próximo
        // até ele sair, e _gen faz o resultado dele ser descartado.
        this._restart?.unexport();
        this._restart = null;
        this._gen++;
        this._pending = null;
        for (const clear of [...this._watchdogs])
            clear();
        if (this._extSignal)
            Main.extensionManager.disconnect(this._extSignal);
        this._extSignal = 0;
        if (this._monitorId)
            this._monitor.disconnect(this._monitorId);
        this._monitor?.cancel();
        this._monitor = null;
        this._monitorId = 0;
        for (const id of this._signals)
            this._settings.disconnect(id);
        this._signals = [];

        if (this._effectsStartupId)
            Main.layoutManager.disconnect(this._effectsStartupId);
        this._effectsStartupId = 0;
        this._effects?.destroy();
        this._effects = null;
        this._removeCorners();
        this._removeBlur();
        this._restoreClock();
        if (this._themeLoaded) {
            // Só o CSS do Shell: o GTK continua como o CLI deixou.
            Main.setThemeStylesheet(this._prevStylesheet ? this._prevStylesheet.get_path() : null);
            Main.loadTheme();
        }
        this._themeLoaded = false;
        this._prevStylesheet = null;
        this._settings = null;
        this._unstylePop();
    }

    _decorate() {
        this._syncPop();
        this._syncEffects();
        this._syncBlur();
        this._syncClock();
        this._syncCorners();
    }

    _extOn(uuid) {
        return Main.extensionManager.lookup(uuid)?.state === ExtensionUtils.ExtensionState.ENABLED;
    }

    // Miniaturas da visão geral do cosmic-workspaces (caixa e indicador laranja do espaço ativo) na cor
    // do tema. A folha da extensão vence a do tema em toda propriedade em comum, com qualquer
    // especificidade e até com !important, então a cor vai em estilo linha, só com ele ativo.
    _syncPop() {
        this._unstylePop();
        if (!this._themeLoaded || !this._extOn(COSMIC_WORKSPACES))
            return;
        const box = Main.overview._overview?._controls?._thumbnailsBox;
        const dir = VARIANTS.find(v => v.id === this._variant())?.dir;
        let c = null;
        try {
            c = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([THEMES_DIR, dir, 'colors.json']))[1]));
        } catch (e) {
            return; // sem colors.json o laranja do Pop fica
        }
        if (!box)
            return;
        const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ');
        box.set_style(`color: ${c.text}; background-color: rgba(${rgb(c.base)}, 0.65); border-radius: 18px;`);
        this._popStyled = [box];
        if (box._indicator) {
            box._indicator.set_style(`border-color: ${c.selected_bg};`);
            this._popStyled.push(box._indicator);
        }
    }

    _unstylePop() {
        for (const actor of this._popStyled) {
            try {
                actor.set_style(null);
            } catch (e) {
                // o ator já foi destruído (o cosmic-workspaces foi desligado)
            }
        }
        this._popStyled = [];
    }

    // Construtor à prova de exceção: uma falha nos cantos não derruba o resto da extensão.
    _syncCorners() {
        if (!this._settings.get_boolean('round-windows')) {
            this._removeCorners();
            return;
        }
        if (this._corners)
            return;
        try {
            this._corners = new RoundedCorners();
            this._corners.enable(this._settings);
        } catch (e) {
            logError(e, 'glass-theme: cantos arredondados');
            this._removeCorners();
        }
    }

    _removeCorners() {
        try {
            this._corners?.disable();
        } catch (e) {
            logError(e, 'glass-theme: cantos arredondados');
        }
        this._corners = null;
    }

    // Os efeitos medem posições de tela: esperam o fim da animação de entrada do Shell.
    _syncEffects() {
        if (this._effects)
            return;
        if (!Main.layoutManager._startingUp) {
            this._effects = new Effects(this._settings);
        } else if (!this._effectsStartupId) {
            this._effectsStartupId = Main.layoutManager.connect('startup-complete', () => {
                Main.layoutManager.disconnect(this._effectsStartupId);
                this._effectsStartupId = 0;
                if (this._settings && !this._effects)
                    this._effects = new Effects(this._settings);
            });
        }
    }

    _variant() {
        return this._settings.get_string('variant');
    }

    // PACKAGE_VERSION é "42.9"; 44 e acima usam o CSS do 44, o resto usa o do 42.
    _shellDir() {
        return parseInt(Config.PACKAGE_VERSION.split('.')[0]) >= 44 ? '44' : '42';
    }

    _cssPath(id) {
        const variant = VARIANTS.find(v => v.id === id);
        return variant
            ? GLib.build_filenamev([THEMES_DIR, variant.dir, 'gnome-shell', this._shellDir(), 'gnome-shell.css'])
            : null;
    }

    // Aplica o CSS da variante atual no Shell. Falso (com aviso) se o tema não está instalado.
    _loadTheme() {
        const path = this._cssPath(this._variant());
        if (!path || !GLib.file_test(path, GLib.FileTest.EXISTS)) {
            if (!_warnedMissing)
                Main.notify('Glass', _('Glass is not installed. Open the GnoGlass app or run the install command again.'));
            _warnedMissing = true;
            return false;
        }
        Main.setThemeStylesheet(path);
        Main.loadTheme();
        this._themeLoaded = true;
        return true;
    }

    // Adota a variante que o CLI aplicou, sem disparar o apply. Verdadeiro se a variante mudou.
    // Com um apply nosso em andamento o manifesto é regravado com a variante antiga: não reverte.
    _adoptManifest(manifest) {
        const applied = manifest?.applied;
        if (this._running || this._pending || !applied || applied === this._variant() || !VARIANTS.some(v => v.id === applied))
            return false;
        GObject.signal_handler_block(this._settings, this._variantSignal);
        this._settings.set_string('variant', applied);
        GObject.signal_handler_unblock(this._settings, this._variantSignal);
        return true;
    }

    _readManifest() {
        try {
            const [ok, bytes] = GLib.file_get_contents(MANIFEST);
            return ok ? JSON.parse(new TextDecoder().decode(bytes)) : null;
        } catch (e) {
            return null; // ausente ou ilegível = nada aplicado
        }
    }

    _onVariantChanged() {
        if (this._apply(this._variant(), true))
            return;
        if (this._loadTheme())
            this._decorate(); // idempotente; cobre o tema instalado depois do enable()
    }

    // glass-theme apply <id>, sem bloquear o Shell. Falso se não houve subprocesso (NO_APPLY).
    // Um apply por vez: pedidos que chegam enquanto um roda viram um só (o último), e só o último
    // recarrega o CSS ou avisa; o resultado do que ficou velho é descartado.
    _apply(id, reloadAfter) {
        if (NO_APPLY)
            return false;
        this._pending = {id, reloadAfter: reloadAfter || !!this._pending?.reloadAfter}; // o pedido novo não cancela o recarregamento do velho
        if (!this._running)
            this._runPending();
        return true;
    }

    _runPending() {
        const {id, reloadAfter} = this._pending;
        const gen = this._gen;
        this._pending = null;
        this._running = true;
        // Vigia: um CLI travado não prende _running para sempre. Não mata o processo (R22); o _gen
        // descarta o resultado tardio.
        let watchdog = 0;
        const clear = () => {
            if (watchdog)
                GLib.source_remove(watchdog);
            watchdog = 0;
            this._watchdogs.delete(clear);
        };
        let expired = false;
        const done = () => {
            clear();
            if (expired)
                return false; // o vigia já soltou _running e seguiu a fila
            this._running = false;
            if (this._pending) {
                this._runPending();
                return false;
            }
            return gen === this._gen; // falso se houve disable() desde o início
        };
        watchdog = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, WATCHDOG_SECONDS, () => {
            watchdog = 0;
            expired = true;
            this._watchdogs.delete(clear);
            this._gen++; // o resultado tardio deste apply é descartado
            this._warnError(_('glass-theme apply took more than %s s; moving on without waiting').replace('%s', () => WATCHDOG_SECONDS));
            this._running = false;
            if (this._pending)
                this._runPending();
            return GLib.SOURCE_REMOVE;
        });
        this._watchdogs.add(clear);
        try {
            const proc = new Gio.Subprocess({argv: [CLI, 'apply', id], flags: Gio.SubprocessFlags.STDERR_PIPE});
            proc.init(null);
            // Sem cancellable: o processo sai sozinho, e _running só cai depois disso (um apply por vez).
            proc.communicate_utf8_async(null, null, (p, res) => {
                try {
                    const [, , stderr] = p.communicate_utf8_finish(res);
                    if (!done())
                        return;
                    if (p.get_successful()) {
                        if (reloadAfter)
                            this._loadTheme() && this._decorate();
                    } else {
                        this._warnError(stderr.trim() || _('glass-theme apply failed'));
                    }
                } catch (e) {
                    if (done())
                        this._warnError(e.message);
                }
            });
        } catch (e) {
            // Sem o CLI o Shell ainda troca de CSS: carrega direto do tema instalado.
            if (done()) {
                this._warnError(_('Could not run glass-theme: %s').replace('%s', () => e.message));
                if (reloadAfter && this._loadTheme())
                    this._decorate();
            }
        }
    }

    _warnError(msg) {
        if (!_warnedError)
            Main.notify('Glass', msg);
        _warnedError = true;
    }

    _syncBlur() {
        if (!this._settings.get_boolean('panel-blur') || typeof Shell.BlurEffect === 'undefined') {
            this._removeBlur();
            return;
        }
        if (this._blur)
            return;
        this._blur = new Shell.BlurEffect({mode: Shell.BlurMode.BACKGROUND, sigma: 30, brightness: 0.9});
        Main.panel.add_effect(this._blur);
    }

    _removeBlur() {
        if (!this._blur)
            return;
        Main.panel.remove_effect(this._blur);
        this._blur = null;
    }

    // Relógio no começo da caixa da direita; guarda onde estava para devolver. O pop-cosmic
    // reposiciona o relógio ao iniciar e a cada mudança dele, então esperamos o início do Shell
    // e refazemos o posicionamento (fora do callback) quando o pai mudar.
    _syncClock() {
        if (!this._settings.get_boolean('clock-right')) {
            this._restoreClock();
            return;
        }
        if (Main.layoutManager._startingUp) {
            if (this._clock)
                return;
            if (!this._startupId)
                this._startupId = Main.layoutManager.connect('startup-complete', () => {
                    Main.layoutManager.disconnect(this._startupId);
                    this._startupId = 0;
                    if (this._settings)
                        this._syncClock();
                });
            return;
        }
        // Com o pop-cosmic ativo, quem posiciona o relógio (e o banner) é ele, via
        // clock-alignment, que o CLI grava; mover à mão quebra o banner e o indicatorPad (R21).
        // Ligado depois de nós, ele já pôs o relógio onde quer: soltamos sem devolver ao lugar antigo.
        if (this._extOn(POP_COSMIC)) {
            this._restoreClock(false);
            return;
        }
        if (this._clock)
            return;
        const container = Main.panel.statusArea.dateMenu?.container;
        const parent = container?.get_parent();
        if (!parent)
            return;
        this._clock = {
            container,
            parent,
            index: parent.get_children().indexOf(container),
            parentSet: container.connect('parent-set', () => this._queueClock()),
        };
        this._placeClock();
    }

    _queueClock() {
        if (!this._clockIdle)
            this._clockIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._clockIdle = 0;
                if (this._clock)
                    this._placeClock();
                return GLib.SOURCE_REMOVE;
            });
    }

    _placeClock() {
        const {container} = this._clock;
        const box = Main.panel._rightBox;
        if (container.get_parent() === box && box.get_child_at_index(0) === container)
            return;
        container.get_parent()?.remove_child(container);
        box.insert_child_at_index(container, 0);
    }

    _restoreClock(reinsert = true) {
        if (this._startupId) {
            Main.layoutManager.disconnect(this._startupId);
            this._startupId = 0;
        }
        if (this._clockIdle) {
            GLib.source_remove(this._clockIdle);
            this._clockIdle = 0;
        }
        if (!this._clock)
            return;
        const {container, parent, index, parentSet} = this._clock;
        this._clock = null;
        container.disconnect(parentSet);
        if (!reinsert)
            return;
        container.get_parent()?.remove_child(container);
        parent.insert_child_at_index(container, index);
    }
}

let _extension = null;

function init() {
    ExtensionUtils.initTranslations('glass-theme');
    _extension = new GlassThemeExtension();
}

function enable() {
    if (_extension)
        _extension.enable();
}

function disable() {
    if (_extension)
        _extension.disable();
}
