/**
 * 한 탭에서 한 일이 나머지 탭에 앱을 다시 켜지 않아도 바로 보이는가(12/28 반영표).
 * 눌러서 찾은 것마다 그 뜻을 지키는 시험 하나씩.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { CHIP, coachChips } from '../coachChips';
import { leftAsk, proteinLeft } from '../leftAsk';
import { mergeMealsSince, type MealMarks } from '../mealMerge';
import { allergyRegex } from '../allergy';
import { pullBody, type BodyDoor } from '../bodySync';
import { avoidOf, hasAvoid, leftOut, menuToEat, planToEat } from '../myPlan';
import { splitFoods } from '../mealText';
import { doneBy, doneToday } from '../stats';
import { localDate } from '../../services/workoutService';
import { CARDIO_DAY_IDX } from '../../data/cardio';
import type { BodyAnalysis, BodyProject, Checkin, DietPlan, MealRecord, WorkoutLog } from '../../types';

const read = (p: string) => readFileSync(p, 'utf8');

/** 소스에서 name(…) 호출을 괄호 짝에 맞춰 통째로 꺼낸다 */
function calls(src: string, name: string): string[] {
  const out: string[] = [];
  for (let i = src.indexOf(`${name}(`); i >= 0; i = src.indexOf(`${name}(`, i + 1)) {
    let depth = 0;
    let j = i + name.length;
    do { if (src[j] === '(') depth++; else if (src[j] === ')') depth--; j++; } while (depth > 0 && j < src.length);
    out.push(src.slice(i, j));
  }
  return out;
}

