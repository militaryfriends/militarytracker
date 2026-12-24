/**
 * 바코드로 상품 찾기(서버 functions/src/barcode.ts · barcodeLookup).
 *
 * 서버가 꺼져 있거나(serverConfig/barcode 없음) 아직 배포 전이면 '꺼짐' — 식단 탭에 들어가는 버튼이 보이지 않는다.
 * 숫자는 서버 음식표 값만 쓴다(AI 를 부르지 않는다).
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { parseBarAnswer, type BarAnswer } from '../utils/barcodeItem';

/** 서버가 '켜짐'이라 답한 적이 있나 — 한 번 켜진 것을 보면 이 실행 동안은 다시 묻지 않는다 */
let on = false;
/** '꺼짐'이라 답했거나 못 불렀으면 이 시각까지 다시 묻지 않는다(식단 탭을 열 때마다 서버를 부르지 않게) */
let quietUntil = 0;
const QUIET_MS = 10 * 60_000;

async function call(data: { code?: string; name?: string }, timeout: number): Promise<BarAnswer | null> {
  const fn = httpsCallable(functions, 'barcodeLookup', { timeout });
  const out = parseBarAnswer((await fn(data)).data);
  on = !!out;
  if (!out) quietUntil = Date.now() + QUIET_MS;
  return out;
}

/** 바코드 기능이 켜져 있나 — 못 불렀으면 꺼짐으로 본다 */
export async function barcodeEnabled(): Promise<boolean> {
  if (on) return true;
  if (Date.now() < quietUntil) return false;
  try {
    return !!(await call({}, 10_000));
  } catch {
    quietUntil = Date.now() + QUIET_MS;
    return false;
  }
}

/** 바코드 번호로 찾기 — 꺼져 있으면 null, 못 불렀으면 던진다(화면이 다시 시도를 보인다) */
export const lookupBarcode = (code: string): Promise<BarAnswer | null> => call({ code }, 15_000);

/** 이름으로 찾기 */
export const lookupFoodName = (name: string): Promise<BarAnswer | null> => call({ name }, 15_000);
