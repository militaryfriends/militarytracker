"""폴바셋 · 포케올데이 · 파이브가이즈 · 지코바 공식 영양표를 official/<브랜드>.json 으로 옮긴다. (2026-12-25)

  python3 -I -X utf8 scripts/food-db/eatguide/official_new_1225.py <받아 둔 폴더> <저장소>

왜: 골라 담기 표에 없던 브랜드다. 넷 다 홈페이지에 영양표를 공개한다(또래오래는 공지 그림이라 손으로 옮겼다 — official/또래오래.json 의 note).

받는 법(열쇠 · 로그인 없음, 주소는 12/25 기준):
- 폴바셋: https://www.baristapaulbassett.co.kr/menu/View.pb?cid1=<갈래>&cid2=<상품> 의 '영양 정보' 글자
  → paul.json = [[상품 번호, 갈래(A 커피 · B 음료 · C 아이스크림 · D 음식), 이름, 영양 정보 글자], …]
- 포케올데이: https://pokeallday.co.kr/nutrition_info → poke_info.html (화면이 표를 그리려고 들고 있는 name · value 목록)
- 파이브가이즈: https://www.fiveguys.com/-/media/public-site/files/allergen-ingredients-and-nutrition-info/combined-guide/Korea-KO.pdf
  (한국 매장판 V011026) — 재료별 1회 제공량 값을 FG 에 옮겨 적었다
- 지코바: http://www.gcova.co.kr/sub_3_1.htm(양념) · sub_3_2.htm(소금) · sub_3_6.htm(순살) 의 '영양성분' 그림 /images/pop_info/info_1 ~ 5.jpg
  — 그림이라 GCO 에 손으로 옮겨 적었다("100g당 함량 기준으로 표기")

규칙
- 숫자는 공식 표에서 그대로 옮긴다. 없는 값은 뺀다. 열량과 탄 · 단 · 지가 15%(20kcal) 넘게 어긋나는 줄은 뺀다.
- 폴바셋: 스탠다드 크기만(에이드는 그란데뿐이라 그란데). 디카페인은 같은 메뉴가 두 줄로 보여 뺀다. 홀 케이크(롤 한 줄)도 뺀다.
  포화지방이 말이 안 되는 세 줄(로사피자 91g · 베이컨, 닭가슴살 샌드위치 0g)은 그 칸만 비운다.
- 포케올데이: 공식 표가 베이스 · 메인 토핑 · 소스를 따로 싣는다(고르는 대로 더하는 방식). 가장 흔한 차림인
  '베이스 하나 + 메인 토핑 하나'를 더해 한 그릇으로 만든다. 소스는 빼고 이름에 적는다. 비건 토핑은 비건 베이스에 더한다.
- 지코바: 100g 당 값 그대로. 한 마리 무게는 조리 전(950g 이상)만 적혀 있어 한 마리 값은 만들지 않는다. 탄수화물은 표에 없어 남는 열량으로 어림한다(cfe).
  윙 · 스틱은 영양성분이 없어 뺀다.
- 파이브가이즈: 재료 값을 더해 한 개로 만든다. 패티 수는 공식 메뉴 설명(버거 2장 · 리틀 1장)대로, 치즈 장수는 이름에 적는다. 나트륨 = 소금 × 0.4.
"""
import html, io, json, os, re, sys

RAW, REPO = sys.argv[1], sys.argv[2]
OUT = os.path.join(REPO, 'scripts', 'food-db', 'eatguide', 'official')
READ = '2026-12-25'
ORDER = ('n', 'k', 'kcal', 'p', 'g', 'c', 'f', 'su', 'sf', 'na', 'ml', 'per100', 'rep')


def num(v):
    m = re.match(r'\s*([\d,]+(?:\.\d+)?)', str(v))
    return float(m[1].replace(',', '')) if m else None


def item(**kv):
    """차례를 맞추고, 없는 칸은 뺀다. 1.0 은 1 로"""
    o = {}
    for k in ORDER:
        v = kv.get(k)
        if v is None or v is False or v == '':
            continue
        o[k] = int(v) if isinstance(v, float) and v == int(v) else round(v, 2) if isinstance(v, float) else v
    return o


