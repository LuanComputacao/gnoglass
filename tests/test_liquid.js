// Geometria da pílula líquida (extension/liquid.js): uma passada rápida pela lista não deixa rastro.
// uso: gjs tests/test_liquid.js
imports.searchPath.unshift(`${imports.gi.GLib.path_get_dirname(imports.system.programPath)}/../extension`);
const L = imports.liquid;
const h = 32, items = 8;
let fail = 0;
const check = (ok, msg) => {
    if (!ok) {
        fail++;
        printerr(`FALHOU: ${msg}`);
    }
};
// O mouse passa por 8 itens, um a cada `step` ms; cada item novo reinicia o pulo da pílula de onde ela está.
for (const step of [16, 35, 120]) {
    for (const dir of [1, -1]) {
        const row = i => ({top: (dir > 0 ? i : items - 1 - i) * h, height: h});
        let pill = row(0), from = pill, to = pill, t0 = 0, worst = 0, f = null;
        for (let ms = 0; ms <= step * (items - 1) + L.LIQUID_MS; ms += 8) {
            const next = row(Math.min(Math.floor(ms / step), items - 1));
            if (next.top !== to.top) {
                from = pill;
                to = next;
                t0 = ms;
            }
            f = L.liquidFrame(Math.min((ms - t0) / L.LIQUID_MS, 1), from, to);
            pill = {top: f.top, height: f.height};
            worst = Math.max(worst, f.height / h);
        }
        check(worst <= L.MAX_STRETCH + 1e-9, `passo ${step}ms dir ${dir}: pílula de ${worst.toFixed(2)} linhas`);
        check(Math.abs(f.top - to.top) < 0.5 && Math.abs(f.height - h) < 0.5, `passo ${step}ms dir ${dir}: não assentou no último item`);
    }
}
// Pulo de um item mais alto para um baixo: o 1º quadro continua onde a pílula estava.
const f0 = L.liquidFrame(0, {top: 0, height: 3 * h}, {top: 3 * h, height: h});
check(f0.top === 0 && f0.height === 3 * h, `pulo de item alto saltou no 1º quadro (${f0.top}, ${f0.height})`);
print(fail ? `${fail} falha(s)` : 'ok: pílula líquida');
imports.system.exit(fail ? 1 : 0);
