# -*- coding: utf-8 -*-
"""식사 가이드 데이터 1단계 — 식약처 CSV(외식 프랜차이즈 · 외식 일반) + 브랜드 공식 표 → eat_stage1.json

python -I -X utf8 gen_brands.py <food_15100070.csv> <brand_official 폴더> <out.json>

원칙: 숫자는 전부 원본 표에서 계산한다(1회 제공 = 100g당 × 식품중량). 기억으로 채우는 값 없음.
"""
import csv, io, json, re, sys, collections, unicodedata

CSV, OFFICIAL, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
rows = list(csv.DictReader(open(CSV, encoding='utf-8-sig', newline='')))


def num(s):
    s = (s or '').strip().replace(',', '')
    try:
        return float(s)
    except ValueError:
        return None


def weight(s):
    """'201g' / '355ml' → (201.0, False) / (355.0, True)"""
    s = (s or '').strip()
    m = re.match(r'^([0-9.]+)\s*(g|ml)$', s, re.I)
    if not m:
        return None, False
    return float(m.group(1)), m.group(2).lower() == 'ml'


def norm(s):
    return re.sub(r'[^0-9a-z가-힣]', '', unicodedata.normalize('NFKC', s).lower())


DRINK = {'커피', '라떼', '스무디', '에이드', '과ㆍ채주스', '밀크티/버블티', '밀크티', '홍차', '허브차', '기타차', '녹차', '우롱차',
         '유자차', '자몽차', '자몽홍차', '레몬차', '아이스티', '요구르트(액상)', '탄산음료', '코코아', '쉐이크', '두유', '우유',
         '생강차', '대추차', '쌍화차', '식혜', '수정과', '매실차', '보이차', '과ㆍ채음료', '혼합음료', '이온음료', '탄산수',
         '핫초코', '초콜릿음료', '곡물차', '미숫가루', '율무차', '오미자차', '모과차', '레몬홍차', '복숭아홍차', '차'}
MAIN = {'버거', '햄버거', '샌드위치', '또띠아', '피자', '닭튀김', '닭다리튀김', '닭다리구이', '닭구이', '스파게티', '오븐스파게티',
        '볶음밥', '김치 볶음밥', '덮밥', '김밥', '우동', '돈가스', '샐러드', '스테이크', '리소토/리조또', '그라탕', '토스트', '핫도그',
        '돼지갈비구이', '파스타', '라자냐', '도시락', '비빔밥', '오므라이스', '카레라이스', '브리또', '타코', '랩'}
SIDE = {'감자튀김', '치즈스틱', '치즈볼', '오징어튀김', '새우튀김', '떡강정', '멘보샤', '어묵국(어묵탕)', '닭발구이', '닭모래집튀김',
        '우유튀김', '북어튀김', '카레소스', '떡볶이', '너겟', '수프', '스프', '옥수수', '코울슬로', '양파튀김', '고구마튀김', '만두'}

CAT_BY_PREFIX = [
    ('pizza', {'피자'}),
    ('burger', {'버거', '햄버거'}),
    ('chicken', {'닭튀김', '닭다리튀김', '닭다리구이'}),
    ('cafe', DRINK),
]
# 이름을 하나로 합칠 브랜드(같은 곳의 두 표기)
ALIAS = {'매머드 익스프레스': '매머드익스프레스', '던킨도너츠': '던킨', '제너시스 BBQ': '비비큐', '반올림피자샵': '반올림피자',
         '요거트아이스크림의 정석': '요거트아이스크림의정석'}
# 조리 세트(밀키트) 회사 — 식당이 아니다
SKIP = {'GS 리테일 심플리쿡', '프레시지', 'HY 잇츠온', 'CJ 쿡킷', '신세계푸드 피코크'}
# 공식 표를 쓰는 브랜드(식약처 표는 빠진 이름만 보탠다)
OFFICIAL_BRANDS = {'맥도날드', '버거킹'}
MIN_ITEMS = 12
CAP = 120


