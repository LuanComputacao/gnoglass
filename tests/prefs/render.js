imports.gi.versions.Gtk = '4.0';
imports.gi.versions.Adw = '1';
const {Adw, Gio, GLib, Gtk} = imports.gi;

// Abre buildPrefsWidget() como o GNOME 42 (Adw.PreferencesWindow > PreferencesPage > PreferencesGroup),
// salva um PNG e imprime verificações. uso: gjs render.js <extensão> <stub> <saída.png>
const [ext, stub, out] = ARGV;
imports.searchPath.unshift(stub);
imports.searchPath.unshift(ext);
const Prefs = imports.prefs;

const walk = (w, fn) => {
    fn(w);
    for (let c = w.get_first_child(); c; c = c.get_next_sibling())
        walk(c, fn);
};

const app = new Adw.Application({application_id: 'dev.gnoglass.PrefsRender', flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', () => {
    const win = new Adw.PreferencesWindow({application: app, title: 'GnoGlass', search_enabled: false, default_width: 640, default_height: 360});
    const widget = Prefs.buildPrefsWidget();
    const page = new Adw.PreferencesPage();
    const group = new Adw.PreferencesGroup();
    group.add(widget);
    page.add(group);
    win.add(page);
    win.present();

    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
        let button = false, link = false;
        walk(widget, w => {
            if (w instanceof Gtk.Button && w.get_name() === 'open-gnoglass') button = true;
            if (w instanceof Gtk.LinkButton && w.get_name() === 'repo-link') link = true;
        });
        print(`botão Open GnoGlass: ${button ? 'sim' : 'não'}`);
        print(`link do repo: ${link ? 'sim' : 'não'}`);
        const snap = new Gtk.Snapshot();
        new Gtk.WidgetPaintable({widget: win}).snapshot(snap, win.get_width(), win.get_height());
        win.get_renderer().render_texture(snap.to_node(), null).save_to_png(out);
        print(`salvo ${out} ${win.get_width()}x${win.get_height()}`);
        app.quit();
        return GLib.SOURCE_REMOVE;
    });
});
app.run([]);
