import fcntl, hashlib, json, os, shutil, subprocess, tempfile, time, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CLI = REPO / 'bin' / 'gnoglass'
ROOT = os.environ.get('GNOGLASS_TEST_ROOT', '')
KEYS = ['/org/gnome/desktop/interface/gtk-theme', '/org/gnome/desktop/interface/color-scheme',
        '/org/gnome/desktop/wm/preferences/button-layout',
        '/org/gnome/shell/extensions/dash-to-dock/custom-background-color',
        '/org/gnome/shell/extensions/pop-shell/hint-color-rgba',
        '/org/gnome/shell/extensions/pop-cosmic/clock-alignment']
UUID = 'gnoglass@luancomputacao'
EXT_KEYS = ['/org/gnome/shell/enabled-extensions', '/org/gnome/shell/disabled-extensions']
EXT_SETTINGS = '/org/gnome/shell/extensions/gnoglass/'


def setUpModule():
    # Proteção: só roda dentro do runner isolado.
    if not ROOT or not os.environ['HOME'].startswith(ROOT):
        raise RuntimeError('rode via tests/run-cli-tests.sh (ambiente isolado)')


ENV = {}  # HOME e XDG_* do teste corrente (preenchido no setUp)


def run(*args, check=True, **extra_env):
    env = dict(os.environ, **ENV, GNOGLASS_SYSTEM_EXT_DIR=str(SYS_EXT), GNOGLASS_DIST=str(FAKE_DIST), GNOGLASS_PALETTES=str(REPO / 'palettes.json'), **extra_env)
    return subprocess.run([str(CLI), *args], capture_output=True, text=True, env=env, check=check, timeout=60)


def dconf(*args):
    return subprocess.run(['dconf', *args], capture_output=True, text=True, check=True).stdout.strip()


def snapshot():
    files = {}
    for p in sorted(Path(ENV['HOME']).rglob('*')):
        if p.is_symlink():
            files[str(p)] = ('link', os.readlink(p))
        elif p.is_file() and 'dconf' not in p.parts:
            files[str(p)] = hashlib.sha256(p.read_bytes()).hexdigest()
        elif p.is_dir():
            files[str(p)] = 'dir'
    return {'dconf': dconf('dump', '/'), 'files': files}  # a árvore inteira, não só as chaves conhecidas (B-M4)


FAKE_DIST = Path(ROOT or tempfile.gettempdir()) / 'dist'
SYS_EXT = Path(ROOT or tempfile.gettempdir()) / 'sysext'  # "/usr/share/gnome-shell/extensions" do teste


def make_home(full=True):
    """HOME descartável por teste. O dconf é o da sessão D-Bus do runner (um só db, em
    $XDG_CONFIG_HOME/dconf do runner); o link .config/dconf o torna visível ao CLI, e as 3 chaves
    são zeradas no setUp/tearDown. full=False: sem ~/.local/{share,state} nem ~/.config/gtk-4.0."""
    home = Path(tempfile.mkdtemp(prefix='t', dir=ROOT)) / 'home'
    (home / '.config').mkdir(parents=True)
    shared = Path(os.environ['XDG_CONFIG_HOME']) / 'dconf'
    shared.mkdir(parents=True, exist_ok=True)
    (home / '.config' / 'dconf').symlink_to(shared)
    if full:
        (home / '.local' / 'share').mkdir(parents=True)
        (home / '.local' / 'state').mkdir(parents=True)
    ENV.clear()
    ENV.update(HOME=str(home), XDG_CONFIG_HOME=str(home / '.config'), XDG_DATA_HOME=str(home / '.local' / 'share'),
               XDG_STATE_HOME=str(home / '.local' / 'state'))
    return home


