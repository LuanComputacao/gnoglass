#!/usr/bin/env python3
"""Roda na VM: conta os JS ERROR do gnome-shell em execução (PID atual) cuja mensagem inteira (a pilha vem
na mesma entrada do journal) cita glass-theme. Imprime "total=N glass=M", as entradas de glass-theme e sai
com 1 se M > 0. Sem janela de linhas: não há falso positivo (erro alheio) nem falso negativo (pilha longa)."""
import json, subprocess, sys

pid = subprocess.run(['pgrep', '-u', 'glass', '-x', 'gnome-shell'], capture_output=True, text=True).stdout.split()
if len(pid) != 1:
    sys.exit(f'esperava 1 gnome-shell, achei {pid}')
out = subprocess.run(['sudo', 'journalctl', '-b', '-o', 'json', '--no-pager', f'_PID={pid[0]}'], capture_output=True, text=True).stdout
total = glass = 0
for line in out.splitlines():
    msg = json.loads(line).get('MESSAGE', '')
    if isinstance(msg, list):  # journald manda bytes quando a mensagem não é UTF-8 puro
        msg = bytes(msg).decode('utf-8', 'replace')
    if 'JS ERROR' not in msg:
        continue
    total += 1
    if 'glass-theme' in msg:
        glass += 1
        print(msg)
print(f'total={total} glass={glass} (gnome-shell pid {pid[0]})')
sys.exit(1 if glass else 0)
