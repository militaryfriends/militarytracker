// 화면 둘러보기의 2D 코치(12/25 대표 "응 ㄱㄱ 넣어보자") — 어느 단계에 · 어디에 서는지, 한 번 움직이고 멈추는지, 그림이 가벼운지.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { BUBBLE_GAP, TOUR, placeBubble, scrollFor, type Area, type Box } from '../tour';
import { BUST, COACH_ART, COACH_END, COACH_PAD, THUMB, coachAt, coachBox, coachStand, type CoachPose } from '../tourCoach';

const read = (p: string) => readFileSync(p, 'utf8');
const POSES: readonly CoachPose[] = ['finger', 'nod', 'thumb'];
const H = { finger: 84, nod: 84, thumb: 130 } as const;
const near = (a: number, b: number, why?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b} ${why ?? ''}`);

test('세 단계에만 나온다: 첫인사 · 코치 소개 · 마지막', () => {
  assert.deepEqual(TOUR.map((s) => s.views.map((v) => v.coach ?? '-').join(' ')), ['finger', '- -', 'nod -', '- - -', '- -', '- -', 'thumb thumb thumb']);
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
      for (const p of POSES) {
        const put = placeBubble({ ...box, y: y - scrollFor(box, bubble, area, { keep, coach: p, fixed: y > bottom }) }, bubble, area, { keep, coach: p });
        assert.ok(put.top >= top && put.top + bubble <= Math.max(bottom, y - BUBBLE_GAP) + 0.5, '말풍선이 화면 밖');
        assert.ok(!put.hole || put.hole.y + put.hole.h <= put.top || put.top + bubble <= put.hole.y, '말풍선이 밝힌 곳을 덮는다');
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

// 폰 [이름, 폭, 높이, 위 안전 영역, 아래 안전 영역] · 카드 [언어, 화면 맨 위에서의 자리, 높이, '시작' 버튼 아래 끝] — 12/25 실제 화면에서 잰 값(안전 영역 0일 때)
const PHONES = [['갤럭시 S', 360, 780, 30, 24], ['갤럭시 S 버튼 세 개', 360, 780, 30, 48], ['아이폰', 390, 844, 47, 34], ['아이폰 프로', 393, 852, 59, 34], ['아이폰 프로 MAX', 430, 932, 59, 34],
  ['갤럭시 A · 울트라', 412, 915, 36, 24], ['아이폰 SE', 375, 667, 20, 0], ['작은 안드로이드', 360, 640, 24, 0], ['폴드 겉 화면', 344, 882, 36, 24], ['웹', 360, 780, 0, 0]] as const;
const CARDS = { 360: [['ko', 342, 384, 128], ['en', 336, 392, 131], ['ja', 351, 455, 159], ['zh', 336, 376, 123]], 390: [['ko', 342, 367, 120], ['en', 336, 392, 131], ['ja', 351, 388, 126], ['zh', 336, 360, 115]] } as const;

test("마지막 장: 요즘 폰 어디서나 '시작' 버튼이 밝혀지고 코치가 그 위에 선다", () => {
  for (const [phone, W, H, up, down] of PHONES) for (const [lang, y0, h, start] of CARDS[W < 380 ? 360 : 390]) for (const bubble of [148, 170]) {
    const area: Area = { top: up + 8, page: up + 8, bottom: H - Math.max(down, 12) - 62 - BUBBLE_GAP };
    const v = TOUR[6].views[0];
    const box: Box = { x: 16, y: y0 + up, w: W - 32, h };
    const d = scrollFor(box, bubble, area, v);
    const put = placeBubble({ ...box, y: box.y - d }, bubble, area, v);
    const why = JSON.stringify({ phone, lang, bubble, d, put, area });
    assert.ok(d >= 0 && Number.isInteger(d), why);
    assert.ok(coachStand(v.coach, put, area.top), `코치 없음 ${why}`);
    // 제목부터 '시작' 버튼까지 다 밝다
    assert.ok(put.hole && Math.abs(put.hole.y - (box.y - d)) < 1 && put.hole.h >= start + 24, why);
  }
});

test('마지막 장: 엄지까지 세우느라 카드를 자르는 건 아래 여백까지만, 더 잘리면 머리와 어깨만', () => {
  const area: Area = { top: 8, page: 8, bottom: 694 };
  const at = (h: number, y = 342) => {
    const box: Box = { x: 16, y, w: 328, h };
    const d = scrollFor(box, 169, area, { coach: 'thumb' });
    const put = placeBubble({ ...box, y: y - d }, 169, area, { coach: 'thumb' });
    return { d, put, st: coachStand('thumb', put, area.top) };
  };
  const yThumb = area.top + THUMB + 169 + BUBBLE_GAP;
  assert.deepEqual(at(694 - yThumb + 16).st, { pose: 'thumb', h: THUMB });
  assert.deepEqual(at(694 - yThumb + 17).st, { pose: 'nod', h: BUST });
  // 다 보일 수 있으면 다 보일 만큼만 민다
  assert.equal(at(392).put.hole?.h, 392);
  assert.equal(at(200).d, 0);
  // 화면 맨 위 가까이 있어 말풍선 · 코치가 위에 못 들어가면 예전처럼 아래에 — 코치는 없다
  const near = at(300, 120);
  assert.equal(near.st, null);
  assert.ok(near.put.top > (near.put.hole?.y ?? 0));
  // 코치가 없는 단계는 예전 그대로 아래가 먼저
  const plain = placeBubble({ x: 16, y: 300, w: 328, h: 100 }, 169, area);
  assert.equal(plain.top, 412);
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
  // 결제 화면에서는 무료 자격이 확인된 대기자 · 초대 코드 상자의 머리에만 쓴다(12/29 대표). 일반 결제 버튼 옆에는 세우지 않는다
  const pay = read('app/subscribe.tsx');
  assert.equal((pay.match(/<TourCoach /g) ?? []).length, 1);
  assert.equal((pay.match(/<CoachHead /g) ?? []).length, 1);
  assert.match(pay, /\{wl \? \([\s\S]{0,500}<CoachHead /);
});
