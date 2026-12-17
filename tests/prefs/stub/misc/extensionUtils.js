// Substitui misc/extensionUtils do GNOME Shell fora do Shell (tests/prefs.sh): o schema da extensão
// vem de GSETTINGS_SCHEMA_DIR e o backend de memória impede qualquer gravação no dconf.
const {Gio} = imports.gi;
let _settings = null;
var getCurrentExtension = () => ({imports});
var getSettings = () => {
    _settings = _settings ?? new Gio.Settings({schema_id: 'org.gnome.shell.extensions.glass-theme'});
    return _settings;
};
