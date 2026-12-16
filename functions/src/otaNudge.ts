/**
 * 코드푸시 '새로 깐 앱' 깨우기(2026-12-16 밤 — 지인 배포 전날 발견).
 *
 * 스토어에서 새로 깐 앱은 첫 실행에 스토어 빌드 안의 옛 코드로 켜지고, 새 코드는 뒤에서 받는다. 관리자 '방금 올린 코드푸시
 * 모두 적용'(appConfig/main.otaRequiredAfter)이 눌려 있으면 앱(OtaUpdater)이 받자마자 다시 켜야 하는데, 1.1.2 빌드에 든
 * OtaUpdater 는 켤 때 받기를 시작한 뒤 설정 문서가 도착하면 '받는 중'이라 그냥 넘어가고, 받기가 끝나도 다시 보지 않는다.
 * → 첫 실행은 끝까지 옛 코드(옛 인트로 · 로그인 화면)였다. 앱 코드는 고쳤지만(받기를 한 번만 하고 끝나면 다시 본다)
 *   그 고침도 코드푸시라, 새로 깐 1.1.2 앱의 첫 실행에는 닿지 않는다.
 * 그래서 서버가 설정 문서를 20초마다 살짝 건드린다(updatedAt 만 — 새 칸을 만들면 관리자 버튼의 규칙 hasOnly 에 걸린다). 옛 OtaUpdater 도 문서가 바뀔 때마다 다시 보므로,
 * 받기가 끝난 다음 건드림에서 '새 버전 적용 중' → 새 코드로 다시 켜진다(운동 중이면 끝난 뒤).
 * 이미 최신 코드인 앱은 아무것도 안 한다(지금 코드가 otaRequiredAfter 보다 새것).
 * 비용: 켜져 있는 앱 1대당 20초마다 문서 읽기 1건. 1.1.3 빌드(고친 OtaUpdater 가 든)가 퍼지면 끈다 — NUDGE_UNTIL.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from './entitlement';

/** 이 날 이후로는 건드리지 않는다 — 1.1.3 이 퍼지면 함수째 지운다 */
const NUDGE_UNTIL = Date.parse('2027-02-01T00:00:00+09:00');
const TIMES = 3; // 1분에 3번(0 · 20 · 40초)

export const otaNudge = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'Asia/Seoul', region: 'asia-northeast3', memory: '256MiB', timeoutSeconds: 60, retryCount: 0 },
  async () => {
    if (Date.now() > NUDGE_UNTIL) return;
    const ref = db.doc('appConfig/main');
    for (let i = 0; i < TIMES; i++) {
      if (i) await new Promise((r) => setTimeout(r, 20_000));
      await ref.set({ updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  },
);
