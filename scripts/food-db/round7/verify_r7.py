# -*- coding: utf-8 -*-
"""round7 식사 가이드(eatGuide.json) 표본 재검증 + 전수 상식 범위 검사.

python -I -X utf8 verify_r7.py <eatGuide.json> <food_15100070.csv> <brand_official 폴더> <out 폴더>

1) 표본: 브랜드마다 무작위(시드 20261221) — 식약처 브랜드 3개 · 공식표 브랜드 8개 → 원본 줄과 대조
   식약처 줄: 업체명(+별칭) · 정규화 이름 같은 줄 중 데이터생성일자 최신 줄, kcal = 100g당 × 식품중량/100
2) 전수 상식 검사(브랜드 · 식당 메뉴): 열량 밀도, 4·4·9 식(원본 줄 지방 · 탄수화물이 있을 때), 크기 순서, 0 · 빈 값, 이름 중복,
   단백질 열량 > 전체 열량. 걸린 줄마다 원본 줄 값과 같으면 '원본부터', 다르면 '옮김 차이'
값은 읽기만 한다. 결과: verify_out.json, sample.tsv, sanity.tsv
"""
import csv, json, os, random, re, sys, unicodedata, collections

EG, CSV, OFF, OUT = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
eg = json.load(open(EG, encoding='utf-8'))


def norm(s):
    return re.sub(r'[^0-9a-z가-힣]', '', unicodedata.normalize('NFKC', s or '').lower())


def num(s):
    try:
        return float(str(s).replace(',', '').strip())
    except Exception:
        return None


def weight(s):
    m = re.match(r'^\s*([0-9.]+)\s*(g|ml)\s*$', s or '', re.I)
    return (float(m.group(1)), m.group(2).lower() == 'ml') if m else (None, False)


ALIAS = {'매머드 익스프레스': '매머드익스프레스', '던킨도너츠': '던킨', '제너시스 BBQ': '비비큐', '반올림피자샵': '반올림피자',
         '요거트아이스크림의 정석': '요거트아이스크림의정석'}
rows = list(csv.DictReader(open(CSV, encoding='utf-8-sig', newline='')))
idx = collections.defaultdict(list)  # (brand, norm name) → rows
gen_idx = collections.defaultdict(list)  # norm(식품명) → rows (식당 메뉴)
for x in rows:
    b = (x['업체명'] or '').strip()
    gen_idx[norm(x['식품명'])].append(x)
    if not b or b == '해당없음':
        continue
    parts = [p.strip() for p in x['식품명'].split('_') if p.strip() and p.strip() != '간편조리세트']
    name = ' '.join(parts[1:]) if len(parts) >= 2 else parts[0]
    idx[(ALIAS.get(b, b), norm(name))].append(x)


def src_row(brand, name):
    rs = idx.get((brand, norm(name)))
    if not rs:
        return None
    return sorted(rs, key=lambda x: x.get('데이터생성일자', ''), reverse=True)[0]


def expect(x):
    k, p = num(x['에너지(kcal)']), num(x['단백질(g)'])
    w, ml = weight(x['식품중량'])
    if w is None or w == 100:
        return k, p, 100.0, x
    return k * w / 100, (p * w / 100 if p is not None else None), w, x


# 공식표: 이름 → 항목들
def walk(o, acc):
    if isinstance(o, dict):
        if 'name' in o and 'kcal' in o:
            acc.append(o)
        for v in o.values():
            walk(v, acc)
    elif isinstance(o, list):
        for v in o:
            walk(v, acc)


OFFNAME = {'서브웨이': 'subway', '맥도날드': 'mcdonalds', '버거킹': 'burgerking', '샐러디': 'salady', '한솥도시락': 'hansot'}
off = {}
for bn, fn in OFFNAME.items():
    acc = []
    walk(json.load(open(os.path.join(OFF, fn + '.json'), encoding='utf-8')), acc)
    d = collections.defaultdict(list)
    for o in acc:
        d[norm(o['name'])].append(o)
    off[bn] = d

