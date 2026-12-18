// Um cenário por processo ($SCENARIO), sob Xvfb. Confere a janela e salva $OUT/<cenário>.png.
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import Gettext from 'gettext';
import System from 'system';
import {GnoGlassWindow, makePaths} from '../../app/window.js';

const scenario = GLib.getenv('SCENARIO');
if (GLib.getenv('GNOGLASS_LOCALE_DIR'))
    Gettext.bindtextdomain('gnoglass', GLib.getenv('GNOGLASS_LOCALE_DIR')); // o main.js faz isto no app real

const out = GLib.getenv('OUT');
const fakeDir = GLib.getenv('FAKE_DIR');
const root = GLib.path_get_dirname(GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])));

const read = f => { try { return new TextDecoder().decode(Gio.File.new_for_path(`${fakeDir}/${f}`).load_contents(null)[1]); } catch (e) { return ''; } };
const lines = f => read(f).split('\n').filter(Boolean);
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { r(); return GLib.SOURCE_REMOVE; }));
const waitFor = async (fn, ms = 4000) => { for (let t = 0; t < ms && !fn(); t += 50) await sleep(50); return fn(); };
const walk = (w, fn) => { fn(w); for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c, fn); };
const all = (win, pre) => { const r = []; walk(win, w => { if (w.get_name().startsWith(pre)) r.push(w); }); return r; };
const find = (win, name) => all(win, name).find(w => w.get_name() === name) ?? null;

// Abre o diálogo de desinstalar e responde por ele, como o clique do usuário.
async function answerDialog(win, response) {
    find(win, 'button-uninstall').emit('clicked');
    const dlg = Gtk.Window.list_toplevels().find(w => w.get_name() === 'dialog-uninstall');
    if (!dlg)
        return false;
    dlg.emit('response', response);
    return true;
}

const errors = [];
const expect = (cond, msg) => { if (!cond) errors.push(msg); };

// O paintable só tem conteúdo depois de um quadro novo: tenta até o nó existir.
async function capture(win) {
    await waitFor(() => win.get_mapped() && win.get_width() > 0 && win.get_renderer());
    for (let i = 0; i < 40; i++) {
        await sleep(100);
        const snap = new Gtk.Snapshot();
        new Gtk.WidgetPaintable({widget: win}).snapshot(snap, win.get_width(), win.get_height());
        const node = snap.to_node();
        if (node) {
            win.get_renderer().render_texture(node, null).save_to_png(`${out}/${scenario}.png`);
            return;
        }
    }
    errors.push('captura vazia');
}

