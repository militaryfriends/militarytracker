/** 실수로 끝낸 운동을 이어서 하기(2027-01-01) — 같은 기록을 덮어쓰고, 횟수를 두 번 세지 않고, 오프라인에서 한 것도 버리지 않는다 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canResume, reopen, setsLeft } from '../resumeDone';
import { logUploader, markCounted, sameLog, type Counted, type NewLog } from '../logUpload';
import { nextStats } from '../stats';
import { stableDocId } from '../merge';
import type { WorkoutLog } from '../../types';

const at = (h: number, m = 0, day = 1) => new Date(2027, 0, day, h, m).getTime();
const set = (done: boolean) => ({ w: '60', r: '8', done });
const done = (over: object = {}) => ({
  startedAt: at(18), exIdx: 1, finishingAt: new Date(at(18, 20)).toISOString(),
  data: [{ id: 'bench', sets: [set(true), set(true)] }, { id: 'incbench', sets: [set(true), set(false)] }, { id: 'fly', sets: [set(false)] }],
  ...over,
});
const log = (over: Partial<WorkoutLog> = {}): WorkoutLog => ({
  id: 'u_1', userId: 'u', date: '2027-01-01', dayIdx: 0, dayName: '가슴', totalSets: 3, totalVolume: 1440, durationSec: 1200,
  createdAt: done().finishingAt, exercises: [{ id: 'bench', sets: 2, volume: 960 }, { id: 'incbench', sets: 1, volume: 480 }, { id: 'fly', sets: 0, volume: 0 }], ...over,
});

describe('이어서 하기 — 다시 열 수 있는 때', () => {
  it('오늘 끝낸 운동은 열린다', () => { assert.equal(canResume(done(), [log()], at(18, 30)), true); });
  it('아직 서버에 못 올린 기록도 열린다', () => { assert.equal(canResume(done(), [log({ id: 'local-x' })], at(18, 30)), true); });
  it('끝낸 운동이 없거나, 완료를 누르지 않았거나, 기록이 지워졌으면 안 열린다', () => {
    assert.equal(canResume(null, [log()], at(18, 30)), false);
    assert.equal(canResume(done({ finishingAt: undefined }), [log()], at(18, 30)), false);
    assert.equal(canResume(done(), [], at(18, 30)), false);
  });
  it('다음 날은 안 열린다. 자정을 막 넘긴 것은 열린다', () => {
    assert.equal(canResume(done(), [log()], at(8, 0, 2)), false);
    const late = done({ startedAt: at(23), finishingAt: new Date(at(23, 50)).toISOString() });
    assert.equal(canResume(late, [log({ createdAt: late.finishingAt })], at(0, 10, 2)), true);
  });
  it('나눠 담긴 기록(종목 수가 다름)은 안 열린다', () => {
    assert.equal(canResume(done(), [log({ exercises: [{ id: 'bench', sets: 2, volume: 960 }] })], at(18, 30)), false);
  });
  it('남은 세트 수', () => { assert.equal(setsLeft(done()), 2); });
});

describe('이어서 하기 — 다시 연 세션', () => {
  it('한 세트는 그대로, 남은 첫 종목에서, 같은 기록 이름표로', () => {
    const s = reopen(done(), 1200, at(19));
    assert.deepEqual(s.data, done().data);
    assert.equal(s.exIdx, 1);
    assert.equal(s.finishingAt, done().finishingAt);
    assert.equal(stableDocId('u', s.finishingAt!), stableDocId('u', log().createdAt));
  });
  it('끝내고 쉬던 시간은 운동 시간에 넣지 않는다', () => { assert.equal(reopen(done(), 1200, at(19)).startedAt, at(18, 40)); });
  it('당기면 날이 바뀌는 밤 운동은 시작한 날을 지킨다', () => {
    const late = done({ startedAt: at(23), finishingAt: new Date(at(23, 50)).toISOString() });
    assert.equal(reopen(late, 600, at(0, 30, 2)).startedAt, at(23));
  });
  it('다 하고 끝낸 운동은 마지막 종목에서', () => {
    assert.equal(reopen(done({ data: [{ id: 'a', sets: [set(true)] }, { id: 'b', sets: [set(true)] }] }), 60, at(19)).exIdx, 1);
  });
  it("'몇 분만'은 끝낼 때 남았던 만큼", () => {
    assert.equal(reopen(done({ fit: { until: at(18, 30) } }), 1200, at(19)).fit?.until, at(19, 10));
    assert.equal(reopen(done({ fit: { until: null } }), 1200, at(19)).fit?.until, null);
  });
});

/** 가짜 기기 · 서버 — 서버 저장을 손으로 끝내거나 끊는다 */
function world() {
  const w = { server: new Map<string, WorkoutLog>(), q: [] as NewLog[], list: [] as WorkoutLog[], counted: {} as Counted, n: 0, vol: 0, open: undefined as string | undefined, net: 'ok' as 'ok' | 'timeout' | 'hold', release: [] as (() => void)[] };
  const put = (l: NewLog): WorkoutLog => { const id = stableDocId(l.userId, l.createdAt); const s = { ...l, id }; w.server.set(id, s); return s; };
  const up = logUploader({
    save: (l) => (w.net === 'ok' ? Promise.resolve(put(l)) : w.net === 'timeout' ? Promise.reject(new Error('timeout')) : new Promise((r) => { w.release.push(() => r(put(l))); })),
    find: async (u, at0) => w.server.get(stableDocId(u, at0)) ?? null,
    pending: () => w.q,
    queue: (l) => { w.q = w.q.some((x) => x.createdAt === l.createdAt) ? w.q.map((x) => (x.createdAt === l.createdAt ? l : x)) : [...w.q, l]; },
    drop: (at0) => { w.q = w.q.filter((x) => x.createdAt !== at0); },
    addLog: (l) => { w.list = [l, ...w.list.filter((x) => x.createdAt !== l.createdAt)]; },
    openAt: () => w.open,
    count: (_u, l, prior) => { if (prior === undefined) w.n++; w.vol += l.totalVolume - (prior ?? 0); },
    counted: () => w.counted,
    setCounted: (a, v) => { w.counted = markCounted(w.counted, a, v); },
    isRejected: () => false, onReject: () => {},
  });
  const finish = (l: NewLog) => { if (w.q.some((x) => x.createdAt === l.createdAt)) w.q = w.q.map((x) => (x.createdAt === l.createdAt ? l : x)); return up.one('u', l); };
  const flush = () => up.pending('u', log().createdAt, (l) => up.one('u', l, true));
  return { w, up, finish, flush, put };
}
const strip = ({ id: _i, ...l }: WorkoutLog): NewLog => l;
const first = strip(log());
const more = strip(log({ totalSets: 5, totalVolume: 2400, exercises: [{ id: 'bench', sets: 5, volume: 2400, detail: [1, 2, 3, 4, 5].map(() => ({ w: 60, r: 8 })) }] }));
const only = (w: ReturnType<typeof world>['w']) => { assert.equal(w.server.size, 1); return [...w.server.values()][0]; };

