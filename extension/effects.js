/* exported Effects */

// Efeitos Liquid Glass do Shell: vidro fosco nas superfícies, menus que abrem com mola e a pílula
// de seleção líquida. Tudo é aplicado envolvendo métodos de protótipo do Shell (guardados e
// devolvidos em destroy()) e vale ao vivo pelas chaves liquid-glass e liquid-animations.
// Cada superfície é opcional: ausente nesta versão do Shell, é ignorada.

const {Clutter, GLib, GObject, Graphene, Shell, St} = imports.gi;
const Main = imports.ui.main;
const BoxPointer = imports.ui.boxpointer;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();
const {GlassSurface} = Me.imports.glass;
const Liquid = Me.imports.liquid;

// Custos do desfoque, do mais barato de cortar ao mais caro (docs: relatório da Task 10).
const MENU_SIGMA = 30;
const ALT_TAB_BLUR = true;

const OPEN_MS = 280;
const CLOSE_MS = 140;
const PILL_FADE_MS = 140;

// Atores cujo nome começa com glass- são nossos (o harness confere que nenhum sobra).
const _walk = (actor, fn) => {
    fn(actor);
    for (const child of actor.get_children())
        _walk(child, fn);
};

function _optional(fn) {
    try {
        return fn();
    } catch (e) {
        logError(e, 'glass-theme'); // 43/44 podem ter outra estrutura: não derruba o menu, mas deixa rastro
        return null;
    }
}

