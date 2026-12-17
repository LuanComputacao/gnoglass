/* exported init, buildPrefsWidget */

const {Gio, GLib, Gtk} = imports.gi;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();
const {VARIANTS} = Me.imports.variants;

const USER_THEME_UUID = 'user-theme@gnome-shell-extensions.gcampax.github.com';

function init() {
}

// A extensão User Themes troca o CSS do Shell por conta própria e briga com esta.
function _userThemesActive() {
    const source = Gio.SettingsSchemaSource.get_default();
    if (!source?.lookup('org.gnome.shell.extensions.user-theme', true) || !source.lookup('org.gnome.shell', true))
        return false;
    return new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('enabled-extensions').includes(USER_THEME_UUID);
}

// Como o CLI (pop_cosmic_present): a pasta da extensão no sistema ou na do usuário. A GLASS_THEME_SYSTEM_EXT_DIR
// é a do teste. Este processo não enxerga o estado ao vivo da extensão, então vale a instalação.
function _popCosmicPresent() {
    const dirs = [GLib.getenv('GLASS_THEME_SYSTEM_EXT_DIR') || '/usr/share/gnome-shell/extensions',
        GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions'])];
    return dirs.some(d => GLib.file_test(GLib.build_filenamev([d, 'pop-cosmic@system76.com']), GLib.FileTest.IS_DIR));
}

function _row(title, control) {
    const box = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 12});
    const label = new Gtk.Label({label: title, halign: Gtk.Align.START, hexpand: true});
    control.valign = Gtk.Align.CENTER;
    box.append(label);
    box.append(control);
    return box;
}

function buildPrefsWidget() {
    const settings = ExtensionUtils.getSettings();

    // Sem ScrolledWindow: o GNOME já embrulha o widget numa Adw.PreferencesPage, que rola.
    const root = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL,
        spacing: 14,
        margin_top: 20,
        margin_bottom: 24,
        margin_start: 24,
        margin_end: 24,
    });

    const title = new Gtk.Label({label: 'Glass Theme', halign: Gtk.Align.START});
    title.add_css_class('title-2');
    root.append(title);

    if (_userThemesActive()) {
        const warning = new Gtk.Label({
            label: 'A extensão User Themes também altera o tema do Shell; desative uma das duas.',
            halign: Gtk.Align.START,
            wrap: true,
        });
        warning.add_css_class('warning');
        root.append(warning);
    }

    const dropdown = new Gtk.DropDown({model: Gtk.StringList.new(VARIANTS.map(v => v.label))});
    const syncDropdown = () => {
        dropdown.selected = Math.max(0, VARIANTS.findIndex(v => v.id === settings.get_string('variant')));
    };
    syncDropdown();
    dropdown.connect('notify::selected', () => {
        if (VARIANTS[dropdown.selected].id !== settings.get_string('variant'))
            settings.set_string('variant', VARIANTS[dropdown.selected].id);
    });
    // A paleta ou o CLI também trocam a variante: o dropdown acompanha.
    const changedId = settings.connect('changed::variant', syncDropdown);
    root.connect('destroy', () => settings.disconnect(changedId));
    root.append(_row('Variante', dropdown));

    const toggles = [
        ['panel-blur', 'Desfoque atrás da barra'],
        ['liquid-glass', 'Vidro fosco'],
        ['liquid-animations', 'Animações líquidas'],
        ['clock-right', 'Relógio à direita da barra'],
        ['round-windows', 'Cantos arredondados nas janelas'],
    ];
    for (const [key, label] of toggles) {
        const sw = new Gtk.Switch();
        settings.bind(key, sw, 'active', Gio.SettingsBindFlags.DEFAULT);
        root.append(_row(label, sw));
        if (key === 'clock-right' && _popCosmicPresent()) {
            // No Pop quem posiciona o relógio é o pop-cosmic: este switch não teria efeito.
            sw.sensitive = false;
            const note = new Gtk.Label({
                label: 'No Pop!_OS vale a configuração de alinhamento do relógio do próprio Pop.',
                halign: Gtk.Align.START,
                wrap: true,
            });
            note.add_css_class('dim-label');
            root.append(note);
        }
    }

    const spin = Gtk.SpinButton.new_with_range(0, 24, 1);
    settings.bind('corner-radius', spin, 'value', Gio.SettingsBindFlags.DEFAULT);
    root.append(_row('Raio dos cantos das janelas (px)', spin));

    return root;
}
