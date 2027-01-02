/* i18n-skip-file */
/** 1/2 밀프 쪽 의견: "바벨컬 치면 검색 연관으로 덤벨컬도 뜨게" · "비슷하거나 같은 부위" */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_EX, type Exercise } from '../../data/exercises';
import { patternOf } from '../../data/joints';
import { exLike, exSearch } from '../exSearch';

const same = (s: string) => s;
const like = (q: string, list: readonly Exercise[] = ALL_EX) => exLike(q, exSearch(q, [list], same).list, list, same).map((e) => e.n);

test('찾은 종목 아래에 비슷한 운동이 나온다', () => {
  assert.ok(like('바벨컬').includes('덤벨컬') && like('바벨컬').includes('해머컬'));
  assert.ok(like('레그프레스').includes('핵스쿼트'));
  assert.ok(like('펙덱').includes('덤벨 플라이'));
  assert.ok(like('푸시다운').includes('트라이셉스 킥백'));
  assert.ok(like('페이스풀').includes('리버스 플라이'));
  // 이름을 그대로 치면 결과가 많아도 붙인다
  assert.ok(like('벤치프레스').includes('푸시업'));
  // 잘못 친 이름도 찾은 종목을 따라간다
  assert.ok(like('렛플다운').includes('풀업'));
});
test('넓게 찾은 말 · 빈 말에는 붙이지 않는다. 찾은 것과 겹치지 않는다', () => {
  for (const q of ['이두', '바벨', '케이블', '컬', '', '없는종목이름']) assert.deepEqual(like(q), [], q);
  assert.deepEqual(like('카프레이즈'), [], '하체라고 스쿼트를 붙이지 않는다');
  for (const q of ['바벨컬', '풀업', '벤치프레스', '목 늘리기', '악력기', '버피']) {
    const hit = exSearch(q, [ALL_EX], same).list;
    const more = exLike(q, hit, ALL_EX, same);
    assert.ok(more.length <= 12);
    assert.equal(new Set([...hit, ...more]).size, hit.length + more.length, q);
    for (const e of more) assert.equal(e.part === 'warm', hit[0].part === 'warm', `${q} ${e.n}`);
  }
});
test('이미 루틴에 있어 결과에서 빠진 종목이면 그 종목과 비슷한 것으로', () => {
  const bench = ALL_EX.find((e) => e.id === 'bench')!;
  const rest = ALL_EX.filter((e) => e.id !== 'bench');
  const hit = exSearch('벤치프레스', [rest], same).list;
  assert.deepEqual(exLike('벤치프레스', hit, rest, same), []);
  const more = exLike('벤치프레스', hit, rest, same, bench);
  assert.ok(more.some((e) => e.n === '푸시업') && !more.some((e) => e.id === 'bench'));
});
test('새로 더한 종목도 따로 적지 않아도 묶인다 — 움직임 표에 없으면 세부 부위로', () => {
  const fresh: Exercise = { ...ALL_EX.find((e) => e.id === 'dbcurl' || e.n === '덤벨컬')!, id: 'zz_new', n: '새로운 기계컬' };
  assert.equal(patternOf('zz_new'), undefined);
  const list = [fresh, ...ALL_EX];
  assert.ok(exLike('새로운 기계컬', [fresh], list, same).length > 0);
});
test('세 군데 찾기가 모두 쓴다 — 종목과 자세 · 종목 교체와 추가 · PT 기록', () => {
  for (const f of ['src/components/FormLibrary.tsx', 'src/components/SessionPlayer.tsx', 'app/pt.tsx']) {
    const s = readFileSync(f, 'utf8');
    assert.match(s, /exLike\(q, (?:found|hits)/, f);
    assert.match(s, /비슷한 운동/, f);
  }
});
