
// Anexado pelo tests/nested.sh depois do harness. No modo headless (GGC_SHOT_DIR), o próprio Shell grava a tela.
function _ggcShot(msg) {
    log(msg);
    const dir = GLib.getenv('GGC_SHOT_DIR');
    if (!dir)
        return;
    const name = msg.slice('GGC-SHOT '.length);
    const stream = Gio.File.new_for_path(`${dir}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    new Shell.Screenshot().screenshot(false, stream, (o, res) => {
        try {
            o.screenshot_finish(res);
        } catch (e) {
            log(`GGC-SHOT-ERRO ${name}: ${e.message}`);
        }
        stream.close(null);
    });
}
