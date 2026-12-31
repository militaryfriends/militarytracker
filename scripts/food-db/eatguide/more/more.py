# -*- coding: utf-8 -*-
"""골라 담기에 브랜드를 크게 더한다 — 새 브랜드만 따로 담은 둘째 표(src/data/eatMore.json)를 만든다. (2026-12-26)

  python3 -I -X utf8 scripts/food-db/eatguide/more/more.py <CSV 폴더> <저장소 경로> [--show 브랜드 …] [--weights] [--write]

첫째 표(eatGuide.json · 182곳)는 읽기만 한다 — 한 글자도 바꾸지 않는다.

들어오는 것
  menus/<브랜드>.json   공식 메뉴판에서 옮긴 메뉴 이름(있으면 공식 영양 숫자 · 그램 · 용량). 이름과 주소의 출처
  rules.txt             메뉴 이름 → 추정 묶음과 1인분 무게(식당 · 술집 · 분식)
  refs_more.json        추정 묶음 더하기(앞의 묶음은 ../estimate/refs.json 을 그대로 쓴다)
  fix.json              규칙이 틀리게 읽는 줄을 손으로 고친 것 · 뺄 줄
값의 순서
  1. 메뉴판에 공식 숫자가 있으면 그것(s = 'o')
  2. 카페 · 빵 · 피자 · 버거: 첫째 표의 다른 브랜드에 있는 같은 이름 메뉴의 가운데 값(100ml · 100g 당) × 용량 — 같은 이름이 3곳 이상일 때만
  3. 나머지: rules.txt 의 묶음 가운데 값 × 1인분 무게
  어느 것에도 안 맞는 줄은 넣지 않는다(지어내지 않는다). 2 · 3 은 화면에 추정으로 표시된다(s = 'e', 성분 묶음 여섯째 값 3)
"""
import collections, csv, io, json, os, re, statistics as st, sys
HERE = os.path.dirname(os.path.abspath(__file__)); UP = os.path.dirname(HERE)
sys.path.insert(0, UP); sys.path.insert(0, os.path.dirname(UP))
import est_menu as M

SRC, REPO = sys.argv[1], sys.argv[2]
SHOW = sys.argv[sys.argv.index('--show') + 1:] if '--show' in sys.argv else []
load = lambda *p: json.load(io.open(os.path.join(HERE, *p), encoding='utf-8'))
guide = json.load(io.open(os.path.join(REPO, 'src', 'data', 'eatGuide.json'), encoding='utf-8'))
sq = lambda s: re.sub(r'\s+', '', s)


class Refs(M.Refs):
    """est_menu 의 묶음에 생고기(국가표준식품성분표 — raw)와 이 폴더의 묶음을 더한다"""
    def __init__(self):
        super().__init__(os.path.join(SRC, 'food_15100070.csv'), os.path.join(SRC, 'processed_15100066.csv'), os.path.join(UP, 'estimate', 'refs.json'))
        more = load('refs_more.json')
        both = set(more) & set(self.spec)
        assert not both, both
        self.spec.update(more)
        self.raw, self.rep, self.seen = {}, {}, {}
        for fn in ('raw_rda_15100065.csv', 'raw_fisheries_15100065.csv'):
            for r in csv.DictReader(open(os.path.join(SRC, fn), encoding='utf-8-sig', newline='')):
                self.raw[r['식품명']] = {a: M.fl(r[b]) for a, b in M.COL.items()}; self.rep[r['식품명']] = r['대표식품명']

    def get(self, key):
        s = self.spec[key]
        if 'raw' in s and key not in self.memo:
            v = [self.raw[n] for n in s['raw']]
            m = {a: (lambda xs: st.median(xs) if xs else None)([x[a] for x in v if x[a] is not None]) for a in M.COL}
            m['c'] = max(0.0, (m['k'] - 4 * m['p'] - 9 * m['f']) / 4)
            e = 4 * m['p'] + 4 * m['c'] + 9 * m['f']
            for a in ('p', 'c', 'f'):
                m[a] *= m['k'] / e
            m['cnt'] = len(v); self.memo[key] = m
        return super().get(key)

    def kinds(self, key):
        """묶음에 든 줄들의 대표식품명(절반 넘게 같을 때만) — 비타민 · 무기질도 열량을 어림한 그 음식의 것을 붙인다.
        가공식품 표(P)의 대표식품명은 엉뚱한 것이 많아(먹태가 '햄버거') 쓰지 않는다"""
        if key not in self.seen:
            s = self.spec[key]
            q, x, rep, mk = (re.compile(s[a]) if s.get(a) else None for a in ('q', 'x', 'r', 'mk'))
            names = [self.rep[n] for n in s['raw']] if 'raw' in s else [] if not q else [
                r[2] for r in self.rows if r[0] in s['t'] and r[0] != 'P' and q.search(r[1]) and not (x and x.search(r[1]))
                and (not rep or rep.search(r[2]) or rep.search(r[3])) and (not mk or mk.search(r[1] + ' ' + r[4]))]
            self.seen[key] = [n for n, c in collections.Counter(names).items() if c * 2 > len(names)]
        return self.seen[key]


