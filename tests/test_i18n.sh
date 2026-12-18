#!/usr/bin/env bash
# Testa tools/i18n.sh numa árvore de fixture.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export I18N_ROOT=$T/root
mkdir -p "$I18N_ROOT"/{app,extension,bin,po}
echo "_('Hello app')" > "$I18N_ROOT/app/a.js"
echo "_('Hello ext')" > "$I18N_ROOT/extension/b.js"
printf '%s\n' "x = _('Hello cli')" > "$I18N_ROOT/bin/glass-theme"
echo '{"variants": [{"id": "f", "label": "Fixture Label"}]}' > "$I18N_ROOT/palettes.json"
echo pt_BR > "$I18N_ROOT/po/LINGUAS"
I="bash $REPO/tools/i18n.sh"
fail() { echo "FALHOU: $1"; exit 1; }

$I extract
for s in 'Hello app' 'Hello ext' 'Hello cli' 'Fixture Label'; do grep -q "msgid \"$s\"" "$I18N_ROOT/po/glass-theme.pot" || fail "msgid $s"; done

cd "$I18N_ROOT"
msginit --no-translator -l pt_BR -i po/glass-theme.pot -o po/pt_BR.po >/dev/null 2>&1
python3 - <<'PY'
import re
p = open("po/pt_BR.po", encoding="utf-8").read()
p = p.replace("charset=ASCII", "charset=UTF-8")
for s in ("Hello app", "Hello ext", "Hello cli", "Fixture Label"):
    p = p.replace('msgid "%s"\nmsgstr ""' % s, 'msgid "%s"\nmsgstr "PT %s"' % (s, s))
open("po/pt_BR.po", "w", encoding="utf-8").write(p)
PY
$I check || fail "check deveria passar"
$I compile "$T/loc"
[ -f "$T/loc/pt_BR/LC_MESSAGES/glass-theme.mo" ] || fail "sem .mo"

echo "_('New string')" >> app/a.js
out=$($I check 2>&1 || true); grep -q 'desatualizado' <<<"$out" || fail "check deveria falhar por .pot desatualizado"
$I extract; $I update
out=$($I check 2>&1 || true); grep -q 'untranslated' <<<"$out" || fail "check deveria falhar por string sem tradução"

python3 - <<'PY'
p = open("po/pt_BR.po", encoding="utf-8").read()
p = p.replace('msgid "New string"\nmsgstr ""', 'msgid "New string"\nmsgstr "Nova"')
p = p.replace('msgid "Hello app"', '#, fuzzy\nmsgid "Hello app"', 1)
open("po/pt_BR.po", "w", encoding="utf-8").write(p)
PY
out=$($I check 2>&1 || true); grep -q 'fuzzy' <<<"$out" || fail "check deveria falhar por fuzzy"
echo "I18N-TESTS ok"
