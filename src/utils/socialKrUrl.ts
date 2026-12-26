/**
 * 카카오 · 네이버 로그인의 주소 다루기(12/25) — React Native 를 쓰지 않아 시험할 수 있다(__tests__/socialKr1225.test.ts).
 * 실제 흐름은 src/services/socialKr.ts.
 */
export type KrKind = 'kakao' | 'naver';

/** 로그인 뒤 서버가 앱으로 돌려보내는 주소 — functions/src/socialKrPure.ts returnUrl 과 같아야 한다 */
export const KR_RETURN = 'militarytracker://social';

/** 서버 함수 주소 — 카카오 · 네이버 콘솔에 등록하는 주소의 앞부분과 같다(functions/src/socialKr.ts BASE) */
export const krEndpoint = (projectId: string): string => `https://asia-northeast3-${projectId}.cloudfunctions.net/socialKr`;

/**
 * 주소의 ? 뒤 값들. React Native 의 URLSearchParams 는 다 구현돼 있지 않아 직접 읽는다.
 * 같은 이름이 두 번 오면 앞의 것만 쓴다. 깨진 % 표기는 그 값만 버린다.
 */
export function queryOf(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const i = url.indexOf('?');
  if (i < 0) return out;
  const raw = url.slice(i + 1).split('#')[0];
  for (const part of raw.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = eq < 0 ? part : part.slice(0, eq);
    const v = eq < 0 ? '' : part.slice(eq + 1);
    try {
      const key = decodeURIComponent(k.replace(/\+/g, ' '));
      if (key && !(key in out)) out[key] = decodeURIComponent(v.replace(/\+/g, ' '));
    } catch {
      /* 깨진 값은 없는 것으로 */
    }
  }
  return out;
}

/** 웹에서 카카오 · 네이버 로그인을 시작할 수 있는 주소 — 서버가 이 주소의 로그인 화면으로만 돌려보낸다(functions/src/socialKr.ts WEB_ORIGIN) */
export const krWebOrigin = (projectId: string): string => `https://${projectId}.web.app`;

/** 웹 — 표를 뗀 주소(방문 기록에 표가 남지 않게 바꿔 쓴다) */
export const krBackUrl = (pathname: string): string => pathname || '/';

/** Firebase 계정 id 로 어느 회사로 가입했는지 — 서버가 새 계정을 '회사:회원번호'로 만든다(functions/src/socialKrPure.ts krUid) */
export function krOfUid(uid: string | null | undefined): KrKind | null {
  if (!uid) return null;
  if (uid.startsWith('kakao:')) return 'kakao';
  if (uid.startsWith('naver:')) return 'naver';
  return null;
}
