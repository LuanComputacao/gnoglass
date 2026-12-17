imports.gi.versions.Gtk = '4.0';
imports.gi.versions.Adw = '1';
const {Adw, Gio, GLib, Gtk} = imports.gi;

// Abre buildPrefsWidget() como o GNOME 42 (Adw.PreferencesWindow > PreferencesPage > PreferencesGroup),
// salva um PNG e imprime verificações. uso: gjs render.js <extensão> <stub> <saída.png> [com-user-themes]
const [ext, stub, out, withUserThemes] = ARGV;
imports.searchPath.unshift(stub);
imports.searchPath.unshift(ext);
const Prefs = imports.prefs;
const EU = imports.misc.extensionUtils;

const walk = (w, fn) => {
    fn(w);
    for (let c = w.get_first_child(); c; c = c.get_next_sibling())
        walk(c, fn);
};

const app = new Adw.Application({application_id: 'dev.glass.PrefsRender', flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', () => {
    if (withUserThemes)  // backend de memória: só este processo enxerga
        new Gio.Settings({schema_id: 'org.gnome.shell'}).set_strv('enabled-extensions', ['user-theme@gnome-shell-extensions.gcampax.github.com']);
    const win = new Adw.PreferencesWindow({application: app, title: 'Glass Theme', search_enabled: false, default_width: 640, default_height: 560});
    const widget = Prefs.buildPrefsWidget();
    const page = new Adw.PreferencesPage();
    const group = new Adw.PreferencesGroup();
    group.add(widget);
    page.add(group);
    win.add(page);
    win.present();

    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
        let nested = 0, dropdown = null, warning = false, hscroll = false, switches = 0, clockSwitch = null, popNote = false;
        const labels = [];
        walk(widget, w => {
            if (w instanceof Gtk.Switch) switches++;
            if (w instanceof Gtk.Label) labels.push(w.get_label());
            if (w instanceof Gtk.Label && w.get_label().includes('No Pop!_OS')) popNote = true;
            if (w instanceof Gtk.Box && w.get_first_child()?.get_label?.() === 'Relógio à direita da barra') clockSwitch = w.get_last_child();
            if (w instanceof Gtk.ScrolledWindow && w.get_height() > 0) nested++;
            if (w instanceof Gtk.DropDown) dropdown = w;
            if (w instanceof Gtk.Label && w.get_label().includes('User Themes')) warning = true;
        });
        walk(page, w => {
            if (w instanceof Gtk.ScrolledWindow && w.get_hadjustment().get_upper() > w.get_hadjustment().get_page_size() + 1) hscroll = true;
        });
        const n = dropdown.get_model().get_n_items();
        const ids = [];
        for (let i = 0; i < n; i++) ids.push(dropdown.get_model().get_string(i));
        print(`dropdown: ${n} itens, selecionado "${ids[dropdown.selected]}"`);
        print(`switches: ${switches}`);
        for (const l of ['Vidro fosco', 'Animações líquidas'])
            print(labels.includes(l) ? `switch "${l}": sim` : `PREFS-CHECK FALHOU: falta o switch "${l}"`);
        print(`aviso User Themes: ${warning ? 'sim' : 'não'}`);
        print(`relógio: switch ${clockSwitch.sensitive ? 'sensível' : 'insensível'}, nota do Pop: ${popNote ? 'sim' : 'não'}`);
        print(nested ? `PREFS-CHECK FALHOU: ${nested} rolagem(ns) aninhada(s)` : 'sem rolagem aninhada');
        print(hscroll ? 'PREFS-CHECK FALHOU: rolagem horizontal' : 'sem rolagem horizontal');
        const snap = new Gtk.Snapshot();
        new Gtk.WidgetPaintable({widget: win}).snapshot(snap, win.get_width(), win.get_height());
        win.get_renderer().render_texture(snap.to_node(), null).save_to_png(out);
        print(`salvo ${out} ${win.get_width()}x${win.get_height()}`);
        // Depois do PNG: mexer nos switches invalida o paintable até o próximo quadro.
        const s = EU.getSettings();
        const before = [s.get_boolean('liquid-glass'), s.get_boolean('liquid-animations')];
        print(`liquid-glass/liquid-animations (padrão): ${before.join('/')}`);
        walk(widget, w => { if (w instanceof Gtk.Box && w.get_first_child()?.get_label?.() === 'Vidro fosco') w.get_last_child().set_active(false); });
        print(`após desligar o switch Vidro fosco: liquid-glass=${s.get_boolean('liquid-glass')}`);
        s.set_boolean('liquid-glass', true);
        // O dropdown acompanha mudanças externas da variante.
        EU.getSettings().set_string('variant', 'latte');
        print(`após set_string(latte): "${ids[dropdown.selected]}"`);
        EU.getSettings().set_string('variant', 'macos-dark');
        app.quit();
        return GLib.SOURCE_REMOVE;
    });
});
app.run([]);
