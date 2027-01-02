/** 세트 수 · 주간 볼륨을 회원마다 맞추기 · 무게와 횟수 미리 채우기(2027-01-03) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLocalPlan, normalizePlan } from '../planner';
import { daySets, prescription, sessionMinutes } from '../prescription';
import { fillAuto, recordSays, tuneDue, tuneKey, tuneSets, volumeCtx, weekOf, weekTarget, weekVolume } from '../volume';
import { fillOf } from '../aim';
import { setDayAim, setDaySets, swapInDay } from '../planEdit';
import { setHint } from '../setPad';
import { mainStep, nextSet } from '../workoutNotice';
import { exById, exByIds } from '../../data/exercises';
import type { Plan, SetDetail, UserProfile, WorkoutLog } from '../../types';

const P = (o: Partial<UserProfile> = {}): UserProfile => ({ sex: 'male', age: '27', height: '176', weight: '78', food: 'home', allergy: '', env: 'gym', level: 2, goal: 'muscle', days: 3, ...o }) as UserProfile;
const DAY = '2027-01-03';
const made = (o: Partial<UserProfile> = {}): { p: UserProfile; plan: Plan } => { const p = P(o); return { p, plan: buildLocalPlan(p) }; };
const log = (date: string, id: string, sets: SetDetail[]): WorkoutLog => ({ userId: 'u', date, createdAt: `${date}T10:00:00Z`, dayIdx: 0, dayName: '', totalSets: sets.length, exercises: [{ id, name: id, sets: sets.length, detail: sets }] }) as unknown as WorkoutLog;
const S = (n: number, w: number, r: number): SetDetail[] => Array.from({ length: n }, () => ({ w, r }));

test('일주일 목표 세트는 경력 · 목표 · 나이 · 키우고 싶은 부위에 따라 다르다', () => {
  const t = (o: Partial<UserProfile>, part: 'chest' | 'back' | 'biceps' = 'chest', phase?: 'cut' | 'gain' | 'keep') => weekTarget(part, volumeCtx(P(o), phase));
  assert.ok(t({ level: 1 }) < t({ level: 2 }) && t({ level: 2 }) < t({ level: 3 }));
  assert.ok(t({}, 'chest', 'cut') < t({}, 'chest', 'gain'));
  assert.ok(t({}, 'chest', 'keep') < t({}, 'chest', 'cut'));
  assert.ok(t({ goal: 'habit' }) < t({}));
  assert.equal(t({ age: '64' }), t({}) - 2);
  assert.equal(t({ focus: ['chest'] }), t({}) + 4);
  assert.ok(t({}, 'biceps') < t({}) && t({}) < t({}, 'back'));
  // 아무리 더해도 부위 하나가 20세트(등 · 하체 25)를 넘지 않는다
  for (const level of [1, 2, 3] as const) for (const focus of [[], ['chest', 'back', 'legs', 'arms', 'abs', 'shoulders']] as const) for (const phase of ['cut', 'gain', 'keep'] as const) {
    for (const part of ['chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'abs'] as const) {
      const n = weekTarget(part, volumeCtx(P({ level, focus: [...focus] }), phase));
      assert.ok(n >= 3 && n <= (part === 'back' || part === 'legs' ? 25 : 20), `${level} ${phase} ${part} ${n}`);
    }
  }
});

test('모든 루틴: 한 종목 2~5세트, 하루는 10분(또는 25%)까지만 길어지고, 목표에서 멀어지는 부위가 없다', () => {
  let n = 0;
  for (const env of ['gym', 'home'] as const) for (const level of [1, 2, 3] as const) for (const goal of ['muscle', 'cut', 'habit'] as const) for (const days of [1, 2, 3, 4, 5, 6, 7]) {
    for (const equip of env === 'home' ? [[], ['db'], ['band'], ['db', 'bench', 'bar']] : [undefined]) {
      const p = P({ env, level, goal, days, equip } as never);
      const plan = buildLocalPlan(p);
      const c = volumeCtx(p);
      const out = tuneSets(plan, c, [], DAY, tuneKey(plan, c, DAY));
      const tag = `${env} ${level} ${goal} ${days} ${equip}`;
      out.days.forEach((d, i) => {
        for (const id of d.ids) { const s = prescription(exById(id)!, level, daySets(d)).sets; assert.ok(s >= 2 && s <= 5, `${tag} ${id} ${s}`); }
        const was = sessionMinutes(exByIds(d.ids), level, {}, plan.days[i].sets), now = sessionMinutes(exByIds(d.ids), level, {}, daySets(d));
        assert.ok(now <= Math.max(was + 15, was * 1.25 + 5), `${tag} ${d.name} ${was}→${now}`);
        assert.equal(d.sets, plan.days[i].sets, '회원이 정한 칸은 건드리지 않는다');
      });
      const a = weekVolume(plan, c), b = weekVolume(out, c);
      b.forEach((x, i) => {
        const gap = (v: number) => (v < x.goal ? x.goal - v : Math.max(0, v - Math.max(x.goal + 2, x.goal * 1.3)));
        // 다른 부위를 줄이며 함께 쓰는 몫이 조금 줄 수는 있다
        assert.ok(gap(x.sets) <= gap(a[i].sets) + 2.5, `${tag} ${x.part} ${a[i].sets}→${x.sets} (목표 ${x.goal})`);
      });
      // 같은 조건으로 다시 맞추면 그대로다 — 매주 조금씩 늘어나지 않는다
      assert.equal(tuneSets(out, c, [], DAY, tuneKey(out, c, DAY)), out, tag);
      n++;
    }
  }
  assert.ok(n > 100);
});

test('회원이 정한 세트 수는 그대로 두고, 그만큼 한 것으로 센다', () => {
  const { p, plan } = made();
  const mine = setDaySets(plan, 0, 'bench', 8, 4);
  const c = volumeCtx(p);
  const out = tuneSets(mine, c);
  assert.equal(daySets(out.days[0])!.bench, 8);
  assert.equal(out.days[0].auto?.bench, undefined);
  const inc = (q: Plan) => daySets(q.days[0])![plan.days[0].ids[1]];
  assert.ok(inc(out) <= inc(tuneSets(plan, c)), '이미 많이 하는 부위의 다른 종목은 늘리지 않는다');
});

test('세트 수가 서버를 다녀와도 그대로다 — 1/2 판은 앱을 다시 켜면 회원이 정한 세트 수가 지워졌다', () => {
  const { p, plan } = made();
  const c = volumeCtx(p);
  let q = setDaySets(plan, 0, 'bench', 6, 4);
  q = setDayAim(q, 0, 'bench', { w: 80, r: 8 }, DAY);
  q = tuneSets(q, c, [], DAY, tuneKey(q, c, DAY));
  const back = normalizePlan(JSON.parse(JSON.stringify(q)))!;
  assert.deepEqual(back.days.map((d) => [d.sets, d.auto, d.aim, d.tuned]), q.days.map((d) => [d.sets, d.auto, d.aim, d.tuned]));
  assert.equal(back.days[0].sets?.bench, 6);
  assert.equal(tuneDue(back, c, DAY), false);
  // 이상한 값은 버린다
  const bad = JSON.parse(JSON.stringify(q)); bad.days[0].sets = { bench: 'x', nope: 3 }; bad.days[0].aim = { bench: { w: -1 } }; bad.days[0].auto = 3;
  const ok = normalizePlan(bad)!;
  assert.ok(!ok.days[0].sets && !ok.days[0].aim && !ok.days[0].auto);
});

test('언제 맞추나 — 주가 바뀌거나 조건이 바뀌었을 때만, 직접 만든 루틴은 그대로', () => {
  assert.equal(weekOf('2027-01-03'), '2026-12-28');
  assert.equal(weekOf('2027-01-04'), '2027-01-04');
  const { p, plan } = made();
  const c = volumeCtx(p);
  assert.equal(tuneDue(plan, c, DAY), true);
  const out = tuneSets(plan, c, [], DAY, tuneKey(plan, c, DAY));
  assert.equal(tuneDue(out, c, DAY), false);
  assert.equal(tuneDue(out, c, '2027-01-04'), true);
  assert.equal(tuneDue(out, volumeCtx(p, 'cut'), DAY), true);
  assert.equal(tuneDue(null, c, DAY), false);
  const src = readFileSync('src/services/volumeNow.ts', 'utf8');
  assert.match(src, /s\.session \|\| s\.planDirtyAt\) return null/);
  assert.match(src, /isOwn\(plan\)/);
});

test('내 기록에 맞춘다 — 늘 덜 하면 그만큼, 세 번 제자리면 하나 더, 이어서 떨어지면 하나 덜', () => {
  const c = volumeCtx(P());
  const id = 'bench';
  const on = (...x: SetDetail[][]) => x.map((d, i) => log(`2026-12-${20 + i * 4}`, id, d));
  assert.deepEqual(recordSays(on(S(2, 60, 8), S(3, 60, 8), S(3, 60, 9)), id, 5, 5, DAY, c), { why: 'less', n: 3 });
  assert.deepEqual(recordSays(on(S(6, 60, 8), S(6, 60, 8), S(7, 60, 8)), id, 4, 5, DAY, c), { why: 'more', n: 6 });
  assert.equal(recordSays(on(S(4, 60, 8), S(4, 60, 8), S(4, 60, 8)), id, 4, 4, DAY, c)?.why, 'stall');
  assert.equal(recordSays(on(S(4, 60, 10), S(4, 60, 9), S(4, 60, 8)), id, 4, 4, DAY, c)?.why, 'tired');
  assert.equal(recordSays(on(S(4, 60, 8), S(4, 60, 9), S(4, 62.5, 8)), id, 4, 4, DAY, c), null);
  // 시킨 대로 한 것은 버릇이 아니다: 처음 4세트였고 지금 5세트로 적힌 종목을 4세트 한 사람
  assert.equal(recordSays(on(S(4, 60, 8), S(4, 60, 9), S(4, 60, 10)), id, 4, 5, DAY, c), null);
  // 오래된 기록 · 가볍게 하기로 한 날 · 앞날의 기록은 보지 않는다
  assert.equal(recordSays([log('2026-10-01', id, S(2, 60, 8)), log('2026-10-05', id, S(2, 60, 8))], id, 5, 5, DAY, c), null);
  assert.equal(recordSays(on(S(2, 60, 8), S(2, 60, 8)), id, 5, 5, DAY, { ...c, lightDays: ['2026-12-20', '2026-12-24'] }), null);
  // 루틴에도 그대로 나타난다
  const { p, plan } = made();
  const out = tuneSets(plan, volumeCtx(p), on(S(2, 60, 8), S(2, 60, 8), S(2, 60, 9)), DAY);
  assert.equal(daySets(out.days[0])!.bench, 2);
});

test('새로 넣은 종목만 채운다 — 하나 넣었다고 다른 종목의 세트가 바뀌지 않는다', () => {
  const { p, plan } = made();
  const c = volumeCtx(p);
  const t = tuneSets(plan, c);
  assert.equal(fillAuto(t, c), t);
  const more: Plan = { ...t, days: t.days.map((d, i) => (i ? d : { ...d, ids: [...d.ids, 'dbfly'] })) };
  const f = fillAuto(more, c);
  for (const id of t.days[0].ids) assert.equal(f.days[0].auto![id], t.days[0].auto![id], id);
  assert.ok(f.days[0].auto!.dbfly >= 2 && f.days[0].auto!.dbfly <= 4);
  // 종목을 바꾸면 세트 수는 이어받고 무게 · 횟수는 지운다(다른 종목의 무게다)
  const aimed = setDayAim(t, 0, 'bench', { w: 80, r: 8 }, DAY);
  const sw = swapInDay(aimed, 0, 'bench', 'dbbench');
  assert.equal(sw.days[0].auto!.dbbench, t.days[0].auto!.bench);
  assert.equal(sw.days[0].aim, undefined);
});

test('운동 칸에 미리 들어가는 값 — 정해 둔 것 › 지난번(다 채웠으면 한 단계 위) › 계획 횟수', () => {
  const up = { from: 60, to: 62.5, reps: 10 };
  const blank = (n: number) => Array.from({ length: n }, () => ({ w: '', r: '', done: false }));
  const see = (f: ReturnType<typeof fillOf>, n: number, planR = 0) => blank(n).map((_, i) => `${setHint(blank(n), f.refs, i, 'w').v}x${setHint(blank(n), f.refs, i, 'r', planR).v}`);
  // 지난번 3세트, 오늘 5세트 — 남는 칸도 비지 않는다
  const last = fillOf({ last: S(3, 60, 8), lastDate: '2027-01-01', n: 5 });
  assert.equal(last.from, 'last');
  assert.deepEqual(see(last, 5), Array(5).fill('60x8'));
  // 다 채웠으면 무게를 올리고 횟수는 계획의 낮은 쪽부터
  const u = fillOf({ last: S(3, 60, 10), lastDate: '2027-01-01', up, n: 3 });
  assert.deepEqual([u.from, ...see(u, 3, 6)], ['up', '62.5x6', '62.5x6', '62.5x6']);
  // 정해 둔 것이 가장 최근이면 그것, 그 뒤에 한 기록이 있으면 기록
  const aim = { w: 70, r: 8, at: '2027-01-02' };
  assert.deepEqual(see(fillOf({ aim, last: S(3, 60, 10), lastDate: '2027-01-01', up, n: 4 }), 4), Array(4).fill('70x8'));
  assert.equal(fillOf({ aim, last: S(3, 72.5, 8), lastDate: '2027-01-03', n: 4 }).from, 'last');
  assert.deepEqual(see(fillOf({ aim: { r: 12, at: '2027-01-02' }, last: S(3, 60, 10), lastDate: '2027-01-01', n: 3 }), 3), Array(3).fill('60x12'));
  // 정해 둔 값은 내가 정한 숫자라 한 번에 기록된다
  const f = fillOf({ aim, n: 3 });
  assert.deepEqual(mainStep(nextSet(blank(3), f.refs, true, 6), true), { kind: 'done', si: 0 });
  // 처음 하는 종목의 무게는 지어내지 않는다
  assert.deepEqual(fillOf({ n: 3 }), { refs: null, from: 'none' });
  assert.deepEqual(mainStep(nextSet(blank(3), null, true, 6), true), { kind: 'enter', si: 0, f: 'w' });
});

test('세트 수를 쓰는 곳은 모두 맞춘 수를 본다(day.sets 를 바로 넘기는 곳이 없다)', () => {
  for (const f of ['app/tabs/plan.tsx', 'src/components/SessionPlayer.tsx', 'src/components/CoachTune.tsx', 'src/components/InMyPlan.tsx', 'src/hooks/useTodayDay.ts', 'src/utils/todayFit.ts', 'src/utils/widgetFrames.ts', 'src/utils/planCheck.ts', 'src/services/coachTalkNow.ts', 'src/stores/appStore.ts']) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /(?:prescription|sessionMinutes|sessionSeconds|baseItems)\([^;\n]*\b(?:d|day|planDay)\.sets\b/, f);
  }
});
