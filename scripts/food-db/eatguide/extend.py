# -*- coding: utf-8 -*-
"""식사 가이드(src/data/eatGuide.json)를 넓힌다 — 브랜드 · 메뉴 수와 나머지 영양 성분. (2026-12-24)

  python3 -I -X utf8 scripts/food-db/eatguide/extend.py <CSV 폴더> <저장소 경로> [<브랜드 공식표 폴더>]

gen_brands.py 는 브랜드 공식 표(맥도날드 · 버거킹 …) 파일이 있어야 돌아서, 이미 만들어진 eatGuide.json 위에 덧붙인다.
규칙(이름 정리 · 종류 · 말이 안 되는 줄 거르기)은 gen_brands.py 의 것을 그대로 불러 쓴다.

하는 일
 1. 메뉴 수: 브랜드마다 120개로 자르던 것을 풀어, 식약처 표의 나머지 메뉴를 보탠다(이미 있는 줄 · 손본 줄은 그대로 둔다).
 2. 브랜드: 메뉴가 5개 이상이면 넣는다(전에는 12개). 자료가 틀려 뺀 브랜드(DROP · 피자 밀도 검사)는 그대로 뺀다.
 3. 성분: 줄마다 7번째 칸 [탄수화물, 지방, 당류, 포화지방, 나트륨, 어림] — 그 줄의 기준량(1회 제공 또는 100g) 값.
    당류 · 포화지방 · 나트륨은 식약처 표 값. 탄수화물 · 지방은 표에 있으면 그 값(어림 0), 없으면 열량에서 어림(어림 1 — nut_sidecar.Est).
    열량을 손본 줄(원자료와 3% 넘게 다름)에는 붙이지 않는다 — 어느 값이 맞는지 모른다.
 4. 셋째 인자 폴더의 <브랜드>.json(공식 홈페이지 표를 옮긴 것, 형식은 README)을 브랜드로 보탠다.
"""
import csv, io, json, os, re, sys, collections

SRC_DIR, REPO = sys.argv[1], sys.argv[2]
EXTRA = sys.argv[3] if len(sys.argv) > 3 else None
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import nut_sidecar as NS

FOOD_CSV = os.path.join(SRC_DIR, 'food_15100070.csv')
src = io.open(os.path.join(HERE, 'gen_brands.py'), encoding='utf-8').read()
cut = src.index('\ndef ', src.index('stats.append('))
src = src[:cut].replace('MIN_ITEMS = 12', 'MIN_ITEMS = 5').replace('CAP = 120', 'CAP = 100000')
assert 'MIN_ITEMS = 5' in src and 'CAP = 100000' in src
G = {'__name__': 'gen_brands_part'}
argv, sys.argv = sys.argv, ['gen_brands.py', FOOD_CSV, '/nonexistent', '/dev/null']
exec(compile(src, 'gen_brands.py', 'exec'), G)
sys.argv = argv
norm, clean_name, num, by_brand, mfds_items = G['norm'], G['clean_name'], G['num'], G['by_brand'], G['mfds_items']
# 5개 기준으로 풀면 다시 들어오는데 자료가 틀린 브랜드 — 피자파는집: 936kcal 인데 단백질 96g · 탄수화물 6g
BAD = {'피자파는집'}
regen = {p['n']: p for p in G['places'] if p['n'] not in BAD}

F = list(csv.DictReader(open(FOOD_CSV, encoding='utf-8-sig', newline='')))
P = list(csv.DictReader(open(os.path.join(SRC_DIR, 'processed_15100066.csv'), encoding='utf-8-sig', newline='')))
est = NS.Est(F + P)
del P
I = NS.IDX


def row_of(brand, name, kcal, g, per100):
    """이 줄을 만든 원자료 줄 — 이름이 같고 열량이 맞는 가장 최근 줄"""
    key = norm(name)
    for x in sorted(by_brand.get(brand, []), key=lambda x: x.get('데이터생성일자', ''), reverse=True):
        if norm(clean_name(x['식품명'])[0]) != key:
            continue
        k100 = num(x['에너지(kcal)'])
        if k100 is None:
            continue
        calc = k100 if per100 else k100 * g / 100
        if abs(calc - kcal) <= max(3, kcal * 0.03):
            return x, 1.0 if per100 else g / 100.0
    # 공식 표 브랜드: 중량 표기가 달라도 이름이 같고 그 줄 자신의 1회 제공 열량이 6% 안쪽이면 같은 메뉴로 본다(성분은 열량 비로 맞춘다)
    for x in by_brand.get(brand, []):
        if norm(clean_name(x['식품명'])[0]) != key:
            continue
        k100, (w, _ml) = num(x['에너지(kcal)']), G['weight'](x['식품중량'])
        if k100 is None or not w or w == 100 or k100 <= 0 or per100:
            continue
        own = k100 * w / 100
        if abs(own - kcal) <= kcal * 0.06:
            return x, kcal / k100
    return None, 0


