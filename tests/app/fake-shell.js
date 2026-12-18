// Shell falso no barramento de teste: org.gnome.Shell (Extensions + Restart da extensão) e org.gnome.SessionManager.
// Registra cada chamada em $FAKE_DIR/shell-calls.log e cria $FAKE_DIR/ready quando pronto.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const dir = GLib.getenv('FAKE_DIR');
const log = line => {
    const f = Gio.File.new_for_path(`${dir}/shell-calls.log`);
    const s = f.append_to(Gio.FileCreateFlags.NONE, null);
    s.write_all(`${line}\n`, null);
    s.close(null);
};
const info = JSON.parse(GLib.getenv('FAKE_EXT_INFO') || '{}');
const dict = {};
for (const [k, v] of Object.entries(info))
    dict[k] = new GLib.Variant(typeof v === 'number' ? 'd' : 's', v);

const XML = `<node>
  <interface name="org.gnome.Shell.Extensions">
    <method name="GetExtensionInfo"><arg type="s" direction="in"/><arg type="a{sv}" direction="out"/></method>
    <method name="EnableExtension"><arg type="s" direction="in"/><arg type="b" direction="out"/></method>
  </interface>
  <interface name="io.github.luancomputacao.GnoGlass"><method name="Restart"/></interface>
  <interface name="org.gnome.SessionManager"><method name="Logout"><arg type="u" direction="in"/></method></interface>
</node>`;
const nodeInfo = Gio.DBusNodeInfo.new_for_xml(XML);
const iface = n => nodeInfo.lookup_interface(n);

const impl = {
    GetExtensionInfo(uuid) { log(`GetExtensionInfo ${uuid}`); return new GLib.Variant('(a{sv})', [dict]); },
    EnableExtension(uuid) { log(`EnableExtension ${uuid}`); return new GLib.Variant('(b)', [true]); },
    Restart() { log('Restart'); return null; },
    Logout(u) { log(`Logout ${u}`); return null; },
};
const handler = (_c, _s, _p, _i, method, params, inv) => {
    const r = impl[method](...params.recursiveUnpack());
    inv.return_value(r);
};
const conn = Gio.DBus.session;
const reg = (path, name) => conn.register_object(path, iface(name), handler, null, null);
reg('/org/gnome/Shell', 'org.gnome.Shell.Extensions');
reg('/io/github/luancomputacao/GnoGlass', 'io.github.luancomputacao.GnoGlass');
reg('/org/gnome/SessionManager', 'org.gnome.SessionManager');
let owned = 0;
const onOwned = () => { if (++owned === 2) Gio.File.new_for_path(`${dir}/ready`).create(Gio.FileCreateFlags.NONE, null).close(null); };
Gio.bus_own_name_on_connection(conn, 'org.gnome.Shell', Gio.BusNameOwnerFlags.NONE, onOwned, null);
Gio.bus_own_name_on_connection(conn, 'org.gnome.SessionManager', Gio.BusNameOwnerFlags.NONE, onOwned, null);
new GLib.MainLoop(null, false).run();
