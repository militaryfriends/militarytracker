// 화면 둘러보기의 2D 코치(12/25 대표 "응 ㄱㄱ 넣어보자") — 어느 단계에 · 어디에 서는지, 한 번 움직이고 멈추는지, 그림이 가벼운지.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { BUBBLE_GAP, TOUR, placeBubble, scrollFor, type Area, type Box } from '../tour';
import { COACH_ART, COACH_END, COACH_PAD, coachAt, coachBox, coachStand, type CoachPose } from '../tourCoach';

const read = (p: string) => readFileSync(p, 'utf8');
const POSES: readonly CoachPose[] = ['finger', 'nod', 'thumb'];
const H = { finger: 84, nod: 84, thumb: 130 } as const;
const near = (a: number, b: number, why?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b} ${why ?? ''}`);

test('세 단계에만 나온다: 첫인사 · 코치 소개 · 마지막', () => {
  assert.deepEqual(TOUR.map((s) => s.views.map((v) => v.coach ?? '-').join(' ')), ['finger', '- -', 'nod -', '- -', '- -', '- -', 'thumb thumb thumb']);
  // 구독해야 쓸 수 있다는 글에는 나오지 않는다 — 사라고 조르는 것처럼 보인다
  assert.equal(TOUR.flatMap((s) => s.views).find((v) => v.mark === 'coach-lock')?.coach, undefined);
});

test('설 자리: 밝힌 곳이 위에 있으면 안 나오고, 자리가 모자라면 작게, 더 모자라면 안 나온다', () => {
  const under: Box = { x: 16, y: 500, w: 300, h: 80 };
  assert.deepEqual(coachStand('finger', { top: 400, hole: under }, 32), { pose: 'finger', h: 84 });
  assert.deepEqual(coachStand('nod', { top: 400, hole: null }, 32), { pose: 'nod', h: 84 });
  assert.deepEqual(coachStand('thumb', { top: 162, hole: under }, 32), { pose: 'thumb', h: 130 });
  // 엄지까지 안 들어가면 머리와 어깨만
  assert.deepEqual(coachStand('thumb', { top: 161, hole: under }, 32), { pose: 'nod', h: 84 });
  assert.deepEqual(coachStand('thumb', { top: 116, hole: under }, 32), { pose: 'nod', h: 84 });
  for (const p of POSES) {
    assert.equal(coachStand(p, { top: 115, hole: under }, 32), null);
    assert.equal(coachStand(p, { top: 400, hole: { ...under, y: 200 } }, 32), null, '밝힌 곳을 가린다');
  }
  assert.equal(coachStand(undefined, { top: 400, hole: null }, 32), null);
});

test('어떤 폰 · 글자 크기에서도: 말풍선과 밝힌 곳을 덮지 않고, 위 안전 영역과 화면 옆을 넘지 않는다', () => {
  let n = 0;
  for (const W of [320, 344, 360, 390, 430, 673, 841]) for (const bottom of [520, 700, 860]) for (const top of [8, 67]) for (const bubble of [140, 180, 260]) {
    const area: Area = { top, page: top, bottom };
    const bw = Math.min(W - 28, 452);
    const right = (W + bw) / 2;
    for (const h of [60, 160, 420]) for (const y of [top, 180, 320, bottom + BUBBLE_GAP]) for (const keep of ['start', 'end'] as const) {
      const box: Box = { x: 16, y, w: W - 32, h };
      const put = placeBubble({ ...box, y: y - scrollFor(box, bubble, area, { keep, fixed: y > bottom }) }, bubble, area, keep);
      for (const p of POSES) {
        const st = coachStand(p, put, top);
        if (!st) continue;
        n += 1;
        const c = coachBox(st.h, right, put.top);
        const why = JSON.stringify({ W, bottom, top, bubble, h, y, keep, p, st, c, put });
        near(c.y + c.h, put.top, why);
        assert.ok(c.y + COACH_PAD >= top, why);
        assert.ok(c.x >= 0 && c.x + c.w <= W, why);
        assert.ok(!put.hole || put.hole.y >= put.top, why);
      }
    }
  }
  assert.ok(n > 500, `${n}`);
});

test('움직임: 안 보이는 데서 올라와 한 번 움직이고, 끝난 뒤에는 그대로 있다', () => {
  for (const p of POSES) {
    const h = H[p];
    const start = coachAt(p, h, 0);
    near(start.vis, 0);
    assert.equal(start.eye, 'open');
    const end = coachAt(p, h, COACH_END);
    assert.deepEqual(coachAt(p, h, COACH_END + 5000), end, p);
    near(end.vis, h, p);
    near(end.hand, 0, p);
    assert.equal(end.eye, 'happy');
    let peak = 0;
    for (let t = 0; t <= COACH_END; t += 10) {
      const c = coachAt(p, h, t);
      // 튀어 올랐다 내려오지 않는다 — 다 섰을 때보다 높이 가지 않는다
      assert.ok(c.vis >= 0 && c.vis <= h + 1e-6, `${p} ${t} ${c.vis}`);
      if (p !== 'nod') { assert.ok(c.vis >= peak - 1e-6, `${p} ${t}`); peak = c.vis; }
      assert.ok(c.tilt >= 0 && c.tilt <= 2.2 && (p === 'finger' || c.tilt === 0));
    }
  }
  // 손은 올라오기 전에 말풍선 윗변 아래에 다 숨어 있다
  assert.ok(COACH_ART.hand.y + coachAt('finger', H.finger, 0).hand >= COACH_ART.body.y + H.finger);
});

test('그림: 여섯 장, 합쳐서 60KB 아래, 자리의 네 배 크기', () => {
  const dir = 'assets/tour';
  const files = readdirSync(dir).sort();
  assert.deepEqual(files, ['coach_body.png', 'coach_eye_blink.png', 'coach_eye_happy.png', 'coach_eye_open.png', 'coach_hand.png', 'coach_hand_back.png']);
  assert.ok(files.reduce((sum, f) => sum + statSync(`${dir}/${f}`).size, 0) < 60_000);
  const size = (f: string) => { const b = readFileSync(`${dir}/${f}`); return { w: b.readUInt32BE(16) / 4, h: b.readUInt32BE(20) / 4 }; };
  const is = (f: string, { w, h }: { w: number; h: number }) => assert.deepEqual(size(f), { w, h }, f);
  is('coach_body.png', COACH_ART.body);
  for (const f of ['coach_hand.png', 'coach_hand_back.png']) is(f, COACH_ART.hand);
  for (const f of ['coach_eye_open.png', 'coach_eye_blink.png', 'coach_eye_happy.png']) is(f, COACH_ART.eyes);
});

test('장식이다: 손가락을 막지 않고 화면 읽어 주기에 숨기며, 말풍선보다 먼저 그려 덮지 않는다', () => {
  const src = read('src/components/TourCoach.tsx');
  assert.match(src, /<View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden/);
  // 그림마다 다 왔는지 센다 — 눈 없는 얼굴이 먼저 나오지 않게
  assert.equal((src.match(/<(?:Animated\.)?Image /g) ?? []).length, (src.match(/onLoad=\{/g) ?? []).length - 1);
  assert.equal((src.match(/<(?:Animated\.)?Image /g) ?? []).length, (src.match(/fadeDuration=\{0\}/g) ?? []).length);
  for (const [, p] of src.matchAll(/require\('\.\.\/\.\.\/([^']+)'\)/g)) assert.ok(existsSync(p), p);
  const tour = read('src/components/AppTour.tsx');
  assert.ok(tour.indexOf('<TourCoach ') > 0 && tour.indexOf('<TourCoach ') < tour.indexOf('style={[s.bubble,'));
  // 결제 화면에서는 쓰지 않는다
  assert.doesNotMatch(read('app/subscribe.tsx'), /TourCoach/);
});
