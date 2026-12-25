/**
 * 오류 글에서 개인 정보 지우기 — 오류 · 비정상 종료 기록이 폰을 떠나기 전에 거친다(12/25, services/observe.native.ts).
 *
 * 남기는 것: 오류 종류, 코드 이름, HTTP · React 오류 번호, 파이어베이스 오류 코드, 코드 자리(stack).
 * 지우는 것: 이메일, 주소 · 파일 경로, 회원 번호 · 문서 번호, 영어가 아닌 글(음식 이름 · 메모 · 닉네임이 섞일 수 있다),
 *           따옴표 안의 글, 숫자(체중 · 전화번호 · 날짜).
 * 못 지우는 것: 한 낱말짜리 영어(banana, Minkyu) — 생김새로는 코드 이름(kcal, setNo)과 구별되지 않는다.
 *           그래서 오류 글에는 처음부터 이름 · 음식 · 기록 내용을 넣지 않는다.
 *
 * React Native 를 부르지 않는 순수 함수(시험: __tests__/observe1225.test.ts).
 */

const MAX_MESSAGE = 300;
const MAX_STACK = 6000;

/** 우리 저장소의 이름 — 경로에서 이 낱말만 남긴다. 나머지 칸은 회원 번호 · 문서 번호다 */
const PATH_WORDS = new Set([
  'projects', 'databases', 'documents', 'users', 'plans', 'weights', 'meals', 'myFoods', 'workoutLogs', 'checkins', 'feedback',
  'feedbackPhotos', 'coachMemory', 'aiReports', 'bodyAnalyses', 'bodyReports', 'bodyProjects',
]);

/** auth/invalid-email · functions/unavailable 같은 파이어베이스 오류 코드 — 정해진 낱말이라 그대로 둔다 */
const FIREBASE_CODE = /^(?:app|auth|firestore|functions|installations|messaging|storage)\/[a-z]+(?:-[a-z]+)*\.?$/;

function cleanPath(token: string): string {
  const url = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i.exec(token);
  if (url) {
    // 인터넷 주소는 어느 서버인지만 남긴다. 기기 안의 파일(file · content · ph …)은 통째로
    return /^https?$/i.test(url[1]) ? `${url[1]}://${url[2]}${url[3] ? '/[path]' : ''}` : `${url[1]}://[path]`;
  }
  if (FIREBASE_CODE.test(token)) return token;
  return token.split('/').map((p) => (p === '' || PATH_WORDS.has(p) ? p : '[id]')).join('/').replace(/\[id\](?:\/\[id\])+/g, '[id]');
}

const looksLikeId = (w: string) => w.length >= 28 || (/\d/.test(w) && /[A-Za-z]/.test(w));

/** 오류 글 한 줄 — 모양을 보고 지운 뒤 300자까지 */
export function cleanText(raw: unknown): string {
  let s: string;
  try { s = String(raw ?? ''); } catch { return ''; }
  // 너무 길면 자른다. 잘린 마지막 토막은 버린다 — 이메일이 반만 남으면 아래에서 못 알아본다
  if (s.length > 2000) s = s.slice(0, 2000).replace(/\S+$/, '');
  return s
    .replace(/\s+/g, ' ')
    // data:image/jpeg;base64,… — 사진이 글로 들어온 것
    .replace(/\bdata:[^\s'"]+/gi, '[data]')
    .replace(/[^\s@'"<>()[\],;:]+@[^\s@'"<>()[\],;:]+\.[^\s@'"<>()[\],;:]+/g, '[mail]')
    .replace(/[^\s'"`<>()[\],;]*\/[^\s'"`<>()[\],;]*/g, cleanPath)
    .replace(/[A-Za-z0-9_-]{16,}/g, (w) => (looksLikeId(w) ? '[id]' : w))
    .replace(/[^\x00-\x7F]+(?:[\s\d.,!?~:-]*[^\x00-\x7F]+)*/g, '[text]')
    // 따옴표 안은 코드 이름처럼 생긴 한 낱말만 남긴다. 여는 따옴표 앞이 글자면(doesn't) 따옴표가 아니다
    .replace(/(^|[\s([{:=,])(['"`])(.*?)\2(?=$|[\s)\]}.,:;!?])/g, (_, pre: string, q: string, body: string) => (
      `${pre}${q}${/^[A-Za-z_$[][\w$.:\-/[\]]{0,59}$/.test(body) ? body : '[value]'}${q}`
    ))
    // 숫자 — #310(React 오류 번호)과 HTTP · status · code 뒤의 세 자리까지만 남긴다
    .replace(/(#\d{1,4}\b)|(\b(?:http|status(?: ?code)?|code)\W{0,3}\d{1,3})(?![\d.,:/-]*\d)|(^|[^\w$])\d+(?:[.,:/-]+\d+)*/gi,
      (_, ref?: string, known?: string, pre?: string) => ref ?? known ?? `${pre ?? ''}[n]`)
    .replace(/(\[(?:text|value|id|n)\])(?:[\s,]*\1)+/g, '$1')
    .trim()
    .slice(0, MAX_MESSAGE);
}

/** 코드 자리만 — "    at 함수 (address at index.android.bundle:1:23456)". 첫 줄(오류 글)과 그 밖의 줄은 버린다 */
const FRAME = /^\s+at .*(?::\d+:\d+\)?|\(native\)|<anonymous>\)?)\s*$/;

export function cleanStack(stack: unknown, head: string): string {
  const frames = typeof stack === 'string' ? stack.split('\n').filter((l) => FRAME.test(l)) : [];
  return [head, ...frames].join('\n').slice(0, MAX_STACK);
}

interface Parts { name: string; message: string; stack: string }

function partsOf(e: unknown): Parts {
  const o = (e !== null && (typeof e === 'object' || typeof e === 'function') ? e : null) as { name?: unknown; message?: unknown; stack?: unknown } | null;
  const rawName = o?.name;
  const name = typeof rawName === 'string' && /^[A-Za-z_$][\w$.]{0,59}$/.test(rawName) ? rawName : 'Error';
  const message = cleanText(o ? o.message ?? 'thrown object' : e);
  return { name, message, stack: cleanStack(o?.stack, `${name}: ${message}`) };
}

/** 지운 사본 — 원래 오류는 그대로 둔다(화면에 보이는 글 · 메일로 보내는 글은 회원이 직접 보고 보낸다) */
export function cleanError(e: unknown): Error {
  let p: Parts;
  try { p = partsOf(e); } catch { p = { name: 'Error', message: 'unreadable error', stack: '' }; }
  const out = new Error(p.message);
  out.name = p.name;
  out.stack = p.stack;
  return out;
}

/**
 * 앱이 죽는 오류 — 그 자리에서 지운다. 이 오류는 도구의 기록과 폰의 비정상 종료 기록 두 곳에 글이 남아서, 사본으로는 뒤의 것을 못 막는다.
 * 고칠 수 없는 오류(얼린 것 · 글자만 던진 것)는 지운 사본을 돌려준다.
 */
export function scrubError(e: unknown): unknown {
  try {
    if (e instanceof Error) {
      const p = partsOf(e);
      e.message = p.message;
      if (e.name !== p.name) e.name = p.name;
      e.stack = p.stack;
      if (e.message === p.message && e.name === p.name && e.stack === p.stack) return e;
    }
  } catch { /* 얼린 오류 — 아래에서 사본으로 */ }
  return cleanError(e);
}
