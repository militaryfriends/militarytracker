/* i18n-skip-file */
/** 부대 식단을 관리자 폰이 저절로 새로 받기(1/2) — 언제 받고, 무엇을 남기고, 못 받으면 어떻게 되나 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchSheet, kstDay, lastDay, mergeMess, MESS_UNITS, messState, needMess, savedMess, sheetForm, type MessSaved, type SheetGet } from '../messSheet';

const NOW = Date.parse('2027-01-28T09:00:00+09:00');
const H = 3600_000, D = 24 * H;
const menu = (...days: string[]): MessSaved['days'] => Object.fromEntries(days.map((d) => [d, { b: [['쌀밥', 350]] as [string, number][] }]));
const read = (p: string) => readFileSync(p, 'utf8');

const PAGE = '<input type="hidden" name="infId" value="OA-9551"/><input type="hidden" name="infNm" value="제3389부대 &amp; 식단"/><input type="hidden" name="infId" value="다른값"/>';
const rows = (d: string) => JSON.stringify({ DATA: [{ dates: `${d}(목)`, brst: '쌀밥', brst_cal: '350kcal', lunc: '돈까스(10)', lunc_cal: '520kcal' }, { dates: '2026-11-01(일)', brst: '옛날밥', brst_cal: '300kcal' }] });
const server = (body: string, seen: string[] = []): SheetGet => async (url, init) => {
  seen.push(`${init.method ?? 'GET'} ${url.replace('https://opendata.mnd.go.kr/openinf', '')}${init.body ? ` ${init.body}` : ''}`);
  return { ok: true, status: 200, text: async () => (init.method === 'POST' ? body : PAGE) };
};

test('화면의 숨은 칸을 그대로 보내고, 지난 여드레보다 옛것은 버린다', async () => {
  const seen: string[] = [];
  const days = await fetchSheet('OA-9551', NOW, server(rows('2027-02-03'), seen));
  assert.deepEqual(days, { '2027-02-03': { b: [['쌀밥', 350]], l: [['돈까스', 520]] } });
  assert.deepEqual(seen, [
    'GET /sheetview2.jsp?infId=OA-9551',
    `POST /opencom/down2json.jsp infId=OA-9551&infNm=${encodeURIComponent('제3389부대 & 식단')}`,
  ]);
});

test('점검 화면 · 오류 · 빈 식단이면 던진다 — 부르는 쪽이 전에 받은 것을 둔다', async () => {
  assert.equal(sheetForm('<html>점검 중입니다</html>', 'OA-9551'), null);
  await assert.rejects(fetchSheet('OA-9999', NOW, server(rows('2027-02-03'))));
  await assert.rejects(fetchSheet('OA-9551', NOW, server(JSON.stringify({ DATA: [] }))));
  await assert.rejects(fetchSheet('OA-9551', NOW, async () => ({ ok: false, status: 400, text: async () => PAGE })));
});

test('언제 받나: 없으면 · 이레가 지나면 · 이레 안에 끝나면. 하루에 한 번까지', () => {
  const at = (ageH: number, last: string): MessSaved => ({ at: NOW - ageH * H, days: menu(last) });
  assert.equal(needMess(null, NOW), true);
  assert.equal(needMess(at(1, '2027-01-28'), NOW), false); // 곧 끝나도 오늘 받았으면 내일
  assert.equal(needMess(at(21, '2027-01-31'), NOW), true); // 다음 달 것을 기다린다
  assert.equal(needMess(at(21, '2027-02-28'), NOW), false);
  assert.equal(needMess(at(8 * 24, '2027-02-28'), NOW), true); // 달 중간에 바뀐 메뉴
});

test('새로 받은 날이 이기고, 잠깐 빠진 날은 남고, 지난 것은 정리한다. 오늘 뒤가 없으면 저장하지 않는다', () => {
  const old: MessSaved = { at: NOW - 5 * D, days: { ...menu('2027-01-10', '2027-01-29'), '2027-01-30': { b: [['옛 메뉴', 100]] } } };
  const next = mergeMess(old, menu('2027-01-30', '2027-02-28'), NOW)!;
  assert.deepEqual(Object.keys(next.days), ['2027-01-29', '2027-01-30', '2027-02-28']);
  assert.deepEqual(next.days['2027-01-30'].b, [['쌀밥', 350]]);
  assert.equal(next.at, NOW);
  assert.equal(mergeMess(null, menu('2027-01-25'), NOW), null);
  // 저장했다 읽어도 같다(서버 newerMess 와 같은 모양)
  assert.deepEqual(savedMess({ at: next.at, json: JSON.stringify(next.days) }), next);
  assert.equal(savedMess({ at: NOW, json: '{' }), null);
  assert.equal(savedMess(undefined), null);
});

test('관리자 탭의 한 줄 — 오늘 쓸 수 있는 곳만 센다', () => {
  const s = messState([{ at: NOW - D, days: menu('2027-02-28') }, { at: NOW, days: menu('2027-01-20') }, null], NOW);
  assert.deepEqual(s, { units: 1, until: '2027-02-28', at: NOW });
  assert.deepEqual(messState([], NOW), { units: 0, until: '', at: 0 });
});

test('받아 둔 1월 식단이 같은 모양으로 읽히고, 문서 하나가 1MiB 를 넘지 않는다', () => {
  const all = JSON.parse(read('functions/data/mess.json')) as Record<string, MessSaved>;
  for (const [id] of MESS_UNITS) {
    const json = JSON.stringify(all[id].days);
    assert.ok(Buffer.byteLength(json) < 200_000, id);
    assert.equal(lastDay(savedMess({ at: 1, json })), lastDay(all[id]));
  }
  assert.equal(kstDay(Date.parse('2027-01-31T15:30:00Z')), '2027-02-01');
});

test('관리자 폰만 받는다 — 웹 · 회원은 부르지 않는다. 서버는 여전히 국방부 사이트를 부르지 않는다', () => {
  const ses = read('src/services/session.ts');
  assert.match(ses, /if \(data\.role === 'admin'\) \{\s*void syncFeedbackPush[^\n]*\n\s*armMessFeed\(\);/);
  assert.equal(ses.split('armMessFeed()').length, 2);
  assert.match(read('src/services/messFeed.ts'), /canFeedMess = Platform\.OS !== 'web'/);
  assert.doesNotMatch(read('functions/src/mess.ts'), /fetchSheet|fetch\(/);
  assert.match(read('app/tabs/admin.tsx'), /title: '부대 식단'/);
});
