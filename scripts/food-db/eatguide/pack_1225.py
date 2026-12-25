# -*- coding: utf-8 -*-
"""편의점 · 닭가슴살 브랜드의 포장 상품 표를 만든다 → pack/<브랜드>.json (2026-12-25)

  python3 -I -X utf8 scripts/food-db/eatguide/pack_1225.py <CSV 폴더>

편의점 도시락 · 삼각김밥 · 샌드위치와 닭가슴살 제품은 가게 영양표가 아니라 포장지 표시값이 있다. 그 값을 식약처
'전국통합식품영양성분정보(가공식품)'에서 옮긴다. 추정은 하나도 없다: 100g 당 표시값 × 그 상품의 중량(포장지에 적힌 식품중량).

어느 상품이 그 편의점 것인지 가리는 기준(표시값에는 편의점 이름이 없다)
 · own   그 편의점 전용 공장이 최근 반년 안에 등록한 상품 (CU 비지에프푸드 · GS25 후레쉬서브 · 세븐일레븐 롯데 CK)
 · tag   상품 이름에 그 편의점만 쓰는 이름표가 붙은 것 (혜자 · 유어스 = GS25, 한도초과 · 세븐셀렉트 = 세븐일레븐, 피빅 · 헤이루 = CU)
 · site  pack/site/<브랜드>.txt(편의점 홈페이지에 올라와 있는 상품 이름)와 이름 · 종류가 같고, 그 편의점에 납품하는 공장이 등록한 것
이마트24는 전용 공장이 없어 site 만 쓴다. GS25는 홈페이지에서 상품 목록을 내려 own · tag 만 쓴다.
"""
import csv, collections, difflib, io, json, os, re, sys

csv.field_size_limit(1 << 30)
SRC = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'pack')
READ = '2026-12-25'
URL = 'https://www.data.go.kr/data/15100066/standard.do'
HALF, YEAR, OLD = '2026-06-01', '2025-12-23', '2025-01-01'  # own 반년 · GS25 1년 · site 이름 맞추기는 2025년부터

STORE = {
    'CU': dict(own=r'비지에프푸드|원푸드림|푸드플래닛|청미|청탑', since=HALF, tag=r'^(피빅|PBICK|헤이루|HEYROO)',
               url='https://cu.bgfretail.com/product/productAjax.do'),
    'GS25': dict(own=r'후레쉬서브', since=YEAR, tag=r'^\(?(혜자|유어스|더큰\))', url='https://www.gsretail.com/brand/gs25'),
    '세븐일레븐': dict(own=r'롯데후레쉬델리카|롯데(평택|부산|광주|용인)CK', since=HALF, tag=r'^(한도초과|세븐셀렉트)',
                  sup=r'에코푸드케터링|제이비프레시|현대푸드시스템|그린키친|현대그린푸드|삼립|롯데푸드|롯데웰푸드',
                  url='https://www.7-eleven.co.kr/product/dosirakNewMoreAjax.asp'),
    '이마트24': dict(own=None, since=HALF, tag=r'^이마트 ?24',
                 sup=r'대정|영진데리카후레쉬|후레쉬퍼스트|삼영데리카후레쉬|그린델리카|삼성웰스토리|델리캡|우리델리카|에스피씨삼립|삼립|한성',
                 url='https://emart24.co.kr/goods/ff'),
}
CHICKEN = {  # 이름이 브랜드로 시작하는 상품. 등록이 오래된 것(단종이 많다)은 뺀다
    '하림': dict(q=r'^하림', only=r'닭가슴살|이닭|챔(?!라면)|오늘단백|용가리|너겟|텐더|후랑크|비엔나|슬라이스햄'),
    '허닭': dict(q=r'^허닭'),
    '맛있닭': dict(q=r'^맛있닭'),
    '한끼통살': dict(q=r'^한끼 ?통살'),
    '잇메이트': dict(q=r'^잇메이트'),
    '랭커': dict(q=r'^랭커 '),
    '바르닭': dict(q=r'^바르닭'),
    '햇살닭': dict(q=r'^햇살닭'),
    '미트리': dict(q=r'^미트리(?!스)'),
}
COL = dict(k='에너지(kcal)', p='단백질(g)', f='지방(g)', c='탄수화물(g)', su='당류(g)', sf='포화지방산(g)', na='나트륨(mg)')
SKIP = re.compile(r'KIT|키트|김밥용|선물|세트\d|특판|삼각밥|^(흑미밥|파프리카밥|한식세트|쌀밥|공기밥)$|소스$|육수|양념장|안주플래터|기획'
                  r'|홈플|\d월도시락|매일반찬|브런치박스|피크닉|팔보채|매쉬드|이달의도시락|명절|추석|한가위', re.I)
