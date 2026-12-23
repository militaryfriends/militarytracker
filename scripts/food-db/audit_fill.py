"""원본 CSV 의 성분별 채움률을 센다 — 어떤 성분을 어디까지 보여 줄 수 있는지의 근거. (2026-12-23)

  python3 -I -X utf8 scripts/food-db/audit_fill.py <CSV 폴더>  > 채움률.md
"""
import csv, os, sys
from collections import defaultdict

NUT = ['에너지(kcal)', '단백질(g)', '탄수화물(g)', '지방(g)', '당류(g)', '식이섬유(g)', '포화지방산(g)', '트랜스지방산(g)', '나트륨(mg)', '콜레스테롤(mg)',
       '칼슘(mg)', '철(mg)', '인(mg)', '칼륨(mg)', '비타민 A(μg RAE)', '레티놀(μg)', '베타카로틴(μg)', '티아민(mg)', '리보플라빈(mg)', '니아신(mg)', '비타민 C(mg)', '비타민 D(μg)']


def filled(v):
    try:
        float(str(v).replace(',', '').strip()); return True
    except Exception:
        return False


src = sys.argv[1]
groups = defaultdict(lambda: [0, defaultdict(int)])
for name, key in (('food_15100070.csv', '식품기원명'), ('raw_rda_15100065.csv', '출처명'), ('raw_fisheries_15100065.csv', '출처명'), ('processed_15100066.csv', None)):
    with open(os.path.join(src, name), encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            g = groups[r.get(key) if key else '가공식품(상품)']
            g[0] += 1
            for k in NUT:
                if filled(r.get(k)):
                    g[1][k] += 1
print('| 자료 | 줄 수 | ' + ' | '.join(k.split('(')[0] for k in NUT) + ' |')
print('|---|---|' + '---|' * len(NUT))
for g, (n, c) in sorted(groups.items(), key=lambda kv: -kv[1][0]):
    print(f'| {g} | {n:,} | ' + ' | '.join(f'{100 * c[k] / n:.0f}' for k in NUT) + ' |')
