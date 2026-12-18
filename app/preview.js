import Gtk from 'gi://Gtk?version=4.0';
import Gettext from 'gettext';

const _ = Gettext.domain('glass-theme').gettext;

export const TRAFFIC = {close: '#ff5f57', min: '#febc2e', max: '#28c840'};

export function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

export function cardColors(v) {
    return {
        base: v.base, border: v.crust, header: v.mantle, text: v.text, subtext: v.subtext,
        accent: v.accent, onAccent: v.onAccent, close: TRAFFIC.close, min: TRAFFIC.min, max: TRAFFIC.max,
    };
}

function roundRect(cr, x, y, w, h, r) {
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    cr.arc(x + r, y + r, r, Math.PI, 3 * Math.PI / 2);
    cr.closePath();
}

const fill = (cr, hex) => cr.setSourceRGB(...hexToRgb(hex));

// Geometria fixa em 150x100 (spec §5.2); os testes conferem pixels dela.
export function drawCard(cr, c) {
    roundRect(cr, 6, 6, 138, 88, 8);
    fill(cr, c.base);
    cr.fillPreserve();
    cr.save();
    cr.clip();
    fill(cr, c.header);
    cr.rectangle(6, 6, 138, 18);
    cr.fill();
    cr.restore();
    roundRect(cr, 6.5, 6.5, 137, 87, 8);
    fill(cr, c.border);
    cr.setLineWidth(1);
    cr.stroke();
    [[18, c.close], [30, c.min], [42, c.max]].forEach(([x, col]) => {
        cr.arc(x, 15, 4, 0, 2 * Math.PI);
        fill(cr, col);
        cr.fill();
    });
    roundRect(cr, 16, 34, 90, 6, 3);
    fill(cr, c.text);
    cr.fill();
    roundRect(cr, 16, 46, 64, 6, 3);
    fill(cr, c.subtext);
    cr.fill();
    roundRect(cr, 16, 62, 56, 18, 9);
    fill(cr, c.accent);
    cr.fill();
    roundRect(cr, 26, 69, 36, 4, 2);
    fill(cr, c.onAccent);
    cr.fill();
}

export function createCard(variant, {onClicked}) {
    const colors = cardColors(variant);
    const button = new Gtk.Button({name: `card-${variant.id}`});
    button.add_css_class('flat');
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6});
    const area = new Gtk.DrawingArea({content_width: 150, content_height: 100, halign: Gtk.Align.CENTER});
    area.set_draw_func((_a, cr) => drawCard(cr, colors));
    const row = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 4, halign: Gtk.Align.CENTER});
    row.append(new Gtk.Label({label: _(variant.label), wrap: true, max_width_chars: 18, justify: Gtk.Justification.CENTER}));
    const check = new Gtk.Image({icon_name: 'object-select-symbolic', name: `check-${variant.id}`, visible: false});
    row.append(check);
    box.append(area);
    box.append(row);
    button.set_child(box);
    button.connect('clicked', () => onClicked(variant.id));
    button.setApplied = on => { check.visible = on; };
    return button;
}
