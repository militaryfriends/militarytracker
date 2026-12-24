/**
 * '휴식 끝' 알림을 제시간에 — 안드로이드 12+ 는 앱마다 '정한 시각에 울리기'를 따로 허락받는다(폰 설정의 스위치 하나).
 * 허락이 없으면 다른 앱을 보는 동안 알림이 늦는다(12/24 에뮬레이터에서 61초). 묻는 때를 여기서 정한다.
 */
export interface ExactPerm { granted: boolean; canAskAgain: boolean }

/** 켤 수 있나 — 이 권한을 넣어 만든 빌드의 안드로이드에서 아직 꺼져 있을 때만. 아이폰 · 옛 안드로이드 · 옛 빌드는 해당 없음 */
export function exactOff(os: string, notifGranted: boolean, p: ExactPerm | null): boolean {
  return os === 'android' && notifGranted && !!p && !p.granted && p.canAskAgain;
}

/**
 * 지금 물어볼까 — 쉬는 동안 다른 앱으로 나가 본 사람에게만, 그다음 휴식이 막 시작됐을 때.
 * (나가 본 적 없는 사람에게는 필요 없고, 세트를 시작하려는 순간에는 막아서면 안 된다)
 */
export function offerExactNow(o: { leftInRest: boolean; newRest: boolean; appActive: boolean }): boolean {
  return o.leftInRest && o.newRest && o.appActive;
}
