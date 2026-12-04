#!/usr/bin/env node
/**
 * 분리 모델까지 넣은 합성 검증 — 3D 몸을 '사진'처럼 그려(옷 · 음영 · 배경) 앱과 같은 길(MediaPipe 분리 → 윤곽 → 풀이)로
 * 돌리고 정답과 견준다. 헤드리스 크로미움에서 돈다.
 *
 *   npx -y esbuild@0.24.0 scripts/body-fit-eval/browser-entry.ts --bundle --format=iife --outfile=.cache/fitlab.js --log-level=error
 *   node scripts/body-fit-eval/seg-loop.cjs [몸 수=12] [씨앗=1] [그림 저장 폴더]
 *
 * MediaPipe 실행 코드 · 모델은 MP_DIR(기본 .cache/mediapipe)에서 읽는다(없으면 준비 방법을 알려 준다).
 * 진짜 사람 사진이 아니다 — 이 숫자는 "분리 모델을 넣어도 길이 끊기지 않고, 쉬운 그림에서는 이만큼 맞는다"까지만 말한다.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MP = process.env.MP_DIR || path.join(ROOT, '.cache', 'mediapipe');
const N = Number(process.argv[2] ?? 12);
const SEED = Number(process.argv[3] ?? 1);
const SHOTS = process.argv[4];
for (const f of ['vision_bundle.mjs', 'wasm/vision_wasm_internal.wasm', 'selfie_multiclass_256x256.tflite', 'pose_landmarker_full.task']) {
  if (!fs.existsSync(path.join(MP, f))) {
    console.error(`${path.join(MP, f)} 가 없습니다.\n  npm pack @mediapipe/tasks-vision@1.3.0 로 받은 package/ 의 내용과\n  selfie_multiclass_256x256.tflite · pose_landmarker_full.task(segment.web.ts 의 모델 주소)를 ${MP} 에 두세요.`);
    process.exit(1);
  }
}
const lab = path.join(ROOT, '.cache', 'fitlab.js');
if (!fs.existsSync(lab)) { console.error('.cache/fitlab.js 가 없습니다 — 위 esbuild 줄을 먼저 돌리세요.'); process.exit(1); }

(async () => {
  const br = await chromium.launch();
  const page = await br.newPage();
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/**', (r) => {
    const rel = r.request().url().split('@1.3.0/')[1];
    r.fulfill({ status: 200, headers: { ...cors, 'content-type': rel.endsWith('.wasm') ? 'application/wasm' : 'text/javascript' }, body: fs.readFileSync(path.join(MP, rel)) });
  });
  await page.route('https://storage.googleapis.com/mediapipe-models/**', (r) =>
    r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/octet-stream' }, body: fs.readFileSync(path.join(MP, path.basename(r.request().url()))) }));
  await page.route('http://fitlab.test/**', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/') return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body></body>' });
    const p = u.pathname === '/fitlab.js' ? lab : path.join(ROOT, 'assets', 'avatar', path.basename(u.pathname));
    r.fulfill({ status: 200, headers: cors, body: fs.readFileSync(p) });
  });
  page.on('pageerror', (e) => console.error('PAGE', e.message));
  await page.goto('http://fitlab.test/');
  await page.addScriptTag({ url: 'http://fitlab.test/fitlab.js' });

  const out = await page.evaluate(async ({ N, SEED, wantShots, noCloth }) => {
    const L = globalThis.fitlab;
    let seed = SEED >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const uni = (a, b) => a + (b - a) * rnd();
    const blobOf = (rgba, w, h) => new Promise((ok) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
      c.toBlob(ok, 'image/jpeg', 0.9);
    });
    const dataUrl = (blob) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); });
    const rows = [], shots = [];
    // 옷: 모델의 옷(남 = 헐렁한 카고 반바지 · 여 = 몸에 붙는 운동복) / 없음(몸 그대로 — 몸에 붙는 옷을 입은 경우에 가깝다)
    for (const [sex, file, hCm, clothes] of [['male', 'avatar_m_native.glb', 175, false], ['male', 'avatar_m_native.glb', 175, true], ['female', 'avatar_f_native.glb', 162, false], ['female', 'avatar_f_native.glb', 162, true]]) {
      const buf = await (await fetch('http://fitlab.test/' + file)).arrayBuffer();
      const bare = L.buildFitMesh(sex, buf), dressed = clothes ? L.buildFitMesh(sex, buf, { withClothes: true }) : bare;
      for (let i = 0; i < N; i++) {
        const t = { f: uni(1.2, 5.4), m: uni(1.2, 4.8), belly: uni(-0.3, 0.9), lower: uni(-0.3, 0.9), pelvis: uni(-0.7, 0.7) };
        const cam = { dist: uni(1.3, 2.1), camH: uni(0.48, 0.68) };
        // 사진마다 크기 · 자리 · 사람 크기 · 벽 색이 다르다(휴대폰 세로 사진쯤)
        const shot = () => ({ w: 900, h: 1200, person: uni(520, 900), cx: uni(0.42, 0.58), cy: uni(0.47, 0.53), ...cam });
        const wall = [uni(170, 235), uni(170, 235), uni(170, 235)];
        const pos = L.posed(dressed, L.morphOf(dressed, t));
        const s1 = { ...shot(), yaw: uni(-0.09, 0.09), wall }, s2 = { ...shot(), yaw: Math.PI / 2 + uni(-0.1, 0.1), wall };
        const fb = await blobOf(L.renderPhoto(dressed, L.armsOut(dressed, pos, uni(28, 48)), s1), s1.w, s1.h);
        const sb = await blobOf(L.renderPhoto(dressed, L.armsForward(dressed, pos, uni(75, 95)), s2), s2.w, s2.h);
        const truthWaist = L.waistCm(bare, L.posed(bare, L.morphOf(bare, t)), hCm);
        // 엔진은 정답 좌표를 안다고 둔다(그림 축만 보는 시험) — 살 좌표가 지도 밖이면 끝으로
        const coord = { f: Math.min(5, t.f), m: t.m };
        const row = { sex, clothes, i, t, truthWaist };
        try {
          const t0 = performance.now();
          const a = await L.segment(fb, 'front'), b = await L.segment(sb, 'side');
          const t1 = performance.now();
          const r = L.runPhotoFit(bare, { sex, coord, bfPct: 20, heightCm: hCm, front: a.mask, side: b.mask, ...(noCloth ? {} : { clothFront: a.cloth, clothSide: b.cloth }) });
          const t2 = performance.now();
          const bx = L.maskBounds(a.mask);
          Object.assign(row, {
            ok: true, cloth: r.cloth, quality: r.quality, rms: r.rmsPct, waist: r.waistCm, free: r.free, shape: r.shape, pinned: r.pinned,
            hints: [a.hint, b.hint].filter(Boolean), noPose: !a.pose || !b.pose,
            segMs: t1 - t0, fitMs: t2 - t1, personPx: bx ? bx.y1 - bx.y0 : 0, maskH: a.mask.h,
          });
          if (wantShots && i < 2) {
            shots.push({ name: `${sex}-${clothes ? 'c' : 'b'}-${i}-front.jpg`, url: await dataUrl(await (await fetch(await L.overlay(a))).blob()) });
            shots.push({ name: `${sex}-${clothes ? 'c' : 'b'}-${i}-side.jpg`, url: await dataUrl(await (await fetch(await L.overlay(b))).blob()) });
          }
        } catch (e) {
          Object.assign(row, { ok: false, error: String(e && e.message) });
        }
        rows.push(row);
      }
    }
    return { rows, shots };
  }, { N, SEED, wantShots: !!SHOTS, noCloth: !!process.env.NO_CLOTH });
  await br.close();

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const s of out.shots) fs.writeFileSync(path.join(SHOTS, s.name), Buffer.from(s.url.split(',')[1], 'base64'));
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const p90 = (xs) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(0.9 * xs.length))];
  for (const [sex, clothes] of [['male', false], ['male', true], ['female', false], ['female', true]]) {
    const all = out.rows.filter((r) => r.sex === sex && r.clothes === clothes), ok = all.filter((r) => r.ok);
    console.log(`\n== ${sex === 'male' ? '남성' : '여성'} · ${clothes ? (sex === 'male' ? '헐렁한 반바지' : '몸에 붙는 운동복') : '옷 없음'} — ${all.length}개 중 ${ok.length}개 풀림 ==`);
    for (const r of all.filter((x) => !x.ok)) console.log(`  실패 #${r.i}: ${r.error}  (살 ${r.t.f.toFixed(1)} · 근육 ${r.t.m.toFixed(1)})`);
    if (!ok.length) continue;
    const dW = ok.map((r) => r.waist - r.truthWaist);
    const q = (k) => ok.filter((r) => r.quality === k).length;
    console.log(`  맞춤 판정: 잘 맞음 ${q('good')} · 대체로 ${q('fair')} · 안 맞음 ${q('poor')}   남은 차이 평균 ${mean(ok.map((r) => r.rms)).toFixed(2)}%`);
    console.log(`  허리: 평균 오차 ${mean(dW.map(Math.abs)).toFixed(1)}cm · 90% ${p90(dW.map(Math.abs)).toFixed(1)}cm · 치우침 ${mean(dW) >= 0 ? '+' : ''}${mean(dW).toFixed(1)}cm`);
    console.log(`  살 좌표: 평균 오차 ${mean(ok.map((r) => Math.abs(r.free.f - r.t.f))).toFixed(2)}칸 · 치우침 ${mean(ok.map((r) => r.free.f - r.t.f)).toFixed(2)}칸    근육: ${mean(ok.map((r) => Math.abs(r.free.m - r.t.m))).toFixed(2)}칸`);
    console.log(`  그림 축(묶은 풀이, 그려진 값): 배 ${mean(ok.map((r) => Math.abs(r.pinned.belly - r.t.belly))).toFixed(2)} · 하체 ${mean(ok.map((r) => Math.abs(r.pinned.lower - r.t.lower))).toFixed(2)} · 골반 ${mean(ok.map((r) => Math.abs(r.pinned.pelvis - r.t.pelvis))).toFixed(2)}`);
    console.log(`  옷 다루기: 없음 ${ok.filter((r) => r.cloth === 'none').length} · 일부 ${ok.filter((r) => r.cloth === 'partial').length} · 전부 ${ok.filter((r) => r.cloth === 'full').length}`);
    console.log(`  귀띔이 붙은 사진 묶음 ${ok.filter((r) => r.hints.length).length}개(돌아섬 · 팔 내림으로 읽음 — 여기서는 전부 잘못 읽은 것) · 자세 점 못 찾음 ${ok.filter((r) => r.noPose).length}개`);
    console.log(`  윤곽 속 사람 키 ${Math.round(mean(ok.map((r) => r.personPx)))}px / ${ok[0].maskH}px   분리 ${Math.round(mean(ok.map((r) => r.segMs)))}ms(두 장) · 풀이 ${Math.round(mean(ok.map((r) => r.fitMs)))}ms`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