def clean_name(food):
    parts = [p.strip() for p in food.split('_') if p.strip() and p.strip() != '간편조리세트']
    if len(parts) >= 2:
        return re.sub(r'\s+', ' ', ' '.join(parts[1:])), parts[0]
    return re.sub(r'\s+', ' ', parts[0]), parts[0]


SWEET = {'아이스크림', '빙수', '팥빙수', '케이크', '도넛', '파이/만주', '마카롱', '비스킷/쿠키/크래커', '와플', '크로플', '츄러스', '타르트',
         '머핀', '스콘', '카스텔라', '롤빵', '푸딩', '젤리', '초콜릿', '찹쌀떡', '약과', '번', '브라우니', '파이'}
CAT_FORCE = {'굽네치킨': 'chicken', '커피빈': 'cafe', '자담치킨': 'chicken', '치킨플러스': 'chicken', '호식이두마리치킨': 'chicken'}
DROP = {'또래오래'}  # 치킨집인데 표에는 피자 100g 값만 있다

# ── 12/21 검증: 원자료 자체가 말이 안 되는 줄을 거른다(옮긴 값은 원자료와 같았다) ──
FIXLOG = []  # (브랜드, 이름, 무엇을 했나)
# 이름으로 종류를 바로잡는다 — (브랜드 또는 None=전체, 정규식, 종류)
KIND_FIX = [
    (None, r'\bSET\b|세트$| 세트 ', 'e'),
    ('요거프레소', r'베리마테', 'd'), ('롤링핀', r'피자', 'm'), ('던킨', r'베이글피자', 'm'),
    ('피자알볼로', r'샐러드', 's'),
]
# 공식표 브랜드 — 이름으로 종류를 바로잡는다
OFF_KIND_FIX = {
    '샐러디': [(r'^\(베이스\)', 'b'), (r'^치즈 오믈렛$|^올리브오일 치아바타$', 's')],
    '버거킹': [(r'아포가토', 't')],
    '맥도날드': [(r'스낵랩', 's')],
}
# 공식표 브랜드에 식약처 줄을 보탤 때 빼는 것 — 공식 메뉴와 겹치는데 값이 다르거나, 공식표에 없는 옛 메뉴
EXTRA_DROP = {
    '맥도날드': {'감자튀김', '치킨너겟', '닭고기또띠아샌드위치', '케이준비프 스낵랩', '스파이시치킨 스낵랩'},
    '버거킹': {'치킨너겟'},
}
# 카페 · 베이커리에서 분류명이 음료가 아니어도 이름이 음료이고 양이 300 이상이면 음료(꿀과실차 · 뱅쇼 · 콤부차 …)
DRINKWORD = re.compile(r'(차|티)(\s|\(|$)|뱅쇼|라떼|라테|에이드|주스|쥬스|스무디|프라페|프라푸치노|아메리카노|콜드브루|에스프레소|마키아또|카푸치노|밀크티|쉐이크|셰이크|드링크|블랜딩|블렌디드|마시빙|식혜|수정과|미초|선식|핫초코|아이스초코|커피(\s|\(|$)|모카(\s|\(|$)|요거트드링크')
BAKEWORD = re.compile(r'케이크|케익|쿠키|빵|브레드|마카롱|타르트|파이|스콘|머핀|도넛|도너츠|와플|크로플|크루아상|크로와상|샌드|베이글|빙수|아이스크림|젤라또|푸딩|초콜릿|롤|떡|칩|크레이프|티라미수|브라우니|휘낭시에|마들렌|토스트|파니니|핫도그|바움쿠헨|카스테라|슈$|잼|시럽|파우더|원두|캡슐|스틱|티백|세트|젤리|캔디|사탕|다쿠아즈|쇼콜라|치즈볼|츄러스|프레첼|프렛즐|번$|바$')
PROTEIN_OK = re.compile(r'프로틴|단백질|닭가슴살|치킨|계란|에그')


