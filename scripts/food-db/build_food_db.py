"""
사진으로 기록 음식표 만들기 (2026-12-19, 노션 '프롬프트 정리 2' 1번).

입력: 식약처 식품영양성분 통합 DB(공공데이터포털 파일데이터, 2026-11-30 등록)
  food_15100070.csv          음식 19,669 (가정식 · 급식 · 외식 · 프랜차이즈 145곳 메뉴)
  processed_15100066.csv     가공식품 335,162 (편의점 김밥 · 도시락 · 샌드위치 · 음료 · 과자 …)
  raw_rda_15100065.csv       원재료성(농진청 국가표준식품성분표)
  raw_fisheries_15100065.csv 원재료성(수산과학원 표준수산물성분표)
그리고 앱의 손으로 만든 요리표(curated_dishes_20261219.json = 옛 photoMeal.ts DISHES) — 조각 단위 · 별칭만 빌리고, 숫자는 공식 값이 없을 때만.

출력: functions/data/foodDb.json.gz
  rep  일반 이름(김치찌개 · 불고기버거 · 삼각김밥 · 닭가슴살 …) → 100g(ml) 당 kcal · 단백질 중앙값, 조각 무게
  exk/exv  브랜드+메뉴 · 상품 이름 그대로(맥도날드빅맥 · 비비고왕교자 …) → 그 줄의 값
  리포트: report.md · rep_table.tsv (열쇠마다 어느 자료 몇 줄에서 왔는지 · 예시 이름)

정직 규칙: 숫자는 전부 공식 자료의 중앙값(또는 그 줄 값). 기억으로 채우지 않는다.
- 가공식품은 '산 그대로 먹는' 종류만(마른 면 · 생고기 · 양념육 · 소스 · 가루 · 밀키트는 뺀다 — 100g 값이 먹는 상태와 다르다).
- 음식 DB 의 급식 · 재료량 산출 줄(100ml 기준, 고형 음식)은 같은 음식의 분석값(100g)보다 낮게 나온다(리포트에 측정).
  그래서 순서: 음식 분석값(100g) → 원재료(익힌 것) → 가공식품 → 급식 100ml 줄.
- 고기 · 달걀 · 생선은 익힌 상태(삶은것 · 구운것) 줄만.
"""
import csv, gzip, json, os, re, statistics, sys, unicodedata
from collections import defaultdict, Counter

SRC_DIR, REPO, OUT_REPORT = sys.argv[1], sys.argv[2], sys.argv[3]
# 넷째 인자 'nut' — 같은 줄들에서 나머지 영양 성분 곁표(foodNut)도 만든다. 음식표(foodDb.json.gz)는 그대로다. (12/23)
WITH_NUT = len(sys.argv) > 4 and sys.argv[4] == 'nut'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nut_sidecar import K


def norm(s: str) -> str:
    # TS foodDb.ts normFood 와 똑같이: NFKC → 소문자 → 한글 · 영소문자 · 숫자만
    s = unicodedata.normalize('NFKC', s or '').lower()
    return re.sub(r'[^가-힣a-z0-9]', '', s)


def num(v):
    try:
        x = float(str(v).replace(',', '').strip())
        return x if x == x else None
    except Exception:
        return None


def grams(v):
    """'213g' · '591ml' · '250ml(g)' → 숫자. 모르면 None"""
    m = re.match(r'\s*([\d.]+)\s*(g|ml|mL|ML|G)', str(v or ''))
    return float(m.group(1)) if m else None


