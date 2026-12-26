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
 4. 셋째 인자 폴더의 <브랜드>.json(공식 홈페이지 표를 옮긴 것, 형식은 README)을 브랜드에 얹는다 — 이름이 같은 줄은 공식 값으로,
    없는 줄은 보태고, 표에 없는 기존 줄은 둔다. 공식 표에 탄수화물 · 지방이 없으면 같은 종류 비율로 어림한다(어림 1).
    pack/<브랜드>.json 은 편의점 · 닭가슴살처럼 포장해 파는 식품 — 식약처 가공식품 표의 표시값(pack_1225.py 가 만든다). 분류 pack, s = 'm'.
 5. estimate/<브랜드>.json — 공개하지 않는 값의 추정. mode kcal 은 열량만 공개한 브랜드(est_similar.py, 어림 2), mode menu 는 아무것도
    공개하지 않은 브랜드(est_menu.py, 어림 3 · 브랜드 s = 'e'). 공개된 값이 있는 브랜드에는 mode menu 를 쓰지 못한다.
 6. 무기질 · 비타민: 브랜드 줄에는 종류 번호(8번째 칸), 식당 메뉴 · 재료에는 20가지 성분을 붙인다(micro.py). 재료 이름을 바꾸면
    staple_nut.js 를 먼저 다시 돌린다.