items_all = []  # (brand, s, cat, item)
for b in eg['brands']:
    for it in b['i']:
        items_all.append((b['n'], b['s'], b['c'], it))

# ── 1) 표본 ──
rnd = random.Random(20261221)
sample = []
for b in eg['brands']:
    k = 8 if b['s'] == 'o' else 3
    for it in rnd.sample(b['i'], min(k, len(b['i']))):
        sample.append((b, it))
srows = []
cnt = collections.Counter()
for b, it in sample:
    name, kcal, p, g, kind = it[:5]
    flags = it[5] if len(it) > 5 else ''
    status, ek, ep, eg_, src = '', None, None, None, ''
    if b['s'] == 'm' or 'g' in flags:
        x = src_row(b['n'], name)
        if x is None:
            status = '원본 못 찾음'
        else:
            ek, ep, eg_, xr = expect(x)
            src = f"{x['식품코드']} {x['식품명']} {x['영양성분함량기준량']} {x['에너지(kcal)']}kcal p{x['단백질(g)']} {x['식품중량']} {x['데이터생성일자']}"
            ok = abs(ek - kcal) <= 1 and (ep is None and p is None or (ep is not None and p is not None and abs(ep - p) <= 0.15)) and abs(eg_ - g) <= 0.5
            status = '일치' if ok else '불일치'
    else:
        cands = off[b['n']].get(norm(name), [])
        if not cands:
            status = '원본 못 찾음'
        else:
            hit = [o for o in cands if o.get('kcal') is not None and abs(o['kcal'] - kcal) <= 1]
            o = hit[0] if hit else cands[0]
            ek, ep, eg_ = o.get('kcal'), o.get('protein'), o.get('g')
            src = f"{OFFNAME[b['n']]}.json {o['name']} {o.get('url', '')}"
            ok = bool(hit) and (ep is None and p is None or (ep is not None and p is not None and abs(ep - p) <= 0.15))
            status = '일치' if ok else '불일치'
    cnt[status] += 1
    srows.append([b['n'], b['s'], name, kcal, p, g, kind, flags, status, '' if ek is None else round(ek, 1), '' if ep is None else round(ep, 2), '' if eg_ is None else eg_, src])
with open(os.path.join(OUT, 'sample.tsv'), 'w', encoding='utf-8', newline='') as f:
    f.write('\t'.join(['브랜드', 's', '이름', 'kcal', '단백질', 'g', '종류', '깃발', '판정', '원본kcal', '원본단백질', '원본g', '원본']) + '\n')
    for r in srows:
        f.write('\t'.join(map(str, r)) + '\n')

# ── 2) 전수 상식 검사 ──
ALCO = re.compile(r'맥주|소주|막걸리|와인|하이볼|사케|위스키|칵테일|생맥|하이네켄|칭따오|카스|테라|켈리|酒')
SUGALC = re.compile(r'제로|zero|슈가프리|무설탕|에리스리톨|알룰로스|스테비아', re.I)
NOCAL = re.compile(r'제로|zero|아메리카노|에스프레소|물|생수|탄산수|티백|녹차|홍차|보리차|루이보스|캐모마일|페퍼민트|얼그레이|콜드브루(?!.*(라떼|라테))|롱블랙|우롱|자스민|허브티', re.I)
SIZE_RANK = [(re.compile(r'\((S|숏|스몰|small|tall|톨|R|레귤러|regular|M|미디엄|medium|grande|그란데|L|라지|large|venti|벤티|XL|EX|엑스트라|V|빅|점보|J|초대용량)\)$|\s(S|R|M|L|XL)$', re.I), None)]
RANK = {'s': 1, '숏': 1, '스몰': 1, 'small': 1, 'tall': 2, '톨': 2, 'r': 2, '레귤러': 2, 'regular': 2, 'm': 3, '미디엄': 3, 'medium': 3,
        'grande': 3, '그란데': 3, 'l': 4, '라지': 4, 'large': 4, 'venti': 5, '벤티': 5, 'v': 5, 'xl': 5, 'ex': 5, '엑스트라': 5, '빅': 5,
        '점보': 6, 'j': 6, '초대용량': 6}