BASE = {}  # (브랜드, 메뉴 이름) → 열량이 가장 많이 나온 묶음. 어림한 줄만
LAST = {'key': None}


# ── 같은 이름 메뉴의 가운데 값(카페 · 빵 · 피자 · 버거) ──
SIZE = re.compile(r'\((?:R|L|S|M|G|J|EX|XL|V|T|Tall|Grande|Venti|Regular|Large|Medium|Small|Mini ?Venti|\d+ ?(?:ml|oz|온스|인치|cm))\)|(?:라지|레귤러|빅|점보|메가|더벤티)사이즈|\b(?:R|L|S|M)$', re.I)
def bare(n):
    """이름의 열쇠 — 크기 · 온도 · 띄어쓰기 · 기호를 뗀다"""
    n = SIZE.sub('', n)
    n = re.sub(r'아이스\s*\(ICED?\)|핫\s*\(HOT\)|\((?:ICED?|HOT|H|I|아이스|핫|ONLY ICE|ice only|HOT/ICE|ICE/HOT)\)|\b(?:ICED?|HOT)\b|^아이스\s+(?=\S)|^(?:따뜻한|시원한|핫)\s+', '', n, flags=re.I)
    n = re.sub(r'[^0-9a-z가-힣]', '', n.lower())
    for a, b in (('라테', '라떼'), ('스므디', '스무디'), ('쉐이크', '셰이크'), ('프라페', '프라페'), ('카라멜', '캐러멜'), ('까페', '카페'), ('쵸코', '초코'), ('초콜릿', '초코'), ('초콜렛', '초코'), ('콜드부르', '콜드브루'), ('케잌', '케이크'), ('케익', '케이크'), ('후르츠', '과일'), ('그린티', '녹차'), ('말차', '녹차'), ('밀크쉐이크', '밀크셰이크'), ('복숭아', '피치')):
        n = n.replace(a, b)
    return re.sub(r'^카페(?=라떼|모카|아메리카노)|피자$|버거$', '', n)

POOL = collections.defaultdict(lambda: collections.defaultdict(list))
FAM = {'cafe': 'cafe', 'bakery': 'cafe', 'pizza': 'pizza', 'burger': 'burger', 'sandwich': 'burger'}
for b in guide['brands']:
    fam = FAM.get(b['c'])
    if not fam or b['s'] == 'e':
        continue
    for r in b['i']:
        g, fl_, nut = r[3], r[5] if len(r) > 5 else '', r[6] if len(r) > 6 else None
        if not g or r[4] in 'xab' or not isinstance(nut, list) or r[2] is None:
            continue
        POOL[fam][bare(r[0])].append((b['n'], r[1] / g, r[2] / g, [None if a is None else a / g for a in nut[:5]], g if 'h' not in fl_ else None, r[4], r[1] / g < .005 or r[1] > 0))
KIND_OF_CAT = {'cafe': '카페', 'bakery': '빵 · 디저트', 'burger': '버거 · 샌드위치', 'sandwich': '버거 · 샌드위치', 'chicken': '치킨', 'pizza': '피자', 'salad': '샐러드 · 도시락', 'dosirak': '샐러드 · 도시락'}
SHAPE = [('cafe', r) for r in (r'에이드', r'스무디', r'요거트', r'프라페|프라푸치노|프랍|블렌디드|쿨러|스노우|플랫치노|프레치노', r'셰이크', r'버블티|마블티|흑당|블랙슈가|타피오카', r'밀크티', r'녹차라떼', r'고구마라떼', r'초코라떼|핫초코|코코아|아이스초코', r'딸기라떼', r'곡물라떼|미숫가루|오곡', r'바닐라라떼|바닐라빈라떼', r'돌체라떼|연유라떼', r'캐러멜마끼아또|캐러멜마키아또', r'헤이즐넛라떼', r'카페모카|모카', r'콜드브루라떼', r'카푸치노', r'슈페너|크림라떼|비엔나|크림커피', r'콜드브루', r'헤이즐넛아메리카노', r'꿀아메리카노|허니아메리카노', r'아메리카노', r'에스프레소', r'라떼', r'아이스티', r'유자차|레몬차|자몽차|생강차|대추차|모과차|한라봉차|매실차', r'티$|차$|캐모마일|페퍼민트|얼그레이|루이보스|히비스커스', r'주스|쥬스', r'크로플', r'와플', r'허니브레드|브레드', r'케이크', r'마카롱|뚱카롱', r'쿠키', r'스콘', r'머핀', r'크루아상|크로와상', r'베이글', r'샌드위치|토스트|파니니', r'도넛|도너츠', r'소금빵|소금버터', r'붕어빵|잉어빵', r'[휘피]낭시에', r'브라우니', r'카스텔라|카스테라', r'모카번|번$', r'계란빵|에그빵', r'타르트', r'바게트', r'크룽지|누룽지', r'꽈배기', r'마들렌', r'빙수', r'아이스크림|젤라또|소프트')]
SHAPE += [('pizza', r) for r in (r'페퍼로니', r'포테이토|감자', r'고구마', r'불고기', r'콤비', r'슈프림|수프림', r'치즈', r'고르곤졸라', r'쉬림프|새우', r'베이컨', r'치킨|닭', r'스테이크', r'파인애플|하와이안', r'핫|매운|불닭|디아블로')]
SHAPE += [('burger', r) for r in (r'새우|쉬림프|슈림프', r'(더블|트리플).*(치즈|비프|패티)', r'불고기', r'(치킨|닭|크리스피|통살|징거|싸이|스파이시)', r'베이컨', r'치즈', r'머쉬룸|버섯', r'에그|계란', r'버거|와퍼|비프|클래식')]

