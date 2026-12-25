# -*- coding: utf-8 -*-
"""영양성분을 아예 공개하지 않는 브랜드(본죽 · 이삭토스트 · 네네치킨 …)의 메뉴를 추정한다. (2026-12-25)

숫자를 지어내지 않는다 — 메뉴 이름은 브랜드 공식 홈페이지에서 옮기고, 값은 식약처 표의 '같은 종류 음식'에서 구한다.
 · 100g 당 값 = estimate/refs.json 의 묶음(예: 죽_참치 = 이름에 '참치…죽'이 든 포장 죽 25개)의 가운데 값(중앙값)
 · 한 그릇 · 한 줄 무게 = 식약처 외식표의 식품중량(죽 700g · 한 마리 870g …) 또는 같은 종류 포장 제품의 중량 — 브랜드 파일의 weights 에 근거를 적는다
 · 두 음식을 합친 메뉴(찌개 + 공깃밥)는 [[묶음, g], [묶음, g]] 로 더한다
결과 줄의 성분 묶음 여섯째 값은 3(열량까지 추정), 일곱째 값이 추정 단백질이다. 단백질 칸(셋째)은 비운다 — 추천 계산은 공식 값만 쓴다.

묶음의 표(t): E 외식(식약처 분석 · 산출) · C 외식 프랜차이즈(업체 제공) · P 가공식품. fix 가 있으면 그 값을 그대로 쓴다(src 에 출처).
cf = 탄수화물 · 지방이 둘 다 없는 묶음이 몫을 빌려 올 묶음.
메뉴의 묶음 자리에 {k, p, c, f, su, sf, na} 를 적으면 그 한 개의 값을 그대로 쓴다 — 같은 회사의 다른 나라 공식 표를 옮길 때(쉐이크쉑).
무게를 모르면 g 는 0(화면에 무게를 적지 않는다).
"""
import csv, io, json, os, re, statistics as st

csv.field_size_limit(1 << 30)
COL = dict(k='에너지(kcal)', p='단백질(g)', f='지방(g)', c='탄수화물(g)', su='당류(g)', sf='포화지방산(g)', na='나트륨(mg)')
MIN = 3


def fl(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


class Refs:
    def __init__(self, food_csv, proc_csv, refs_json):
        self.spec = json.load(io.open(refs_json, encoding='utf-8'))
        self.rows, self.memo = [], {}
        for path, proc in ((food_csv, False), (proc_csv, True)):
            with open(path, encoding='utf-8-sig', newline='') as f:
                for r in csv.DictReader(f):
                    if proc:
                        t = 'P'
                    else:
                        o = r['식품기원명']
                        t = 'C' if '업체 제공' in o else 'E' if o.startswith('외식') else None
                        if not t:
                            continue
                    v = {a: fl(r[b]) for a, b in COL.items()}
                    if v['k'] is None:
                        continue
                    if proc:
                        if None in (v['p'], v['f'], v['c']) or v['k'] < 5:
                            continue
                        e = 4 * v['c'] + 4 * v['p'] + 9 * v['f']
                        if abs(e - v['k']) > max(15, v['k'] * 0.2):
                            continue  # 표시값끼리 맞지 않는 줄
                    self.rows.append((t, r['식품명'].replace(' ', ''), r['대표식품명'], r['식품대분류명'], r.get('제조사명') or '', v))

    def get(self, key):
        """묶음 하나의 100g 당 값 — {k, p, f, c, su, sf, na, cnt}"""
        if key in self.memo:
            return self.memo[key]
        s = self.spec[key]
        if 'fix' in s:
            v = {a: s['fix'].get(a) for a in COL}
            v['cnt'] = 1
        else:
            q, x, rep, mk = (re.compile(s[a]) if s.get(a) else None for a in ('q', 'x', 'r', 'mk'))
            hit = [r[5] for r in self.rows if r[0] in s['t'] and q.search(r[1]) and not (x and x.search(r[1]))
                   and (not rep or rep.search(r[2]) or rep.search(r[3])) and (not mk or mk.search(r[1] + ' ' + r[4]))]
            if len(hit) < s.get('min', MIN):
                raise SystemExit(f'추정 묶음 {key}: 맞는 줄이 {len(hit)}개뿐')
            v = {}
            for a in COL:
                xs = [h[a] for h in hit if h[a] is not None]
                v[a] = st.median(xs) if xs else None
            v['cnt'] = len(hit)
        # 가운데 값끼리는 열량과 딱 맞지 않는다 — 단백질 · 지방 · 탄수화물의 몫은 그대로 두고 열량에 맞춘다
        if v['f'] is None and v['c'] is None:  # 업체 제공 표에는 둘 다 없는 일이 많다 — 비슷한 묶음(cf)의 지방 몫으로 나눈다
            d = self.get(s['cf'])
            left = max(0.0, v['k'] - 4 * v['p'])
            v['f'] = left * (9 * d['f']) / (9 * d['f'] + 4 * d['c']) / 9
            v['c'] = (left - 9 * v['f']) / 4
        if v['f'] is None and v['c'] is not None:
            v['f'] = max(0.0, (v['k'] - 4 * v['p'] - 4 * v['c']) / 9)
        if v['c'] is None and v['f'] is not None:
            v['c'] = max(0.0, (v['k'] - 4 * v['p'] - 9 * v['f']) / 4)
        e = 4 * v['p'] + 4 * v['c'] + 9 * v['f']
        for a in ('p', 'c', 'f'):
            v[a] *= v['k'] / e
        if v['su'] is not None:
            v['su'] = min(v['su'], v['c'])
        if v['sf'] is not None:
            v['sf'] = min(v['sf'], v['f'])
        self.memo[key] = v
        return v

    def sum(self, parts):
        """[[묶음, g, 100g 당 열량(브랜드가 그것만 공개했을 때)?], …] → 합"""
        out = {a: 0.0 for a in COL}
        g = 0
        for p in parts:
            v, gg = self.get(p[0]), p[1]
            mul = gg / 100 * ((p[2] / v['k']) if len(p) > 2 else 1)
            g += gg
            for a in COL:
                out[a] = None if out[a] is None or v[a] is None else out[a] + v[a] * mul
        return out, g


def soft(k):
    """추정 열량은 끝자리를 접는다 — 정확한 값처럼 보이지 않게"""
    return int(round(k / 10) * 10) if k >= 200 else int(round(k / 5) * 5)


def rows(cfg, refs):
    out = []
    r1 = lambda a, d=1: None if a is None else (round(a, d) if d else int(round(a)))
    for it in cfg['items']:
        name, kind, ref, g = it[:4]
        flags = it[4] if len(it) > 4 else ''
        if isinstance(ref, dict):  # 이 메뉴 한 개의 값을 그대로
            v, total = {a: ref.get(a) for a in COL}, g
        else:
            v, total = refs.sum([[ref, g]] if isinstance(ref, str) else ref)
        out.append([name, soft(v['k']), None, 100 if 'h' in flags else total, kind, flags,
                    [r1(v['c']), r1(v['f']), r1(v['su']), r1(v['sf']), r1(v['na'], 0), 3, r1(v['p'])]])
    return out