def off(kcal, p, c, f):
    return abs(4 * c + 4 * p + 9 * f - kcal) > max(20, kcal * 0.15)


def save(name, cat, url, rep, items, note):
    head = {'n': name, 'c': cat, 'read': READ, 'url': url, 'merge': True, 'rep': rep, 'note': note}
    body = ',\n'.join('  ' + json.dumps(x, ensure_ascii=False) for x in items)
    text = json.dumps(head, ensure_ascii=False, indent=1)[:-2] + ',\n "items": [\n' + body + '\n ]\n}\n'
    json.loads(text)
    names = [x['n'] for x in items]
    assert len(names) == len(set(names)), [n for n in names if names.count(n) > 1]
    with io.open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print(name, '옮긴 줄', len(items))


# ─── 폴바셋 ──────────────────────────────────────────────────────────────────
PB_BLOCK = re.compile(r'제공량\((ml|g)\)\s*(\S+)\s*열량\(kcal\)\s*(\S+)\s*당류\(g\)\s*(\S+)\s*나트륨\(mg\)\s*(\S+)\s*단백질\(g\)\s*(\S+(?:\s*미만)?)\s*포화지방\(g\)\s*(\S+)')
PB_MEAL = [(r'피자|마르게리타|D\.O\.C', '피자'), (r'스파게티|까르보나라|포모도로|뇨끼', '스파게티'), (r'리조또', '리조또'),
           (r'샌드위치|잉글리쉬머핀|토스트|잠봉', '샌드위치'), (r'핫도그', '핫도그'), (r'샐러드', '샐러드')]
PB_SIDE = r'카프레제|반숙란'
PB_NAME = {'마르게리타': '마르게리타 피자', 'D.O.C': 'D.O.C 피자', '로사피자': '로사 피자', '루꼴라감베리피자': '루꼴라 감베리 피자',
           '고르곤졸라포르마지피자': '고르곤졸라 포르마지 피자', '트러플크림리조또': '트러플 크림 리조또', '크리미뇨끼카르토쵸': '크리미 뇨끼 카르토쵸',
           '베이컨까르보나라': '베이컨 까르보나라', '잠봉루꼴라베이글': '잠봉 루꼴라 베이글', '어니언대파베이글': '어니언 대파 베이글', '플레인베이글': '플레인 베이글',
           '상하롱소시지핫도그': '상하 롱소시지 핫도그', '햄치즈스크램블 토스트': '햄치즈 스크램블 토스트', '맛있는영양반숙란': '맛있는 영양 반숙란',
           '상하농원한라봉카스텔라(2P)': '상하농원 한라봉 카스텔라 (2조각)', '상하농원 한라봉 카스텔라': '상하농원 한라봉 카스텔라 (1개)',
           '상하농원에그촉촉카스텔라(W)': '상하농원 에그촉촉 카스텔라 (1개)', '상하농원에그촉촉카스텔라(하프)': '상하농원 에그촉촉 카스텔라 (하프)',
           '상하농원에그촉촉카스텔라(2P)': '상하농원 에그촉촉 카스텔라 (2조각)', '아이스 플랫화이트': '아이스 플랫 화이트'}
PB_SF_BAD = {'로사피자', '아이올리 베이컨 토마토 샌드위치', '바질 치폴레 닭가슴살 샌드위치'}