def rd(name):
    with open(os.path.join(SRC_DIR, name), encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def ok_vals(r):
    k, p = num(r['에너지(kcal)']), num(r['단백질(g)'])
    if k is None or p is None or k < 0 or k > 900 or p < 0 or p > 95:
        return None
    if p * 4 > k * 1.08 + 4:  # 단백질 열량이 전체 열량보다 큰 줄은 오류
        return None
    kk = K(k)  # 열량 값에 원본 줄을 달아 둔다 — 이 줄을 고른 열쇠가 나머지 성분도 여기서 가져간다
    kk.src = r
    return kk, p


# 12/21 r14: 떡 · 회는 이름 끝 찾기에서 뺌(빈대떡 → 떡 가공품, 쭈꾸미숙회 → 생선회) — 이름이 딱 '떡' · '회'일 때만
ONE_CHAR = set('빵 죽 밥 국 탕 전 묵 귤'.split())          # 이름 속에서도 찾는 한 글자 (TS foodDb ONE 과 같게)
ONE_EXACT = ONE_CHAR | set('떡 회 배 감 밤 굴 게 무 파 김 쌀 콩'.split())  # 이름이 딱 이 한 글자일 때만
STOP = set(map(norm, '세트 라지 레귤러 미디움 미디엄 스몰 점보 오리지널 오리지날 기본 일반 해당없음 기타 신제품 한정 스페셜 프리미엄 핫 아이스 음료 디저트 사이드 메뉴 신메뉴 뉴 빅 미니 대 중 소 리필 추가 토핑 소스 컵 병 캔 팩 호상 액상'.split()))


def good_key(k: str) -> bool:
    return (len(k) >= 2 or k in ONE_EXACT) and k not in STOP and re.search(r'[가-힣]', k) is not None and not re.fullmatch(r'\d+[a-z]*', k)


def med(xs):
    return statistics.median(xs) if xs else None


T_F, T_R, T_P, T_V = 0, 1, 2, 3
TIER_NAME = {T_F: 'F', T_R: 'R', T_P: 'P', T_V: 'V'}
# key → tier → rows; row = (kcal, p, drink, size, single, name, cat)
G = defaultdict(lambda: defaultdict(list))
FORCED = {}   # key → (tier, rows) 고기 · 달걀처럼 익힌 원재료로 정해 둔 것
EXR = defaultdict(list)  # 이름 그대로 → [(우선순위, row)] — 0 음식 DB(프랜차이즈 메뉴) · 1 상품 이름 · 2 상품 첫 낱말


def add(t, key, row):
    if good_key(key):
        G[key][t].append(row)


PAREN_SKIP = {'호상', '액상', '생것', '건조', '냉동', '국산', '수입', '해당없음'}


def alias_names(name: str):
    """'닭볶음(닭갈비)' → ['닭볶음(닭갈비)', '닭볶음', '닭갈비'], '밀크티/버블티' → ['밀크티/버블티', '밀크티', '버블티']"""
    if '/' in name and '(' not in name:
        return [name] + [x for x in name.split('/') if x.strip()]
    out = [name]
    m = re.match(r'^(.*?)\(([^)]*)\)\s*$', name)
    if m:
        out.append(m.group(1))
        if m.group(2).strip() not in PAREN_SKIP:
            out.append(m.group(2))
    return out


# ───────── 1. 음식 DB
F = rd('food_15100070.csv')
DRINK_LV3 = {'음료 및 차류'}
SINGLE_ITEM = set('버거 햄버거 샌드위치 도넛 베이글 머핀 크로와상 핫도그 크로켓(고로케) 츄러스 마카롱 스콘 프레즐 토스트 크로플 번 크림빵 치즈빵 팥빵 소보로빵 페이스트리 기타빵 바게트 파이/만주 와플'.split())
CAT_HEAD = {'스파게티': '스파게티', '파스타': '파스타', '리조또': '리조또', '덮밥': '덮밥', '볶음밥': '볶음밥', '떡볶이': '떡볶이', '김밥': '김밥', '샐러드': '샐러드',
            '피자': '피자', '버거': '버거', '햄버거': '버거', '닭튀김': '치킨', '도넛': '도넛', '케이크': '케이크', '샌드위치': '샌드위치',
            '핫도그': '핫도그', '베이글': '베이글', '와플': '와플', '크로플': '크로플', '머핀': '머핀', '토스트': '토스트',
            '크로켓(고로케)': '고로케', '마카롱': '마카롱', '빙수': '빙수', '아이스크림': '아이스크림'}
STRIP_HEAD = {'버거', '치킨'}  # 사람들이 종류 말을 떼고 부르는 메뉴(빅맥 · 와퍼 · 황금올리브)
CAT_KEY = {'전·적 및 부침류': '전', '구이류': '구이', '볶음류': '볶음', '찜류': '찜', '조림류': '조림',
           '나물·숙채류': '나물', '생채·무침류': '무침', '국 및 탕류': '국', '찌개 및 전골류': '찌개', '죽 및 스프류': '죽',
           '장아찌·절임류': '장아찌', '젓갈류': '젓갈'}


# 분식 튀김(오징어 · 야채 · 김말이 …) — 튀김류 전체는 닭튀김 · 돈가스가 섞여 '튀김' 열쇠로 쓰지 않는다
TWIGIM = set('채소튀김 김말이튀김 고구마튀김 오징어튀김 새우튀김 어묵튀김 고추튀김 깻잎튀김 두부튀김 소시지튀김 연근튀김 느타리버섯튀김 가지튀김 야채튀김'.split())
# 음료 이름 끝말 — 이것으로 끝나면 이름 그대로, 아니면 종류를 붙인다(스무디 '딸기' → 딸기스무디)
DRINK_WORDS = sorted(map(norm, '아메리카노 에스프레소 카푸치노 마끼아또 마키아또 마키아토 콜드브루 아인슈페너 플랫화이트 프라푸치노 프라페 라떼 라테 커피 모카 밀크티 버블티 아이스티 홍차 녹차 티 차 에이드 네이드 스무디 주스 쥬스 쉐이크 셰이크 요거트 요구르트 우유 초코 코코아 음료 워터 소다 슬러시 블렌디드 식혜 뱅쇼 미숫가루'.split()), key=len, reverse=True)


def drink_key(nb: str, rep: str) -> str:
    if any(nb.endswith(w) for w in DRINK_WORDS):
        return nb
    nr = norm(rep.split('/')[0])
    head = next((w for w in DRINK_WORDS if nr.endswith(w)), nr)
    return nb + head


def size_strip(menu: str) -> str:
    s = re.sub(r'\((?:L|M|R|S|XL|J|Large|Regular|Grande|Tall|Venti|Short|Small|Medium|Jumbo|Big|HOT|ICED|Hot|Iced|레귤러|라지|미디움|미디엄|스몰|점보|빅)\)', ' ', menu, flags=re.I)
    s = re.sub(r'(?:^|\s)(?:핫|아이스|HOT|ICED|레디팩|빽사이즈|라지|레귤러|미디움|스몰)(?=\s|$|\()', ' ', s, flags=re.I)
    return re.sub(r'\s+', ' ', s).strip()


BRAND_ALIAS = {
    '제너시스bbq': ['bbq', '비비큐'], '비비큐': ['bbq'], 'bhc': ['비에이치씨'], 'kfc': ['케이에프씨'],
    '메가mgc커피': ['메가커피', '메가'], '던킨도너츠': ['던킨'], '던킨': ['던킨도너츠'], '배스킨라빈스': ['베스킨라빈스', '배라', '베라'],
    '크리스피크림도넛': ['크리스피크림', '크리스피'], '스타벅스': ['스벅'], '맥도날드': ['맥날'], '도미노피자': ['도미노'],
    '파리바게뜨': ['파바'], '투썸플레이스': ['투썸'], '이디야': ['이디야커피'], '할리스': ['할리스커피'], '노브랜드버거': ['노브랜드'],
    '매머드익스프레스': ['매머드', '매머드커피'],
}


def brand_keys(b: str):
    nb = norm(b)
    ks = {nb} | set(BRAND_ALIAS.get(nb, []))
    s = re.sub(r'(치킨|커피|피자|버거|도너츠|도넛|베이커리|카페)$', '', nb)
    if len(s) >= 2:
        ks.add(s)
    return {k for k in ks if len(k) >= 2}


franchise_n = 0
STRIPPED = []
PIZZA_STRIP = defaultdict(set)  # 피자 메뉴 이름(슈퍼슈프림) → 그 이름을 쓰는 업체들
ROWCAT = {}  # 음식 DB 줄 이름 → 식품대분류(급식 100ml 값 점검용)
for r in F:
    v = ok_vals(r)
    if not v:
        continue
    drink = r['식품대분류명'] in DRINK_LV3
    tier = T_V if ('100ml' in r['영양성분함량기준량'] and not drink) else T_F
    rep = r['대표식품명'].strip()
    name = r['식품명'].strip()
    ROWCAT[name] = r['식품대분류명']
    row = (v[0], v[1], drink, grams(r['식품중량']), rep in SINGLE_ITEM or drink, name, rep)
    for a in alias_names(rep):
        add(tier, norm(a), row)
    if r['식품기원명'].startswith('외식(프랜'):
        franchise_n += 1
        menu = name.split('_', 1)[1] if '_' in name else name
        nb = norm(size_strip(menu))
        head = CAT_HEAD.get(rep)
        if drink:
            add(tier, drink_key(nb, rep), row)  # 음료 이름(아메리카노 · 딸기스무디)은 어디서나 같은 것
        elif head:
            add(tier, nb if nb.endswith(head) else nb + head, row)  # 피자 '불고기' → 불고기피자
        names = {nb, norm(menu)}
        if head == '아이스크림':  # 12/21 r14: '아이스크림_아이스 메론빵' · '아이스 맥심 모카골드' — '아이스'를 떼면 빵 · 커피믹스 이름이 된다
            names = {norm(menu)}
        stripped = nb[:-len(head)] if head and nb.endswith(head) and len(nb) - len(head) >= 2 else None
        crow = row[:6] + (CAT_HEAD.get(rep, rep),)  # 버거 · 햄버거는 같은 종류로
        for k in names:
            EXR[k].append((0, crow))
        if stripped and head in STRIP_HEAD:
            STRIPPED.append((stripped, crow))  # 빅맥 · 와퍼 — 핫크리스피치킨(버거) · 통새우(버거)는 6절에서 거른다
        brand = (r.get('업체명') or '').strip()
        if stripped and head == '피자' and brand and brand != '해당없음':
            PIZZA_STRIP[stripped].add(norm(brand))
        if brand and brand != '해당없음':
            for bk in brand_keys(brand):
                for k in names | ({stripped} if stripped else set()):
                    EXR[bk + k].append((0, crow))  # 브랜드가 붙으면 뗀 이름도 뜻이 하나(피자헛 슈퍼슈프림)
    else:
        ck = CAT_KEY.get(r['식품대분류명'])
        if ck:
            add(tier, ck, row)
        if rep in TWIGIM:
            add(tier, '튀김', row)
        parts = [x for x in name.split('_') if x.strip() and x.strip() not in ('해당없음', '간편조리세트')]
        if not parts:
            continue
        head0 = norm(parts[0])
        add(tier, head0, row)
        for extra in parts[1:]:
            ne = norm(extra)
            if len(ne) >= 3 and (ne[-2:] == head0[-2:] or ne[-2:] == norm(rep)[-2:]):
                add(tier, ne, row)               # 햄버거_불고기버거 → 불고기버거
            elif 1 <= len(ne) <= 6:
                add(tier, ne + head0, row)       # 미역국_북어 → 북어미역국, 돈가스_치즈 → 치즈돈가스

# ───────── 2. 원재료성
R = rd('raw_rda_15100065.csv') + rd('raw_fisheries_15100065.csv')
STATE_PREF = {
    '과일류': ['생것'],
    '채소류': ['생것', '데친것', '삶은것'],
    '버섯류': ['생것', '데친것', '삶은것'],
    '감자 및 전분류': ['찐것', '삶은것', '구운것', '생것'],
    '견과 및 종실류': ['볶은것', '생것', '말린것', '해당없음'],
    '어패류 및 기타 수산물': ['구운것', '구운것(팬)', '구운것(오븐)', '삶은것', '찐것', '생것'],
    '조미료류': ['해당없음', '생것'],
    '유지류': ['해당없음', '생것'],
    '당류': ['해당없음', '생것'],
}
VARIETY = set()  # 과일 · 채소 품종 열쇠(청포도 · 방울토마토 · 단호박) — 음식 DB 디저트 줄보다 원재료 값
VARIETY_BARE_STOP = {'골드', '레드', '그린', '블랙', '화이트', '옐로', '썬골드', '스위트', '미니', '대과', '소과'}
VARIETY_STOP = {'국산', '수입산', '일반', '재래', '개량', '토종', '야생', '재배', '해당없음', '중국산', '미국산', '생것'}
FISH_SKIP = re.compile(r'내장|알|간$|정소|난소|껍질|뼈|머리|지느러미|아가미')
rgroups = defaultdict(list)  # key → [(state, row)]
for r in R:
    lv = r['식품대분류명']
    if lv not in STATE_PREF:
        continue
    v = ok_vals(r)
    if not v:
        continue
    st = r['식품세분류명']
    if st not in STATE_PREF[lv]:
        continue
    row = (v[0], v[1], False, None, False, r['식품명'], lv)
    rep = r['대표식품명'].strip()
    keys = {norm(a[:-1] if a.endswith('류') and len(a) > 2 else a) for a in alias_names(rep)}
    if lv == '어패류 및 기타 수산물':
        if FISH_SKIP.search(r['식품소분류명']):
            continue
        sp = re.sub(r'\(.*?\)', '', r['식품중분류명']).strip()
        if sp and sp != '해당없음':
            keys.add(norm(sp))
    else:
        seg = r['식품명'].split('_')
        if len(seg) >= 3:
            sub = norm(re.sub(r'\(.*?\)|\+.*$', '', seg[1]))
            base = norm(rep)
            if re.fullmatch(r'[가-힣]{2,}', sub) and sub not in VARIETY_STOP and re.fullmatch(r'[가-힣]{1,}', base):
                vks = [sub] if (len(sub) > len(base) and sub.endswith(base)) else [sub + base]  # 새송이 → 새송이버섯, 코티지 → 코티지치즈
                if lv == '과일류' and sub not in VARIETY_BARE_STOP and sub not in vks:
                    vks.append(sub)  # 한라봉 · 천혜향 · 거봉은 그 이름만으로 부른다 — '골드' · '레드'는 빼고
                for vk in vks:
                    keys.add(vk)
                    if lv in ('과일류', '채소류'):
                        VARIETY.add(vk)
    for k in keys:
        rgroups[k].append((STATE_PREF[lv].index(st), row))
for k, lst in rgroups.items():
    best = min(s for s, _ in lst)
    for s, row in lst:
        if s == best:
            add(T_R, k, row)

# 고기 · 달걀: 익힌 것만(삶은것 · 구운것), 정해 둔 이름으로
COOKED = ['삶은것', '구운것', '구운것(팬)', '구운것(오븐)', '찐것', '볶은것']
MEAT_MAP = [
    (['닭가슴살', '닭가슴'], '닭고기', r'^가슴', COOKED),
    (['닭다리', '닭다리살'], '닭고기', r'다리', COOKED),
    (['닭날개'], '닭고기', r'^날개', COOKED),
    (['닭안심', '닭안심살'], '닭고기', r'안심', COOKED),
    (['닭고기'], '닭고기', r'', COOKED),
    (['목살', '돼지목살'], '돼지고기', r'^목심', COOKED),
    (['앞다리살', '돼지앞다리살'], '돼지고기', r'^앞다리', COOKED),
    (['뒷다리살', '돼지뒷다리살'], '돼지고기', r'^뒷다리', COOKED),
    (['돼지안심'], '돼지고기', r'^안심', COOKED),
    (['돼지등심'], '돼지고기', r'^등심', COOKED),
    (['돼지고기'], '돼지고기', r'', COOKED),
    (['소고기', '쇠고기'], '소고기', r'', COOKED),
    (['소등심', '등심', '소고기등심'], '소고기', r'^등심', COOKED),
    (['소안심'], '소고기', r'^안심', COOKED),
    (['채끝', '채끝살'], '소고기', r'^채끝', COOKED),
    (['우둔', '우둔살'], '소고기', r'^우둔', COOKED),
    (['삶은계란', '삶은달걀', '계란', '달걀', '반숙란', '반숙계란'], '달걀', r'^해당없음$', ['삶은것']),
    (['계란흰자', '달걀흰자', '흰자'], '달걀', r'^난백', ['삶은것']),
    (['계란노른자', '달걀노른자', '노른자'], '달걀', r'^난황', ['삶은것']),
]
meat_report = []
for keys, rep, pat, states in MEAT_MAP:
    rows = [r for r in R if r['대표식품명'] == rep and re.search(pat, r['식품소분류명']) and r['식품세분류명'] in states]
    vals = [(ok_vals(r), r['식품명']) for r in rows]
    vals = [(v[0], v[1], False, None, False, nm, rep) for v, nm in vals if v]
    if not vals:
        meat_report.append((keys[0], 0))
        continue
    for k in keys:
        FORCED[norm(k)] = (T_R, vals)
    meat_report.append((keys[0], len(vals)))

# ───────── 3. 가공식품 — 산 그대로 먹는 종류만
P = rd('processed_15100066.csv')
ALLOW = set('''기타 빵|비스킷/쿠키/크래커|일반과자|케이크|떡|젤리|사탕|스낵과자|도넛|기타 사탕|전통과자|파이/타르트|마카롱/다쿠아즈|페이스트리|베이글|피자|식빵|강냉이/팝콘|카스텔라|바게트/치아바타|휘낭시에|크림빵|핫도그|스콘|마들렌|웨이퍼|소금빵|곡물빵|머핀|캐러멜|양갱|풀빵|팬케이크/크레이프|마시멜로|단팥빵|호빵/찐빵|소보로빵|모닝빵|호떡|토스트/샌드위치|브라우니|만쥬|크로켓|호두과자|또띠아/난|푸딩|앙금빵|와플|프레즐
|밥류|주먹밥/김밥/초밥|국/탕류|만두|샌드위치|도시락|반찬|샐러드|죽|찌개/전골류|버거|떡볶이|순대|조림/찜|튀김|즉석 빵|전|치킨|함박스테이크/미트볼|즉석 피자|감자튀김|시리얼바/에너지바/영양바
|액상음료|과·채주스|액상차|과·채음료|액상커피|탄산음료|인삼/홍삼음료|두유|발효음료|유산균음료|탄산수
|햄|소시지|육포|분쇄가공육
|견과류|견과류 가공품|시리얼|건조과일(건과류)|냉동과일|옥수수|서류가공품|두류가공품|과일가공품
|어묵|김|조미건어포|어육가공품|김자반|연어|고등어|참치|골뱅이|꽁치|정어리
|배추김치|기타김치|물김치|단무지/피클|장아찌|절임식품|기타 조림
|초콜릿|초콜릿과자|초코파이
|치즈|농후발효유|가공우유|발효유|우유|유당분해우유|강화우유|우유(멸균)|가공우유(멸균)|크림발효유
|아이스크림|아이스밀크|빙과|샤베트
|두부|묵|유부
|달걀/메추리알
|막걸리|소주|맥주|과실주|리큐르|증류주|청주|위스키|고량주'''.replace('\n', '').split('|'))
ALLOW |= {'간장', '된장', '고추장', '참기름', '올리브유', '혼합식용유', '마요네즈', '토마토케첩', '버터', '설탕', '꿀',
          '라면', '볶음/비빔라면', '자장라면', '기타 라면', '즉석 면요리'}  # 식육간편조리 · 기타 식육가공품은 날고기 상품(소갈비 125)이 섞여 뺌
# 마른 면(봉지 · 컵라면): 100g 값이 '마른 면' 기준이라 g 로 받으면 안 된다(삶은 라면 500g × 마른 면 값 = 4배) — 1개 단위로만
DRY_NOODLE = {'라면', '볶음/비빔라면', '자장라면', '기타 라면'}
# 0kcal · 무알콜 · 무설탕 줄은 상품 이름 그대로만 — 일반 이름 · 브랜드 줄 중앙값을 끌어내리지 않게(스크류바 0kcal, 하이네켄 무알콜)
ZERO = re.compile(r'제로|무알콜|논알콜|무알코올|비알콜|논알코올|무설탕|슈거\s*프리|슈가\s*프리|0\s*kcal|0칼로리|zero|0\.0', re.I)
# 가공식품 종류 이름 그대로 일반 이름이 되는 것(원재료성 표에 없는 조미료)
P_CATKEY = {'마요네즈': ['마요네즈', '마요네스'], '토마토케첩': ['케첩', '케찹', '토마토케첩', '토마토케찹'], '고추장': ['고추장'],
            '버터': ['버터'], '혼합식용유': ['식용유'], '햄': ['햄']}
SKIP_NAME = re.compile(r'밀키트|키트|쌀제외|반조리|소스만|양념만|육수|분말|농축|베이스|생지|반죽|원액|시럽|파우더|가루')
P_SINGLE = set('라면|볶음/비빔라면|자장라면|기타 라면|샌드위치|도시락|버거|토스트/샌드위치|시리얼바/에너지바/영양바|발효유|농후발효유|가공우유|우유|두유|액상커피|액상음료|탄산음료|과·채주스|과·채음료|액상차|유산균음료|아이스크림|아이스밀크|빙과|샤베트|맥주|소주|막걸리'.split('|'))
SAMGAK = re.compile(r'삼각|주먹밥')  # 주먹밥/김밥/초밥 중 1개 = 1개인 것
P_DRINK = set('액상음료|과·채주스|액상차|과·채음료|액상커피|탄산음료|인삼/홍삼음료|두유|발효음료|유산균음료|탄산수|가공우유|우유|유당분해우유|강화우유|우유(멸균)|가공우유(멸균)|막걸리|소주|맥주|과실주|리큐르|증류주|청주|위스키|고량주'.split('|'))


def clean_product(nm: str) -> str:
    s = unicodedata.normalize('NFKC', nm).replace('﻿', '')
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]|<[^>]*>|【[^】]*】', ' ', s)
    s = re.sub(r'^\s*[A-Za-z가-힣0-9]{1,6}\)', ' ', s)  # 'CU)' 같은 앞머리
    s = re.sub(r'\d+(?:\.\d+)?\s*(?:kg|mg|ml|g|l|ℓ|개입|개|입|봉|팩|매|ea|인분|구)', ' ', s, flags=re.I)
    s = re.sub(r'[x×*]\s*\d+', ' ', s, flags=re.I)
    return re.sub(r'\s+', ' ', s).strip()


