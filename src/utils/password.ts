/**
 * 이메일 가입의 입력 검사(2026-12-29 대표 "까다롭게 · 연속된 숫자 등 · 안 되는 이유를 빨간 작은 글씨로").
 * 순수 계산이라 시험이 직접 읽는다(__tests__/password1229.test.ts). 새로 가입할 때만 본다. 이미 가입한 사람의 로그인은 막지 않는다.
 */
export const PW_MIN = 8;
export const PW_HINT = '영문, 숫자, 특수문자를 넣어 8자 이상';
export const PW_OK = '쓸 수 있는 비밀번호예요.';
export const PW_SAME = '비밀번호가 같아요.';
/** 아이폰이 만들어 주는 비밀번호가 이 규칙에 맞게 */
export const PW_IOS_RULES = 'minlength: 12; required: lower; required: upper; required: digit; required: [-!@#$%];';

/** now: 더 쳐도 풀리지 않는 까닭이라 치는 중에도 바로 보인다. 아니면 칸을 떠나거나 [가입하기]를 눌렀을 때 */
export interface PwIssue { msg: string; now: boolean }

/** 많이 뚫리는 낱말. 숫자 · 기호로 바꿔 쓴 것(p@ssw0rd)도 plain 으로 되돌려 찾는다 */
const COMMON = [
  'password', 'passwd', 'iloveyou', 'letmein', 'welcome', 'admin', 'login', 'monkey', 'dragon', 'sunshine', 'princess', 'football', 'baseball', 'superman',
  'qwer', 'asdf', 'zxcv', 'qazwsx', '1q2w', 'q1w2', 'military', 'tracker',
];
const LEET: Record<string, string> = { '@': 'a', '4': 'a', '0': 'o', '1': 'l', '!': 'i', '$': 's', '5': 's', '3': 'e', '7': 't' };
const plain = (s: string) => s.replace(/[@401!$537]/g, (c) => LEET[c]);

/** 차례로 이어지는 글자(123 · 321 · abcd). 숫자는 3개, 영문은 4개부터. 영문 3개는 student 같은 낱말에도 흔하다 */
function runs(s: string): boolean {
  let n = 1;
  let step = 0;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1], s[i]];
    const same = (/[0-9]/.test(a) && /[0-9]/.test(b)) || (/[a-z]/.test(a) && /[a-z]/.test(b));
    const d = same ? b.charCodeAt(0) - a.charCodeAt(0) : 0;
    n = Math.abs(d) !== 1 ? 1 : d === step ? n + 1 : 2;
    step = d;
    if (n >= (/[0-9]/.test(b) ? 3 : 4)) return true;
  }
  return false;
}

/** 이 비밀번호를 쓸 수 없는 까닭 하나. 쓸 수 있으면 null */
export function passwordIssue(pw: string, who: { email?: string; name?: string } = {}): PwIssue | null {
  const now = (msg: string): PwIssue => ({ msg, now: true });
  if (!pw) return { msg: '비밀번호를 적어 주세요.', now: false };
  if (/[^\x21-\x7e]/.test(pw)) return now('영문, 숫자, 특수문자만 쓸 수 있어요. 한글과 빈칸은 안 돼요.');
  const low = pw.toLowerCase();
  if (/(.)\1\1/.test(low)) return now('같은 글자를 세 번 이어 쓸 수 없어요. (예: 111, aaa)');
  if (runs(low)) return now('차례로 이어지는 숫자나 영문은 쓸 수 없어요. (예: 123, abcd)');
  const id = (who.email ?? '').trim().toLowerCase().split('@')[0];
  if (id.length >= 3 && low.includes(id)) return now('이메일 아이디가 들어간 비밀번호는 쓸 수 없어요.');
  const name = (who.name ?? '').trim().toLowerCase();
  if (name.length >= 3 && low.includes(name)) return now('닉네임이 들어간 비밀번호는 쓸 수 없어요.');
  if (COMMON.some((w) => low.includes(w) || plain(low).includes(w))) return now('많이 쓰여서 쉽게 뚫리는 비밀번호예요. 다른 걸로 해 주세요.');
  const miss = [!/[a-z]/i.test(pw) && '영문', !/[0-9]/.test(pw) && '숫자', !/[^a-z0-9]/i.test(pw) && '특수문자'].filter(Boolean) as KindName[]; // i18n-skip
  if (miss.length) return { msg: MISS[miss.join('')], now: false };
  return pw.length < PW_MIN ? { msg: '비밀번호는 8자 이상이어야 해요.', now: false } : null;
}

/** '비밀번호 확인' 칸이 안 되는 까닭. 앞부분이 맞게 치는 중이면 now 가 아니라 칸을 떠난 뒤에 보인다 */
export function passwordAgainIssue(pw: string, again: string): PwIssue | null {
  if (!again) return { msg: '비밀번호를 한 번 더 적어 주세요.', now: false };
  return again === pw ? null : { msg: '위에 적은 비밀번호와 달라요.', now: !pw.startsWith(again) };
}
type KindName = '영문' | '숫자' | '특수문자'; // i18n-skip 낱말은 MISS 의 열쇠로만 쓴다
/** 빠진 것마다 한 문장. 이어 붙이면 다른 언어로 옮길 수 없다 */
const MISS: Record<string, string> = {
  영문: '영문을 넣어 주세요.',
  숫자: '숫자를 넣어 주세요.',
  특수문자: '특수문자를 넣어 주세요. (예: ! @ # ?)',
  영문숫자: '영문과 숫자를 넣어 주세요.',
  영문특수문자: '영문과 특수문자를 넣어 주세요. (예: ! @ # ?)',
  숫자특수문자: '숫자와 특수문자를 넣어 주세요. (예: ! @ # ?)',
  영문숫자특수문자: '영문, 숫자, 특수문자를 모두 넣어 주세요.',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function emailIssue(raw: string): string | null {
  const e = raw.trim();
  if (!e) return '이메일을 적어 주세요.';
  if (/[^\x21-\x7e]/.test(e)) return '이메일에는 한글이나 빈칸이 들어갈 수 없어요.';
  if (!e.includes('@')) return '@와 뒤 주소까지 적어 주세요. (예: name@naver.com)';
  return EMAIL_RE.test(e) && !e.includes('..') ? null : '이메일 주소가 맞는지 확인해 주세요.';
}
