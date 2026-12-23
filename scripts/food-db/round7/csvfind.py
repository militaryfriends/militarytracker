# -*- coding: utf-8 -*-
"""식약처 원본 CSV 찾기. python -I -X utf8 csvfind.py <mfds 폴더> <file: food|proc|raw> <정규식> [최대줄]
식품명(정규화 전 원문)에 정규식이 맞는 줄의 핵심 칸을 출력."""
import csv, re, sys, os
D, which, pat = sys.argv[1], sys.argv[2], re.compile(sys.argv[3])
lim = int(sys.argv[4]) if len(sys.argv) > 4 else 60
files = {'food': ['food_15100070.csv'], 'proc': ['processed_15100066.csv'], 'raw': ['raw_rda_15100065.csv', 'raw_fisheries_15100065.csv']}[which]
FULL = ['식품코드', '식품명', '식품기원명', '대표식품명', '식품대분류명', '영양성분함량기준량', '에너지(kcal)', '단백질(g)', '지방(g)', '탄수화물(g)', '나트륨(mg)', '식품중량', '업체명', '제조사명', '데이터생성일자']
SHORT = ['식품코드', '식품명', '영양성분함량기준량', '에너지(kcal)', '단백질(g)', '지방(g)', '탄수화물(g)', '식품중량', '데이터생성일자']
cols = SHORT if (len(sys.argv) > 5 and sys.argv[5] == 'c') else FULL
n = 0
for fn in files:
    with open(os.path.join(D, fn), encoding='utf-8-sig', newline='') as f:
        for r in csv.DictReader(f):
            if pat.search(r['식품명']):
                print(' | '.join(f"{c}={r[c]}" for c in cols if c in r and r[c] not in (None, '')))
                n += 1
                if n >= lim:
                    sys.exit()