"""
import csv, io, json, os, re, sys, collections

SRC_DIR, REPO = sys.argv[1], sys.argv[2]
EXTRA = sys.argv[3] if len(sys.argv) > 3 else None
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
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

# ─── 브랜드 공식 홈페이지 표(official/<브랜드>.json) ──────────────────────────
# 표에 탄수화물 · 지방이 없는 브랜드가 많다(의무 표시가 열량 · 당류 · 단백질 · 포화지방 · 나트륨 다섯 가지라서).
# 그때는 같은 종류 음식의 비율로 어림한다(어림 1). 어림이 종류의 보통 범위를 벗어나면 그 안으로 당긴다.
REP_OF = {  # 대표식품명 → 식품대분류명 (식약처 표의 낱말)
    '햄버거': '빵 및 과자류', '샌드위치': '빵 및 과자류', '토스트': '빵 및 과자류', '샐러드': '생채·무침류', '닭튀김': '튀김류',
    '감자튀김': '튀김류', '치즈볼': '튀김류', '치즈스틱': '튀김류', '스프': '죽 및 스프류', '아이스크림': '유제품류 및 빙과류',
    '커피': '음료 및 차류', '라떼': '음료 및 차류', '떡볶이': '볶음류', '탄산음료': '음료 및 차류', '에이드': '음료 및 차류', '과ㆍ채주스': '음료 및 차류',
}
NAME_REP = [(r'아메리카노|드립|에스프레소|콜드 ?브루|커피', '커피'), (r'라떼|라테|카푸치노|마키아또|플랫 ?화이트|모카', '라떼'),
            (r'콜라|코크|사이다|스프라이트|환타|제로|탄산|닥터페퍼|소다', '탄산음료'), (r'에이드|칠러', '에이드'), (r'주스|쥬스', '과ㆍ채주스'),
            (r'스프|수프|스튜', '스프'), (r'샐러드|코울슬로|콘샐러드', '샐러드'), (r'아이스크림|선데|맥플러리|쉐이크|셰이크|소프트콘|샤베트', '아이스크림'),
            (r'치즈볼|모짜볼', '치즈볼'), (r'치즈스틱', '치즈스틱'), (r'프라이|후라이|감자|포테이토|너겟|텐더|윙|봉|어니언링|해쉬|콜팝|튀김', '감자튀김')]


def rep_of(name, kind, brand_rep):
    """이 줄을 어느 종류의 비율로 어림할지 — (대표식품명, 식품대분류명)"""
    if kind in ('m', 'e'):
        for pat, rep in NAME_REP[5:7]:
            if re.search(pat, name):
                return rep, REP_OF[rep]
        return brand_rep, REP_OF.get(brand_rep, '')
    for pat, rep in NAME_REP:
        if re.search(pat, name):
            return rep, REP_OF[rep]
    if kind == 'd':
        return '', '음료 및 차류'
    if kind == 's':
        return '', '튀김류'
    if kind == 't':
        return '', '빵 및 과자류'
    return '', ''  # 소스 · 토핑 — 어림하지 않는다


def cf_official(kcal, p, su, sf, rep, cat):
    """공식 표 줄의 탄수화물 · 지방 어림 — nut_sidecar.Est.cf 에, 종류 중앙값의 0.6 ~ 1.5배 밖으로 나가지 않게 테를 둔다"""
    got = est.cf(kcal, p, su, sf, rep, cat) if (p is not None and (rep or cat)) else None
    if not got:
        return None
    c, f = got
    e = max(0.0, kcal - 4 * p)
    share = est.fs.get(rep)
    if share is None:
        share = est.fs_cat.get(cat)
    if share is not None and e > 0 and share >= 0.15:
        lo, hi = share * 0.6 * e / 9, min(0.95, share * 1.5) * e / 9
        f2 = min(max(f, lo), hi)
        if sf is not None:
            f2 = max(f2, sf)
        f2 = min(f2, e / 9)
        if abs(f2 - f) > 0.05:
            f = f2
            c = (e - 9 * f) / 4
            if su is not None and c < su:
                c = min(su, e / 4); f = max(0.0, (e - 4 * c) / 9)
    return c, f


def kind_guess(name):
    for pat, k in ((r'소스|머스타드|케첩|드레싱|시럽|시즈닝', 'a'), (r'추가|슬라이스|베이컨|할라피뇨|패티', 'x'),
                   (r'콜라|제로|사이다|스프라이트|캔|아메리카노|커피|주스|워터|우유|에이드', 'd'), (r'선데|아이스크림|콘$', 't'),
                   (r'샐러드|프라이|너겟|어니언링|모짜볼|치즈볼|바삭킹|텐더|해쉬', 's')):
        if re.search(pat, name):
            return k
    return 'm'


def official_nut(x, kind, old, old_kcal, brand_rep):
    c, f, su, sf, na = (x.get(k) for k in ('c', 'f', 'su', 'sf', 'na'))
    kcal, p, e = x['kcal'], x.get('p'), 1 if x.get('cfe') else 0  # cfe: 탄 · 지를 파일에서 어림해 적은 줄(같은 브랜드의 비슷한 메뉴로)
    if kcal == 0 and (c is None or f is None):
        c = f = 0.0  # 열량이 0 이면 어림할 것이 없다
    if c is None or f is None:
        if old and old[5] == 0 and old[0] is not None and old[1] is not None and abs(old_kcal - kcal) <= max(3, kcal * 0.03):
            c, f = old[0], old[1]  # 식약처 표에 같은 메뉴의 실제 값이 있으면 그것을 쓴다
            stat['공식 줄 — 탄 · 지는 식약처 값'] += 1
        else:
            got = cf_official(kcal, p, su, sf, *rep_of(x['n'], kind, x.get('rep') or brand_rep)) if p is not None else None
            if got:
                (c, f), e = got, 1
                stat['공식 줄 — 탄 · 지 어림'] += 1
            else:
                c = f = None
    if c is not None and su is not None and su > c:
        su = c
    if f is not None and sf is not None and sf > f:
        sf = f
    r = lambda a, d: None if a is None else (round(a, d) if d else int(round(a)))
    out = [r(c, 1), r(f, 1), r(su, 1), r(sf, 1), r(na, 0), e]
    return None if all(a is None for a in out[:5]) else out


def merge_official(b, o):
    """공식 표를 브랜드에 얹는다 — 이름이 같은 줄은 공식 값으로 바꾸고, 없는 줄은 보탠다. 표에 없는 기존 줄은 그대로 둔다."""
    rep = o.get('rep', '')
    if b['s'] == 'm':  # 식약처 표 브랜드에 공식 표를 얹는 경우 — 원래 줄에는 식약처 표시(g)
        for it in b['i']:
            if len(it) == 5:
                it.append('g')
            elif 'g' not in it[5]:
                it[5] += 'g'
        b['s'] = 'o'
    b['r'] = o['read']
    if o.get('url'):
        b['u'] = o['url']
    if o.get('drop'):  # 전에 넣었다가 공식 표에서 다른 이름으로 확인된 줄 — 두 줄로 보이지 않게 뺀다
        gone = {norm(n) for n in o['drop']}
        stat['공식 파일이 빼라고 한 줄'] += sum(1 for it in b['i'] if norm(it[0]) in gone)
        b['i'] = [it for it in b['i'] if norm(it[0]) not in gone]
    bare = lambda k: re.sub(r'^nbb|버거$', '', k)  # '더블빅맥 버거' = '더블 빅맥', 'NBB 어메이징 더블 업' = '어메이징 더블 업'
    hit = set()
    idx, idx2 = {}, {}
    for it in b['i']:
        idx.setdefault(norm(it[0]), it); idx2.setdefault(bare(norm(it[0])), it)
    for x in o['items']:
        k = norm(x['n'])
        it = idx.get(k) or (idx2.get(bare(k)) if o.get('loose') else None)
        kcal, p, g = x['kcal'], x.get('p'), x.get('g') or 0
        if it is not None and kcal == 0 and it[1] > 20:
            stat['공식 값이 0 이라 그대로 둔 줄'] += 1
            continue
        if it is None and kcal == 0 and not g:
            stat['공식 값이 0 이라 넣지 않은 줄'] += 1
            continue
        if it is not None:
            hit.add(id(it))
        if it is None:
            kind = kind_guess(x['n']) if x.get('k', '?') == '?' else x['k']
            n = official_nut(x, kind, None, 0, rep)
            flags = ('h' if x.get('per100') else '') + ('w' if x.get('whole') else '') + ('l' if x.get('ml') else '')
            row = [x['n'], round(kcal), (round(p, 1) if p is not None else None), round(g), kind]
            if n:
                row += [flags, n]
            elif flags:
                row.append(flags)
            b['i'].append(row); idx[k] = row; idx2.setdefault(bare(k), row); hit.add(id(row))
            stat['공식 표에서 보탠 메뉴'] += 1
            continue
        old = it[6] if len(it) > 6 else None
        if abs(it[1] - kcal) > max(3, it[1] * 0.03):
            stat['공식 값으로 열량이 바뀐 줄'] += 1
        n = official_nut(x, it[4], old, it[1], rep)
        flags = (it[5] if len(it) > 5 else '').replace('g', '')
        if not x.get('per100') and g:
            flags = flags.replace('h', '')
        if x.get('ml') and 'l' not in flags:
            flags += 'l'
        if x.get('whole') and 'w' not in flags:
            flags += 'w'
        it[1] = round(kcal)
        if p is not None:
            it[2] = round(p, 1)
        if g:
            it[3] = round(g)
        del it[5:]
        if n:
            it += [flags, n]
        elif flags:
            it.append(flags)
        stat['공식 값을 얹은 줄'] += 1
    # 식약처 줄(g) 가운데 공식 표의 메뉴와 이름만 조금 다른 같은 메뉴는 뺀다 — 같은 메뉴가 두 줄로 보이지 않게
    names = {bare(norm(x['n'])) for x in o['items']}
    keep = [it for it in b['i'] if id(it) in hit or not (len(it) > 5 and 'g' in it[5] and bare(norm(it[0])) in names)]
    stat['공식 표와 겹쳐 뺀 식약처 줄'] += len(b['i']) - len(keep)
    b['i'] = keep


if EXTRA and os.path.isdir(EXTRA):
    for fn in sorted(os.listdir(EXTRA)):
        if not fn.endswith('.json'):
            continue
        o = json.load(io.open(os.path.join(EXTRA, fn), encoding='utf-8'))
        cur = next((b for b in guide['brands'] if b['n'] == o['n']), None)
        if cur is None:
            cur = {'n': o['n'], 'c': o['c'], 's': 'o', 'r': o['read'], 'i': []}
            guide['brands'].append(cur)
            stat['새 브랜드(공식 홈페이지 표)'] += 1
        merge_official(cur, o)

# ─── 포장 식품(편의점 도시락 · 닭가슴살 …): 식약처 가공식품 표에 실린 포장 표시값(pack/<브랜드>.json · pack_1225.py) ──────
# 분류는 pack, 값의 근거가 식약처 표라 s = 'm'. 파일이 언제나 전체 목록이라 전에 넣은 줄은 통째로 갈아 넣는다
PACK_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack')
if os.path.isdir(PACK_DIR):
    for fn in sorted(os.listdir(PACK_DIR)):
        if not fn.endswith('.json'):
            continue
        o = json.load(io.open(os.path.join(PACK_DIR, fn), encoding='utf-8'))
        cur = next((b for b in guide['brands'] if b['n'] == o['n']), None)
        if cur is None:
            cur = {}
            guide['brands'].append(cur)
        cur.clear()
        cur.update({'n': o['n'], 'c': 'pack', 's': 'o', 'r': o['read'], 'i': []})
        merge_official(cur, o)
        cur['s'] = 'm'
        cur.pop('u', None)
        stat['포장 식품 브랜드'] += 1; stat['포장 식품 메뉴'] += len(cur['i'])

# ─── 영양성분을 공개하지 않는 브랜드: 비슷한 상품의 비율로 추정(estimate/<브랜드>.json · est_similar.py) ───────────
# 열량이 공식 값인 브랜드(mode kcal)에서, 단백질이 없는 줄에 추정 단백질과 성분을 붙인다 — 성분 묶음 [탄, 지, 당, 포화, 나트륨, 2, 추정 단백질].
# 여섯째 값 2 = 다섯 성분 모두 추정. 단백질 칸(셋째)은 비워 둔다 — 추천 계산은 공식 값만 쓴다.
EST_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'estimate')
PROC_CSV = os.path.join(SRC_DIR, 'processed_15100066.csv')
if os.path.isdir(EST_DIR) and os.path.exists(PROC_CSV):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import est_similar
    pool = None
    for fn in sorted(os.listdir(EST_DIR)):
        if not fn.endswith('.json') or fn == 'refs.json':
            continue
        cfg = json.load(io.open(os.path.join(EST_DIR, fn), encoding='utf-8'))
        b = next((x for x in guide['brands'] if x['n'] == cfg['n']), None)
        if b is None or cfg.get('mode') != 'kcal':
            continue
        pool = pool or est_similar.Pool(PROC_CSV)
        r1 = lambda a, d=1: None if a is None else (round(a, d) if d else int(round(a)))
        for it in b['i']:
            if it[2] is not None or it[1] <= 0:
                continue  # 공식 단백질이 있는 줄 · 0kcal 줄은 그대로
            flags = it[5] if len(it) > 5 else ''
            del it[5:]
            pl = est_similar.plan(cfg, it[0], it[4])
            e = pool.estimate(it[1], *pl) if pl else None
            if not e:
                if flags:
                    it.append(flags)
                stat['추정하지 않은 줄(소스 · 맞는 상품 없음)'] += 1
                continue
            it += [flags, [r1(e['c']), r1(e['f']), r1(e['su']), r1(e['sf']), r1(e['na'], 0), 2, r1(e['p'])]]
            stat['비슷한 상품 비율로 추정한 줄'] += 1

# mode menu: 열량까지 공개하지 않는 브랜드 — 메뉴 이름만 공식 메뉴판에서, 값은 전부 추정(est_menu.py). s = 'e'
if os.path.isdir(EST_DIR) and os.path.exists(PROC_CSV):
    import est_menu
    refs = None
    for fn in sorted(os.listdir(EST_DIR)):
        if not fn.endswith('.json') or fn == 'refs.json':
            continue
        cfg = json.load(io.open(os.path.join(EST_DIR, fn), encoding='utf-8'))
        if cfg.get('mode') != 'menu':
            continue
        refs = refs or est_menu.Refs(FOOD_CSV, PROC_CSV, os.path.join(EST_DIR, 'refs.json'))
        b = next((x for x in guide['brands'] if x['n'] == cfg['n']), None)
        if b is None:
            b = {'n': cfg['n']}
            guide['brands'].append(b)
        elif b['s'] != 'e':
            raise SystemExit(f"{cfg['n']}: 공개된 값이 있는 브랜드를 추정으로 덮으려 했다")
        b.clear()
        b.update({'n': cfg['n'], 'c': cfg['c'], 's': 'e', 'r': cfg['read'], 'i': est_menu.rows(cfg, refs)})
        stat['열량까지 추정한 브랜드'] += 1; stat['열량까지 추정한 메뉴'] += len(b['i'])

# ─── 무기질 · 비타민(12/25 · micro.py) ───────────────────────────────────────
import micro
micro.attach(guide, F, SRC_DIR, by_brand, norm, clean_name, stat)

import time
guide['v'] = time.strftime('%Y-%m-%d')
out = json.dumps(guide, ensure_ascii=False, separators=(',', ':'))
io.open(path, 'w', encoding='utf-8').write(out + ('\n' if raw.endswith('\n') else ''))
print('브랜드', len(have), '→', len(guide['brands']), '| 메뉴', sum(len(b['i']) for b in guide['brands']), '| 파일', len(raw), '→', len(out))
for k, v in stat.items():
    print(' ', k, v)
print('새 브랜드:', ', '.join(f"{b['n']}({len(b['i'])})" for b in new))
