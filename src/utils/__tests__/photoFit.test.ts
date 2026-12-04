/**
 * 사진으로 내 몸 맞추기 — 풀이가 '정답을 아는 몸'을 되찾는지(합성). 실제 사진 정확도는 여기서 보지 않는다.
 * 넓은 조건표는 scripts/body-fit-eval/run.ts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFitMesh, posed } from '../photoFit/mesh';
import { checkFront, photoProfile } from '../photoFit/features';
import { fit, morphOf } from '../photoFit/solve';
import { armsOut, renderMask } from '../photoFit/raster';
import { waistCm } from '../photoFit/waist';
import { cleanMask } from '../photoFit/photoMask';
import { runPhotoFit } from '../photoFit/run';
import { clipConf, readPose, type Lm } from '../photoFit/pose';

const load = (sex: 'male' | 'female') => {
  const b = readFileSync(join(process.cwd(), 'assets', 'avatar', sex === 'male' ? 'avatar_m_native.glb' : 'avatar_f_native.glb'));
  return buildFitMesh(sex, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

for (const [sex, hCm, truth] of [
  ['male', 175, { f: 4.2, m: 2.4, belly: 0.6, lower: 0.2, pelvis: 0.3 }],
  ['female', 162, { f: 2.3, m: 3.6, belly: -0.2, lower: 0.5, pelvis: -0.4 }],
] as const) {
  test(`사진 맞추기(${sex}): 돌아선 몸 · 다른 거리에서 찍어도 살 · 근육 · 허리를 되찾는다`, () => {
    const mesh = load(sex);
    const pos = posed(mesh, morphOf(mesh, { ...truth }));
    // 정면 4° · 옆 −5° 돌아섬, 기준(1.6)보다 가까이, 카메라는 조금 높게
    const prof = photoProfile(
      renderMask(mesh, armsOut(mesh, pos, 40), 'front', { yaw: 0.07, dist: 1.35, height: 0.62 }, 360),
      renderMask(mesh, pos, 'side', { yaw: -0.09, dist: 1.35, height: 0.62 }, 360, { noArms: true }),
    );
    const got = fit(mesh, prof).params;
    assert.ok(Math.abs(got.f - truth.f) < 0.35, `살 ${got.f} ≠ ${truth.f}`);
    assert.ok(Math.abs(got.m - truth.m) < 0.8, `근육 ${got.m} ≠ ${truth.m}`);
    const w0 = waistCm(mesh, pos, hCm), w1 = waistCm(mesh, posed(mesh, morphOf(mesh, got)), hCm);
    assert.ok(Math.abs(w1 - w0) < 2, `허리 ${w1.toFixed(1)} ≠ ${w0.toFixed(1)}`);
  });
}

test('사진 맞추기: 다리가 붙은 정면 사진은 이유를 말하고 멈춘다', () => {
  const mesh = load('male');
  const pos = posed(mesh, morphOf(mesh, { f: 3, m: 3, belly: 0, lower: 0, pelvis: 0 }));
  // 옆모습을 정면 자리에 넣으면 가랑이 · 겨드랑이를 못 찾는다
  const side = renderMask(mesh, pos, 'side', { yaw: 0, dist: 1.6, height: 0.55 }, 240, { noArms: true });
  assert.throws(() => photoProfile(side, side), /정면|다리|팔/);
  assert.throws(() => checkFront(side), /다리 사이/);
});

test('사진 맞추기: 엔진 좌표는 그대로 두고 그림 축만 맞춘다 — 사진 속 배가 더 나왔으면 배 막대가 올라간다', () => {
  const mesh = load('male');
  const truth = { f: 4.2, m: 2.6, belly: 0.5, lower: 0.1, pelvis: 0.3 };
  const pos = posed(mesh, morphOf(mesh, truth));
  const cam = { yaw: 0.03, dist: 1.7, height: 0.5 };
  const front = renderMask(mesh, armsOut(mesh, pos, 35), 'front', cam, 300);
  const side = renderMask(mesh, pos, 'side', cam, 300, { noArms: true });
  // 엔진은 키 · 체중만으로 살 3.2 로 계산한 몸(체지방 약 19%)
  const r = runPhotoFit(mesh, { sex: 'male', coord: { f: 3.2, m: 2.8 }, bfPct: 19, heightCm: 175, front, side, stored: { shoulder: 0.4 } });
  assert.notEqual(r.quality, 'poor');
  assert.ok(r.shape.belly >= 0.6, `배 ${r.shape.belly}`);
  assert.ok(r.fatGap > 0.5, `사진 쪽이 살이 더 많다 ${r.fatGap}`);
  assert.equal(r.shape.shoulder, 0.4);
  assert.equal(r.shape.musBias, 0);
  assert.ok(Math.abs(r.waistCm - waistCm(mesh, pos, 175)) < 2.5, `허리 ${r.waistCm}`);
  // 막대 범위 · 0.05 칸
  for (const v of Object.values(r.shape)) assert.ok(Math.abs(v * 20 - Math.round(v * 20)) < 1e-9 && v >= -0.8 && v <= 1);
  // 정면 사진을 옆 자리에 넣으면 멈춘다
  assert.throws(() => runPhotoFit(mesh, { sex: 'male', coord: { f: 3, m: 3 }, bfPct: 17, heightCm: 175, front, side: front }), /옆 사진/);
});

test('마스크 다듬기: 가장 큰 덩어리만 남기고 작은 구멍만 메운다', () => {
  const w = 40, h = 40, c = new Float32Array(w * h);
  const box = (x0: number, y0: number, x1: number, y1: number, v: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) c[y * w + x] = v; };
  box(10, 5, 30, 35, 1);      // 몸
  box(34, 2, 38, 6, 0.9);     // 떨어진 얼룩
  box(18, 10, 19, 11, 0);     // 한 칸 구멍
  box(14, 20, 26, 30, 0);     // 큰 틈(다리 사이 같은) — 남긴다
  c[20 * w + 9] = 0.3;        // 경계의 부드러운 값
  const m = cleanMask(c, w, h);
  assert.equal(m.a[4 * w + 36], 0);
  assert.equal(m.a[10 * w + 18], 1);
  assert.equal(m.a[25 * w + 20], 0);
  assert.ok(Math.abs(m.a[20 * w + 9] - 0.3) < 1e-6);
});

/** 자세 점 33개 — 키 760px 사람(머리 끝 220, 발끝 980). 필요한 점만 채운다 */
function person(o: { shHalf: number; wristY: number; noseV?: number }): Lm[] {
  const lm: Lm[] = Array.from({ length: 33 }, () => ({ x: 450, y: 600, v: 0 }));
  const put = (i: number, x: number, y: number, v = 0.98) => { lm[i] = { x, y, v }; };
  put(0, 450, 290, o.noseV ?? 1);
  put(11, 450 - o.shHalf, 370); put(12, 450 + o.shHalf, 370);
  put(15, 450 - o.shHalf - 20, o.wristY); put(16, 450 + o.shHalf + 20, o.wristY);
  put(23, 420, 575); put(24, 480, 575);
  put(27, 420, 910); put(28, 480, 910); put(29, 418, 930); put(30, 482, 930); put(31, 410, 965); put(32, 490, 965);
  return lm;
}