def pool_get(rows, fam, name, kind=None):
    """[(브랜드, 100% 당 값들)] → 가운데 값 한 벌. 브랜드마다 하나로 줄여(큰 브랜드가 여러 줄로 끌고 가지 않게) 3곳 이상일 때만"""
    by = collections.defaultdict(list)
    for r in rows:
        by[r[0]].append(r)
    if len(by) < 3:
        return None
    md = lambda xs: st.median(xs) if xs else None
    one = [(md([x[1] for x in v]), md([x[2] for x in v]), [md([x[3][i] for x in v if x[3][i] is not None]) for i in range(5)], md([x[4] for x in v if x[4]])) for v in by.values()]
    v = {'k': md([o[0] for o in one]) * 100, 'p': md([o[1] for o in one]) * 100}
    for i, a in enumerate(('c', 'f', 'su', 'sf', 'na')):
        xs = [o[2][i] for o in one if o[2][i] is not None]
        v[a] = md(xs) * 100 if xs else None
    if v['c'] is None or v['f'] is None:
        return None
    e = 4 * v['p'] + 4 * v['c'] + 9 * v['f']
    if e > 0 and v['k'] > 8:
        for a in ('p', 'c', 'f'):
            v[a] *= v['k'] / e
    for a, b in (('su', 'c'), ('sf', 'f')):
        if v[a] is not None:
            v[a] = min(v[a], v[b])
    v['g'] = md([o[3] for o in one if o[3]]); v['cnt'] = len(by)
    return v

FOODISH = r'크로플|와플|브레드|케이크|케익|롱$|쿠키|스콘|머핀|크루아상|크로와상|크로와|베이글|샌드위치|토스트|파니니|도넛|도너츠|빵|빙수|아이스크림|젤라또|소프트|핫도그|떡|번$|만두|호두과자|크룽지|누룽지|카스텔라|카스테라|[휘피]낭시에|브라우니|바게트|만쥬|과자|타르트|꽈배기|쿠아망|몽블랑|츄러스|추러스|파이$|버터바|슈$|마들렌|인절미|경단|송편|약밥'
FOODSHAPE = SHAPE.index(('cafe', r'크로플'))  # 여기부터가 먹는 것의 꼴
TEA0 = re.compile(r'녹차|캐모마일|캐머마일|카모마일|페퍼민트|루이보스|얼그레이|히비스커스|브렉퍼스트|보이차|우롱|다[즐질]링|홍차|자스민|재스민|허브티|허브차|보리차|메밀차|둥굴레|옥수수수염')
SWEET = re.compile(r'라떼|라테|밀크|크림|꿀|허니|레몬|자몽|유자|청귤|스무디|프라페|쉐이크|셰이크|에이드|복숭아|피치|시럽|버블|블랙티|펀치|사과|애플|오렌지|베리|망고|아이스티|빙수|케이크|빵|롤|아이스크림|프레치노|슈페너')


def by_name(cat, name):
    """같은 이름 → 같은 꼴의 이름. (값, 근거 글)"""
    fam, key = FAM[cat], bare(name)
    if fam == 'cafe' and TEA0.search(name) and not SWEET.search(name):  # 달지 않은 우린 차 — '티 · 차' 꼴의 가운데 값은 유자차 쪽이라 부풀려진다
        key = '캐모마일'
    if len(key) >= 2:
        v = pool_get(POOL[fam].get(key, []), fam, name)
        if v:
            return v, f"같은 이름 '{key}' {v['cnt']}곳"
    food = fam == 'cafe' and re.search(FOODISH, name)
    for i, (f, pat) in enumerate(SHAPE):
        if f == fam and re.search(pat, key) and (not food or i >= FOODSHAPE):
            rows = [r for k, rs in POOL[fam].items() if re.search(pat, k) for r in rs]
            v = pool_get(rows, fam, name)
            if v:
                return v, f"'{pat.split('|')[0]}' 꼴 {v['cnt']}곳"
    return None, ''


