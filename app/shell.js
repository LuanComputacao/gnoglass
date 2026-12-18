import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const USER_THEME_UUID = 'user-theme@gnome-shell-extensions.gcampax.github.com';
const EXT_PATH = '/io/github/luancomputacao/GnoGlass';
const EXT_IFACE = 'io.github.luancomputacao.GnoGlass';

const call = (dest, path, iface, method, params, timeout = -1) => new Promise((resolve, reject) => {
    Gio.DBus.session.call(dest, path, iface, method, params, null, Gio.DBusCallFlags.NONE, timeout, null, (c, res) => {
        try {
            resolve(c.call_finish(res));
        } catch (e) {
            reject(e);
        }
    });
});

// {} = o Shell não conhece a extensão; null = sem Shell no barramento ou prazo estourado.
export async function getExtensionInfo(uuid, timeoutMs = 5000) {
    try {
        const reply = await call('org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell.Extensions', 'GetExtensionInfo',
            new GLib.Variant('(s)', [uuid]), timeoutMs);
        return reply.recursiveUnpack()[0];
    } catch (e) {
        return null;
    }
}

export function watchExtension(uuid, onChange) {
    const id = Gio.DBus.session.signal_subscribe('org.gnome.Shell', 'org.gnome.Shell.Extensions', 'ExtensionStateChanged',
        '/org/gnome/Shell', null, Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, _n, params) => {
            if (params.get_child_value(0).get_string()[0] === uuid)
                onChange();
        });
    return () => Gio.DBus.session.signal_unsubscribe(id);
}

export async function enableExtension(uuid) {
    try {
        return (await call('org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell.Extensions', 'EnableExtension',
            new GLib.Variant('(s)', [uuid]))).recursiveUnpack()[0];
    } catch (e) {
        return false;
    }
}

export async function restartShell() {
    try {
        await call('org.gnome.Shell', EXT_PATH, EXT_IFACE, 'Restart', null);
    } catch (e) {
        Gio.DBusError.strip_remote_error(e);
        throw new Error(e.message);
    }
}

export async function logout() {
    try {
        await call('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager', 'Logout', new GLib.Variant('(u)', [0]));
    } catch (e) {
        Gio.DBusError.strip_remote_error(e);
        throw new Error(e.message);
    }
}

export function userThemesActive() {
    const source = Gio.SettingsSchemaSource.get_default();
    if (!source?.lookup('org.gnome.shell.extensions.user-theme', true) || !source.lookup('org.gnome.shell', true))
        return false;
    return new Gio.Settings({schema_id: 'org.gnome.shell'}).get_strv('enabled-extensions').includes(USER_THEME_UUID);
}

// Como o CLI (pop_cosmic_present): a pasta da extensão no sistema ou na do usuário. GNOGLASS_SYSTEM_EXT_DIR é a do teste.
export function popCosmicPresent() {
    const dirs = [GLib.getenv('GNOGLASS_SYSTEM_EXT_DIR') || '/usr/share/gnome-shell/extensions',
        GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions'])];
    return dirs.some(d => GLib.file_test(GLib.build_filenamev([d, 'pop-cosmic@system76.com']), GLib.FileTest.IS_DIR));
}

export const sessionType = () => GLib.getenv('XDG_SESSION_TYPE') || '';
