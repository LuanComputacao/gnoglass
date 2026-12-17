/* exported GlassSurface */

// Vidro fosco de uma superfície do Shell: desfoque real, cantos arredondados e borda especular.
// Mesma técnica da paleta (gnome-gui-control, docs/LAYOUT.md §3.2): um Clutter.Clone de uiGroup
// desfocado em modo ACTOR e recortado por uma máscara GLSL. O Shell.BlurEffect BACKGROUND não
// aceita máscara e, no 42-44, não tem raio de canto: as quinas ficariam quadradas.

const {Clutter, GLib, GObject, Meta, Shell, St} = imports.gi;
const Main = imports.ui.main;

// GTypeName próprio: a paleta registra uma classe com o mesmo nome no mesmo processo do Shell.
const RoundedMaskEffect = GObject.registerClass({GTypeName: 'GlassThemeRoundedMask'},
class RoundedMaskEffect extends Shell.GLSLEffect {
    vfunc_build_pipeline() {
        this.add_glsl_snippet(Shell.SnippetHook.FRAGMENT,
            'uniform vec3 shape;\n', // largura, altura e raio em px
            'vec2 p = cogl_tex_coord_in[0].xy * shape.xy;\n' +
            'vec2 q = abs(p - shape.xy * 0.5) - (shape.xy * 0.5 - shape.z);\n' +
            'float d = length(max(q, 0.0)) - shape.z;\n' +
            'cogl_color_out *= clamp(0.5 - d, 0.0, 1.0);\n',
            false);
    }

    setShape(width, height, radius) {
        this.set_uniform_float(this.get_uniform_location('shape'), 3, [width, height, radius]);
    }
});

// O clone do vidro copia o uiGroup, que contém a própria superfície: sem isto ele se pinta de
// dentro de si mesmo (recursão infinita, derruba o Shell) e desfoca o próprio conteúdo. O ator com
// este efeito some só enquanto o clone de um vidro está pintando (contador do módulo); clones de
// terceiros do uiGroup, como a lupa do Shell, continuam vendo tudo. Contagem em `stats`, para o harness.
let _glassPaints = 0;
var stats = {own: 0, foreign: 0};

// Efeito mais interno da camada do clone: marca o intervalo em que o conteúdo dela é pintado.
const MarkGlassPaint = GObject.registerClass({GTypeName: 'GlassThemeMarkPaint'},
class MarkGlassPaint extends Clutter.Effect {
    vfunc_paint_node(node, paintContext) {
        _glassPaints++;
        try {
            this.get_actor().continue_paint(paintContext);
        } finally {
            _glassPaints--;
        }
    }
});

const SkipInClone = GObject.registerClass({GTypeName: 'GlassThemeSkipInClone'},
class SkipInClone extends Clutter.Effect {
    vfunc_paint_node(node, paintContext) {
        const actor = this.get_actor();
        if (_glassPaints > 0) {
            stats.own++;
            return;
        }
        if (actor.is_in_clone_paint())
            stats.foreign++;
        actor.continue_paint(paintContext);
    }
});

function _later(fn) {
    const laters = global.compositor?.get_laters?.();
    return laters ? laters.add(Meta.LaterType.BEFORE_REDRAW, fn) : Meta.later_add(Meta.LaterType.BEFORE_REDRAW, fn);
}

function _unlater(id) {
    const laters = global.compositor?.get_laters?.();
    if (laters)
        laters.remove(id);
    else
        Meta.later_remove(id);
}

