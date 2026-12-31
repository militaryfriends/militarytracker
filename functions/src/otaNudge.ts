/**
 * 코드푸시 '새로 깐 앱' 깨우기(2026-12-16 밤 — 지인 배포 전날 발견).
 *
 * 스토어에서 새로 깐 앱은 첫 실행에 스토어 빌드 안의 옛 코드로 켜지고, 새 코드는 뒤에서 받는다. 관리자 '방금 올린 코드푸시
 * 모두 적용'(appConfig/main.otaRequiredAfter)이 눌려 있으면 앱(OtaUpdater)이 받자마자 다시 켜야 하는데, 1.1.2 빌드에 든
 * OtaUpdater 는 켤 때 받기를 시작한 뒤 설정 문서가 도착하면 '받는 중'이라 그냥 넘어가고, 받기가 끝나도 다시 보지 않는다.
 * → 첫 실행은 끝까지 옛 코드(옛 인트로 · 로그인 화면)였다. 앱 코드는 고쳤지만(받기를 한 번만 하고 끝나면 다시 본다)
 *   그 고침도 코드푸시라, 새로 깐 1.1.2 앱의 첫 실행에는 닿지 않는다.
 * 그래서 서버가 설정 문서를 몇 초마다(gapMs) 살짝 건드린다(updatedAt 만 — 새 칸을 만들면 관리자 버튼의 규칙 hasOnly 에 걸린다). 옛 OtaUpdater 도 문서가 바뀔 때마다 다시 보므로,
 * 받기가 끝난 다음 건드림에서 '새 버전 적용 중' → 새 코드로 다시 켜진다(운동 중이면 끝난 뒤).
 * 이미 최신 코드인 앱은 아무것도 안 한다(지금 코드가 otaRequiredAfter 보다 새것).
 * 비용: 켜져 있는 앱 1대당 건드릴 때마다 문서 읽기 1건. 1.1.3 빌드(고친 OtaUpdater 가 든)가 퍼지면 끈다 — NUDGE_UNTIL.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from './entitlement';

/**
 * 이 때부터는 건드리지 않는다. 12/31 저녁에 2027-02-01 에서 당겼다(1월 1일 0시 대기자 배포 앞).
 * 스토어가 주는 것은 이제 1.1.4 이고, 그 빌드의 OtaUpdater 는 이 깨우기 없이도 받기가 끝나면 스스로 다시 켠다.
 * 오히려 그 빌드는 다시 켜기를 부른 만큼 다 불러서, 다시 켜지는 순간 이 건드림이 겹치면 아이폰이 꺼질 수 있다.
 * 빌드 속 코드를 그대로 돌려 본 결과(첫 계산 결과에서 60번): 건드리면 17번이 두 번 이상, 안 건드리면 60번 모두 한 번.
 * 함수째 지우는 것은 1.1.5 가 퍼진 뒤에.
 */
const NUDGE_UNTIL = Date.parse('2026-12-31T20:00:00+09:00');
/**
 * 건드리는 간격 — 20초면 새 코드를 다 받고도 다음 건드림까지 최대 20초를 그냥 기다린다. 12/25 에뮬레이터에서 스토어 1.1.2 를
 * 새로 깔아 세 번 재니 다 받는 데 14~19초, 그 뒤 기다림이 14초 · 3초 · 1초였다. 늦게 걸리면 옛 인트로를 지나 가입 칸까지 가 있다가
 * 앱이 다시 켜진다(적던 글이 사라진다). 새로 까는 사람이 몰리는 출시 첫 2주만 5초, 그 뒤는 예전처럼 20초.
 */
const FAST_UNTIL = Date.parse('2027-01-15T00:00:00+09:00');
const gapMs = (now: number): number => (now < FAST_UNTIL ? 5_000 : 20_000);

export const otaNudge = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'Asia/Seoul', region: 'asia-northeast3', memory: '256MiB', timeoutSeconds: 75, retryCount: 0 },
  async () => {
    if (Date.now() > NUDGE_UNTIL) return;
    const ref = db.doc('appConfig/main');
    const start = Date.now();
    const gap = gapMs(start);
    for (let at = 0; at < 60_000; at += gap) {
      // 쓰는 데 걸린 시간만큼 밀리지 않게, 시작 시각에서 잰 자리까지 기다린다
      const wait = start + at - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      await ref.set({ updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  },
);