def sane(b, cat, prefix, name, kind, kcal, p, g, flags):
    """(쓸지, 단백질) — 물리적으로 불가능한 값은 줄을 빼고, 단백질만 이상하면 단백질을 비운다."""
    dens = kcal / g if g else 0
    if dens > 9.2:
        FIXLOG.append((b, name, f'뺌: {dens:.1f}kcal/g — 순수 지방(9)보다 높다'))
        return False, p
    if kind in ('m', 's') and dens > 5.0:
        FIXLOG.append((b, name, f'뺌: {dens:.1f}kcal/g — 식사 메뉴로 불가능'))
        return False, p
    if prefix == '피자' and 'h' not in flags and dens < 1.3:
        FIXLOG.append((b, name, f'뺌: 피자인데 {dens:.2f}kcal/g({round(g)}g · {round(kcal)}kcal)'))
        return False, p
    if p is not None and kcal > 0:
        why = None
        if p * 4 > kcal * 1.3:
            why = '단백질 열량이 전체 열량보다 많다'
        elif cat in ('cafe', 'bakery') and p >= 15 and p * 4 > kcal * 0.5 and not PROTEIN_OK.search(name):
            why = '카페 · 베이커리 메뉴인데 열량의 절반 넘게 단백질'
        elif prefix in ('버거', '햄버거') and g and p / g > 0.22:
            why = f'버거인데 100g당 단백질 {p / g * 100:.0f}g'
        if why:
            FIXLOG.append((b, name, f'단백질 비움({round(p, 1)}g): {why}'))
            p = None
    return True, p


def kind_of(prefix, cat):
    if prefix in DRINK:
        return 'd'
    if prefix in SWEET:
        return 't'
    if cat == 'burger' and (prefix.startswith('닭') or prefix == '샐러드'):
        return 's'
    if prefix in MAIN:
        return 'm'
    if prefix in SIDE:
        return 's'
    return 't' if cat in ('cafe', 'bakery') else 's'


by_brand = collections.defaultdict(list)
for x in rows:
    b = x['업체명'].strip()
    if not b or b == '해당없음' or b in SKIP:
        continue
    by_brand[ALIAS.get(b, b)].append(x)