# 100g 당 이보다 진하면 상품 전체 값을 100g 값으로 잘못 적은 줄이다(예: 236g 우동 420kcal/100g)
DENSE = {'주먹밥/김밥/초밥': 262, '도시락': 262, '밥류': 262, '즉석 면요리': 262, '국/탕류': 160, '샐러드': 262, '샌드위치': 400, '버거': 330}


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def key(s):
    """같은 상품인지 보는 열쇠 — 꾸밈말(NEW · 올뉴 · 더블) 표기 차이를 지운다"""
    s = s.lower().replace('＆', '&')
    s = re.sub(r'(?<=[가-힣])n(?=[가-힣])', '', s)
    s = re.sub(r'^[^)]{1,7}\)', '', s)
    s = re.sub(r'duo', '듀오', s); s = re.sub(r'with', '', s); s = re.sub(r'dipping ?cheese', '딥핑치즈', s)
    s = re.sub(r'\(.*?\)', '', s)
    s = re.sub(r'[^0-9a-z가-힣]', '', s)
    s = re.sub(r'^(allnew|all|new|올뉴|뉴)+', '', s)
    return re.sub(r'(샌드위치|샌드)$', '샌드', re.sub(r'삼각김밥$', '삼각', s))


KIND = ((r'(big|빅)?삼각(김밥)?\d?$', '삼'), (r'(꼬마)?김밥$', '김'), (r'샌드위치$|샌드$|샌$', '샌'), (r'버거\d?$', '햄'), (r'도시락$|도시$|도$', '도'),
        (r'샐러드$|샐러$|샐$', '샐'), (r'핫도그$|도그$', '핫'), (r'밥바$|주먹밥$', '주'))


def core(s):
    """홈페이지 이름(끝이 열두 글자쯤에서 잘려 있다) · 표시값 이름을 (알맹이, 종류)로"""
    s = s.lower()
    m = re.match(r'^([^)]{1,7})\)', s)
    pre = m.group(1) if m else ''
    s = re.sub(r'^[^)]{1,7}\)', '', s)
    s = re.sub(r'\(.*?\)|\(.*$', '', s)
    s = re.sub(r'[^0-9a-z가-힣]', '', s)
    s = re.sub(r'^(allnew|new|올뉴|뉴|올바른|더빅뉴|더빅)+', '', s)
    kind = ''
    for pat, k in KIND:
        if re.search(pat, s):
            kind = k
            s = re.sub(pat, '', s) if k in '삼김샌도샐' else s
            break
    return s, ({'빅삼': '삼'}.get(pre, pre) if pre in ('삼', '빅삼', '김', '도', '샌', '햄', '샐', '주', '핫') else kind)


def pretty(n):
    n = n.replace('＆', '&').replace('With', '&').replace('with', '&').strip()
    n = re.sub(r'^PBICK ?(\(피빅\)|\))\s*', 'PBICK ', n)
    n = re.sub(r'^\(?(혜자로운집밥|혜자로운|혜자|더큰|유어스)\)\s*', r'\1 ', n)
    n = re.sub(r'^(혜자(?:로운)?(?:집밥)?)\s*(?=[^ ])', r'\1 ', re.sub(r'^혜자(?!로운)\s*(NEW)?\s*', '혜자로운 ', n))
    n = re.sub(r'^(더큰|한도초과|더커진|더든든)(?=[^ ])', r'\1 ', n)
    n = re.sub(r'^삼각\)(.*)$', r'\1 삼각김밥', n)
    n = re.sub(r'\((이벤트|\d+월[^)]*)\)$', '', n)
    n = re.sub(r'^(ALL )?NEW ?', '', n, flags=re.I)
    n = re.sub(r'^Dipping ?[Cc]heese', '딥핑치즈 ', n)
    n = re.sub(r'(?<=[가-힣])N(?=[가-힣])', '&', n)
    n = re.sub(r'\s*BIG삼각(김밥)?$', ' BIG삼각김밥', n)
    n = re.sub(r'\s*삼각(김밥)?$', ' 삼각김밥', n) if 'BIG삼각' not in n else n
    n = re.sub(r'\s*샌드(위치)?$', ' 샌드위치', n)
    n = re.sub(r'\s+', ' ', n).strip()
    return n