# 종류별 중앙값 — 1회 분량 값을 100g 칸에 적은 줄(레드불 250ml 115kcal 등)을 걸러 내는 데 쓴다
_pk = defaultdict(list)
for r in P:
    if r['대표식품명'] in ALLOW:
        v = ok_vals(r)
        if v:
            _pk[r['대표식품명']].append(v)
P_MED = {k: (med([a for a, _ in xs]), med([b for _, b in xs])) for k, xs in _pk.items()}
p_outlier = 0
p_bad = 0


def p_odd(rep, v):
    mk, mp = P_MED[rep]
    return v[0] > 2.5 * mk and v[0] - mk > 60  # 단백질은 보지 않는다(고단백 상품은 진짜로 높다)


def p_bad_row(r, v):
    """12/21 r14: 원본 이상값 · 튀기기 전 냉동품 — '맛있는찬' 숙회 · 구이 · 찜 줄 일부가 100g 10~49kcal(문어숙회 20 · 도미구이 10),
    고로케 · 까스 냉동 반제품은 120~180(튀긴 것 250~300)이라 먹는 값이 아니다"""
    return (r['제조사명'].strip() == '맛있는찬' and v[0] < 50) or (re.search(r'(고로케|크로켓|까스|카츠|너겟)\s*$', clean_product(r['식품명'])) is not None and v[0] < 200)


