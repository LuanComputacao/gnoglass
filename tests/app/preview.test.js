// Cartão de variante: cores e pixels do desenho Cairo. gjs -m, sem tela.
import Cairo from 'cairo';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import System from 'system';
import {cardColors, drawCard, hexToRgb} from '../../app/preview.js';

const root = GLib.path_get_dirname(GLib.path_get_dirname(GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0])));
const variants = JSON.parse(new TextDecoder().decode(Gio.File.new_for_path(`${root}/palettes.json`).load_contents(null)[1])).variants;
const outDir = GLib.getenv('GNOGLASS_TEST_OUT') || GLib.dir_make_tmp('gnoglass-preview-XXXXXX');
GLib.mkdir_with_parents(outDir, 0o755);

let failed = 0;
const fail = m => { failed++; print(`FALHOU ${m}`); };
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) <= 2);

const o = hexToRgb('#ff8000');
if (Math.abs(o[0] - 1) > 0.01 || Math.abs(o[1] - 0.502) > 0.01 || o[2] !== 0) fail(`hexToRgb ${o}`);

for (const v of variants) {
    const c = cardColors(v);
    for (const [k, src] of [['base', 'base'], ['border', 'crust'], ['header', 'mantle'], ['text', 'text'], ['subtext', 'subtext'], ['accent', 'accent'], ['onAccent', 'onAccent']])
        if (c[k] !== v[src]) fail(`${v.id}: ${k}`);
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, 150, 100);
    const cr = new Cairo.Context(surface);
    drawCard(cr, c);
    cr.$dispose();
    const png = `${outDir}/card-${v.id}.png`;
    surface.writeToPNG(png);
    const pb = GdkPixbuf.Pixbuf.new_from_file(png);
    const px = (x, y) => {
        const p = pb.get_pixels(), i = y * pb.get_rowstride() + x * pb.get_n_channels();
        return [p[i], p[i + 1], p[i + 2]];
    };
    const want = hex => hexToRgb(hex).map(x => Math.round(x * 255));
    for (const [x, y, hex, name] of [[75, 15, v.mantle, 'mantle'], [120, 85, v.base, 'base'], [44, 71, v.onAccent, 'onAccent'], [66, 71, v.accent, 'accent']])
        if (!near(px(x, y), want(hex))) fail(`${v.id}: pixel ${name} (${x},${y}) = ${px(x, y)} esperado ${want(hex)}`);
}
print(failed ? `PREVIEW-TEST FALHOU (${failed})` : 'PREVIEW-TEST ok');
System.exit(failed ? 1 : 0);
