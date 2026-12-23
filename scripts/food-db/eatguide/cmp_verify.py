import io, json, collections
rows = [l.rstrip('\n').split('\t') for l in io.open('eat_stage1_fixlog.tsv', encoding='utf-8')]
c = collections.Counter(r[2].split(':')[0].split('(')[0] for r in rows)
print(dict(c))
for r in rows:
    if r[1] == '(브랜드 전체)' or r[0] in ('서브웨이', '맥도날드', '버거킹'): print('  ', r[0], '|', r[1], '|', r[2][:90])
print(collections.Counter(r[0] for r in rows).most_common(12))
for r in rows:
    if '단백질 비움' in r[2] and r[1] != '(브랜드 전체)': print('  P', r[0], '|', r[1], '|', r[2][:80])
a = json.load(io.open('eat_stage1_before_verify.json', encoding='utf-8')); b = json.load(io.open('eat_stage1.json', encoding='utf-8'))
print('before', len(a['places']), sum(len(p['i']) for p in a['places']), 'after', len(b['places']), sum(len(p['i']) for p in b['places']))
A = {(p['n'], it[0]): it for p in a['places'] for it in p['i']}; B = {(p['n'], it[0]): it for p in b['places'] for it in p['i']}
chg = [(k, A[k], B[k]) for k in A if k in B and A[k][:5] != B[k][:5]]
print('값·종류 바뀐 줄', len(chg), '| 사라진 줄', len(set(A) - set(B)), '| 새 줄', len(set(B) - set(A)))
print('종류 바뀜', dict(collections.Counter((x[1][4], x[2][4]) for x in chg if x[1][4] != x[2][4])))
vc = [x for x in chg if x[1][1] != x[2][1]]; print('열량 바뀜', len(vc))
for k, x, y in vc[:14]: print('  ', k, x[1:4], '→', y[1:4])
gone = collections.Counter(k[0] for k in set(A) - set(B)); print('사라진 줄 브랜드별', gone.most_common(10))
print('새 줄', sorted(set(B) - set(A))[:12])
