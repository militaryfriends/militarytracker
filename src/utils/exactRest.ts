/**
 * '휴식 끝' 알림을 제시간에 — 안드로이드 12+ 는 앱마다 '정한 시각에 울리기'를 따로 허락받는다(폰 설정의 스위치 하나).
 * 허락이 없으면 다른 앱을 보는 동안 알림이 늦는다(12/24 에뮬레이터에서 61초). 묻는 때를 여기서 정한다.
 */
export interface ExactPerm { granted: boolean; canAskAgain: boolean }

/**
 * 제시간에 울리게 켜는 길.
 *  · switch  — '정한 시각에 울리기' 스위치 화면. 이 권한을 넣어 만든 빌드(1.1.4~)에서만 열린다.
 *  · battery — 앱 정보 › 배터리 › 제한 없음. 배터리 제한을 푼 앱은 그 권한 없이도 정한 시각에 울릴 수 있다
 *              (안드로이드 문서 AlarmManager.canScheduleExactAlarms) — 권한이 없는 지금 빌드(1.1.2 · 1.1.3)는 이 길로 간다.
 */
export type ExactWay = 'switch' | 'battery';

/** 켤 길이 있나 — 안드로이드 12+ 에서 아직 늦게 울리는 상태일 때만. 아이폰 · 옛 안드로이드 · 이미 켠 폰은 null */
export function exactWay(os: string, notifGranted: boolean, p: ExactPerm | null): ExactWay | null {
  if (os !== 'android' || !notifGranted || !p || p.granted) return null;
  return p.canAskAgain ? 'switch' : 'battery';
}

/**
 * 지금 물어볼까 — 쉬는 동안 다른 앱으로 나가 본 사람에게만, 그다음 휴식이 막 시작됐을 때.
 * (나가 본 적 없는 사람에게는 필요 없고, 세트를 시작하려는 순간에는 막아서면 안 된다)
 */
export function offerExactNow(o: { leftInRest: boolean; newRest: boolean; appActive: boolean }): boolean {
  return o.leftInRest && o.newRest && o.appActive;
}
