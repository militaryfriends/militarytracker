# -*- coding: utf-8 -*-
"""식사 가이드에 무기질 · 비타민 · 식이섬유 · 콜레스테롤을 붙인다 — extend.py 가 마지막에 부른다. (2026-12-25)

브랜드 메뉴는 이 성분들을 표시하지 않는다(의무 표시가 다섯 가지뿐). 그래서 사진 기록 서버(nut_sidecar.MicroEst)와 같은 방법으로,
같은 종류(대표식품명) 음식의 '열량 100kcal 당 함량' 중앙값을 쓴다. 줄마다 값을 적으면 파일이 두 배가 되므로 종류 번호만 적고
표는 한 번만 싣는다 — 앱(eatGuide.ts)이 열량을 곱한다. 전부 어림(xe)이다.

 · guide['micro'] = {'k': 성분 목록, 't': [종류마다 100kcal 당 값]}   · 브랜드 줄의 8번째 칸 = 종류 번호
 · 식당 메뉴(dishes)는 그 값이 나온 식약처 줄을 그대로 찾아 20가지를 통째로 붙인다(7번째 칸, 길이 21 — 마지막은 어림 비트)
 · 재료(staples)는 staple_nut.json(서버 음식표 값)을 8번째 칸에 같은 꼴로
맞는 종류가 없으면(에이드 · 허브차 · 소스 · 토핑 …) 붙이지 않는다 — 화면에는 '정보 없음'으로 센다.
"""
import collections, csv, io, json, os, re
import nut_sidecar as NS

HERE = os.path.dirname(os.path.abspath(__file__))
KEYS = ['fb', 'tf', 'ch', 'ca', 'fe', 'ph', 'k', 'va', 'b1', 'b2', 'b3', 'vc', 'vd']
ALL = [n[0] for n in NS.NUT]
MIN_KEYS = 10  # 이만큼은 채워지는 종류만 쓴다

# 식약처 대표식품명 가운데 분석값이 없는 종류 → 같은 종류로 볼 것('#' = micro_refs.json 의 국가표준식품성분표 값). None = 붙이지 않는다
ALIAS = {
    '버거': '햄버거', '토스트': '샌드위치', '또띠아': '샌드위치', '아이스크림': '#아이스크림', '빙수': '팥빙수', '식빵': '#식빵', '베이글': '#베이글',
    '바게트': '#바게트', '머핀': '#머핀', '크로와상': '#크루아상', '크로플': '#크루아상', '카스텔라': '#카스텔라', '와플': '#와플', '모닝빵': '#모닝빵',
    '소세지빵': '#소시지빵', '크로켓(고로케)': '#고로케', '팥빵': '#팥빵', '파이/만주': '#파이', '타르트': '#파이', '비스킷/쿠키/크래커': '#쿠키',
    '번': '#모닝빵', '소금빵': '#모닝빵', '허니브레드': '#식빵', '치즈빵': '#모닝빵', '프레즐': '#베이글', '스콘': '#머핀', '탄산음료': '#탄산음료',
}
# 이름으로 종류를 정하는 규칙 — 위에서부터 먼저 맞는 것. (정규식, 종류, 쓸 수 있는 갈래)
RULES = [
    (r'라이스버거|밥버거', '주먹밥', 'm'),
    # 밥이 같이 나오는 것 — 국 · 볶음만의 비율을 밥 열량까지 곱하면 두 배로 불어난다
    (r'공깃밥 포함|국\+밥', '국밥', 'm'), (r'(반상|한상|정식|정식 \(1인\)|도시락)$', '덮밥', 'm'),
    (r'떡볶이|볶이$|로제$', '떡볶이', 'ms'), (r'김말이', '김말이튀김', 'ms'), (r'오징어튀김', '오징어튀김', 'ms'), (r'(야채|모둠)튀김(?!우동)', '채소튀김', 'ms'),
    (r'새우튀김|슈림프|쉬림프|새우볼', '새우튀김', 's'), (r'소떡|떡꼬치', '떡강정', 'ms'), (r'오뎅|어묵', '어묵탕', 'ms'), (r'꿔바로우', '탕수육', 's'),
    (r'핫도그|엽도그', '핫도그', 'ms'), (r'계란찜', '달걀찜', 's'), (r'계란|반숙란|^에그$', '#삶은달걀', 'sx'), (r'공깃밥|한솥밥|흰밥', '쌀밥', 's'),
    (r'순살|후라이드|치킨|윙|봉$|텐더|너겟|바삭킹|콰삭', '닭튀김', 's'),
    (r'후라이(?!드)|프라이|포테이토|감자|해쉬|웨지', '감자튀김', 's'), (r'스프|수프', '스프', 'ms'),
    (r'떡갈비', '떡갈비구이', 'm'), (r'닭볶음탕', '닭도리탕', 'm'), (r'족발|보쌈 고기', '제육(돼지고기 수육)', 'm'),
    (r'돈까스|돈가스|카츠', '돈가스', 'm'), (r'컵밥|마요밥|마요|덮밥|(?<!슬)라이스$', '덮밥', 'm'), (r'모밀|소바', '모밀국수', 'm'), (r'롤$', '김밥', 'm'),
    (r'(쇠고기|소고기|한우|불고기).*죽', '소고기버섯죽', 'm'), (r'(닭|삼계|치킨).*죽', '닭죽', 'm'), (r'(전복|굴|해물|새우|낙지|문어|매생이|홍게|꽃게|가리비).*죽|해물죽', '전복죽', 'm'),
    (r'참치.*죽', '참치죽', 'm'), (r'호박죽', '호박죽', 'm'), (r'팥죽', '팥죽', 'm'), (r'죽( \(|$)', '채소죽', 'm'),
    (r'샐러디|샐러드|포케|보울|볼$', '닭고기 샐러드', 'm'), (r'와퍼|버거|크리스퍼|빅맥|맥치킨|쿼터|맥스파이시|맥크리스피|맥시멈|몬스터', '햄버거', 'm'),
    (r'아메리카노|에스프레소|드립|콜드 ?브루', '#아메리카노', 'd'), (r'라떼|라테|카푸치노|플랫 ?화이트|마키아', '라떼', 'd'), (r'콜라|사이다|스프라이트|환타|제로|탄산', '#탄산음료', 'd'),
    (r'플러리|선데|아이스크림|쉐이크|셰이크', '#아이스크림', 'td'), (r'콘$', '#소프트아이스크림', 't'), (r'파이', '#파이', 't'), (r'초코칩|마카다미아|쿠키', '#쿠키', 't'), (r'케익|케이크|브라우니', '케이크', 't'),
    (r'브레드|화이트|위트|오트|파마산 오레가노|통밀|꼬마빵', '#식빵', 'b'),
]
# 규칙에도 안 걸리는 메인 메뉴 — 브랜드 갈래의 대표 종류
BY_CAT = {'burger': '햄버거', 'sandwich': '샌드위치', 'chicken': '닭튀김', 'pizza': '피자', 'salad': '닭고기 샐러드'}


