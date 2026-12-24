# -*- coding: utf-8 -*-
"""바코드 → 상품 이름 표(functions/data/barcode.tsv.gz)를 만든다. (2026-12-24)

  python3 -I -X utf8 scripts/food-db/barcode/build_barcode.py <C005.csv.gz> <processed_15100066.csv> <functions/data/foodDb.json.gz> <출력 barcode.tsv.gz>

자료
 · C005 = 식품안전나라 '바코드연계제품정보'(바코드 · 품목보고번호 · 제품명 · 업소명). 인증키로 받은 파일 — 키 값은 저장소에 두지 않는다.
 · processed_15100066.csv = 식약처 통합식품영양성분정보(가공식품). 품목제조보고번호로 C005 와 이어진다.
 · foodDb.json.gz = 앱 음식표. 값(열량 · 단백질 · 나머지 성분)은 여기서만 읽는다 — 이 표는 '바코드 → 음식표에서 찾을 이름'만 담는다.

출력 한 줄: 바코드(13자리) \\t 상품 이름 \\t 업소 \\t 음식표에서 찾을 이름(상품 이름과 같으면 빈칸) \\t 깃발
 깃발 1 = 음식표에 그 이름이 있지만 품목보고번호로 이어진 원자료 줄과 열량이 15% 넘게 달라 값을 쓰지 않는다(같은 이름 다른 상품).
 음식표에 이름이 없는 상품도 줄은 남긴다 — 화면이 상품 이름을 보여 주고 이름으로 찾기 · 직접 적기로 넘긴다.
"""
import base64, csv, gzip, io, json, struct, sys, unicodedata, re, collections

C005, PROC, FOODDB, OUT = sys.argv[1:5]
csv.field_size_limit(1 << 30)


def norm(s):
    return re.sub(r'[^가-힣a-z0-9]', '', unicodedata.normalize('NFKC', s).lower())


def clean_product(nm):
    """build_food_db.py 의 것과 같다 — 음식표 열쇠는 이렇게 다듬은 이름으로 만든다(괄호 · 용량 · 묶음 수를 뗀다)"""
    s = unicodedata.normalize('NFKC', nm).replace('\ufeff', '')
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]|<[^>]*>|【[^】]*】', ' ', s)
    s = re.sub(r'^\s*[A-Za-z가-힣0-9]{1,6}\)', ' ', s)
    s = re.sub(r'\d+(?:\.\d+)?\s*(?:kg|mg|ml|g|l|ℓ|개입|개|입|봉|팩|매|ea|인분|구)', ' ', s, flags=re.I)
    s = re.sub(r'[x×*]\s*\d+', ' ', s, flags=re.I)
    return re.sub(r'\s+', ' ', s).strip()


def gtin13(raw):
    d = re.sub(r'\D', '', raw or '')
    if len(d) not in (8, 12, 13, 14):
        return None
    body, chk = d[:-1], int(d[-1])
    s = sum(int(c) * (3 if i % 2 == 0 else 1) for i, c in enumerate(reversed(body)))
    if (10 - s % 10) % 10 != chk:
        return None
    if len(d) == 14:
        if d[0] != '0':
            return None  # 묶음 단위(박스) 바코드
        d = d[1:]
    return d.zfill(13)


db = json.load(gzip.open(FOODDB, 'rt', encoding='utf-8'))
keys = db['exk'].split('\n')
if keys and keys[-1] == '':
    keys.pop()
vals = struct.unpack('<%dH' % (len(keys) * 4), base64.b64decode(db['exv']))
kcal_of = {k: vals[i * 4] for i, k in enumerate(keys)}
for r in db['rep']:
    kcal_of.setdefault(r[0], r[1])
print('음식표 이름', len(kcal_of))

by_report = collections.defaultdict(list)  # 품목제조보고번호 → [(이름 후보, 100g kcal)]
with open(PROC, encoding='utf-8-sig', newline='') as f:
    for r in csv.DictReader(f):
        no = re.sub(r'\D', '', r.get('품목제조보고번호') or '')
        if not no:
            continue
        try:
            k = float(r['에너지(kcal)'])
        except (ValueError, KeyError):
            continue
        nm = r['식품명'].strip()
        by_report[no].append((nm, k))
print('원자료 품목보고번호', len(by_report))

best = {}  # 바코드 → (끝난 상품인가, 허가일, 이름, 업소, 보고번호)
bad = collections.Counter()
with gzip.open(C005, 'rt', encoding='utf-8-sig', newline='') as f:
    for r in csv.DictReader(f):
        code = gtin13(r.get('BAR_CD'))
        name = re.sub(r'\s+', ' ', (r.get('PRDLST_NM') or '')).strip()
        if not code:
            bad['바코드 형식 아님'] += 1; continue
        if not name or '\t' in name:
            bad['이름 없음'] += 1; continue
        ended = 1 if (r.get('END_DT') or '').strip() or (r.get('CLSBIZ_DT') or '').strip() else 0
        cand = (ended, -int(re.sub(r'\D', '', r.get('PRMS_DT') or '') or 0), name, re.sub(r'\s+', ' ', (r.get('BSSH_NM') or '')).strip(), re.sub(r'\D', '', r.get('PRDLST_REPORT_NO') or ''))
        if code not in best or cand < best[code]:
            best[code] = cand

stat = collections.Counter()
lines = []
for code in sorted(best):
    _e, _d, name, maker, no = best[code]
    look, flag = '', ''
    rows = by_report.get(no, [])
    key = norm(name)
    if key not in kcal_of and norm(clean_product(name)) in kcal_of:
        look = clean_product(name); key = norm(look)
    if key in kcal_of:
        stat['이름이 음식표에 있음'] += 1
        if rows and all(abs(k - kcal_of[key]) > max(15, kcal_of[key] * 0.15) for _n, k in rows):
            flag = '1'; stat['· 그중 열량이 달라 값 안 씀'] += 1
    else:
        for nm, k in rows:  # 보고번호로 이어진 원자료 이름으로 찾는다
            for c in (nm, clean_product(nm), nm.split('_')[-1], clean_product(nm.split('_')[-1])):
                ck = norm(c)
                if ck in kcal_of and abs(k - kcal_of[ck]) <= max(15, kcal_of[ck] * 0.15):
                    look = c; break
            if look:
                break
        stat['보고번호로 이어 찾음' if look else '음식표에 없음(이름만)'] += 1
    lines.append('\t'.join((code, name, maker.replace('\t', ' '), look.replace('\t', ' '), flag)))

with gzip.GzipFile(OUT, 'wb', compresslevel=9, mtime=0) as g:
    g.write(('\n'.join(lines) + '\n').encode('utf-8'))
print('바코드', len(lines), dict(bad))
for k, v in stat.items():
    print(' ', k, v)
usable = stat['이름이 음식표에 있음'] - stat['· 그중 열량이 달라 값 안 씀'] + stat['보고번호로 이어 찾음']
print('값까지 나오는 바코드', usable, f'({usable * 100 / max(1, len(lines)):.1f}%)')
