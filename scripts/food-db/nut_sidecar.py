"""음식표(foodDb.json.gz)의 열쇠마다 나머지 영양 성분을 붙이는 곁표(foodNut)를 만든다. (2026-12-23)

build_food_db.py 가 열량 · 단백질을 고른 **바로 그 줄들**에서 같은 방식(중앙값 · 그 줄 값)으로 뽑는다.
그래서 열쇠 순서가 음식표와 똑같고, 사진 기록 · 식사 가이드와 숫자가 어긋나지 않는다.

결과(저장소 functions/data):
  foodNut.json     머리말 — 성분 목록 · 단위 · 배율 · 열쇠 수 · 열쇠 지문
  foodNut.bin.gz   성분마다 Uint16(리틀엔디언) × (rep 열쇠 수 + 이름 그대로 열쇠 수),
                   그 뒤 열쇠마다 표시 1바이트, 그 뒤 열쇠마다 어림 표시 Uint32(리틀엔디언)
                   0xFFFF = 정보 없음(0 과 다르다)

표시 1바이트: bit2 다른 자료(같은 이름)에서 채운 성분 있음
              bit4~5 자료 종류: 0 모름 · 1 분석 · 2 표시(수집) · 3 재료표 계산(산출)
어림 표시 Uint32: i 번째 비트 = NUT 의 i 번째 성분이 공식 값이 아니라 어림(v2, 12/24)

어림(탄수화물 · 지방): 프랜차이즈 메뉴는 법으로 5가지(열량 · 당류 · 단백질 · 포화지방 · 나트륨)만 표시한다.
  남은 열량 E = 열량 − 4×단백질 을, 같은 종류(대표식품명) 음식의 '포화지방/지방' 중앙 비율로 나눈다.
  지방 = 포화지방 ÷ 비율, 탄수화물 = (E − 9×지방) ÷ 4, 탄수화물은 당류보다 작을 수 없다.
  얼마나 맞는지는 report 의 '어림 검증'(값이 다 있는 프랜차이즈 줄로 가려 놓고 맞혀 봄)에 적는다.

어림(무기질 · 비타민 · 식이섬유 · 콜레스테롤, 12/24 대표 결정): 브랜드 메뉴 · 상품은 이 성분들이 거의 없다(0~3%).
  같은 종류(대표식품명)의 분석 · 재료표 계산 음식에서 '열량 1kcal 당 함량'의 중앙값을 구해 이 음식의 열량만큼 곱한다.
  기준 줄이 3개 이상인 종류만. 상품 표시 값은 기준에 넣지 않는다(칼슘 등을 적은 상품은 강화 제품이라 한쪽으로 쏠린다).
  얼마나 맞는지는 report 의 '무기질 · 비타민 어림 검증'(한 줄씩 빼고 나머지로 맞혀 봄)에 적는다.
"""
import array, gzip, hashlib, json, math, os, statistics
from collections import defaultdict, Counter


class K(float):
    """열량 값에 원본 줄을 달아 둔다 — build_food_db 의 줄 튜플 x[0] 이 이것이다."""
    pass


# (짧은 이름, 원본 열 이름, 단위, 배율)  값 × 배율 을 Uint16 으로. 0xFFFF = 없음
NUT = [
    ('c', '탄수화물(g)', 'g', 100), ('f', '지방(g)', 'g', 100), ('su', '당류(g)', 'g', 100), ('fb', '식이섬유(g)', 'g', 100),
    ('sf', '포화지방산(g)', 'g', 100), ('tf', '트랜스지방산(g)', 'g', 100), ('na', '나트륨(mg)', 'mg', 1), ('ch', '콜레스테롤(mg)', 'mg', 1),
    ('ca', '칼슘(mg)', 'mg', 1), ('fe', '철(mg)', 'mg', 100), ('ph', '인(mg)', 'mg', 1), ('k', '칼륨(mg)', 'mg', 1),
    ('va', '비타민 A(μg RAE)', 'μg', 1), ('rt', '레티놀(μg)', 'μg', 1), ('bc', '베타카로틴(μg)', 'μg', 1),
    ('b1', '티아민(mg)', 'mg', 1000), ('b2', '리보플라빈(mg)', 'mg', 1000), ('b3', '니아신(mg)', 'mg', 100),
    ('vc', '비타민 C(mg)', 'mg', 10), ('vd', '비타민 D(μg)', 'μg', 100),
]
IDX = {n[0]: i for i, n in enumerate(NUT)}
GRAM = {'c', 'f', 'su', 'fb', 'sf', 'tf'}
NONE = 0xFFFF
MIN_COVER = 0.3   # 줄의 30% 이상에 값이 있어야 그 성분을 쓴다
GEN = {'분석': 1, '수집': 2, '산출': 3}