def sig(v, n=3):
    x = float(f'{v:.{n}g}')
    return int(x) if x == int(x) else x


def attach(guide, F, src_dir, by_brand, norm, clean_name, stat):
    refs = {k: v for k, v in json.load(io.open(os.path.join(HERE, 'micro_refs.json'), encoding='utf-8')).items() if k != '_'}
    staple = json.load(io.open(os.path.join(HERE, 'staple_nut.json'), encoding='utf-8'))
    R = []
    for fn in ('raw_rda_15100065.csv', 'raw_fisheries_15100065.csv'):
        R += list(csv.DictReader(open(os.path.join(src_dir, fn), encoding='utf-8-sig', newline='')))
    micro = NS.MicroEst(F + R)

    # ── 종류마다 100kcal 당 값 ──
    memo = {}

    def values(rep):
        if rep in memo:
            return memo[rep]
        if rep.startswith('#'):
            r = refs[rep[1:]]
            v = [None if r.get(k) is None else sig(r[k] / r['kcal'] * 100) for k in KEYS]
        else:
            v = [micro.get(rep, NS.IDX[k], 100) for k in KEYS]
            v = [None if a is None else sig(a) for a in v]
            if sum(a is not None for a in v) < MIN_KEYS:
                v = None
        memo[rep] = v
        return v

    # 이름 속 낱말로 종류를 찾을 때는 완성된 음식만 — 원재료(마늘 · 소고기 …)가 끼면 '마늘석갈비 반상'이 생마늘이 된다
    dish = {r.get('대표식품명', '') for r in F if NS.ref_row(r)} - {r.get('대표식품명', '') for r in R}
    good = sorted((r for r in micro.by if r in dish and len(norm(r)) >= 2 and values(r)), key=lambda r: -len(norm(r)))
    norm_good = [(norm(r), r) for r in good]
    rep_by_name = {}
    for b, xs in by_brand.items():
        for x in xs:
            rep_by_name.setdefault((b, norm(clean_name(x['식품명'])[0])), x.get('대표식품명', ''))
    rep_any = {}
    for (b, n), r in rep_by_name.items():
        rep_any.setdefault(n, r)

    def pick(b, it):
        name, kcal, kind = it[0], it[1], it[4]
        if kcal < 1 or kind in 'ac':
            return None
        key = norm(name)
        rep = rep_by_name.get((b['n'], key)) or rep_any.get(key)
        if rep and kind != 'x':
            rep = ALIAS.get(rep, rep)
            if rep == '커피' and re.search(r'아메리카노|에스프레소|드립|콜드 ?브루', name):
                rep = '#아메리카노'  # 우유가 든 커피와 섞지 않는다
            if rep == '#아메리카노' and kcal > 30:
                return None  # 시럽 · 크림이 든 것 — 커피의 칼륨을 열량만큼 곱하면 터무니없이 커진다
            return rep if values(rep) else None
        for pat, r, kinds in RULES:
            if kind in kinds and re.search(pat, name):
                if r == '#아메리카노' and kcal > 30:
                    return None
                return r if values(r) else None
        if kind == 'm':
            if b['c'] in BY_CAT:
                return BY_CAT[b['c']]
            # 한국 음식 이름은 뒤가 종류다('소불고기 비빔밥' = 비빔밥) — 괄호를 떼고, 가장 뒤에서 끝나는 것 중 긴 것
            k2 = norm(re.sub(r'\(.*?\)', '', name))
            hit = max(((k2.rfind(n) + len(n), len(n), r) for n, r in norm_good if n in k2), default=None)
            if hit:
                if os.environ.get('MICRO_SHOW'):
                    print(f"  이름으로: {b['n']} {name} → {hit[2]}")
                return hit[2]
        return None

    index, table = {}, []
    left = collections.Counter()
    for b in guide['brands']:
        for it in b['i']:
            del it[7:]
            rep = pick(b, it)
            if rep is None:
                left[it[4]] += 1
                continue
            if rep not in index:
                index[rep] = len(table); table.append(values(rep))
            while len(it) < 7:
                it.append('' if len(it) == 5 else None)
            it.append(index[rep])
            stat['무기질 · 비타민 종류를 붙인 메뉴'] += 1
    stat['무기질 · 비타민 정보 없음(맞는 종류 없음)'] = sum(left.values())
    guide['micro'] = {'k': KEYS, 't': table, 'n': list(index)}

    # ── 식당 메뉴: 값이 나온 식약처 줄 그대로 ──
    num = NS.num
    flat = lambda s: re.sub(r'[\s_()/,]', '', s)
    rows = [(num(r['에너지(kcal)']), num(r['단백질(g)']), r) for r in F]

    def full(v, e, mul):
        for a, b2 in (('su', 'c'), ('fb', 'c'), ('sf', 'f')):
            if v.get(a) is not None and v.get(b2) is not None and v[a] > v[b2]:
                v[a] = v[b2]
        out = [None if (v.get(k) is None or k in ('rt', 'bc')) else sig(v[k] * mul, 4) for k in ALL]
        return out + [sum(1 << i for i, k in enumerate(ALL) if k in e and out[i] is not None)]

    for d in guide['dishes']:
        name, kcal, p, g = d[0], d[1], d[2] or 0, d[3]
        base = flat(re.sub(r'\(.*?\)| 1조각| 1병| 1잔| 500ml', '', name))
        if base in ('후라이드치킨', '양념치킨', '피자', '소주', '맥주', '막걸리'):  # 식약처 외식 줄이 아니라 서버 음식표에서 온 메뉴
            s = staple[base]
            v, e = dict(s['v']), set(s.get('e', []))
        else:
            k100, p100 = kcal / g * 100, p / g * 100
            c = [r for k, q, r in rows if k is not None and q is not None and abs(k - k100) <= max(1.0, 60 / g) and abs(q - p100) <= .12
                 and not r['식품기원명'].startswith('외식(프랜')]
            same = lambda r: len(set(base) & set(flat(r['식품명'])))
            c.sort(key=lambda r: (base not in flat(r['식품명']), -same(r), not r['식품기원명'].startswith('외식'), abs(num(r['에너지(kcal)']) - k100)))
            assert c and same(c[0]) >= max(2, len(set(base)) * .5), f'식당 메뉴의 원자료 줄을 못 찾음: {name}'
            r = c[0]
            stat['식당 메뉴 — 열량 · 단백질이 원자료 줄과 정확히 맞음'] += 1
            v = {k: NS.val(r, NS.IDX[k]) for k in ALL}
            e = set()
            for k in KEYS:
                if v[k] is None:
                    a = micro.get(r['대표식품명'], NS.IDX[k], num(r['에너지(kcal)']))
                    if a is not None:
                        v[k] = a; e.add(k)
        flag = d[5] if len(d) > 5 else ''  # 100g 기준 · 한 마리 · ml 깃발은 그대로 둔다
        del d[5:]
        d += [flag, full(v, e, g / 100)]
        stat['식당 메뉴 성분'] += 1
    for s in guide['staples'].values():
        flag = s[6] if len(s) > 6 else ''
        n = staple[s[0]]
        del s[6:]
        s += [flag, full(dict(n['v']), set(n.get('e', [])), s[3] / 100)]
        stat['재료 성분'] += 1
    return left
