import json, re, subprocess, sys, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import palette  # noqa: E402

IDS = ['latte', 'latte-mauve', 'latte-rose', 'frappe', 'macchiato', 'mocha',
       'macos-light', 'macos-dark', 'macos-graphite-light', 'macos-graphite-dark']
HEX = re.compile(r'^#[0-9a-f]{6}$')


class PaletteTest(unittest.TestCase):
    def test_ids_and_fields(self):
        variants = palette.load()
        self.assertEqual([v['id'] for v in variants], IDS)
        for v in variants:
            self.assertIn(v['mode'], ('light', 'dark'))
            for key in ('base', 'mantle', 'crust', 'text', 'subtext', 'accent', 'onAccent'):
                self.assertRegex(v[key].lower(), HEX, f"{v['id']}.{key}")

    def test_dark_variants_have_dark_in_dir(self):
        # pop-cosmic/pop-shell escolhem dark.css/light.css procurando estes tokens no nome do tema.
        tokens = ('dark', 'adapta', 'plata', 'dracula')
        for v in palette.load():
            has = any(t in v['dir'].lower() for t in tokens)
            self.assertEqual(has, v['mode'] == 'dark', f"{v['id']}: {v['dir']}")
            if v['mode'] == 'dark':
                self.assertIn('dark', v['dir'].lower(), v['id'])

    def test_variants_js_dirs_match_palettes(self):
        js = (ROOT / 'extension' / 'variants.js').read_text()
        pairs = re.findall(r"id: '([^']+)', dir: '([^']+)'", js)
        self.assertEqual(pairs, [(v['id'], v['dir']) for v in palette.load()])

    def test_contrast_known_values(self):
        self.assertAlmostEqual(palette.contrast('#ffffff', '#000000'), 21.0, places=2)
        self.assertAlmostEqual(palette.contrast('#ffffff', '#007aff'), 4.02, places=2)

    def test_derived_colors_meet_aa(self):
        for v in palette.load():
            d = palette.derive(v)
            self.assertGreaterEqual(palette.contrast(d['text'], d['base']), 4.5, v['id'])
            self.assertGreaterEqual(palette.contrast(d['dim_fg'], d['base']), 4.5, v['id'])
            self.assertGreaterEqual(palette.contrast(d['onAccent'], d['selected_bg']), 4.5, v['id'])
            self.assertEqual(d['accent'], v['accent'].lower(), 'accent must never change')

    def test_link_and_dim_fg_meet_aa_on_base_and_mantle(self):
        for v in palette.load():
            d = palette.derive(v)
            for name in ('link', 'dim_fg'):
                for bg in ('base', 'mantle'):
                    self.assertGreaterEqual(palette.contrast(d[name], d[bg]), 4.5, f"{v['id']} {name}/{bg}")

    def test_glass_dim_fg_meets_aa_on_both_worst_backdrops(self):
        # Fundo efetivo do vidro: tinta (GLASS_TINT_ALPHA) sobre o desfoque de preto puro ou de
        # branco puro (escurecido pelo brilho). Calculado aqui à parte, sem os helpers do palette.
        a, br = palette.GLASS_TINT_ALPHA, palette.GLASS_BRIGHTNESS
        for v in palette.load():
            d = palette.derive(v)
            base = [int(d['base'][i:i + 2], 16) for i in (1, 3, 5)]
            for behind in (0, 255 * br):
                bg = '#%02x%02x%02x' % tuple(round(a * c + (1 - a) * behind) for c in base)
                self.assertGreaterEqual(palette.contrast(d['glass_dim_fg'], bg), 4.5, f"{v['id']} sobre {behind}")

    def test_only_failing_colors_are_adjusted(self):
        by_id = {v['id']: palette.derive(v) for v in palette.load()}
        self.assertEqual(by_id['mocha']['selected_bg'], '#cba6f7')        # 8.07, untouched
        self.assertNotEqual(by_id['macos-light']['selected_bg'], '#007aff')  # 4.02, darkened
        self.assertNotEqual(by_id['latte']['dim_fg'], '#6c6f85')          # 4.37, strengthened
        self.assertEqual(by_id['frappe']['dim_fg'], '#a5adce')            # 5.55, untouched

    def test_scss_and_cli(self):
        text = palette.scss(palette.load()[7])
        self.assertIn("$variant: 'dark';", text)
        for var in ('$glass_base', '$glass_selected_bg', '$glass_dim_fg', '$glass_glass_dim_fg',
                    '$glass_tint_alpha', '$glass_on_accent'):
            self.assertIn(var, text)
        out = subprocess.run([sys.executable, str(ROOT / 'tools/palette.py'), 'json', 'macos-light'],
                             capture_output=True, text=True, check=True).stdout
        self.assertGreaterEqual(palette.contrast('#ffffff', json.loads(out)['selected_bg']), 4.5)


    def test_cli_contract(self):
        cli = [sys.executable, str(ROOT / 'tools/palette.py')]
        ids = subprocess.run(cli + ['ids'], capture_output=True, text=True, check=True).stdout.split()
        self.assertEqual(ids, IDS)
        mode = subprocess.run(cli + ['get', 'macos-dark', 'mode'], capture_output=True, text=True, check=True).stdout
        self.assertEqual(mode, 'dark\n')
        bad = subprocess.run(cli + ['json', 'nope'], capture_output=True, text=True)
        self.assertEqual(bad.returncode, 3)
        self.assertIn('variante desconhecida: nope', bad.stderr)
        scss = palette.scss(palette.load()[0])
        for var in ('base', 'mantle', 'crust', 'text', 'subtext', 'dim_fg', 'accent', 'on_accent', 'selected_bg'):
            self.assertIn(f'$glass_{var}:', scss)

if __name__ == '__main__':
    unittest.main()
