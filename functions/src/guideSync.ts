/**
 * 오늘의 팁 자동 연동 — 10분마다 인스타를 읽어 앱이 볼 목록을 저장한다(2026-12-24 대표 "내가 업로드하면 바로 바로").
 *
 * 인스타에는 '내가 새 게시물을 올렸다'는 알림(웹훅)이 없어서 주기적으로 읽는다. 규칙(무엇을 싣는지 · 글을 어떻게 뽑는지)은 guideFeed.ts.
 *
 * 저장하는 곳: Cloud Storage `military-tracker-96bdd` 의 exercise/guide/ — feed.json(목록) · {릴스 코드}.jpg(표지).
 *  · storage.rules 가 exercise/ 아래를 이미 공개 읽기로 열어 두어 규칙을 바꾸지 않는다. 앱은 함수를 부르지 않고 파일만 읽는다.
 *  · 목록이 없으면(404) 앱은 묶인 10편만 보인다. 끄는 법: ON 을 false 로 되돌려 배포(guideSync 삭제에 예) → feed.json 지우기.
 *
 * 토큰: 비밀값 IG_GRAPH_TOKEN 하나. 대표가 메타에서 '만료 없음'으로 만들어 직접 넣는다(firebase functions:secrets:set).
 *  만료가 없으니 갱신 코드도 없다. 비밀번호 · 권한이 바뀌어 토큰이 죽으면 serverConfig/guideSync 에 남고, 앱 목록은 마지막 상태로 남는다.
 *
 * 한 편만 빼거나 넣기: 그 문서에 skip(빼기) · add(넣기) 칸(글자 배열)을 만들어 릴스 코드를 적는다 — 배포 없이 다음 번에 바뀐다.
 *  add 는 연동 전에 올린 편이나 저절로 빠진 편을 싣고 싶을 때. 저절로 빠진 편과 까닭은 left 에 남는다.
 *
 * 켜는 순서: ① 비밀값 넣기 → ② 아래 ON 을 true 로 → ③ 함수 배포.
 *  순서가 바뀌면 안 된다: 없는 비밀값을 선언한 채 배포하면 이 함수만이 아니라 함수 배포 전체가 멈춘다. 그래서 꺼져 있을 때는 선언하지 않는다.
 */
import { createHash } from 'node:crypto';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { getStorage } from 'firebase-admin/storage';
import { db } from './entitlement';
import { coverPath, FEED_PATH, IgError, readMedia, redact, runSync, type Feed, type SyncIo } from './guideFeed';

const ON: boolean = true;

const BUCKET = 'military-tracker-96bdd';
/** 마지막 실행 기록 + 손으로 적는 skip · add — 규칙상 관리자만 읽는다 */
const STATUS = 'serverConfig/guideSync';
/** 죽은 토큰으로는 이 간격으로만 다시 불러 본다(메타 문서: 토큰이 안 되면 되풀이해 부르지 말 것) */
const DEAD_RETRY_MS = 6 * 3600_000;
/** 메타가 앱을 막았을 때 — 제한을 풀면 같은 토큰으로 다시 되므로 한 시간에 한 번은 물어본다 */
const BLOCKED_RETRY_MS = 3600_000;
const COVER_MAX = 5 * 1024 * 1024;

const isMissing = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === 404;
const codes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

function ioFor(token: string): SyncIo {
  const bucket = getStorage().bucket(BUCKET);
  return {
    media: () => readMedia(token),
    now: () => new Date(),
    async readFeed() {
      try {
        const [buf] = await bucket.file(FEED_PATH).download();
        return JSON.parse(buf.toString('utf8')) as Feed;
      } catch (e) {
        if (isMissing(e)) return null;
        throw e;
      }
    },
    async writeFeed(feed) {
      await bucket.file(FEED_PATH).save(JSON.stringify(feed), {
        resumable: false,
        contentType: 'application/json; charset=utf-8',
        metadata: { cacheControl: 'public, max-age=60' },
      });
    },
    async saveCover(code, url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const type = res.headers.get('content-type') ?? '';
      const body = Buffer.from(await res.arrayBuffer());
      if (!res.ok || !type.startsWith('image/') || !body.length || body.length > COVER_MAX) {
        logger.warn('guideSync 표지', { code, status: res.status, type, bytes: body.length });
        throw new Error('표지를 받지 못했다');
      }
      await bucket.file(coverPath(code)).save(body, {
        resumable: false,
        contentType: type,
        metadata: { cacheControl: 'public, max-age=31536000, immutable' },
      });
    },
    async dropCover(code) {
      await bucket.file(coverPath(code)).delete({ ignoreNotFound: true });
    },
  };
}

async function tick(token: string): Promise<void> {
  const status = db.doc(STATUS);
  // 토큰이 바뀌었는지만 알면 된다 — 값이 아니라 지문을 남긴다
  const key = createHash('sha256').update(token).digest('hex').slice(0, 12);
  const last = (await status.get()).data() as { deadKey?: string; blocked?: boolean; failedAt?: string; skip?: unknown; add?: unknown } | undefined;
  const pause = last?.blocked ? BLOCKED_RETRY_MS : DEAD_RETRY_MS;
  if (last?.deadKey === key && Date.now() - Date.parse(last.failedAt ?? '') < pause) return;

  const at = new Date().toISOString();
  try {
    const r = await runSync(ioFor(token), codes(last?.skip), codes(last?.add));
    await status.set({ ok: true, okAt: at, posts: r.posts, guides: r.guides, waiting: r.waiting, left: r.left, error: null, code: null, deadKey: null, blocked: false }, { merge: true });
    if (r.changed || r.waiting.length) logger.info('guideSync', { ...r });
  } catch (e) {
    const error = redact(e instanceof Error ? e.message : String(e), token).slice(0, 300);
    const code = e instanceof IgError ? e.code : 0;
    const dead = e instanceof IgError && e.tokenDead;
    const blocked = e instanceof IgError && e.appBlocked;
    logger.error(
      dead ? 'guideSync 토큰이 죽었다 — 새 토큰이 필요하다'
        : blocked ? 'guideSync 메타가 앱을 막았다 — 메타 개발자 화면에서 제한을 풀어야 한다' : 'guideSync 실패',
      { error, code },
    );
    await status.set({ ok: false, failedAt: at, error, code, deadKey: dead || blocked ? key : null, blocked }, { merge: true });
  }
}

const IG_GRAPH_TOKEN = ON ? defineSecret('IG_GRAPH_TOKEN') : null;

export const guideSync = IG_GRAPH_TOKEN
  ? onSchedule(
    {
      schedule: 'every 10 minutes', timeZone: 'Asia/Seoul', region: 'asia-northeast3',
      memory: '256MiB', timeoutSeconds: 180, retryCount: 0, maxInstances: 1, secrets: [IG_GRAPH_TOKEN],
    },
    () => tick(IG_GRAPH_TOKEN.value().trim()),
  )
  : undefined;