def paul():
    out, skip = [], []
    for _, cid, name, text in json.load(io.open(os.path.join(RAW, 'paul.json'), encoding='utf-8')):
        if '디카페인' in name or '(홀)' in name or name.startswith('VENTI') or name == '리스트레토':
            continue
        m = PB_BLOCK.search(text)
        if not m:
            skip.append(name)
            continue
        unit, g, kcal, su, na, p, sf = m.groups()
        g, kcal, su, na, sf = (num(x) for x in (g, kcal, su, na, sf))
        p = None if '미만' in p else num(p)
        if name in PB_SF_BAD:
            sf = None
        if kcal is None or 4 * (p or 0) + 4 * (su or 0) > kcal * 1.15 + 10:
            skip.append(f'{name}({kcal}kcal · 단백질 {p} · 당류 {su})')
            continue
        meal = next((r for pat, r in PB_MEAL if re.search(pat, name)), None) if cid == 'D' else None
        if cid in 'AB' or (cid == 'C' and re.search(r'라떼$', name)):
            k = 'd'
        else:
            k = 's' if re.search(PB_SIDE, name) else 'm' if meal else 't'
        out.append(item(n=re.sub(r'(?<=[가-힣])\(', ' (', PB_NAME.get(name, name).replace(' WITH ', ' with ')), k=k, kcal=kcal, p=p, g=g, su=su, sf=sf, na=na, ml=unit == 'ml', rep=meal if k == 'm' else None))
    out.sort(key=lambda x: 'msdt'.index(x['k']))
    save('폴바셋', 'cafe', 'https://www.baristapaulbassett.co.kr/menu/list.pb?cid1=A', '', out,
         '메뉴마다 있는 영양 정보 글자. 음료는 스탠다드 크기(에이드는 그란데). 디카페인 · 홀 케이크는 뺐다. 탄수화물 · 지방은 표에 없다. '
         '로사 피자 · 아이올리 베이컨 토마토 샌드위치 · 바질 치폴레 닭가슴살 샌드위치의 포화지방(91g · 0g · 0g)은 맞지 않아 비웠다'
         + (' · 뺀 줄: ' + ' · '.join(skip) if skip else ''))


# ─── 포케올데이 ──────────────────────────────────────────────────────────────
def poke():
    s = io.open(os.path.join(RAW, 'poke_info.html'), encoding='utf-8', errors='ignore').read()
    wraps = [(m.start(), m[1]) for m in re.finditer(r'(wrap\d+)', s)]
    T = {}
    for m in re.finditer(r"name\s*:\s*(['\"])(.*?)\1\s*,\s*value\s*:\s*(['\"])(.*?)\3", s, re.S):
        w = [x for x in wraps if x[0] < m.start()][-1][1]
        name = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<br\s*/?>', ' ', m[2]))).strip()
        cell = m[4].split('|')
        v = dict(zip(('kcal', 'na', 'c', 'su', 'p', 'f', 'ch', 'sf'), (num(x) for x in cell[1:9])))
        T.setdefault(w, []).append((name, cell[0].strip(), v))
    grams = lambda q: num(re.search(r'\((\d+g)\)', q)[1]) if re.search(r'\(\d+g\)', q) else 0 if 'ea' in q else num(q)
    out, skip = [], []

    def put(name, k, g, v, ml=False):
        if off(v['kcal'], v['p'], v['c'], v['f']):
            skip.append(name)
            return
        sf = v['sf'] if v['sf'] <= v['f'] + 0.1 else None  # 카페라떼: 콜레스테롤과 포화지방 칸이 밀려 있다
        out.append(item(n=name, k=k, kcal=v['kcal'], p=v['p'], g=g, c=v['c'], f=v['f'], su=min(v['su'], v['c']), sf=sf, na=v['na'], ml=ml))

    base = {n: (num(g), v) for n, g, v in T['wrap1']}
    for top, g, v in T['wrap2']:
        if off(v['kcal'], v['p'], v['c'], v['f']):
            skip.append(f'{top} 포케')
            continue  # 토핑 값이 맞지 않으면 더한 한 그릇도 믿을 수 없다
        for label in ('곡물밥', '메밀면', '채소만'):
            bg, bv = base[f'비건 ({label}) POKE' if top.startswith('비건') else f'{label} POKE']
            put(f'{top} 포케 ({label}, 소스 빼고)', 'm', bg + num(g), {a: bv[a] + v[a] for a in bv})
    for n, g, v in T['wrap6']:
        put(f'프로틴 포케 {n}', 'm', num(g), v)
    for n, g, v in T['wrap5']:
        put(f'밸런스 박스 {n}', 'm', num(g), v)
    for w in ('wrap10', 'wrap9', 'wrap11'):
        for n, g, v in T[w]:
            put(n, 'm', num(g), v)
    for n, g, v in T['wrap7']:
        n = re.sub(r'^\(쉐이킷면\) (.*)$', r'\1 (쉐이킷면)', n)
        put(n, 't' if '아사이볼' in n else 'm' if re.search(r'든든랩|크런치 랩|쉐이킷면', n) else 's', grams(g), v)
    for n, g, v in T['wrap8']:
        oz = '16oz' in g
        put(n, 'd', 473 if oz else num(g), v, ml=True)
    for n, g, v in T['wrap2']:
        put(f'(추가) {n}', 'x', num(g), v)
    for n, g, v in T['wrap4']:
        n = n if n.startswith('(추가)') else f'(추가) {n}'
        put(n + (' 2개' if g == '2ea' else ''), 'x', grams(g), v)
    for n, g, v in T['wrap3']:
        put(n if '소스' in n else n + ' 소스', 'a', num(g), v)
    save('포케올데이', 'salad', 'https://pokeallday.co.kr/nutrition_info', '샐러드', out,
         "공식 표는 베이스 · 메인 토핑 · 소스를 따로 싣는다. '○○ 포케' 줄은 베이스 값 + 메인 토핑 값이고 소스는 뺐다(소스는 따로 고른다). "
         '비건 숯불 직화 미트는 비건 베이스에 더했다. 수비드 스테이크 무게는 조리 전. 16oz 는 473ml 로 적었다'
         + (' · 열량이 맞지 않아 뺀 줄: ' + ' · '.join(skip) if skip else ''))


