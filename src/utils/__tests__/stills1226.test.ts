/** 12/26 사진만 있는 종목 — 영상이 나올 자리에 사진과 "영상 준비 중입니다" */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { byMedia, mediaIdOf, mediaRank, pickList, videoIdsOf } from '../../data/mediaAlias';
import { ALL_EX, EX, STILLS, exById, exFilter } from '../../data/exercises';
import { formByExId } from '../../data/formCheck';
import { JOINTS } from '../../data/joints';
import type { UserProfile } from '../../types';
import { normalizePlan, planFromAI } from '../planner';
import { hearMove } from '../coachHearPlan';
import { fitCtx, fitToday, substitute } from '../todayFit';

const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
const person = (p: Partial<UserProfile> = {}): UserProfile => ({
  sex: 'male', age: '28', height: '175', weight: '72', goal: 'muscle', days: 5, level: 2, food: 'self', allergy: '', env: 'gym', ...p,
} as UserProfile);
const stillIds = new Set(STILLS.map((e) => e.id));

test('영상 있는 것이 먼저, 그다음 사진만. 영상도 사진도 없는 종목은 숨긴다(12/30)', () => {
  const items = { bench: { video: '1', poster: '1' }, squat: {}, hollowrock: { poster: '1' }, curl21s: { poster: '2' }, lsit: { video: '3', poster: '3' }, scorpion: undefined };
  const l = pickList(items);
  assert.equal(l.length, 4);
  assert.deepEqual(l.slice(0, 2).map((e) => e.id), ['bench', 'lsit']);
  assert.deepEqual(new Set(l.slice(2, 4).map((e) => e.id)), new Set(['hollowrock', 'curl21s']));
  // 사진이 올라오면 그 종목만 다시 나온다
  assert.ok(pickList({ ...items, scorpion: { poster: '1' } }).some((e) => e.id === 'scorpion'));
  // 앱에 든 목록으로도 그림 없는 줄이 하나도 없고, 스스로 고르는 종목(EX)은 하나도 숨지 않는다
  const now = JSON.parse(read('src', 'data', 'mediaManifest.json')).items;
  const seen = new Set(pickList(now).map((e) => e.id));
  for (const id of seen) assert.ok(mediaRank(now, id) < 2, id);
  assert.deepEqual(EX.filter((e) => !seen.has(e.id)).map((e) => e.id), []);
  assert.deepEqual(byMedia({}, ALL_EX), [...ALL_EX]);
  // 영상을 빌려 쓰는 종목은 빌린 쪽 영상으로 센다
  assert.equal(mediaRank({ pushup: { video: '1' } }, 'kneepushup'), 0);
});

test('고르는 두 화면은 그 목록을 쓰고, 내 기록은 숨긴 종목도 그대로 보인다', () => {
  assert.match(read('src', 'components', 'FormLibrary.tsx'), /useExerciseList\(\)/);
  assert.match(read('src', 'components', 'SessionPlayer.tsx'), /const free = all\.filter\(/);
  assert.match(read('app', 'history', 'records.tsx'), /ALL_EX\.filter\(\(e\) => done\.has\(e\.id\)\)/);
});

test('앱이 스스로 고를 때는 영상이 있는 종목만 — 자동 루틴 · AI 루틴 · 오늘 운동 조절 · 코치', () => {
  assert.equal(EX.some((e) => stillIds.has(e.id)), false);
  for (const place of ['gym', 'home'] as const) assert.equal(exFilter({ place }).some((e) => stillIds.has(e.id)), false);
  // 코치가 권하는 목록(npm run coach:catalog 로 만든 CATALOG)에도 없다. 기록을 이름으로 읽는 표(EX_META)에는 전부 있다
  const coach = read('functions', 'src', 'coach', 'catalog.ts');
  const text = JSON.parse(/export const CATALOG = (".*");/.exec(coach)?.[1] ?? '""') as string;
  const bare = (n: string) => n.replace(/\s*\(.*\)$/, '');
  const listed = new Set(text.split(/[,:\/\]\n]/).map((x) => bare(x.trim())));
  assert.ok(listed.has('벤치프레스'));
  const video = new Set(EX.map((e) => bare(e.n)));
  assert.deepEqual(ALL_EX.filter((e) => !video.has(bare(e.n)) && listed.has(bare(e.n))).map((e) => e.n), []);
  for (const e of ALL_EX) assert.ok(coach.includes(`"${e.id}":`), e.id);
  const ai = planFromAI({ days: [{ ids: ['curl21s', 'bbcurl', 'hollowrock', 'plank'] }] }, person());
  assert.deepEqual(ai?.days[0].ids, ['bbcurl', 'plank']);
  for (const env of ['gym', 'home'] as const) {
    const ctx = fitCtx(person({ env }));
    for (const e of [...EX, ...STILLS]) for (const j of JOINTS) {
      const to = substitute(e.id, ctx, [j], []);
      assert.ok(!to || !stillIds.has(to), `${e.id} → ${to}`);
    }
  }
});