# ── 이름 규칙 ──
RULES = []
for ln in io.open(os.path.join(HERE, 'rules.txt'), encoding='utf-8'):
    ln = ln.rstrip('\n')
    if not ln.strip() or ln.startswith('#'):
        continue
    pat, kind, parts, opt = ([x.strip() for x in ln.split(';')] + [''])[:4]
    parts = [(p.split(':')[0], float(p.split(':')[1])) for p in parts.split('+')]
    o = dict((x.split('=') + [True])[:2] for x in opt.split())
    RULES.append((re.compile(pat), kind, parts, o, pat))
COUNT = re.compile(r'(?<![\d.])(\d{1,2})\s*(?:개|pcs?|p|pieces?|알|피스|조각|꼬치|구|점|마리|줄|ps)(?![a-z가-힣])', re.I)
GRAM = re.compile(r'(?<![\d.])(\d{2,4})\s*(?:g|그램)(?![a-z])', re.I)
DROP = re.compile(r'세트|셋트|SET\b|콤보|패키지|코스|무한리필|이용권|추가|리필|곱빼기|소스|음료|콜라|사이다|환타|주류|소주|맥주|생맥|막걸리|하이볼|와인|사케|칵테일|선물|상품권|굿즈|원두|드립백|스틱커피|MD|텀블러|키즈|어린이|쿠폰|포장용|사리$|사이즈업|변경|커스텀', re.I)

# ── 치킨집 — 이름이 맛 이름뿐인 메뉴가 많다. 부위(무게)와 맛(묶음)을 따로 읽는다. 무게는 첫 표의 치킨집과 같다: 외식표 후라이드 한 마리 870g · 순살 520g · 윙 530g · 콤보 650g · 다리 640g · 구이 600g ──
SIDE_AT_CHICKEN = re.compile(r'떡볶이|떡뽀끼|샐러드|감자|포테이토|프라이즈|감튀|치즈볼|치즈스틱|치즈볼|소떡|떡꼬치|골뱅이|탕$|탕(?!수)|국$|면$|우동|파스타|스파게티|밥|만두|똥집|모래집|근위|닭발|오돌뼈|버거|핫도그|치킨무|너겟|너깃|김말이|어묵|오뎅|계란|황도|먹태|노가리|오징어|쥐포|한치|육포|나쵸|나초|쏘시지|소시지|소세지|피자|돈까스|새우|고로케|츄러스|꽈배기|호떡|아이스크림|족발|보쌈|곱창|막창|두부|전$|찜닭|닭갈비|오리(?!지|엔)|쫄|뱅이|퀘사디아|화히타|튀김$(?<!닭튀김)|꼬치|껍질|코울슬로|콘치즈|콘버터|스프|빵|떡$|어포|황태|과일|회$|무침|볶음$')
PART = [(r'콤보', 650), (r'윙|봉(?!구)|날개', 530), (r'순살|텐더|안심|찹스|강정|스틱|큐브|팝콘|가슴살|한입', 520), (r'닭다리|다리살|통다리|북채|(?<!순)다리', 640)]
GRILL = re.compile(r'구이|바[베비]큐|BBQ|로스트|숯불|훈제|직화|그릴|장작|참숯|화덕|전기|구운|베이크|오븐(?!.*후라이드)', re.I)
TASTE = [(r'반반|양반후반|후반양반', None), (r'파닭|파채|파\s*치킨', '치킨_파닭'), (r'마늘|갈릭|알리오', '치킨_마늘'), (r'마요|크림|투움바|슈프림|요거트|로제|어니언(?!스노|시즈닝)|양파|타르타르|랜치|허니머스타드|까르보', '치킨_마요'),
         (r'치즈|시즈닝|뿌|가루|스노|콘소메|커리|카레|파우더|체다|파마산|인절미|눈꽃|치토스|콘스프', '치킨_시즈닝'), (r'간장|소이|데리|오리엔탈|간지|유자', '치킨_간장'),
         (r'매운|불|핫|고추|청양|레드|스파이|땡초|마라|볼케이노|매콤|화끈|양념치킨\(매|칠리|얼큰|할라', '치킨_매운양념'), (r'강정|깐풍|양념|허니|꿀|달콤|케[찹첩]|스[위윗]트|올리고당|칸풍|탕수|스모크', '치킨_양념'),
         (r'후라이드|프라이드|크리스피|바삭|오리지[널날]|크런치|클래식|통닭|치킨|닭$|닭튀김|닭다리|텐더|윙|봉|순살', '치킨_후라이드')]