p_used = 0
prod_rows = []  # (normname, rep, mfr, row, tokens)
for r in P:
    rep = r['대표식품명']
    if rep not in ALLOW:
        continue
    nm = r['식품명']
    if SKIP_NAME.search(nm):
        continue
    v = ok_vals(r)
    if not v:
        continue
    if p_odd(rep, v):
        p_outlier += 1
        continue
    if p_bad_row(r, v):
        p_bad += 1
        continue
    size = grams(r['식품중량'])
    single = (rep in P_SINGLE or (rep == '주먹밥/김밥/초밥' and SAMGAK.search(nm) is not None)) and size is not None and 10 <= size <= (1000 if rep in P_DRINK else 500)
    row = (v[0], v[1], rep in P_DRINK, size if single else None, single, nm, rep)
    cp = clean_product(nm)
    nn = norm(cp)
    if len(nn) < 2:
        continue
    p_used += 1
    prod_rows.append((nn, rep, r['제조사명'], row, [norm(t) for t in cp.split(' ') if norm(t)]))
    for a in rep.split('/'):
        if a == '기타 빵':
            add(T_P, '빵', row)
        elif not a.startswith('기타'):
            add(T_P, norm(a), row)

# 3-a. 상품 이름 끝말 묶음(참치마요삼각김밥 · 훈제닭가슴살 …): 상품 8개 이상 · 제조사 3곳 이상 · 한 종류가 70% 이상
GENERIC = {k for k, tiers in G.items() if tiers.get(T_F) or tiers.get(T_R) or tiers.get(T_V)}
suf = defaultdict(list)
for nn, rep, mfr, row, toks in prod_rows:
    if rep in DRY_NOODLE or ZERO.search(row[5]):
        continue
    cand = {''.join(toks[-j:]) for j in range(1, min(3, len(toks)) + 1)}
    cand |= {nn[-L:] for L in range(2, min(12, len(nn)) + 1) if nn[-L:] in GENERIC}
    for c in cand:
        if c != nn or len(toks) > 1:
            suf[c].append((rep, mfr, row))
mined = 0
for k, lst in suf.items():
    if len(lst) < 8 or not good_key(k):
        continue
    if len({m for _, m, _ in lst}) < 3:
        continue
    top, cnt = Counter(rep for rep, _, _ in lst).most_common(1)[0]
    if cnt / len(lst) < 0.7:
        continue
    for rep, _, row in lst:
        if rep == top:
            G[k][T_P].append(row)
    mined += 1

# 3-a2. 조미료 종류 이름(마요네즈 · 케첩 · 고추장 · 버터 · 식용유 · 햄) — 그 종류 상품 중앙값
for nn, rep, mfr, row, toks in prod_rows:
    if rep in P_CATKEY and not ZERO.search(row[5]):
        for k in P_CATKEY[rep]:
            add(T_P, k, row)

# 3-b. 상품 이름 그대로
for nn, rep, mfr, row, toks in prod_rows:
    EXR[nn].append((1, row))

# 3-c. 상품 이름 첫 낱말(브랜드 줄 이름: 요플레 · 스팸 · 홈런볼 …) — 상품 3개 이상 · 한 종류 70% 이상일 때 그 종류 값으로(이름 그대로 찾을 때만)
pre = defaultdict(list)
for r in P:
    rep = r['대표식품명']
    if rep not in ALLOW or SKIP_NAME.search(r['식품명']):
        continue
    v = ok_vals(r)
    if not v or p_odd(rep, v) or ZERO.search(r['식품명']) or p_bad_row(r, v):
        continue
    toks = clean_product(r['식품명']).split(' ')
    t0 = norm(toks[0]) if toks else ''
    if len(t0) >= 2 and re.search(r'[가-힣]', t0):
        size = grams(r['식품중량'])
        single = (rep in P_SINGLE or (rep == '주먹밥/김밥/초밥' and SAMGAK.search(r['식품명']) is not None)) and size is not None and 10 <= size <= (1000 if rep in P_DRINK else 500)
        pre[t0].append((v[0], v[1], rep in P_DRINK, size if single else None, single, r['식품명'], rep))
prefix_n = 0
for k, lst in pre.items():
    if len(lst) < 3:
        continue
    top, cnt = Counter(x[6] for x in lst).most_common(1)[0]
    if cnt / len(lst) < 0.7:
        continue
    EXR[k].extend((2, x) for x in lst if x[6] == top)
    prefix_n += 1

