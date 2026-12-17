// Harness de tests/nested.sh para os cantos arredondados (Task 6). Fundo listrado preto e branco no
// window_group, atrás das janelas: quina quadrada ou halo aparecem a olho nu nas capturas ampliadas.
// Abre uma janela GTK3, uma GTK4 e uma sem CSD (xterm X11 quando existe; senão a galeria GTK3 undecorated, argumento `square`),
// mais extras até 10 janelas. Captura cada janela sozinha com os cantos ligados e desligados, maximizada,
// em tela cheia, com raio 24 e redimensionada, e mede o tempo de 60 quadros da animação da visão geral
// (3 vezes com e 3 sem, em ordem alternada).
// Anexado ao fim do extension.js da cópia de teste.
function _testHarness() {
    if (!GLib.getenv('GLASS_THEME_ISOLATED')) {
        log('GGC-CHECK FALHOU: fora do ambiente isolado de tests/nested.sh');
        return;
    }
    const {Gio, GdkPixbuf, Meta, Shell, St} = imports.gi;
    const e = _extension;
    const failures = [];
    const check = (ok, what) => { if (!ok) { failures.push(what); log(`GGC-CHECK problema: ${what}`); } };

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
    // Espera `cond()` (até 30 s) antes de seguir a fila.
    const wait = (cond, what) => {
        let tries = 0;
        const step = () => {
            if (cond() || ++tries > 60) {
                check(cond(), `tempo esgotado: ${what}`);
                return;
            }
            queue.unshift([500, step]);
        };
        at(500, step);
    };
    const shot = name => { at(1300, () => log(`GGC-SHOT ${name}`)); at(500, () => {}); };
    const rect = r => `${r.x} ${r.y} ${r.width} ${r.height}`;

    // Fundo listrado, no fundo do window_group.
    const stripes = new St.Widget({name: 'ggc-stripes', x: 0, y: 0, width: global.stage.width, height: global.stage.height});
    for (let i = 0; i * 8 < global.stage.width; i++) {
        stripes.add_child(new St.Widget({
            style: `background-color: ${i % 2 ? '#ffffff' : '#000000'};`,
            x: i * 8, y: 0, width: 8, height: global.stage.height,
        }));
    }
    // No grupo do fundo: o Mutter reempilha o window_group e deixaria as listras por cima das janelas.
    Main.layoutManager._backgroundGroup.add_child(stripes);

    // --- janelas ------------------------------------------------------------------------------------
    const which = p => GLib.find_program_in_path(p);
    // Nas VMs não há o ambiente isolado; o repo copiado fica em ~/glass-theme (tests/vm/run.sh).
    const vmRepo = GLib.build_filenamev([GLib.get_home_dir(), 'glass-theme']);
    const repo = GLib.getenv('GLASS_THEME_THEMES_DIR') ? GLib.path_get_dirname(GLib.getenv('GLASS_THEME_THEMES_DIR'))
        : (GLib.file_test(`${vmRepo}/tests/gtk-gallery.js`, GLib.FileTest.EXISTS) ? vmRepo : null);
    const gallery = v => (repo ? ['gjs', `${repo}/tests/gtk-gallery.js`, v] : null);
    const gtk3 = which('gtk3-widget-factory') ? ['gtk3-widget-factory'] : gallery('3.0');
    const gtk4 = which('gtk4-widget-factory') ? ['gtk4-widget-factory'] : gallery('4.0');
    // Sem xterm: a galeria GTK3 sem decoração nenhuma ("square"), também com quinas quadradas. O Xwayland do shell
    // aninhado isolado não atende clientes X11 (sem systemd no barramento), então o X11 de verdade fica para as VMs.
    const noCsd = which('xterm') ? ['xterm', '-geometry', '60x14', '-bg', '#555555', '-fg', 'white'] : (gallery('3.0')?.concat('square') ?? gtk3);
    const procs = [];
    const errDir = GLib.getenv('GGC_WORK') || GLib.get_home_dir();
    const spawn = (argv, env = {}) => {
        const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDOUT_SILENCE});
        launcher.set_stderr_file_path(`${errDir}/corners-client-${procs.length}.err`);
        for (const [k, v] of Object.entries(env))
            launcher.setenv(k, v, true);
        const proc = launcher.spawnv(argv);
        procs.push(proc);
        return Number(proc.get_identifier());
    };
    // Tema GTK do dist/ visível só ao GTK dos testes: link no XDG_DATA_HOME isolado.
    const gtkEnv = {};
    if (GLib.getenv('GLASS_THEME_THEMES_DIR')) {
        const themes = GLib.build_filenamev([GLib.getenv('XDG_DATA_HOME'), 'themes']);
        GLib.mkdir_with_parents(themes, 0o755);
        Gio.File.new_for_path(GLib.build_filenamev([themes, 'Glass-macOS-Dark'])).make_symbolic_link(`${repo}/dist/Glass-macOS-Dark`, null);
        gtkEnv.GTK_THEME = 'Glass-macOS-Dark';
    }
    let popHint = null;
    const pids = {};
    const actorOf = label => global.get_window_actors().find(a => a.meta_window.get_pid() === pids[label]);
    const winOf = label => actorOf(label)?.meta_window;
    const NEEDED = ['gtk3', 'gtk4', 'x11'];
    const corners = () => global.get_window_actors().filter(a => a.get_children().some(c => c.get_effect?.('glass-corners')));
    const effectsOn = label => !!actorOf(label)?.get_children().some(c => c.get_effect?.('glass-corners'));
    // A forma aplicada tem de bater com a geometria real em px de palco, em qualquer escala (sem números fixos de 1x):
    // área = buffer_rect, deslocamento = frame - buffer, e a superfície pintada (transformada) ocupa essa área.
    const shapeOk = (label, tag) => {
        const a = actorOf(label), w = a?.meta_window, entry = e._corners?._windows.get(a);
        if (!entry?.shape) {
            check(false, `${tag} ${label}: sem forma aplicada`);
            return;
        }
        const b = w.get_buffer_rect(), f = w.get_frame_rect(), sh = entry.shape;
        const [tw, th] = entry.surface.get_transformed_size();
        // Raio esperado sem repetir a fórmula da extensão: no Wayland, px de palco por unidade da superfície medidos pelo
        // tamanho transformado (o que o Mutter realmente pinta); no X11, a escala do monitor. O check de pixel
        // (cornerCheck) é a prova independente do raio de verdade.
        const m = w.get_monitor();
        const scale = w.get_client_type() === Meta.WindowClientType.WAYLAND ? tw / entry.surface.get_size()[0]
            : global.display.get_monitor_scale(m >= 0 ? m : global.display.get_primary_monitor());
        const radius = Math.min(e._settings.get_int('corner-radius') * scale, f.width / 2, f.height / 2);
        const near = (x, y) => Math.abs(x - y) <= 1;
        log(`GGC-SHAPE ${tag} ${label} forma ${sh.map(Math.round)} buffer ${rect(b)} superfície(palco) ${Math.round(tw)}x${Math.round(th)} superfície(própria) ${entry.surface.get_size().map(Math.round)} escala ${scale} wayland ${Meta.is_wayland_compositor()}`);
        check(near(sh[0], b.width) && near(sh[1], b.height), `${tag} ${label}: área da máscara ${sh[0]}x${sh[1]} != buffer ${b.width}x${b.height}`);
        check(near(tw, sh[0]) && near(th, sh[1]), `${tag} ${label}: superfície em px de palco ${tw}x${th} != área da máscara`);
        check(near(sh[3], f.x - b.x) && near(sh[4], f.y - b.y) && near(sh[5], f.width) && near(sh[6], f.height), `${tag} ${label}: quadro da máscara fora do frame_rect`);
        check(near(sh[2], radius), `${tag} ${label}: raio ${sh[2]}, esperava ${radius}`);
        // O que chegou ao shader (espaço do FBO): área = FBO medido, raio = raio / k e folga de 2 px em cima e à esquerda
        // (a regra do Clutter, round(W)+3 de FBO com a origem da superfície a alvo - ceil(W+0,75)); o pixel da quina julga.
        const ap = entry.effect.applied, [ok, fw, fh] = entry.effect.get_target_size();
        const k = tw / entry.surface.get_size()[0];
        check(ok && ap, `${tag} ${label}: uniforms não escritos (applied ${ap}, FBO ${ok})`);
        if (ok && ap) {
            check(near(ap[0], fw) && near(ap[1], fh), `${tag} ${label}: área aplicada ${ap[0]}x${ap[1]} != FBO ${fw}x${fh}`);
            check(Math.abs(ap[2] - radius / k) <= 0.01, `${tag} ${label}: raio aplicado ${ap[2]}, esperava ${radius / k}`);
            check(Math.abs(ap[3] - (f.x - b.x) / k - 2) <= 0.01 && Math.abs(ap[4] - (f.y - b.y) / k - 2) <= 0.01,
                `${tag} ${label}: folga do FBO ${ap[3] - (f.x - b.x) / k}, ${ap[4] - (f.y - b.y) / k}, esperava 2, 2`);
        }
    };
    // Espera n quadros pintados do palco (no llvmpipe uma troca de raio ou de tamanho leva vários).
    const frames = n => {
        const st = {n: 0};
        at(100, () => { st.id = global.stage.connect('after-paint', () => st.n++); });
        wait(() => { global.stage.queue_redraw(); return st.n >= n; }, `${n} quadros pintados`);
        at(1, () => global.stage.disconnect(st.id));
    };
    // Check de pixel na quina, independente da extensão: captura a quina do quadro (Shell.Screenshot), com o fundo
    // magenta, e acha ao longo da diagonal onde o conteúdo da janela passa a ser opaco. Esperado: r(1-1/sqrt2) por
    // eixo, com r = corner-radius x escala do monitor, em px físicos da captura (+-1,5). Corner: 'tl', 'tr', 'bl' ou 'br'.
    // Regra fixa: só quinas sem os botões do macOS (à esquerda, em cima) e sem a barra de rolagem do xterm (à esquerda): 'tr', 'br' e, no GTK3, também 'bl'. A referência de cor é o
    // miolo da janela, a (esperado + 8) px da quina na diagonal. A área da captura fica dentro do palco.
    const cornerCheck = (label, corner) => {
        const res = {};
        const stripes = Main.layoutManager._backgroundGroup.get_children().find(c => c.name === 'ggc-stripes');
        at(300, () => {
            stripes.get_children().forEach(c => c.hide());
            stripes.set_style('background-color: #ff00ff;');
        });
        frames(3);
        at(300, () => {
            const a = actorOf(label), w = a.meta_window, f = w.get_frame_rect();
            const entry = e._corners._windows.get(a);
            const mon = w.get_monitor();
            res.scale = global.display.get_monitor_scale(mon >= 0 ? mon : global.display.get_primary_monitor());
            res.r = e._settings.get_int('corner-radius');
            res.size = 44;
            check(!w.maximized_horizontally && !w.maximized_vertically && !w.fullscreen, `quina ${label} ${corner}: janela maximizada ou em tela cheia`);
            const sw = global.stage.width, sh = global.stage.height;
            const left = corner[1] === 'l', top = corner[0] === 't';
            const cxs = left ? f.x : f.x + f.width - 1, cys = top ? f.y : f.y + f.height - 1; // pixel da janela na quina, em px de palco
            check(cxs >= 0 && cxs < sw && cys >= 0 && cys < sh && f.x >= 0 && f.y >= 0 && f.x + f.width <= sw && f.y + f.height <= sh,
                `quina ${label} ${corner}: janela fora do palco (frame ${rect(f)}, palco ${sw}x${sh})`);
            const clamp = (v, hi) => Math.max(0, Math.min(v, hi));
            const x = clamp(left ? cxs - 4 : cxs - 39, sw - res.size), y = clamp(top ? cys - 4 : cys - 39, sh - res.size);
            res.at = [cxs - x, cys - y];
            log(`GGC-CORNERINFO ${label} ${corner} raio ${res.r} escala monitor ${res.scale} wayland ${Meta.is_wayland_compositor()} frame ${rect(f)} buffer ${rect(w.get_buffer_rect())} `
                + `superfície ${entry?.surface.get_size().map(Math.round)} forma ${entry?.shape?.map(Math.round)} aplicado ${entry?.effect?.applied?.map(v => Math.round(v * 100) / 100)} captura ${x},${y}`);
            const stream = Gio.MemoryOutputStream.new_resizable();
            new Shell.Screenshot().screenshot_area(x, y, res.size, res.size, stream).then(() => {
                stream.close(null);
                res.pixbuf = GdkPixbuf.Pixbuf.new_from_stream(Gio.MemoryInputStream.new_from_bytes(stream.steal_as_bytes()), null);
            }).catch(err => { res.err = `${err}`; });
        });
        wait(() => res.pixbuf || res.err, `captura da quina de ${label}`);
        at(100, () => {
            stripes.set_style('');
            stripes.get_children().forEach(c => c.show());
            if (res.err || !res.pixbuf) {
                check(false, `quina ${label}: captura falhou: ${res.err}`);
                return;
            }
            const pb = res.pixbuf, ratio = pb.get_width() / res.size, px = pb.get_pixels();
            const ch = pb.get_n_channels(), rs = pb.get_rowstride();
            const at4 = (x, y) => { const o = y * rs + x * ch; return [px[o], px[o + 1], px[o + 2]]; };
            const dx = corner[1] === 'l' ? 1 : -1, dy = corner[0] === 't' ? 1 : -1;
            // Pixel da janela na quina, na captura (px físicos): a borda de dentro do pixel de palco.
            const sx = dx > 0 ? Math.round(res.at[0] * ratio) : Math.round((res.at[0] + 1) * ratio) - 1;
            const sy = dy > 0 ? Math.round(res.at[1] * ratio) : Math.round((res.at[1] + 1) * ratio) - 1;
            const want = res.r * res.scale * (1 - Math.SQRT1_2); // px físicos da captura
            const off = Math.ceil(want) + 8; // referência de cor longe do arco, por dentro
            const ref = at4(sx + dx * off, sy + dy * off);
            const isContent = (x, y) => at4(x, y).every((v, k) => Math.abs(v - ref[k]) <= 24);
            let i = 0;
            while (i < 30 * ratio && !isContent(sx + dx * i, sy + dy * i))
                i++;
            const got = i - 0.5;
            log(`GGC-CORNER ${label} ${corner} diagonal ${got.toFixed(2)} px, esperado ${want.toFixed(2)} (raio ${res.r} x escala ${res.scale}, captura x${ratio}), ref ${ref}, desvio ${(got - want).toFixed(2)}`);
            check(i > 0 && Math.abs(got - want) <= 1.5, `quina ${label} ${corner}: opaco a ${got.toFixed(2)} px na diagonal, esperava ${want.toFixed(2)} +-1,5`);
        });
    };
    const logRects = tag => {
        for (const label of NEEDED) {
            const w = winOf(label);
            if (w)
                log(`GGC-RECT ${tag} ${label} frame ${rect(w.get_frame_rect())} buffer ${rect(w.get_buffer_rect())} maximizada=${w.maximized_horizontally && w.maximized_vertically}`);
        }
    };

    if (GLib.getenv('GGC_FPS_INFO')) { // VM: o GNOME 44 abre a sessão na visão geral, e o llvmpipe a esconde devagar
        at(1, () => Main.overview.hide());
        at(5000, () => {});
    }
    at(4000, () => {
        check(e._themeLoaded, 'extensão não carregou o tema ao habilitar (dist/ instalado?)');
        check(e._corners !== null, 'RoundedCorners não foi criado no enable');
        check(St.Settings.get().enable_animations, 'animações do sistema desligadas no teste');
        log(`GGC-INFO DISPLAY=${GLib.getenv('DISPLAY')} WAYLAND_DISPLAY=${GLib.getenv('WAYLAND_DISPLAY')} gtk3=${gtk3} gtk4=${gtk4} x11=${noCsd}`);
        // Pop Shell (quando presente): liga a borda de foco, para ver se a máscara a corta ou se ela sobra quadrada.
        if (Gio.SettingsSchemaSource.get_default().lookup('org.gnome.shell.extensions.pop-shell', true)) {
            const pop = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.pop-shell'});
            pop.set_boolean('active-hint', false);
            popHint = pop;
            log(`GGC-INFO pop-shell instalado; active-hint=${pop.get_boolean('active-hint')} raio=${pop.get_uint('active-hint-border-radius')} cor=${pop.get_string('hint-color-rgba')}`);
        }
        pids.gtk3 = spawn(gtk3, gtkEnv);
        pids.gtk4 = spawn(gtk4, gtkEnv);
        pids.x11 = spawn(noCsd, noCsd[0] === 'xterm' ? {} : gtkEnv);
        if (gallery('3.0')) // janela GTK3 que cabe na tela em qualquer resolução (o widget-factory tem mais de 730 px de altura)
            pids.px = spawn(gallery('3.0'), gtkEnv);
        // Extras (só o desempenho precisa deles): mais janelas GTK, até 10 no total.
        pids.extra = [0, 1, 2, 3, 4, 5, 6].map(i => spawn(i % 2 ? gtk4 : gtk3, gtkEnv));
    });
    wait(() => NEEDED.every(l => winOf(l)) && (!gallery('3.0') || winOf('px')) && normal().length >= 3 + (GLib.getenv('GGC_FPS_INFO') ? 0 : 7), 'janelas abertas');
    // As janelas de teste aparecem uma de cada vez (as outras ficam minimizadas): cada captura mostra os
    // quatro cantos de uma janela sobre as listras, sem outra por cima. Os extras só servem ao desempenho.
    const normal = () => global.get_window_actors().map(a => a.meta_window).filter(w => w.get_window_type() === Meta.WindowType.NORMAL);
    // Tamanho explícito dentro da área útil do monitor primário, em qualquer resolução e escala; janela maximizada
    // sozinha (o GTK4 em tela grande) volta ao normal antes.
    const place = (w, width, height, dx = 40, dy = 40) => {
        if (w.maximized_horizontally || w.maximized_vertically)
            w.unmaximize(Meta.MaximizeFlags.BOTH);
        if (w.fullscreen)
            w.unmake_fullscreen();
        const wa = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        w.move_resize_frame(true, wa.x + dx, wa.y + dy, Math.min(width, wa.width - 2 * dx), Math.min(height, wa.height - 2 * dy));
    };
    const only = label => {
        if (Main.overview.visible) // o GNOME 44 das VMs volta à visão geral quando abrem janelas
            Main.overview.hide();
        for (const w of normal()) {
            if (label && w === winOf(label))
                w.unminimize();
            else
                w.minimize();
        }
        const w = winOf(label);
        place(w, 600, 370);
        w.activate(global.get_current_time());
    };
    at(300, () => { if (Main.overview.visible) Main.overview.hide(); });
    at(GLib.getenv('GGC_FPS_INFO') ? 4000 : 100, () => {}); // llvmpipe: esconder a visão geral é lento
    // O GTK4 maximiza sozinho em tela grande: janela maximizada não tem máscara, então volta ao normal e o estado é afirmado.
    at(300, () => normal().forEach(w => { if (w.maximized_horizontally || w.maximized_vertically) w.unmaximize(Meta.MaximizeFlags.BOTH); }));
    wait(() => NEEDED.every(l => !winOf(l).maximized_horizontally && !winOf(l).maximized_vertically), 'janelas de teste fora da maximização');
    at(2500, () => {
        const n = normal().length;
        log(`GGC-INFO ${n} janelas normais, ${global.get_window_actors().length} atores; com máscara: ${corners().length}`);
        check(n >= (GLib.getenv('GGC_FPS_INFO') ? 3 : 10), `só ${n} janelas normais`);
        for (const label of NEEDED)
            check(effectsOn(label), `${label}: sem máscara com round-windows=true`);
        for (const a of global.get_window_actors())
            check(a.get_effects().length === 0, 'efeito no ator da janela em vez de na superfície');
    });

    // Com e sem a máscara, cada janela sozinha: a referência (off) mostra quinas e sombra originais.
    for (const state of ['on', 'off']) {
        at(300, () => {
            e._settings.set_boolean('round-windows', state === 'on');
            if (state === 'off') {
                check(e._corners === null, 'round-windows=false: RoundedCorners sobrou');
                check(corners().length === 0, `round-windows=false: ${corners().length} janelas ainda com máscara`);
            } else {
                check(corners().length >= 3, 'round-windows=true: máscara não voltou');
            }
        });
        for (const label of NEEDED) {
            at(300, () => only(label));
            at(1000, () => {
                logRects(`${state}-${label}`);
                if (state === 'on')
                    shapeOk(label, 'on');
            });
            shot(`${state}-${label}`);
        }
    }
    at(300, () => e._settings.set_boolean('round-windows', true));

    // Maximizada: sem máscara. Volta: com máscara de novo.
    at(300, () => { only('x11'); });
    at(1500, () => winOf('x11').maximize(Meta.MaximizeFlags.BOTH));
    at(1500, () => {
        check(!effectsOn('x11'), 'x11 maximizada ainda com máscara');
        check(effectsOn('gtk3') && effectsOn('gtk4'), 'as outras janelas perderam a máscara ao maximizar uma');
        logRects('maximizada');
    });
    shot('maximized');
    at(300, () => winOf('x11').unmaximize(Meta.MaximizeFlags.BOTH));
    at(1500, () => {
        check(effectsOn('x11'), 'x11 desmaximizada sem máscara');
        logRects('desmaximizada');
    });
    shot('unmaximized');
    // Meia tela (só maximizada na vertical, como o tiling): também sem máscara.
    at(300, () => winOf('x11').maximize(Meta.MaximizeFlags.VERTICAL));
    at(1500, () => check(!effectsOn('x11'), 'x11 maximizada na vertical (meia tela) ainda com máscara'));
    at(300, () => winOf('x11').unmaximize(Meta.MaximizeFlags.VERTICAL));
    at(1500, () => check(effectsOn('x11'), 'x11 fora da meia tela sem máscara'));
    // Tela cheia.
    at(300, () => only('gtk3'));
    at(1000, () => winOf('gtk3').make_fullscreen());
    at(1500, () => check(!effectsOn('gtk3'), 'gtk3 em tela cheia ainda com máscara'));
    shot('fullscreen');
    at(300, () => winOf('gtk3').unmake_fullscreen());
    at(1500, () => check(effectsOn('gtk3'), 'gtk3 fora da tela cheia sem máscara'));

    // Raio ao vivo e redimensionamento: a máscara acompanha as chaves e o quadro.
    at(300, () => { only('x11'); e._settings.set_int('corner-radius', 24); });
    shot('r24');
    at(300, () => e._settings.set_int('corner-radius', 12));
    // corner-radius=0 remove o efeito; outro valor atualiza a forma.
    at(300, () => e._settings.set_int('corner-radius', 0));
    at(300, () => check(!effectsOn('x11') && corners().length === 0, `corner-radius=0: ${corners().length} janelas ainda com máscara`));
    at(300, () => e._settings.set_int('corner-radius', 7));
    at(300, () => {
        check(effectsOn('x11'), 'corner-radius=7: máscara não voltou');
        shapeOk('x11', 'raio7');
        e._settings.set_int('corner-radius', 12);
    });
    at(300, () => shapeOk('x11', 'raio12'));
    // N5: com a janela parada e quadros pintados, os uniforms não são reescritos (o array `applied` é o mesmo objeto);
    // depois de mudar o raio são reescritos uma vez.
    const stable = {};
    at(300, () => { stable.ap = actorOf('x11') && e._corners._windows.get(actorOf('x11')).effect.applied; });
    frames(30);
    at(300, () => {
        const ef = e._corners._windows.get(actorOf('x11')).effect;
        check(stable.ap && ef.applied === stable.ap, 'uniforms reescritos com a janela parada (alocação por pintura)');
        e._settings.set_int('corner-radius', 7);
    });
    frames(3);
    at(300, () => {
        const ef = e._corners._windows.get(actorOf('x11')).effect;
        check(ef.applied && ef.applied !== stable.ap, `uniforms não reescritos com o raio novo (applied ${ef.applied})`);
        shapeOk('x11', 'N5 raio7'); // o raio aplicado é 7 x escala / k (14 num X11 em escala 2), não 7
        e._settings.set_int('corner-radius', 12);
    });
    frames(3);
    // N3: a máscara é reaplicada quando a janela entra em outro monitor e quando os monitores/escala mudam. Estraga a forma
    // à mão e emite o sinal: sem o gancho ela fica estragada. (A troca real de monitor/escala não dá para simular no
    // shell aninhado de um monitor só: só o gancho é testado, o resultado de uma escala nova fica suposto.)
    for (const [name, emit] of [['window-entered-monitor', () => global.display.emit('window-entered-monitor', 0, winOf('x11'))],
        ['monitors-changed', () => Main.layoutManager.emit('monitors-changed')]]) {
        at(300, () => {
            const ef = e._corners._windows.get(actorOf('x11')).effect;
            ef.setShape(1, 1, 1, [0, 0, 1, 1], 1);
            emit();
        });
        frames(3);
        at(300, () => {
            const ef = e._corners._windows.get(actorOf('x11')).effect;
            check(ef._shape.width > 100, `${name}: máscara não reaplicada (forma ${ef._shape.width}x${ef._shape.height})`);
            shapeOk('x11', name);
        });
    }
    // Pixel na quina, só nas quinas sem botões: sem CSD / xterm em cima-direita e embaixo-direita (a esquerda do xterm tem a barra de rolagem); GTK3 embaixo-esquerda e
    // embaixo-direita. Raio 12 e, de novo, 24, cada uma depois de um quadro novo.
    const px = gallery('3.0') ? 'px' : 'gtk3';
    at(300, () => only('x11'));
    frames(2);
    cornerCheck('x11', 'tr');
    cornerCheck('x11', 'br');
    at(300, () => only(px));
    frames(2);
    cornerCheck(px, 'bl');
    cornerCheck(px, 'br');
    at(300, () => { only('x11'); e._settings.set_int('corner-radius', 24); });
    frames(3);
    cornerCheck('x11', 'tr');
    cornerCheck('x11', 'br');
    at(300, () => { only(px); });
    frames(2);
    cornerCheck(px, 'bl');
    at(300, () => e._settings.set_int('corner-radius', 12));
    frames(2);
    at(300, () => { only('x11'); place(winOf('x11'), 700, 420); });
    // Espera a superfície acompanhar o novo tamanho (no llvmpipe/X11 ela chega depois do quadro) antes de conferir a forma.
    wait(() => {
        const a = actorOf('x11'), w = winOf('x11');
        return a && Math.abs(a.get_first_child().get_transformed_size()[0] - w.get_buffer_rect().width) <= 1;
    }, 'superfície do x11 com o tamanho novo');
    frames(2);
    at(300, () => {
        logRects('redimensionada');
        shapeOk('x11', 'redimensionada');
    });
    shot('resized');

    // Pop Shell: a borda de foco é outro ator (fora da janela), que a máscara não corta. Com o raio padrão (5) e com um
    // raio que acompanha o da máscara (12 + 2 de borda).
    for (const radius of [5, 14]) {
        at(300, () => {
            only('x11');
            popHint?.set_boolean('active-hint', true);
            popHint?.set_uint('active-hint-border-radius', radius);
        });
        shot(`pop-hint-r${radius}`);
    }
    at(300, () => popHint?.set_boolean('active-hint', false));

    // Interações: com o vidro, o clone do uiGroup mostra a janela mascarada atrás do menu do sistema.
    at(300, () => { only('x11'); winOf('x11').move_frame(true, 700, 40); });
    at(500, () => (Main.panel.statusArea.quickSettings ?? Main.panel.statusArea.aggregateMenu).menu.open());
    shot('under-glass-menu');
    at(300, () => (Main.panel.statusArea.quickSettings ?? Main.panel.statusArea.aggregateMenu).menu.close());

    // --- desempenho: 60 quadros da animação da visão geral, com 10 janelas ------------------------------
    const perf = {on: [], off: [], cpu: {on: [], off: []}};
    at(300, () => normal().forEach(w => w.unminimize()));
    at(1500, () => {});
    const measure = on => {
        let samples = [], cpu = [], last = 0, t0 = 0, animating = false, ids = [];
        at(300, () => e._settings.set_boolean('round-windows', on));
        at(1500, () => {
            ids = [global.stage.connect('before-paint', () => { t0 = GLib.get_monotonic_time(); }),
                global.stage.connect('after-paint', () => {
                    if (!animating)
                        return;
                    const t = GLib.get_monotonic_time();
                    if (last && t - last < 100000)
                        samples.push(t - last);
                    if (t0)
                        cpu.push(t - t0);
                    last = t;
                })];
        });
        for (let i = 0; i < 4; i++) {
            at(200, () => { last = 0; animating = true; Main.overview.show(); });
            at(900, () => { animating = false; });
            at(200, () => { last = 0; animating = true; Main.overview.hide(); });
            at(900, () => { animating = false; });
        }
        at(100, () => {
            ids.forEach(id => global.stage.disconnect(id));
            const first = samples.slice(0, 60);
            const slow = samples.filter(x => x > 20000).length;
            const ms60 = first.reduce((a, b) => a + b, 0) / 1000;
            const medCpu = [...cpu].sort((a, b) => a - b)[cpu.length >> 1] / 1000;
            check(first.length === 60, `${on ? 'com' : 'sem'} máscara: só ${samples.length} intervalos de quadro (precisa de 60)`);
            perf[on ? 'on' : 'off'].push(ms60);
            perf.cpu[on ? 'on' : 'off'].push(medCpu);
            log(`GGC-PERF ${on ? 'com' : 'sem'} máscara: 60 quadros em ${ms60.toFixed(0)} ms (${samples.length} intervalos, ${slow} acima de 20 ms, ${cpu.length} pinturas; mediana pintura ${medCpu.toFixed(2)} ms)`);
        });
    };
    if (!GLib.getenv('GGC_FPS_INFO')) {
        for (let i = 0; i < 3; i++) {
            measure(false);
            measure(true);
        }
        at(100, () => {
            const med = a => [...a].sort((x, y) => x - y)[1];
            const off = med(perf.off), on = med(perf.on);
            log(`GGC-PERFMED sem=${off.toFixed(0)} ms (${perf.off.map(x => x.toFixed(0))}) com=${on.toFixed(0)} ms (${perf.on.map(x => x.toFixed(0))}) razão=${(on / off).toFixed(3)} pintura sem=${med(perf.cpu.off).toFixed(2)} com=${med(perf.cpu.on).toFixed(2)} ms`);
            check(on <= 1.2 * off, `desempenho: mediana com máscara ${on.toFixed(0)} ms > 120% da sem máscara ${off.toFixed(0)} ms`);
        });
    }

    // --- janela que redesenha o tempo todo (o FBO do efeito é refeito a cada quadro) ----------------------------------------
    if (!GLib.getenv('GGC_FPS_INFO') && gallery('3.0')) {
        const anim = {on: [], off: [], cpu: {on: [], off: []}};
        at(300, () => { pids.anim = spawn(gallery('3.0').concat('animate'), gtkEnv); });
        wait(() => winOf('anim'), 'janela animada aberta');
        at(500, () => { only('anim'); winOf('anim').move_resize_frame(true, 100, 60, 900, 560); });
        const round = on => {
            let samples = [], cpu = [], last = 0, t0 = 0, ids = [];
            at(300, () => e._settings.set_boolean('round-windows', on));
            at(1500, () => {
                ids = [global.stage.connect('before-paint', () => { t0 = GLib.get_monotonic_time(); }),
                    global.stage.connect('after-paint', () => {
                        const t = GLib.get_monotonic_time();
                        if (last && t - last < 100000)
                            samples.push(t - last);
                        if (t0)
                            cpu.push(t - t0);
                        last = t;
                    })];
            });
            at(3000, () => {
                ids.forEach(id => global.stage.disconnect(id));
                const ms60 = samples.slice(0, 60).reduce((x, y) => x + y, 0) / 1000;
                const medCpu = [...cpu].sort((x, y) => x - y)[cpu.length >> 1] / 1000;
                check(samples.length >= 60, `janela animada ${on ? 'com' : 'sem'} máscara: só ${samples.length} intervalos`);
                anim[on ? 'on' : 'off'].push(ms60);
                anim.cpu[on ? 'on' : 'off'].push(medCpu);
                log(`GGC-ANIM ${on ? 'com' : 'sem'} máscara: 60 quadros em ${ms60.toFixed(0)} ms (${samples.length} intervalos; mediana pintura ${medCpu.toFixed(2)} ms)`);
            });
        };
        for (let i = 0; i < 3; i++) {
            round(false);
            round(true);
        }
        at(100, () => {
            const med = a => [...a].sort((x, y) => x - y)[1];
            const off = med(anim.off), on = med(anim.on);
            log(`GGC-ANIMMED sem=${off.toFixed(0)} ms (${anim.off.map(x => x.toFixed(0))}) com=${on.toFixed(0)} ms (${anim.on.map(x => x.toFixed(0))}) razão=${(on / off).toFixed(3)} pintura sem=${med(anim.cpu.off).toFixed(2)} (${anim.cpu.off.map(x => x.toFixed(2))}) com=${med(anim.cpu.on).toFixed(2)} (${anim.cpu.on.map(x => x.toFixed(2))}) ms`);
            check(on <= 1.2 * off, `janela animada: mediana com máscara ${on.toFixed(0)} ms > 120% da sem máscara ${off.toFixed(0)} ms`);
        });
    }

    // --- fechar uma janela mascarada: _untrack roda sobre um ator em destruição ---------------------------------------------
    let tracked = 0;
    at(300, () => e._settings.set_boolean('round-windows', true));
    at(300, () => {
        tracked = e._corners._windows.size;
        const victim = procs.find(p => Number(p.get_identifier()) === pids.extra[0]);
        log(`GGC-INFO fechando uma janela mascarada (${tracked} acompanhadas)`);
        victim.force_exit();
    });
    wait(() => e._corners._windows.size === tracked - 1, 'janela fechada sai do RoundedCorners');
    at(500, () => {
        log(`GGC-INFO janela fechada: ${e._corners._windows.size} acompanhadas`);
        check(!global.get_window_actors().some(a => a.meta_window.get_pid() === pids.extra[0]), 'a janela fechada ainda tem ator');
    });

    // --- ciclo enable/disable e limpeza -------------------------------------------------------------------
    at(300, () => e._settings.set_boolean('round-windows', true));
    at(300, () => {
        const patched = corners().length;
        check(patched >= 3, 'antes do disable: máscaras ausentes');
        e.disable();
        check(corners().length === 0, 'disable(): sobraram máscaras');
        check(global.get_window_actors().every(a => a.get_effects().length === 0 && a.get_children().every(c => !(c.get_effects?.().length))),
            'disable(): sobrou algum efeito nas janelas');
        e.enable();
        check(corners().length === patched, `enable() de novo: ${corners().length} máscaras, esperava ${patched}`);
        e.disable();
        check(corners().length === 0, 'disable() #2: sobraram máscaras');
        procs.forEach(p => p.force_exit());
        stripes.destroy();
        log(failures.length ? `GGC-CHECK FALHOU: ${failures.length} problema(s)` : 'GGC-CHECK ok');
        log('GGC-DONE');
    });
    run();
}
