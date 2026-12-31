/**
 * 부대 식단(서버 functions/src/mess.ts · messMenu).
 *
 * 서버가 꺼져 있거나(serverConfig/mess 없음) 배포 전이면 '꺼짐' — 골라 담기에 칸이 보이지 않는다.
 * 고른 부대는 이 기기에만 둔다(서버에 저장하지 않는다). 로그아웃하면 지운다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { askAgain } from '../utils/callError';
import { parseMessAnswer, type MessDay, type MessUnit } from '../utils/mess';

const KEY = 'mt-mess-unit';
let units: MessUnit[] | null = null;
let quietUntil = 0;
const QUIET_MS = 10 * 60_000;
const FAIL_QUIET_MS = 15_000;
/** 같은 날 같은 부대는 이 실행 동안 다시 묻지 않는다 */
const memo = new Map<string, MessDay>();

async function call(data: { unit?: string; date?: string }, timeout: number): Promise<MessDay | null> {
  const out = parseMessAnswer((await askAgain(() => httpsCallable(functions, 'messMenu', { timeout })(data))).data);
  units = out?.units ?? null;
  if (!out) quietUntil = Date.now() + QUIET_MS;
  return out;
}

/** 고를 수 있는 부대 — 꺼져 있거나 못 불렀으면 빈 목록(칸을 보이지 않는다) */
export async function messUnits(): Promise<MessUnit[]> {
  if (units) return units;
  if (Date.now() < quietUntil) return [];
  try {
    return (await call({}, 10_000))?.units ?? [];
  } catch {
    // 꺼졌다고 답한 것이 아니라 못 부른 것 — 금방 다시 묻는다(예전엔 10분 동안 부대 식단 칸이 사라졌다, 1/1)
    quietUntil = Date.now() + FAIL_QUIET_MS;
    return [];
  }
}

/** 그날 식단 — 못 불렀으면 던진다(화면이 다시 시도를 보인다) */
export async function messDay(unit: string, date: string): Promise<MessDay | null> {
  const key = `${unit}|${date}`;
  const had = memo.get(key);
  if (had) return had;
  const out = await call({ unit, date }, 40_000);
  if (out && Object.keys(out.meals).length) memo.set(key, out);
  return out;
}

export const savedMessUnit = (): Promise<string | null> => AsyncStorage.getItem(KEY).catch(() => null);
export const saveMessUnit = (id: string | null): Promise<void> => (id ? AsyncStorage.setItem(KEY, id) : AsyncStorage.removeItem(KEY)).catch(() => {});