# 3-d. 상품 이름 앞부분(허니버터칩 맛 여러 개 · 메로나 맛 여러 개): 한글 3~8자, 상품 3개 이상(이름 2개 이상),
#      같은 종류 묶음 80% 이상, kcal 10~90% 범위가 1.6배 안 — 이름 그대로 표에서 가장 낮은 우선순위
GROUP = {'스낵과자': '과자', '일반과자': '과자', '비스킷/쿠키/크래커': '과자', '초콜릿과자': '과자', '초코파이': '과자', '웨이퍼': '과자',
         '초콜릿': '과자', '아이스크림': '빙과류', '아이스밀크': '빙과류', '빙과': '빙과류', '샤베트': '빙과류',
         '탄산음료': '음료', '액상음료': '음료', '과·채음료': '음료', '과·채주스': '음료', '액상차': '음료',
         '라면': '마른면', '볶음/비빔라면': '마른면', '자장라면': '마른면', '기타 라면': '마른면'}


def grp(c):
    return GROUP.get(c, c)


cp = defaultdict(list)
for nn, rep, mfr, row, toks in prod_rows:
    if ZERO.search(row[5]):
        continue
    for L in range(3, min(len(nn) - 1, 8) + 1):
        k = nn[:L]
        if not re.fullmatch(r'[가-힣]+', k):
            break
        cp[k].append(row)
cprefix_n = 0
for k, lst in cp.items():
    if len(lst) < 3 or len({x[5] for x in lst}) < 2:
        continue
    top, cnt = Counter(grp(x[6]) for x in lst).most_common(1)[0]
    if cnt / len(lst) < 0.8:
        continue
    sel = [x for x in lst if grp(x[6]) == top]
    ks = sorted(x[0] for x in sel)
    lo, hi = ks[int(len(ks) * 0.1)], ks[min(len(ks) - 1, int(len(ks) * 0.9))]
    if lo <= 0 or hi / lo > 1.6:
        continue
    EXR[k].extend((3, x) for x in sel)
    cprefix_n += 1

# 3-e. 이름 안에 들어간 일반 이름(닭가슴살 스테이크 · 프로틴바 · 훈제란): 그 말이 들어간 가공식품 중 정해 둔 종류 묶음만(도시락 · 밥 · 샐러드처럼
#      다른 음식에 넣은 것은 뺀다), 5개 이상이면 그 중앙값
MEAT_P = {'기타 식육가공품', '양념육', '분쇄가공육', '식육간편조리', '햄', '소시지', '훈제육'}
BAR_P = {'초콜릿과자', '일반과자', '스낵과자', '초콜릿', '기타가공품', '견과류 가공품', '시리얼바/에너지바/영양바'}
CONTAINS_MIN = {'코티지치즈': 2}  # 치즈 상품이 적다 — 이름 끝 '치즈'(312)로 가면 2~3배
CONTAINS = {'코티지치즈': {'치즈'}, '닭가슴살스테이크': MEAT_P, '닭가슴살큐브': MEAT_P, '닭가슴살볼': MEAT_P, '닭가슴살소시지': MEAT_P, '훈제닭가슴살': MEAT_P,
            '닭가슴살만두': {'만두'}, '훈제란': {'달걀/메추리알'}, '구운란': {'달걀/메추리알'}, '구운계란': {'달걀/메추리알'},
            '프로틴바': BAR_P, '단백질바': BAR_P, '프로틴칩': {'일반과자', '스낵과자'}, '곤약젤리': {'젤리'},
            '단백질쿠키': {'비스킷/쿠키/크래커'}, '프로틴쿠키': {'비스킷/쿠키/크래커'},
            '프로틴우유': {'가공우유', '우유', '가공우유(멸균)'}, '단백질우유': {'가공우유', '우유', '가공우유(멸균)'},
            '고단백우유': {'가공우유', '우유', '가공우유(멸균)'}}
contains_report = []
_ct = defaultdict(list)
for r in P:
    nm = r['식품명']
    if SKIP_NAME.search(nm) or ZERO.search(nm):
        continue
    nn = norm(clean_product(nm))
    for key, cats in CONTAINS.items():
        if key in nn and r['대표식품명'] in cats:
            v = ok_vals(r)
            if v:
                _ct[key].append((v[0], v[1], False, None, False, nm, r['대표식품명']))
for key in CONTAINS:
    lst = _ct.get(key, [])
    if len(lst) >= CONTAINS_MIN.get(key, 5):
        for x in lst:
            add(T_P, key, x)
    contains_report.append((key, len(lst), f'중앙 {med([x[0] for x in lst]):.0f}kcal' if len(lst) >= 5 else None))

# ───────── 4. 고르기
ORDER = [T_F, T_R, T_P, T_V]


PREFER = {'우유': T_P, '치즈': T_P, '두유': T_P}  # 음식 DB 쪽은 카페 메뉴(딸기우유 · 크림치즈)라 가공식품 쪽


def pick(tiers, key=''):
    if key in PREFER and tiers.get(PREFER[key]):
        return PREFER[key]
    avail = [t for t in ORDER if tiers.get(t)]
    t0 = avail[0]
    if t0 == T_F and len(tiers[T_F]) == 1:  # 분석 1줄뿐이면, 다른 자료가 5줄 이상일 때 그쪽
        for t in (T_P, T_V):
            if len(tiers.get(t, [])) >= 5:
                return t
    return t0


def summarize(t, rows, all_rows):
    picked = rows
    e = {'kcal': round(med([x[0] for x in rows])), 'p': round(med([x[1] for x in rows]), 1), 'n': len(rows), 's': TIER_NAME[t],
         'x': ' / '.join(sorted({x[5] for x in rows})[:3])}
    if sum(x[2] for x in rows) * 2 > len(rows):
        e['ml'] = 1
    sizes = [x[3] for x in rows if x[4] and x[3]]
    if not sizes:  # 이 줄들에 무게가 없으면 같은 이름의 다른 자료(편의점 상품 등)에서
        other = [x for x in all_rows if x[4]]
        if len(other) >= 3 and len(other) * 2 >= len(all_rows):
            sizes = [x[3] for x in other if x[3]]
            rows = all_rows
    if sizes and len(sizes) * 2 >= len(rows):
        g = mode_size(sizes, packaged=TIER_NAME[t] == 'P')
        if 10 <= g <= 700:
            e['pu'], e['pg'] = '개', g
    e['_rows'], e['_all'] = picked, all_rows
    return e


