/**
 * 로그아웃해도 이 기기에 남겨 두는 내 설정 — 내 식단 · 운동 시간 같은 조절 · 코치가 기억하는 것은 서버에 없다.
 * 로그아웃했다 바로 들어와도 말없이 사라졌다(12/31, 10명 시뮬레이션). 계정마다 따로 두고, 같은 계정으로 들어올 때만 돌려준다.
 * 코치와 나눈 대화는 남기지 않는다: 폰을 같이 쓰는 사람이 있을 수 있다. 계정을 지우면 이것도 지운다.
 */
export interface LeftHere<T> { [uid: string]: T }
/** 폰 하나에 이만큼의 계정만 — 가장 오래된 것부터 버린다 */
const KEEP = 2;

export function leave<T>(was: LeftHere<T> | null | undefined, uid: string | null, now: T): LeftHere<T> {
  if (!uid) return was ?? {};
  const rest = Object.entries(was ?? {}).filter(([k]) => k !== uid);
  return Object.fromEntries([...rest, [uid, now] as const].slice(-KEEP));
}

export function forget<T>(was: LeftHere<T> | null | undefined, uid: string): LeftHere<T> {
  return Object.fromEntries(Object.entries(was ?? {}).filter(([k]) => k !== uid));
}