# ─── 파이브가이즈 ────────────────────────────────────────────────────────────
#            열량   지방  포화   탄    당   단   소금(g) 제공량(g)
FG = {
    '베이컨': (76, 5.46, 2.10, 0.6, 0.1, 6.2, 0.64, 14), '패티': (195, 14, 5.59, 0.1, 0.1, 18, 0.13, 67),
    '소시지': (231, 20.9, 10.56, 0.99, 0.9, 9.88, 1.49, 76), '버거빵': (238, 7.52, 2.57, 37.6, 6.2, 6.0, 0.49, 77),
    '핫도그빵': (215, 6.72, 2.26, 34, 5.9, 5.3, 0.47, 70), '치즈': (61.2, 5.3, 3.3, 0.9, 0.5, 3.2, 0.79, 17.4),
    '리틀 감자튀김': (694, 41, 5.63, 74, 1, 10, 1.11, 256), '레귤러 감자튀김': (1122, 66, 9.11, 120, 1.7, 17, 1.79, 414),
    '라지 감자튀김': (1491, 88, 12, 160, 2.2, 23, 2.38, 550),
    '쉐이크 베이스': (705.8, 37.7, 24.9, 84.2, 80.2, 8.8, 0.8, 401), '휘핑크림': (75.9, 7.2, 4.7, 2.3, 2.2, 0.9, 0.04, 26),
    '초콜릿': (218, 2, 1.2, 47.6, 30.4, 1.3, 0, 69), '딸기': (94, 0.2, 0.1, 23.2, 23.2, 0.3, 0.02, 80),
    '오레오': (125, 5.8, 3.1, 17.5, 9.2, 0.8, 0.25, 25), '바나나': (158, 1, 0.3, 37, 35, 0.4, 0, 80),
    '마요네즈': (113, 12, 2, 0.3, 0.3, 0.2, 0.2, 15), '케첩': (14, 0, 0, 3.2, 3.2, 0.2, 0.25, 14),
    'BBQ 소스': (18.2, 0.1, 0, 4.4, 4.2, 0.1, 0.3, 12), '구운 버섯': (9.3, 0.1, 0, 1, 0.6, 0.8, 0.27, 32), '구운 양파': (11, 0.1, 0, 2.5, 1.5, 0.4, 0, 27),
}