SZ = re.compile(r'\s*\(([^)]*)\)\s*$|\s+(S|R|M|L|XL)$', re.I)

flags_out = []


def src_for(bn, s, name, flags):
    if s == 'm' or 'g' in flags:
        x = src_row(bn, name)
        return x
    return None


def add(check, bn, s, it, why, x=None, off_o=None):
    name, kcal, p, g = it[:4]
    flags = it[5] if len(it) > 5 else ''
    origin, srcs = '', ''
    if x is not None:
        ek, ep, eg_, _ = expect(x)
        same = abs(ek - kcal) <= 1 and abs(eg_ - g) <= 0.5
        origin = '원본부터' if same else '옮김 차이'
        srcs = f"{x['식품코드']} {x['식품명']} 기준 {x['영양성분함량기준량']} {x['에너지(kcal)']}kcal 단 {x['단백질(g)']} 지 {x['지방(g)']} 탄 {x['탄수화물(g)']} 중량 {x['식품중량']} ({x['데이터생성일자']})"
    elif off_o is not None:
        origin = '원본부터' if off_o.get('kcal') is not None and abs(off_o['kcal'] - kcal) <= 1 else '옮김 차이'
        srcs = f"{off_o.get('name')} kcal {off_o.get('kcal')} 단 {off_o.get('protein')} 탄 {off_o.get('carb')} 지 {off_o.get('fat')} g {off_o.get('g')}"
    else:
        origin = '원본 못 찾음' if s == 'm' else '공식표'
    flags_out.append([check, bn, s, name, kcal, p, g, it[4], flags, why, origin, srcs])


for bn, s, cat, it in items_all:
    name, kcal, p, g, kind = it[:5]
    flags = it[5] if len(it) > 5 else ''
    x = src_for(bn, s, name, flags)
    oo = None
    if x is None and s == 'o':
        c = off[bn].get(norm(name), [])
        oo = next((o for o in c if o.get('kcal') is not None and abs(o['kcal'] - kcal) <= 1), c[0] if c else None)
    is_drink = 'l' in flags or kind == 'd'
    # 0 · 빈 값
    if kcal == 0 and not NOCAL.search(name) and not SUGALC.search(name):
        add('0kcal', bn, s, it, '열량 0 인데 이름이 제로 · 물 · 차 아님', x, oo)
    if p is not None and kcal > 0 and p * 4 > kcal * 1.1 + 4:
        add('단백질>열량', bn, s, it, f'단백질 열량 {p * 4:.0f} > 전체 {kcal}', x, oo)
    if g and 'h' not in flags:
        dens = kcal / g
        if is_drink and dens > 1.0 and not ALCO.search(name):
            add('음료밀도', bn, s, it, f'음료 100ml당 {dens * 100:.0f}kcal (>100)', x, oo)
        if not is_drink and dens > 6.0:
            add('밀도높음', bn, s, it, f'{dens:.2f}kcal/g (>6, 지방 9 근처)', x, oo)
        if kind == 'm' and not is_drink and dens < 0.4 and kcal > 0:
            add('밀도낮음', bn, s, it, f'메인인데 {dens:.2f}kcal/g (<0.4)', x, oo)
    if 'h' in flags and kcal > 600:
        add('100g값높음', bn, s, it, f'100g당 {kcal}kcal', x, oo)
    # 4·4·9 (원본 줄에 지방 · 탄수화물이 있을 때 — 100g당 값으로)
    if x is not None:
        k, pp, ff, cc = num(x['에너지(kcal)']), num(x['단백질(g)']), num(x['지방(g)']), num(x['탄수화물(g)'])
        if None not in (k, pp, ff, cc) and k >= 40 and not ALCO.search(name) and not SUGALC.search(name):
            at = 4 * pp + 4 * cc + 9 * ff
            if abs(at - k) > 0.25 * k:
                add('4·4·9', bn, s, it, f'원본 100g당 {k:.0f}kcal vs 4P+4C+9F {at:.0f} ({(at / k - 1) * 100:+.0f}%)', x, oo)
    elif oo is not None and oo.get('carb') is not None and oo.get('fat') is not None and oo.get('protein') is not None and (oo.get('kcal') or 0) >= 40:
        at = 4 * oo['protein'] + 4 * oo['carb'] + 9 * oo['fat']
        if abs(at - oo['kcal']) > 0.25 * oo['kcal'] and not SUGALC.search(name):
            add('4·4·9', bn, s, it, f"공식 {oo['kcal']}kcal vs 4P+4C+9F {at:.0f}", x, oo)

