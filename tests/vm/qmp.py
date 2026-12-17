#!/usr/bin/env python3
"""Cliente QMP mínimo. uso: qmp.py <socket> screendump <arquivo.ppm> | keydown <qcode>... | keyup <qcode>... | quit"""
import json, socket, sys

sock_path, cmd, *args = sys.argv[1:]
s = socket.socket(socket.AF_UNIX)
s.settimeout(30)
s.connect(sock_path)
f = s.makefile('rw')
f.readline()  # saudação


def call(name, **kw):
    f.write(json.dumps({'execute': name, 'arguments': kw}) + '\n')
    f.flush()
    while True:
        r = json.loads(f.readline())
        if 'return' in r or 'error' in r:
            return r


call('qmp_capabilities')
if cmd == 'screendump':
    r = call('screendump', filename=args[0])
elif cmd in ('keydown', 'keyup'):  # teclas seguradas, p.ex. Alt+Tab real: keydown alt; keydown tab; keyup tab; ...; keyup alt
    r = call('input-send-event', events=[{'type': 'key', 'data': {'down': cmd == 'keydown', 'key': {'type': 'qcode', 'data': k}}} for k in args])
else:
    r = call(cmd)
if 'error' in r:
    sys.exit(f"QMP: {r['error']['desc']}")