test('자세 점: 머리 · 발이 안 보이면 멈추고, 돌아선 몸 · 내린 팔은 귀띔만 한다', () => {
  const front = person({ shHalf: 66, wristY: 480 }), side = person({ shHalf: 20, wristY: 340 });
  assert.deepEqual([readPose('front', front)?.error, readPose('front', front)?.hint], [undefined, undefined]);
  assert.deepEqual([readPose('side', side)?.error, readPose('side', side)?.hint], [undefined, undefined]);
  assert.deepEqual([readPose('side', front)?.error, readPose('side', front)?.hint], [undefined, 'turned']);
  assert.deepEqual([readPose('front', side)?.error, readPose('front', side)?.hint], [undefined, 'turned']);
  assert.equal(readPose('side', person({ shHalf: 20, wristY: 580 }))?.hint, 'armsDown');
  assert.match(readPose('front', person({ shHalf: 66, wristY: 480, noseV: 0.1 }))?.error ?? '', /머리부터 발끝까지/);
  assert.equal(readPose('front', []), null);
});

test('자세 점: 발끝 아래 · 몸 바깥의 얼룩을 지운다(머리 위는 그대로)', () => {
  const r = readPose('front', person({ shHalf: 66, wristY: 480 }))!;
  // 발끝 965 + 키(750)의 4.5% ≈ 999
  assert.ok(r.clip.bottom > 985 && r.clip.bottom < 1010, String(r.clip.bottom));
  const w = 90, h = 120, conf = new Float32Array(w * h).fill(1);
  clipConf(conf, w, h, { left: r.clip.left / 10, right: r.clip.right / 10, bottom: r.clip.bottom / 10 });
  assert.equal(conf[0 * w + 45], 1);      // 머리 위
  assert.equal(conf[110 * w + 45], 0);    // 발밑
  assert.equal(conf[60 * w + 2], 0);      // 몸 바깥
  assert.equal(conf[60 * w + 45], 1);
});