def nut_of(x, f):
    """원자료 줄 → [탄, 지, 당, 포화, 나트륨, 어림] (이 줄의 기준량 값, f = 100g 값에 곱할 배수). 없는 칸은 None"""
    v = {k: NS.val(x, I[k]) for k in ('c', 'f', 'su', 'sf', 'na')}
    e = 0
    if v['c'] is None or v['f'] is None:
        k100, p100 = num(x['에너지(kcal)']), num(x['단백질(g)'])
        got = est.cf(k100, p100, v['su'], v['sf'], x.get('대표식품명', ''), x.get('식품대분류명', '')) if p100 is not None else None
        if got:
            v['c'], v['f'] = got; e = 1
        else:
            v['c'] = v['f'] = None
    if v['c'] is not None and v['su'] is not None and v['su'] > v['c']:
        v['su'] = v['c']
    if v['f'] is not None and v['sf'] is not None and v['sf'] > v['f']:
        v['sf'] = v['f']
    r = lambda a, d: None if a is None else (round(a * f, d) if d else int(round(a * f)))
    out = [r(v['c'], 1), r(v['f'], 1), r(v['su'], 1), r(v['sf'], 1), r(v['na'], 0), e]
    return None if all(a is None for a in out[:5]) else out


path = os.path.join(REPO, 'src', 'data', 'eatGuide.json')
raw = io.open(path, encoding='utf-8').read()
guide = json.loads(raw)
stat = collections.Counter()
have = {b['n'] for b in guide['brands']}


def with_nut(brand, it):
    it = list(it)
    flags = it[5] if len(it) > 5 else ''
    x, f = row_of(brand, it[0], it[1], it[3], 'h' in flags)
    if x is None:
        stat['성분 없음(원자료 줄 못 찾음 · 손본 줄)'] += 1
        return it[:6] if flags else it[:5]
    n = nut_of(x, f)
    if n is None:
        stat['성분 없음(값 없음)'] += 1
        return it[:6] if flags else it[:5]
    stat['성분 붙임'] += 1
    stat['그중 탄 · 지 어림'] += n[5]
    return it[:5] + [flags, n]


for b in guide['brands']:
    name = b['n']
    b['i'] = [with_nut(name, it) for it in b['i']]
    if b['s'] != 'm' or name not in regen:
        continue
    seen = {norm(it[0]) for it in b['i']}
    more = [it for it in regen[name]['i'] if norm(it[0]) not in seen]
    b['i'] += [with_nut(name, it) for it in more]
    stat['보탠 메뉴(자르던 것)'] += len(more)
new = []
for name, p in sorted(regen.items()):
    if name in have:
        continue
    new.append({'n': name, 'c': p['c'], 's': 'm', 'i': [with_nut(name, it) for it in p['i']]})
    stat['새 브랜드(식약처)'] += 1; stat['새 브랜드 메뉴'] += len(p['i'])
guide['brands'] += new

if EXTRA and os.path.isdir(EXTRA):
    for fn in sorted(os.listdir(EXTRA)):
        if not fn.endswith('.json'):
            continue
        o = json.load(io.open(os.path.join(EXTRA, fn), encoding='utf-8'))
        if o['n'] in {b['n'] for b in guide['brands']}:
            guide['brands'] = [b for b in guide['brands'] if b['n'] != o['n']]
        items = []
        for it in o['items']:
            nm, kcal, p, g, kind = it['n'], it['kcal'], it.get('p'), it.get('g') or 0, it.get('k', 'm')
            n = [it.get('c'), it.get('f'), it.get('su'), it.get('sf'), it.get('na'), 0]
            row = [nm, round(kcal), (round(p, 1) if p is not None else None), round(g), kind]
            if any(a is not None for a in n[:5]):
                row += ['', n]
            items.append(row)
        guide['brands'].append({'n': o['n'], 'c': o['c'], 's': 'o', 'r': o['read'], **({'u': o['url']} if o.get('url') else {}), 'i': items})
        stat['새 브랜드(공식 홈페이지 표)'] += 1; stat['새 브랜드 메뉴'] += len(items)

import time
guide['v'] = time.strftime('%Y-%m-%d')
out = json.dumps(guide, ensure_ascii=False, separators=(',', ':'))
io.open(path, 'w', encoding='utf-8').write(out + ('\n' if raw.endswith('\n') else ''))
print('브랜드', len(have), '→', len(guide['brands']), '| 메뉴', sum(len(b['i']) for b in guide['brands']), '| 파일', len(raw), '→', len(out))
for k, v in stat.items():
    print(' ', k, v)
print('새 브랜드:', ', '.join(f"{b['n']}({len(b['i'])})" for b in new))
