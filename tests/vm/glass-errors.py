#!/usr/bin/env python3
"""Roda na VM: conta os JS ERROR do gnome-shell em execução (PID atual) cuja mensagem inteira (a pilha vem
na mesma entrada do journal) cita glass-theme. Imprime "total=N glass=M", as entradas de glass-theme e sai
com 1 se M > 0. Sem janela de linhas: não há falso positivo (erro alheio) nem falso negativo (pilha longa).
`--selftest` confere a contagem com entradas sintéticas (um erro de glass-theme e um alheio), sem VM nem journal."""
import json, subprocess, sys


def scan(lines):
    """Entradas do journal em JSON (uma por linha) -> (total de JS ERROR, mensagens que citam glass-theme)."""
    total, glass = 0, []
    for line in lines:
        msg = json.loads(line).get('MESSAGE', '')
        if isinstance(msg, list):  # journald manda bytes quando a mensagem não é UTF-8 puro
            msg = bytes(msg).decode('utf-8', 'replace')
        if 'JS ERROR' not in msg:
            continue
        total += 1
        if 'glass-theme' in msg:
            glass.append(msg)
    return total, glass


def selftest():
    entry = lambda m: json.dumps({'MESSAGE': m})
    lines = [
        entry('JS ERROR: TypeError: x is undefined\n_enable@file:///home/u/.local/share/gnome-shell/extensions/glass-theme@luancomputacao/extension.js:90:9'),
        entry('JS ERROR: TypeError: this._app.appInfo is null\n_init@resource:///org/gnome/shell/ui/dash.js:1:1'),
        entry('JS WARNING: glass-theme só avisa'),
        json.dumps({'MESSAGE': list('JS ERROR: bytes de glass-theme'.encode())}),
        entry('mensagem qualquer'),
    ]
    total, glass = scan(lines)
    assert (total, len(glass)) == (3, 2), (total, glass)
    assert scan(lines[1:2]) == (1, []), 'erro alheio não pode contar'
    print('glass-errors selftest ok')


if '--selftest' in sys.argv:
    selftest()
    sys.exit(0)

pid = subprocess.run(['pgrep', '-u', 'glass', '-x', 'gnome-shell'], capture_output=True, text=True).stdout.split()
if len(pid) != 1:
    sys.exit(f'esperava 1 gnome-shell, achei {pid}')
out = subprocess.run(['sudo', 'journalctl', '-b', '-o', 'json', '--no-pager', f'_PID={pid[0]}'], capture_output=True, text=True).stdout
total, glass = scan(out.splitlines())
for msg in glass:
    print(msg)
print(f'total={total} glass={len(glass)} (gnome-shell pid {pid[0]})')
sys.exit(1 if glass else 0)