def chicken(it):
    """치킨집의 치킨 한 줄 → 규칙과 같은 꼴. 치킨이 아니면(사이드 · 안주) None — rules.txt 가 읽는다"""
    n = sq(re.sub(r'\([^)]*\)', '', it['n'])) or sq(it['n']); t = n + ' ' + sq(it.get('d') or '')
    if SIDE_AT_CHICKEN.search(n) or re.search(r'사이드|안주|식사|분식|음료|주류|디저트|스낵', it.get('c') or ''):
        return None
    w, src = next(((w, p) for p, w in PART if re.search(p, sq(it['n']) + sq(it.get('c') or ''))), (870, '한 마리'))
    if re.search(r'(옛날|시장|가마솥|두마리|전기|누룽지)?통닭$', n) and not re.search(r'양념|간장|마늘|파|치즈|순살', n):
        return 'm', [('통닭', 100)], {'h': True, 'raw': '통닭', 'plain': True}, '통닭', 'n'
    w = w / 2 if re.search(r'반\s?마리', it['n']) else w
    taste = next((g for p, g in TASTE if re.search(p, n)), 0) or next((g for p, g in TASTE if re.search(p, t)), 0)
    if GRILL.search(n + ' ' + (it.get('c') or '')) and not re.search(r'후라이드|크리스피', n):
        g = '치킨_숯불양념' if re.search(r'양념|매운|매콤|불닭|핫|고추|레드|간장|데리|갈비|바[베비]큐|BBQ|마늘|갈릭|칠리', n, re.I) else '치킨_숯불소금' if re.search(r'소금|숯불|참숯|직화', n + (it.get('c') or '')) else '치킨_훈제'
        return 'm', [(g, 400 if w == 520 else 600)], {'raw': g, 'w': True}, src, 'n'
    if re.search(r'반반|양반후반|후반양반', n):
        return 'm', [('치킨_후라이드', w / 2), ('치킨_양념', w / 2)], {'w': True}, src, 'n'
    if not taste:
        taste, src = '치킨_양념', src + ' · 맛을 못 읽어 양념으로'
    return 'm', [(taste, w)], {'raw': taste, 'w': True}, src, 'n'

PUB = set(load('kinds.json')['술집'])
AND = re.compile(r'(?<=[가-힣]{2})(와|과)(?=[가-힣]{2})(?<!사과)(?<!약과)(?<!유과)(?<!한과)(?<!모과)(?!사비|사라비|규|인|플|일|자|카|메기)')


def by_rule(it):
    """이름 → 설명 → 분류 순으로 규칙을 찾는다.
    우리말 음식 이름은 뒤가 종류다('국수나무알밥' = 알밥, '김치찌개돈까스' = 돈까스) — 이름에서는 가장 뒤에서 끝나는 것, 그중 가장 길게 맞는 규칙.
    설명 · 분류에서는 먼저 적힌 것. 규칙의 last 는 다른 것이 하나도 안 맞을 때만"""
    for where in ('n', 'd', 'c'):
        t = sq(re.sub(r'\([^)]*\)|\[[^\]]*\]', '', it.get(where) or '')) or sq(it.get(where) or '')
        if not t:
            continue
        best = None
        for i, (pat, kind, parts, o, src) in enumerate(RULES):
            # 두 음식을 묶은 이름('오돌뼈&주먹밥')은 앞의 것이 주인공 — '&'를 걸쳐 맞는 규칙이 있으면 그것 먼저
            for m in pat.finditer(t):
                if m.end() == m.start():
                    continue
                cut = min((t.index(x) for x in '&+' if x in t), default=len(t))
                if where == 'n' and cut == len(t):  # '앵그리버드와감자' · '소시지와 감자' — 앞이 주인공(와사비 · 사과 · 과자의 와 · 과는 아니다)
                    a = AND.search(t)
                    cut = a.start() if a else cut
                head = 0 if where != 'n' else 2 if m.start() < cut < m.end() else 1 if m.end() <= cut else 0
                k = (not o.get('last'), head, m.end() if where == 'n' else -m.start(), m.end() - m.start(), -i)
                if best is None or k > best[0]:
                    best = (k, (kind, parts, o, src, where))
        if best:
            return best[1]
    return None