const checks = {
    async 'panel-ok'(win) {
        expect(win.stack.visible_child_name === 'page-panel', 'página não é o painel');
        expect(all(win, 'notice-').length === 0, 'há avisos');
        const cards = all(win, 'card-');
        expect(cards.length === 10, `cartões: ${cards.length}`);
        const shown = all(win, 'check-').filter(w => w.visible).map(w => w.get_name());
        expect(shown.join() === 'check-macos-dark', `marcas: ${shown}`);
        await capture(win);
        find(win, 'card-latte').emit('clicked');
        expect(await waitFor(() => lines('calls.log').includes('apply latte')), 'clique no cartão não rodou apply latte');
        await sleep(300);
        const s = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.gnoglass'});
        find(win, 'switch-panel-blur').active = false;
        expect(s.get_boolean('panel-blur') === false, 'panel-blur continua ligado');
        find(win, 'switch-round-windows').active = false;
        expect(!find(win, 'spin-corner-radius').get_sensitive(), 'raio sensível com cantos desligados');
        const restart = find(win, 'button-restart');
        expect(restart.get_sensitive() && restart.visible, 'button-restart não está ativo');
        restart.emit('clicked');
        expect(await waitFor(() => lines('shell-calls.log').includes('Restart')), 'Restart não chegou ao Shell');
        find(win, 'button-update').emit('clicked');
        expect(await waitFor(() => lines('calls.log').includes('install.sh --update')), '--update não rodou');
    },
    async 'update-fail'(win) {
        find(win, 'button-update').emit('clicked');
        expect(await waitFor(() => win._details?.title === 'Could not update GnoGlass'), `toast: ${win._details?.title}`);
        await capture(win);
    },
    async 'activate-x11'(win) {
        expect(find(win, 'notice-activate')?.get_visible(), 'falta notice-activate');
        expect(!find(win, 'button-restart').get_sensitive(), 'button-restart sensível');
        await capture(win);
    },
    async 'update-wayland'(win) {
        expect(find(win, 'notice-update'), 'falta notice-update');
        expect(find(win, 'button-logout').visible, 'button-logout invisível');
        await capture(win);
        find(win, 'button-logout').emit('clicked');
        expect(await waitFor(() => lines('shell-calls.log').includes('Logout 0')), 'Logout não chegou ao SessionManager');
        find(win, 'notice-update-button').emit('clicked');
        expect(await waitFor(() => lines('calls.log').includes('install')), 'Update não rodou install');
    },
    async 'ext-error-pop'(win) {
        const n = find(win, 'notice-ext-error');
        expect(n && n.get_first_child().get_label().includes('boom'), 'notice-ext-error sem "boom"');
        expect(!find(win, 'switch-clock-right').get_sensitive(), 'clock-right sensível no Pop');
        expect(find(win, 'note-pop').visible, 'note-pop invisível');
        await capture(win);
    },
    async 'uninstall'(win) {
        // Cancel não roda nada; Uninstall roda. Passa pelo diálogo de verdade (sinal response).
        expect(await answerDialog(win, Gtk.ResponseType.CANCEL), 'dialog-uninstall não abriu (cancel)');
        await sleep(500);
        expect(!lines('calls.log').includes('uninstall'), 'Cancel rodou uninstall');
        expect(await answerDialog(win, Gtk.ResponseType.ACCEPT), 'dialog-uninstall não abriu (accept)');
        expect(await waitFor(() => win.stack.visible_child_name === 'page-removed'), 'page-removed não apareceu');
        const l = lines('calls.log');
        expect(l.includes('uninstall') && l.indexOf('uninstall') < l.indexOf('install.sh --remove'), `ordem das chamadas: ${l}`);
        await capture(win);
    },
    async 'uninstall-5'(win) {
        expect(await answerDialog(win, Gtk.ResponseType.ACCEPT), 'dialog-uninstall não abriu');
        expect(await waitFor(() => win.stack.visible_child_name === 'page-removed'), 'page-removed não apareceu');
        expect(lines('calls.log').includes('install.sh --remove'), '--remove não rodou com código 5');
        expect(win._removedPage.description.includes('not restored: flatpak overrides'), `descrição: ${win._removedPage.description}`);
        await capture(win);
    },
    async 'uninstall-fail'(win) {
        expect(await answerDialog(win, Gtk.ResponseType.ACCEPT), 'dialog-uninstall não abriu');
        expect(await waitFor(() => lines('calls.log').includes('uninstall')), 'uninstall não rodou');
        await sleep(800);
        expect(!lines('calls.log').includes('install.sh --remove'), '--remove rodou com uninstall falho');
        expect(win.stack.visible_child_name !== 'page-removed', 'page-removed apareceu');
        await capture(win);
    },
    async 'remove-fail'(win) {
        expect(await answerDialog(win, Gtk.ResponseType.ACCEPT), 'dialog-uninstall não abriu');
        expect(await waitFor(() => lines('calls.log').includes('install.sh --remove')), '--remove não rodou');
        await sleep(800);
        expect(win.stack.visible_child_name !== 'page-removed', 'page-removed apareceu com --remove falho');
        expect(!win._removed, '_removed ficou ligado');
        await capture(win);
    },
    async 'not-installed'(win) {
        expect(win.stack.visible_child_name === 'page-install', 'página não é page-install');
        await capture(win);
        find(win, 'button-install').emit('clicked');
        expect(!find(win, 'button-install').is_sensitive(), 'button-install continua ativo durante a ação (duplo clique)');
        expect(await waitFor(() => lines('calls.log').includes('apply auto')), 'install não foi seguido de apply auto');
        expect(lines('calls.log').indexOf('install') < lines('calls.log').indexOf('apply auto'), 'ordem install/apply auto');
        expect(lines('calls.log').filter(l => l === 'install').length === 1, 'install rodou mais de uma vez');
    },
    async 'pt-br'(win) {
        // Rótulos de grupo, cartão (palettes.json) e botão vêm do .mo compilado do po/pt_BR.po.
        const texts = [];
        walk(win, w => { if (w instanceof Gtk.Label) texts.push(w.get_label()); if (w instanceof Adw.PreferencesGroup) texts.push(w.get_title()); });
        expect(texts.includes('Efeitos'), 'grupo Effects não está em Efeitos');
        expect(texts.includes('macOS Escuro (Azul)'), 'cartão não está em macOS Escuro (Azul)');
        expect(find(win, 'button-uninstall').get_label() === 'Desinstalar', 'button-uninstall não está em Desinstalar');
        expect(!texts.includes('macOS Dark (Blue)'), 'sobrou o rótulo em inglês');
        await capture(win);
    },
    async 'cli-error'(win) {
        expect(win.stack.visible_child_name === 'page-error', 'página não é page-error');
        await capture(win);
        const n = lines('calls.log').filter(l => l.startsWith('status')).length;
        find(win, 'button-retry').emit('clicked');
        expect(await waitFor(() => lines('calls.log').filter(l => l.startsWith('status')).length > n), 'retry não chamou status');
    },
};

const app = new Adw.Application({application_id: 'io.github.luancomputacao.GnoGlass.Test', flags: Gio.ApplicationFlags.NON_UNIQUE});
app.connect('activate', async () => {
    let win;
    try {
        win = new GnoGlassWindow({application: app, paths: makePaths(root)});
        win.set_default_size(640, 1900); // painel inteiro na captura; sem WM, o tamanho vale
        win.present();
        await win.refresh();
        await sleep(600);
        await checks[scenario](win);
    } catch (e) {
        errors.push(`exceção: ${e.message}\n${e.stack}`);
    }
    print(errors.length ? `APP-CHECK FALHOU ${scenario}: ${errors.join('; ')}` : `APP-CHECK ok ${scenario}`);
    win?.destroy();
    app.quit();
});
app.run([]);
System.exit(errors.length ? 1 : 0);
