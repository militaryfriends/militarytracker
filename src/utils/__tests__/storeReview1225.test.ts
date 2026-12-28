/** 12/25 스토어 심사 점검(1.1.4) — 반려될 만한 것이 다시 들어오지 않게 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (...p: string[]) => readFileSync(join(...p), 'utf8');
const app = JSON.parse(read('app.json')).expo as {
  locales: Record<string, string>;
  ios: { infoPlist: Record<string, string> };
  plugins: (string | [string, Record<string, string>])[];
};

test('권한 문구 — 네 언어 모두 있고, 카메라를 쓰는 곳을 다 적는다(5.1.1(ii))', () => {
  assert.deepEqual(Object.keys(app.locales).sort(), ['en', 'ja', 'ko', 'zh-Hans']);
  const keys = ['NSCameraUsageDescription', 'NSFaceIDUsageDescription', 'NSHealthShareUsageDescription', 'NSHealthUpdateUsageDescription'];
  for (const [l, p] of Object.entries(app.locales)) {
    const d = JSON.parse(read(p)).ios as Record<string, string>;
    for (const k of keys) assert.ok((d[k] ?? '').length > 20, `${l} ${k}`);
    if (l !== 'ko') for (const k of keys) assert.ok(!/[가-힣]/.test(d[k]), `${l} ${k}: 한글`);
  }
  const ko = JSON.parse(read(app.locales.ko)).ios as Record<string, string>;
  // 기본 문구(app.json) · 카메라 플러그인 · 한국어 파일이 같은 글
  assert.equal(app.ios.infoPlist.NSCameraUsageDescription, ko.NSCameraUsageDescription);
  const cam = app.plugins.find((x) => Array.isArray(x) && x[0] === 'expo-camera') as [string, Record<string, string>];
  assert.equal(cam[1].cameraPermission, ko.NSCameraUsageDescription);
  for (const w of ['음식', '바코드', '영양성분표', '의견']) assert.ok(ko.NSCameraUsageDescription.includes(w), w);
});

test('화면 글에 시험판 표시를 쓰지 않는다(2.2)', () => {
  const hits: string[] = [];
  let photoNote = 0;
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (n !== '__tests__') walk(p); continue; }
      if (!/\.tsx?$/.test(n)) continue;
      read(p).split('\n').forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)) return;
        // 사진만 있는 종목의 한 줄만 예외(2026-12-26 대표 "영상이 준비중입니다 띄우자") — 한 파일에 한 번, 사진이 있고 영상이 없을 때만 뜬다
        if (n === 'ExerciseMedia.tsx' && l.includes('>영상 준비 중입니다</Text>')) { photoNote += 1; return; }
        if (/시험 중|베타 (기능|버전)|영상 준비 중/.test(l)) hits.push(`${p}:${i + 1}`);
      });
    }
  };
  walk('app'); walk('src');
  assert.deepEqual(hits, []);
  assert.equal(photoNote, 1);
});

test('별점 — 먼저 의견을 묻지 않고 스토어 창만 띄운다(애플 5.6.1 · 구글 인앱 리뷰 지침)', () => {
  assert.doesNotMatch(read('src', 'components', 'SessionSummary.tsx'), /어때요\?/);
  assert.match(read('src', 'services', 'rating.ts'), /requestReview\(\)/);
});

test('구독 표 — 스토어에 없는 MAX를 가격과 함께 보이지 않는다(2.1(b))', () => {
  const s = read('app', 'subscribe.tsx');
  assert.match(s, /max\.unavailable && current !== 'max' \? \[\]/);
});

test('웹 전용 다운로드 화면은 앱 안에서 열리지 않는다(2.3.10)', () => {
  assert.match(read('app', 'app.tsx'), /Platform\.OS !== 'web'\) return <Redirect/);
});
