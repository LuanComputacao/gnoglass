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