// Camadas do vidro dentro de uma âncora 0x0 (LAYOUT.md §3.1: o tamanho animado delas não pode
// voltar para o cálculo do layout do pai). Opções:
//   radius  raio dos cantos em px (padrão: border-radius do CSS do ator)
//   rim     borda especular no topo
//   blur    falso = sem desfoque próprio (a barra já tem o BACKGROUND da extensão)
//   tint    falso = sem tinta nem classe glass-active
//   host    contêiner que recebe a âncora (padrão: o próprio ator). Precisa de layout que aloque
//           filhos desconhecidos: BoxLayout, BinLayout, Widget sem vfunc_allocate próprio.
//   slot    'bottom' (padrão, atrás do conteúdo), 'top', ou um filho de host para ficar abaixo dele
//   follow  ator cuja opacidade o vidro acompanha (quando host não é descendente dele)
//   onDestroy  chamada ao destruir a superfície (o ator foi descartado ou destroy() foi chamado)
//   skip    atores que somem dos clones, além da âncora (padrão: o ator; passe o contêiner de topo
//           da superfície, com o conteúdo que não deve aparecer desfocado atrás dela)
var GlassSurface = class GlassSurface {
    constructor(actor, {radius = null, rim = true, blur = true, tint = true, host = actor,
        slot = 'bottom', follow = null, skip = null, sigma = 30, brightness = 0.9, onDestroy = null} = {}) {
        this._onDestroy = onDestroy;
        this._actor = actor;
        this._host = host;
        this._radius = radius;
        this._tint = tint;
        this._ids = [];
        this._laterId = 0;
        this._clone = null;
        this._destroyed = false;
        this._skipped = [];
        this._skipEffects = [];
        this._anchor = null;
        this._binding = null;
        try {
            this._build(actor, {radius, rim, blur, tint, host, slot, follow, skip, sigma, brightness});
        } catch (e) {
            this.destroy(); // não deixa âncora nem efeito para trás
            throw e;
        }
    }

    _build(actor, {rim, blur, tint, host, slot, follow, skip, sigma, brightness}) {
        this._anchor = new Clutter.Actor({
            name: 'glass-anchor', width: 0, height: 0,
            x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START,
        });
        this._layers = [];

        if (blur && tint) {
            // A sombra do tema, desenhada pelo St, também cai por dentro de uma caixa transparente e
            // escurece o vidro: sai do ator (.glass-active) e vai para uma camada abaixo do desfoque,
            // que a esconde por dentro e a deixa só do lado de fora.
            this._shadowLayer = new St.Widget({name: 'glass-shadow', style_class: 'glass-shadow'});
            this._layers.push(this._shadowLayer);
        }
        if (blur) {
            this._glass = new Clutter.Actor({name: 'glass-blur-layer', clip_to_allocation: true});
            // uiGroup, não window_group: o Clone escala a fonte para o tamanho dele e o window_group é 0x0.
            this._clone = new Clutter.Clone({source: Main.uiGroup});
            this._glass.add_child(this._clone);
            this._mask = new RoundedMaskEffect({name: 'glass-mask'});
            this._glass.add_effect(this._mask); // antes do blur: roda depois dele
            this._glass.add_effect(new Shell.BlurEffect({
                name: 'glass-blur', mode: Shell.BlurMode.ACTOR, sigma, brightness,
            }));
            this._glass.add_effect(new MarkGlassPaint({name: 'glass-mark'})); // por último = mais interno
            this._layers.push(this._glass);
        }
        if (tint) {
            this._tintLayer = new St.Widget({name: 'glass-tint', style_class: 'glass-tint'});
            this._layers.push(this._tintLayer);
        }
        if (rim) {
            this._rim = new St.Widget({name: 'glass-rim', style_class: 'glass-rim'});
            this._layers.push(this._rim);
        }
        for (const layer of this._layers)
            this._anchor.add_child(layer);

        if (slot === 'top')
            host.add_child(this._anchor);
        else if (slot === 'bottom')
            host.insert_child_at_index(this._anchor, 0);
        else
            host.insert_child_below(this._anchor, slot);

        this._skipped = blur ? [...(skip ?? [actor]), this._anchor] : [];
        this._skipEffects = this._skipped.map(a => {
            const effect = new SkipInClone({name: 'glass-skip'});
            // Primeiro da lista = o mais externo. Um efeito offscreen anterior (o "dim" do Quick Settings 43/44,
            // ligado ao abrir um submenu) rodaria antes dele dentro do clone e reentraria no próprio FBO: segfault.
            const others = a.get_effects();
            others.forEach(o => a.remove_effect(o));
            a.add_effect(effect);
            others.forEach(o => a.add_effect(o));
            return effect;
        });
        if (follow)
            this._binding = follow.bind_property('opacity', this._anchor, 'opacity', GObject.BindingFlags.SYNC_CREATE);
        if (tint)
            actor.add_style_class_name('glass-active');

        this._ids.push([actor, actor.connect('destroy', () => this.destroy())]);
        this._ids.push([actor, actor.connect('notify::allocation', () => this._onAllocation())]);
        // O raio vem do CSS e o tema pode chegar depois da alocação (dock criado antes dele).
        if (GObject.signal_lookup('style-changed', actor.constructor.$gtype))
            this._ids.push([actor, actor.connect('style-changed', () => this._onAllocation())]);
        // A posição das camadas e o canto do clone dependem de alocações de vários ancestrais
        // (o menu abre depois de posicionado, o dock desliza): refaz quando qualquer uma muda.
        for (const a of [this._anchor, ...this._ancestors(actor, Main.uiGroup)]) {
            for (const signal of ['notify::allocation', 'notify::x', 'notify::y', 'notify::mapped', 'notify::translation-x', 'notify::translation-y', 'notify::scale-x'])
                this._ids.push([a, a.connect(signal, () => this._queueSync())]);
        }
        this._queueSync();
    }

    // Refaz a posição das camadas e do clone (o Shell mexe em atores sem avisar: monitores, overview).
    resync() {
        this._queueSync();
    }

    _ancestors(actor, stop) {
        const list = [];
        for (let a = actor; a && a !== stop; a = a.get_parent())
            list.push(a);
        return list;
    }

    // Posição de `actor` em coordenadas de `stop`, pela soma das alocações (a escala da animação
    // de abertura não entra na conta).
    _offset(actor, stop) {
        let x = 0, y = 0;
        for (const a of this._ancestors(actor, stop)) {
            const box = a.get_allocation_box();
            x += box.x1;
            y += box.y1;
        }
        return [x, y];
    }

    _onAllocation() {
        const radius = this._radius ?? this._actor.get_theme_node?.().get_border_radius(St.Corner.TOPLEFT) ?? 0;
        const [w, h] = this._actor.get_size();
        // Com raio 0 a SDF dá 0 em todo o interior e o alfa fica em 0,5: o piso de 1px mantém 1.
        this._mask?.setShape(w, h, Math.max(radius, 1));
        const style = `border-radius: ${radius}px;`;
        this._shadowLayer?.set_style(style);
        this._tintLayer?.set_style(style);
        this._rim?.set_style(style);
    }

    _queueSync() {
        if (!this._laterId)
            this._laterId = _later(() => {
                this._laterId = 0;
                this._sync();
                return GLib.SOURCE_REMOVE;
            });
    }

    _sync() {
        // get_allocation_box() num ator fora do stage força um relayout espúrio.
        if (this._destroyed || !this._actor.get_stage() || !this._anchor.get_stage())
            return;
        const [ax, ay] = this._offset(this._anchor, this._host);
        const [px, py] = this._offset(this._actor, this._host);
        // Tamanho e posição à mão: um BindConstraint de tamanho não refaz a alocação quando o ator
        // muda depois (o fundo do dock nasce com 20px de altura e cresce).
        const [w, h] = this._actor.get_size();
        for (const layer of this._layers) {
            layer.set_position(px - ax, py - ay);
            layer.set_size(w, h);
        }
        // O clone mostra o uiGroup a partir do canto do vidro. Posição de tela (não a soma das
        // alocações): o dock desliza por translation e o menu cresce por scale. Sob escala s, um
        // deslocamento local d vale s*d na tela, daí a divisão.
        if (this._clone) {
            const [tx, ty] = this._actor.get_transformed_position();
            const [tw] = this._actor.get_transformed_size();
            const w = this._actor.get_width();
            const scale = w > 0 && tw > 0 ? tw / w : 1;
            this._clone.set_position(-tx / scale, -ty / scale);
        }
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        if (this._laterId)
            _unlater(this._laterId);
        this._laterId = 0;
        for (const [obj, id] of this._ids)
            obj.disconnect(id);
        this._ids = [];
        this._skipped.forEach((a, i) => {
            try {
                a.remove_effect(this._skipEffects[i]);
            } catch (e) {
                // ator já descartado junto com a superfície
            }
        });
        this._binding?.unbind();
        this._binding = null;
        if (this._tint)
            this._actor.remove_style_class_name('glass-active');
        this._anchor?.destroy();
        this._onDestroy?.();
    }
};