test('저장한 루틴 — 사람이 넣은 사진 종목은 남고, 예전 앱이 넣어 둔 것은 지금처럼 빠진다', () => {
  // 11/1 ~ 12/3 의 자동 루틴에는 숄더프레스 머신이 들어갔다. 그 문서는 서버에 그대로 있어서 날짜를 안 보면 사진도 없이 되살아난다
  const ids = (updatedAt?: unknown) => normalizePlan({
    routineId: null, planSrc: 'LOCAL', planReason: '', updatedAt,
    days: [{ id: 'day1', name: '어깨', focus: '', ids: ['ohp', 'shoulderpressmc', '없는종목', 'plank', 'hollowrock'] }],
  } as never)?.days[0].ids;
  for (const old of ['2026-11-20T09:00:00.000Z', '2026-12-25T23:59:59.999Z', undefined, null, { seconds: 1 }]) assert.deepEqual(ids(old), ['ohp', 'plank']);
  for (const now of ['2026-12-26T00:00:00.000Z', '2027-03-01T09:00:00.000Z']) assert.deepEqual(ids(now), ['ohp', 'shoulderpressmc', 'plank', 'hollowrock']);
  // 옛 날의 종목이 전부 그런 것이면 그날째로 빠진다(전과 같다)
  assert.equal(normalizePlan({ days: [{ ids: ['shoulderpressmc'] }], updatedAt: '2026-11-20T09:00:00.000Z' } as never), null);
});

test('아픈 곳은 사진 종목도 그 관절을 쓸 때만 걸린다', () => {
  const items = ['plank', 'hollowrock'].map((id) => ({ id, sets: 3 }));
  assert.ok(fitToday(items, fitCtx(person()), { pain: ['knee'] }).items.some((x) => x.id === 'hollowrock'));
  assert.ok(!fitToday(items, fitCtx(person()), { pain: ['back'] }).items.some((x) => x.id === 'hollowrock'));
});

test('사진 종목 18개 — 두 목록에 겹치지 않고, 자세 안내와 세 나라 말 이름이 있다', () => {
  assert.equal(STILLS.length, 18);
  assert.equal(new Set([...EX, ...STILLS].map((e) => e.id)).size, EX.length + STILLS.length);
  for (const lang of ['en', 'ja', 'zh']) {
    const dict = { ...JSON.parse(read('src', 'i18n', lang, 'ui.json')), ...JSON.parse(read('src', 'i18n', lang, 'data.json')) } as Record<string, string>;
    for (const e of STILLS) for (const k of [e.n, e.g]) assert.ok(dict[k], `${lang} ${k}`);
  }
  for (const e of STILLS) {
    assert.equal(exById(e.id), e);
    assert.ok(formByExId(e.id), e.id);
  }
});

test('사진만 올린 종목은 영상 있는 종목으로 세지 않는다 — 자동 루틴이 그 종목을 앞으로 당기지 않게', () => {
  const ids = videoIdsOf({ bench: { video: '1' }, curl21s: {}, scorpion: undefined });
  assert.deepEqual([...ids], ['bench']);
  assert.match(read('src', 'utils', 'planner.ts'), /const VIDEO_IDS = videoIdsOf\(/);
});

test('영상이 자동으로 나오는 자리는 넷 — 새로 생기면 사진만 있는 종목도 같이 챙긴다', () => {
  const spots: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (n !== '__tests__') walk(p); continue; }
      if (!/\.tsx$/.test(n)) continue;
      const src = read(p);
      for (const m of src.matchAll(/<ExerciseMedia\b[^>]*?\bautoPlay\b[^>]*?>/gs)) {
        spots.push(n);
        // 한 줄을 직접 그리겠다고 했으면(ownNote) 정말 그려야 한다
        if (/\bownNote\b/.test(m[0])) assert.match(src, /<VideoPendingNote\b/, n);
      }
    }
  };
  walk('app'); walk('src');
  assert.deepEqual(spots.sort(), ['SessionPlayer.tsx', 'SubNudge.tsx', '[exerciseId].tsx', 'welcome.tsx']);
  // 구독 안내 창은 영상이 있을 때만 튼다. 사진만 있는 종목이면 사진만 보여 준다
  assert.match(read('src', 'components', 'SubNudge.tsx'), /autoPlay=\{mediaRank\(media, clip\) === 0\}/);
});

test('앱에 든 목록 — 영상도 사진도 없는 이름은 없고, 모르는 종목도 없다', () => {
  const items = JSON.parse(read('src', 'data', 'mediaManifest.json')).items as Record<string, { video?: string; poster?: string }>;
  const known = new Set(ALL_EX.map((e) => e.id));
  for (const [id, e] of Object.entries(items)) {
    assert.ok(known.has(id), id);
    assert.ok(e.video || e.poster, id);
    // 영상이 있으면 사진도 있다(영상을 받는 동안 덮는 그림)
    if (e.video) assert.ok(e.poster, id);
  }
  // 영상을 빌려 쓰는 종목은 빌린 쪽에 영상이 있어야 한다
  assert.ok(videoIdsOf(items).has(mediaIdOf('kneepushup')));
});

test('숨긴 종목은 코치도 새로 넣지 않는다 — 두 길 모두', () => {
  for (const f of ['coachDo.ts', 'coachMoves.ts']) assert.match(read('src', 'services', f), /shown: exShown/, f);
  const plan = { days: [{ id: 'day1', name: '전신', focus: '', ids: ['bench', 'plank'] }] } as never;
  const c = { plan, today: 0, ids: ['bench', 'plank'], place: 'gym' as const, pain: [], show: (x: string) => x };
  assert.deepEqual(hearMove('버피 넣어줘', c)?.add, ['burpee']);
  assert.equal(hearMove('버피 넣어줘', { ...c, shown: (id) => id !== 'burpee' }), null);
});