def mode_size(sizes, packaged=True):
    if not packaged:
        return round(med(sizes))
    q1 = sorted(sizes)[len(sizes) // 4]  # 아래쪽 4분의 1 크기의 2배까지(멀티팩 · 대용량 빼고, 작은 별난 크기 하나에 끌려가지 않게)
    cand = [round(x) for x in sizes if x <= q1 * 2]
    c = Counter(cand)
    top = max(c.values())
    return round(med([x for x, n in c.items() if n == top]))


# 음식 DB 분석(100g) 줄의 대분류별 kcal 중앙값 — 급식 100ml 값만 있는 이름이 이 범위(0.5~2배) 밖이면 버린다(옥돔구이 39 · 굴비구이 524)
_fc = defaultdict(list)
for k, tiers in G.items():
    for x in tiers.get(T_F, []):
        if x[5] in ROWCAT:
            _fc[ROWCAT[x[5]]].append(x[0])
FCAT_MED = {c: med(v) for c, v in _fc.items() if len(v) >= 20}
v_drop = []
rep_out = {}
for k, tiers in G.items():
    if k in VARIETY and tiers.get(T_R):
        t = T_R
    else:
        t = pick(tiers, k)
    rows = tiers[t]
    if t == T_F:  # 밀키트(간편조리세트: 소스 · 곁들이 포함) 말고 그냥 그 음식 줄이 있으면 그것만(스테이크 · 육개장)
        nk = [x for x in rows if '간편조리세트' not in x[5]]
        if len(nk) < len(rows) and any('_' not in x[5] for x in nk):
            rows = nk
    if t == T_V:
        cats = Counter(ROWCAT.get(x[5]) for x in rows).most_common(1)[0][0]
        fm = FCAT_MED.get(cats)
        mk = med([x[0] for x in rows])
        if fm and not (0.5 <= mk / fm <= 2.0):
            v_drop.append((k, round(mk), round(fm), cats))
            continue
    # 끓이기 전 면 · 밀키트 상품 값(돈코츠라멘 208 · 유부우동 159) — 식당 한 그릇은 이름 끝 일반 이름(라멘 89 · 우동 69)으로
    if t == T_P and (sum(x[6] in DRY_NOODLE or x[6] == '즉석 면요리' for x in rows) * 2 >= len(rows)
                     or re.search(r'(우동|라멘|라면|국수|짬뽕|냉면|소바|짜장면|쌀국수)$', k)):
        v_drop.append((k, round(med([x[0] for x in rows])), 0, '마른 면 상품'))
        continue
    all_rows = [x for tt in tiers.values() for x in tt]
    rep_out[k] = summarize(t, rows, all_rows)
for k, (t, rows) in FORCED.items():
    rep_out[k] = summarize(t, rows, rows)

# 공식 이름이 다른 것: 앱 열쇠 → 공식 열쇠
ALIAS = {'치킨': '닭튀김', '후라이드': '닭튀김', '프라이드': '닭튀김', '후라이드치킨': '닭튀김', '프라이드치킨': '닭튀김',
         '카레': '카레라이스', '커리': '카레라이스', '삼겹살': '삼겹살구이', '갈비': '갈비구이', '돼지갈비': '갈비구이',
         '회': '모듬회', '생선회': '모듬회', '과자': '일반과자', '자장면': '짜장면', '햄버거': '버거',
         '밥': '쌀밥', '공기밥': '쌀밥', '흰밥': '쌀밥', '흰쌀밥': '쌀밥', '백미밥': '쌀밥',
         '김치': '배추김치', '불고기': '소불고기', '흰우유': '우유', '요거트': '요구르트', '그릭요구르트': '그릭요거트',
         '청국장': '청국장찌개', '까르보나라': '까르보나라스파게티', '목살구이': '목살', '돼지목살구이': '목살', '치킨마요': '치킨마요덮밥', '닭발': '닭발구이', '불닭발': '닭발구이',
         '제육볶음': '돼지고기볶음', '스테이크': '소등심', '소고기스테이크': '소등심', '비프스테이크': '소등심', '등심스테이크': '소등심',
         '안심스테이크': '소안심', '채끝스테이크': '채끝', '연어스테이크': '연어구이', '수육': '보쌈', '돼지수육': '보쌈',
         '차돌박이': '차돌박이구이', '홍시': '연시', '통감자': '감자', '맥너겟': '치킨너겟', '피스타치오': '피스타치오넛',
         '치아씨드': '치아씨', '그라탕': '감자그라탕', '아몬드우유': '아몬드브리즈', '아몬드음료': '아몬드브리즈',
         '카스': '맥주', '테라': '맥주', '켈리': '맥주', '하이트': '맥주', '클라우드': '맥주', '아사히': '맥주', '칭따오': '맥주',
         '기네스': '맥주', '버드와이저': '맥주', '호가든': '맥주', '하이네켄': '맥주', '스텔라': '맥주', '생맥': '맥주', '병맥주': '맥주', '캔맥주': '맥주',
         '소고기안심': '소안심', '한우안심': '소안심', '한우등심': '소등심', '돼지고기안심': '돼지안심', '돼지고기등심': '돼지등심',
         '두부스테이크': '두부부침', '에그마요': '에그마요샌드위치', '소갈비': '갈비구이', '소갈비구이': '갈비구이', '돼지갈비구이': '갈비구이',
         '맥머핀': '샌드위치', '에그맥머핀': '샌드위치', '에그머핀': '샌드위치', '소시지에그맥머핀': '샌드위치', '베이컨에그맥머핀': '샌드위치',
         '참이슬': '소주', '처음처럼': '소주', '진로': '소주', '진로이즈백': '소주', '좋은데이': '소주', '대선': '소주',
         '참치캔': '참치', '캔참치': '참치', '참치통조림': '참치',
         '커피': '아메리카노', '아이스커피': '아메리카노', '드립커피': '아메리카노', '핸드드립커피': '아메리카노', '핸드드립': '아메리카노',
         '블랙커피': '아메리카노', '원두커피': '아메리카노', '아이스블랙커피': '아메리카노',
         '소보로': '소보로빵', '흑설탕': '설탕', '황설탕': '설탕', '황금올리브': '황금올리브치킨',
         '먼치킨': '도넛', '훈제오리고기': '훈제오리', '발렌타인': '위스키', '조니워커': '위스키', '잭다니엘': '위스키',
         '곱창': '소곱창구이', '곱창구이': '소곱창구이', '막창': '막창구이', '동그랑땡': '완자전', '햇반': '쌀밥',
         # 12/21 r7(round7 검증 보고 1번): 어순만 다른 이름이 1.7배 다른 값(아이스티복숭아 61 ↔ 복숭아아이스티 36/100ml) — 원본 30여 줄의 몸통 값으로
         '아이스티복숭아': '복숭아아이스티'}  # 와인은 공식 자료에 없다(과실주 = 복분자주 · 레몬진) — AI 어림으로
alias_report = []
NOPIECE = {'맥머핀', '에그맥머핀', '에그머핀', '소시지에그맥머핀', '베이컨에그맥머핀', '먼치킨'}  # 대상의 1개 무게(샌드위치 190g · 도넛 60g)가 이 음식과 다르다
for k, t in ALIAS.items():
    if t in rep_out:
        rep_out[k] = dict(rep_out[t])
        if k in NOPIECE:
            rep_out[k].pop('pu', None)
            rep_out[k].pop('pg', None)
        alias_report.append((k, t))
SYN = [('나초', '나쵸'), ('달걀', '계란'), ('돈가스', '돈까스'), ('짜장', '자장'), ('프라이', '후라이'), ('주꾸미', '쭈꾸미'), ('까스', '가스'),
       ('둣국', '두국'), ('엇국', '어국'), ('댓국', '대국'), ('칫국', '치국')]  # 사이시옷(만둣국 = 만두국)
RANK = {'F': 0, 'R': 1, 'P': 2, 'V': 3, 'C': 4}
for k in list(rep_out):
    for a, b in SYN:
        for x, y in ((a, b), (b, a)):
            if x in k:
                k2 = k.replace(x, y)
                if k2 not in rep_out or RANK[rep_out[k]['s']] < RANK[rep_out[k2]['s']]:
                    rep_out[k2] = dict(rep_out[k])
# 운동 보충제는 coachMeal 식품표(스쿱)가 맡는다 — 공식 표의 밀크셰이크 등과 섞이지 않게
# 이름 끝 찾기에 쓰면 엉뚱해지는 일반 이름 — 이름이 딱 이것일 때만(두부스테이크 ≠ 소등심, 에그마요 ≠ 마요네즈, 소고기수육 ≠ 보쌈)
# 일반 이름 표에서 아예 뺄 이름 — 대표값이 다른 음식(드레싱 = 소스 2줄, 고기 = 고기만두, 콤보 = 샌드위치 콤보, 골드 = 골드키위,
# 오믈렛 = 스펀지 케이크, 통새우 = 핫도그 · 튀김, 찰떡파이 = 수제 180g 하나, 양고기 = 양고기 만두, 믹스커피 = 대용량 음료)이거나 원본 이상값(도미구이 10kcal)
DROP_REP = {'드레싱', '고기', '콤보', '골드', '오믈렛', '통새우', '찰떡파이', '도미구이', '양고기', '믹스커피', '버터갈릭새우'}  # 버터갈릭새우 = 새우칩 과자
EXACT_ONLY = {'스테이크', '수육', '마요', '구이', '볶음', '커피', '발렌타인', '감자',  # 감자 = 찐 감자(양념감자 · 케이준감자 오답)  # 구이 · 볶음 = 고기 · 생선 중앙값(가지구이 229 오답), 커피 = 아메리카노(달고나커피 오답)
              # 술 상표 별칭은 이름이 딱 그것일 때만(박카스 ≠ 카스)
              '카스', '테라', '켈리', '하이트', '클라우드', '아사히', '칭따오', '기네스', '버드와이저', '호가든', '하이네켄', '스텔라', '생맥', '병맥주', '캔맥주',
              '참이슬', '처음처럼', '진로', '진로이즈백', '좋은데이', '대선',
              # 12/21 r14: 종류 묶음 중앙값 — 이름 끝으로 맞추면 엉뚱한 음식(이삭토스트 햄치즈 → 치즈 312 · 단백질 21, 닭날개 튀김 → 채소 튀김 단백질 2.5,
              # 더단백 초코 → 초코 라떼, 꽁치통조림 → 조림 반찬)
              '치즈', '튀김', '초코', '조림'}
FOODS_ONLY = ['피넛버터', '프로틴', '쉐이크', '셰이크', '웨이', '단백질', '단백질쉐이크', '프로틴쉐이크', '보충제', '오트밀', '귀리', '땅콩버터']
for k in FOODS_ONLY:
    rep_out.pop(k, None)

# ───────── 5. 손으로 만든 요리표(조각 단위 · 별칭)
CUR = []
for d in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'curated_dishes_20261219.json'), encoding='utf-8'))['dishes']:
    CUR.append({'keys': [norm(k) for k in d['keys']], 'kcal': d['kcal'], 'p': d['p'], 'piece': d.get('piece'), 'ml': bool(d.get('ml'))})