const TABS = ['home', 'plan', 'coach', 'diet', 'my'].map((n) => `app/tabs/${n}.tsx`);
/** 앱 소스 전부(시험은 빼고) */
const sources = () => ['app', 'src'].flatMap((d) => (readdirSync(d, { recursive: true }) as string[])
  .map((f) => `${d}/${f.replace(/\\/g, '/')}`).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__')));
/** 탭 화면이 그리는 조각까지 — 상대 import 를 따라간다(새 조각을 붙여도 저절로 같이 본다) */
function reach(start: string[]): string[] {
  const seen = new Set<string>();
  const go = (f: string) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
      const base = posix.join(posix.dirname(f), m[1]);
      const hit = [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`].find((x) => existsSync(x));
      if (hit && /^(app|src\/(components|hooks))\//.test(hit)) go(hit);
    }
  };
  start.forEach(go);
  return [...seen];
}

test('자정: 다섯 탭은 모두 날짜가 바뀌면 다시 그려진다(켜 둔 채 월요일이 되면 지난주가 이번 주로 남던 것)', () => {
  for (const f of TABS) assert.match(read(f), /\buse(Today|CareDay|TodayDay)\(\)/, f);
  const hook = read('src/hooks/useToday.ts');
  assert.match(hook, /useCareDay\(\);\s*return localDate\(\);/);
  // 코치의 물음은 본 때(seenAt)로 고른다 — 켜 둔 채 날이 바뀌면 본 때도 새로 잡는다
  assert.match(read('app/tabs/coach.tsx'), /const day = useToday\(\);\s*useFocusEffect\(useCallback\(\(\) => \{\s*setSeenAt\(Date\.now\(\)\);[^]*?\n  \}, \[day\]\)\);/);
});

const CLOCK = /Date\.now\(\)|new Date\(\)|localDate\(\)|careDay\(\)/;
/** 지금 시각을 읽는 함수들 — 소스에서 찾는다(그런 함수를 부르는 함수까지). 이름을 손으로 적어 두면 빠진 것이 샌다(lastKnownWeight 가 그랬다) */
function clockReaders(): Set<string> {
  // 파일 안에서만 쓰는 함수(이름 앞에 파일을 붙인다)를 거쳐 읽는 것도 따라간다
  const all: { file: string; name: string; open: boolean; body: string }[] = [];
  for (const dir of ['src/utils', 'src/components/body', 'src/services']) {
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x))) {
      const src = read(`${dir}/${f}`);
      const at = [...src.matchAll(/^(export )?(?:async )?(?:function|const) (\w+)/gm)];
      at.forEach((m, k) => all.push({ file: f, name: m[2], open: !!m[1], body: src.slice(m.index, at[k + 1]?.index ?? src.length) }));
    }
  }
  const hit = new Set(all.filter((x) => CLOCK.test(x.body)));
  for (let grew = true; grew;) {
    grew = false;
    for (const x of all) {
      if (hit.has(x)) continue;
      if ([...hit].some((h) => (h.open || h.file === x.file) && new RegExp(`\\b${h.name}\\(`).test(x.body))) { hit.add(x); grew = true; }
    }
  }
  return new Set([...hit].filter((x) => x.open).map((x) => x.name));
}

test('자정: 탭에 떠 있는 화면이 날짜로 계산해 기억해 두는 값에는 그날이 같이 들어 있다', () => {
  const names = clockReaders();
  for (const n of ['projectNow', 'checkinDueIn', 'lastKnownWeight', 'calcBodyStats', 'setsByPart']) assert.ok(names.has(n), n);
  const dated = new RegExp(`${CLOCK.source}|new Date\\(\\)|\\b(${[...names].join('|')})\\(`);
  let seen = 0;
  const old: string[] = [];
  for (const f of reach([...TABS, 'app/tabs/_layout.tsx'])) {
    for (const c of calls(read(f), 'useMemo')) {
      const deps = c.slice(c.lastIndexOf('['));
      // 손짓(PanResponder)의 Date.now() 는 누른 시간을 재는 것이다
      if (!dated.test(c.slice(0, c.lastIndexOf('['))) || c.includes('PanResponder.create(')) continue;
      seen++;
      if (!/\b(today|day|seenAt|date|careDay)\b/.test(deps)) old.push(`${f}: ${c.replace(/\s+/g, ' ').slice(0, 200)}`);
    }
  }
  assert.deepEqual(old, []);
  assert.ok(seen >= 5, `날짜로 계산하는 메모를 못 찾음(${seen})`);
});

test('유산소만 한 날: 코치도 오늘 탭처럼 아직 끝낸 것으로 보지 않는다', () => {
  const log = (o: Partial<WorkoutLog>) => ({ userId: 'u', date: localDate(), createdAt: new Date().toISOString(), dayIdx: 0, totalSets: 12, ...o }) as unknown as WorkoutLog;
  assert.equal(doneToday([log({ dayIdx: CARDIO_DAY_IDX, totalSets: 1 })]), false);
  assert.equal(doneToday([log({})]), true);
  assert.equal(doneToday([log({ date: '2020-01-01' })]), false);
  // 코치에게 말한 때 이미 끝낸 뒤였나 — 운동 전에 한 "오늘은 스쿼트 말고" 가 운동을 끝낸 뒤에 루틴 버튼으로 살아나지 않게
  const at = new Date(2026, 11, 28, 19, 0).getTime();
  const done = (h: number, o: object = {}) => log({ date: '2026-12-28', createdAt: new Date(2026, 11, 28, h, 0).toISOString(), ...o });
  assert.equal(doneBy([done(18)], at), true);
  assert.equal(doneBy([done(20)], at), false);
  assert.equal(doneBy([done(18, { dayIdx: CARDIO_DAY_IDX, totalSets: 1 })], at), false);
  assert.equal(doneBy([done(18, { date: '2026-12-27' })], at), false);
  const base = { mealCount: 0, eaten: 0, target: 1710, hour: 19, checkinDueIn: null, dietDays: 0 };
  assert.ok(coachChips({ ...base, workoutDone: false }).includes(CHIP.todayWorkout));
  assert.ok(!coachChips({ ...base, workoutDone: false }).includes(CHIP.review));
  assert.match(read('app/tabs/coach.tsx'), /workoutDone: doneToday\(logs\),/);
});

const meal = (createdAt: string, kcal: number, userId = 'u'): MealRecord =>
  ({ userId, date: createdAt.slice(0, 10), createdAt, t: '점심', items: [], kcal, p: 0, lo: 0, hi: 0, src: 'manual' }) as unknown as MealRecord;
const none = (): MealMarks => ({ saves: new Map(), dels: new Set() });

test('다른 기기에서 적은 끼니: 오늘 것만 서버와 맞추고 지난 날들은 그대로 둔다', () => {
  const from = '2026-12-30T00:00:00.000Z';
  const old = meal('2026-12-29T12:00:00.000Z', 700);
  const mine = meal('2026-12-30T08:00:00.000Z', 300);
  const gone = meal('2026-12-30T09:00:00.000Z', 200);
  const theirs = meal('2026-12-30T12:00:00.000Z', 650);
  const before = [gone, mine, old];
  // 들어온 것은 더하고, 다른 기기에서 지운 오늘 것은 빼고, 어제 것은 서버 답에 없어도 남긴다
  assert.deepEqual(mergeMealsSince('u', from, [theirs, mine], before, before, none()).map((m) => m.kcal), [650, 300, 700]);
  // 아직 못 올린 저장 · 지우기는 이 기기가 맞다
  const wait = meal('2026-12-30T10:00:00.000Z', 111);
  const marks: MealMarks = { saves: new Map([[wait.createdAt, wait]]), dels: new Set([mine.createdAt]) };
  assert.deepEqual(mergeMealsSince('u', from, [theirs, mine], [wait, ...before], [wait, ...before], marks).map((m) => m.kcal), [650, 111, 700]);
  // 읽는 사이 이 기기에서 적은 것 · 지운 것도 살린다
  const late = meal('2026-12-30T13:00:00.000Z', 90);
  assert.deepEqual(mergeMealsSince('u', from, [theirs, mine], before, [late, gone, old], none()).map((m) => m.kcal), [90, 650, 700]);
});

/** 가짜 서버 · 가짜 기기로 pullBody 를 돌린다. during = 그 읽기가 끝나기 직전에 기기에서 벌어지는 일 */
type Phone = { project: BodyProject | null; analysis: BodyAnalysis | null; checkins: Checkin[]; live: boolean };
const proj = (o: Partial<BodyProject> = {}) => ({ id: 'p1', status: 'active', lastCheckinId: 'c1', months: 12, ...o }) as unknown as BodyProject;
const calc = (createdAt: string) => ({ id: createdAt, createdAt }) as unknown as BodyAnalysis;
const chk = (id: string) => ({ id, projectId: 'p1' }) as unknown as Checkin;
async function pull(me: Partial<Phone>, server: Omit<Phone, 'live'>, full: boolean, during: { [k in 'project' | 'analysis' | 'checkins']?: (p: Phone) => void } = {}) {
  const phone: Phone = { project: null, analysis: null, checkins: [], live: true, ...me };
  const reads: string[] = [];
  const answer = <T,>(k: 'project' | 'analysis' | 'checkins', v: T) => async () => { reads.push(k); await Promise.resolve(); during[k]?.(phone); return v; };
  const door: BodyDoor = {
    live: () => phone.live, now: () => phone,
    project: answer('project', server.project), analysis: answer('analysis', server.analysis), checkins: answer('checkins', server.checkins),
    put: (x) => { phone.project = x.project; if (x.analysis) phone.analysis = x.analysis; if (x.checkins) phone.checkins = x.checkins; },
  };
  const done = await pullBody(door, full);
  return { phone, reads, done };
}
const old = calc('2026-12-01T00:00:00.000Z');

test('다른 기기에서 체크인: 켜 둔 앱도 받는다. 같으면 프로젝트만 읽고 끝낸다', async () => {
  const mine = proj();
  const theirs = proj({ lastCheckinId: 'c2' });
  const got = await pull({ project: mine, analysis: old, checkins: [chk('c1')] }, { project: theirs, analysis: old, checkins: [chk('c2'), chk('c1')] }, false);
  assert.equal(got.phone.project, theirs);
  assert.deepEqual(got.phone.checkins.map((c) => c.id), ['c2', 'c1']);
  const idle = await pull({ project: mine }, { project: proj(), analysis: old, checkins: [] }, false);
  assert.deepEqual(idle.reads, ['project']);
  assert.equal(idle.phone.project, mine);
  // 다른 기기에서 그만둔 프로젝트는 내려간다
  assert.equal((await pull({ project: mine }, { project: null, analysis: old, checkins: [] }, false)).phone.project, null);
});

test('읽는 사이 이 기기에서 체크인 · 새 프로젝트를 했으면 먼저 떠난 옛 답으로 덮지 않는다', async () => {
  const fresh = proj({ id: 'p2', lastCheckinId: undefined });
  const server = { project: proj({ lastCheckinId: 'c2' }), analysis: old, checkins: [chk('c2')] };
  for (const full of [false, true]) {
    for (const k of ['project', 'analysis', 'checkins'] as const) {
      const got = await pull({ project: proj() }, server, full, { [k]: (p: Phone) => { p.project = fresh; p.checkins = []; } });
      assert.equal(got.phone.project, fresh, `${k} · ${full}`);
      assert.deepEqual(got.phone.checkins, [], `${k} · ${full}`);
      assert.equal(got.done, false);
      // 첫 답부터 쓸 수 없으면 더 읽지 않는다(읽기는 돈이다)
      if (k === 'project') assert.deepEqual(got.reads, full ? ['project', 'analysis'] : ['project']);
    }
  }
});

test('서버와 맞추는 사이 계정이 바뀌거나, 이 기기의 몸 계산이 더 새것이면 그대로 둔다', async () => {
  const server = { project: proj({ lastCheckinId: 'c2' }), analysis: old, checkins: [chk('c2')] };
  for (const full of [false, true]) {
    for (const k of ['project', 'analysis', 'checkins'] as const) {
      const got = await pull({ project: null }, server, full, { [k]: (p: Phone) => { p.live = false; } });
      assert.equal(got.phone.project, null, `${k} · ${full}`);
    }
    const newer = calc('2026-12-20T00:00:00.000Z');
    assert.equal((await pull({ project: proj(), analysis: newer }, server, full)).phone.analysis, newer);
    assert.equal((await pull({ project: proj(), analysis: calc('2026-11-01T00:00:00.000Z') }, server, full)).phone.analysis, old);
  }
});

test('체크인만 못 읽었을 때: 새 기기에는 프로젝트를 보여 주고 다음에 다시, 켜 둔 앱은 얹지 않고 다음에 다시', async () => {
  const server = { project: proj({ lastCheckinId: 'c2' }), analysis: old, checkins: [] };
  const fail = { checkins: () => { throw new Error('offline'); } };
  const first = await pull({}, server, true, fail);
  assert.equal(first.phone.project?.id, 'p1');
  assert.equal(first.done, false);
  await assert.rejects(pull({ project: proj() }, server, false, fail));
});

test('다른 기기에서 한 일: 운동 기록 · 체중과 같은 때 오늘 끼니 · 프로젝트도 본다', () => {
  const s = read('src/services/session.ts');
  const body = s.slice(s.indexOf('export function refreshData'), s.indexOf('/** 기기에만 있는 체중(local-)'));
  for (const f of ['syncLogs', 'syncWeights', 'syncBody', 'syncTodayMeals']) assert.match(body, new RegExp(`\\b${f}\\(uid, g\\),`), f);
  const sync = s.slice(s.indexOf('async function syncBody('), s.indexOf('/** 오늘 먹은 것'));
  assert.match(sync, /live: \(\) => g === gen,/);
  assert.match(sync, /project: \(\) => fetchActiveProject\(uid\),\s*analysis: \(\) => fetchLatestAnalysis\(uid\),\s*checkins: \(id\) => fetchCheckins\(uid, id\),/);
  assert.match(sync, /\.setProject\(project\);\s*if \(checkins\) useAppStore\.getState\(\)\.setCheckins\(checkins\);/);
  assert.match(sync, /if \(full && done\) useAppStore\.getState\(\)\.setSyncMark\('bodyAt', Date\.now\(\)\);/);
  assert.match(s.slice(s.indexOf('async function syncTodayMeals(')), /if \(ms && g === gen\) useAppStore\.getState\(\)\.setMeals\(ms\);/);
  // 오늘 것만 읽는다 · 다 읽지 못한 답으로 기기 기록을 지우지 않는다 · 오프라인의 빈 답을 믿지 않는다
  const src = read('src/services/mealService.ts');
  const fn = src.slice(src.indexOf('export async function syncMealsToday('));
  assert.match(fn, /where\('userId', '==', userId\), where\('createdAt', '>=', from\), orderBy\('createdAt', 'desc'\), fsLimit\(DAY_READ_MAX\)/);
  assert.match(fn, /if \(snap\.docs\.length >= DAY_READ_MAX\) return null;/);
  assert.match(fn, /getDocsFromServer\(q\)/);
});

test('못 먹는 음식을 바꾸면 짜 둔 식단도 그 음식을 권하지 않는다(적어 둔 글은 그대로)', () => {
  const plan: DietPlan = {
    meals: [{ t: '점심', m: '현미밥, 닭가슴살, 샐러드', k: '' }, { t: '저녁', m: '잡곡밥 + 구운 생선 + 나물 반찬', k: '목표 510kcal' }, { t: '간식', m: '연어 초밥', k: '' }],
    tip: '', src: 'AI', food: 'home',
  };
  const fish = allergyRegex('생선');
  const seen = planToEat(plan, fish)!;
  assert.deepEqual(seen.meals.map((m) => m.m), ['현미밥, 닭가슴살, 샐러드', '잡곡밥 + 나물 반찬', '']);
  assert.equal(plan.meals[1].m, '잡곡밥 + 구운 생선 + 나물 반찬');
  assert.equal(hasAvoid(plan.meals[1].m, fish), true);
  assert.equal(hasAvoid(plan.meals[0].m, fish), false);
  // 걸리는 것이 없거나 못 먹는 음식이 없으면 받은 그대로
  assert.equal(planToEat(plan, allergyRegex('땅콩')), plan);
  assert.equal(planToEat(plan, null), plan);
  assert.equal(planToEat(null, fish), null);
  // 식단 탭은 권할 때 걸러 낸 것을, 고치는 칸에는 적어 둔 글을 준다. '무엇 기준'은 짤 때의 취향이다
  const diet = read('app/tabs/diet.tsx');
  assert.match(diet, /<MealLog [^>]*plan=\{planned\}/);
  assert.match(diet, /<MyPlan plan=\{diet\} avoid=\{avoid\}/);
  assert.match(diet, /FOOD_LABEL\[diet\.food\]/);
  // 프로젝트 식단도 지금 취향으로 짠다(1/2 — 입대 · 전역하면 시작할 때의 취향이 맞지 않는다). 서버에 보낸 것과 화면에 적는 것이 같은 값이다
  const ai = read('src/services/aiService.ts');
  assert.match(ai, /const food = p\.food;/);
  assert.match(ai, /projectId, allergy: p\.allergy \|\| '없음', lang: getLang\(\), food: p\.food/);
  assert.match(read('functions/src/index.ts'), /projectDiet\(acc, projectId, d\.allergy, langOf\(d\.lang\), d\.ownKcal, d\.food\)/);
  assert.match(ai, /src: 'AI', food, createdAt/);
  assert.match(read('functions/src/index.ts'), /식사 환경: \$\{FOOD_LABEL\[i\.food\]\}/);
});

test('못 먹는 음식 빼기: 손으로 적은 식단(줄바꿈 · 괄호 · 1,000ml)도 끼니가 통째로 비거나 글이 깨지지 않는다', () => {
  const egg = allergyRegex('계란');
  assert.equal(menuToEat('닭가슴살\n현미밥\n계란', egg), '닭가슴살 + 현미밥');
  assert.equal(menuToEat('닭가슴살 · 현미밥 · 삶은 달걀 2개', egg), '닭가슴살 + 현미밥');
  assert.equal(menuToEat('우유 1,000ml, 계란 2개', egg), '우유 1000ml');
  assert.equal(menuToEat('샐러드(계란, 토마토), 현미밥', egg), '현미밥');
  assert.equal(menuToEat('밥 하고 계란', egg), '밥');
  assert.equal(menuToEat('현미밥, 닭가슴살', egg), '현미밥, 닭가슴살');
  assert.equal(menuToEat('계란말이', egg), '');
  assert.equal(menuToEat('白米、納豆、ゆで卵2個', allergyRegex('卵')), '白米、納豆');
  // '1회분'의 회는 생선회가 아니다
  const fish = allergyRegex('생선');
  for (const x of ['프로틴 1회분 + 바나나', '프로틴 1 회분', '하루 2회 견과', '회사 구내식당', '회식 삼겹살', '전주회관 비빔밥']) assert.equal(menuToEat(x, fish), x);
  assert.equal(menuToEat('모둠회 1접시 + 밥', fish), '밥');
  // 앞 음식의 수와 다음 음식의 '회'가 붙어 보여도 회덮밥은 회덮밥이다
  assert.equal(menuToEat('밥 1\n회덮밥 1', fish), '밥 1');
  assert.equal(menuToEat('계란 2 회덮밥 1', fish), '');
  // 무엇을 뺐는지 이름으로 알린다. 뺄 것이 없으면 아무 말도 없다
  assert.equal(leftOut('잡곡밥 + 구운 생선 + 어묵국', fish), '구운 생선 · 어묵국');
  assert.equal(leftOut('현미밥, 닭가슴살', fish), '');
  // AI 한 줄 팁도 못 먹는 음식을 권하면 보이지 않는다(서버가 새로 짤 때와 같은 규칙). 다 걸린 끼니는 '빼고 권한다'고 하지 않는다
  const box = read('src/components/meal/MyPlan.tsx');
  assert.match(box, /plan\?\.tip && !hasAvoid\(plan\.tip, avoid\) \?/);
  assert.match(box, /menuToEat\(m\.m, avoid\) \? t\('\{v\} 빼고 권해요', \{ v: leftOut\(m\.m, avoid\) \}\) : '못 먹는 음식이라 권하지 않아요'/);
});

test('못 먹는 음식 칸에 문장으로 적어도("가리는 거 없음") 요거트 · 버거 · 안심이 빠지지 않는다', () => {
  const menu = '그릭요거트 + 햄버거 + 안심 스테이크 + 다시마쌈 + 건포도 + 단백질 쉐이크 + rice';
  for (const x of ['가리는 거 없음', '못 먹는 건 없어요', '안 가려요', '다 잘 먹어요', '못 먹는 음식 없음', 'I eat it all', '없음', '', null, undefined]) {
    assert.equal(menuToEat(menu, avoidOf(x)), menu, String(x));
  }
  // 음식은 그대로 걸린다
  assert.equal(leftOut('거봉 + 새우볶음 + 바나나', avoidOf('거봉이랑 새우 들어간 거')), '새우볶음');
  assert.equal(leftOut('거봉 + 단호박 + 바나나', avoidOf('거봉, 단호박')), '거봉 · 단호박');
  assert.equal(leftOut('꽃게탕 + 밥', avoidOf('게')), '꽃게탕');
  assert.equal(leftOut('시금치 + 밥', avoidOf('시금치 · 갑각류')), '시금치');
  // 앱에서 이 칸을 읽는 자리(식단 탭 · 영양 · 예시 식단)는 모두 같은 함수를 쓴다
  const own = sources().filter((f) => !/utils\/(allergy|myPlan)\.ts$/.test(f) && /\ballergyRegex\(/.test(read(f)));
  assert.deepEqual(own, []);
});

test('목표를 많이 넘긴 날: 코치에게 물을 말이 "거의 채웠는데"가 아니라 넘긴 만큼을 말한다', () => {
  const goal = { kcal: 1710, protein: 120 };
  assert.equal(leftAsk(goal, 2520, 91), '칼로리는 810kcal 넘겼는데 단백질이 29g 모자라요. 어떻게 할까요?');
  assert.equal(leftAsk(goal, 1700, 91), '칼로리는 거의 채웠는데 단백질이 29g 모자라요. 어떻게 할까요?');
  assert.equal(leftAsk(goal, 1790, 91), '칼로리는 거의 채웠는데 단백질이 29g 모자라요. 어떻게 할까요?');
  assert.equal(leftAsk(goal, 2520, 118), null);
});

test('운동을 끝낸 화면의 남은 단백질: 식단 탭의 질문과 같은 값, 오늘 적은 끼니가 있을 때만', () => {
  const goal = { kcal: 1710, protein: 120 };
  assert.equal(proteinLeft(goal, 21), 99);
  assert.match(leftAsk(goal, 620, 21)!, /단백질 99g 남았어요/);
  const src = read('src/components/SessionSummary.tsx');
  assert.match(src, /const eaten = eatenOn\(meals, uid, localDate\(\)\);/);
  assert.match(src, /const left = eaten && goal \? proteinLeft\(goal, eaten\.p\) : 0;\s*return left >= 5 \? left : null;/);
});

test('못 먹는 음식을 빼고 남은 끼니도 외국어로 보인다: 기본 식단의 재료마다 낱개로도 사전에 있다', () => {
  // 끼니는 통째로("잡곡밥 + 구운 생선 + 나물 반찬") 번역돼 있어, 하나를 빼면 낱개로 찾는다. 없으면 영어 화면에 '나물 반찬'만 한글로 남는다
  const src = read('src/data/basicMenus.ts') + read('src/services/aiService.ts');
  const menus = [...src.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]).filter((x) => / \+ /.test(x));
  assert.ok(menus.length > 40, String(menus.length));
  for (const lang of ['en', 'ja', 'zh']) {
    const dict: Record<string, string> = Object.assign({}, ...['data', 'form', 'ui'].map((f) => JSON.parse(read(`src/i18n/${lang}/${f}.json`))));
    assert.deepEqual([...new Set(menus.flatMap((m) => splitFoods(m)))].filter((x) => !(x in dict)), [], lang);
  }
});
