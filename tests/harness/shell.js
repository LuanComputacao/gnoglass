// Harness de tests/nested.sh: passa por todas as variantes (GGC_THEMES=id1,id2 limita) e captura
// barra/área de trabalho, menu do sistema, calendário, notificação e visão geral de cada uma.
// A variante muda só em memória (settings.get_string), sem gravar nada no dconf; o CSS recarrega
// pelo mesmo caminho do changed::variant, sem o subprocesso do CLI.
// Anexado ao fim do extension.js da cópia de teste: enxerga _extension, GLib, St, Main, VARIANTS.
function _testHarness() {
    if (!GLib.getenv('GLASS_THEME_ISOLATED')) {
        log('GGC-CHECK FALHOU: fora do ambiente isolado de tests/nested.sh');
        return;
    }
    const {Gio, St} = imports.gi;
    const e = _extension;
    const ids = (GLib.getenv('GGC_THEMES') || VARIANTS.map(v => v.id).join(',')).split(',');
    const modeOf = id => (id.includes('dark') || ['frappe', 'macchiato', 'mocha'].includes(id) ? 'dark' : 'light');
    const failures = [];
    const check = (ok, what) => { if (!ok) { failures.push(what); log(`GGC-CHECK problema: ${what}`); } };

    const cover = new St.Widget({x: 0, y: 0, width: global.stage.width, height: global.stage.height});
    let themeId = ids[0];
    const realGet = e._settings.get_string.bind(e._settings);
    e._settings.get_string = key => (key === 'variant' ? themeId : realGet(key));

    // Cada passo: espera `ms`, roda `fn`. Tudo em fila, um de cada vez.
    const queue = [];
    const at = (ms, fn) => queue.push([ms, fn]);
    const run = () => {
        if (!queue.length)
            return;
        const [ms, fn] = queue.shift();
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            try {
                fn();
            } catch (err) {
                check(false, `exceção: ${err.message}\n${err.stack}`);
            }
            run();
            return GLib.SOURCE_REMOVE;
        });
    };
    const shot = name => at(1300, () => log(`GGC-SHOT ${name}`));

    const sys = () => Main.panel.statusArea.quickSettings ?? Main.panel.statusArea.aggregateMenu;
    at(4000, () => {
        // Só no dconf isolado: dock flutuante com o fundo vindo do tema (o padrão do Cosmic Dock
        // grava uma cor opaca em estilo inline, que nenhum CSS vence).
        const dock = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'});
        dock.set_boolean('custom-background-color', false);
        dock.set_string('transparency-mode', 'DEFAULT');
        dock.set_boolean('extend-height', false);
        Main.layoutManager._backgroundGroup.add_child(cover);
        check(e._themeLoaded, 'extensão não carregou o tema ao habilitar (dist/ instalado?)');
        check(e._blur !== null, 'sem BlurEffect na barra');
        const container = Main.panel.statusArea.dateMenu.container;
        const popActive = Main.extensionManager.lookup('pop-cosmic@system76.com')?.state === ExtensionUtils.ExtensionState.ENABLED;
        log(`GGC-INFO pop-cosmic ${popActive ? 'ativo: relógio por ele (clock-alignment=RIGHT)' : 'ausente: relógio pela extensão'}`);
        if (popActive) {
            check(e._clock === null, 'a extensão moveu o relógio com o pop-cosmic ativo');
            check(container.get_parent() === Main.panel._rightBox, 'relógio fora da caixa da direita (pop-cosmic)');
        } else {
            check(Main.panel._rightBox.get_child_at_index(0) === container, 'relógio fora do começo da caixa da direita');
        }
    });

    for (const id of ids) {
        at(300, () => {
            themeId = id;
            cover.set_style(`background-image: url("file://${GLib.getenv('GGC_WORK')}/bg-${modeOf(id)}.png");`);
            check(e._loadTheme(), `${id}: _loadTheme falhou`);
            check(Main.getThemeStylesheet().get_path() === e._cssPath(id), `${id}: folha de estilo diferente da esperada`);
        });
        shot(`${id}-1-desktop`);
        at(200, () => sys().menu.open());
        shot(`${id}-2-menu`);
        at(200, () => {
            // Dá o estado de foco a um item do menu do sistema para ver o destaque. 42: o item "Lock" (Pop);
            // 43/44: o menu é o Quick Settings, sem itens de texto, então vai um toggle (.quick-toggle).
            const walk = a => a.get_children().flatMap(c => [c, ...walk(c)]);
            const all = walk(Main.uiGroup);
            const quick = Number(imports.misc.config.PACKAGE_VERSION.split('.')[0]) >= 43;
            const item = quick
                ? all.find(a => a.has_style_class_name?.('quick-toggle') && a.mapped)
                : all.find(a => a.has_style_class_name?.('popup-menu-item') && a.mapped &&
                    walk(a).some(c => c.text === 'Lock'));
            check(item, quick ? 'toggle do Quick Settings não achado para testar o destaque' : 'item "Lock" não achado para testar o destaque');
            // Assinatura visual do nó de tema (fundo, texto, borda, contorno, sombra): o foco precisa mudá-la.
            const sig = n => {
                const sh = n.get_box_shadow();
                return [n.get_background_color(), n.get_foreground_color(), n.get_border_color(0), n.get_outline_color()]
                    .map(c => c.to_string()).concat(n.get_outline_width(), sh ? `${sh.color.to_string()} ${sh.blur} ${sh.spread}` : '').join('|');
            };
            const before = item ? sig(item.get_theme_node()) : '';
            item?.add_style_pseudo_class('focus'); // setActive() perde o foco antes da captura
            if (item) {
                check(item.has_style_pseudo_class('focus'), `${id}: o estado de foco não foi aplicado ao item`);
                // Em menu de vidro o destaque é a pílula da extensão (o item fica transparente); fora dele, o tema.
                const pill = (a => { while (a && !a.has_style_class_name?.('glass-liquid-menu')) a = a.get_parent(); return !!a; })(item);
                check(pill || sig(item.get_theme_node()) !== before, `${id}: o foco não muda o estilo do item (sem destaque de foco)`);
            }
        });
        shot(`${id}-2b-menu-highlight`);
        at(200, () => { sys().menu.close(); Main.panel.statusArea.dateMenu.menu.open(); });
        shot(`${id}-3-calendar`);
        at(200, () => { Main.panel.statusArea.dateMenu.menu.close(); Main.notify('Glass', 'Teste'); });
        shot(`${id}-4-notification`);
        at(2500, () => Main.overview.show());
        shot(`${id}-5-overview`);
        at(300, () => Main.overview.hide());
        // Sem restos de notificação nas capturas da variante seguinte.
        at(300, () => Main.messageTray.getSources().forEach(src => src.destroy()));
        at(1500, () => {});
    }

    at(300, () => {
        // Ciclo do bloqueio de tela: disable() -> enable() -> disable(). Confere o estado a cada passo.
        const container = Main.panel.statusArea.dateMenu.container;
        const sheetPath = () => Main.getThemeStylesheet()?.get_path() ?? null;
        const prevSheet = e._prevStylesheet?.get_path() ?? null;
        const orig = e._clock ? {parent: e._clock.parent, index: e._clock.index} : null;
        const popActive = e._clock === null;
        const afterDisable = what => {
            check(sheetPath() === prevSheet, `${what}: folha de estilo não voltou à anterior`);
            check(e._blur === null, `${what}: blur não saiu`);
            check(e._clock === null, `${what}: estado do relógio sobrou`);
            if (orig) {
                check(container.get_parent() === orig.parent, `${what}: relógio fora do pai original`);
                check(orig.parent.get_children().indexOf(container) === orig.index, `${what}: relógio fora do índice original`);
            }
        };
        e.disable();
        afterDisable('disable #1');

        // I2: o CLI aplicou "latte" pelo terminal => a extensão adota, sem reaplicar.
        const stateDir = GLib.build_filenamev([GLib.getenv('XDG_STATE_HOME'), 'glass-theme']);
        GLib.mkdir_with_parents(stateDir, 0o755);
        GLib.file_set_contents(GLib.build_filenamev([stateDir, 'manifest.json']), '{"version": 1, "applied": "latte"}');
        e.enable();
        check(e._settings.get_string('variant') === 'latte', 'enable #2: não adotou a variante aplicada pelo CLI');
        check(sheetPath() === e._cssPath('latte'), 'enable #2: folha de estilo não é a da variante adotada');
        check(e._blur !== null, 'enable #2: sem blur');
        if (!popActive)
            check(Main.panel._rightBox.get_child_at_index(0) === container, 'enable #2: relógio fora do começo da direita');
        else
            check(container.get_parent() === Main.panel._rightBox, 'enable #2: relógio saiu da direita');
        e.disable();
        afterDisable('disable #2');
        GLib.unlink(GLib.build_filenamev([stateDir, 'manifest.json']));

        log(failures.length ? `GGC-CHECK FALHOU: ${failures.length} problema(s)` : 'GGC-CHECK ok');
        log('GGC-DONE');
    });
    run();
}
