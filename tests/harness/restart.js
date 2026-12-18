// Harness de tests/nested.sh: o objeto D-Bus do Restart() aparece no enable(), responde NotSupported
// no Wayland (o Shell de teste é --headless --wayland) e some no disable().
function _testHarness() {
    if (!GLib.getenv('GNOGLASS_ISOLATED')) {
        log('GGC-CHECK FALHOU: fora do ambiente isolado de tests/nested.sh');
        return;
    }
    const {Gio} = imports.gi;
    const PATH = '/io/github/luancomputacao/GnoGlass', IFACE = 'io.github.luancomputacao.GnoGlass';
    const failures = [];
    const check = (ok, what) => { if (!ok) { failures.push(what); log(`GGC-CHECK problema: ${what}`); } };
    // Assíncrono: o próprio Shell responde pelo barramento; uma chamada síncrona travaria o loop.
    const call = (iface, method, cb) => Gio.DBus.session.call('org.gnome.Shell', PATH, iface, method, null, null,
        Gio.DBusCallFlags.NONE, 5000, null, (conn, res) => {
            let out = null, err = null;
            try { out = conn.call_finish(res); } catch (e) { err = e; }
            cb(out, err);
        });
    const hasIface = (out, err) => !err && out.deepUnpack()[0].includes(IFACE);
    call('org.freedesktop.DBus.Introspectable', 'Introspect', (out, err) => {
        check(hasIface(out, err), `interface ${IFACE} exportada após enable()`);
        call(IFACE, 'Restart', (_o, err2) => {
            check(err2 && Gio.DBusError.get_remote_error(err2) === 'org.freedesktop.DBus.Error.NotSupported',
                'Restart() responde NotSupported no Wayland');
            _extension.disable();
            call('org.freedesktop.DBus.Introspectable', 'Introspect', (out3, err3) => {
                check(!hasIface(out3, err3), 'interface some após disable()');
                _extension.enable();
                log(failures.length ? `GGC-CHECK FALHOU: ${failures.join('; ')}` : 'GGC-CHECK ok');
                log('GGC-DONE');
            });
        });
    });
}
