import hashlib, os, shutil, subprocess, tempfile, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CLI = REPO / 'bin' / 'glass-theme'
ROOT = os.environ.get('GLASS_TEST_ROOT', '')
KEYS = ['/org/gnome/desktop/interface/gtk-theme', '/org/gnome/desktop/interface/color-scheme',
        '/org/gnome/desktop/wm/preferences/button-layout']


def setUpModule():
    # Proteção: só roda dentro do runner isolado.
    if not ROOT or not os.environ['HOME'].startswith(ROOT):
        raise RuntimeError('rode via tests/run-cli-tests.sh (ambiente isolado)')


def run(*args, check=True):
    env = dict(os.environ, GLASS_THEME_DIST=str(FAKE_DIST), GLASS_THEME_PALETTES=str(REPO / 'palettes.json'))
    return subprocess.run([str(CLI), *args], capture_output=True, text=True, env=env, check=check)


def dconf(*args):
    return subprocess.run(['dconf', *args], capture_output=True, text=True, check=True).stdout.strip()


def snapshot():
    files = {}
    for p in sorted(Path(os.environ['HOME']).rglob('*')):
        if p.is_file() and 'dconf' not in p.parts:
            files[str(p)] = hashlib.sha256(p.read_bytes()).hexdigest()
        elif p.is_dir():
            files[str(p)] = 'dir'
    return {'dconf': {k: dconf('read', k) for k in KEYS}, 'files': files}


FAKE_DIST = Path(ROOT or tempfile.gettempdir()) / 'dist'


class CliTest(unittest.TestCase):
    def setUp(self):
        for k in KEYS:
            dconf('reset', k)
        shutil.rmtree(FAKE_DIST, ignore_errors=True)
        for d in ('Glass-Latte', 'Glass-macOS-Dark'):
            for gtk in ('gtk-3.0', 'gtk-4.0'):
                (FAKE_DIST / d / gtk).mkdir(parents=True)
                (FAKE_DIST / d / gtk / 'gtk.css').write_text(f'/* {d} {gtk} */\n')
            (FAKE_DIST / d / 'index.theme').write_text('[Desktop Entry]\n')
        # Estado "do usuário" antes de instalar.
        dconf('write', KEYS[0], "'Pop-dark'")
        dconf('write', KEYS[1], "'prefer-dark'")
        gtk4 = Path(os.environ['XDG_CONFIG_HOME']) / 'gtk-4.0'
        gtk4.mkdir(parents=True, exist_ok=True)
        (gtk4 / 'gtk.css').write_text('/* css do usuário */\n')

    def tearDown(self):
        run('uninstall', check=False)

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
        css = (Path(os.environ['XDG_CONFIG_HOME']) / 'gtk-4.0' / 'gtk.css').read_text()
        self.assertIn('/.themes/Glass-Latte/gtk-4.0/gtk.css', css)
        self.assertIn('variante aplicada: latte', run('status').stdout)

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
        global_file = Path(os.environ['XDG_DATA_HOME']) / 'flatpak' / 'overrides' / 'global'
        existed = global_file.exists()
        run('install'); run('apply', 'latte')
        self.assertIn('GTK_THEME=Glass-Latte', global_file.read_text())
        run('uninstall')
        self.assertEqual(global_file.exists(), existed)


if __name__ == '__main__':
    unittest.main()
