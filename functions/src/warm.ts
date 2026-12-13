/**
 * 서버 깨워 두기(2026-12-13) — 대표 요청 '돈 들어도 지연 없게'.
 *
 * 함수는 한동안 요청이 없으면 꺼지고, 꺼진 뒤 첫 요청은 다시 켜느라 약 1.5~2초 늦다(12/13 실측:
 * subStatus 1.74초 → 켜진 뒤 0.2초, aiCoach 2.1초 → 0.3초).
 * 상시 대기(minInstances 1)는 함수마다 월 약 1.5만원(서울 · 1 vCPU)이라, 5분마다 가볍게 한 번 두드려
 * 켜진 상태를 유지하는 쪽을 택했다 — 비용은 사실상 0(호출 무료 구간 안). 두드림은 로그인 없는 요청이라
 * 함수가 바로 401 로 끝낸다(데이터를 읽거나 쓰지 않는다).
 * 꺼지는 시간이 보장되지는 않아 가끔 한 번은 느릴 수 있다 — 그게 문제가 되면 해당 함수만 minInstances 1 로.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as logger from 'firebase-functions/logger';

/** 사람이 기다리는 콜러블만 — 앱 켤 때 확인 · 결제 직후 확인 · 코치 · 플랜 · 식단 · 프로젝트 시작 */
const WARM = ['subStatus', 'subApplyReceipt', 'aiCoach', 'aiPlan', 'aiDiet', 'bodyProjectStart'];

export const warmCallables = onSchedule(
  // 256MiB: 함수 전체 묶음을 읽어 128MiB 는 시작하다 넘친다(12/13 배포 실패)
  { schedule: 'every 5 minutes', timeZone: 'Asia/Seoul', region: 'asia-northeast3', memory: '256MiB', timeoutSeconds: 30, retryCount: 0 },
  async () => {
    const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || 'military-tracker-96bdd';
    const base = `https://asia-northeast3-${project}.cloudfunctions.net`;
    const res = await Promise.all(
      WARM.map(async (name) => {
        const t0 = Date.now();
        try {
          const r = await fetch(`${base}/${name}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{"data":{}}',
            signal: AbortSignal.timeout(20000),
          });
          return `${name} ${r.status} ${Date.now() - t0}ms`;
        } catch (e) {
          return `${name} ERR ${String(e).slice(0, 80)}`;
        }
      }),
    );
    // 1초가 넘은 것(= 꺼져 있다 켜진 것)만 남긴다 — 로그를 줄이려고
    const slow = res.filter((x) => / \d{4,}ms$|ERR/.test(x));
    if (slow.length) logger.info('warm', { slow });
  },
);
