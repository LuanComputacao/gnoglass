#!/usr/bin/env python3
"""Cliente QMP mínimo. uso: qmp.py <socket> screendump <arquivo.ppm> | quit"""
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
r = call('screendump', filename=args[0]) if cmd == 'screendump' else call(cmd)
if 'error' in r:
    sys.exit(f"QMP: {r['error']['desc']}")