test('사진 맞추기: 옷이 덮은 곳을 알면 헐렁한 반바지에 덜 속는다', () => {
  const mesh = load('male');
  const truth = { f: 3, m: 3, belly: 0.1, lower: 0, pelvis: 0 };
  const pos = posed(mesh, morphOf(mesh, truth));
  const cam = { yaw: 0, dist: 1.6, height: 0.55 };
  const front = renderMask(mesh, armsOut(mesh, pos, 35), 'front', cam, 300);
  const side = renderMask(mesh, pos, 'side', cam, 300, { noArms: true });
  // 반바지: 키의 28~58% 높이를 좌우 · 앞뒤로 부풀리고(가운데 틈은 그대로) 그 범위를 '옷'으로 표시
  const baggy = (m: typeof front) => {
    const a = new Float32Array(m.a), c = new Float32Array(m.a.length);
    let top = -1, bot = -1;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 0.5) { if (top < 0) top = y; bot = y; }
    const H = bot - top, pad = Math.round(0.018 * H);
    for (let y = Math.round(bot - 0.58 * H); y <= Math.round(bot - 0.28 * H); y++) {
      let x0 = -1, x1 = -1;
      for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] >= 0.5) { if (x0 < 0) x0 = x; x1 = x; }
      if (x0 < 0) continue;
      for (let x = x0 - pad; x <= x1 + pad; x++) {
        if (x < x0 || x > x1) a[y * m.w + x] = 1;
        if (a[y * m.w + x] >= 0.5) c[y * m.w + x] = 1;
      }
    }
    return { mask: { w: m.w, h: m.h, a }, cloth: { w: m.w, h: m.h, a: c } };
  };
  const bf = baggy(front), bs = baggy(side);
  const base = { sex: 'male' as const, coord: { f: 3, m: 3 }, bfPct: 17, heightCm: 175, front: bf.mask, side: bs.mask };
  const w0 = waistCm(mesh, pos, 175);
  const blind = runPhotoFit(mesh, base), aware = runPhotoFit(mesh, { ...base, clothFront: bf.cloth, clothSide: bs.cloth });
  assert.equal(blind.cloth, 'none');
  assert.equal(aware.cloth, 'partial');
  assert.ok(blind.waistCm - w0 > 3, `옷을 모르면 크게 읽는다 ${(blind.waistCm - w0).toFixed(1)}`);
  assert.ok(Math.abs(aware.waistCm - w0) < 2.5, `옷을 알면 ${(aware.waistCm - w0).toFixed(1)}`);
});

test('웹뷰가 보낸 결과는 모양 · 범위가 맞을 때만 받는다', async () => {
  const { parsePhotoFitMessage } = await import('../../components/body/photoFitHost');
  assert.deepEqual(parsePhotoFitMessage('{"type":"back"}'), { type: 'back' });
  assert.deepEqual(parsePhotoFitMessage('{"type":"recalc","waistCm":74.4}'), { type: 'recalc', waistCm: 74 });
  assert.deepEqual(
    parsePhotoFitMessage('{"type":"save","shape":{"belly":0,"lower":0.3,"musBias":0,"shoulder":0.4,"pelvis":0.35}}'),
    { type: 'save', shape: { belly: 0, lower: 0.3, musBias: 0, shoulder: 0.4, pelvis: 0.35 } },
  );
  for (const bad of ['', 'x', '{"type":"save"}', '{"type":"save","shape":{"belly":9,"lower":0,"musBias":0,"shoulder":0,"pelvis":0}}',
    '{"type":"save","shape":{"belly":"1","lower":0,"musBias":0,"shoulder":0,"pelvis":0}}', '{"type":"recalc","waistCm":900}', '{"type":"sub"}']) {
    assert.equal(parsePhotoFitMessage(bad), null, bad);
  }
});
