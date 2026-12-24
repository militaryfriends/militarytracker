# -*- coding: utf-8 -*-
"""영양성분을 공개하지 않는 브랜드 메뉴의 성분을 '비슷한 상품의 비율'로 추정한다. (2026-12-25)

숫자를 지어내지 않는다 — 식약처 통합식품영양성분정보(가공식품)의 즉석식품류(도시락 · 밥류 · 죽 · 김밥 · 치킨 …) 가운데
메뉴 이름의 핵심 낱말(치킨마요 · 돈까스 · 제육 …)이 들어간 상품들을 모아, 그 상품들의
 · 열량 중 단백질 · 지방 · 탄수화물이 차지하는 몫(중앙값)
 · 탄수화물 중 당류, 지방 중 포화지방의 몫, 열량 1kcal 당 나트륨(중앙값)
을 구하고, 브랜드가 공개한 열량에 곱한다. 낱말이 맞는 상품이 8개 미만이면 종류 전체(도시락 전체 등)의 몫을 쓴다.
결과에는 '추정'이 붙는다(가이드 줄의 성분 묶음 여섯째 값 2, 일곱째 값이 추정 단백질).
"""
import csv, re, statistics as st, unicodedata, collections

csv.field_size_limit(1 << 30)
MIN = 8


def norm(s):
    return re.sub(r'[^0-9a-z가-힣]', '', unicodedata.normalize('NFKC', s).lower())


def num(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


class Pool:
    def __init__(self, processed_csv):
        self.rows = []  # (정규화 이름, 대표식품명, 몫 …)
        with open(processed_csv, encoding='utf-8-sig', newline='') as f:
            for r in csv.DictReader(f):
                if r['식품대분류명'] != '즉석식품류':
                    continue
                k, p, fat, c = (num(r[x]) for x in ('에너지(kcal)', '단백질(g)', '지방(g)', '탄수화물(g)'))
                if None in (k, p, fat, c) or k < 30:
                    continue
                e = 4 * c + 4 * p + 9 * fat
                if e <= 0 or abs(e - k) > max(15, k * 0.2):
                    continue  # 표시값끼리 맞지 않는 줄
                su, sf, na = num(r['당류(g)']), num(r['포화지방산(g)']), num(r['나트륨(mg)'])
                self.rows.append({
                    'n': norm(r['식품명']), 'rep': r['대표식품명'], 'ps': 4 * p / e, 'fs': 9 * fat / e, 'cs': 4 * c / e,
                    'su': (su / c if su is not None and c > 0 else None), 'sf': (sf / fat if sf is not None and fat > 0 else None),
                    'na': (na / k if na is not None else None), 'maker': r.get('제조사명') or r.get('업체명') or '',
                })
        self.by_rep = collections.defaultdict(list)
        for r in self.rows:
            self.by_rep[r['rep']].append(r)

    def pick(self, kws, reps, fallback, skip=None):
        """낱말이 모두 든 상품 → 낱말 하나라도 든 상품(앞 낱말 먼저) → 종류 전체. (줄들, 근거 글)"""
        base = [r for rep in reps for r in self.by_rep.get(rep, ()) if r is not skip]
        nk = [norm(k) for k in kws]
        if nk:
            hit = [r for r in base if all(k in r['n'] for k in nk)]
            if len(hit) >= MIN:
                return hit, ' + '.join(kws)
            for k, raw in zip(nk, kws):
                hit = [r for r in base if k in r['n']]
                if len(hit) >= MIN:
                    return hit, raw
        if not fallback:
            return [], ''
        fb = [r for r in self.by_rep.get(fallback, ()) if r is not skip]
        return fb, fallback + ' 전체'

    @staticmethod
    def shares(rows):
        med = lambda key: (st.median([r[key] for r in rows if r[key] is not None]) if any(r[key] is not None for r in rows) else None)
        ps, fs, cs = med('ps'), med('fs'), med('cs')
        tot = ps + fs + cs
        return {'ps': ps / tot, 'fs': fs / tot, 'cs': cs / tot, 'su': med('su'), 'sf': med('sf'), 'na': med('na')}

    def estimate(self, kcal, kws, reps, fallback, skip=None):
        rows, basis = self.pick(kws, reps, fallback, skip)
        if len(rows) < MIN:
            return None
        s = self.shares(rows)
        p, f, c = s['ps'] * kcal / 4, s['fs'] * kcal / 9, s['cs'] * kcal / 4
        return {'p': p, 'c': c, 'f': f, 'su': (None if s['su'] is None else min(c, s['su'] * c)), 'sf': (None if s['sf'] is None else min(f, s['sf'] * f)),
                'na': (None if s['na'] is None else s['na'] * kcal), 'basis': basis, 'n': len(rows)}


def keywords(name, words, alias):
    """메뉴 이름에서 핵심 낱말을 찾는다 — 별명(고기고기 → 제육 · 불고기)을 먼저 풀고, 긴 낱말부터 최대 2개"""
    out = []
    for a, to in alias.items():
        if a in name:
            out += [w for w in to if w not in out]
    rest = name
    for w in sorted(words, key=len, reverse=True):
        if w in rest and w not in out:
            out.append(w); rest = rest.replace(w, ' ')
    return out[:2]


def plan(cfg, name, kind):
    """이 메뉴를 어느 상품들로 추정할지 — (낱말들, 종류들, 낱말이 안 맞을 때 쓸 종류) 또는 None(추정하지 않음)"""
    if cfg.get('skip') and re.search(cfg['skip'], name):
        return None
    kd = cfg['kinds'].get(kind)
    dish = cfg.get('dish')
    if dish and any(name.startswith(p) for p in dish['prefix']):
        kd = dish  # 밥 없이 반찬 · 단품만 — 도시락 비율을 쓰면 안 된다
    if not kd:
        return None
    return keywords(name, cfg['words'], cfg.get('alias', {})), kd['reps'], kd.get('fallback')