def load():
    want = re.compile('|'.join([v['own'] for v in STORE.values() if v['own']] + [v['sup'] for v in STORE.values() if v.get('sup')]))
    tags = re.compile('|'.join(v['tag'] for v in STORE.values()))
    chick = re.compile('|'.join(v['q'] for v in CHICKEN.values()))
    out = []
    with open(os.path.join(SRC, 'processed_15100066.csv'), encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            n, mk = r['식품명'].strip(), r['제조사명']
            chain = r['식품대분류명'] == '즉석식품류' and want.search(mk)
            if not (chain or tags.search(n) or chick.search(n)):
                continue
            v = {a: num(r[b]) for a, b in COL.items()}
            m = re.match(r'^(\d+(?:\.\d+)?)(g|ml)$', r['식품중량'].strip())
            if None in (v['k'], v['p'], v['c'], v['f']) or not m or v['k'] < 5:
                continue
            # 표시값끼리 맞지 않는 줄(열량 ≠ 4탄 + 4단 + 9지)은 쓰지 않는다
            if abs(4 * v['c'] + 4 * v['p'] + 9 * v['f'] - v['k']) > max(15, v['k'] * 0.15):
                continue
            if v['p'] * 4 > v['k'] * 1.15 or (v['su'] or 0) > v['c'] + 0.5 or (v['sf'] or 0) > v['f'] + 0.5:
                continue
            out.append(dict(v, n=n, mk=mk, d=r['데이터생성일자'], w=float(m.group(1)), u=m.group(2), rep=r['대표식품명'], cat=r['식품대분류명'],
                            no=r['품목제조보고번호']))
    return out


def item(r, kind, per100=False):
    f = 1.0 if per100 else r['w'] / 100
    it = {'n': named(r), 'kcal': round(r['k'] * f), 'p': round(r['p'] * f, 1), 'g': 100 if per100 else round(r['w']), 'k': kind}
    for a in ('c', 'f', 'su', 'sf'):
        if r[a] is not None:
            it[a] = round(r[a] * f, 1)
    if r['na'] is not None:
        it['na'] = round(r['na'] * f)
    if per100:
        it['per100'] = True
    if r['u'] == 'ml':
        it['ml'] = True
    it['no'], it['d'] = r['no'], r['d']  # 품목제조보고번호 · 등록일 — 값을 다시 찾아볼 때 쓰는 근거
    return it


TYPED = re.compile(r'김밥|주먹밥|밥바|유부|초밥|무스비|볶음밥|쌈|오니기리|덮밥|비빔밥|세트|정식')


def named(r):
    """'참치마요'(112g)처럼 종류가 안 적힌 이름 — 삼각김밥 하나 크기의 김밥류면 '삼각김밥'을 붙인다"""
    n = pretty(r['n'])
    if r['rep'] == '주먹밥/김밥/초밥' and 95 <= r['w'] <= 130 and not TYPED.search(n):
        n += ' 삼각김밥'
    return n


def kind_of(r):
    if r['u'] == 'ml' or re.search(r'음료|커피|우유|차류|라떼', r['rep']):
        return 'd'
    if r['rep'] in ('반찬', '튀김', '국/탕류', '조미건어포', '치즈') or r['w'] < 90:
        return 's'
    return 'm'


def uniq(rows):
    """이름이 같은 줄은 최근 것 하나. 값과 무게가 똑같고 이름도 비슷하면(오타 · 재등록) 하나로 본다"""
    seen, vals, out = {}, collections.defaultdict(list), []
    # 이름이 전혀 다른 두 상품의 값 · 무게가 소수점까지 같으면 옮겨 적다 겹친 줄이다 — 어느 쪽 값인지 모르니 둘 다 뺀다
    same = collections.defaultdict(set)
    for r in rows:
        same[(r['k'], r['p'], r['c'], r['f'], r['na'], r['w'])].add(key(pretty(r['n'])))
    twin = lambda r: any(difflib.SequenceMatcher(None, key(pretty(r['n'])), b).ratio() < 0.5
                         for b in same[(r['k'], r['p'], r['c'], r['f'], r['na'], r['w'])])
    rows = [r for r in rows if r['w'] == 100 or not twin(r)]
    for r in sorted(rows, key=lambda r: r['d'], reverse=True):
        a = key(pretty(r['n']))
        sig = (r['k'], r['p'], r['c'], r['f'], r['w'])
        if a in seen or any(difflib.SequenceMatcher(None, a, b).ratio() > 0.6 for b in vals[sig]):
            continue
        seen[a] = r; vals[sig].append(a); out.append(r)
    return sorted(out, key=lambda r: pretty(r['n']))


def store(name, cfg, R):
    fresh = [r for r in R if not SKIP.search(r['n']) and 40 <= r['w'] <= 620 and r['k'] <= min(480, DENSE.get(r['rep'], 480))]
    got, why = [], collections.Counter()
    own = [r for r in fresh if cfg['own'] and re.search(cfg['own'], r['mk']) and r['cat'] == '즉석식품류']
    for r in own:
        if r['d'] >= cfg['since']:
            got.append(r); why['own'] += 1
    for r in fresh:
        if re.search(cfg['tag'], r['n']) and r['d'] >= '2025-06-01' and r['cat'] in ('즉석식품류', '음료류', '유가공품류', '면류'):
            got.append(r); why['tag'] += 1
    p = os.path.join(OUT, 'site', name + '.txt')
    names = [x.strip() for x in io.open(p, encoding='utf-8') if x.strip() and x[0] != '#'] if os.path.exists(p) else []
    allow = '|'.join(x for x in (cfg['own'], cfg.get('sup')) if x)
    I = collections.defaultdict(list)
    for r in fresh:
        if r['cat'] == '즉석식품류' and r['d'] >= OLD and re.search(allow, r['mk']):
            s, k = core(r['n']); I[s].append((k, r))
    miss = []
    for x in names:
        s, k = core(x)
        c = [r for q, r in I.get(s, []) if not (k and q) or k == q]
        if not c and len(s) >= 6:  # 홈페이지 이름은 끝이 잘려 있다 — 앞이 같은 것이 한 가지뿐일 때만
            cand = {q: [r for z, r in v if not (k and z) or k == z] for q, v in I.items() if q.startswith(s)}
            cand = {q: v for q, v in cand.items() if v}
            c = next(iter(cand.values())) if len(cand) == 1 else []
        if c:
            got.append(max(c, key=lambda r: r['d'])); why['site'] += 1
        else:
            miss.append(x)
    rows = uniq(got)
    return [item(r, kind_of(r)) for r in rows], dict(why, 못맞춤=len(miss), 사이트=len(names))


def chicken(name, cfg, R):
    q = re.compile(cfg['q'])
    rows = [r for r in R if q.search(r['n']) and not SKIP.search(r['n'])
            and r['d'] >= '2024-01-01' and not (cfg.get('only') and not re.search(cfg['only'], r['n'])) and 40 < r['k'] <= 480]
    out = []
    for r in uniq(rows):
        if re.search(r'볶음밥|도시락|비빔밥', r['n']) and r['k'] < 90:
            continue  # 밥이 든 상품이 100g 에 90kcal 도 안 되는 줄은 잘못 적힌 값
        # 여러 번 나눠 먹는 봉지(텐더 400g · 비엔나 360g) · 무게가 '100g' 으로만 적힌 도시락류(실제 한 개 무게를 모른다)는 100g 당으로
        meal = re.search(r'볶음밥|도시락|비빔밥|스프', r['n'])  # 한 팩이 한 끼인 것
        many = r['w'] > (420 if meal else 250) or (r['w'] == 100 and bool(re.search(r'도시락|볶음밥|비빔밥|피자', r['n'])))
        it = item(r, kind_of(r) if not many else 'm', many)
        it['n'] = re.sub(r'^%s\s*' % re.escape(name), '', it['n']) or it['n']
        out.append(it)
    return out, {'후보': len(rows)}


def main():
    R = load()
    print('읽은 줄', len(R))
    os.makedirs(OUT, exist_ok=True)
    for name, cfg in list(STORE.items()) + list(CHICKEN.items()):
        its, why = (store if name in STORE else chicken)(name, cfg, R)
        note = '식약처 전국통합식품영양성분정보(가공식품, 기준일 2026-12-23)의 포장지 표시값. 100g 당 값 × 식품중량.'
        o = {'n': name, 'c': 'pack', 's': 'm', 'read': READ, 'url': URL, 'merge': True,
             'note': note + (f" 상품은 {cfg['url']} 과 전용 공장 · 이름표로 가렸다(pack_1225.py)." if name in STORE else ' 이름이 이 브랜드로 시작하는 상품만.'),
             'items': its}
        head = json.dumps({k: v for k, v in o.items() if k != 'items'}, ensure_ascii=False)
        with io.open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8', newline='') as f:
            f.write(head[:-1] + ', "items": [\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in its) + '\n]}\n')
        print(name, len(its), why, collections.Counter(x['k'] for x in its))


main()