def est_row(it, cat, refs, cup):
    """추정 한 줄 → (줄, 근거 글) 또는 (None, 까닭)"""
    n, text = it['n'], f"{it['n']} {it.get('d') or ''}"
    rd = re.sub(*it['sub'], n) if it.get('sub') else n  # 규칙이 읽을 이름 — 화면에는 메뉴판 이름 그대로 적는다
    rd = rd.replace('규돈부리', '규동').replace('돈부리', '덮밥')
    r1 = lambda a, d=1: None if a is None else (round(a, d) if d else int(round(a)))
    row = lambda nm, v, g, kind, fl: [nm, M.soft(v['k']), None, int(round(g)), kind, fl, [r1(v['c']), r1(v['f']), r1(v['su']), r1(v['sf']), r1(v['na'], 0), 3, r1(v['p'])]]
    if cat not in FAM and re.search(r'버거$', sq(re.sub(r'\([^)]*\)', '', n))) and 'fix' not in it:  # 치킨집 · 분식집의 버거는 버거 브랜드의 같은 이름 · 같은 꼴로
        cat = 'burger'
    if cat in FAM and re.search(r'제로|슈가프리|무가당|0\s?kcal', n, re.I):  # 단맛을 뺀 음료를 같은 이름의 단 음료 값으로 적지 않는다
        return None, '제로 음료는 값을 모름'
    if cat in FAM and 'fix' not in it:
        v, why = by_name(cat, rd)
        if v:
            vol = it.get('ml') or it.get('g') or (cup if FAM[cat] == 'cafe' and not re.search(FOODISH + '|에스프레소', n) else None) or v['g']
            if not vol:
                return None, '용량을 모름'
            if it.get('h'):
                vol = 100
            total = {a: None if v.get(a) is None else v[a] * vol / 100 for a in M.COL}
            drink = FAM[cat] == 'cafe' and (it.get('ml') or (cup and vol == cup) or not re.search(FOODISH, rd))
            kind = 'd' if drink else 'm' if cat in ('pizza', 'burger', 'sandwich') or re.search(r'샌드위치|토스트|파니니|베이글', n) else 't'
            return row(n, total, vol, kind, 'h' if it.get('h') else 'w' if cat == 'pizza' else 'l' if drink else ''), f"{why} × {vol:.0f}"
    if 'fix' in it:  # 손으로 고친 줄 — [[묶음, 그램], …], o 는 규칙과 같은 옵션
        hit = ('m', [tuple(x) for x in it['fix']], it.get('o') or {}, '', 'n')  # 셋째 값은 브랜드가 공개한 100g 당 열량
    else:
        hit = (cat == 'chicken' and chicken({**it, 'n': rd})) or by_rule({'n': rd} if cat in FAM else {**it, 'n': rd})  # 카페의 설명 · 분류에는 재료 말이 많아 이름으로만
        # 두 음식을 묶은 정식('국수 + 돈까스') — 앞의 것은 1인분, 곁들임은 절반
        if '+' in (it.get('d') or '') and (not hit or hit[4] != 'n' or re.search(r'정식$|세트$', sq(n))):
            two = [h for h in (by_rule({'n': x}) for x in re.sub(r'\([^)]*\)', '', it['d']).split('+')[:3]) if h and h[4] == 'n']
            if len(two) > 1:
                hit = ('m', two[0][1] + [(p[0], p[1] if p[0] == '쌀밥' else p[1] / 2) for h in two[1:] for p in h[1]], {'w': True} if two[0][2].get('w') else {}, '묶음', 'n')
        # 두 음식을 묶은 이름('떡볶이&순살후라이드&감자튀김' · '소시지와 감자') — 앞의 것은 그대로, 뒤의 것은 절반
        bare = re.sub(r'\([^)]*\)', '', rd)
        segs = re.split(r'\s*[&+]\s*', bare) if re.search('[&+]', bare) else [x for i, x in enumerate(AND.split(sq(bare))) if i % 2 == 0]
        if hit and hit[4] == 'n' and cat != 'chicken' and 1 < len(segs) < 5 and not it.get('g'):
            each = [by_rule({'n': x}) for x in segs]
            if each[0] and each[0][3] == hit[3] and each[0][1] == hit[1]:
                more = [(p[0], p[1] if p[0] == '쌀밥' else p[1] / 2) for h in each[1:] if h and h[4] == 'n' for p in h[1]]
                hit = (hit[0], hit[1] + more, {k: x for k, x in hit[2].items() if k in ('w', 'rice')}, hit[3], 'n') if more else hit
    if not hit:
        return None, '맞는 규칙이 없음'
    kind, parts, o, src, where = hit
    if '꼬마' in rd and parts[0][0].startswith('김밥') and 'fix' not in it:  # 꼬마김밥은 맛이 달라도 한 접시 200g
        parts = [(parts[0][0], 200)] + parts[1:]
    if re.match(r'\(?미니', rd) and parts[0][1] >= 400 and 'fix' not in it and not it.get('g'):  # '미니우동' 은 한 그릇의 절반
        parts = [(p[0], p[1] / 2, *p[2:]) for p in parts]
    if re.search(r'컵(떡볶이|볶이|라볶이)', sq(rd)) and 'fix' not in it and not it.get('g'):  # 카페의 컵떡볶이
        parts = [(parts[0][0], 200)]
    if re.search(r'1/2|½|반\s?마리', n) and cat != 'chicken' and not it.get('g'):
        parts = [(p[0], p[1] / 2, *p[2:]) for p in parts]
    g, per = it.get('g') or next((float(x) for x in GRAM.findall(text)), None), max(1, it.get('for') or 1)
    cnt = next((int(x) for x in COUNT.findall(text)), None)
    flags, nm, sure = '', n, True
    if it.get('h'):  # 뷔페처럼 정해진 1인분이 없는 곳 · 무게를 알 수 없는 것은 100g 당으로만
        flags, o = 'h', {**o, 'plain': not o.get('h')}
        parts = [(p[0], p[1] * 100 / sum(x[1] for x in parts), *p[2:]) for p in parts]
    elif g and g >= 30:
        if o.get('raw'):
            parts = [(o['raw'], g)]
        elif len(parts) == 1:
            parts = [(parts[0][0], g)]
        # 여러 묶음이면 메뉴판 그램은 고기 무게다 — 첫 묶음만 바꾼다
        else:
            parts = [(parts[0][0], g)] + parts[1:]
    elif o.get('n') and cnt:
        parts = [(parts[0][0], cnt * float(o['n']))] + parts[1:]
    elif o.get('h'):
        flags = 'h'
        parts = [(p[0], p[1] * 100 / sum(x[1] for x in parts), *p[2:]) for p in parts]  # 100g 당으로 보이는 줄은 값도 100g 만큼
    elif per > 1:
        parts = [(p[0], p[1] * per, *p[2:]) for p in parts]
    if o.get('rice') and cat != 'pub' and per == 1 and 'h' not in flags and not (g and o.get('raw') and g > 350):
        parts = parts + [('쌀밥', 210)]
        nm = nm if re.search(r'공[기깃]밥|정식|백반|\+밥', nm) else nm + ' (공깃밥 포함)'
    v, total = refs.sum(parts)
    if 'h' in flags and not o.get('plain') and kind == 'm' and not re.search(r'구운|100g', nm):
        nm += ' (구운 것)'
    if 'h' not in flags and (o.get('w') or per > 1) and (per > 1 or v['k'] >= 700):
        flags += 'w'
    LAST['key'] = max([p for p in parts if p[0] != '쌀밥'] or parts, key=lambda p: refs.get(p[0])['k'] * p[1])[0]
    if it.get('k') == 'd':
        flags += 'l'  # 마시는 것은 ml 로 보인다
    return row(nm, v, 100 if 'h' in flags else total, it.get('k') or kind, flags), f"{'+'.join(f'{p[0]} {p[1]:.0f}g' for p in parts)}" + ('' if where == 'n' else f' ({where}로 찾음)') + (' ?맛' if '못 읽어' in src else '')