# 식당 메뉴(dishes)
for it in eg['dishes']:
    name, kcal, p, g, k = it[:5]
    if g and kcal / g > 6:
        add('밀도높음', '(식당)', 'd', it, f'{kcal / g:.2f}kcal/g')
    if kcal == 0:
        add('0kcal', '(식당)', 'd', it, '열량 0')
    if p is not None and p * 4 > kcal * 1.1 + 4:
        add('단백질>열량', '(식당)', 'd', it, '')

# 크기 순서 · 이름 중복
for b in eg['brands']:
    groups = collections.defaultdict(list)
    seen = collections.Counter(norm(it[0]) for it in b['i'])
    for n_, c in seen.items():
        if c > 1:
            for it in b['i']:
                if norm(it[0]) == n_:
                    add('이름중복', b['n'], b['s'], it, f'같은 정규화 이름 {c}줄')
    for it in b['i']:
        m = SZ.search(it[0])
        if not m:
            continue
        tok = (m.group(1) or m.group(2) or '').strip().lower()
        if tok not in RANK:
            continue
        base = norm(SZ.sub('', it[0]))
        if 'h' in (it[5] if len(it) > 5 else ''):
            continue
        groups[base].append((RANK[tok], it))
    for base, lst in groups.items():
        lst.sort(key=lambda t: t[0])
        for (r1, a), (r2, c) in zip(lst, lst[1:]):
            if r2 > r1 and (c[1] < a[1] - 1 or (c[3] and a[3] and c[3] < a[3])):
                f1 = a[5] if len(a) > 5 else ''
                x1 = src_for(b['n'], b['s'], c[0], f1)
                add('크기순서', b['n'], b['s'], c, f"'{a[0]}' {a[1]}kcal/{a[3]}g 보다 큰 크기인데 {c[1]}kcal/{c[3]}g", x1)

with open(os.path.join(OUT, 'sanity.tsv'), 'w', encoding='utf-8', newline='') as f:
    f.write('\t'.join(['검사', '브랜드', 's', '이름', 'kcal', '단백질', 'g', '종류', '깃발', '이유', '원본부터/옮김', '원본 줄']) + '\n')
    for r in flags_out:
        f.write('\t'.join(map(str, r)) + '\n')
summ = {'sample_n': len(sample), 'sample': dict(cnt),
        'sanity': dict(collections.Counter(r[0] for r in flags_out)),
        'sanity_origin': dict(collections.Counter((r[0], r[10]) for r in flags_out).most_common()) if False else
        {f'{a}|{o}': n for (a, o), n in collections.Counter((r[0], r[10]) for r in flags_out).items()},
        'items_total': len(items_all), 'dishes': len(eg['dishes'])}
json.dump(summ, open(os.path.join(OUT, 'verify_out.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(summ, ensure_ascii=False, indent=1))
