import GLib from 'gi://GLib';
import Adw from 'gi://Adw?version=1';
import Gettext from 'gettext';
import System from 'system';
import {GlassWindow, makePaths} from './window.js';

const appRoot = GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]));
const paths = makePaths(appRoot);
Gettext.bindtextdomain('glass-theme', paths.locale);
Gettext.textdomain('glass-theme');
GLib.set_prgname('io.github.luancomputacao.Glass'); // WM_CLASS = id do .desktop: o Shell associa a janela ao atalho
GLib.set_application_name('GnoGlass');

const app = new Adw.Application({application_id: 'io.github.luancomputacao.Glass'});
app.connect('activate', () => (app.active_window ?? new GlassWindow({application: app, paths})).present());
System.exit(app.run([System.programInvocationName, ...ARGV]));
