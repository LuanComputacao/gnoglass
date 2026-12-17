// Harness de tests/nested.sh para os efeitos Liquid Glass (Task 10). Fundo listrado preto e branco
// de alto contraste no window_group (onde ficam as janelas reais): sob o vidro as listras viram
// cinza liso; fora dele continuam nítidas, e quina quadrada ou halo aparecem a olho nu.
// Para macos-light e macos-dark (GGC_THEMES muda): barra e dock, menu no meio da animação e
// assentado, menu do sistema, calendário, notificação, OSD e a pílula em 3 itens. Depois mede a
// taxa de quadros abrindo e fechando um menu 10 vezes, confere as chaves ao vivo e o ciclo
// enable -> disable -> enable. Anexado ao fim do extension.js da cópia de teste.
function _testHarness() {
    if (!GLib.getenv('GLASS_THEME_ISOLATED')) {
        log('GGC-CHECK FALHOU: fora do ambiente isolado de tests/nested.sh');
        return;
    }
    const {Clutter, Gio, GObject, St} = imports.gi;
    const PanelMenu = imports.ui.panelMenu;
    const BoxPointer = imports.ui.boxpointer;
    const FULL = BoxPointer.PopupAnimation.FULL;
    const e = _extension;
    const ids = (GLib.getenv('GGC_THEMES') || 'macos-light,macos-dark').split(',');
    const failures = [];
    const check = (ok, what) => { if (!ok) { failures.push(what); log(`GGC-CHECK problema: ${what}`); } };

    let themeId = ids[0];
    let altTab = null;
    const realGet = e._settings.get_string.bind(e._settings);
    e._settings.get_string = key => (key === 'variant' ? themeId : realGet(key));

    let at2 = null;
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
    const walk = (a, fn) => { fn(a); a.get_children().forEach(c => walk(c, fn)); };
    const sys = () => Main.panel.statusArea.quickSettings ?? Main.panel.statusArea.aggregateMenu;
    const rect = a => { const r = a.get_transformed_extents(); return [r.origin.x, r.origin.y, r.size.width, r.size.height].map(Math.round); };

    // Fundo listrado, do tamanho do monitor (o palco do enable ainda pode não ter o tamanho final):
    // criado no primeiro passo, com o Shell já de pé.
    let stripes = null;
    const makeStripes = () => {
        const mon = Main.layoutManager.primaryMonitor;
        stripes = new St.Widget({name: 'ggc-stripes', x: mon.x, y: mon.y, width: mon.width, height: mon.height});
        for (let i = 0; i * 8 < mon.width; i++) {
            stripes.add_child(new St.Widget({
                name: 'ggc-stripe', style: `background-color: ${i % 2 ? '#ffffff' : '#000000'};`,
                x: i * 8, y: 0, width: 8, height: mon.height,
            }));
        }
        global.window_group.add_child(stripes);
    };

    // Menu de teste na barra, com itens para a pílula.
    const labels = ['Novo documento', 'Abrir…', 'Salvar', 'Salvar como…', 'Exportar', 'Imprimir', 'Preferências', 'Sair'];
    const testBtn = new PanelMenu.Button(0.5, 'Glass test', false);
    testBtn.add_child(new St.Icon({icon_name: 'emblem-system-symbolic', style_class: 'system-status-icon'}));
    Main.panel.addToStatusArea('ggc-test', testBtn, 0, 'right');
    const items = labels.map((l, i) => {
        if (i === 6)
            testBtn.menu.addMenuItem(new imports.ui.popupMenu.PopupSeparatorMenuItem());
        return testBtn.menu.addAction(l, () => {});
    });
    const testBp = () => testBtn.menu._boxPointer;
    const redirect0 = testBp().get_offscreen_redirect();
    const content = (host) => {
        const [hw, hh] = host.get_size();
        const [hx, hy] = host.get_transformed_position();
        const c = host.get_theme_node().get_content_box(new Clutter.ActorBox({x1: 0, y1: 0, x2: hw, y2: hh}));
        return [hx + c.x1, hy + c.y1, hx + c.x2, hy + c.y2];
    };
    const pause = (bp, on) => {
        for (const [a, n] of [[bp, 'scale-x'], [bp, 'scale-y'], [bp, 'opacity'], [bp.bin, 'opacity']]) {
            const t = a.get_transition(n);
            if (t) on ? t.pause() : t.start();
        }
    };

    const leftovers = what => {
        const names = [];
        walk(Main.uiGroup, a => {
            if (a.name?.startsWith('glass-') && !a.name.startsWith('glass-theme'))
                names.push(a.name);
            for (const ef of a.get_effects?.() ?? [])
                if (ef.name?.startsWith('glass-'))
                    names.push(`${a.constructor.name}:${ef.name}`);
            for (const c of ['glass-active', 'glass-liquid-menu', 'glass-bp', 'glass-pill-on'])
                if (a.has_style_class_name?.(c))
                    names.push(`${a.constructor.name}.${c}`);
        });
        check(names.length === 0, `${what}: sobrou ${names.join(', ')}`);
        const fx = Main.panel.get_effects().filter(ef => ef.name?.startsWith('glass-'));
        check(fx.length === 0, `${what}: efeito glass-* na barra`);
    };
    // Os originais do Shell não mencionam `effects.`; o envoltório sempre menciona.
    const protoFns = () => {
        const OSD = imports.ui.osdWindow.OsdWindow.prototype, SW = imports.ui.switcherPopup.SwitcherPopup.prototype;
        return {
            'BoxPointer.open': BoxPointer.BoxPointer.prototype.open, 'BoxPointer.close': BoxPointer.BoxPointer.prototype.close,
            'OsdWindow.show': OSD.show, 'OsdWindow._reset': OSD._reset, 'SwitcherPopup.show': SW.show,
        };
    };
    const protosRestored = what => {
        for (const [name, fn] of Object.entries(protoFns()))
            check(!String(fn).includes('effects.'), `${what}: protótipo ${name} continua envolvido`);
    };

    // --- começo: estado inicial ---------------------------------------------------------------
    at(4000, () => {
        makeStripes();
        const src = Gio.SettingsSchemaSource.get_default();
        if (src.lookup('org.gnome.shell.extensions.dash-to-dock', true)) {
            const dock = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'});
            dock.set_boolean('custom-background-color', false);
            dock.set_string('transparency-mode', 'DEFAULT');
            dock.set_boolean('extend-height', false);
        }
        check(e._themeLoaded, 'extensão não carregou o tema ao habilitar (dist/ instalado?)');
        check(e._effects !== null, 'Effects não foi criado no enable');
        check(St.Settings.get().enable_animations, 'animações do sistema desligadas no teste');
        log(`GGC-INFO dock ${Main.uiGroup.get_children().some(c => c.name === 'dashtodockContainer') ? 'presente' : 'ausente'}`);
    });

    for (const id of ids) {
        at(300, () => {
            themeId = id;
            check(e._loadTheme(), `${id}: _loadTheme falhou`);
        });
        at(1200, () => {
            const fx = e._effects._surfaces;
            check(fx.has('panel-rim'), `${id}: barra sem a borda especular`);
            // I4: o desfoque da barra continua sendo o BACKGROUND da Task 5; o vidro só põe a borda.
            check(!fx.has('panel-blur'), `${id}: a barra ganhou um clone desfocado permanente`);
            check(e._blur !== null && Main.panel.get_effects().includes(e._blur), `${id}: barra sem o BACKGROUND da Task 5`);
        });
        at(100, () => {
            for (const [key, surface] of e._effects._surfaces) {
                if (!surface._glass)
                    continue;
                const name = typeof key === 'string' ? key : (key.name || key.constructor.name);
                log(`GGC-INFO vidro ${name}: ator ${rect(surface._actor).join(' ')} camada ${surface._glass.get_size().map(Math.round).join(' ')} (ator ${surface._actor.get_size().map(Math.round).join(' ')}) clone em ${surface._clone.get_position().map(Math.round)} efeitos ${surface._glass.get_effects().map(x => x.name)} opacidade ${surface._glass.get_paint_opacity()} mapeado ${surface._glass.mapped} pos ${surface._actor.get_transformed_position().map(Math.round)} tam ${surface._actor.get_transformed_size().map(Math.round)}`);

            }
        });
        shot(`${id}-1-panel`);
        shot(`${id}-7-dock`);

        // 2. menu da barra: meio da animação e assentado.
        at(200, () => testBtn.menu.open(FULL));
        at(60, () => {
            const bp = testBp();
            pause(bp, true);
            log(`GGC-MID escala=${bp.scale_x.toFixed(3)} opacidade=${bp.opacity}/${bp.bin.opacity}`);
            check(bp.scale_x !== 1 || bp.bin.opacity < 255, `${id}: o quadro do meio igual ao assentado`);
            log(`GGC-SHOT ${id}-2-menu-mid`);
        });
        at(1300, () => pause(testBp(), false));
        at(900, () => {
            const entry = e._effects._menus.get(testBp());
            check(entry?.surface, `${id}: menu aberto sem vidro`);
            check(testBp().has_style_class_name('glass-bp'), `${id}: menu com vidro sem glass-bp`);
            check(entry?.pill, `${id}: menu aberto sem pílula`);
            const host = testBp().bin.get_child();
            log(`GGC-RECT ${id} menu ${rect(host).join(' ')}`);
            log(`GGC-INFO ${id} menu: escala ${testBp().scale_x.toFixed(3)} opacidade ${testBp().opacity}/${testBp().bin.opacity}`);
        });
        shot(`${id}-2b-menu`);

        // 8. pílula em 3 itens (o menu de teste continua aberto).
        for (const idx of [1, 4, 7]) {
            at(300, () => {
                items[idx].active = true;
                const tl = e._effects._menus.get(testBp())?.pill?._timeline;
                const pill = e._effects._menus.get(testBp())?.pill?._pill;
                if (!tl || !pill)
                    return;
                // I3: em todo quadro do pulo a pílula fica dentro da área de conteúdo (sem padding e borda).
                let worst = 0, frames = 0;
                tl.connect('new-frame', () => {
                    const [x, y, w, h] = rect(pill);
                    const [cx1, cy1, cx2, cy2] = content(testBp().bin.get_child());
                    worst = Math.max(worst, cx1 - x, cy1 - y, x + w - cx2, y + h - cy2);
                    frames++;
                });
                tl.connect('completed', () => {
                    check(frames > 3, `${id}: pulo ${idx} sem quadros (${frames})`);
                    check(worst <= 1, `${id}: a pílula passou ${worst}px da área de conteúdo no pulo ${idx}`);
                    log(`GGC-INFO ${id} pulo ${idx}: ${frames} quadros, pior excesso ${worst}px`);
                });
            });
            if (idx === 7) {
                at(130, () => {
                    const tl = e._effects._menus.get(testBp())?.pill?._timeline;
                    check(tl, `${id}: sem timeline da pílula no meio do pulo`);
                    tl?.pause();
                    const pill = e._effects._menus.get(testBp())?.pill?._pill;
                    log(`GGC-PILL ${id} pulo ${pill ? rect(pill).join(' ') : '?'} (item ${rect(items[idx]).join(' ')})`);
                    log(`GGC-SHOT ${id}-8-pill-hop`);
                });
                at(1300, () => e._effects._menus.get(testBp())?.pill?._timeline?.start());
            }
            at(900, () => {
                const pill = e._effects._menus.get(testBp())?.pill?._pill;
                const [px, py, pw, ph] = pill ? rect(pill) : [0, 0, 0, 0];
                const [ix, iy, iw, ih] = rect(items[idx]);
                log(`GGC-PILL ${id} item ${idx}: pílula ${px} ${py} ${pw} ${ph}; item ${ix} ${iy} ${iw} ${ih}; opacidade ${pill?.opacity}`);
                check(pill && Math.abs(px - ix) <= 2 && Math.abs(py - iy) <= 2 && Math.abs(pw - iw) <= 2 && Math.abs(ph - ih) <= 2,
                    `${id}: pílula fora do item ${idx}`);
                check(items[idx].has_style_class_name('glass-pill-on'), `${id}: item ${idx} sem glass-pill-on`);
                check(items.filter(i => i.has_style_class_name('glass-pill-on')).length === 1, `${id}: mais de um item com glass-pill-on`);
            });
            shot(`${id}-8-pill-${idx}`);
        }
        at(200, () => testBtn.menu.close(FULL));
        // I1: a escala de fechamento realmente roda (o close do Shell apaga as transições anteriores).
        at(50, () => {
            const bp = testBp();
            log(`GGC-CLOSE escala=${bp.scale_x.toFixed(4)}`);
            check(bp.scale_x < 1 && bp.scale_x >= 0.98, `${id}: sem escala de fechamento (escala ${bp.scale_x})`);
        });
        at(600, () => {
            check(!e._effects._menus.has(testBp()), `${id}: menu fechado ainda tem vidro ou pílula`);
            check(testBp().scale_x === 1 && testBp().bin.opacity === 255, `${id}: escala ou opacidade não voltaram ao fechar`);
            check(testBp().get_offscreen_redirect() === redirect0, `${id}: offscreen_redirect do menu não voltou`);
        });

        // 3. menu do sistema.
        at(200, () => sys().menu.open(FULL));
        shot(`${id}-3-system`);
        at(200, () => {
            const host = sys().menu._boxPointer.bin.get_child();
            log(`GGC-RECT ${id} system ${rect(host).join(' ')}`);
            sys().menu.close(FULL);
        });

        // 4. calendário.
        at(600, () => Main.panel.statusArea.dateMenu.menu.open(FULL));
        shot(`${id}-4-calendar`);
        at(200, () => Main.panel.statusArea.dateMenu.menu.close(FULL));

        // 5. notificação.
        at(600, () => Main.notify('Glass', 'Teste de notificação com vidro'));
        shot(`${id}-5-notification`);
        at(300, () => Main.messageTray.getSources().forEach(src => src.destroy()));

        // 6. OSD (o show de novo reinicia o tempo de 1,5 s dele).
        at(2500, () => Main.osdWindowManager.show(-1, Gio.ThemedIcon.new('audio-volume-high-symbolic'), null, 0.6));
        at(1000, () => Main.osdWindowManager.show(-1, Gio.ThemedIcon.new('audio-volume-high-symbolic'), null, 0.6));
        at(300, () => {
            const osd = Main.osdWindowManager._osdWindows.find(w => w.visible);
            check(osd && e._effects._surfaces.has(osd._hbox), `${id}: OSD visível sem vidro`);
            if (osd)
                log(`GGC-RECT ${id} osd ${rect(osd._hbox).join(' ')}`);
            log(`GGC-SHOT ${id}-6-osd`);
        });
        at(1800, () => {});

        // Alt+Tab: um SwitcherPopup mínimo com 3 itens (o nested não tem janelas de verdade).
        at(300, () => {
            const SP = imports.ui.switcherPopup;
            const Fake = GObject.registerClass({GTypeName: `GgcFakeSwitcher${id.replace(/-/g, '')}`}, class extends SP.SwitcherPopup {
                _init() {
                    super._init([1, 2, 3]);
                    this._switcherList = new SP.SwitcherList(false);
                    ['Um', 'Dois', 'Três'].forEach(t => this._switcherList.addItem(new St.Label({text: t, style: 'padding: 24px 40px;'}), new St.Label({text: t})));
                }

                // Sem modificador pressionado o Shell fecha o popup sozinho após 1,5 s (_resetNoModsTimeout):
                // numa sessão real isso o apagava antes da captura. O teste o fecha com fadeAndDestroy.
                _resetNoModsTimeout() {}
            });
            altTab = new Fake();
            const ok = altTab.show(false, 'switch-windows', 0);
            log(`GGC-INFO alt-tab show=${ok}`);
            check(ok, `${id}: o Alt+Tab de teste não abriu`);
            check(ok && e._effects._surfaces.has(altTab._switcherList), `${id}: Alt+Tab sem vidro`);
            if (ok)
                log(`GGC-RECT ${id} alttab ${rect(altTab._switcherList).join(' ')}`);
        });
        at(1000, () => log(`GGC-INFO alt-tab ${id}: visível=${altTab?.visible} mapeado=${altTab?.mapped} opacidade=${altTab?.opacity} lista=${altTab?._switcherList?.mapped}/${altTab?._switcherList?.opacity} vidro=${[...(e._effects?._surfaces?.values() ?? [])].filter(x => x._actor === altTab?._switcherList).map(x => x._glass?.mapped)}`));
        shot(`${id}-9-alttab`);
        // Na hora da captura, desenhado de verdade: ator no palco, pintável, opaco e dentro do monitor (não basta `mapped`).
        at(1, () => {
            const list = altTab?._switcherList, mon = Main.layoutManager.primaryMonitor;
            const r = list?.get_stage() ? rect(list) : [0, 0, 0, 0];
            const inside = r[2] > 0 && r[3] > 0 && r[0] >= mon.x && r[1] >= mon.y && r[0] + r[2] <= mon.x + mon.width && r[1] + r[3] <= mon.y + mon.height;
            check(altTab?.get_stage() && list?.get_paint_visibility() && list.get_paint_opacity() > 0 && inside, `${id}: Alt+Tab não está desenhado na tela (rect ${r})`);
            const glass = [...e._effects._surfaces.values()].find(x => x._actor === list)?._glass;
            check(glass?.get_stage() && glass.get_paint_visibility() && glass.get_paint_opacity() > 0, `${id}: camada de vidro do Alt+Tab não está desenhada`);
        });
        at(300, () => {
            altTab?.fadeAndDestroy();
        });
        at(1200, () => check(!e._effects._surfaces.has(altTab?._switcherList), `${id}: Alt+Tab fechado e vidro ficou`));
    }

    // --- taxa de quadros: abrir e fechar um menu 10 vezes, com e sem efeitos ------------------------
    const fps = {};
    for (const on of [true, false]) {
        let paints = 0, micros = 0, t0 = 0;
        const begin = () => { paints = 0; t0 = GLib.get_monotonic_time(); };
        const end = () => { micros += GLib.get_monotonic_time() - t0; fps[on] = (fps[on] ?? 0) + paints; fps[`${on}-us`] = micros; };
        let paintId = 0;
        at(400, () => {
            e._settings.set_boolean('liquid-glass', on);
            e._settings.set_boolean('liquid-animations', on);
            paintId = global.stage.connect('after-paint', () => { paints++; });
            fps[on] = 0;
        });
        for (let i = 0; i < 10; i++) {
            at(300, () => {
                begin();
                testBtn.menu.open(FULL);
                if (!on && i === 0) { // chaves desligadas: nada anima e nada é acrescentado
                    check(!testBp().get_transition('scale-x'), 'liquid-animations=false: o menu animou a escala');
                    check(!e._effects._menus.get(testBp())?.surface && !e._effects._menus.get(testBp())?.pill, 'chaves desligadas: o menu ganhou vidro ou pílula');
                    check(!testBp().has_style_class_name('glass-bp'), 'liquid-glass=false: o menu ganhou glass-bp (fundo transparente sem a tinta)');
                }
            });
            at(150, end);
            at(700, () => { begin(); testBtn.menu.close(FULL); });
            at(150, end);
        }
        at(300, () => {
            global.stage.disconnect(paintId);
            fps[on] = Math.round(fps[on] / (fps[`${on}-us`] / 1e6));
        });
    }
    at(100, () => {
        log(`GGC-FPS on=${fps[true]} off=${fps[false]}`);
        // GGC_FPS_INFO=1: só informa o número (VM com llvmpipe, sem critério de aprovação).
        if (!GLib.getenv('GGC_FPS_INFO'))
            check(fps[true] >= 0.8 * fps[false], `FPS com efeitos (${fps[true]}) abaixo de 80% do FPS sem (${fps[false]})`);
    });

    // --- I2: um Clutter.Clone de terceiros do uiGroup (a lupa) continua vendo as superfícies -----------
    at(300, () => {
        const G = imports.misc.extensionUtils.getCurrentExtension().imports.glass;
        e._settings.set_boolean('liquid-glass', true);
        e._settings.set_boolean('liquid-animations', true);
        const before = {...G.stats};
        const foreign = new Clutter.Clone({source: Main.uiGroup, width: global.stage.width, height: global.stage.height});
        global.stage.add_child(foreign);
        // O menu aberto dentro do clone: o vidro dele pinta o clone próprio (pula) e o de terceiros (não pula).
        testBtn.menu.open(FULL);
        at2 = () => {
            const own = G.stats.own - before.own, other = G.stats.foreign - before.foreign;
            log(`GGC-INFO clone de terceiros: pulos do vidro ${own}, pinturas de atores com efeito num clone alheio ${other}`);
            check(own > 0, 'o vidro não pulou os atores no clone dele');
            check(other > 0, 'o clone de terceiros (lupa) não pintou os atores com SkipInClone');
            foreign.destroy();
            testBtn.menu.close(FULL);
        };
    });
    at(600, () => at2());
    at(700, () => {});

    // --- chaves ao vivo ---------------------------------------------------------------------------
    at(200, () => {
        const fx = e._effects;
        e._settings.set_boolean('liquid-glass', false);
        check(fx._surfaces.size === 0, 'liquid-glass=false: sobraram superfícies');
        check(e._blur !== null, 'liquid-glass=false: o BACKGROUND da barra sumiu');
        check(![...Main.layoutManager.panelBox.get_children()].some(c => c.name === 'glass-anchor'), 'liquid-glass=false: borda da barra sobrou');
        e._settings.set_boolean('liquid-glass', true);
        check(fx._surfaces.has('panel-rim'), 'liquid-glass=true: a borda da barra não voltou');
        check(e._blur !== null, 'liquid-glass=true: o BACKGROUND da barra sumiu');
        e._settings.set_boolean('liquid-animations', true);
    });

    // --- disable() no meio de uma animação (menu aberto há ~100 ms, vidro e pílula ativos) -----------------
    at(300, () => testBtn.menu.open(FULL));
    at(100, () => {
        check(e._effects._menus.has(testBp()), 'meio da animação: o menu não tem estado de efeitos');
        e.disable();
        protosRestored('disable no meio da animação');
        leftovers('disable no meio da animação');
        check(testBp().get_offscreen_redirect() === redirect0, 'disable no meio da animação: offscreen_redirect não voltou');
        e.enable();
    });
    at(1500, () => {
        check(e._effects !== null, 'enable depois do disable no meio da animação falhou');
        testBtn.menu.close(FULL);
    });

    // --- ciclo enable -> disable -> enable -> disable --------------------------------------------------
    at(300, () => {
        testBtn.destroy();
        stripes?.destroy();
        const patches = [...e._effects._patches];
        check(patches.length >= 2, 'menos de 2 protótipos envolvidos');
        e.disable();
        for (const [obj, name, orig] of patches)
            check(obj[name] === orig, `disable #1: protótipo ${name} não foi restaurado`);
        check(e._effects === null, 'disable #1: Effects sobrou');
        leftovers('disable #1');
        protosRestored('disable #1');
        e.enable();
        check(e._effects !== null && e._effects._surfaces.has('panel-rim'), 'enable #2: Effects ou borda da barra ausente');
        e.disable();
        for (const [obj, name, orig] of patches)
            check(obj[name] === orig, `disable #2: protótipo ${name} não foi restaurado`);
        leftovers('disable #2');
        protosRestored('disable #2');
        log(failures.length ? `GGC-CHECK FALHOU: ${failures.length} problema(s)` : 'GGC-CHECK ok');
        log('GGC-DONE');
    });
    run();
}
