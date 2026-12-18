import Gio from 'gi://Gio';
import Gettext from 'gettext';

const _ = Gettext.domain('glass-theme').gettext;
const N_ = s => s;
const MESSAGES = {
    2: N_('A required tool is missing'),
    3: N_('This variant is not installed'),
    4: N_('Glass is not installed'),
    5: N_('Removed, but some settings could not be restored'),
    6: N_('Another glass-theme is running; try again in a moment'),
};

export function messageFor(code) {
    return _(MESSAGES[code] ?? N_('Something went wrong'));
}

// Roda sem travar a janela. O CLI tem prazo próprio (60 s por comando, 120 s de trava): sem vigia aqui.
export function runCli(cmd, args) {
    return new Promise(resolve => {
        let proc;
        try {
            proc = Gio.Subprocess.new([cmd, ...args], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (e) {
            resolve({code: 127, stdout: '', stderr: e.message});
            return;
        }
        proc.communicate_utf8_async(null, null, (p, res) => {
            try {
                const [, stdout, stderr] = p.communicate_utf8_finish(res);
                resolve({code: p.get_if_exited() ? p.get_exit_status() : 1, stdout: stdout ?? '', stderr: stderr ?? ''});
            } catch (e) {
                resolve({code: 1, stdout: '', stderr: e.message});
            }
        });
    });
}
