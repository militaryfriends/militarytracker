#!/usr/bin/env node
/**
 * 영상이 아직 없는 종목의 사진만 버킷에 올린다(2026-12-26) — 앱은 그 사진과 "영상 준비 중입니다"를 보여 준다.
 *
 *   node scripts/upload-stills.mjs <폴더>         무엇이 올라갈지 표만 보여 준다(열쇠 파일도 읽지 않는다)
 *   node scripts/upload-stills.mjs <폴더> --go    실제로 올린다
 *
 * 올리면 그 종목이 앱의 종목 목록에 생긴다 — 앱이 켤 때 버킷의 목록을 읽는다(exercises.ts STILLS · mediaStore.ts useExerciseList).
 * 이 코드가 없는 옛 버전에서는 아무것도 안 바뀐다(그 종목이 목록에 없다).
 *
 * 폴더의 <종목 id>.jpg(512x512 JPEG) → exercise/poster/<id>.jpg, 목록에는 { poster } 만 넣는다.
 *  · 영상이 이미 있는 종목이 섞여 있으면 하나도 올리지 않고 멈춘다 — 영상의 첫 장면 사진을 덮지 않게.
 *  · 나중에 그 종목의 영상을 upload-videos.mjs 로 올리면 영상과 그 첫 장면 사진으로 바뀐다.
 *  · 끝나면 src/data/mediaManifest.json 을 버킷과 같은 내용으로 쓴다 — 커밋할 것.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join, resolve } from 'node:path';
import { r2Client, loadR2Keys, contentVersion, R2_BUCKET } from './lib/r2.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GO = process.argv.includes('--go');
const dirArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
/** 멈춤 — process.exit 를 쓰지 않는다: 윈도우 노드가 fetch 뒤에 바로 끝내면 종료값이 127 로 깨진다 */
class Stop extends Error {}
const stop = (msg) => { throw new Stop(msg); };
process.on('uncaughtException', (e) => { console.error(e instanceof Stop ? `\n${e.message}\n` : e); process.exitCode = 1; });

if (!dirArg) stop('사용법: node scripts/upload-stills.mjs <폴더> [--go]');
const dir = resolve(dirArg);
if (!existsSync(dir)) stop(`폴더가 없습니다: ${dir}`);

const exSrc = readFileSync(join(root, 'src/data/exercises.ts'), 'utf8');
const all = [...exSrc.matchAll(/\{\s*id:\s*'([^']+)'\s*,\s*n:\s*'([^']+)'\s*,\s*part:\s*'([^']+)'/g)].map(([, id, n]) => ({ id, n }));
const nameOf = new Map(all.map((e) => [e.id, e.n]));

/** JPEG 의 가로 · 세로 — 크기 칸(SOF)만 읽는다 */
function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

const files = readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort();
if (!files.length) stop(`사진(.jpg)이 없습니다: ${dir}`);
const bad = [];
const plan = files.map((f) => {
  const id = basename(f).replace(/\.jpe?g$/i, '');
  const buf = readFileSync(join(dir, f));
  const size = jpegSize(buf);
  if (!nameOf.has(id)) bad.push(`${f}: 앱에 없는 종목 id`);
  if (!size || size[0] !== 512 || size[1] !== 512) bad.push(`${f}: 512x512 JPEG 가 아님(${size ? size.join('x') : '읽지 못함'})`);
  return { id, f, buf };
});

const MANIFEST = 'exercise/manifest.json';
const base = readFileSync(join(root, 'src/data/media.ts'), 'utf8').match(/export const MEDIA_BASE = '(https:\/\/[^']+)'/)?.[1];
if (!base) stop('src/data/media.ts 에서 버킷의 공개 주소(MEDIA_BASE)를 찾지 못했습니다');
const r2 = GO ? r2Client(loadR2Keys(root)) : null;
const cur = GO
  ? JSON.parse((await r2.get(MANIFEST)).toString('utf8'))
  : await fetch(`${base}/${MANIFEST}`, { cache: 'no-store', headers: { connection: 'close' } }).then((r) => (r.ok ? r.json() : stop(`버킷의 목록을 읽지 못함: ${r.status}`)));
if (!cur?.items || !Object.keys(cur.items).length) stop('버킷의 목록이 비어 있습니다 — 덮어쓰지 않고 멈춥니다');
for (const p of plan) if (cur.items[p.id]?.video) bad.push(`${p.f}: 이미 영상이 있는 종목(${nameOf.get(p.id)})`);

console.log(`\n사진 ${plan.length}장 → R2 ${R2_BUCKET} · 지금 목록 ${Object.keys(cur.items).length}개\n`);
for (const p of plan) {
  const same = cur.items[p.id]?.poster === contentVersion(p.buf);
  console.log(`  ${p.id.padEnd(18)} ${(nameOf.get(p.id) ?? '?').padEnd(14)} ${String(Math.round(p.buf.length / 102.4) / 10).padStart(5)}KB  ${same ? '이미 같은 사진' : cur.items[p.id]?.poster ? '사진 바꿈' : '새로 올림'}`);
}
if (bad.length) stop(`올리지 않았습니다:\n  ${bad.join('\n  ')}`);
if (!GO) {
  console.log('\n표만 보여 줬습니다. 실제로 올리려면 --go\n');
} else {
  const items = { ...cur.items };
  for (const p of plan) {
    await r2.put(`exercise/poster/${p.id}.jpg`, p.buf, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' });
    items[p.id] = { poster: contentVersion(p.buf) };
    console.log(`  ✓ ${p.id}`);
  }
  const rank = new Map(all.map((e, i) => [e.id, i]));
  const next = {
    ...cur,
    updatedAt: new Date().toISOString(),
    items: Object.fromEntries(Object.entries(items).sort(([a], [b]) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9))),
  };
  const json = JSON.stringify(next, null, 2) + '\n';
  await r2.put(MANIFEST, Buffer.from(json), { contentType: 'application/json', cacheControl: 'no-cache, max-age=0' });
  writeFileSync(join(root, 'src/data/mediaManifest.json'), json);
  console.log(`\n완료: 사진 ${plan.length}장 · 목록 ${Object.keys(next.items).length}개 · src/data/mediaManifest.json 갱신됨 — 커밋할 것\n`);
}
