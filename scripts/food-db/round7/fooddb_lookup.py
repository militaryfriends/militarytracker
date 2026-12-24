# -*- coding: utf-8 -*-
"""foodDb.json.gz(서버 음식표) 읽기 도구. python -I -X utf8 fooddb_lookup.py <foodDb.json.gz> 이름1 이름2 ...
exk/exv(이름 그대로) 와 rep(대표값) 에서 이름을 찾아 보여 준다."""
import gzip, json, sys, base64, struct

def load(path):
    d = json.load(gzip.open(path, 'rt', encoding='utf-8'))
    keys = d['exk'].split('\n') if d['exk'] else []
    b = base64.b64decode(d['exv'])
    vals = struct.unpack('<%dH' % (len(b) // 2), b)
    ex = {}
    for i, k in enumerate(keys):
        kcal, p10, g, fl = vals[i*4:i*4+4]
        ex[k] = dict(kcal=kcal, p=p10/10, g=g, ml=fl == 1, dry=fl == 2)
    rep = {r[0]: r for r in d['rep']}
    return d, ex, rep

if __name__ == '__main__':
    d, ex, rep = load(sys.argv[1])
    for n in sys.argv[2:]:
        print(n, 'EX', ex.get(n), 'REP', rep.get(n))
