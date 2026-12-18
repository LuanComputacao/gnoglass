import GLib from 'gi://GLib';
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