cur_report = []
for c in CUR:
    off = [rep_out[k] for k in c['keys'] if k in rep_out]
    o = max(off, key=lambda e: e['n']) if off else None
    for k in c['keys']:
        if k not in rep_out:
            rep_out[k] = dict(o) if o else {'kcal': c['kcal'], 'p': c['p'], 'n': 0, 's': 'C', 'x': '손표', **({'ml': 1} if c['ml'] else {})}
        e = rep_out[k]
        if c['piece']:  # 손표의 조각 단위(초밥 1개 30g · 김밥 1줄)가 상품 포장 무게보다 뜻이 맞다
            e['pu'], e['pg'] = c['piece']['u'], c['piece']['g']
        if c['ml']:
            e['ml'] = 1
    cur_report.append((c['keys'][0], c['kcal'], c['p'], (o['kcal'], o['p'], o['n'], o['s'], o['x']) if o else None, rep_out[c['keys'][0]].get('pu'), rep_out[c['keys'][0]].get('pg')))

# ───────── 6. 이름 그대로 표 — 일반 이름과 같은 열쇠 · 종류가 섞인 이름은 뺀다
def rep_tail(k):
    """이름 끝부분(2자 이상)이 일반 이름이면 그 열쇠"""
    for i in range(1, len(k) - 1):
        if k[i:] in rep_out:
            return k[i:]
    return None


for k in DROP_REP:
    rep_out.pop(k, None)


# 피자 메뉴 이름을 2곳 넘는 업체가 같이 쓰면 일반 이름이다 — '피자' 뗀 이름도 일반 이름 표에(피자헛 슈퍼슈프림 → 슈퍼슈프림피자)
pizza_add = []
for k, brands in PIZZA_STRIP.items():
    full = k + '피자'
    # 5자 이상만 — 베이컨 · 포테이토 · 쉬림프는 재료, 웨지포테이토 · 갈릭쉬림프는 따로 먹는 요리라 피자 값이 들어가면 안 된다
    if len(brands) >= 2 and len(k) >= 5 and k not in ('고구마무스', '웨지포테이토', '갈릭쉬림프') and full in rep_out and k not in rep_out and not rep_tail(k):
        rep_out[k] = dict(rep_out[full])
        pizza_add.append(k)


# 버거 · 치킨 뗀 이름: 뗀 결과가 일반 음식 이름으로 끝나면(핫크리스피'치킨' · 통'새우' · 바비큐'치킨') 등록하지 않는다
strip_drop = []
for k, crow in STRIPPED:
    tk = rep_tail(k)
    # 이름 끝 일반 이름 값이 비슷할 때만 뺀다(핫크리스피'치킨'). 크게 다르면(황금'올리브' 141 ↔ 치킨 254) 뗀 이름을 남긴다
    if k in rep_out or (tk and rep_out[tk]['kcal'] > 0 and 0.5 <= crow[0] / rep_out[tk]['kcal'] <= 2.0):
        strip_drop.append(k)
        continue
    EXR[k].append((0, crow))
ex_out = {}
EX_ROWS = {}  # 이름 그대로 열쇠 → 값을 낸 줄들(곁표용)
ex_drop_small = 0
DROP_SAMPLE = []
# 12/21 r14: 이름 그대로 표에서 뺄 이름 — 다른 음식 · 다른 형태(요거트딸기 = 초콜릿, 그래놀라요거트 = 마시는 요구르트,
# 맥심모카골드 · 메론빵 = 아이스크림 줄은 위에서 막음). 빼면 AI 어림으로 간다
EX_DROP = {'요거트딸기', '그래놀라요거트',
           # 12/21 r7: P123-204020300-0955 는 즉석 국물 · 건더기 제품(탄수화물 1.67g/100g) — 식당 한 그릇은 이름 끝 '짬뽕'(외식 짬뽕 중앙값)으로
           '나가사키짬뽕'}
for k, prow in EXR.items():
    if k in DROP_REP or k in EX_DROP:
        continue
    if len(k) < 2 or k in rep_out or k in FOODS_ONLY or not re.search(r'[가-힣]', k):
        continue
    byp = defaultdict(list)
    for pr, x in prow:
        byp[pr].append(x)
    order = sorted(byp)
    best = order[0]  # 와퍼: 버거킹 메뉴(0)가 '와퍼 초콜릿' 상품(2)을 이긴다
    # 상품 1~2개뿐인 이름 그대로(레쓰비 아이스밀크 하나)는 같은 이름으로 시작하는 큰 묶음(레쓰비 캔커피 5개 이상)에 진다
    if best == 1 and len(byp[1]) <= 2:
        big = [pr for pr in order[1:] if len(byp[pr]) >= 5]
        if big:
            best = big[0]
    rows = byp[best]
    top, cnt = Counter(grp(x[6]) for x in rows).most_common(1)[0]
    if cnt * 3 < len(rows) * 2:
        continue
    rows = [x for x in rows if grp(x[6]) == top]
    sizes = [x[3] for x in rows if x[4] and x[3]]
    ml = sum(x[2] for x in rows) * 2 > len(rows)
    g = mode_size(sizes, packaged=best >= 1) if sizes else 0
    flag = 2 if all(x[6] in DRY_NOODLE for x in rows) else (1 if ml else 0)
    if flag == 2 and g > 200:
        g = 0  # 마른 면 1개는 200g 아래 — 넘으면 묶음 포장 무게
    ex_out[k] = (round(med([x[0] for x in rows])), round(med([x[1] for x in rows]) * 10), g if 10 <= g <= 700 else 0, flag)
    EX_ROWS[k] = rows
# 12/21 r7: 원본에서 확인한 값으로 바로잡는 이름 그대로 줄(round7/검증_보고.md 2번 · patch.json) — (kcal/100g, 단백질 g/100g)
#  보리빵: -0048(64kcal/100g, 빵으로 불가능한 밀도)이 중앙값을 끌어내렸다 → P101-419000400-0508 248 · 7.08
#  잉어빵: 꼬리 '빵'(322)이 맞던 것 → 잉어빵 완제품 7줄(P101-433000400-0363 · -0362 · -0321 · -0320 · -0312 · -0123, P101-430000400-0755) 중앙값 207 · 3.8
#  초당옥수수: 꼬리 '옥수수'(찐옥수수 185) → R101-030020046-0000 단옥수수 삶은것 118 · 3.99
#  데친오징어: 꼬리 '오징어'(구운것 150 · 30.1) → R211-667093947-0000 살오징어 데친것 113 · 23.04
R7_FIX = {'보리빵': (248, 7.08), '잉어빵': (207, 3.8), '초당옥수수': (118, 3.99), '데친오징어': (113, 23.04)}
r7_report = []
for k, (kc, pp) in R7_FIX.items():
    old_v = ex_out.get(k)
    g, fl = (old_v[2], old_v[3]) if old_v else (0, 0)
    ex_out[k] = (kc, round(pp * 10), g, fl)
    # 곁표: 바로잡은 열량과 15% 안쪽인 줄만 남긴다(끌어내리던 줄을 뺀다). 없으면 열량 · 단백질만
    EX_ROWS[k] = [x for x in EX_ROWS.get(k, []) if kc and abs(x[0] - kc) <= kc * 0.15]
    r7_report.append((k, old_v, ex_out[k]))
