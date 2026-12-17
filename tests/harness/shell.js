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

    // Geometria do monitor, não do palco no enable (que ainda pode não ter o tamanho final): ajustada no primeiro passo.
    const cover = new St.Widget({x: 0, y: 0, width: 1, height: 1});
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

    let focusItem = null, qsToggle = null, qsItem = null;
    const sys = () => Main.panel.statusArea.quickSettings ?? Main.panel.statusArea.aggregateMenu;
    const quick = Number(imports.misc.config.PACKAGE_VERSION.split('.')[0]) >= 43;
    // Assinatura visual do nó de tema (fundo, texto, borda, contorno, sombra): o destaque precisa mudá-la.
    const sig = n => {
        const sh = n.get_box_shadow();
        return [n.get_background_color(), n.get_foreground_color(), n.get_border_color(0), n.get_outline_color()]
            .map(c => c.to_string()).concat(n.get_outline_width(), sh ? `${sh.color.to_string()} ${sh.blur} ${sh.spread}` : '').join('|');
    };
    const pillOf = item => [...e._effects._menus.values()].map(en => en.pill).find(pl => pl?._host.contains(item));
    at(4000, () => {
        // Só no dconf isolado: dock flutuante com o fundo vindo do tema (o padrão do Cosmic Dock
        // grava uma cor opaca em estilo inline, que nenhum CSS vence).
        const dock = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'});
        dock.set_boolean('custom-background-color', false);
        dock.set_string('transparency-mode', 'DEFAULT');
        dock.set_boolean('extend-height', false);
        const mon = Main.layoutManager.primaryMonitor;
        cover.set_position(mon.x, mon.y);
        cover.set_size(mon.width, mon.height);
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
            const item = quick
                ? all.find(a => a.has_style_class_name?.('quick-toggle') && a.mapped)
                : all.find(a => a.has_style_class_name?.('popup-menu-item') && a.mapped &&
                    walk(a).some(c => c.text === 'Lock'));
            check(item, quick ? 'toggle do Quick Settings não achado para testar o destaque' : 'item "Lock" não achado para testar o destaque');
            focusItem = null;
            item?.remove_style_pseudo_class('focus'); // o mesmo ator volta em cada variante, ainda com o foco da anterior
            const before = item ? sig(item.get_theme_node()) : '';
            item?.add_style_pseudo_class('focus'); // setActive() perde o foco antes da captura
            if (item) {
                check(item.has_style_pseudo_class('focus'), `${id}: o estado de foco não foi aplicado ao item`);
                // Item de menu (.popup-menu-item) em menu de vidro: o destaque é a pílula da extensão (o item fica
                // transparente). Fora dele, e no toggle do Quick Settings, que a pílula não segue, o tema.
                const pill = item.has_style_class_name('popup-menu-item') &&
                    (a => { while (a && !a.has_style_class_name?.('glass-liquid-menu')) a = a.get_parent(); return !!a; })(item);
                if (pill)
                    focusItem = item; // o destaque é da pílula: conferido no passo seguinte
                else
                    check(sig(item.get_theme_node()) !== before, `${id}: o foco não muda o estilo do item (sem destaque de foco)`);
            }
        });
        shot(`${id}-2b-menu-highlight`);
        // Menu de vidro: ativar o item (o que o hover e o teclado fazem) leva a pílula até ele.
        at(200, () => {
            if (!focusItem)
                return;
            focusItem.active = true;
            const pill = pillOf(focusItem);
            check(pill?._item === focusItem, `${id}: ativar o item não levou a pílula até ele`);
        });
        // O ponteiro do shell aninhado pode ativar outro item: a pílula tem de estar sobre o item dela, seja qual for.
        at(1200, () => {
            if (!focusItem)
                return;
            const pill = pillOf(focusItem);
            const target = pill?._item;
            const r = a => { const x = a.get_transformed_extents(); return [x.origin.x, x.origin.y, x.size.width, x.size.height]; };
            const [px, py, pw, ph] = pill ? r(pill._pill) : [0, 0, 0, 0];
            const [ix, iy, iw, ih] = target ? r(target) : [0, 0, 0, 0];
            check(target && pill._pill.opacity > 0 && Math.abs(px - ix) <= 2 && Math.abs(py - iy) <= 2 && Math.abs(pw - iw) <= 2 && Math.abs(ph - ih) <= 2,
                `${id}: a pílula não está sobre o item dela (pílula ${px},${py} ${pw}x${ph}; item ${ix},${iy} ${iw}x${ih})`);
            check(target?.has_style_class_name('glass-pill-on'), `${id}: o item da pílula não tem glass-pill-on`);
            focusItem = null;
        });
        // 43/44: submenu do Quick Settings (Wi-Fi, Bluetooth, perfil de energia). Abrir um liga o "dim" do BoxPointer,
        // que com o vidro derrubava o Shell; o item dele (fora do menu de vidro, que a pílula não segue) tem destaque.
        at(200, () => {
            if (!quick)
                return;
            qsToggle = new imports.ui.quickSettings.QuickMenuToggle({});
            sys().menu.addItem(qsToggle);
            qsItem = new imports.ui.popupMenu.PopupMenuItem('Glass');
            qsToggle.menu.addMenuItem(qsItem);
            qsToggle.menu.open(false); // liga o "dim" (efeito offscreen) no BoxPointer do Quick Settings
            const fx = sys().menu._boxPointer.get_effects().map(f => f.name);
            check(!fx.includes('glass-skip') || fx[0] === 'glass-skip', `${id}: o glass-skip não é o efeito mais externo do Quick Settings (${fx})`);
        });
        at(500, () => {
            if (!qsItem)
                return;
            const before = sig(qsItem.get_theme_node());
            qsItem.active = true;
            check(pillOf(qsItem)?._item === qsItem || sig(qsItem.get_theme_node()) !== before,
                `${id}: item de submenu do Quick Settings ativo sem destaque`);
        });
        if (quick)
            shot(`${id}-2c-qs-submenu`);
        at(200, () => {
            qsToggle?.menu.close(false);
            qsToggle?.menu.destroy();
            qsToggle?.destroy();
            qsToggle = qsItem = null;
        });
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

    // --- ciclo do bloqueio de tela e ciclo de vida da extensão (a extensão sempre sai desabilitada) ---
    const container = () => Main.panel.statusArea.dateMenu.container;
    const sheetPath = () => Main.getThemeStylesheet()?.get_path() ?? null;
    const stateDir = GLib.build_filenamev([GLib.getenv('XDG_STATE_HOME'), 'glass-theme']);
    const manifestPath = GLib.build_filenamev([stateDir, 'manifest.json']);
    const writeManifest = applied => GLib.file_set_contents(manifestPath, `{"version": 1, "applied": "${applied}"}`);
    let prevSheet = null, orig = null, popActive = false;
    const thumbs = []; // caixa e indicador das miniaturas, guardados para conferir que o estilo sai
    const afterDisable = what => {
        check(sheetPath() === prevSheet, `${what}: folha de estilo não voltou à anterior`);
        check(e._blur === null, `${what}: blur não saiu`);
        check(e._clock === null, `${what}: estado do relógio sobrou`);
        check(e._monitor === null && e._extSignal === 0, `${what}: monitor do manifesto ou sinal do gerenciador sobrou`);
        check(e._popStyled.length === 0 && !thumbs.some(a => a.style), `${what}: estilo das miniaturas do cosmic-workspaces sobrou`);
        if (orig) {
            check(container().get_parent() === orig.parent, `${what}: relógio fora do pai original`);
            check(orig.parent.get_children().indexOf(container()) === orig.index, `${what}: relógio fora do índice original`);
        }
    };

    at(300, () => {
        prevSheet = e._prevStylesheet?.get_path() ?? null;
        orig = e._clock ? {parent: e._clock.parent, index: e._clock.index} : null;
        popActive = e._clock === null;
        e.disable();
        afterDisable('disable #1');

        // I2: o CLI aplicou "latte" pelo terminal => a extensão adota, sem reaplicar.
        GLib.mkdir_with_parents(stateDir, 0o755);
        writeManifest('latte');
        e.enable();
        check(e._settings.get_string('variant') === 'latte', 'enable #2: não adotou a variante aplicada pelo CLI');
        check(sheetPath() === e._cssPath('latte'), 'enable #2: folha de estilo não é a da variante adotada');
        check(e._blur !== null, 'enable #2: sem blur');
        if (!popActive)
            check(Main.panel._rightBox.get_child_at_index(0) === container(), 'enable #2: relógio fora do começo da direita');
        else
            check(container().get_parent() === Main.panel._rightBox, 'enable #2: relógio saiu da direita');
    });

    // I2 ao vivo: o terminal grava o manifesto com a extensão habilitada; variante e CSS acompanham
    // sem disable/enable (o file_set_contents troca o arquivo por rename, como o CLI).
    at(300, () => writeManifest('mocha'));
    at(700, () => {
        check(e._settings.get_string('variant') === 'mocha', 'monitor: a variante não acompanhou o manifesto');
        check(sheetPath() === e._cssPath('mocha'), 'monitor: o CSS do Shell não acompanhou o manifesto');
        check(e._blur !== null && e._effects !== null, 'monitor: a extensão perdeu o blur ou os efeitos ao trocar');
        // Um apply nosso em andamento regrava o manifesto com a variante antiga: não pode reverter.
        e._running = true;
        writeManifest('frappe');
    });
    at(700, () => {
        e._running = false;
        check(e._settings.get_string('variant') === 'mocha', 'monitor: adotou o manifesto com um apply nosso em andamento');
        check(sheetPath() === e._cssPath('mocha'), 'monitor: recarregou o CSS com um apply nosso em andamento');
    });

    // M6: sem o CLI (spawn falha), trocar a variante ainda troca o CSS do Shell.
    at(300, () => {
        NO_APPLY = false;
        CLI = '/nonexistent/glass-theme';
        e._settings.set_string('variant', 'frappe');
        check(sheetPath() === e._cssPath('frappe'), 'M6: sem o CLI o CSS do Shell não trocou');
    });

    // M1: um apply por vez, mesmo com disable()+enable() no meio; o resultado do apply de antes do
    // disable é descartado. O CLI de mentira registra o início e o fim de cada execução.
    const fakeLog = GLib.build_filenamev([GLib.getenv('GGC_WORK'), 'fake-cli.log']);
    let loadCalls = 0;
    at(300, () => {
        const fake = GLib.build_filenamev([GLib.getenv('GGC_WORK'), 'fake-cli.sh']);
        GLib.file_set_contents(fake, `#!/bin/sh\necho "start $2" >> "${fakeLog}"\nsleep 1\necho "end $2" >> "${fakeLog}"\n`);
        Gio.File.new_for_path(fake).set_attribute_uint32('unix::mode', 0o755, Gio.FileQueryInfoFlags.NONE, null);
        CLI = fake;
        e._apply('mocha', true); // roda
        e._apply('frappe', true);
        e._apply('latte', false); // os dois pedidos pendentes viram um só (o último) e mantêm o recarregamento
        check(e._pending?.id === 'latte' && e._pending.reloadAfter === true, 'M1: o pedido pendente perdeu o recarregamento do anterior');
        e.disable();
        e.enable();
        loadCalls = 0;
        const load = e._loadTheme.bind(e);
        e._loadTheme = () => { loadCalls++; return load(); };
        e._apply('macchiato', true); // espera o mocha sair
    });
    at(3500, () => {
        delete e._loadTheme;
        const lines = GLib.file_test(fakeLog, GLib.FileTest.EXISTS) ? new TextDecoder().decode(GLib.file_get_contents(fakeLog)[1]).trim().split('\n') : [];
        check(lines.join(',') === 'start mocha,end mocha,start macchiato,end macchiato',
            `M1: os applies se sobrepuseram ou o pedido velho rodou: ${lines.join(',')}`);
        check(loadCalls === 1, `M1: o resultado do apply de antes do disable não foi descartado (${loadCalls} recarregamentos)`);
        NO_APPLY = true;
    });

    // A-N3: um CLI travado não prende _running para sempre: o vigia solta, segue a fila e o
    // resultado tardio é descartado. O disable() remove o vigia que sobrar.
    const wdLog = GLib.build_filenamev([GLib.getenv('GGC_WORK'), 'wd-cli.log']);
    at(300, () => {
        const fake = GLib.build_filenamev([GLib.getenv('GGC_WORK'), 'wd-cli.sh']);
        GLib.file_set_contents(fake, `#!/bin/sh\necho "start $2" >> "${wdLog}"\nsleep 3\necho "end $2" >> "${wdLog}"\n`);
        Gio.File.new_for_path(fake).set_attribute_uint32('unix::mode', 0o755, Gio.FileQueryInfoFlags.NONE, null);
        CLI = fake;
        NO_APPLY = false;
        WATCHDOG_SECONDS = 1;
        e._apply('mocha', false); // trava (3 s)
        e._apply('latte', false); // fica pendente atrás dele
        check(e._watchdogs.size === 1, `A-N3: esperava 1 vigia, há ${e._watchdogs.size}`);
    });
    at(1500, () => { // depois do vigia do mocha (1 s) e antes do do latte (2 s)
        const lines = GLib.file_test(wdLog, GLib.FileTest.EXISTS) ? new TextDecoder().decode(GLib.file_get_contents(wdLog)[1]).trim().split('\n') : [];
        check(lines.join(',') === 'start mocha,start latte', `A-N3: o vigia não seguiu a fila: ${lines.join(',')}`);
        check(e._pending === null && e._running === true, 'A-N3: estado após o vigia');
        e.disable(); // o apply 'latte' ainda roda: o vigia dele sai com o disable()
        check(e._watchdogs.size === 0, `A-N3: o disable() deixou ${e._watchdogs.size} vigia(s)`);
        e.enable();
    });
    at(3500, () => { // os processos de 3 s terminam; nada pode mexer em _running de um apply novo
        WATCHDOG_SECONDS = 120;
        NO_APPLY = true;
    });

    // M2: um passo do enable() lança => a extensão desfaz tudo (inclusive o CSS) e relança.
    at(300, () => {
        e.disable();
        e._syncEffects = () => { throw new Error('boom'); };
        let thrown = null;
        try {
            e.enable();
        } catch (err) {
            thrown = err;
        }
        delete e._syncEffects;
        check(thrown?.message === 'boom', 'M2: o enable() não relançou o erro');
        check(!e._themeLoaded && e._settings === null, 'M2: o enable() que falhou deixou estado');
        afterDisable('enable que lançou');
    });

    // Tema ausente: o enable() para sem erro, sem CSS nem efeitos, e instalar o tema depois funciona
    // trocando a variante, sem reabilitar.
    at(300, () => {
        e._cssPath = () => '/nonexistent/gnome-shell.css';
        e.enable();
        check(!e._themeLoaded && e._effects === null && e._blur === null, 'tema ausente: o enable() decorou mesmo sem o tema');
        check(sheetPath() === prevSheet, 'tema ausente: a folha de estilo mudou');
        delete e._cssPath; // "instalou"
        e._settings.set_string('variant', e._variant() === 'latte' ? 'mocha' : 'latte');
        check(e._themeLoaded && sheetPath() === e._cssPath(e._variant()), 'tema ausente: instalar depois e trocar a variante não carregou o CSS');
        check(e._blur !== null, 'tema ausente: instalar depois não decorou');
        e.disable();
        afterDisable('tema ausente');
    });

    // Miniaturas da visão geral (só com o cosmic-workspaces): caixa e indicador laranja na cor do tema,
    // em estilo linha (a folha do tema perde para a da extensão em toda propriedade em comum).
    const cw = () => Main.extensionManager.lookup('cosmic-workspaces@system76.com')?.state === ExtensionUtils.ExtensionState.ENABLED;
    const colorsOf = id => JSON.parse(new TextDecoder().decode(GLib.file_get_contents(
        GLib.build_filenamev([GLib.getenv('GLASS_THEME_THEMES_DIR'), VARIANTS.find(v => v.id === id).dir, 'colors.json']))[1]));
    const checkThumbs = what => {
        const box = Main.overview._overview?._controls?._thumbnailsBox;
        if (!cw() || !box?._indicator) {
            log(`GGC-INFO ${what}: miniaturas do cosmic-workspaces não conferidas (ativo=${cw()}, indicador=${!!box?._indicator})`);
            return;
        }
        thumbs.splice(0, thumbs.length, box, box._indicator);
        const c = colorsOf(e._variant());
        const border = box._indicator.get_theme_node().get_border_color(St.Side.TOP).to_string().toLowerCase();
        const bg = box.get_theme_node().get_background_color().to_string().toLowerCase();
        log(`GGC-INFO ${what}: indicador ${border} (tema ${c.selected_bg}), caixa ${bg} (base ${c.base})`);
        check(border.startsWith(c.selected_bg.toLowerCase()), `${what}: indicador do cosmic-workspaces com a borda ${border}, esperada ${c.selected_bg}`);
        check(bg.startsWith(c.base.toLowerCase()), `${what}: caixa das miniaturas com o fundo ${bg}, esperado ${c.base}`);
    };
    at(300, () => {
        e.enable();
        checkThumbs('enable');
    });
    // Trocar a variante repinta as miniaturas com as cores da nova.
    at(300, () => {
        e._settings.set_string('variant', e._variant() === 'latte' ? 'mocha' : 'latte');
        checkThumbs('troca de variante');
    });
    // Desligar o cosmic-workspaces tira o estilo; ligar de novo o devolve.
    at(300, () => {
        if (!cw())
            return;
        Main.extensionManager.disableExtension('cosmic-workspaces@system76.com');
        check(e._popStyled.length === 0 && !thumbs.some(a => { try { return a.style; } catch (err) { return false; } }), 'cosmic-workspaces desligado: o estilo das miniaturas ficou');
    });
    at(500, () => {
        if (thumbs.length)
            Main.extensionManager.enableExtension('cosmic-workspaces@system76.com');
    });
    at(1000, () => checkThumbs('cosmic-workspaces religado'));

    // Estado do pop-cosmic ao vivo: desligado, a extensão assume o relógio; ligado de novo, ela o solta
    // onde o Pop o pôs (sem brigar com ele).
    at(1000, () => {
        if (!popActive)
            return;
        const uuid = 'pop-cosmic@system76.com';
        Main.extensionManager.disableExtension(uuid);
        check(e._clock !== null && Main.panel._rightBox.get_child_at_index(0) === container(), 'pop-cosmic desligado: a extensão não assumiu o relógio');
    });
    at(500, () => {
        if (!popActive)
            return;
        Main.extensionManager.enableExtension('pop-cosmic@system76.com');
    });
    at(1000, () => {
        if (!popActive)
            return;
        check(e._clock === null, 'pop-cosmic ligado de novo: a extensão continua com o relógio');
        check(container().get_parent() === Main.panel._rightBox && Main.panel._rightBox.get_child_at_index(0) !== container(),
            'pop-cosmic ligado de novo: a extensão moveu o relógio do lugar em que o Pop o pôs');
    });

    at(300, () => {
        e.disable();
        // O relógio terminou onde o Pop o pôs, não onde estava antes: só o resto confere.
        orig = null;
        afterDisable('disable #2');
        GLib.unlink(manifestPath);

        log(failures.length ? `GGC-CHECK FALHOU: ${failures.length} problema(s)` : 'GGC-CHECK ok');
        log('GGC-DONE');
    });
    run();
}
