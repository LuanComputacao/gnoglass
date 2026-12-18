// Galeria mínima para capturas do tema (usada por tests/gtk-shots.sh quando não há widget-factory).
// uso: gjs tests/gtk-gallery.js 3.0|4.0 [square|animate]   (square: sem barra de título nem decoração, quinas quadradas; animate: redesenha a janela inteira a cada quadro)
const ver = ARGV[0] || '3.0';
imports.gi.versions.Gtk = ver;
const { Gtk, GLib } = imports.gi;
const G4 = ver === '4.0';
if (G4) Gtk.init(); else Gtk.init(null);

const add = (box, w) => (G4 ? box.append(w) : box.pack_start(w, false, false, 0));
const css = (w, c) => (G4 ? w.add_css_class(c) : w.get_style_context().add_class(c));
const vbox = () => {
  const b = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8 });
  b.set_margin_top(12); b.set_margin_bottom(12); b.set_margin_start(12); b.set_margin_end(12);
  return b;
};
const hbox = () => new Gtk.Box({ orientation: Gtk.Orientation.HORIZONTAL, spacing: 8 });

const win = new Gtk.Window({ title: 'GnoGlass', default_width: 900, default_height: 620 });
const header = new Gtk.HeaderBar();
if (G4) header.set_title_widget(new Gtk.Label({ label: 'GnoGlass' }));
else { header.set_title('GnoGlass'); header.set_show_close_button(true); }
header.set_decoration_layout('close,minimize,maximize:');
if (ARGV[1] === 'square') win.set_decorated(false);
else win.set_titlebar(header);

// Coluna de controles
const col = vbox();
const row1 = hbox();
add(row1, Gtk.Button.new_with_label('Botão'));
const sug = Gtk.Button.new_with_label('Sugerido'); css(sug, 'suggested-action'); add(row1, sug);
const dst = Gtk.Button.new_with_label('Destrutivo'); css(dst, 'destructive-action'); add(row1, dst);
const dis = Gtk.Button.new_with_label('Desativado'); dis.set_sensitive(false); add(row1, dis);
add(col, row1);

const entry = new Gtk.Entry({ text: 'Texto selecionado e entrada' });
add(col, entry);

const row2 = hbox();
const sw = new Gtk.Switch({ active: true, valign: Gtk.Align.CENTER }); add(row2, sw);
const sw2 = new Gtk.Switch({ active: false, valign: Gtk.Align.CENTER }); add(row2, sw2);
const chk = Gtk.CheckButton.new_with_label('Check'); chk.set_active(true); add(row2, chk);
const chk2 = Gtk.CheckButton.new_with_label('Vazio'); add(row2, chk2);
add(col, row2);

const row3 = hbox();
let r1, r2;
if (G4) {
  r1 = Gtk.CheckButton.new_with_label('Radio A'); r2 = Gtk.CheckButton.new_with_label('Radio B'); r2.set_group(r1);
} else {
  r1 = Gtk.RadioButton.new_with_label_from_widget(null, 'Radio A');
  r2 = Gtk.RadioButton.new_with_label_from_widget(r1, 'Radio B');
}
r1.set_active(true); add(row3, r1); add(row3, r2);
add(col, row3);

const scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, 100, 1);
scale.set_draw_value(false); scale.set_value(40); scale.set_hexpand(true); scale.set_size_request(260, -1);
add(col, scale);
const scale2 = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, 100, 1);
scale2.set_draw_value(false); scale2.set_value(70); scale2.add_mark(50, Gtk.PositionType.BOTTOM, '50'); scale2.set_size_request(260, -1);
add(col, scale2);

const combo = new Gtk.ComboBoxText();
['Primeira opção', 'Segunda opção', 'Terceira opção'].forEach(t => combo.append_text(t));
combo.set_active(0);
add(col, combo);

const pb = new Gtk.ProgressBar({ fraction: 0.6 }); add(col, pb);

// Lista com uma linha selecionada
const list = new Gtk.ListBox();
const rows = [];
['Documentos', 'Imagens', 'Música', 'Vídeos'].forEach(t => {
  const r = new Gtk.ListBoxRow();
  const l = new Gtk.Label({ label: t, xalign: 0 });
  l.set_margin_top(6); l.set_margin_bottom(6); l.set_margin_start(8);
  if (G4) r.set_child(l); else r.add(l);
  if (G4) list.append(r); else list.add(r);
  rows.push(r);
});
list.select_row(rows[1]);
list.set_size_request(180, -1);

// Notebook com abas
const nb = new Gtk.Notebook();
nb.append_page(col, new Gtk.Label({ label: 'Controles' }));
const p2 = vbox(); add(p2, new Gtk.Label({ label: 'Segunda aba' }));
nb.append_page(p2, new Gtk.Label({ label: 'Outra aba' }));
nb.set_hexpand(true); nb.set_vexpand(true);

const body = hbox();
if (G4) { body.append(list); body.append(nb); } else { body.pack_start(list, false, false, 0); body.pack_start(nb, true, true, 0); }
if (G4) win.set_child(body); else win.add(body);

entry.select_region(0, 5);
if (ARGV[1] === 'animate') win.add_tick_callback(() => { pb.set_fraction((GLib.get_monotonic_time() % 2e6) / 2e6); win.queue_draw(); return GLib.SOURCE_CONTINUE; });
const loop = new GLib.MainLoop(null, false);
if (G4) {
  win.connect('close-request', () => { loop.quit(); return false; });
  win.present();
} else {
  win.connect('destroy', () => loop.quit());
  win.show_all();
}
loop.run();
