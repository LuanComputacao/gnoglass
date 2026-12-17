/* exported RoundedCorners */

// Cantos arredondados nas janelas. Um RoundedMaskEffect (copiado da paleta, não importado) no ator da
// superfície de cada Meta.WindowActor corta só as quatro quinas do retângulo do quadro (get_frame_rect)
// e deixa passar tudo o que está fora dele: a sombra que o GTK desenha no próprio buffer fica intacta.
// A sombra do Mutter (janelas sem CSD) não é filha da superfície e também não é tocada.

const {Gio, GLib, GObject, Meta, Shell} = imports.gi;
const Main = imports.ui.main;

const WINDOW_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];

const RoundedMaskEffect = GObject.registerClass({GTypeName: 'GlassThemeWindowMask'},
class RoundedMaskEffect extends Shell.GLSLEffect {
    // Medidas em px de palco (buffer, raio, quadro); `k` é quantos px de palco vale uma unidade da superfície (2 num cliente
    // Wayland em escala 2 no modo físico, onde o Mutter amplia a superfície por um child transform; 1 nos demais).
    setShape(width, height, radius, frame, k) {
        const o = this._shape;
        if (o && o.width === width && o.height === height && o.radius === radius && o.k === k && o.frame.every((v, i) => v === frame[i]))
            return; // nada mudou: os uniforms e o quadro pintado continuam valendo
        this._shape = {width, height, radius, frame, k};
        this.applied = null; // força reescrever os uniforms na próxima pintura
        this.queue_repaint(); // sem isso a janela parada continua com a máscara antiga até redesenhar
    }

    vfunc_build_pipeline() {
        this._locations = null; // pipeline novo: as locations e os valores antigos não valem mais
        this.applied = null;
        this.add_glsl_snippet(Shell.SnippetHook.FRAGMENT,
            'uniform vec3 area;\nuniform vec4 frame;\n', // largura e altura do FBO, raio; x, y, largura, altura do quadro (todos em unidades do FBO)
            'vec2 p = cogl_tex_coord_in[0].xy * area.xy - frame.xy;\n' +
            'vec2 half_size = frame.zw * 0.5;\n' +
            'vec2 q = abs(p - half_size) - (half_size - area.z);\n' +
            'float d = length(max(q, 0.0)) - area.z;\n' +
            'vec2 b = abs(p - half_size) - half_size;\n' +
            'float inside = clamp(0.5 - max(b.x, b.y), 0.0, 1.0);\n' + // 1 dentro do quadro, 0 fora (sombra)
            'float corner = clamp(min(q.x, q.y) + 0.5, 0.0, 1.0);\n' + // só os quadrados das quinas: as bordas retas não mudam
            'float cut = inside * corner * (1.0 - clamp(0.5 - d, 0.0, 1.0));\n' + // 1 no que sobra da quina, fora do arco
            // O recorte mostraria o fundo sem sombra: no lugar dele vai a sombra do GTK logo fora da quina do quadro.
            'vec2 dir = sign(p - half_size);\n' +
            'vec2 near = (frame.xy + half_size + dir * (half_size + 1.0)) / area.xy;\n' +
            // Fora de [0,1] (janela sem sombra nenhuma) não há sombra: transparente, sem depender do wrap mode.
            'vec4 shadow = (near == clamp(near, 0.0, 1.0)) ? texture2D(cogl_sampler0, near) : vec4(0.0);\n' +
            'cogl_color_out = mix(cogl_color_out, shadow, cut);\n',
            false);
    }

    // O shader trabalha no espaço do FBO do efeito: unidades da superfície (sem o child transform), com as coordenadas de
    // textura 0..1 cobrindo o FBO inteiro. Área, raio e quadro passam a esse espaço dividindo por `k`, mais a folga do FBO.
    //
    // Folga: o Clutter (_clutter_actor_box_enlarge_for_effects, clutter-actor.c, igual do 42 ao 44) amplia a caixa de uma
    // superfície em [0, W] para x2 = ceil(W + 0.75) e x1 = x2 - round(W) - 3; o FBO tem então round(W) + 3 de largura e a
    // origem da superfície cai a -x1 = alvo - ceil(W + 0.75) dele (2 à esquerda e 1 à direita para W inteiro, o que o check
    // de pixel mediu: 3,50 contra 3,51). Vale só com a superfície a partir de 0; uma subsuperfície Wayland fora do quadro
    // principal estende o volume de pintura e desloca a máscara (limite conhecido).
    //
    // Os uniforms só são reescritos depois de setShape ou de um pipeline novo: o FBO só muda de tamanho junto com a forma (o
    // tamanho da superfície dispara _update), então nada é lido, alocado nem escrito nas pinturas seguintes.
    vfunc_paint_target(node, paintContext) {
        const s = this._shape;
        if (s && !this.applied) {
            const k = s.k;
            const W = s.width / k, H = s.height / k;
            const [ok, tw, th] = this.get_target_size();
            const w = ok ? tw : W, h = ok ? th : H;
            const frame = [s.frame[0] / k + w - Math.ceil(W + 0.75), s.frame[1] / k + h - Math.ceil(H + 0.75), s.frame[2] / k, s.frame[3] / k];
            const area = [w, h, s.radius / k];
            this._locations ??= [this.get_uniform_location('area'), this.get_uniform_location('frame')];
            this.set_uniform_float(this._locations[0], 3, area);
            this.set_uniform_float(this._locations[1], 4, frame);
            if (ok) // sem tamanho do FBO ainda: escreve com o da forma e tenta de novo na pintura seguinte
                this.applied = [...area, ...frame]; // o que foi pro shader; o harness confere
        }
        super.vfunc_paint_target(node, paintContext);
    }
});