def off_row(it, cat):
    """공식 숫자가 있는 줄"""
    # 100g 당 값이고 한 그릇 무게도 공식 화면에 있으면 그 무게만큼으로 바꾼다(100g 값을 한 그릇으로 알고 담지 않게)
    w = it.get('ml') or it.get('g')
    if it.get('per100') and w:
        it = {**it, 'per100': False, **{a: it[a] * w / 100 for a in ('kcal', 'p', 'su', 'sf', 'na', 'carb', 'f') if it.get(a) is not None}}
    g, k = w or 0, it.get('k')
    if not k:
        nm = it['n']
        k = 'd' if it.get('ml') or (FAM.get(cat) == 'cafe' and not re.search(FOODISH, nm) and re.search(r'라떼|라테|아메리카노|에이드|스무디|티$|차$|커피|프라페|쥬스|주스|콜드브루|모카|에스프레소|마끼아또|요거트|쉐이크|셰이크|밀크|초코$|ICE|HOT', nm)) else 't' if FAM.get(cat) == 'cafe' else 'm'
    r1 = lambda a, d=1: None if a is None else (round(a, d) if d else int(round(a)))
    c, fat, p = it.get('carb'), it.get('f'), it.get('p')
    nut = [r1(c), r1(fat), r1(it.get('su')), r1(it.get('sf')), r1(it.get('na'), 0), 0]
    fl = ('h' if it.get('per100') else '') + ('l' if it.get('ml') else '') + ('w' if (it.get('for') or 1) > 1 or cat == 'pizza' and not it.get('per100') and it['kcal'] >= 900 else '')
    row = [it['n'], round(it['kcal']), r1(p), 100 if it.get('per100') else round(g), k]
    return row + [fl, nut] if any(a is not None for a in nut[:5]) else row + ([fl] if fl else [])