places = []
stats = []
mfds_items = {}
for b, rs in by_brand.items():
    pref = collections.Counter(x['식품명'].split('_')[0] for x in rs)
    cat = 'bakery'
    top = pref.most_common()
    for c, keys in CAT_BY_PREFIX:
        share = sum(n for k, n in top if k in keys) / len(rs)
        if share >= 0.45:
            cat = c
            break
    cat = CAT_FORCE.get(b, cat)
    if b in DROP:
        continue
    items, seen = [], set()
    for x in sorted(rs, key=lambda x: x.get('데이터생성일자', ''), reverse=True):  # 같은 이름이면 최근 줄
        k100, p100 = num(x['에너지(kcal)']), num(x['단백질(g)'])
        if k100 is None:
            continue
        w, ml = weight(x['식품중량'])
        base_ml = x['영양성분함량기준량'].strip().lower().endswith('ml')
        name, prefix = clean_name(x['식품명'])
        key = norm(name)
        if not key or key in seen:
            continue
        kind = kind_of(prefix, cat)
        if cat == 'burger' and '버거' in name:
            kind = 'm'  # 라이스버거처럼 분류명이 닭 · 샐러드여도 버거는 메인
        if cat == 'pizza' and (prefix.startswith('닭') or prefix == '샐러드') and (w is None or w < 350):
            kind = 's'  # 피자집의 윙 · 텐더 · 샐러드(조각 단위)는 곁들이
        for fb, pat, fk in KIND_FIX:
            if (fb is None or fb == b) and re.search(pat, name):
                kind = fk
        if kind == 't' and cat in ('cafe', 'bakery') and w and w >= 300 and DRINKWORD.search(name) and not BAKEWORD.search(name):
            kind = 'd'
            FIXLOG.append((b, name, '종류: 디저트 → 음료(이름 · 양)'))
        flags = ''
        if w is None or w == 100:
            # 1회 제공량을 모른다 → 100g(ml) 당 값
            kcal, p, g = k100, p100, 100
            flags += 'h'
        else:
            kcal, p, g = k100 * w / 100, (p100 * w / 100 if p100 is not None else None), w
            if kind == 'm' and ((prefix == '피자' and w >= 300) or (prefix.startswith('닭') and w >= 350)):
                flags += 'w'  # 한 판 · 한 마리 — 나눠 먹는 양
        if ml or base_ml:
            flags += 'l'
        if kcal > 8000 or kcal < 0:
            continue
        ok, p = sane(b, cat, prefix, name, kind, kcal, p, g, flags)
        if not ok:
            continue
        seen.add(key)
        items.append([name, round(kcal), (round(p, 1) if p is not None else None), round(g), kind, flags])
    pz = [it for it in items if it[4] == 'm' and '피자' in it[0] and 'h' not in it[5] and it[3] > 0]
    if cat == 'pizza' and len(pz) >= 5:
        med = lambda v: sorted(v)[len(v) // 2]
        dmed = med([it[1] / it[3] for it in pz])
        pp = [it[2] / it[1] * 100 for it in pz if it[2] is not None and it[1] > 0]
        if dmed < 1.5:
            FIXLOG.append((b, '(브랜드 전체)', f'뺌: 피자 열량 밀도 중앙값 {dmed:.2f}kcal/g — 중량 또는 열량이 틀린 자료'))
            continue
        if pp and med(pp) < 3.0:
            FIXLOG.append((b, '(브랜드 전체)', f'단백질 비움: 피자 100kcal당 단백질 중앙값 {med(pp):.1f}g(다른 브랜드 4~7g)'))
            for it in items:
                it[2] = None
    mfds_items[b] = items
    if b in OFFICIAL_BRANDS:
        continue
    if cat in ('cafe', 'bakery'):
        items = [it for it in items if 'h' not in it[5]]
    if len(items) < MIN_ITEMS:
        continue
    if len(items) > CAP:
        items.sort(key=lambda it: (len(it[0]), it[0]))
        items = items[:CAP]
    items.sort(key=lambda it: it[0])
    places.append({'n': b, 'c': cat, 's': 'm', 'i': items})
    stats.append((b, cat, len(items), sum(1 for it in items if 'h' in it[5]), sum(1 for it in items if it[2] is None)))


# ── 공식 표 ───────────────────────────────────────────────────────────────
def load(name):
    return json.load(io.open(f'{OFFICIAL}/{name}.json', encoding='utf-8'))


def off_item(x, kind, flags='', name=None):
    if x.get('kcal') is None:
        return None
    if x.get('chart_differs'):
        return None  # 공식 자료끼리 값이 달라 뺀다
    g = x.get('g')
    fl = flags + ('l' if x.get('g_unit') == 'ml' else '')
    p = x.get('protein')
    nm = re.sub(r'[®™]', '', name or x['name']).strip()
    nm = re.sub(r'\s+', ' ', nm)
    return [nm, round(x['kcal']), (round(p, 1) if p is not None else None), (round(g) if g else 0), kind, fl]


def add_official(n, cat, groups, read, extra_from_mfds=None):
    items, seen = [], set()
    for xs, kind, flags in groups:
        for x in xs:
            it = off_item(x, kind(x) if callable(kind) else kind, flags)
            if not it:
                continue
            for pat, fk in OFF_KIND_FIX.get(n, []):
                if re.search(pat, it[0]):
                    it[4] = fk
            k = norm(it[0])
            if k in seen:
                continue
            seen.add(k)
            items.append(it)
    n_m = 0
    if extra_from_mfds:
        for it in mfds_items.get(extra_from_mfds, []):
            k = norm(it[0])
            # 공식 표에 같은 이름(버거 · '버거' 뗀 이름)이 있으면 공식 값을 쓴다
            if k in seen or k.replace('버거', '') in {s.replace('버거', '') for s in seen}:
                continue
            if it[0] in EXTRA_DROP.get(n, ()):
                FIXLOG.append((n, it[0], '뺌: 공식 메뉴와 겹치거나 공식표에 없는 옛 메뉴(식약처 줄)'))
                continue
            seen.add(k)
            items.append(it[:5] + [it[5] + 'g'])  # g = 식약처 표에서 온 줄
            n_m += 1
    places.append({'n': n, 'c': cat, 's': 'o', 'r': read, 'i': items})
    stats.append((n, cat + '(공식)', len(items), n_m, sum(1 for it in items if it[2] is None)))


sub = load('subway')
_bf = []
for x in sub.get('breakfast', []):
    if '랩' in x['name'] and x.get('protein') == 8:
        FIXLOG.append(('서브웨이', x['name'], '뺌: 상세 페이지 단백질 8g 이 통합 표(16.9g)와 다르다(README)'))
        continue
    if x.get('chart_name') and x['chart_name'] != x['name']:
        FIXLOG.append(('서브웨이', x['name'], f"이름을 표 이름으로: {x['chart_name']}"))
        x = dict(x, name=x['chart_name'])
    _bf.append(x)
sub['breakfast'] = _bf
add_official('서브웨이', 'sandwich', [
    (sub['sandwiches'], 'm', ''), (sub['salads'], 'm', ''), (sub['wraps'], 'm', ''), (sub.get('breakfast', []), 'm', ''),
    (sub['breads'], 'b', ''), (sub['cheeses'], 'c', ''), (sub['sauces'], 'a', ''), (sub['extras'], 'x', ''),
    (sub['sides'], lambda x: 't' if ('쿠키' in x['name'] or '초코' in x['name'] or '케익' in x['name'] or '마카다미아' in x['name']) else ('a' if '케첩' in x['name'] else 's'), ''),
], sub['read'])

mc = load('mcdonalds')
add_official('맥도날드', 'burger', [
    (mc['burgers'], 'm', ''), (mc['mcmorning'], 'm', ''), (mc['sides'], lambda x: 'a' if '소스' in x['name'] else 's', ''), (mc['drinks'], 'd', ''), (mc['desserts'], 't', ''),
], mc['read'], extra_from_mfds='맥도날드')

bk = load('burgerking')


def bk_kind(x):
    n = x['name']
    if x.get('kind') == 'set' or re.search(r'세트|콤보|팩', n):
        return 'e'
    if re.search(r'패티$|슬라이스치즈|^롱베이컨|추가|교환|^머스타드$|베이컨잼', n):
        return 'x'
    if re.search(r'소스$|시즈닝$', n) and '+' not in n:
        return 'a'
    if re.search(r'아이스초코|핫초코', n):
        return 'd'
    if re.search(r'텐더$', n):
        return 's'
    if re.search(r'와퍼|버거|크루아상위치|크리스퍼|치킨킹|비프롱|롱치킨', n):
        return 'm'
    if '+' in n or re.search(r'프라이|너겟|어니언링|치즈스틱|해쉬|코울슬로|바삭킹|모짜볼|치즈볼|샐러드|슈림프|쉬림프|텐더|윙|스낵', n):
        return 's'
    if re.search(r'소스|시럽|케첩|드레싱|시즈닝|머스타드', n):
        return 'a'
    if re.search(r'콜라|스프라이트|환타|제로|아메리카노|커피|라떼|주스|에이드|미닛메이드|우유|생수|핫초코|아이스티|쉐이크|모카|카푸치노|워터|탄산', n):
        return 'd'
    if re.search(r'선데|아이스크림|파이|쿠키|브라우니|컵케이크|플로트|킹퓨전', n):
        return 't'
    return 'm'


add_official('버거킹', 'burger', [(bk['items'], bk_kind, '')], bk['read'], extra_from_mfds='버거킹')

sal = load('salady')
add_official('샐러디', 'salad', [
    (sal['salads'], 'm', ''), (sal['grain_bowls'], 'm', ''), (sal['noodle_bowls'], 'm', ''), (sal['protein_boxes'], 'm', ''),
    (sal['wraps'], 'm', ''), (sal['sandwiches'], 'm', ''), (sal['new'], lambda x: 's' if '스프' in x['name'] else 'm', ''),
    (sal['sides'], 's', ''), (sal['dressings'], 'a', ''), (sal['drinks'], 'd', ''),
    (sal['toppings_protein'], 'x', ''), (sal['toppings_veggie'], 'x', ''), (sal['toppings_crispy'], 'x', ''), (sal['sauce_mousse'], 'x', ''),
    (sal['bases'], 'b', ''),
], sal['read'])

hs = load('hansot')
add_official('한솥도시락', 'dosirak', [
    (hs['lunchboxes'], 'm', ''), (hs['bowls'], 'm', ''), (hs['new'], 'm', ''), (hs['sides_single'], 's', ''), (hs['snacks'], 's', ''),
], hs['read'])

# ── 일반 식당 메뉴(외식 1인분) ────────────────────────────────────────────────
ORIGINS = ['외식(분석함량)', '외식(재료량 기반 산출함량)', '가정식(분석 함량)']
generic = [x for x in rows if x['식품기원명'] in ORIGINS and (not x['업체명'].strip() or x['업체명'].strip() == '해당없음')]
gidx = collections.defaultdict(list)
for x in generic:
    gidx[norm(x['식품명'])].append(x)


A, R, H = '외식(분석함량)', '외식(재료량 기반 산출함량)', '가정식(분석 함량)'
# (묶음, 화면 이름, 식약처 식품명, 기원, 깃발) — 값은 그 줄의 100g당 × 그 줄의 식품중량
GENERIC = [
    ('ksoup', '김치찌개', '김치찌개', A, ''), ('ksoup', '된장찌개', '된장찌개_두부_호박', R, ''), ('ksoup', '순두부찌개', '순두부찌개_김치', H, ''),
    ('ksoup', '부대찌개', '부대찌개', A, ''), ('ksoup', '청국장찌개', '청국장찌개', R, ''), ('ksoup', '육개장', '육개장_소고기', R, ''),
    ('ksoup', '갈비탕', '갈비탕', R, ''), ('ksoup', '설렁탕(밥 별도)', '설렁탕', H, ''), ('ksoup', '곰탕', '곰탕', R, ''), ('ksoup', '삼계탕', '삼계탕', R, ''),
    ('ksoup', '순대국', '순대국', A, ''), ('ksoup', '돼지국밥', '국밥_돼지고기', A, ''), ('ksoup', '소고기국밥', '국밥_소고기', A, ''),
    ('ksoup', '콩나물국밥', '콩나물국밥', R, ''), ('ksoup', '굴국밥', '국밥_굴', A, ''), ('ksoup', '뼈해장국', '해장국_뼈다귀', A, ''),
    ('ksoup', '선지해장국', '해장국_선지', A, ''), ('ksoup', '황태해장국', '황태해장국', A, ''), ('ksoup', '추어탕', '추어탕', A, ''),
    ('ksoup', '동태찌개', '동태찌개', R, ''), ('ksoup', '닭볶음탕', '닭볶음탕', H, ''), ('ksoup', '소고기 샤브샤브', '샤브샤브_소고기', A, ''),
    ('ksoup', '떡국', '떡국_소고기_달걀', R, ''), ('ksoup', '만두국', '만두국', A, ''), ('ksoup', '떡만두국', '떡만두국', A, ''),
    ('ksoup', '곱창전골', '곱창전골_소고기', A, ''), ('ksoup', '두부전골', '두부전골', A, ''),
    ('krice', '비빔밥', '비빔밥', R, ''), ('krice', '돌솥비빔밥', '돌솥 비빔밥', R, ''), ('krice', '육회비빔밥', '육회비빔밥', R, ''),
    ('krice', '김치볶음밥', '김치 볶음밥_모듬', R, ''), ('krice', '오므라이스', '오므라이스', R, ''), ('krice', '카레라이스', '카레라이스_소고기', R, ''),
    ('krice', '회덮밥', '회덮밥', A, ''), ('krice', '참치덮밥', '덮밥_참치', A, ''), ('krice', '장어덮밥', '덮밥_장어', A, ''),
    ('krice', '제육덮밥', '덮밥_돼지고기(제육)', H, ''), ('krice', '불고기덮밥', '덮밥_불고기', H, ''), ('krice', '닭고기덮밥', '덮밥_닭고기', H, ''),
    ('krice', '오징어덮밥', '덮밥_오징어', H, ''), ('krice', '낙지덮밥', '덮밥_낙지', H, ''),
    ('krice', '참치죽', '참치죽', A, ''), ('krice', '게살죽', '게살죽', A, ''), ('krice', '전복죽', '전복죽', R, ''), ('krice', '호박죽', '호박죽', R, ''),
    ('kmeat', '삼겹살구이', '삼겹살구이', H, ''), ('kmeat', '돼지갈비구이', '돼지갈비구이', R, ''), ('kmeat', '소갈비구이', '소갈비 구이', R, ''),
    ('kmeat', '소불고기', '소불고기', H, ''), ('kmeat', '제육볶음', '제육볶음_채소', R, ''), ('kmeat', '닭갈비', '닭볶음(닭갈비)', A, ''),
    ('kmeat', '안동찜닭', '닭찜_안동찜닭', A, 'w'), ('kmeat', '족발', '족발', H, ''), ('kmeat', '소갈비찜', '갈비찜_소고기', A, ''),
    ('kmeat', '돼지등갈비찜', '돼지등갈비찜', A, ''), ('kmeat', '육회', '육회', R, ''), ('kmeat', '오징어볶음', '오징어볶음', R, ''),
    ('kmeat', '낙지볶음', '낙지볶음', R, ''), ('kmeat', '아귀찜', '아귀찜', A, ''), ('kmeat', '해물찜', '해물찜', A, ''),
    ('kmeat', '고등어구이', '고등어구이', R, ''), ('kmeat', '물회', '물회', A, ''), ('kmeat', '파전', '파전', A, ''),
    ('noodle', '물냉면', '물냉면', R, ''), ('noodle', '비빔냉면', '비빔냉면', R, ''), ('noodle', '열무냉면', '냉면_열무냉면', A, ''),
    ('noodle', '해물칼국수', '칼국수_해물', A, ''), ('noodle', '닭칼국수', '칼국수_닭고기', A, ''), ('noodle', '들깨칼국수', '칼국수_들깨', A, ''),
    ('noodle', '잔치국수', '잔치국수', R, ''), ('noodle', '비빔국수', '국수_비빔국수', H, ''), ('noodle', '수제비', '수제비', H, ''),
    ('noodle', '콩국수', '콩국수', R, ''), ('noodle', '막국수', '국수_막국수', A, ''), ('noodle', '쫄면', '쫄면', R, ''),
    ('noodle', '쌀국수', '쌀국수', A, ''), ('noodle', '우동', '우동_일식', A, ''), ('noodle', '메밀소바', '메밀소바', R, ''),
    ('bunsik', '떡볶이', '떡볶이', H, ''), ('bunsik', '김밥', '김밥', H, ''), ('bunsik', '참치김밥', '김밥_참치', R, ''),
    ('bunsik', '치즈김밥', '김밥_치즈', R, ''), ('bunsik', '소고기김밥', '김밥_소고기', A, ''), ('bunsik', '돈가스김밥', '김밥_돈가스', R, ''),
    ('bunsik', '충무김밥', '충무김밥', A, ''), ('bunsik', '순대', '순대', A, ''), ('bunsik', '순대볶음', '순대볶음', A, ''),
    ('bunsik', '군만두', '군만두', R, ''), ('bunsik', '물만두', '물만두', R, ''), ('bunsik', '어묵탕', '어묵탕', R, ''),
    ('bunsik', '김치라면', '라면_김치', A, ''), ('bunsik', '치즈라면', '라면_치즈', A, ''), ('bunsik', '떡라면', '라면_떡', R, ''),
    ('bunsik', '계란라면', '라면_달걀', R, ''), ('bunsik', '만두라면', '라면_만두', R, ''),
    ('china', '짜장면', '짜장면', R, ''), ('china', '짬뽕', '짬뽕', R, ''), ('china', '삼선짬뽕', '짬뽕_삼선', A, ''), ('china', '짬뽕밥', '짬뽕밥', R, ''),
    ('china', '탕수육', '탕수육', R, ''), ('china', '삼선볶음밥', '볶음밥_삼선', A, ''), ('china', '새우볶음밥', '볶음밥_새우', R, ''),
    ('china', '잡채밥', '잡채밥', R, ''), ('china', '깐풍기', '깐풍기', R, ''), ('china', '중식 우동', '우동_중식', A, ''), ('china', '마라탕', '마라탕', A, ''),
    ('japan', '모둠초밥', '초밥_모듬', A, ''), ('japan', '광어초밥', '초밥_광어', A, ''), ('japan', '연어초밥', '초밥_연어', A, ''),
    ('japan', '연어롤', '연어롤', A, ''), ('japan', '등심돈가스', '돈가스_돼지등심', A, ''), ('japan', '안심돈가스', '돈가스_돼지안심', A, ''),
    ('japan', '치즈돈가스', '돈가스_치즈', A, ''),
    ('west', '토마토 스파게티', '스파게티_토마토소스', A, ''), ('west', '크림 스파게티', '스파게티_크림소스', A, ''),
    ('west', '오일 스파게티', '스파게티_오일소스', A, ''), ('west', '해물 토마토 스파게티', '스파게티_해물_토마토소스', A, ''),
    ('west', '해물 크림 스파게티', '스파게티_해물_크림소스', A, ''), ('west', '함박스테이크', '함박스테이크', A, ''),
    ('west', '등심 스테이크', '소등심 스테이크', R, ''), ('west', '안심 스테이크', '소안심스테이크', R, ''),
    ('west', '닭가슴살 샐러드', '샐러드_닭가슴살', A, ''),
]
gen_items = []
print('\n== 일반 식당')
for grp, disp, food, origin, fl in GENERIC:
    hs = [x for x in gidx.get(norm(food), []) if x['식품기원명'] == origin and x['식품명'] == food]
    if not hs:
        print('  !! 없음', disp, food, origin)
        continue
    x = hs[0]
    k100, p100 = num(x['에너지(kcal)']), num(x['단백질(g)'])
    w, ml = weight(x['식품중량'])
    if k100 is None or p100 is None:
        print('  !! 값 없음', disp, food)
        continue
    flags = fl
    if w is None or w == 100:
        kcal, p, g = k100, p100, 100
        flags += 'h'
    else:
        kcal, p, g = k100 * w / 100, p100 * w / 100, w
    # 원자료(재료량 기반 산출) 48줄은 식품중량 단위가 mL 인데 고등어구이 · 육회 같은 고체도 mL 라 화면에는 g 으로 둔다(값 계산은 같다, 12/21)
    gen_items.append([disp, round(kcal), round(p, 1), round(g), grp, flags])
    print(f'  {grp}\t{disp}\t{round(kcal)}k\t{round(p,1)}p\t{round(g)}g\t{flags}\t← {food} [{origin[:6]}]' + (f' (같은 이름 {len(hs)}줄)' if len(hs) > 1 else ''))

json.dump({'places': places, 'stats': stats, 'generic': gen_items}, io.open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
with io.open(OUT.replace('.json', '_generic_index.tsv'), 'w', encoding='utf-8') as f:
    for k in sorted(gidx):
        for x in gidx[k]:
            w, ml = weight(x['식품중량'])
            k100, p100 = num(x['에너지(kcal)']), num(x['단백질(g)'])
            f.write('\t'.join([x['식품명'], x['식품기원명'], str(k100), str(p100), x['식품중량'], x['영양성분함량기준량'],
                               str(round(k100 * w / 100) if (w and k100 is not None) else ''),
                               str(round(p100 * w / 100, 1) if (w and p100 is not None) else '')]) + '\n')
with io.open(OUT.replace('.json', '_fixlog.tsv'), 'w', encoding='utf-8') as f:
    for row in FIXLOG:
        f.write('\t'.join(row) + '\n')
print('fixlog', len(FIXLOG))
print('places', len(places), 'items', sum(len(p['i']) for p in places))
for s in sorted(stats, key=lambda s: (s[1], -s[2])):
    print('\t'.join(str(v) for v in s))