def num(v):
    try:
        x = float(str(v).replace(',', '').strip())
        return x if x == x and x != math.inf else None
    except Exception:
        return None


def val(r, i):
    """원본 줄의 i 번째 성분. 음수 · 100g 에 100g 넘는 값은 오류로 보고 없음."""
    code, col, _, _ = NUT[i]
    x = num(r.get(col))
    if x is None or x < 0:
        return None
    if code in GRAM and x > 100.5:
        return None
    return x


def med(xs):
    return statistics.median(xs)


class Est:
    """탄수화물 · 지방 어림에 쓰는 종류별 비율표."""

    def __init__(self, rows, skip=None):
        sf_by, fs_by = defaultdict(list), defaultdict(list)
        sf_cat, fs_cat = defaultdict(list), defaultdict(list)
        for r in rows:
            if skip and skip(r):
                continue
            f, c, sf = val(r, IDX['f']), val(r, IDX['c']), val(r, IDX['sf'])
            if f is None or c is None:
                continue
            rep, cat = r.get('대표식품명', ''), r.get('식품대분류명', '')
            if f >= 0.5 and sf is not None and 0 < sf <= f * 1.02:
                sf_by[rep].append(sf / f); sf_cat[cat].append(sf / f)
            e = 4 * c + 9 * f
            if e >= 5:
                fs_by[rep].append(9 * f / e); fs_cat[cat].append(9 * f / e)
        self.sf = {k: med(v) for k, v in sf_by.items() if len(v) >= 5}
        self.fs = {k: med(v) for k, v in fs_by.items() if len(v) >= 5}
        self.sf_cat = {k: med(v) for k, v in sf_cat.items() if len(v) >= 20}
        self.fs_cat = {k: med(v) for k, v in fs_cat.items() if len(v) >= 20}

    def cf(self, kcal, p, su, sf, rep, cat):
        """→ (탄수화물, 지방) 어림. 못 하면 None"""
        if '주류' in (cat or '') or kcal is None or p is None:
            return None  # 술은 알코올 열량이 섞여 있어 나눌 수 없다
        e = max(0.0, kcal - 4 * p)
        ratio = self.sf.get(rep) or self.sf_cat.get(cat)
        share = self.fs.get(rep)
        if share is None:
            share = self.fs_cat.get(cat)
        if sf is not None and sf > 0 and ratio:
            f = sf / ratio
        elif sf is not None and sf == 0 and share is not None and share < 0.15:
            f = 0.0  # 포화지방 0 이고 원래 기름이 거의 없는 종류(아메리카노 · 탄산음료)
        elif share is not None:
            f = share * e / 9
            if sf is not None:
                f = max(f, sf)
        else:
            return None
        f = min(f, e / 9)
        c = (e - 9 * f) / 4
        if su is not None and c < su:
            c = min(su, e / 4)
            f = max(0.0, (e - 4 * c) / 9)
        return round(c, 2), round(f, 2)


MICRO = [i for i, n in enumerate(NUT) if n[0] not in ('c', 'f')]  # 탄 · 지 말고 전부 — 같은 종류 음식 값으로 어림할 수 있는 성분


def ref_row(r):
    """어림의 기준으로 쓸 줄 — 분석 · 재료표 계산만(상품 · 업체 표시 값은 뺀다)"""
    return r.get('데이터생성방법명') in ('분석', '산출') and r.get('데이터구분명') != '가공식품'