if __name__ == '__main__':
    refs = Refs()
    fix = load('fix.json') if os.path.exists(os.path.join(HERE, 'fix.json')) else {}
    brands, log, stat = [], [], collections.Counter()
    for fn in sorted(os.listdir(os.path.join(HERE, 'menus'))):
        d = load('menus', fn); f = fix.get(d['n'], {}); out, seen = [], set()
        cup = next(iter((d.get('cup') or {}).values()), None)
        cup = cup if isinstance(cup, (int, float)) else None
        for it in d['items']:
            for rx, opt in f.items():  # '/정규식' 은 이름이나 '분류:…' 에 맞는 줄 모두에
                if rx[0] == '/' and it['n'] not in f and re.search(rx[1:], f"{it['n']} 분류:{it.get('c') or ''}"):
                    it = {**it, **opt}
            it = {**it, **f.get(it['n'], {})}
            n = it['n'] = re.sub(r'\s+', ' ', (it.get('as') or it['n']) + it.get('tail', '')).strip()
            if it.get('drop') or sq(n) in seen or it.get('c') == '재료':  # 마라탕집의 100g 재료는 완성 메뉴가 아니다
                stat['뺀 줄'] += 1; continue
            if it.get('kcal') is not None and (it['kcal'] > 0 or it.get('p') is not None):
                r, why = off_row(it, d['cat']), '공식'
            elif DROP.search(n) and 'fix' not in it:
                log.append((d['n'], n, '빼는 말')); stat['빼는 말'] += 1; continue
            else:
                LAST['key'] = None
                r, why = est_row(it, 'pub' if d['n'] in PUB else it.get('cat') or d['cat'], refs, cup)
            if not r:
                log.append((d['n'], n, why)); stat['못 넣은 줄'] += 1; continue
            if why != '공식' and LAST['key']:
                BASE[d['n'], r[0]] = LAST['key']
            seen.add(sq(n)); out.append(r); stat['공식 줄' if why == '공식' else '추정 줄'] += 1
            if d['n'] in SHOW:
                print(f"{r[0]}|{r[1]}|{r[3]}{r[4]}{r[5] if len(r) > 5 else ''}|{why}")
        if d['n'] in SHOW:
            print('==', d['n'], len(out), '/', len(d['items']))
        off = sum(1 for r in out if len(r) < 7 or r[6][5] != 3)
        if len(out) >= (2 if d.get('whole') else 4):  # whole: 공식 메뉴가 원래 두셋뿐인 곳
            brands.append({'n': d['n'], 'c': d['cat'], 's': 'm' if d.get('nut') == 'mfds' else 'o' if off * 2 > len(out) else 'e', 'r': d['read'], 'i': out})
        else:
            log.append((d['n'], '—', f'메뉴 {len(out)}개뿐이라 브랜드를 넣지 않음'))
    print('브랜드', len(brands), '메뉴', sum(len(b['i']) for b in brands), dict(stat))
    if os.environ.get('MORE_OUT'):  # 검수용 — 브랜드마다 넣은 줄과 못 넣은 줄
        json.dump([brands, log], io.open(os.path.join(os.environ['MORE_OUT'], 'stage1.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    if '--write' not in sys.argv:
        sys.exit()

    # ── 무기질 · 비타민: 첫째 표와 같은 규칙(micro.py). 번호는 첫째 표의 것을 그대로 쓰고, 거기 없는 종류만 뒤에 잇는다 ──
    import micro
    src = io.open(os.path.join(UP, 'gen_brands.py'), encoding='utf-8').read()
    G = {'__name__': 'gen_brands_part'}
    argv, sys.argv = sys.argv, ['gen_brands.py', os.path.join(SRC, 'food_15100070.csv'), '/nonexistent', '/dev/null']
    keep, sys.stdout = sys.stdout, io.StringIO()
    exec(compile(src[:src.index('\ndef ', src.index('stats.append('))], 'gen_brands.py', 'exec'), G)
    sys.argv, sys.stdout = argv, keep
    F = list(csv.DictReader(open(os.path.join(SRC, 'food_15100070.csv'), encoding='utf-8-sig', newline='')))
    tmp = {'brands': brands, 'dishes': [], 'staples': {}}
    micro.attach(tmp, F, SRC, G['by_brand'], G['norm'], G['clean_name'], stat, lambda b, it: refs.kinds(BASE[b['n'], it[0]]) if (b['n'], it[0]) in BASE else None)
    old, new, mb = guide['micro'], tmp['micro'], len(guide['micro']['t'])
    assert old['k'] == new['k']
    to, mt, mn = {}, [], []
    for i, (n, v) in enumerate(zip(new['n'], new['t'])):
        if n in old['n']:
            to[i] = old['n'].index(n)
            assert old['t'][to[i]] == v, f'첫째 표와 값이 다른 종류: {n}'
        else:
            to[i] = mb + len(mt); mt.append(v); mn.append(n)
    for b in brands:
        for r in b['i']:
            if len(r) > 7:
                r[7] = to[r[7]]

    # ── 업종 — 매장이 많은 곳부터 ──
    kinds, stores = load('kinds.json'), load('stores.json')
    at = {n: k for k in kinds['order'] for n in kinds.get(k, [])}
    group = collections.defaultdict(list)
    for b in guide['brands'] + brands:
        k = at.get(b['n']) or KIND_OF_CAT.get(b['c'])
        assert k, f"업종을 정하지 않은 브랜드: {b['n']}"
        group[k].append(b['n'])
    out = [[k, sorted(group[k], key=lambda n: (-stores.get(n, 0), n))] for k in kinds['order'] if group[k]]
    names = [n for _, v in out for n in v]
    assert len(names) == len(set(names)) == len(guide['brands']) + len(brands), '이름이 겹치는 브랜드'

    import time
    more = {'v': time.strftime('%Y-%m-%d'), 'mb': mb, 'mt': mt, 'mn': mn, 'brands': brands}
    for fn, o in (('eatMore.json', more), ('eatKinds.json', out)):
        t = json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '\n'
        io.open(os.path.join(REPO, 'src', 'data', fn), 'w', encoding='utf-8', newline='\n').write(t)
        print(fn, len(t.encode('utf-8')))
