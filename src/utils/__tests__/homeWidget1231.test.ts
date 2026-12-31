/** 12/31 : 홈 화면 · 잠금 화면 위젯 — 앱을 안 열어도 자정 · 월요일에 맞게 바뀌는가, 두 폰의 부품이 같은 칸을 읽는가 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { widgetData, widgetFrame, widgetTimes, type WidgetInput } from '../widgetFrames';
import { calcBodyStats } from '../body';
import type { MealRecord, Plan, UserProfile, WorkoutLog } from '../../types';

const src = (p: string) => readFileSync(p, 'utf8');
const at = (s: string) => new Date(s).getTime(); // 기기 시간
const plan = { planSrc: 'template', routineId: 'x', days: [
  { name: '가슴 · 삼두', focus: '가슴', ids: ['bench', 'incdbpress', 'dbfly', 'dipschest'] },
  { name: '등 · 이두', focus: '등', ids: ['latpulldown', 'barbellrow', 'dbcurl'] },
  { name: '하체', focus: '하체', ids: ['squat', 'legpress', 'legcurl'] },
] } as unknown as Plan;
const profile = { sex: 'male', age: '29', height: '175', weight: '75', goal: 'cut', env: 'gym', days: 3, level: 2, food: 'home', allergy: '' } as unknown as UserProfile;
const log = (date: string, end: string, dayIdx: number, sets = 18): WorkoutLog =>
  ({ userId: 'u', date, dayIdx, dayName: plan.days[dayIdx].name, exercises: [], totalSets: sets, totalVolume: 1, durationSec: 3000, createdAt: new Date(end).toISOString() }) as unknown as WorkoutLog;
const meal = (date: string, kcal: number, p: number): MealRecord => ({ id: date, userId: 'u', date, kcal, p }) as unknown as MealRecord;
const base: WidgetInput = { uid: 'u', plan, logs: [], meals: [], weights: [], profile, project: null };
// 2026-12-30 은 수요일
const WED = at('2026-12-30T19:00:00');

test('할 운동 : 이름 · 종목 수 · 분, 이번 주 0회', () => {
  const f = widgetFrame(base, WED);
  assert.equal(f.mode, 'go');
  assert.equal(f.title, '가슴 · 삼두');
  assert.match(f.sub, /^\d+종목 · 약 \d+분$/);
  assert.equal(f.week, '0000000');
  assert.deepEqual([f.did, f.goal], [0, 3]);
});

test('끝낸 날 : 한 운동과 다음 차례. 이튿날에는 다음 운동으로', () => {
  const s = { ...base, logs: [log('2026-12-30', '2026-12-30T18:30:00', 0)] };
  const f = widgetFrame(s, WED);
  assert.equal(f.mode, 'done');
  assert.equal(f.title, '가슴 · 삼두');
  assert.equal(f.sub, '18세트 완료 · 다음 등 · 이두');
  assert.equal(f.week, '0010000');
  const next = widgetFrame(s, at('2026-12-31T09:00:00'));
  assert.equal(next.mode, 'go');
  assert.equal(next.title, '등 · 이두');
});

test('먹은 것은 자정에 0으로, 이번 주 횟수는 월요일에 0으로 — 앱을 안 열어도', () => {
  const s = { ...base, logs: [log('2026-12-30', '2026-12-30T18:30:00', 0)], meals: [meal('2026-12-30', 900, 60)] };
  const goal = calcBodyStats(profile, [], null)!;
  const { frames } = widgetData(s, WED);
  assert.equal(frames[0].at, WED);
  assert.equal(frames[0].food?.num, (goal.kcal - 900).toLocaleString('en-US'));
  const on = (ms: number) => frames.filter((f) => f.at <= ms).pop()!;
  assert.equal(on(at('2026-12-31T00:00:01')).food?.num, goal.kcal.toLocaleString('en-US'));
  assert.equal(on(at('2026-12-31T00:00:01')).food?.pct, 0);
  assert.equal(on(at('2027-01-03T23:59:00')).did, 1);
  assert.equal(on(at('2027-01-04T00:00:01')).did, 0);
  assert.equal(on(at('2027-01-04T00:00:01')).week, '0000000');
});

test('같은 장면은 한 번만 보낸다(보름 치 자정 · 4시를 다 보내지 않는다)', () => {
  assert.ok(widgetTimes(WED).length > 25);
  assert.equal(widgetData(base, WED).frames.length, 1);
  const { frames } = widgetData({ ...base, logs: [log('2026-12-30', '2026-12-30T18:30:00', 0)], meals: [meal('2026-12-30', 900, 60)] }, WED);
  assert.ok(frames.length <= 4, String(frames.length));
  assert.ok(frames.every((f, i) => !i || f.at > frames[i - 1].at));
});

test('목표를 넘기면 넘은 만큼, 고리는 1을 넘지 않는다', () => {
  const f = widgetFrame({ ...base, meals: [meal('2026-12-30', 9000, 400)] }, WED);
  assert.equal(f.food?.over, true);
  assert.equal(f.food?.label, '넘은 칼로리');
  assert.equal(f.food?.pct, 1);
  assert.equal(f.food?.proteinPct, 1);
});

test('섭식 이야기를 한 회원에게는 칼로리를 보이지 않는다', () => {
  const f = widgetFrame({ ...base, coachBook: { talk: { food: WED - 3_600_000 } } }, WED);
  assert.equal(f.food, null);
});

test('쉬어 가는 동안 · 루틴이 없을 때 · 프로필이 없을 때도 빈칸이 없다', () => {
  const r = widgetFrame({ ...base, rests: [{ from: '2026-12-29', back: '2027-01-02', at: at('2026-12-29T10:00:00') }] }, WED);
  assert.equal(r.mode, 'rest');
  assert.equal(r.title, '1/2에 다시 시작');
  const n = widgetFrame({ ...base, plan: null, profile: null }, WED);
  assert.equal(n.mode, 'none');
  assert.equal(n.food, null);
  for (const f of [r, n]) for (const k of ['label', 'title', 'sub'] as const) assert.ok(f[k], k);
});

// ─── 두 폰의 부품 ────────────────────────────────────────────────────────────
const SWIFT = 'modules/workout-live/widget/HomeWidget.swift';
const KT = 'modules/home-widget/android/src/main/java/expo/modules/homewidget/TodayUi.kt';

test('위젯이 읽는 칸이 앱이 보내는 칸과 같다', () => {
  const f = widgetFrame(base, WED);
  const swift = src(SWIFT);
  const kt = src(KT);
  for (const k of Object.keys(f).filter((x) => x !== 'food')) {
    assert.match(swift, new RegExp(`var ${k}: `), `swift ${k}`);
    if (k !== 'at') assert.ok(kt.includes(`"${k}"`), `kotlin ${k}`);
  }
  for (const k of Object.keys(f.food!)) {
    assert.match(swift, new RegExp(`var ${k}: `), `swift food.${k}`);
    assert.ok(kt.includes(`"${k}"`), `kotlin food.${k}`);
  }
  for (const m of ['go', 'done', 'rest', 'none']) assert.ok(swift.includes(`${m} `) || swift.includes(`"${m}"`), m);
});

test('앱 묶음 이름 · 위젯 이름이 앱 · 위젯 · 빌드 설정에서 모두 같다', () => {
  const group = "group.com.militaryfriends.militarytracker";
  for (const p of [SWIFT, 'modules/home-widget/ios/HomeWidgetModule.swift', 'plugins/withWorkoutLive.js']) assert.ok(src(p).includes(group), p);
  assert.ok(src(SWIFT).includes('kind: "MtToday"') && src('modules/home-widget/ios/HomeWidgetModule.swift').includes('kind = "MtToday"'));
  assert.match(src('plugins/withWorkoutLive.js'), /'HomeWidget\.swift'/);
  assert.match(src('modules/workout-live/widget/WorkoutLiveWidget.swift'), /TodayWidget\(\)\n\s+WorkoutLiveWidget\(\)/);
});

test('안드로이드 위젯에는 홈 화면이 그릴 수 있는 칸만 쓴다(그 밖의 것은 "위젯을 불러올 수 없음")', () => {
  const dir = 'modules/home-widget/android/src/main/res/layout';
  const ok = new Set(['LinearLayout', 'FrameLayout', 'TextView', 'ImageView', 'ProgressBar']);
  for (const n of readdirSync(dir)) for (const m of src(`${dir}/${n}`).matchAll(/<([A-Za-z.]+)[\s>]/g)) assert.ok(ok.has(m[1]), `${n} ${m[1]}`);
});

test("안드로이드 글자에 그냥 ' 가 없다(\\' 로 적지 않으면 빌드가 멈춘다)", () => {
  const dir = 'modules/home-widget/android/src/main/res';
  for (const d of readdirSync(dir).filter((x) => x.startsWith('values'))) for (const n of readdirSync(`${dir}/${d}`)) {
    for (const m of src(`${dir}/${d}/${n}`).matchAll(/<string[^>]*>([^<]*)</g)) assert.doesNotMatch(m[1], /(^|[^\\])['"]/, `${d} ${m[1]}`);
  }
});

test('위젯을 누르면 열리는 화면이 앱에 있다', () => {
  const urls = [...`${src(SWIFT)}${src(KT)}`.matchAll(/militarytracker:\/\/([a-z/]+)/g)].map((m) => m[1]).concat([...src(KT).matchAll(/open\(c, "([a-z/]+)"/g)].map((m) => m[1]));
  assert.ok(urls.length >= 6);
  for (const u of new Set(urls)) assert.ok(['tabs/home', 'tabs/diet', 'history'].includes(u), u);
  for (const p of ['app/tabs/home.tsx', 'app/tabs/diet.tsx', 'app/history/index.tsx']) assert.ok(src(p));
});

test('위젯 칸과 앱에 개인정보 매니페스트가 있다(앱 묶음 저장소 1C8F.1) — 없으면 애플이 올릴 때 되돌린다', () => {
  const p = src('plugins/withWorkoutLive.js');
  assert.match(p, /<string>1C8F\.1<\/string>/);
  assert.match(p, /\['Assets\.xcassets', 'PrivacyInfo\.xcprivacy'\], 'PBXResourcesBuildPhase'/);
  const m = (JSON.parse(src('app.json')) as { expo: { ios: { privacyManifests: { NSPrivacyAccessedAPITypes: { NSPrivacyAccessedAPITypeReasons: string[] }[] } } } }).expo.ios.privacyManifests;
  assert.deepEqual(m.NSPrivacyAccessedAPITypes[0].NSPrivacyAccessedAPITypeReasons, ['CA92.1', '1C8F.1']);
});

test('로그아웃하면 위젯을 비운다', () => {
  assert.match(src('src/services/session.ts'), /void saveMessUnit\(null\);[^\n]*\n\s*clearHomeWidget\(\);/);
});

test('회원이 보는 카드에 시험판이라는 말이 없다 — 심사 계정(관리자 지급)도 이 카드를 본다(애플 2.2)', () => {
  const shown = [...src('src/components/InviteCode.tsx').matchAll(/<Text[^>]*>([^<{]+)<\/Text>|t\('([^']+)'/g)].map((m) => m[1] ?? m[2]);
  assert.ok(shown.length > 5);
  for (const x of shown) assert.doesNotMatch(x, /테스트|테스터|베타/, x);
});