class MicroEst:
    """같은 종류(대표식품명) 음식의 '열량 1kcal 당 함량' 중앙값"""
    MIN_ROWS = 3

    def __init__(self, rows):
        self.by = defaultdict(lambda: defaultdict(list))  # 대표식품명 → 성분 번호 → [(함량/kcal, 줄 id)]
        for n, r in enumerate(rows):
            if not ref_row(r):
                continue
            k = num(r.get('에너지(kcal)'))
            if k is None or k < 20:
                continue
            rep = r.get('대표식품명', '')
            if not rep or rep == '해당없음':
                continue
            for i in MICRO:
                v = val(r, i)
                if v is not None:
                    self.by[rep][i].append((v / k, id(r)))

    def get(self, rep, i, kcal, skip=None):
        xs = [d for d, rid in self.by.get(rep, {}).get(i, ()) if rid != skip]
        if len(xs) < self.MIN_ROWS or kcal is None or kcal < 20:
            return None
        return med(xs) * kcal

    def loo(self, rows):
        """한 줄씩 빼고 나머지로 맞혀 본다 → 성분별 상대 오차"""
        out = {}
        for i in MICRO:
            errs = []
            for r in rows:
                if not ref_row(r):
                    continue
                k, v = num(r.get('에너지(kcal)')), val(r, i)
                if k is None or k < 20 or v is None:
                    continue
                e = self.get(r.get('대표식품명', ''), i, k, skip=id(r))
                if e is None:
                    continue
                floor = 0.05 * {1: 300, 100: 5, 1000: 0.5, 10: 20}.get(NUT[i][3], 1)  # 아주 작은 값끼리의 오차는 뭉갠다
                errs.append(abs(e - v) / max(v, floor))
            if errs:
                errs.sort()
                out[NUT[i][1]] = {'rows': len(errs), 'median_rel_err': round(errs[len(errs) // 2], 2),
                                  'within_30pct': round(100 * sum(1 for x in errs if x <= 0.3) / len(errs)), 'within_2x': round(100 * sum(1 for x in errs if x <= 1.0) / len(errs))}
        return out


def vector(rows, all_rows, kcal, p, est, micro=None):
    """고른 줄들 → (성분값 20칸(없으면 None), 표시 바이트, 어림 표시 비트)"""
    mask = 0
    srcs = [x[0].src for x in rows if isinstance(x[0], K)]
    alls = [x[0].src for x in (all_rows or []) if isinstance(x[0], K)]
    out = [None] * len(NUT)
    flag = 0
    if srcs:
        gen = Counter(GEN.get(s.get('데이터생성방법명', ''), 0) for s in srcs).most_common(1)[0][0]
        flag |= gen << 4
    for i in range(len(NUT)):
        vs = [v for v in (val(s, i) for s in srcs) if v is not None]
        if vs and len(vs) >= max(1, math.ceil(MIN_COVER * len(srcs))):
            out[i] = med(vs)
        elif len(alls) > len(srcs):
            va = [v for v in (val(s, i) for s in alls) if v is not None]
            if len(va) >= max(2, math.ceil(MIN_COVER * len(alls))):
                out[i] = med(va); flag |= 4
    ci, fi = IDX['c'], IDX['f']
    if srcs and (out[ci] is None or out[fi] is None):
        e = max(0.0, kcal - 4 * p)
        if out[ci] is not None:      # 한쪽만 있으면 남은 열량에서
            out[fi] = round(max(0.0, (e - 4 * out[ci]) / 9), 2); mask |= 1 << fi
        elif out[fi] is not None:
            out[ci] = round(max(0.0, (e - 9 * out[fi]) / 4), 2); mask |= 1 << ci
        else:
            top = Counter((s.get('대표식품명', ''), s.get('식품대분류명', '')) for s in srcs).most_common(1)[0][0]
            got = est.cf(kcal, p, out[IDX['su']], out[IDX['sf']], top[0], top[1])
            if got:
                out[ci], out[fi] = got; mask |= (1 << ci) | (1 << fi)
    if micro and srcs:
        top_rep = Counter(s.get('대표식품명', '') for s in srcs).most_common(1)[0][0]
        for i in MICRO:
            if out[i] is None:
                e = micro.get(top_rep, i, kcal)
                if e is not None:
                    out[i] = e; mask |= 1 << i
    # 포함 관계를 깨는 중앙값 조합은 바로잡는다(당류 ≤ 탄수화물, 포화 ≤ 지방, 레티놀 · 식이섬유도 어림이 넘치지 않게)
    if out[ci] is not None and out[IDX['fb']] is not None and mask & (1 << IDX['fb']) and out[IDX['fb']] > out[ci]:
        out[IDX['fb']] = out[ci]
    if out[ci] is not None and out[IDX['su']] is not None and out[IDX['su']] > out[ci]:
        out[IDX['su']] = out[ci]
    if out[fi] is not None and out[IDX['sf']] is not None and out[IDX['sf']] > out[fi]:
        out[IDX['sf']] = out[fi]
    return out, flag, mask


def holdout(est_rows, target_rows, skip=None):
    """값이 다 있는 프랜차이즈 줄을 '5가지만 있는 줄'인 셈 치고 맞혀 본다. 그 줄 자신은 비율표에서 뺀다(종류별 leave-out 은 아님 — 줄 수가 많아 영향이 작다)."""
    est = Est(est_rows, skip)
    errs_c, errs_f, n, none = [], [], 0, 0
    within = Counter()
    for r in target_rows:
        k, p = num(r.get('에너지(kcal)')), num(r.get('단백질(g)'))
        c, f, su, sf = (val(r, IDX[x]) for x in ('c', 'f', 'su', 'sf'))
        if None in (k, p, c, f, sf) or k < 20:
            continue
        got = est.cf(k, p, su, sf, r.get('대표식품명', ''), r.get('식품대분류명', ''))
        n += 1
        if not got:
            none += 1; continue
        errs_c.append(abs(got[0] - c)); errs_f.append(abs(got[1] - f))
        for lim in (2, 5):
            if abs(got[0] - c) <= lim and abs(got[1] - f) <= lim * 0.5:
                within[lim] += 1
    q = lambda xs, a: sorted(xs)[int(len(xs) * a)] if xs else None
    return {'rows': n, 'no_estimate': none,
            'carb_abs_err_g_per100': {'median': round(q(errs_c, .5), 2), 'p90': round(q(errs_c, .9), 2)} if errs_c else None,
            'fat_abs_err_g_per100': {'median': round(q(errs_f, .5), 2), 'p90': round(q(errs_f, .9), 2)} if errs_f else None,
            'within_c2_f1': round(100 * within[2] / max(1, len(errs_c)), 1), 'within_c5_f2.5': round(100 * within[5] / max(1, len(errs_c)), 1)}


def write(repo, out_report, built, source, rep_keys, rep_entries, ex_keys, ex_out, ex_rows, F, R, P):
    franchise = lambda r: r.get('식품기원명', '').startswith('외식(프랜')
    est = Est(F + P)  # 프랜차이즈 줄 중 값이 다 있는 것도 넣는다(같은 종류의 실제 비율)
    micro = MicroEst(F + R)
    masks = array.array('I', [0]) * (len(rep_keys) + len(ex_keys))
    est_cnt = [[0, 0] for _ in NUT]
    n_rep, n_ex = len(rep_keys), len(ex_keys)
    n = n_rep + n_ex
    cols = [array.array('H', [NONE]) * n for _ in NUT]
    flags = bytearray(n)
    capped = Counter(); cover = [[0, 0] for _ in NUT]; est_n = [0, 0]; odd = []

    def put(j, vec, flag, mask, kcal, p, name, is_ex):
        masks[j] = mask
        for i in range(len(NUT)):
            if mask >> i & 1:
                est_cnt[i][is_ex] += 1
        for i, v in enumerate(vec):
            if v is None:
                continue
            x = round(v * NUT[i][3])
            if x >= NONE:
                x = NONE - 1; capped[NUT[i][0]] += 1
            cols[i][j] = x
            cover[i][is_ex] += 1
        flags[j] = flag
        if mask & 3:
            est_n[is_ex] += 1
        c, f = vec[IDX['c']], vec[IDX['f']]
        if c is not None and f is not None and not mask & 3 and kcal >= 50:
            calc = 4 * c + 4 * p + 9 * f
            if abs(calc - kcal) > max(40, kcal * 0.3):
                odd.append((name, kcal, round(calc), round(c, 1), round(p, 1), round(f, 1)))

    for j, k in enumerate(rep_keys):
        e = rep_entries[k]
        vec, flag, mask = vector(e.get('_rows') or [], e.get('_all') or [], e['kcal'], e['p'], est, micro)
        put(j, vec, flag, mask, e['kcal'], e['p'], k, 0)
    for j, k in enumerate(ex_keys):
        kc, p10 = ex_out[k][0], ex_out[k][1]
        vec, flag, mask = vector(ex_rows.get(k) or [], None, kc, p10 / 10, est, micro)
        put(n_rep + j, vec, flag, mask, kc, p10 / 10, k, 1)

    blob = bytearray()
    for a in cols:
        if os.sys.byteorder != 'little':
            a.byteswap()
        blob += a.tobytes()
    blob += bytes(flags)
    if os.sys.byteorder != 'little':
        masks.byteswap()
    assert masks.itemsize == 4
    blob += masks.tobytes()
    out_dir = os.path.join(repo, 'functions', 'data')
    os.makedirs(out_dir, exist_ok=True)
    with gzip.GzipFile(os.path.join(out_dir, 'foodNut.bin.gz'), 'wb', mtime=0) as f:
        f.write(bytes(blob))
    sig = hashlib.sha256(('\n'.join(rep_keys) + '\n\n' + '\n'.join(ex_keys)).encode('utf-8')).hexdigest()[:16]
    head = {'v': 2, 'built': built, 'source': source, 'nRep': n_rep, 'nEx': n_ex, 'keys': sig, 'none': NONE,
            'nut': [{'k': c, 'name': col, 'unit': u, 'scale': s} for c, col, u, s in NUT]}
    with open(os.path.join(out_dir, 'foodNut.json'), 'w', encoding='utf-8') as f:
        json.dump(head, f, ensure_ascii=False, separators=(',', ':'))

    full_fr = [r for r in F if franchise(r)]
    rep_h = {'est_all_rows': holdout(F + P, full_fr)}
    with open(os.path.join(out_report, 'nut_report.md'), 'w', encoding='utf-8') as f:
        f.write(f'# 영양 성분 곁표(foodNut) 리포트 — {built}\n\n')
        f.write(f'- 열쇠: 일반 이름 {n_rep:,} · 이름 그대로 {n_ex:,}\n- 파일: foodNut.bin.gz {os.path.getsize(os.path.join(out_dir, "foodNut.bin.gz")):,} 바이트(풀면 {len(blob):,})\n')
        f.write(f'- 탄수화물 · 지방을 어림한 열쇠: 일반 이름 {est_n[0]:,} · 이름 그대로 {est_n[1]:,}\n\n')
        f.write('## 성분별 채움률(%) — 괄호 안은 그중 어림\n\n| 성분 | 일반 이름 | 이름 그대로 |\n|---|---|---|\n')
        for i, (c, col, u, s) in enumerate(NUT):
            f.write(f'| {col} | {100 * cover[i][0] / max(1, n_rep):.1f} ({100 * est_cnt[i][0] / max(1, n_rep):.1f}) | {100 * cover[i][1] / max(1, n_ex):.1f} ({100 * est_cnt[i][1] / max(1, n_ex):.1f}) |\n')
        f.write('\n## 어림 검증(값이 다 있는 프랜차이즈 줄을 5가지만 있는 셈 치고 맞혀 봄)\n\n```\n' + json.dumps(rep_h, ensure_ascii=False, indent=1) + '\n```\n')
        f.write('\n## 무기질 · 비타민 어림 검증(분석 · 재료표 계산 줄을 한 줄씩 빼고 같은 종류 나머지로 맞혀 봄)\n\n| 성분 | 줄 수 | 상대 오차 중앙값 | ±30% 안(%) | 2배 안(%) |\n|---|---|---|---|---|\n')
        for name, v in micro.loo(F + R).items():
            f.write(f"| {name} | {v['rows']:,} | {v['median_rel_err']} | {v['within_30pct']} | {v['within_2x']} |\n")
        f.write(f'\n## 칸을 넘어 잘린 값\n\n{dict(capped) or "없음"}\n')
        f.write(f'\n## 열량과 탄 · 단 · 지 계산이 크게 다른 열쇠({len(odd)}개, 어림 아닌 것만)\n\n| 열쇠 | 열량 | 4·4·9 계산 | 탄 | 단 | 지 |\n|---|---|---|---|---|---|\n')
        for o in sorted(odd, key=lambda o: -abs(o[2] - o[1]))[:60]:
            f.write('| ' + ' | '.join(map(str, o)) + ' |\n')
    return {'n': n, 'bytes': len(blob), 'est': est_n, 'capped': dict(capped), 'odd': len(odd), 'holdout': rep_h}
