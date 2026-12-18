/* exported RestartService */
const {Gio, GLib, Meta} = imports.gi;
const Config = imports.misc.config;
const _ = imports.gettext.domain('gnoglass').gettext;

const OBJECT_PATH = '/io/github/luancomputacao/GnoGlass';
const IFACE_XML = '<node><interface name="io.github.luancomputacao.GnoGlass"><method name="Restart"/></interface></node>';

// Restart() para o app GnoGlass: o Alt+F2 r sem teclado. Só no X11; no Wayland o Shell não reinicia.
var RestartService = class {
    export() {
        this._impl = Gio.DBusExportedObject.wrapJSObject(IFACE_XML, this);
        this._impl.export(Gio.DBus.session, OBJECT_PATH);
    }

    unexport() {
        this._impl?.unexport();
        this._impl = null;
    }

    RestartAsync(_params, invocation) {
        if (Meta.is_wayland_compositor()) {
            invocation.return_dbus_error('org.freedesktop.DBus.Error.NotSupported',
                _('GNOME Shell can only restart on X11; log out instead'));
            return;
        }
        invocation.return_value(null);
        // Depois de responder: o restart troca o processo e a resposta se perderia.
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            const msg = _('Restarting…');
            try {
                if (parseInt(Config.PACKAGE_VERSION.split('.')[0]) >= 43)
                    Meta.restart(msg, global.context);
                else
                    Meta.restart(msg);
            } catch (e) {
                logError(e, 'gnoglass: Meta.restart');
            }
            return GLib.SOURCE_REMOVE;
        });
    }
};
