import hashlib, os, shutil, subprocess, tempfile, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CLI = REPO / 'bin' / 'glass-theme'
ROOT = os.environ.get('GLASS_TEST_ROOT', '')
KEYS = ['/org/gnome/desktop/interface/gtk-theme', '/org/gnome/desktop/interface/color-scheme',
        '/org/gnome/desktop/wm/preferences/button-layout',
        '/org/gnome/shell/extensions/dash-to-dock/custom-background-color',
        '/org/gnome/shell/extensions/pop-shell/hint-color-rgba',
        '/org/gnome/shell/extensions/pop-cosmic/clock-alignment']


def setUpModule():
    # Proteção: só roda dentro do runner isolado.
    if not ROOT or not os.environ['HOME'].startswith(ROOT):
        raise RuntimeError('rode via tests/run-cli-tests.sh (ambiente isolado)')


ENV = {}  # HOME e XDG_* do teste corrente (preenchido no setUp)


def run(*args, check=True):
    env = dict(os.environ, **ENV, GLASS_THEME_SYSTEM_EXT_DIR=str(SYS_EXT), GLASS_THEME_DIST=str(FAKE_DIST), GLASS_THEME_PALETTES=str(REPO / 'palettes.json'))
    return subprocess.run([str(CLI), *args], capture_output=True, text=True, env=env, check=check)


def dconf(*args):
    return subprocess.run(['dconf', *args], capture_output=True, text=True, check=True).stdout.strip()


def snapshot():
    files = {}
    for p in sorted(Path(ENV['HOME']).rglob('*')):
        if p.is_file() and 'dconf' not in p.parts:
            files[str(p)] = hashlib.sha256(p.read_bytes()).hexdigest()
        elif p.is_dir():
            files[str(p)] = 'dir'
    return {'dconf': {k: dconf('read', k) for k in KEYS}, 'files': files}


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
        for k in KEYS:
            dconf('reset', k)
        shutil.rmtree(FAKE_DIST, ignore_errors=True)
        shutil.rmtree(SYS_EXT, ignore_errors=True)
        SYS_EXT.mkdir()
        for d in ('Glass-Latte', 'Glass-macOS-Dark'):
            for gtk in ('gtk-3.0', 'gtk-4.0'):
                (FAKE_DIST / d / gtk).mkdir(parents=True)
                (FAKE_DIST / d / gtk / 'gtk.css').write_text(f'/* {d} {gtk} */\n')
            (FAKE_DIST / d / 'index.theme').write_text('[Desktop Entry]\n')
            (FAKE_DIST / d / 'colors.json').write_text('{"selected_bg": "#0975e3"}\n')
        # Estado "do usuário" antes de instalar.
        dconf('write', KEYS[0], "'Pop-dark'")
        dconf('write', KEYS[1], "'prefer-dark'")
        self.gtk4 = self.home / '.config' / 'gtk-4.0'
        self.gtk4.mkdir(parents=True, exist_ok=True)
        (self.gtk4 / 'gtk.css').write_text('/* css do usuário */\n')
        self.flatpak_global = self.home / '.local' / 'share' / 'flatpak' / 'overrides' / 'global'

    def tearDown(self):
        run('uninstall', check=False)
        for k in KEYS:
            dconf('reset', k)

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
        self.assertEqual(dconf('read', KEYS[0]), "'Glass-Latte'")
        self.assertEqual(dconf('read', KEYS[1]), "'default'")
        self.assertEqual(dconf('read', KEYS[2]), "'close,minimize,maximize:appmenu'")
        self.assertEqual(dconf('read', KEYS[3]), 'false')
        css = (self.gtk4 / 'gtk.css').read_text()
        self.assertIn('/.themes/Glass-Latte/gtk-4.0/gtk.css', css)
        self.assertIn('variante aplicada: latte', run('status').stdout)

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
        mf = Path(ENV['XDG_STATE_HOME']) / 'glass-theme' / 'manifest.json'
        m = json.loads(mf.read_text()); del m['dconf'][KEYS[4]]; mf.write_text(json.dumps(m))
        dconf('write', KEYS[4], "'rgb(1,2,3)'")
        run('apply', 'latte'); run('uninstall')
        self.assertEqual(dconf('read', KEYS[4]), "'rgb(1,2,3)'")

    def test_install_twice_keeps_original_backup(self):
        before = snapshot()
        run('install'); run('apply', 'latte'); run('install'); run('apply', 'macos-dark')
        run('uninstall')
        self.assertEqual(snapshot(), before)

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
        self.assertIn('GTK_THEME=Glass-Latte', global_file.read_text())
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
        self.assertIn('GTK_THEME=Glass-Latte', self.flatpak_global.read_text())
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
        self.assertEqual((self.gtk4 / 'gtk.css.glass-backup').read_text(), 'ORIGINAL')
        self.assertIn('gtk.css.glass-backup', r.stderr)

    def test_uninstall_survives_deleted_gtk4_dir(self):
        before = snapshot()
        run('install'); run('apply', 'latte')
        shutil.rmtree(self.gtk4)
        run('uninstall')
        self.assertEqual((self.gtk4 / 'gtk.css').read_text(), '/* css do usuário */\n')
        self.assertFalse(Path(ENV['XDG_STATE_HOME'], 'glass-theme').exists())


if __name__ == '__main__':
    unittest.main()
