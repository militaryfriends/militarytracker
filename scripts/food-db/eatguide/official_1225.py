"""스타벅스 · 빽다방 · 롯데리아 공식 영양표를 official/<브랜드>.json 으로 옮긴다. (2026-12-25)

  python3 -I -X utf8 scripts/food-db/eatguide/official_1225.py <받아 둔 폴더> <저장소>

왜: 식약처 표로 넣은 이 세 곳의 값을 공식 표와 견주니 스타벅스 톨 79개 중 24개, 빽다방 114개 중 27개,
롯데리아 34개 중 3개가 10% 넘게 달랐다(식약처 표가 옛 조리법 · 다른 크기의 값을 싣고 있었다).

받는 법(열쇠 · 로그인 없음, 주소는 12/25 기준):
- 스타벅스: POST https://www.starbucks.co.kr/menu/productListAjax.do  (CATE_CD=<분류>&SOLD_OUT=1) → sb_<분류>.json
  분류 W0000171 · W0000060 · W0000003 · W0000004 · W0000005 · W0000422 · W0000061 · W0000075 · W0000053 · W0000062
  (음료 화면 '영양정보로 보기'가 쓰는 주소. 값은 톨 355ml 기준)
- 빽다방: https://paikdabang.com/menu/menu_coffee/ · menu_drink/ · menu_ccino/ → paik_coffee.html · paik_drink.html · paik_ccino.html
- 롯데리아: https://www.lotteeatz.com/upload/etc/ria/items.html → ria_items.html

규칙
- 숫자는 공식 표에서 그대로 옮긴다. 없는 값은 뺀다.
- **앱 표에 이미 있는 줄 가운데 이름과 크기가 같은 메뉴만** 옮긴다(이름은 앱 표의 것을 그대로 써서 그 줄의 값이 바뀐다).
  공식 표에만 있는 메뉴는 넣지 않는다 — 이름이 조금 다른 같은 메뉴가 두 줄로 보이는 것을 막으려고.
- 스타벅스는 톨(355ml) 줄만. 트렌타 줄은 뺀다. 그래도 같은 이름이 두 번 나오면(따뜻한 것 · 아이스가 한 이름) 어느 쪽인지 몰라 뺀다.
- 빽다방은 공식 표의 컵 용량을 같이 옮긴다. 같은 이름이 값이 다르게 두 번 나오면 뺀다.
"""
import glob, io, json, os, re, sys

RAW, REPO = sys.argv[1], sys.argv[2]
OUT = os.path.join(REPO, 'scripts', 'food-db', 'eatguide', 'official')
READ = '2026-12-25'
guide = json.load(io.open(os.path.join(REPO, 'src', 'data', 'eatGuide.json'), encoding='utf-8'))
rows_of = lambda brand: [b for b in guide['brands'] if b['n'] == brand][0]['i']


def num(v):
    try:
        v = str(v).replace(',', '').strip()
        if v.startswith('.'):
            v = '0' + v
        return float(v)
    except Exception:
        return None


def put(item, **kv):
    for k, v in kv.items():
        if v is not None:
            item[k] = v
    return item


def save(name, cat, url, rep, items, note):
    o = {'n': name, 'c': cat, 'read': READ, 'url': url, 'merge': True, 'rep': rep, 'note': note, 'items': items}
    with io.open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(o, ensure_ascii=False, indent=0) + '\n')
    print(name, '옮긴 줄', len(items))


# ─── 스타벅스 ────────────────────────────────────────────────────────────────
SB_ALIAS = {'오늘의커피': '브루드커피', '아이스커피': '아이스브루드커피', '제주유기녹차': '제주녹차', '아이스제주유기녹차': '아이스제주녹차',
            '제주유기농말차로만든라떼': '제주말차라떼', '아이스제주유기농말차로만든라떼': '아이스제주말차라떼',
            '제주유기농말차로만든크림프라푸치노': '제주말차크림프라푸치노', '시그니처초콜릿': '시그니처핫초콜릿',
            '아이스플러피판다초콜릿': '플러피판다아이스초콜릿', '아이스사케라또비안코오버': '사케라또비안코오버아이스'}