var RoundedCorners = class RoundedCorners {
    constructor() {
        this._settings = null;
        this._windows = new Map(); // Meta.WindowActor -> {win, surface, effect, ids}
        this._signals = []; // [objeto, id]
    }

    enable(settings) {
        this._settings = settings;
        // Modo lógico do Mutter (escala fracionária, experimental): o palco é lógico e o raio de um cliente X11 fica 1:1.
        this._logicalStage = Meta.is_wayland_compositor() && new Gio.Settings({schema_id: 'org.gnome.mutter'})
            .get_strv('experimental-features').includes('scale-monitor-framebuffer');
        this._signals = [
            [global.display, global.display.connect('window-created', (d, win) => this._track(win))],
            // Rede de segurança: o ator pode ainda não ter superfície em window-created.
            [global.window_manager, global.window_manager.connect('map', (wm, actor) => this._track(actor.meta_window))],
            [settings, settings.connect('changed::corner-radius', () => this._updateAll())],
            // A escala do raio de um cliente X11 vem do monitor, e a janela não muda de tamanho ao trocar de monitor nem
            // quando a escala muda (Configurações > Telas): sem isso a máscara fica com a escala antiga.
            [global.display, global.display.connect('window-entered-monitor', (d, monitor, win) => this._updateWindow(win))],
            [Main.layoutManager, Main.layoutManager.connect('monitors-changed', () => this._updateAll())],
        ];
        for (const actor of global.get_window_actors())
            this._track(actor.meta_window);
    }

    disable() {
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        this._signals = [];
        for (const actor of [...this._windows.keys()])
            this._untrack(actor);
        this._settings = null;
    }

    _track(win) {
        const actor = win?.get_compositor_private();
        if (!actor || this._windows.has(actor) || !WINDOW_TYPES.includes(win.get_window_type()))
            return;
        // O ator da superfície (e as subsuperfícies Wayland dele): a sombra do Mutter fica de fora.
        const surface = actor.get_first_child();
        if (!surface)
            return;
        const entry = {win, surface, effect: null, shape: null, ids: []};
        const update = () => this._update(actor);
        for (const [obj, names] of [[win, ['size-changed', 'notify::maximized-horizontally', 'notify::maximized-vertically', 'notify::fullscreen']],
            [surface, ['notify::size']]])
            for (const name of names)
                entry.ids.push([obj, obj.connect(name, update)]);
        entry.ids.push([actor, actor.connect('destroy', () => this._untrack(actor))]);
        this._windows.set(actor, entry);
        this._update(actor);
    }

    _untrack(actor) {
        const entry = this._windows.get(actor);
        if (!entry)
            return;
        this._windows.delete(actor);
        for (const [obj, id] of entry.ids)
            obj.disconnect(id);
        this._removeEffect(entry);
    }

    _removeEffect(entry) {
        if (!entry.effect)
            return;
        entry.surface.remove_effect(entry.effect);
        entry.effect = null;
    }

    _updateWindow(win) {
        const actor = win?.get_compositor_private();
        if (actor && this._windows.has(actor))
            this._update(actor);
    }

    _updateAll() {
        for (const actor of this._windows.keys())
            this._update(actor);
    }

    _update(actor) {
        const entry = this._windows.get(actor);
        const {win, surface} = entry;
        const frame = win.get_frame_rect();
        const buffer = win.get_buffer_rect();
        // k: px de palco por unidade da superfície, buffer_rect / tamanho da superfície (2 num cliente Wayland em escala 2 no
        // modo físico do 43/44; 1 em escala 1, no Xwayland, no X11 e no modo lógico). O raio (px lógicos do CSS/GTK) vira px de
        // palco: cliente Wayland, vezes k; cliente X11 (Xorg ou Xwayland), que não tem escala própria e cujo palco é físico,
        // vezes a escala do monitor (com guarda para janela sem monitor), exceto no modo lógico do Mutter, em que o palco já é
        // lógico e o raio fica 1:1.
        const k = buffer.width / (surface.get_size()[0] || buffer.width);
        let scale = k;
        if (win.get_client_type() !== Meta.WindowClientType.WAYLAND) {
            const monitor = win.get_monitor();
            scale = this._logicalStage ? 1 : global.display.get_monitor_scale(monitor >= 0 ? monitor : global.display.get_primary_monitor());
        }
        const radius = Math.min(this._settings.get_int('corner-radius') * scale, frame.width / 2, frame.height / 2);
        // Qualquer estado maximizado (inclusive meia tela) e tela cheia ficam sem máscara.
        const flat = win.maximized_horizontally || win.maximized_vertically || win.fullscreen || radius < 1;
        if (flat) {
            entry.shape = null;
            this._removeEffect(entry);
            return;
        }
        if (!entry.effect) {
            entry.effect = new RoundedMaskEffect({name: 'glass-corners'});
            surface.add_effect(entry.effect);
        }
        // Tudo em px de palco: as coordenadas de textura 0..1 cobrem a superfície, que ocupa o buffer_rect. Com escala 2 no
        // Wayland o Mutter escala a superfície por um child transform, então surface.get_size() (unidades da superfície)
        // não serve; o buffer_rect, como o frame_rect, já vem em px de palco.
        entry.shape = [buffer.width, buffer.height, radius, frame.x - buffer.x, frame.y - buffer.y, frame.width, frame.height];
        entry.effect.setShape(entry.shape[0], entry.shape[1], radius, entry.shape.slice(3), k);
    }
};
