/** 지문 · Face ID 로그인을 켠 계정은 이만큼 안 들어왔으면 열 때 한 번 확인한다(12/14 대표) — 로그아웃은 시키지 않는다 */
export const BIO_AWAY_MS = 7 * 24 * 60 * 60 * 1000;

/** seen: 마지막으로 앱을 쓴 시각(ms 글자). 기록이 없으면(이 기능을 처음 받은 기기) 묻지 않는다 */
export const awayTooLong = (seen: string | null, now: number): boolean => {
  const at = Number(seen);
  return !!seen && Number.isFinite(at) && at > 0 && now - at >= BIO_AWAY_MS;
};