var Effects = class Effects {
    constructor(settings) {
        this._settings = settings;
        this._patches = [];
        this._menus = new Map(); // BoxPointer -> {surface, pill}
        this._watched = new Map(); // BoxPointer -> id do handler de destroy
        this._surfaces = new Map(); // ator -> GlassSurface (barra, dock, banner, OSD, Alt+Tab)
        this._signals = [];
        this._bannerIds = [];
        this._dockLater = 0;
        this._destroyed = false;

        try {
            this._patchMenus();
            this._patchOsd();
            this._patchSwitcher();
            this._signals.push(
                this._settings.connect('changed::liquid-glass', () => this._syncGlass()),
                this._settings.connect('changed::liquid-animations', () => this._syncPills()));
            this._watchBanner();
            this._watchDock();
            this._bannerIds.push([Main.layoutManager, Main.layoutManager.connect('monitors-changed', () => {
                for (const surface of this._surfaces.values())
                    surface.resync();
            })]);
            this._syncGlass();
        } catch (e) {
            this.destroy(); // não deixa protótipo envolvido nem sinal conectado
            throw e;
        }
    }

    destroy() {
        this._destroyed = true;
        for (const id of this._signals)
            this._settings.disconnect(id);
        this._signals = [];
        for (const [obj, name, orig] of this._patches)
            obj[name] = orig;
        this._patches = [];
        if (this._dockLater) {
            GLib.source_remove(this._dockLater);
            this._dockLater = 0;
        }
        for (const [obj, id] of this._bannerIds)
            obj.disconnect(id);
        this._bannerIds = [];
        for (const [bp, id] of this._watched)
            bp.disconnect(id);
        this._watched.clear();
        for (const surface of this._surfaces.values())
            surface.destroy();
        this._surfaces.clear();
        for (const bp of [...this._menus.keys()])
            this._dropMenu(bp);
        this._settings = null;
    }

    _glassOn() {
        return this._settings.get_boolean('liquid-glass') && typeof Shell.BlurEffect !== 'undefined';
    }

    _liquidOn() {
        return this._settings.get_boolean('liquid-animations');
    }

    // As animações do sistema também valem: desligadas, nada se mexe.
    _animOn() {
        return this._liquidOn() && St.Settings.get().enable_animations;
    }

    _patch(obj, name, make) {
        const orig = obj[name];
        if (typeof orig !== 'function')
            return;
        this._patches.push([obj, name, orig]);
        obj[name] = make(orig);
    }

    // --- vidro das superfícies fixas (barra, dock, banner) ---------------------------------------

    _syncGlass() {
        if (this._glassOn()) {
            // superfície ausente ou diferente no 43/44 fica sem vidro; o resto segue (não derruba o enable)
            _optional(() => this._attachPanel());
            _optional(() => this._attachDock());
            _optional(() => this._attachBanner());
            for (const [bp, entry] of this._menus)
                this._menuGlass(bp, entry); // menu já aberto ganha o vidro na hora
            return;
        }
        for (const surface of this._surfaces.values())
            surface.destroy();
        this._surfaces.clear();
        for (const [bp, entry] of this._menus) {
            entry.surface?.destroy();
            entry.surface = null;
            bp.remove_style_class_name('glass-bp');
            if (entry.redirect !== undefined)
                bp.set_offscreen_redirect(entry.redirect);
            delete entry.redirect;
        }
    }

    _attach(actor, opts, key = actor) {
        if (!actor || this._surfaces.has(key) || !actor.get_stage() || this._attaching)
            return;
        // Pôr a âncora no contêiner dispara actor-added: sem a trava, o banner se atacharia de novo.
        this._attaching = true;
        let surface;
        try {
            surface = new GlassSurface(actor, {...opts, onDestroy: () => this._surfaces.delete(key)});
        } finally {
            this._attaching = false;
        }
        this._surfaces.set(key, surface);
    }

    // Barra: o desfoque é o BACKGROUND da extensão (extension.js, panel-blur); aqui só entra a
    // borda especular. Clone desfocado permanente na barra custaria um repaint do uiGroup a cada
    // quadro e não foi medido, então os menus são os únicos que o usam.
    _attachPanel() {
        const panelBox = Main.layoutManager.panelBox;
        this._attach(Main.panel, {radius: 0, blur: false, tint: false, host: panelBox, slot: 'top'}, 'panel-rim');
    }

    _attachBanner() {
        const bin = Main.messageTray?._bannerBin;
        const banner = bin?.get_children().find(c => c.has_style_class_name?.('notification-banner') || c.has_style_class_name?.('message'));
        if (banner)
            this._attach(banner, {host: bin, skip: [bin]});
    }

    _watchBanner() {
        const bin = Main.messageTray?._bannerBin;
        if (!bin)
            return;
        // O sinal se chama actor-added até o 43; em versões mais novas, child-added.
        const name = ['actor-added', 'child-added'].find(n => GObject.signal_lookup(n, Clutter.Actor.$gtype));
        if (!name)
            return;
        this._bannerIds.push([bin, bin.connect(name, () => this._glassOn() && this._attachBanner())]);
    }

    // O dock (Dash to Dock / Cosmic Dock) pode ser criado depois da extensão: olha de novo a cada
    // filho novo do uiGroup.
    _watchDock() {
        const name = ['actor-added', 'child-added'].find(n => GObject.signal_lookup(n, Clutter.Actor.$gtype));
        if (!name)
            return;
        this._bannerIds.push([Main.uiGroup, Main.uiGroup.connect(name, () => {
            if (this._dockLater || this._destroyed)
                return;
            this._dockLater = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._dockLater = 0;
                if (this._glassOn())
                    this._attachDock();
                return GLib.SOURCE_REMOVE;
            });
        })]);
    }

    _attachDock() {
        for (const container of Main.uiGroup.get_children()) {
            if (container.name !== 'dashtodockContainer')
                continue;
            let background = null;
            _walk(container, a => {
                if (!background && a.has_style_class_name?.('dash-background'))
                    background = a;
            });
            const host = background?.get_parent();
            // O fundo do dock nasce 0x0; só ganha vidro depois de ocupar espaço no layout do #dash.
            if (host)
                this._attach(background, {host, skip: [container]});
        }
    }

    // --- menus (BoxPointer) ----------------------------------------------------------------------

    _patchMenus() {
        const effects = this;
        const proto = BoxPointer.BoxPointer.prototype;
        this._patch(proto, 'open', orig => function (animate, onComplete) {
            _optional(() => effects._menuOpening(this));
            const result = orig.call(this, animate, onComplete);
            _optional(() => effects._menuAnimateOpen(this, animate));
            return result;
        });
        this._patch(proto, 'close', orig => function (animate, onComplete) {
            const wasVisible = this.visible;
            const result = orig.call(this, animate, (...args) => {
                _optional(() => effects._menuClosed(this));
                return onComplete?.(...args);
            });
            // Depois do original: o close do Shell faz remove_all_transitions() antes do ease dele.
            if (wasVisible)
                _optional(() => effects._menuAnimateClose(this, animate));
            return result;
        });
    }

    _menuHost(bp) {
        const host = bp.bin?.get_child();
        return host instanceof St.BoxLayout ? host : null;
    }

    _menuOpening(bp) {
        let entry = this._menus.get(bp);
        const host = this._menuHost(bp);
        if (!host)
            return;
        if (!entry) {
            entry = {surface: null, pill: null};
            this._menus.set(bp, entry);
            if (!this._watched.has(bp)) {
                this._watched.set(bp, bp.connect('destroy', () => {
                    this._watched.delete(bp);
                    this._dropMenu(bp);
                }));
            }
        }
        this._menuGlass(bp, entry);
        if (this._liquidOn() && !entry.pill && bp._delegate?.connect)
            entry.pill = new MenuPill(bp._delegate, host, this);
    }

    _menuGlass(bp, entry) {
        const host = this._menuHost(bp);
        if (!host || !this._glassOn() || entry.surface)
            return;
        // O SkipInClone só funciona fora de um redirecionamento offscreen: o cache do FBO
        // serviria a mesma imagem ao quadro normal e ao clone.
        entry.redirect ??= bp.get_offscreen_redirect();
        bp.set_offscreen_redirect(0);
        entry.surface = new GlassSurface(host, {sigma: MENU_SIGMA, skip: [bp]});
        bp.add_style_class_name('glass-bp'); // só com o vidro: a regra dele deixa o fundo transparente
    }

    _menuAnimateOpen(bp, animate) {
        if (!(animate & BoxPointer.PopupAnimation.FULL) || !this._animOn()) {
            // Reabrir no meio de um fechamento: sem animação, não pode ficar em 0.98.
            bp.remove_transition('scale-x');
            bp.remove_transition('scale-y');
            bp.set_scale(1, 1);
            return;
        }
        this._pivot(bp);
        bp.set_scale(0.94, 0.94);
        bp.ease({scale_x: 1, scale_y: 1, duration: OPEN_MS, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        // O BoxPointer já faz o fade dele (150 ms, constante do Shell); o do bin soma a ele e
        // alonga a entrada até o fim da mola.
        bp.bin.opacity = 0;
        bp.bin.ease({opacity: 255, duration: OPEN_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _menuAnimateClose(bp, animate) {
        if (!(animate & BoxPointer.PopupAnimation.FULL) || !this._animOn())
            return;
        this._pivot(bp);
        bp.ease({scale_x: 0.98, scale_y: 0.98, duration: CLOSE_MS, mode: Clutter.AnimationMode.EASE_IN_QUAD});
    }

    // Pivô do lado da seta: a mola cresce a partir da borda que encosta no botão da barra.
    _pivot(bp) {
        const [w, h] = bp.get_size();
        const frac = (origin, size) => (Number.isFinite(origin) && size > 0 ? Math.min(1, Math.max(0, origin / size)) : 0.5);
        const x = frac(bp._arrowOrigin, w), y = frac(bp._arrowOrigin, h);
        const point = {
            [St.Side.TOP]: [x, 0],
            [St.Side.BOTTOM]: [x, 1],
            [St.Side.LEFT]: [0, y],
            [St.Side.RIGHT]: [1, y],
        }[bp.arrowSide] ?? [0.5, 0.5];
        bp.pivot_point = new Graphene.Point({x: point[0], y: point[1]});
    }

    _menuClosed(bp) {
        bp.remove_transition('scale-x');
        bp.remove_transition('scale-y');
        bp.set_scale(1, 1);
        bp.bin.remove_transition('opacity');
        bp.bin.opacity = 255;
        this._dropMenu(bp);
    }

    _dropMenu(bp) {
        const entry = this._menus.get(bp);
        if (!entry)
            return;
        entry.surface?.destroy();
        entry.pill?.destroy();
        if (entry.redirect !== undefined)
            bp.set_offscreen_redirect(entry.redirect);
        this._menus.delete(bp);
        bp.remove_style_class_name('glass-bp');
    }

    // liquid-animations mudou: a pílula nasce ou some nos menus abertos.
    _syncPills() {
        for (const [bp, entry] of this._menus) {
            if (this._liquidOn() && !entry.pill && bp._delegate?.connect && this._menuHost(bp)) {
                entry.pill = new MenuPill(bp._delegate, this._menuHost(bp), this);
            } else if (!this._liquidOn() && entry.pill) {
                entry.pill.destroy();
                entry.pill = null;
            }
        }
    }

    // --- OSD ---------------------------------------------------------------------------------------

    _patchOsd() {
        const OsdWindow = _optional(() => imports.ui.osdWindow.OsdWindow);
        if (!OsdWindow)
            return;
        const effects = this;
        this._patch(OsdWindow.prototype, 'show', orig => function (...args) {
            const wasHidden = !this.visible;
            const result = orig.apply(this, args);
            if (wasHidden && this.visible)
                _optional(() => effects._osdShown(this));
            return result;
        });
        this._patch(OsdWindow.prototype, '_reset', orig => function (...args) {
            const result = orig.apply(this, args);
            const surface = effects._surfaces.get(this._hbox);
            if (surface) {
                surface.destroy();
                effects._surfaces.delete(this._hbox);
            }
            return result;
        });
    }

    _osdShown(osd) {
        const box = osd._hbox;
        if (!box)
            return;
        if (this._glassOn())
            this._attach(box, {sigma: MENU_SIGMA, skip: [osd]});
        if (this._animOn()) {
            box.pivot_point = new Graphene.Point({x: 0.5, y: 0.5});
            box.set_scale(0.9, 0.9);
            box.ease({scale_x: 1, scale_y: 1, duration: 320, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        }
    }

    // --- Alt+Tab ----------------------------------------------------------------------------------

    _patchSwitcher() {
        const SwitcherPopup = _optional(() => imports.ui.switcherPopup.SwitcherPopup);
        if (!SwitcherPopup || !ALT_TAB_BLUR)
            return;
        const effects = this;
        this._patch(SwitcherPopup.prototype, 'show', orig => function (...args) {
            const result = orig.apply(this, args);
            if (result)
                _optional(() => effects._switcherShown(this));
            return result;
        });
    }

    // O SwitcherPopup só aloca a lista dele (vfunc_allocate próprio): o vidro fica no uiGroup,
    // logo abaixo do popup, ligado à lista, e acompanha a opacidade do popup.
    _switcherShown(popup) {
        const list = popup._switcherList;
        if (!list || !this._glassOn())
            return;
        this._attach(list, {host: Main.uiGroup, slot: popup, follow: popup, skip: [popup]});
    }
};

// Pílula líquida atrás dos itens de um menu aberto (geometria em liquid.js, LAYOUT.md §3.4).
// Segue o item ativo (hover e foco do teclado), estica até o próximo e assenta balançando.
class MenuPill {
    constructor(menu, host, effects) {
        this._menu = menu;
        this._host = host;
        this._effects = effects;
        this._item = null;
        this._marked = null;
        this._timeline = null;
        this._hideId = 0;

        this._anchor = new Clutter.Actor({
            name: 'glass-pill-anchor', width: 0, height: 0,
            x_align: Clutter.ActorAlign.START, y_align: Clutter.ActorAlign.START,
        });
        this._pill = new St.Widget({name: 'glass-pill', style_class: 'glass-pill', opacity: 0});
        this._anchor.add_child(this._pill);
        // Entre o vidro (índice 0) e os itens.
        const glass = host.get_children().some(c => c.name === 'glass-anchor') ? 1 : 0;
        host.insert_child_at_index(this._anchor, glass);
        host.add_style_class_name('glass-liquid-menu');

        this._activeId = menu.connect('active-changed', (_m, item) => this._onActive(item));
        // Submenus abrem e fecham: os itens mudam de lugar sem avisar.
        this._allocId = host.connect('notify::allocation', () => this._settle());
        if (menu._activeMenuItem)
            this._onActive(menu._activeMenuItem);
    }

    destroy() {
        this._stop();
        if (this._hideId)
            GLib.source_remove(this._hideId);
        this._hideId = 0;
        this._menu.disconnect(this._activeId);
        this._host.disconnect(this._allocId);
        this._mark(null);
        this._host.remove_style_class_name('glass-liquid-menu');
        this._anchor.destroy();
    }

    _stop() {
        if (this._timeline) {
            this._timeline.stop();
            this._timeline = null;
        }
    }

    _mark(item) {
        if (this._marked === item)
            return;
        this._marked?.remove_style_class_name('glass-pill-on');
        item?.add_style_class_name('glass-pill-on');
        this._marked = item;
    }

    // Posição e tamanho do item na âncora, pelas alocações: a escala da abertura não conta.
    _geometry(item) {
        const offset = actor => {
            let x = 0, y = 0;
            for (let a = actor; a && a !== this._host; a = a.get_parent()) {
                const box = a.get_allocation_box();
                x += box.x1;
                y += box.y1;
            }
            return [x, y];
        };
        const [ix, iy] = offset(item);
        const [ax, ay] = offset(this._anchor);
        const box = item.get_allocation_box();
        const [hw, hh] = this._host.get_size();
        // Área de conteúdo do menu (sem o padding nem a borda): a mola não passa dela.
        const content = this._host.get_theme_node().get_content_box(new Clutter.ActorBox({x1: 0, y1: 0, x2: hw, y2: hh}));
        return {
            x: ix - ax, top: iy - ay, width: box.x2 - box.x1, height: box.y2 - box.y1,
            bounds: {left: content.x1 - ax, top: content.y1 - ay, right: content.x2 - ax, bottom: content.y2 - ay},
        };
    }

    _onActive(item) {
        if (this._hideId) {
            GLib.source_remove(this._hideId);
            this._hideId = 0;
        }
        if (!item || !item.mapped) {
            // Sair de um item e entrar no outro passa por null: espera um instante antes de apagar.
            this._hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                this._hideId = 0;
                this._item = null;
                this._stop();
                this._mark(null);
                this._pill.ease({opacity: 0, duration: PILL_FADE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        this._item = item;
        this._move();
    }

    _settleTo(to) {
        this._pill.set_position(to.x, to.top);
        this._pill.set_size(to.width, to.height);
        this._mark(this._item);
    }

    // Reposiciona sem animar (o menu mudou de tamanho).
    _settle() {
        if (!this._item || this._timeline || !this._item.mapped)
            return;
        const to = this._geometry(this._item);
        if (to.height > 0)
            this._settleTo(to);
    }

    _move() {
        const pill = this._pill;
        const item = this._item;
        this._stop();
        const to = this._geometry(item);
        if (to.height <= 0) {
            this._mark(item);
            return;
        }
        const hidden = pill.opacity === 0 || pill.height === 0;
        const from = {top: pill.y, height: pill.height};
        pill.remove_transition('opacity');
        if (hidden || !this._effects._animOn() || (from.top === to.top && from.height === to.height)) {
            this._settleTo(to);
            if (hidden) {
                pill.opacity = this._effects._animOn() ? 0 : 255;
                if (this._effects._animOn())
                    pill.ease({opacity: 255, duration: PILL_FADE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            } else {
                pill.opacity = 255;
            }
            return;
        }
        pill.opacity = 255;
        const target = {top: to.top, height: to.height};
        let marked = false;
        const tl = new Clutter.Timeline({actor: pill, duration: Liquid.LIQUID_MS});
        tl.connect('new-frame', () => {
            const f = Liquid.liquidFrame(tl.get_progress(), from, target);
            const w = to.width * f.widthScale;
            const b = to.bounds;
            const x0 = Math.max(b.left, to.x + (to.width - w) / 2);
            const x1 = Math.min(b.right, to.x + (to.width + w) / 2);
            const y0 = Math.max(b.top, f.top);
            const y1 = Math.min(b.bottom, f.top + f.height);
            pill.set_position(x0, y0);
            pill.set_size(Math.max(x1 - x0, 0), Math.max(y1 - y0, 0));
            // O texto claro só entra quando o líquido já chegou à linha de destino (R11).
            if (!marked && f.lead >= 0.5) {
                marked = true;
                this._mark(item);
            }
        });
        tl.connect('completed', () => {
            this._timeline = null;
            if (this._item === item)
                this._settleTo(this._geometry(item));
        });
        this._timeline = tl;
        tl.start();
    }
}
