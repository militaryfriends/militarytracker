/**
 * 서버 함수(콜러블)가 실패했을 때 — 서버가 쓴 말인지, 붐벼서 서버까지 닿지 못한 것인지 가른다(2027-01-01 대기자 1,800명이 한꺼번에).
 *
 * 함수까지 가지 못하면(사람이 몰려 자리가 없음 429 · 503, 인터넷 끊김) Firebase SDK 가 영어 낱말('resource-exhausted' · 'internal')을 message 에 넣는다.
 * 예전에는 그 낱말이 전화번호 확인 창에 그대로 보이거나, 사진 기록에서 '오늘 다 썼어요'라는 사실이 아닌 말로 보였다.
 */
interface CallErr { code?: unknown; message?: unknown; details?: unknown }

/** 서버가 직접 쓴 안내(한국어). SDK 가 만든 영어 낱말이면 null */
export function serverSaid(e: unknown): string | null {
  const m = (e as CallErr | null)?.message;
  return typeof m === 'string' && /[가-힣]/.test(m) ? m : null;
}

export type CallWhy =
  /** 사람이 몰려 함수까지 닿지 못했다 — 잠시 뒤면 된다 */
  | 'busy'
  /** 기기가 서버에 닿지 못했다 */
  | 'offline'
  | 'timeout'
  /** 함수가 돌다가 실패했다 */
  | 'server';

export function callWhy(e: unknown): CallWhy {
  const code = String((e as CallErr | null)?.code ?? '').replace(/^functions\//, '');
  if (code === 'deadline-exceeded') return 'timeout';
  // 함수가 던진 것이면 우리 글(한국어)이나 details 가 있다
  const ours = !!serverSaid(e) || (e as CallErr | null)?.details != null;
  if (!ours && (code === 'resource-exhausted' || code === 'unavailable')) return 'busy';
  if (!ours && code === 'internal' && (e as CallErr).message === 'internal') return 'offline';
  return 'server';
}

export const CALL_BUSY = '지금 이용하시는 분이 많아요. 잠시 후 다시 눌러 주세요.';
export const CALL_OFFLINE = '인터넷 연결을 확인한 뒤 다시 시도해 주세요.';

/** 화면에 보일 말 — 서버가 쓴 말이 있으면 그것, 붐빔 · 인터넷 문제면 그 말, 아니면 fallback */
export function callText(e: unknown, fallback: string): string {
  const said = serverSaid(e);
  if (said) return said;
  const why = callWhy(e);
  return why === 'busy' ? CALL_BUSY : why === 'offline' ? CALL_OFFLINE : fallback;
}

/** 다시 부르기 전 쉬는 시간(ms) — 모두가 같은 순간에 다시 부르지 않게 흩는다 */
const WAITS = [900, 2_400];

/**
 * 붐벼서 함수까지 닿지 못한 부름만 다시 한다. 함수가 돌지 않았으니 무엇을 부르든 두 번 하는 일이 없다.
 * 그 밖의 실패(함수가 던진 것 · 인터넷 끊김 · 시간 초과)는 그대로 던진다.
 */
export async function askAgain<T>(ask: () => Promise<T>, waits: readonly number[] = WAITS): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (i >= waits.length || callWhy(e) !== 'busy') throw e;
      await new Promise((r) => setTimeout(r, waits[i] * (0.7 + Math.random() * 0.6)));
    }
  }
}
