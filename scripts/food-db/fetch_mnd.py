"""국방부 부대별 식단(공개 시트)을 받는다 — 열쇠 · 로그인 없이. (2026-12-24)

  python3 -I -X utf8 scripts/food-db/fetch_mnd.py <받을 폴더>

공공데이터포털에서 '국방부 식단' 파일데이터 목록을 읽고, 각 항목이 가리키는 국방부 공개 시트(opendata.mnd.go.kr)의
JSON 내려받기(화면의 JSON 버튼과 같은 주소)를 부른다. 결과: <폴더>/<infId>.json · MANIFEST.json(부대 · 줄 수 · 날짜 범위 · 이용 조건)
"""
import html, json, os, re, sys, time, urllib.parse, urllib.request

UA = {'User-Agent': 'Mozilla/5.0'}


def get(url, data=None, ref=None):
    h = dict(UA)
    if ref: h['Referer'] = ref
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=180) as r:
                return r.read()
        except Exception as e:
            err = e; time.sleep(3 * (i + 1))
    print('받지 못함', url[:90], repr(err)[:80], flush=True)
    return b''


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
lst = get('https://www.data.go.kr/tcs/dss/selectDataSetList.do?' + urllib.parse.urlencode({'dType': 'FILE', 'keyword': '국방부 식단', 'perPage': 100})).decode('utf-8', 'replace')
pks = list(dict.fromkeys(re.findall(r'href="/data/(\d+)/fileData\.do', lst)))
man = []
for pk in pks:
    page = get(f'https://www.data.go.kr/data/{pk}/fileData.do').decode('utf-8', 'replace')
    ld = re.search(r'<script type="application/ld\+json">(.*?)</script>', page, re.S)
    meta = json.loads(ld.group(1)) if ld else {}
    name = meta.get('name', '')
    m = re.search(r'https?://opendata\.mnd\.go\.kr/openinf/sheetview2\.jsp\?infId=(OA-\d+)', page)
    if '국방부' not in name or not m:
        continue
    inf = m.group(1)
    sheet_url = f'https://opendata.mnd.go.kr/openinf/sheetview2.jsp?infId={inf}'
    sheet = get(sheet_url).decode('utf-8', 'replace')
    form = {k: html.unescape(v) for k, v in re.findall(r'<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"', sheet)}
    body = get('https://opendata.mnd.go.kr/openinf/opencom/down2json.jsp', urllib.parse.urlencode(form).encode('utf-8'), sheet_url)
    lic = meta.get('license')
    rec = {'pk': pk, 'name': name, 'inf': inf, 'sheet': form.get('infNm'), 'lic': lic.get('name') if isinstance(lic, dict) else None, 'bytes': len(body)}
    try:
        rows = json.loads(body.decode('utf-8', 'replace'))
        if isinstance(rows, dict):
            rows = next((v for v in rows.values() if isinstance(v, list)), [])
        dates = sorted(str(v) for r in rows for k, v in r.items() if re.fullmatch(r'\d{4}-?\d{2}-?\d{2}', str(v) or ''))
        rec.update(rows=len(rows), first=dates[0] if dates else None, last=dates[-1] if dates else None, cols=list(rows[0].keys()) if rows else [])
        with open(os.path.join(out, inf + '.json'), 'wb') as f:
            f.write(body)
    except Exception as e:
        rec['error'] = repr(e)[:80]
    man.append(rec)
    print(rec.get('name'), rec.get('rows'), rec.get('first'), rec.get('last'), rec.get('lic'), flush=True)
json.dump({'fetched': time.strftime('%Y-%m-%d'), 'sets': man}, open(os.path.join(out, 'MANIFEST.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('부대', len(man))