class CliTest(unittest.TestCase):
    def setUp(self):
        self.home = make_home()
        for k in KEYS + EXT_KEYS:
            dconf('reset', k)
        dconf('reset', '-f', EXT_SETTINGS)
        shutil.rmtree(FAKE_DIST, ignore_errors=True)
        shutil.rmtree(SYS_EXT, ignore_errors=True)
        SYS_EXT.mkdir()
        for d in ('GnoGlass-Latte', 'GnoGlass-macOS-Dark', 'GnoGlass-macOS-Light'):
            for gtk in ('gtk-3.0', 'gtk-4.0'):
                (FAKE_DIST / d / gtk).mkdir(parents=True)
                (FAKE_DIST / d / gtk / 'gtk.css').write_text(f'/* {d} {gtk} */\n')
            (FAKE_DIST / d / 'index.theme').write_text('[Desktop Entry]\n')
            (FAKE_DIST / d / 'colors.json').write_text('{"selected_bg": "#0975e3"}\n')
            (FAKE_DIST / d / 'assets').mkdir()  # o dist real tem 40 symlinks em assets/scalable
            (FAKE_DIST / d / 'assets' / 'a.svg').write_text('<svg/>')
            (FAKE_DIST / d / 'assets' / 'b.svg').symlink_to('a.svg')
        # Estado "do usuário" antes de instalar.
        dconf('write', KEYS[0], "'Pop-dark'")
        dconf('write', KEYS[1], "'prefer-dark'")
        self.gtk4 = self.home / '.config' / 'gtk-4.0'
        self.gtk4.mkdir(parents=True, exist_ok=True)
        (self.gtk4 / 'gtk.css').write_text('/* css do usuário */\n')
        self.flatpak_global = self.home / '.local' / 'share' / 'flatpak' / 'overrides' / 'global'

    def tearDown(self):
        run('uninstall', check=False)
        for k in KEYS + EXT_KEYS:
            dconf('reset', k)
        dconf('reset', '-f', EXT_SETTINGS)

    def test_roundtrip_restores_exact_state(self):
        before = snapshot()
        run('install')
        run('apply', 'macos-dark')
        run('apply', 'latte')
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_apply_sets_every_target(self):
        run('install')
        run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[0]), "'GnoGlass-Latte'")
        self.assertEqual(dconf('read', KEYS[1]), "'default'")
        self.assertEqual(dconf('read', KEYS[2]), "'close,minimize,maximize:appmenu'")
        self.assertEqual(dconf('read', KEYS[3]), 'false')
        css = (self.gtk4 / 'gtk.css').read_text()
        self.assertIn('/.themes/GnoGlass-Latte/gtk-4.0/gtk.css', css)
        self.assertIn('applied variant: latte', run('status').stdout)

    def test_pop_shell_hint_color_roundtrip(self):
        dconf('write', KEYS[4], "'rgb(111,0,198)'")  # valor do usuário
        before = snapshot()
        run('install'); run('apply', 'macos-dark')
        self.assertEqual(dconf('read', KEYS[4]), "'rgb(9,117,227)'")  # selected_bg #0975e3
        run('apply', 'latte'); run('uninstall')
        self.assertEqual(dconf('read', KEYS[4]), "'rgb(111,0,198)'")
        self.assertEqual(snapshot(), before)

    def test_hint_color_without_prior_value_is_reset(self):
        before = snapshot()
        run('install'); run('apply', 'latte'); run('uninstall')
        self.assertEqual(dconf('read', KEYS[4]), '')
        self.assertEqual(snapshot(), before)

    def test_pop_cosmic_clock_right_and_restore(self):
        (SYS_EXT / 'pop-cosmic@system76.com').mkdir()
        before = snapshot()  # clock-alignment vazio (padrão)
        run('install'); run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[5]), "'RIGHT'")
        run('uninstall')
        self.assertEqual(dconf('read', KEYS[5]), '')
        self.assertEqual(snapshot(), before)

    def test_pop_cosmic_preexisting_alignment_restored(self):
        (SYS_EXT / 'pop-cosmic@system76.com').mkdir()
        dconf('write', KEYS[5], "'LEFT'")
        run('install'); run('apply', 'latte'); run('uninstall')
        self.assertEqual(dconf('read', KEYS[5]), "'LEFT'")

    def test_pop_cosmic_in_user_extensions_dir(self):
        (Path(ENV['XDG_DATA_HOME']) / 'gnome-shell/extensions/pop-cosmic@system76.com').mkdir(parents=True)
        run('install'); run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[5]), "'RIGHT'")

    def test_clock_untouched_without_pop_cosmic(self):
        run('install'); run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[5]), '')

    def test_apply_after_install_from_older_manifest_backs_up_new_keys(self):
        # manifesto sem as chaves novas (instalação anterior): o apply guarda o valor atual
        import json
        run('install')
        mf = Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json'
        m = json.loads(mf.read_text()); del m['dconf'][KEYS[4]]; mf.write_text(json.dumps(m))
        dconf('write', KEYS[4], "'rgb(1,2,3)'")
        run('apply', 'latte'); run('uninstall')
        self.assertEqual(dconf('read', KEYS[4]), "'rgb(1,2,3)'")

    def test_install_twice_keeps_original_backup(self):
        before = snapshot()
        run('install'); run('apply', 'latte'); run('install'); run('apply', 'macos-dark')
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_install_skips_leftover_dirs_in_dist(self):
        # um build antigo deixa pastas fora do palettes.json (ex.: GnoGlass-Mocha de antes do R35)
        (FAKE_DIST / 'GnoGlass-Mocha' / 'gtk-3.0').mkdir(parents=True)
        run('install')
        themes = Path(ENV['HOME']) / '.themes'
        self.assertFalse((themes / 'GnoGlass-Mocha').exists())
        self.assertTrue((themes / 'GnoGlass-Latte').exists())

    def test_uninstall_is_repeatable(self):
        run('install'); run('uninstall')
        self.assertEqual(run('uninstall').returncode, 0)

    def test_unknown_variant(self):
        run('install')
        r = run('apply', 'nao-existe', check=False)
        self.assertEqual(r.returncode, 3)
        self.assertIn('nao-existe', r.stderr)

    def test_apply_before_install(self):
        r = run('apply', 'latte', check=False)
        self.assertEqual(r.returncode, 4)
        self.assertIn('install', r.stderr)

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_override_restored(self):
        global_file = self.flatpak_global
        existed = global_file.exists()
        run('install'); run('apply', 'latte')
        self.assertIn('GTK_THEME=GnoGlass-Latte', global_file.read_text())
        run('uninstall')
        self.assertEqual(global_file.exists(), existed)

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_preexisting_keyfile_restored_exactly(self):
        # comentário, CRLF e chave duplicada (o GKeyFile aceita; o configparser estrito não)
        raw = b'[Context]\r\n# meu comentario\r\nfilesystems=home;\r\nfilesystems=host;\r\n\r\n[Environment]\r\nFOO=bar\r\n'
        self.flatpak_global.parent.mkdir(parents=True)
        self.flatpak_global.write_bytes(raw)
        before = snapshot()
        run('install'); run('apply', 'latte')
        self.assertIn('GTK_THEME=GnoGlass-Latte', self.flatpak_global.read_text())
        run('uninstall')
        self.assertEqual(self.flatpak_global.read_bytes(), raw)
        self.assertEqual(snapshot(), before)

    def test_roundtrip_without_xdg_state_dirs(self):
        shutil.rmtree(self.home / '.local')
        shutil.rmtree(self.gtk4)
        before = snapshot()
        run('install'); run('apply', 'macos-dark'); run('apply', 'latte')
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_gtk_css_replaced_between_applies(self):
        css = self.gtk4 / 'gtk.css'
        css.write_text('ORIGINAL')
        run('install'); run('apply', 'macos-dark')
        css.write_text('GRADIENCE')  # outra ferramenta reescreve o arquivo
        run('apply', 'latte')
        r = run('uninstall')
        self.assertEqual(css.read_text(), 'GRADIENCE')
        self.assertEqual((self.gtk4 / 'gtk.css.gnoglass-backup').read_text(), 'ORIGINAL')
        self.assertIn('gtk.css.gnoglass-backup', r.stderr)

    def test_uninstall_survives_deleted_gtk4_dir(self):
        before = snapshot()
        run('install'); run('apply', 'latte')
        shutil.rmtree(self.gtk4)
        run('uninstall')
        self.assertEqual((self.gtk4 / 'gtk.css').read_text(), '/* css do usuário */\n')
        self.assertFalse(Path(ENV['XDG_STATE_HOME'], 'gnoglass').exists())

    # --- lote final: frente X ---

    def test_gtk_css_symlink_is_backed_up_and_restored_as_link(self):  # B-I1
        css = self.gtk4 / 'gtk.css'
        css.unlink()
        (self.home / 'dotfiles').mkdir()
        (self.home / 'dotfiles' / 'gtk.css').write_text('STOW')
        css.symlink_to('../../dotfiles/gtk.css')
        before = snapshot()
        run('install'); run('apply', 'latte')
        self.assertFalse(css.is_symlink())
        self.assertEqual((self.home / 'dotfiles' / 'gtk.css').read_text(), 'STOW')  # nada escrito através do link
        r = run('uninstall')
        self.assertTrue(css.is_symlink())
        self.assertEqual(os.readlink(css), '../../dotfiles/gtk.css')
        self.assertIn('previous state restored', r.stdout)
        self.assertEqual(snapshot(), before)

    def test_gtk_css_broken_symlink_not_written_through(self):  # B-I1, variante
        css = self.gtk4 / 'gtk.css'
        css.unlink()
        css.symlink_to('../nao-existe.css')
        before = snapshot()
        run('install'); run('apply', 'latte')
        self.assertFalse((self.home / '.config' / 'nao-existe.css').exists())
        run('uninstall')
        self.assertEqual(os.readlink(css), '../nao-existe.css')
        self.assertEqual(snapshot(), before)

    def test_uninstall_reports_missing_backup_instead_of_restored(self):  # B-I1: "restaurado" só quando restaurou
        run('install'); run('apply', 'latte')
        shutil.rmtree(Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'backup' / 'gtk-4.0')
        r = run('uninstall', check=False)
        self.assertEqual(r.returncode, 5)
        self.assertNotIn('previous state restored', r.stdout)
        self.assertIn('gtk.css', r.stderr)

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_global_edited_after_apply_keeps_user_changes(self):  # B-I2
        run('install'); run('apply', 'latte')
        g = self.flatpak_global
        kf = g.read_text()
        g.write_text(kf.replace('[Environment]', '[Environment]\nMANGOHUD=1').replace('~/.themes:ro;', '~/.themes:ro;~/Games;'))
        run('uninstall')
        left = g.read_text()
        self.assertIn('MANGOHUD=1', left)
        self.assertIn('~/Games', left)
        self.assertNotIn('GnoGlass-', left)
        self.assertNotIn('~/.themes:ro', left)
        self.assertNotIn('xdg-config/gtk-4.0:ro', left)

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_global_prior_gtk_theme_comes_back_when_edited(self):  # B-I2
        self.flatpak_global.parent.mkdir(parents=True)
        self.flatpak_global.write_text('[Environment]\nGTK_THEME=Adwaita\n')
        run('install'); run('apply', 'latte')
        self.flatpak_global.write_text(self.flatpak_global.read_text() + '\n[Session Bus Policy]\nx.y=talk\n')
        run('uninstall')
        left = self.flatpak_global.read_text()
        self.assertIn('GTK_THEME=Adwaita', left)
        self.assertIn('x.y=talk', left)

    def test_uninstall_disables_active_extension(self):  # B-I3, A-I3
        # gdbus de mentira: registra a chamada que o CLI faria ao Shell
        stub = Path(ROOT) / 'stubbin'
        stub.mkdir(exist_ok=True)
        log = Path(ROOT) / 'gdbus.log'
        log.unlink(missing_ok=True)
        (stub / 'gdbus').write_text(f'#!/bin/sh\necho "$@" >> {log}\ncase "$*" in *NameHasOwner*) echo "(true,)";; esac\n')
        (stub / 'gdbus').chmod(0o755)
        path = f'{stub}:{os.environ["PATH"]}'
        dconf('write', EXT_KEYS[0], "['outra@x']")
        before = snapshot()
        run('install', PATH=path)
        dconf('write', EXT_KEYS[0], f"['outra@x', '{UUID}']")
        dconf('write', EXT_SETTINGS + 'clock-right', 'false')
        dconf('write', EXT_SETTINGS + 'liquid-glass', 'true')
        run('uninstall', PATH=path)
        self.assertIn(f'org.gnome.Shell.Extensions.DisableExtension {UUID}', log.read_text())
        self.assertEqual(dconf('read', EXT_KEYS[0]), "['outra@x']")
        self.assertEqual(dconf('list', EXT_SETTINGS), '')
        self.assertEqual(snapshot(), before)

    def test_uninstall_extension_only_enabled_entry_resets_key(self):  # B-I3: a chave volta a "sem valor"
        before = snapshot()
        run('install')
        dconf('write', EXT_KEYS[0], f"['{UUID}']")
        dconf('write', EXT_KEYS[1], f"['{UUID}']")
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_install_over_install_with_symlinked_dist_upgrades(self):  # adiado -> Important
        before = snapshot()
        run('install'); run('apply', 'latte')
        (FAKE_DIST / 'GnoGlass-Latte' / 'gtk-4.0' / 'gtk.css').write_text('/* v2 */\n')
        (FAKE_DIST / 'GnoGlass-Latte' / 'assets' / 'novo.svg').write_text('<svg v2/>')
        run('install')
        theme = Path(ENV['HOME']) / '.themes' / 'GnoGlass-Latte'
        self.assertEqual((theme / 'gtk-4.0' / 'gtk.css').read_text(), '/* v2 */\n')
        self.assertTrue((theme / 'assets' / 'novo.svg').exists())
        self.assertTrue((theme / 'assets' / 'b.svg').is_symlink())
        ext = Path(ENV['XDG_DATA_HOME']) / 'gnome-shell' / 'extensions' / UUID
        self.assertTrue((ext / 'metadata.json').is_file())
        self.assertTrue((ext / 'schemas' / 'gschemas.compiled').is_file())
        self.assertFalse(list(theme.parent.glob('.*gnoglass-*')))
        run('apply', 'macos-dark'); run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_preexisting_glass_theme_is_backed_up_and_restored(self):  # adiado -> Important
        mine = self.home / '.themes' / 'GnoGlass-Latte'
        mine.mkdir(parents=True)
        (mine / 'meu.css').write_text('MEU')
        before = snapshot()
        run('install'); run('apply', 'latte')
        self.assertFalse((mine / 'meu.css').exists())
        run('uninstall')
        self.assertEqual((mine / 'meu.css').read_text(), 'MEU')
        self.assertEqual(snapshot(), before)

    def test_clock_right_off_is_respected(self):  # A-M3
        (SYS_EXT / 'pop-cosmic@system76.com').mkdir()
        dconf('write', EXT_SETTINGS + 'clock-right', 'false')
        run('install'); run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[5]), '')

    def test_corrupt_manifest_gives_message_and_force_exit(self):  # B-M1
        before = snapshot()
        run('install'); run('apply', 'latte')
        Path(ENV['XDG_STATE_HOME'], 'gnoglass', 'manifest.json').write_text('{')
        st = run('status', check=False)
        self.assertEqual(st.returncode, 0)
        self.assertIn('--force', st.stderr)
        for cmd in (('uninstall',), ('apply', 'latte'), ('install',)):
            r = run(*cmd, check=False)
            self.assertEqual(r.returncode, 1)
            self.assertIn('--force', r.stderr)
            self.assertNotIn('Traceback', r.stderr)
        run('uninstall', '--force')
        self.assertEqual((self.gtk4 / 'gtk.css').read_text(), '/* css do usuário */\n')
        self.assertEqual(snapshot()['dconf'], before['dconf'])
        # pode sobrar pasta vazia (não sabemos quais criamos), mas nenhum arquivo nosso
        left = [k for k, v in snapshot()['files'].items() if v != 'dir' and k not in before['files']]
        self.assertEqual(left, [])
        self.assertFalse(list((Path(ENV['HOME']) / '.themes').glob('GnoGlass-*')))

    def test_apply_waits_for_state_lock(self):  # B-M2, A-M1
        run('install')
        fd = os.open(Path(ENV['XDG_STATE_HOME']) / 'gnoglass', os.O_RDONLY)
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            env = dict(os.environ, **ENV, GNOGLASS_PALETTES=str(REPO / 'palettes.json'))
            proc = subprocess.Popen([str(CLI), 'apply', 'latte'], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            time.sleep(1.0)
            self.assertIsNone(proc.poll(), 'o apply devia esperar a trava')
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)
        out, err = proc.communicate(timeout=30)
        self.assertEqual(proc.returncode, 0, err)

    def test_unexpected_exception_is_one_line_unless_debug(self):
        run('install')
        Path(ENV['XDG_STATE_HOME'], 'gnoglass', 'manifest.json').write_text('{}')  # JSON válido, sem as chaves
        r = run('apply', 'latte', check=False)
        self.assertEqual(r.returncode, 1)
        self.assertNotIn('Traceback', r.stderr)
        self.assertEqual(len(r.stderr.strip().splitlines()), 1)
        r = run('apply', 'latte', check=False, GNOGLASS_DEBUG='1')
        self.assertIn('Traceback', r.stderr)

    # --- lote final, rodada 2: frente C ---

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_edit_then_second_apply_then_uninstall_keeps_edit(self):  # B-I2'
        run('install'); run('apply', 'latte')
        g = self.flatpak_global
        g.write_text(g.read_text().replace('[Environment]', '[Environment]\nMANGOHUD=1'))  # o Flatseal
        run('apply', 'macos-dark')  # o sync da paleta: refaz o hash
        run('uninstall')
        left = g.read_text()
        self.assertIn('MANGOHUD=1', left)
        self.assertNotIn('GnoGlass-', left)
        self.assertNotIn('~/.themes:ro', left)

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_edit_between_install_and_first_apply_is_kept(self):  # B-I2'
        run('install')
        self.flatpak_global.parent.mkdir(parents=True, exist_ok=True)
        self.flatpak_global.write_text('[Environment]\nMANGOHUD=1\n')
        run('apply', 'latte'); run('apply', 'macos-dark'); run('uninstall')
        self.assertEqual(self.flatpak_global.read_text().strip(), '[Environment]\nMANGOHUD=1')

    @unittest.skipUnless(shutil.which('flatpak'), 'flatpak ausente')
    def test_flatpak_old_manifest_without_sha256_is_cleaned(self):  # B-M-a
        self.flatpak_global.parent.mkdir(parents=True)
        self.flatpak_global.write_text('[Environment]\nFOO=bar\n')
        run('install'); run('apply', 'latte')
        mf = Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json'
        m = json.loads(mf.read_text())
        for k in ('sha256', 'added_fs', 'prev_theme', 'edited'):
            m['flatpak_global'].pop(k, None)  # manifesto de um CLI antigo
        mf.write_text(json.dumps(m))
        run('uninstall')
        left = self.flatpak_global.read_text()
        self.assertIn('FOO=bar', left)
        self.assertNotIn('GTK_THEME', left)
        self.assertNotIn('~/.themes:ro', left)
        self.assertNotIn('xdg-config/gtk-4.0:ro', left)

    def test_clock_alignment_written_only_on_first_apply(self):  # A-M3
        (SYS_EXT / 'pop-cosmic@system76.com').mkdir()
        before = snapshot()
        run('install'); run('apply', 'latte')
        self.assertEqual(dconf('read', KEYS[5]), "'RIGHT'")
        dconf('write', KEYS[5], "'LEFT'")  # o usuário muda nas Configurações do Pop
        run('apply', 'macos-dark')
        self.assertEqual(dconf('read', KEYS[5]), "'LEFT'")
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_busy_lock_times_out_with_exit_6(self):  # A-N3
        run('install')
        fd = os.open(Path(ENV['XDG_STATE_HOME']) / 'gnoglass', os.O_RDONLY)
        fcntl.flock(fd, fcntl.LOCK_EX)
        try:
            t = time.monotonic()
            r = run('apply', 'latte', check=False, GNOGLASS_LOCK_TIMEOUT='1')
            self.assertEqual(r.returncode, 6, r.stderr)
            self.assertIn('busy', r.stderr)
            self.assertLess(time.monotonic() - t, 15)
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)
        self.assertEqual(run('apply', 'latte').returncode, 0)  # liberada, o apply passa

    def test_hung_external_command_times_out(self):  # A-N3
        stub = Path(ROOT) / 'hangbin'
        stub.mkdir(exist_ok=True)
        (stub / 'dconf').write_text('#!/bin/sh\nsleep 30\n')
        (stub / 'dconf').chmod(0o755)
        t = time.monotonic()
        r = run('status', check=False, PATH=f'{stub}:{os.environ["PATH"]}', GNOGLASS_CMD_TIMEOUT='1')
        self.assertEqual(r.returncode, 1)
        self.assertIn('timed out', r.stderr)
        self.assertLess(time.monotonic() - t, 15)

    def test_leftover_swap_dirs_are_removed_by_install_and_uninstall(self):  # B-M-d
        before = snapshot()
        run('install')
        themes = Path(ENV['HOME']) / '.themes'
        (themes / '.GnoGlass-Latte.gnoglass-old').mkdir()
        (themes / '.GnoGlass-Latte.gnoglass-old' / 'x').write_text('x')
        run('install')  # a troca de sempre limpa o .gnoglass-old
        self.assertFalse((themes / '.GnoGlass-Latte.gnoglass-old').exists())
        (themes / '.GnoGlass-Latte.gnoglass-old').mkdir()
        (themes / '.GnoGlass-macOS-Dark.gnoglass-new').mkdir()
        run('uninstall')
        self.assertEqual(snapshot(), before)

    def test_help_documents_exit_codes(self):
        r = run('--help')
        for code in ('0 ok', '2 missing dependency', '3 variant', '4 theme not installed', '5 uninstalled', '6 busy'):
            self.assertIn(code, r.stdout)

    def status_json(self):
        r = run('status', '--json')
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout)

    def test_status_json_not_installed(self):
        self.assertEqual(self.status_json(), {'installed': False, 'version': None, 'applied': None,
                                              'gtk_theme': 'Pop-dark', 'ext_installed': False, 'ext_enabled': False})

    def test_status_json_installed_and_applied(self):
        run('install')
        run('apply', 'macos-dark')
        s = self.status_json()
        self.assertEqual(s, {'installed': True, 'version': (REPO / 'VERSION').read_text().strip(), 'applied': 'macos-dark',
                             'gtk_theme': 'GnoGlass-macOS-Dark', 'ext_installed': True, 'ext_enabled': True})

    def test_status_json_corrupt_manifest(self):
        run('install')
        (Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json').write_text('{nope')
        r = run('status', '--json')
        self.assertEqual(r.returncode, 0)
        self.assertFalse(json.loads(r.stdout)['installed'])
        self.assertTrue(r.stderr.strip())

    def test_install_records_version_also_on_reinstall(self):
        run('install')
        manifest = Path(ENV['XDG_STATE_HOME']) / 'gnoglass' / 'manifest.json'
        m = json.loads(manifest.read_text())
        m['installed_version'] = '0.0.1'
        manifest.write_text(json.dumps(m))
        run('install')
        self.assertEqual(self.status_json()['version'], (REPO / 'VERSION').read_text().strip())

    def test_install_enables_extension_and_uninstall_restores_lists(self):
        dconf('write', EXT_KEYS[0], "['other@x']")
        dconf('write', EXT_KEYS[1], f"['{UUID}', 'gone@y']")
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]), f"['other@x', '{UUID}']")
        self.assertEqual(dconf('read', EXT_KEYS[1]), "['gone@y']")
        run('uninstall')
        # o UUID sai das duas listas (a extensão foi apagada); o resto volta como era
        self.assertEqual(dconf('read', EXT_KEYS[0]), "['other@x']")
        self.assertEqual(dconf('read', EXT_KEYS[1]), "['gone@y']")

    def test_install_enables_extension_from_unset_lists(self):
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]), f"['{UUID}']")
        run('uninstall')
        self.assertEqual(dconf('read', EXT_KEYS[0]), '')

    def test_reinstall_does_not_duplicate_uuid(self):
        run('install')
        run('install')
        self.assertEqual(dconf('read', EXT_KEYS[0]).count(UUID), 1)

    def test_apply_auto(self):
        run('install')
        for scheme, gtk, want in (("'prefer-dark'", "'Adwaita'", 'macos-dark'), ("'default'", "'Pop-dark'", 'macos-dark'),
                                  ("'default'", "'Adwaita-Dark'", 'macos-dark'),
                                  ("'default'", "'Adwaita'", 'macos-light')):
            with self.subTest(scheme=scheme, gtk=gtk):
                dconf('write', KEYS[1], scheme)
                dconf('write', KEYS[0], gtk)
                r = run('apply', 'auto')
                self.assertIn(f'variant {want} applied', r.stdout)
                self.assertEqual(self.status_json()['applied'], want)

    def test_status_json_ext_disabled_wins_over_enabled(self):
        run('install')
        dconf('write', EXT_KEYS[0], f"['{UUID}']")
        dconf('write', EXT_KEYS[1], f"['{UUID}']")
        self.assertFalse(self.status_json()['ext_enabled'])

    def test_force_uninstall_removes_locale(self):
        src = Path(ROOT) / 'locale-src'
        (src / 'xx' / 'LC_MESSAGES').mkdir(parents=True, exist_ok=True)
        (src / 'xx' / 'LC_MESSAGES' / 'gnoglass.mo').write_bytes(b'fake')
        run('install', GNOGLASS_LOCALE=str(src))
        loc = Path(ENV['XDG_DATA_HOME']) / 'gnoglass-cli' / 'locale'
        self.assertTrue(loc.is_dir())
        Path(ENV['XDG_STATE_HOME'], 'gnoglass', 'manifest.json').write_text('{')
        run('uninstall', '--force', GNOGLASS_LOCALE=str(src))
        self.assertFalse(loc.exists())

    def test_apply_auto_not_installed(self):
        self.assertEqual(run('apply', 'auto', check=False).returncode, 4)

    def test_install_copies_locale(self):
        src = Path(ROOT) / 'locale-src'
        (src / 'xx' / 'LC_MESSAGES').mkdir(parents=True, exist_ok=True)
        (src / 'xx' / 'LC_MESSAGES' / 'gnoglass.mo').write_bytes(b'fake')
        run('install', GNOGLASS_LOCALE=str(src))
        self.assertTrue((Path(ENV['XDG_DATA_HOME']) / 'gnoglass-cli' / 'locale' / 'xx' / 'LC_MESSAGES' / 'gnoglass.mo').is_file())
        run('uninstall', GNOGLASS_LOCALE=str(src))
        self.assertFalse((Path(ENV['XDG_DATA_HOME']) / 'gnoglass-cli' / 'locale').exists())

    def test_messages_are_english_source(self):
        r = run('apply', 'nope', check=False)
        self.assertEqual(r.returncode, 3)
        self.assertIn('unknown variant', r.stderr)

    @unittest.skipUnless(os.environ.get('GNOGLASS_LOCALE'), 'msgfmt ausente: locale pt_BR não compilado')
    def test_messages_pt_br(self):
        r = run('apply', 'nope', check=False, LANGUAGE='pt_BR')
        self.assertEqual(r.returncode, 3)
        self.assertIn('variante desconhecida', r.stderr)


if __name__ == '__main__':
    unittest.main()