def five():
    out = []

    def put(name, k, *parts):
        v = [sum(FG[a][i] * q for a, q in parts) for i in range(8)]
        assert not off(v[0], v[5], v[3], v[1]), (name, v)
        out.append(item(n=name, k=k, kcal=v[0], p=v[5], g=v[7], c=v[3], f=v[1], su=min(v[4], v[3]), sf=v[2], na=v[6] * 400))

    B, P, C, S = '버거빵', '패티', '치즈', '베이컨'
    for little, n in (('', 2), ('리틀 ', 1)):
        put(f'{little}햄버거 (패티 {n}장)', 'm', (B, 1), (P, n))
        put(f'{little}치즈버거 (패티 {n}장 · 치즈 {n}장)', 'm', (B, 1), (P, n), (C, n))
        put(f'{little}베이컨 버거 (패티 {n}장 · 베이컨 2조각)', 'm', (B, 1), (P, n), (S, 1))
        put(f'{little}베이컨 치즈버거 (패티 {n}장 · 치즈 {n}장 · 베이컨 2조각)', 'm', (B, 1), (P, n), (C, n), (S, 1))
    put('핫도그', 'm', ('핫도그빵', 1), ('소시지', 1))
    put('치즈 핫도그 (치즈 1장)', 'm', ('핫도그빵', 1), ('소시지', 1), (C, 1))
    put('베이컨 핫도그 (베이컨 2조각)', 'm', ('핫도그빵', 1), ('소시지', 1), (S, 1))
    put('베이컨 치즈 핫도그 (치즈 1장 · 베이컨 2조각)', 'm', ('핫도그빵', 1), ('소시지', 1), (C, 1), (S, 1))
    for n in ('리틀 감자튀김', '레귤러 감자튀김', '라지 감자튀김'):
        put(n, 's', (n, 1))
    put('밀크쉐이크 (휘핑크림 포함)', 'd', ('쉐이크 베이스', 1), ('휘핑크림', 1))
    for mix in ('초콜릿', '딸기', '오레오', '바나나'):
        put(f'{mix} 밀크쉐이크 (휘핑크림 포함)', 'd', ('쉐이크 베이스', 1), ('휘핑크림', 1), (mix, 1))
    put('(추가) 패티 1장', 'x', (P, 1)); put('(추가) 치즈 1장', 'x', (C, 1)); put('(추가) 베이컨 2조각', 'x', (S, 1))
    put('(추가) 구운 버섯', 'x', ('구운 버섯', 1)); put('(추가) 구운 양파', 'x', ('구운 양파', 1))
    for n in ('마요네즈', '케첩', 'BBQ 소스'):
        put(n, 'a', (n, 1))
    save('파이브가이즈', 'burger', 'https://www.fiveguys.co.kr/menu', '햄버거', out,
         '한국 매장판 영양표(V011026 PDF)의 재료 값을 더했다 — 소스 · 채소는 뺀 값(무료 토핑이라 사람마다 다르다). '
         '버거 패티 2장 · 리틀 1장은 공식 메뉴 설명, 치즈 장수는 표에 없어 이름에 적었다. 핫도그 소시지의 당류는 "<1" 로만 적혀 있어 0.9 로 더했다')


# ─── 지코바 ──────────────────────────────────────────────────────────────────
#                    열량    나트륨   당    지방  포화   단백질   (100g 당)
GCO = {
    '양념구이': (213.48, 327.46, 5.7, 8.04, 2.12, 24.11), '소금구이': (216.92, 91.84, 0, 10.52, 2.87, 30.54),
    '순살 양념구이': (238.26, 428, 6.98, 11.1, 3.1, 21.84), '순살 소금구이': (214.74, 137.12, 0, 10.54, 3.27, 29.89),
    '순살 반반 (양념+소금)': (237.74, 308.85, 3.60, 11.5, 3.32, 24.94),
}


def gco():
    out = []
    for n, (kcal, na, su, f, sf, p) in GCO.items():
        c = max(su, (kcal - 4 * p - 9 * f) / 4)  # 표에 탄수화물이 없다 — 남는 열량을 탄수화물로
        assert not off(kcal, p, c, f), n
        out.append(item(n=n, k='m', kcal=kcal, p=p, g=100, c=round(c, 1), f=f, su=su, sf=sf, na=na, per100=True) | {'cfe': True})
    save('지코바', 'chicken', 'http://www.gcova.co.kr/sub_3_1.htm', '치킨', out,
         "메뉴 화면마다 있는 영양성분 그림(100g 당)을 옮겼다. 표에 탄수화물이 없어 남는 열량으로 어림했다(cfe). "
         '한 마리 무게는 조리 전(950g 이상 · 순살 750g 이상)만 적혀 있어 한 마리 값은 싣지 않는다. 윙 · 스틱은 영양성분이 없다')


paul(); poke(); five(); gco()
