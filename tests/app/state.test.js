// Tabela da spec §5.3, linha a linha. gjs -m, sem tela.
import System from 'system';
import {decide} from '../../app/state.js';

const status = {installed: true, version: '0.2.0', applied: 'macos-dark', gtk_theme: 'GnoGlass-macOS-Dark', ext_installed: true, ext_enabled: true};
const base = {status, extInfo: {state: 1, version: 2}, diskExtVersion: 2, session: 'x11', appVersion: '0.2.0', userThemes: false};
const cases = [
    // nome, mudanças, página, avisos, canRestart
    ['tudo em ordem', {}, 'panel', '', true],
    ['CLI falhou', {status: null}, 'error', '', true],
    ['não instalado', {status: {...status, installed: false}}, 'install', '', true],
    ['sem D-Bus do Shell', {extInfo: null}, 'panel', 'no-shell', false],
    ['extensão não carregada (x11)', {extInfo: {}}, 'panel', 'activate', false],
    ['extensão com erro', {extInfo: {state: 3, error: 'boom', version: 2}}, 'panel', 'ext-error', false],
    ['extensão desatualizada', {extInfo: {state: 4, error: '', version: 2}}, 'panel', 'ext-error', false],
    ['extensão desligada', {extInfo: {state: 2, version: 2}}, 'panel', 'ext-disabled', false],
    ['extensão só iniciada', {extInfo: {state: 6, version: 2}}, 'panel', 'ext-disabled', false],
    ['versão nova no disco', {diskExtVersion: 3}, 'panel', 'restart', true],
    ['versão do disco desconhecida', {diskExtVersion: null}, 'panel', '', true],
    ['app mais novo que o tema', {status: {...status, version: '0.1.0'}}, 'panel', 'update', true],
    ['manifesto sem versão', {status: {...status, version: null}}, 'panel', 'update', true],
    ['User Themes ligada', {userThemes: true}, 'panel', 'user-themes', true],
    ['wayland não reinicia', {session: 'wayland'}, 'panel', '', false],
    ['vários avisos, na ordem', {extInfo: {}, status: {...status, version: '0.1.0'}, userThemes: true}, 'panel', 'activate,update,user-themes', false],
];
let failed = 0;
for (const [name, change, page, notices, canRestart] of cases) {
    const r = decide({...base, ...change});
    const got = [r.page, r.notices.map(n => n.id).join(','), r.canRestart];
    if (JSON.stringify(got) !== JSON.stringify([page, notices, canRestart])) {
        failed++;
        print(`FALHOU ${name}: ${JSON.stringify(got)}`);
    }
}
const err = decide({...base, extInfo: {state: 3, error: 'boom', version: 2}}).notices[0];
if (err.message !== 'boom') { failed++; print('FALHOU ext-error sem a mensagem do Shell'); }
const act = decide({...base, extInfo: {}, session: 'wayland'}).notices[0];
if (act.session !== 'wayland') { failed++; print('FALHOU activate sem a sessão'); }
const upd = decide({...base, status: {...status, version: '0.1.0'}}).notices[0];
if (upd.version !== '0.2.0') { failed++; print('FALHOU update sem a versão do app'); }
print(failed ? `STATE-TEST FALHOU (${failed})` : 'STATE-TEST ok');
System.exit(failed ? 1 : 0);