def sb_key(n):
    n = re.sub(r'\s*\((Tall)\)', '', n)
    ice = 'ICED' in n
    n = re.sub(r'(아이스\(ICED\)|핫\(HOT\))', '', n)
    k = ('아이스' if ice else '') + re.sub(r'\s', '', n)
    return SB_ALIAS.get(k, k)


# 음료 화면이 이름 뒤에 '(Trenta)' 를 붙이는 상품 번호 — 화면이 /common/getAdmData.do (TRENTA_SKU_LIST) 로 받는 목록(12/25)
SB_TRENTA = {'9200000004770', '9200000004769', '9200000004753', '9200000004786', '9200000005310'}


def starbucks():
    off, twice = {}, set()
    for f in sorted(glob.glob(os.path.join(RAW, 'sb_W*.json'))):
        for x in json.load(io.open(f, encoding='utf-8'))['list']:
            if x['product_CD'] in SB_TRENTA:
                continue
            k = re.sub(r'\s', '', x['product_NM'])
            if k in off:
                twice.add(k)
            off[k] = x
    items, miss = [], []
    for it in rows_of('스타벅스'):
        if it[4] != 'd' or '(Tall)' not in it[0] or it[3] != 355:
            continue
        k = sb_key(it[0])
        x = off.get(k)
        kcal = num(x['kcal']) if x else None
        if x is None or k in twice or kcal is None:
            miss.append(it[0]); continue
        items.append(put({'n': it[0], 'kcal': kcal}, p=num(x['protein']), g=355.0, k='d', ml=True, c=num(x['chabo']), f=num(x['fat']),
                         su=num(x['sugars']), sf=num(x['sat_FAT']), na=num(x['sodium'])))
    print('스타벅스 톨 줄 중 공식 표에서 못 찾았거나 두 번 나온 것', len(miss), miss)
    save('스타벅스', 'cafe', 'https://www.starbucks.co.kr/menu/drink_list.do', '', items,
         "음료 화면 '영양정보로 보기'(톨 355ml 기준)에서 옮김. 앱 표의 톨 줄과 이름이 같은 음료만. 그란데 · 병음료 · 푸드는 식약처 값 그대로")


# ─── 빽다방 ──────────────────────────────────────────────────────────────────
def paik_key(n):
    """이름 열쇠 — (바탕 이름, 온도 H · I · '') . '(BASIC)' 은 떼고 '(SOFT)' 는 '소프트', '빽사이즈' 는 뒤로 보낸다."""
    n = n.replace('&amp;', '&').replace('(BASIC)', '').replace('(SOFT)', ' 소프트').strip()
    hot = bool(re.search(r'\(HOT\)|HOT$|핫$', n.replace('빽사이즈', '').strip()))
    ice = bool(re.search(r'\(ICED\)|ICED$|아이스$', n.replace('빽사이즈', '').strip()))
    big = '빽사이즈' in n
    n = n.replace('빽사이즈', '').strip()
    n = re.sub(r'\((HOT|ICED)\)|\s(HOT|ICED)$', '', n).strip()
    n = re.sub(r'\s(핫|아이스)$', '', n)
    n = re.sub(r'\s', '', n) + ('#빽' if big else '')
    return n, ('H' if hot else 'I' if ice else '')


LABEL = {'열량': 'kcal', '칼로리': 'kcal', '나트륨': 'na', '당류': 'su', '포화지방': 'sf', '단백질': 'p'}


