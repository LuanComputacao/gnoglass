// runCli e messageFor. gjs -m, sem tela.
import GLib from 'gi://GLib';
import System from 'system';
import {runCli, messageFor} from '../../app/cli.js';

GLib.setenv('LANGUAGE', 'en', true);
let failed = 0;
const check = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        print(`FALHOU ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
    }
};
const loop = new GLib.MainLoop(null, false);
(async () => {
    check('saída e código', await runCli('/bin/sh', ['-c', 'echo out; echo err >&2; exit 3']), {code: 3, stdout: 'out\n', stderr: 'err\n'});
    check('inexistente', (await runCli('/nao/existe', [])).code, 127);
    check('morto por sinal', (await runCli('/bin/sh', ['-c', 'kill -9 $$'])).code, 1);
    const msgs = {
        2: 'A required tool is missing', 3: 'This variant is not installed', 4: 'Glass is not installed',
        5: 'Removed, but some settings could not be restored', 6: 'Another glass-theme is running; try again in a moment',
        1: 'Something went wrong', 99: 'Something went wrong',
    };
    for (const [c, m] of Object.entries(msgs))
        check(`mensagem ${c}`, messageFor(Number(c)), m);
    loop.quit();
})();
loop.run();
print(failed ? `CLI-TEST FALHOU (${failed})` : 'CLI-TEST ok');
System.exit(failed ? 1 : 0);
