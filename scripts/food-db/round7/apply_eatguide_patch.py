# round7/patch.json 의 eatGuide.json 줄(맘스터치 1 · KFC 4 · 블루샥 2줄 빼기)을 앱 표에 적용한다.
# python -I -X utf8 apply_eatguide_patch.py <eatGuide.json 경로> [--write]
import io, json, sys
path = sys.argv[1]; write = '--write' in sys.argv
raw = io.open(path, encoding='utf-8', newline='').read()
d = json.loads(raw)
brands = {b['n']: b for b in d['brands']}
def find(bn, name):
    hits = [i for i, it in enumerate(brands[bn]['i']) if (it[0] if isinstance(it, list) else it.get('n')) == name]
    assert len(hits) == 1, (bn, name, len(hits)); return hits[0]
print('보기:', brands['KFC']['i'][0], '|', d.get('v'))
EDITS = [  # (브랜드, 메뉴, {칸: (지금, 새)}) — 칸 순서는 아래 FIELDS 로 확인
 ('맘스터치', '햄치즈휠렛 버거', {'kcal': (674, 617), 'p': (47, 36), 'g': (321, 276)}),
 ('KFC', '치즈징거통다리', {'kcal': (740, 700), 'p': (30, 26)}),
 ('KFC', '클래식징거통다리', {'kcal': (634, 606), 'p': (26, 24)}),
 ('KFC', '트위스터', {'kcal': (370, 360), 'g': (183, 175)}),
 ('KFC', '징거BLT버거', {'p': (37, 39), 'g': (283, 281)}),
]
DROPS = [('블루샥', '피치 보이 아이스(ICED)'), ('블루샥', '피치 보이 핫(HOT)')]
changed = 0
for bn, name, ch in EDITS:
    it = brands[bn]['i'][find(bn, name)]
    for field, (old, new) in ch.items():
        if isinstance(it, list):
            idx = [k for k, v in enumerate(it) if v == old and k > 0]
            assert len(idx) == 1, (bn, name, field, old, it)
            it[idx[0]] = new
        else:
            assert it[field] == old, (bn, name, field, it); it[field] = new
        changed += 1
    print(' ', bn, name, '→', it)
for bn, name in DROPS:
    k = find(bn, name); print('  빼기', bn, brands[bn]['i'][k]); del brands[bn]['i'][k]; changed += 1
print('바뀐 칸 · 줄:', changed, '| 메뉴 수:', sum(len(b['i']) for b in d['brands']))
if write:
    # 원래 파일의 모양(구분자 · 끝 줄바꿈)을 따른다
    compact = ', ' not in raw[:2000] and '": ' not in raw[:2000]
    out = json.dumps(d, ensure_ascii=False, separators=(',', ':') if compact else None)
    if raw.endswith('\n'): out += '\n'
    io.open(path, 'w', encoding='utf-8', newline='').write(out)
    print('썼다', len(raw), '→', len(out), '글자')