def paik():
    off, clash = {}, set()
    for f in ('paik_coffee.html', 'paik_drink.html', 'paik_ccino.html'):
        h = io.open(os.path.join(RAW, f), encoding='utf-8', errors='replace').read()
        for blk in re.split(r'<h3 class="font-bl">', h)[1:]:
            name = re.sub(r'<[^>]+>', '', blk[:blk.index('</h3>')]).strip()
            v = {}
            for lab, val in re.findall(r'<li>\s*<div>([^<(]+)[^<]*</div>\s*<div>([^<]*)</div>', blk):
                kk = LABEL.get(lab.strip())
                if kk and kk not in v and num(val) is not None:
                    v[kk] = num(val)
            m = re.search(r'컵용량\s*:\s*([\d.]+)\s*ml', blk)
            if m:
                v['g'] = float(m.group(1))
            if 'kcal' not in v:
                continue
            k = paik_key(name)
            if k in off and off[k] != v:
                clash.add(k)
            off[k] = v
    temps = {}
    for base, t in off:
        temps.setdefault(base, set()).add(t)
    items, used = [], set()
    for it in rows_of('빽다방'):
        if it[4] != 'd':
            continue
        k = paik_key(it[0])
        if k not in off and k[1] == '' and len(temps.get(k[0], ())) == 1:
            k = (k[0], next(iter(temps[k[0]])))  # 앱 표에 온도 표시가 없고 공식 표에 한 가지 온도만 있는 메뉴(에이드 · 주스 등)
        v = off.get(k)
        if v is None or k in clash:
            continue
        used.add(k)
        items.append(put({'n': it[0], 'kcal': v['kcal']}, p=v.get('p'), g=v.get('g'), k='d', ml=True, su=v.get('su'), sf=v.get('sf'), na=v.get('na')))
    print('빽다방 공식 메뉴', len(off), '· 값이 엇갈려 뺀 이름', len(clash), '· 앱 표에 없어 안 옮긴 것', len([k for k in off if k not in used and k not in clash]))
    save('빽다방', 'cafe', 'https://paikdabang.com/menu/menu_coffee/', '', items,
         '메뉴 화면(커피 · 음료 · 빽스치노)의 영양 성분에서 옮김. 용량은 화면의 컵 용량. 앱 표와 이름이 같은 음료만')


# ─── 롯데리아 ────────────────────────────────────────────────────────────────
def lotteria(debug=False):
    h = io.open(os.path.join(RAW, 'ria_items.html'), encoding='utf-8', errors='replace').read()
    norm = lambda s: re.sub(r'[^가-힣a-z0-9]', '', s.lower())
    off = {}
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', h, re.S):
        cells = [re.sub(r'<[^>]+>', '', c).strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S)]
        if debug and (len(off) < 1) and cells:
            print('  줄', len(cells), cells[:11])
        nums = [num(re.sub(r'\(.*?\)', '', c)) for c in cells]  # '23(43%)' → 23 (괄호 안은 하루 기준치 비율)
        # 이름 · 알레르기 · 중량 · 열량 · 단백질 · 나트륨 · 당류 · 포화지방 (· 카페인) · 원산지 — 분류 칸(th)이 앞에 붙는 줄이 있다
        for i, c in enumerate(cells[:2]):
            w = nums[i + 2:i + 8]
            if c and nums[i] is None and len(w) == 6 and all(a is not None for a in w[:2]):
                off[norm(c)] = (c, w)
                break
    if debug:
        print('  롯데리아 공식 줄', len(off), list(off.values())[:3])
    items = []
    for it in rows_of('롯데리아'):
        v = off.get(norm(it[0]))
        if v is None:
            continue
        g, kcal, p, na, su, sf = v[1]
        items.append(put({'n': it[0], 'kcal': kcal}, p=p, g=g, k=it[4], su=su, sf=sf, na=na))
    save('롯데리아', 'burger', 'https://www.lotteeatz.com/upload/etc/ria/items.html', '햄버거', items,
         '영양성분표 화면에서 옮김. 앱 표와 이름이 같은 메뉴만. 세트는 범위로만 적혀 있어 넣지 않음')


if __name__ == '__main__':
    starbucks(); paik(); lotteria(debug='-v' in sys.argv)
