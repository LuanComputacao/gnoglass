/* exported init, enable, disable */

const {Gio, GLib, GObject, Shell} = imports.gi;
const Main = imports.ui.main;
const Config = imports.misc.config;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();
const {VARIANTS} = Me.imports.variants;
const {Effects} = Me.imports.effects;
const {RoundedCorners} = Me.imports.roundedCorners;

// Os testes apontam para dist/ e desligam o CLI; no uso normal vale ~/.themes.
const THEMES_DIR = GLib.getenv('GLASS_THEME_THEMES_DIR') || GLib.build_filenamev([GLib.get_home_dir(), '.themes']);
const NO_APPLY = GLib.getenv('GLASS_THEME_NO_APPLY') === '1';
const CLI = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'glass-theme']);
const MANIFEST = GLib.build_filenamev([
    GLib.getenv('XDG_STATE_HOME') || GLib.build_filenamev([GLib.get_home_dir(), '.local', 'state']),
    'glass-theme', 'manifest.json']);

// Avisos no máximo uma vez por sessão do Shell: sobrevivem a disable()/enable() (bloqueio de tela).
let _warnedMissing = false;
let _warnedError = false;

class GlassThemeExtension {
    constructor() {
        this._settings = null;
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
        this._cancellable = null;
        this._variantSignal = 0;
        this._pending = null;
        this._running = false;
    }

    enable() {
        this._settings = ExtensionUtils.getSettings();
        this._prevStylesheet = Main.getThemeStylesheet();
        this._cancellable = new Gio.Cancellable();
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
        // disparar o apply). Manifesto ausente (CLI não instalado ou desinstalado) = nada a reconciliar.
        const manifest = this._readManifest();
        if (manifest?.applied && manifest.applied !== this._variant() && VARIANTS.some(v => v.id === manifest.applied)) {
            GObject.signal_handler_block(this._settings, this._variantSignal);
            this._settings.set_string('variant', manifest.applied);
            GObject.signal_handler_unblock(this._settings, this._variantSignal);
        }

        if (!this._loadTheme())
            return;
        this._decorate();
        if (manifest && !manifest.applied)
            this._apply(this._variant(), false);
    }

    disable() {
        this._cancellable?.cancel();
        this._cancellable = null;
        this._pending = null;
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
    }

    _decorate() {
        this._syncEffects();
        this._syncBlur();
        this._syncClock();
        this._syncCorners();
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
                Main.notify('Glass', 'Tema não instalado. Rode: glass-theme install');
            _warnedMissing = true;
            return false;
        }
        Main.setThemeStylesheet(path);
        Main.loadTheme();
        this._themeLoaded = true;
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
        this._pending = {id, reloadAfter};
        if (!this._running)
            this._runPending();
        return true;
    }

    _runPending() {
        const {id, reloadAfter} = this._pending;
        this._pending = null;
        this._running = true;
        const done = () => {
            this._running = false;
            if (this._pending) {
                this._runPending();
                return false;
            }
            return !!this._settings; // falso depois do disable()
        };
        try {
            const proc = new Gio.Subprocess({argv: [CLI, 'apply', id], flags: Gio.SubprocessFlags.STDERR_PIPE});
            proc.init(this._cancellable);
            proc.communicate_utf8_async(null, this._cancellable, (p, res) => {
                try {
                    const [, , stderr] = p.communicate_utf8_finish(res);
                    if (!done())
                        return;
                    if (p.get_successful()) {
                        if (reloadAfter)
                            this._loadTheme() && this._decorate();
                    } else {
                        this._warnError(stderr.trim() || 'glass-theme apply falhou');
                    }
                } catch (e) {
                    if (done() && !e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        this._warnError(e.message);
                }
            });
        } catch (e) {
            done();
            this._warnError(`Não consegui rodar glass-theme: ${e.message}`);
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
        if (this._clock)
            return;
        if (Main.layoutManager._startingUp) {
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
        if (Main.extensionManager.lookup('pop-cosmic@system76.com')?.state === ExtensionUtils.ExtensionState.ENABLED)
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

    _restoreClock() {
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
        container.get_parent()?.remove_child(container);
        parent.insert_child_at_index(container, index);
    }
}

let _extension = null;

function init() {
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
