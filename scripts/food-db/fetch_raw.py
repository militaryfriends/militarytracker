"""원본 CSV 4개를 공공데이터포털에서 받아 build_food_db.py 가 읽는 이름으로 저장한다. (2026-12-23)

  python3 -I -X utf8 scripts/food-db/fetch_raw.py <받을 폴더>

- 열쇠 · 로그인 없이 받는다(포털 '파일데이터'의 내려받기 버튼이 쓰는 주소).
- 표준데이터 주소(dl_datago.py)는 가공식품을 5만 줄까지만 준다(전체 33만 줄) — 그래서 파일데이터를 받는다.
- 다 받으면 파일마다 줄 수 · 원본 파일 이름(기준일)을 <받을 폴더>/MANIFEST.json 에 적는다.
- data.go.kr 은 해외 · 일부 클라우드 망에서 끊긴다. 국내 망(대표 · 개발자 노트북)에서 돌린다.
"""
import csv, hashlib, json, os, re, sys, time, urllib.parse, urllib.request

UA = {'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.data.go.kr/'}
# 표준데이터 번호 → [(저장 이름, 제공기관 이름에 들어 있는 말)]
WANT = {
    '15100070': [('food_15100070.csv', '식품의약품안전처')],
    '15100066': [('processed_15100066.csv', '식품의약품안전처')],
    '15100065': [('raw_rda_15100065.csv', '농촌진흥청'), ('raw_fisheries_15100065.csv', '해양수산부')],
}


def get(url, data=None):
    for i in range(5):
        try:
            req = urllib.request.Request(url, data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=600) as r:
                return r.read(), r.headers.get('Content-Disposition', '')
        except Exception as e:
            print('다시', i, repr(e)[:100], flush=True); time.sleep(4 * (i + 1))
    raise SystemExit('받지 못함 ' + url[:100])


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
man = {}
for pk, files in WANT.items():
    page = get(f'https://www.data.go.kr/data/{pk}/standard.do')[0].decode('utf-8', 'replace')
    for uddi in sorted(set(re.findall(r'data-public-pk="([^"]+)"', page))):
        pop = get('https://www.data.go.kr/tcs/dss/selectDpkDetailInfo.do', urllib.parse.urlencode({'publicDataDetailPk': uddi}).encode())[0].decode('utf-8', 'replace')
        m = re.search(r"fn_fileDataDown\('\d+',\s*'[^']+',\s*'(FILE_\d+)',\s*'(\d+)'", pop)
        if not m:
            continue
        body, disp = get(f'https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId={m.group(1)}&fileDetailSn={m.group(2)}')
        orig = disp.encode('latin-1', 'replace').decode('utf-8', 'replace')
        orig = (re.search(r'filename="?([^";]+)', orig) or [None, ''])[1]
        name = next((n for n, org in files if org in orig), None)
        if not name:
            print('모르는 파일', pk, orig); continue
        with open(os.path.join(out, name), 'wb') as f:
            f.write(body)
        with open(os.path.join(out, name), encoding='utf-8-sig', newline='') as f:
            rows = sum(1 for _ in csv.reader(f)) - 1
        man[name] = {'orig': orig, 'rows': rows, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}
        print(name, rows, orig, flush=True)
missing = [n for fs in WANT.values() for n, _ in fs if n not in man]
json.dump({'fetched': time.strftime('%Y-%m-%d'), 'files': man}, open(os.path.join(out, 'MANIFEST.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
if missing:
    raise SystemExit('빠진 파일: ' + ', '.join(missing))
print('다 받음')
