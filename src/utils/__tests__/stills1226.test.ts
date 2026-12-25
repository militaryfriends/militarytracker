/** 12/26 사진만 있는 종목 — 영상이 나올 자리에 사진과 "영상 준비 중입니다" */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mediaIdOf, videoIdsOf } from '../../data/mediaAlias';
import { EX } from '../../data/exercises';

const read = (...p: string[]) => readFileSync(join(...p), 'utf8');

test('사진만 올린 종목은 영상 있는 종목으로 세지 않는다 — 자동 루틴이 그 종목을 앞으로 당기지 않게', () => {
  const ids = videoIdsOf({ bench: { video: '1' }, curl21s: {}, scorpion: undefined });
  assert.deepEqual([...ids], ['bench']);
  assert.match(read('src', 'utils', 'planner.ts'), /const VIDEO_IDS = videoIdsOf\(/);
});

test('영상이 자동으로 나오는 자리는 셋 — 새로 생기면 사진만 있는 종목도 같이 챙긴다', () => {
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
  assert.deepEqual(spots.sort(), ['SessionPlayer.tsx', '[exerciseId].tsx', 'welcome.tsx']);
});

test('앱에 든 목록 — 영상도 사진도 없는 이름은 없고, 모르는 종목도 없다', () => {
  const items = JSON.parse(read('src', 'data', 'mediaManifest.json')).items as Record<string, { video?: string; poster?: string }>;
  const known = new Set(EX.map((e) => e.id));
  for (const [id, e] of Object.entries(items)) {
    assert.ok(known.has(id), id);
    assert.ok(e.video || e.poster, id);
    // 영상이 있으면 사진도 있다(영상을 받는 동안 덮는 그림)
    if (e.video) assert.ok(e.poster, id);
  }
  // 영상을 빌려 쓰는 종목은 빌린 쪽에 영상이 있어야 한다
  assert.ok(videoIdsOf(items).has(mediaIdOf('kneepushup')));
});
