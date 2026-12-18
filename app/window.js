import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk?version=4.0';
import Gettext from 'gettext';
import {decide} from './state.js';
import {messageFor, runCli} from './cli.js';
import {createCard} from './preview.js';
import * as shell from './shell.js';

const _ = Gettext.domain('gnoglass').gettext;
const UUID = 'gnoglass@luancomputacao';
const SCHEMA = 'org.gnome.shell.extensions.gnoglass';
const REPO = 'https://github.com/LuanComputacao/gnoglass';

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
        extDir: GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', UUID]),
    };
}

const readText = path => {
    try {
        return new TextDecoder().decode(Gio.File.new_for_path(path).load_contents(null)[1]);
    } catch (e) {
        return null;
    }
};

export const GnoGlassWindow = GObject.registerClass(class GnoGlassWindow extends Adw.ApplicationWindow {
    constructor({paths, ...props}) {
        super({title: 'GnoGlass', default_width: 640, default_height: 600, ...props});
        this.paths = paths;
        this._token = 0;
        this._removed = false;
        this._bound = false;
        this._settings = null;
        this._cards = new Map();
        this._appVersion = (readText(paths.version) ?? '').trim();
        this._variants = JSON.parse(readText(paths.palettes)).variants;

        this._buildShell();
        this._buildPanel();
        this._buildSimplePages();

        try {
            this._monitor = Gio.File.new_for_path(paths.manifest).monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._monitor.connect('changed', () => this._scheduleRefresh());
        } catch (e) {
            logError(e); // sem monitor o app segue: cada ação já termina com um refresh
        }
        this._unwatch = shell.watchExtension(UUID, () => this._scheduleRefresh());
        this.connect('close-request', () => {
            this._monitor?.cancel();
            this._unwatch();
            if (this._deb)
                GLib.source_remove(this._deb);
            this._deb = 0;
            this._token++; // nenhum refresh em andamento mexe na janela fechada
            return false;
        });
        this.refresh().catch(logError);
    }

    // ---- construção ----

    _buildShell() {
        const header = new Adw.HeaderBar();
        this._spinner = new Gtk.Spinner({visible: false});
        header.pack_end(this._spinner);
        const menu = new Gio.Menu();
        menu.append(_('About GnoGlass'), 'win.about');
        header.pack_end(new Gtk.MenuButton({icon_name: 'open-menu-symbolic', menu_model: menu}));
        const about = new Gio.SimpleAction({name: 'about'});
        about.connect('activate', () => this._showAbout());
        this.add_action(about);
        const details = new Gio.SimpleAction({name: 'details'});
        details.connect('activate', () => this._details && this._message(this._details.title, this._details.stderr));
        this.add_action(details);

        this.stack = new Gtk.Stack();
        this._toasts = new Adw.ToastOverlay({child: this.stack});
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
        box.append(header);
        this._toasts.vexpand = true;
        box.append(this._toasts);
        this.set_content(box);
    }

    _row(title, subtitle, widget) {
        const row = new Adw.ActionRow({title, subtitle: subtitle ?? ''});
        widget.valign = Gtk.Align.CENTER;
        row.add_suffix(widget);
        return row;
    }

    _buildPanel() {
        const page = new Adw.PreferencesPage({name: 'page-panel'});
        this._page = page;
        this.stack.add_named(page, 'page-panel');

        const top = new Adw.PreferencesGroup();
        this._notices = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8});
        top.add(this._notices);
        page.add(top);

        const variantGroup = new Adw.PreferencesGroup({title: _('Variant')});
        this._flow = new Gtk.FlowBox({selection_mode: Gtk.SelectionMode.NONE, min_children_per_line: 2, max_children_per_line: 4,
            homogeneous: true, row_spacing: 6, column_spacing: 6});
        for (const v of this._variants) {
            const card = createCard(v, {onClicked: id => this.applyVariant(id)});
            this._cards.set(v.id, card);
            this._flow.append(card);
        }
        variantGroup.add(this._flow);
        page.add(variantGroup);

        this._switches = {};
        const sw = (group, key, title) => {
            const s = new Gtk.Switch({name: `switch-${key}`});
            this._switches[key] = s;
            group.add(this._row(title, null, s));
        };
        const effects = new Adw.PreferencesGroup({title: _('Effects')});
        sw(effects, 'panel-blur', _('Blur behind the top bar'));
        sw(effects, 'liquid-glass', _('Frosted glass'));
        sw(effects, 'liquid-animations', _('Liquid animations'));
        page.add(effects);

        const windows = new Adw.PreferencesGroup({title: _('Windows')});
        sw(windows, 'round-windows', _('Rounded window corners'));
        this._spin = Gtk.SpinButton.new_with_range(0, 24, 1);
        this._spin.name = 'spin-corner-radius';
        windows.add(this._row(_('Window corner radius (px)'), null, this._spin));
        page.add(windows);

        const bar = new Adw.PreferencesGroup({title: _('Top bar')});
        sw(bar, 'clock-right', _('Clock on the right of the top bar'));
        this._popNote = new Gtk.Label({name: 'note-pop', label: _("On Pop!_OS, Pop's own clock alignment setting applies."),
            halign: Gtk.Align.START, wrap: true, visible: false});
        this._popNote.add_css_class('dim-label');
        bar.add(this._popNote);
        page.add(bar);

        const system = new Adw.PreferencesGroup({title: _('System')});
        this._restartRow = new Adw.ActionRow({title: _('Restart GNOME Shell')});
        this._restartBtn = new Gtk.Button({name: 'button-restart', label: _('Restart'), valign: Gtk.Align.CENTER});
        this._restartBtn.connect('clicked', () => this._restartShell());
        this._logoutBtn = new Gtk.Button({name: 'button-logout', label: _('Log Out'), valign: Gtk.Align.CENTER});
        this._logoutBtn.connect('clicked', () => this._logout());
        this._restartRow.add_suffix(this._restartBtn);
        this._restartRow.add_suffix(this._logoutBtn);
        system.add(this._restartRow);
        const updateBtn = new Gtk.Button({name: 'button-update', label: _('Update'), valign: Gtk.Align.CENTER});
        updateBtn.connect('clicked', () => this.update().catch(logError));
        this._updateRow = this._row(_('Update GnoGlass'), null, updateBtn);
        system.add(this._updateRow);
        const uninstallBtn = new Gtk.Button({name: 'button-uninstall', label: _('Uninstall'), valign: Gtk.Align.CENTER});
        uninstallBtn.add_css_class('destructive-action');
        uninstallBtn.connect('clicked', () => this._askUninstall());
        system.add(this._row(_('Uninstall GnoGlass'), null, uninstallBtn));
        page.add(system);
    }

    _statusPage(name, title, icon, button) {
        const p = new Adw.StatusPage({name, title, icon_name: icon});
        if (button) {
            button.halign = Gtk.Align.CENTER;
            button.add_css_class('pill');
            p.set_child(button);
        }
        this.stack.add_named(p, name);
        return p;
    }

    _buildSimplePages() {
        const install = new Gtk.Button({name: 'button-install', label: _('Install')});
        install.add_css_class('suggested-action');
        install.connect('clicked', () => this._install(true));
        this._statusPage('page-install', _('GnoGlass is not installed'), 'applications-system-symbolic', install);

        const retry = new Gtk.Button({name: 'button-retry', label: _('Try Again')});
        retry.connect('clicked', () => this.refresh().catch(logError));
        this._errorPage = this._statusPage('page-error', _('Could not read the GnoGlass status'), 'dialog-error-symbolic', retry);

        const close = new Gtk.Button({name: 'button-close', label: _('Close')});
        close.connect('clicked', () => this.application.quit());
        this._removedPage = this._statusPage('page-removed', _('GnoGlass was removed. Your previous theme is back.'), 'emblem-ok-symbolic', close);
    }

    _bindSettings() {
        if (this._bound)
            return true;
        const dir = `${this.paths.extDir}/schemas`;
        let source = Gio.SettingsSchemaSource.get_default();
        if (GLib.file_test(`${dir}/gschemas.compiled`, GLib.FileTest.EXISTS))
            source = Gio.SettingsSchemaSource.new_from_directory(dir, source, false);
        const schema = source?.lookup(SCHEMA, true);
        if (!schema)
            return false;
        this._settings = new Gio.Settings({settings_schema: schema});
        for (const [key, s] of Object.entries(this._switches))
            this._settings.bind(key, s, 'active', Gio.SettingsBindFlags.DEFAULT);
        this._settings.bind('corner-radius', this._spin, 'value', Gio.SettingsBindFlags.DEFAULT);
        this._settings.bind('round-windows', this._spin, 'sensitive', Gio.SettingsBindFlags.GET);
        this._bound = true;
        return true;
    }

    // ---- estado ----

    _scheduleRefresh() {
        if (this._deb)
            GLib.source_remove(this._deb);
        this._deb = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._deb = 0;
            this.refresh().catch(logError);
            return GLib.SOURCE_REMOVE;
        });
    }

    async refresh() {
        if (this._removed)
            return;
        const token = ++this._token;
        const r = await runCli(this.paths.cli, ['status', '--json']);
        let status = null;
        let lastError = r.stderr;
        try {
            if (r.code !== 0)
                throw new Error(r.stderr);
            status = JSON.parse(r.stdout);
        } catch (e) {
            lastError = r.stderr || e.message;
        }
        const extInfo = await shell.getExtensionInfo(UUID);
        if (token !== this._token || this._removed)
            return;
        let diskExtVersion = null;
        try {
            diskExtVersion = JSON.parse(readText(`${this.paths.extDir}/metadata.json`)).version ?? null;
        } catch (e) { /* sem metadata.json */ }
        const session = shell.sessionType();
        const d = decide({status, extInfo, diskExtVersion, session, appVersion: this._appVersion, userThemes: shell.userThemesActive()});

        let page = d.page;
        if (page === 'panel' && !this._bindSettings())
            page = 'install';
        if (page === 'error')
            this._errorPage.description = GLib.markup_escape_text(lastError.trim(), -1);
        this.stack.visible_child_name = `page-${page}`;
        if (page !== 'panel')
            return;

        this._renderNotices(d.notices);
        for (const [id, card] of this._cards)
            card.setApplied(status.applied === id);
        const pop = shell.popCosmicPresent();
        this._switches['clock-right'].sensitive = !pop;
        this._popNote.visible = pop;
        const x11 = session === 'x11';
        this._restartBtn.visible = x11;
        this._restartBtn.sensitive = d.canRestart;
        this._logoutBtn.visible = !x11;
        this._updateRow.subtitle = _('Installed: %s').replace('%s', () => status.version ?? this._appVersion);
        this._restartRow.subtitle = !x11 ? _('On Wayland, log out and back in instead.')
            : d.canRestart ? '' : _('Turn on the extension first (Alt+F2, r, Enter).');
    }

    _renderNotices(notices) {
        for (let c = this._notices.get_first_child(); c; c = this._notices.get_first_child())
            this._notices.remove(c);
        for (const n of notices) {
            const box = new Gtk.Box({name: `notice-${n.id}`, orientation: Gtk.Orientation.HORIZONTAL, spacing: 12,
                margin_top: 8, margin_bottom: 8, margin_start: 12, margin_end: 12});
            box.add_css_class('card');
            const [text, action] = this._noticeContent(n);
            const label = new Gtk.Label({label: text, wrap: true, xalign: 0, hexpand: true,
                margin_top: 8, margin_bottom: 8, margin_start: 8});
            box.append(label);
            if (action) {
                const b = new Gtk.Button({name: `notice-${n.id}-button`, label: action[0], valign: Gtk.Align.CENTER, margin_end: 8});
                b.connect('clicked', action[1]);
                box.append(b);
            }
            this._notices.append(box);
        }
    }

    _noticeContent(n) {
        const logout = [_('Log Out'), () => this._logout()];
        switch (n.id) {
        case 'no-shell':
            return [_('Could not talk to GNOME Shell. Variants still apply; the extension status is unknown.')];
        case 'activate':
            return n.session === 'x11'
                ? [_('One more step: press Alt+F2, type r and press Enter to turn on the GnoGlass extension.')]
                : [_('One more step: log out and back in to turn on the GnoGlass extension.'), logout];
        case 'ext-error':
            return [_('The GnoGlass extension failed: %s').replace('%s', () => n.message)];
        case 'ext-disabled':
            return [_('The GnoGlass extension is turned off.'), [_('Turn On'), async () => {
                if (!await shell.enableExtension(UUID))
                    this._toasts.add_toast(new Adw.Toast({title: _('Could not turn on the extension')}));
                this.refresh().catch(logError);
            }]];
        case 'restart':
            return n.session === 'x11'
                ? [_('A new version of the extension is installed. Restart GNOME Shell to load it.'), [_('Restart'), () => this._restartShell()]]
                : [_('A new version of the extension is installed. Log out and back in to load it.'), logout];
        case 'update':
            return [_('GnoGlass %s is ready to install.').replace('%s', () => n.version), [_('Update'), () => this._install(false)]];
        default:
            return [_('The User Themes extension also changes the Shell theme; turn one of them off.')];
        }
    }

    // ---- ações ----

    _busy(on) {
        this._spinner.visible = on;
        this._spinner.spinning = on;
        this.stack.sensitive = !on; // trava a página ativa inteira (painel, instalar, erro)
    }

    _toast(code, stderr) {
        this._toastText(messageFor(code), stderr);
    }

    _toastText(title, stderr) {
        // Adw 1.1 não tem o sinal button-clicked: o botão dispara a ação win.details.
        this._details = {title, stderr};
        this._toasts.add_toast(new Adw.Toast({title, button_label: _('Details'), action_name: 'win.details'}));
    }

    _message(text, secondary) {
        const d = new Gtk.MessageDialog({transient_for: this, modal: true, message_type: Gtk.MessageType.INFO,
            buttons: Gtk.ButtonsType.CLOSE, text, secondary_text: secondary || null});
        d.connect('response', () => d.destroy());
        d.show();
    }

    async _run(args) {
        this._busy(true);
        const r = await runCli(this.paths.cli, args);
        this._busy(false);
        if (r.code !== 0)
            this._toast(r.code, r.stderr);
        return r;
    }

    async applyVariant(id) {
        await this._run(['apply', id]);
        await this.refresh();
    }

    async _install(applyAuto) {
        const r = await this._run(['install']);
        if (r.code === 0 && applyAuto) {
            const s = await runCli(this.paths.cli, ['status', '--json']);
            let applied = null;
            try { applied = JSON.parse(s.stdout).applied ?? null; } catch (e) { /* refresh mostra o erro */ }
            if (applied === null)
                await this._run(['apply', 'auto']);
        }
        await this.refresh();
    }

    async _restartShell() {
        try {
            await shell.restartShell();
        } catch (e) {
            this._toasts.add_toast(new Adw.Toast({title: GLib.markup_escape_text(e.message, -1)}));
        }
    }

    async _logout() {
        try {
            await shell.logout();
        } catch (e) {
            this._toasts.add_toast(new Adw.Toast({title: GLib.markup_escape_text(e.message, -1)}));
        }
    }

    _askUninstall() {
        const d = new Gtk.MessageDialog({name: 'dialog-uninstall', transient_for: this, modal: true, message_type: Gtk.MessageType.WARNING,
            text: _('Uninstall GnoGlass?'),
            secondary_text: _('Your previous GTK theme, color scheme, window buttons and Flatpak settings come back. The GnoGlass themes, the extension, the command and this app are removed.')});
        d.add_button(_('Cancel'), Gtk.ResponseType.CANCEL);
        d.add_button(_('Uninstall'), Gtk.ResponseType.ACCEPT);
        d.get_widget_for_response(Gtk.ResponseType.ACCEPT).add_css_class('destructive-action');
        d.connect('response', (_d, resp) => {
            d.destroy();
            if (resp === Gtk.ResponseType.ACCEPT)
                this.confirmUninstall().catch(logError);
        });
        d.show();
    }

    async update() {
        const before = this._appVersion;
        this._busy(true);
        let r;
        try {
            r = await runCli('sh', [this.paths.installSh, '--update']);
        } finally {
            this._busy(false);
        }
        if (r.code !== 0) {
            this._toastText(_('Could not update GnoGlass'), r.stderr);
            return;
        }
        this._appVersion = (readText(this.paths.version) ?? '').trim(); // o VERSION do payload mudou em disco
        const v = GLib.markup_escape_text(this._appVersion, -1);
        this._toasts.add_toast(new Adw.Toast({title: this._appVersion === before ? _('GnoGlass %s is the latest version.').replace('%s', () => v)
            : _('GnoGlass updated to %s. Reopen this window to see what is new.').replace('%s', () => v)}));
        await this.refresh();
    }

    async confirmUninstall() {
        const r = await this._run(['uninstall']);
        if (r.code !== 0 && r.code !== 5)
            return;
        this._removed = true; // o monitor do manifesto não pode piscar outra página
        this._busy(true);
        let rm;
        try {
            rm = await runCli('sh', [this.paths.installSh, '--remove']);
        } finally {
            this._busy(false);
        }
        if (rm.code !== 0) {
            this._removed = false;
            this._toastText(_('Could not remove GnoGlass'), rm.stderr);
            await this.refresh();
            return;
        }
        this._removedPage.description = r.code === 5 ? GLib.markup_escape_text(r.stderr.trim(), -1) : '';
        this.stack.visible_child_name = 'page-removed';
    }

    _showAbout() {
        const d = new Gtk.AboutDialog({transient_for: this, modal: true, program_name: 'GnoGlass', version: this._appVersion,
            license_type: Gtk.License.MIT_X11, website: REPO, logo_icon_name: 'io.github.luancomputacao.GnoGlass',
            comments: _('Install and configure the GnoGlass theme')});
        d.add_credit_section(_('Based on'), ['WhiteSur', 'Catppuccin']);
        d.show();
    }
});