print('r7', r7_report)
# 별칭의 대상이 이름 그대로 표에만 있으면(치킨마요 → 상품 '치킨마요덮밥') 그 값으로
for k, t in ALIAS.items():
    if k not in rep_out and t in ex_out:
        kc, p10, g, fl = ex_out[t]
        rep_out[k] = {'kcal': kc, 'p': p10 / 10, 'n': 0, 's': 'P', 'x': t + ' (이름 그대로 표)', **({'ml': 1} if fl == 1 else {}),
                      **({'pu': '개', 'pg': g} if g else {}), '_rows': EX_ROWS.get(t, []), '_all': []}
        ex_out.pop(k, None)
        alias_report.append((k, t + '(이름 그대로 표)'))

keys = sorted(ex_out)
flat = []
for k in keys:
    flat.extend(ex_out[k])
rep_list = []
for k in sorted(rep_out):
    e = rep_out[k]
    # 종류: 2 이름 그대로만 · 1 원재료 · 3 원재료인데 값이 익힌 줄(고기 · 생선 구운것 — '생' 앞말로는 안 맞춘다, 12/21 r14 생오징어 → 구운 오징어)
    cooked = e['s'] == 'R' and re.search(r'구운것|삶은것|찐것|볶은것|데친것|튀긴것', e['x']) is not None
    rep_list.append([k, e['kcal'], e['p'], e.get('ml', 0), e.get('pu', ''), e.get('pg', 0)] + ([2] if k in EXACT_ONLY else [3] if cooked else [1] if e['s'] == 'R' else []))

import array, base64
u16 = array.array('H', flat)
if sys.byteorder != 'little':
    u16.byteswap()
data = {'v': 3, 'built': '2026-12-19',
        'source': '식품의약품안전처 식품영양성분 데이터베이스(공공데이터포털 통합식품영양성분정보 음식 · 가공식품 · 원재료성, 2026-11-30)',
        'rep': rep_list, 'exk': '\n'.join(keys), 'exv': base64.b64encode(u16.tobytes()).decode('ascii')}
out = os.path.join(REPO, 'functions', 'data', 'foodDb.json.gz')
os.makedirs(os.path.dirname(out), exist_ok=True)
raw = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
with gzip.GzipFile(out, 'wb', mtime=0) as f:
    f.write(raw)
if WITH_NUT:
    import nut_sidecar
    print('nut', nut_sidecar.write(REPO, OUT_REPORT, data['built'], data['source'], [r[0] for r in rep_list], rep_out, keys, ex_out, EX_ROWS, F, R, P))

with open(os.path.join(OUT_REPORT, 'rep_table.tsv'), 'w', encoding='utf-8') as f:
    f.write('key\tkcal100\tp100\tml\tpiece_u\tpiece_g\tn\tsrc\texamples\n')
    for k in sorted(rep_out):
        e = rep_out[k]
        f.write('\t'.join(map(str, [k, e['kcal'], e['p'], e.get('ml', 0), e.get('pu', ''), e.get('pg', 0), e['n'], e['s'], e['x']])) + '\n')

# 급식 100ml 줄과 분석 100g 줄 비교(같은 대표식품명)
cmp = defaultdict(lambda: {'g': [], 'ml': []})
for r in F:
    if r['식품기원명'].startswith('외식(프랜') or r['식품대분류명'] in DRINK_LV3:
        continue
    v = ok_vals(r)
    if v:
        cmp[r['대표식품명']]['ml' if '100ml' in r['영양성분함량기준량'] else 'g'].append(v[0])
ratios = [med(c['g']) / med(c['ml']) for c in cmp.values() if c['g'] and c['ml'] and med(c['ml']) > 0]

srcn = Counter(e['s'] for e in rep_out.values())
with open(os.path.join(OUT_REPORT, 'report.md'), 'w', encoding='utf-8') as f:
    f.write('# 음식표 빌드 리포트 (2026-12-19)\n\n')
    f.write(f'- 입력: 음식 {len(F):,} (프랜차이즈 {franchise_n:,}) · 가공식품 {len(P):,} 중 산 그대로 먹는 {p_used:,} · 원재료성 {len(R):,}\n')
    f.write(f'- 일반 이름 {len(rep_out):,}개 — 음식 분석(100g) {srcn["F"]:,} · 원재료 {srcn["R"]:,} · 가공 {srcn["P"]:,} · 급식 100ml {srcn["V"]:,} · 손표만 {srcn["C"]:,} (가공 끝말 묶음 {mined:,})\n')
    f.write(f'- 이름 그대로(브랜드 메뉴 · 상품) {len(ex_out):,}개 (상품 첫 낱말 브랜드 줄 {prefix_n:,} · 상품 이름 앞부분 {cprefix_n:,})\n')
    f.write(f'- 가공식품 중 kcal 이 같은 종류 중앙값의 2.5배 넘고 60 넘게 큰 줄(1회 분량 값을 100g 칸에 적은 것으로 보임) {p_outlier:,}줄 뺌\n')
    f.write(f'- r14: \'맛있는찬\' 100g 50kcal 미만 줄 · 고로케 · 까스 200kcal 미만(냉동 반제품) 줄 {p_bad:,}줄 뺌\n')
    f.write(f'- 파일 {os.path.getsize(out)/1e6:.2f}MB (풀면 {len(raw)/1e6:.1f}MB)\n')
    f.write(f'- 급식 100ml 줄 vs 분석 100g 줄: 같은 음식 {len(ratios)}종에서 분석값이 중앙 {med(ratios):.2f}배 → 분석값 우선\n\n')
    f.write('## 고기 · 달걀(익힌 것)\n\n' + ', '.join(f'{k} {n}줄' for k, n in meat_report) + '\n\n')
    f.write(f'## r8 거른 것\n\n- 급식 100ml 값만 있고 같은 대분류 분석값 0.5~2배 밖이라 뺀 이름 {len(v_drop)}개: ' + ', '.join(f'{k} {m}(대분류 {c} {fm})' for k, m, fm, c in v_drop[:40]) + '\n')
    f.write(f'- 버거 · 치킨 뗀 이름 중 일반 음식으로 끝나 뺀 것 {len(strip_drop)}개: ' + ', '.join(strip_drop[:30]) + '\n')
    f.write(f'- 업체 2곳 넘게 쓰는 피자 메뉴라 \'피자\' 뗀 이름도 일반 이름으로 넣은 것 {len(pizza_add)}개: ' + ', '.join(sorted(pizza_add)) + '\n')
    f.write('\n')
    f.write('## 이름 안에 든 일반 이름(가공식품 중앙값)\n\n' + ', '.join(f'{k} {n}개 → {t or "없음"}' for k, n, t in contains_report) + '\n\n')
    f.write('## 별칭\n\n' + ', '.join(f'{a}→{b}' for a, b in alias_report) + '\n\n')
    f.write('## 손으로 만든 요리표 → 공식 값\n\n| 열쇠 | 손표 kcal · 단백질 | 공식 kcal · 단백질 (줄 수, 출처, 예) | 조각 |\n|---|---|---|---|\n')
    for k, kc, p, o, pu, pg in cur_report:
        f.write(f'| {k} | {kc:g} · {p:g} | ' + (f'{o[0]} · {o[1]} ({o[2]}, {o[3]}, {o[4][:40]})' if o else '공식 없음 — 손표 유지') + f' | {pu or ""} {pg or ""} |\n')
print('rep', len(rep_out), dict(srcn), 'ex', len(ex_out), 'mined', mined, 'size', os.path.getsize(out), 'raw', len(raw), 'ratio', round(med(ratios), 2))
