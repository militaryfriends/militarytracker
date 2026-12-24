"""공공데이터포털 '전국통합식품영양성분정보' 표준데이터 3종을 받는다(식약처 · 2026-12-01 갱신).
포털의 CSV 버튼이 쓰는 공개 JSON 주소(/download/columList.json, /download/standard.json)를 그대로 쪽마다 부른다.
결과: <out>/<pk>_header.json · <pk>.jsonl(UTF-8, 한 줄 한 식품)
"""
import json, sys, time, urllib.request, urllib.parse, os

PKS = {'15100070': '음식', '15100066': '가공식품', '15100065': '원재료성식품'}
UA = {'User-Agent': 'Mozilla/5.0'}

def get(url):
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:
            print('retry', i, e, flush=True); time.sleep(3 * (i + 1))
    raise SystemExit('fail ' + url)

out = sys.argv[1]
for pk, nm in PKS.items():
    h = get(f'https://www.data.go.kr/download/columList.json?pk={pk}&ext=CSV')
    json.dump(h, open(os.path.join(out, f'{pk}_header.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    tv = h['tableVO']; total = h['totalCount']; per = 10000
    n = 0
    with open(os.path.join(out, f'{pk}.jsonl'), 'w', encoding='utf-8') as f:
        for page in range(1, -(-total // per) + 1):
            q = [('publicDataPk', pk), ('svcTableNm', tv['svcTableNm']), ('totalCount', total), ('perPage', per), ('page', page)]
            q += [('colNmList', c) for c in tv['colNmList']]
            rows = get('https://www.data.go.kr/download/standard.json?' + urllib.parse.urlencode(q))
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + '\n'); n += 1
            print(nm, 'page', page, len(rows), flush=True)
    print('DONE', pk, nm, 'rows', n, 'of', total, flush=True)