describe('이어서 하기 — 기록과 통계', () => {
  it('끝내고 이어서 다시 끝내면 기록 하나, 횟수 한 번, 볼륨은 마지막 값', async () => {
    const { w, finish } = world(); await finish(first); await finish(more);
    assert.equal(only(w).totalSets, 5); assert.equal(w.n, 1); assert.equal(w.vol, 2400); assert.equal(w.q.length, 0);
  });
  it('이어서 하기를 안 쓴 사람: 시간 초과 뒤 서버에 혼자 올라갔고 목록이 서버 것으로 바뀌었어도 한 번 센다', async () => {
    const { w, finish, flush, put } = world(); w.net = 'timeout'; await finish(first); assert.equal(w.n, 0);
    w.list = [put(first)]; w.net = 'ok'; await flush(); assert.equal(w.n, 1); assert.equal(w.vol, 1440); assert.equal(w.q.length, 0);
    await flush(); assert.equal(w.n, 1);
  });
  it('이어서 한 것을 끊긴 채 끝내고 앱이 꺼졌다 켜져도 올라가고, 통계도 맞는다', async () => {
    const { w, finish, flush } = world(); await finish(first); w.net = 'timeout'; await finish(more);
    assert.equal(only(w).totalSets, 3); assert.equal(w.vol, 1440); w.net = 'ok'; await flush();
    assert.equal(only(w).totalSets, 5); assert.equal(w.n, 1); assert.equal(w.vol, 2400); assert.equal(w.q.length, 0);
  });
  it('끝내기를 잊어 대기열로 옮겨진 이어서 하기도 늘어난 만큼 센다', async () => {
    const { w, finish, flush } = world(); await finish(first); w.q = [more]; await flush();
    assert.equal(only(w).totalSets, 5); assert.equal(w.n, 1); assert.equal(w.vol, 2400);
  });
  it('돌고 있던 올리기(옛 내용)가 나중에 한 세트를 덮거나 지우지 않는다', async () => {
    const { w, finish, flush } = world(); w.net = 'timeout'; await finish(first);
    w.net = 'hold'; const old = flush(); await new Promise((r) => setTimeout(r, 5));
    const now = finish(more); w.release.forEach((f) => f()); await Promise.all([old, now]);
    assert.equal(only(w).totalSets, 5); assert.equal(w.list[0].totalSets, 5); assert.equal(w.n, 1); assert.equal(w.vol, 2400); assert.equal(w.q.length, 0);
  });
  it('옛 내용 올리기가 실패해도 대기열의 새 내용을 바꿔치기하지 않는다', async () => {
    const { w, up, flush } = world(); w.q = [more]; w.net = 'timeout'; await up.one('u', first, true); assert.equal(w.q[0].totalSets, 5);
    w.net = 'ok'; await flush(); assert.equal(only(w).totalSets, 5);
  });
  it('이어서 하는 중에는 그 기록을 올리지 않는다', async () => {
    const { w, finish, flush } = world(); w.net = 'timeout'; await finish(first); w.net = 'ok'; w.open = first.createdAt;
    assert.equal(await flush(), 'skip'); assert.equal(w.server.size, 0); w.open = undefined; await flush(); assert.equal(w.server.size, 1);
  });
  it('맨몸 운동의 횟수만 고쳐도 바뀐 것으로 본다', () => {
    const d = (r: number) => strip(log({ exercises: [{ id: 'pushup', sets: 1, volume: 0, detail: [{ w: 0, r }] }] }));
    assert.equal(sameLog(d(10), d(12)), false); assert.equal(sameLog(d(10), d(10)), true);
  });
  it('센 표는 최근 40건만', () => {
    let c: Counted = {}; for (let i = 10; i < 70; i++) c = markCounted(c, `2027-01-01T00:00:${i}`, i);
    assert.equal(Object.keys(c).length, 40); assert.equal(c['2027-01-01T00:00:69'], 69);
  });
  it('실제 통계 함수: 횟수 그대로, 볼륨만 늘어난다', () => {
    const a = nextStats({ pr: {}, totalLogs: 9, totalVolume: 10000 }, log(), []);
    const b = nextStats(a, { ...more, totalVolume: 2400 - 1440 }, [], { countLog: false });
    assert.equal(b.totalLogs, 10); assert.equal(b.totalVolume, 12400);
  });
});
