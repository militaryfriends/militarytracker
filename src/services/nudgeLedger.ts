/**
 * 넛지 장부의 바깥일 : 지금 상태를 모아 묻고, 띄웠으면 적는다. 규칙은 utils/nudgeLedger.ts.
 * 하루에 뜬 수는 코치 물음과 같은 칸(appStore.coachBook.autos)에 세고, 오늘 무엇이 떴는지는 이 기기에만 적는다(서버로 보내지 않는다).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { coachHelloOn } from '../stores/coachHello';
import { normBook } from '../utils/coachBook';
import { quietChat } from '../utils/coachAsk';
import { careOf } from '../utils/coachDaily';
import { ledgerStop, moneyComing, moneyDay, moneyWaiting, normLedger, soonAfter, wrote, type Ledger, type LedgerStop, type NudgeSort } from '../utils/nudgeLedger';
import { trialStart } from '../utils/didWell';
import { weekNote } from '../utils/onceNote';
import { trained } from '../utils/pt';
import { normalizeSub } from '../utils/subscription';
import { careDay } from '../utils/todayFit';
import { onceNow } from './onceNote';

const key = (uid: string) => `mt-nudge-day-v1:${uid}`;
let mem: { uid: string; led: Ledger | null } | null = null;
/** 마지막으로 무엇이 떴나. 이번에 켠 동안만 기억한다 */
let last: { uid: string; at: number } | null = null;

/** 켤 때 한 번 읽어 둔다. 못 읽으면 오늘 무엇이 떴는지 모른다 : 축하도 권유도 쉰다 */
export async function loadLedger(uid: string): Promise<void> {
  if (mem?.uid === uid) return;
  const mine = { uid, led: null as Ledger | null };
  mem = mine;
  try {
    const raw = await AsyncStorage.getItem(key(uid));
    mine.led ??= normLedger(raw ? JSON.parse(raw) : null, careDay());
  } catch { /* 모르는 채로 둔다 */ }
}

/** 위기로 읽힌 말 뒤 두 주 · 먹는 문제를 말한 뒤 두 달 : 축하하거나 권하지 않는다 */
export const carefulNow = (at: number = Date.now()): boolean =>
  quietChat(useAppStore.getState().chat) || careOf(normBook(useAppStore.getState().coachBook).talk, at).noFood;

const hourAt = (day: string, plus: number): number => { const d = new Date(`${day}T04:00:00`); d.setDate(d.getDate() + plus); return d.getTime(); };

/** 지금 이것을 띄우면 안 되는 까닭. 띄워도 되면 null */
export function ledgerNow(sort: NudgeSort, at: number = Date.now()): LedgerStop | null {
  const user = useAuthStore.getState().user;
  if (!user) return 'unknown';
  const today = careDay(at);
  const book = normBook(useAppStore.getState().coachBook);
  const saved = onceNow(user.uid);
  return ledgerStop({
    sort,
    autos: book.day === today ? book.autos : 0,
    led: mem?.uid === user.uid && mem.led ? normLedger(mem.led, today) : null,
    money: saved ? moneyDay({ now: at, from: hourAt(today, 0), to: hourAt(today, 1), sub: normalizeSub(user.sub), saved }) : null,
    hello: coachHelloOn(),
    careful: carefulNow(at),
  });
}

/** 아직 못 꺼낸 돈 이야기가 있나 : 있으면 오늘 탭의 인사는 그 뒤로 */
export function moneyFirst(at: number = Date.now()): boolean {
  const user = useAuthStore.getState().user;
  const saved = user ? onceNow(user.uid) : null;
  return !!user && !!saved && moneyWaiting({ now: at, sub: normalizeSub(user.sub), saved });
}

/** 방금 무엇이 떴나 : 그 바로 뒤에는 코치가 또 말을 걸지 않는다 */
export function tooSoon(at: number = Date.now()): boolean {
  return !!last && last.uid === useAuthStore.getState().user?.uid && soonAfter(last.at, at);
}

/** 일주일째 물음(CoachMoment)이 기다리나 : 평소 인사가 먼저 나가면 두 말이 이어 뜬다. 운동한 기록이 있어 꼭 뜰 때만 */
export function weekFirst(at: number = Date.now()): boolean {
  const user = useAuthStore.getState().user;
  const saved = user ? onceNow(user.uid) : null;
  if (!user || !saved || ledgerNow('cheer', at)) return false;
  const sub = normalizeSub(user.sub);
  const start = trialStart(sub);
  return weekNote({ now: at, sub, saved, start }) !== null
    && useAppStore.getState().logs.some((l) => l.userId === user.uid && trained(l) && Date.parse(l.createdAt) >= (start ?? at));
}

/** 평소 인사가 비워 둘 자리 : 오늘 결제 이야기가 뜰 것이면 하나 */
export function moneySlot(at: number = Date.now()): number {
  const user = useAuthStore.getState().user;
  const saved = user ? onceNow(user.uid) : null;
  const today = careDay(at);
  return user && saved && moneyComing({ now: at, from: hourAt(today, 0), to: hourAt(today, 1), sub: normalizeSub(user.sub), saved }) ? 1 : 0;
}

/** 띄웠다고 적는다. counted = 부르는 쪽이 하루 횟수를 이미 셌나(코치 일상 말) */
export function wroteNow(sort: NudgeSort, counted = false, at: number = Date.now()): void {
  const uid = useAuthStore.getState().user?.uid;
  if (!uid) return;
  const today = careDay(at);
  last = { uid, at };
  if (!counted) {
    useAppStore.getState().editBook((b) => (b.day === today ? { ...b, autos: b.autos + 1 } : { ...b, day: today, autos: 1, hints: 0 }));
  }
  if (sort === 'talk') return;
  const led = wrote(normLedger(mem?.uid === uid ? mem.led : null, today), sort);
  mem = { uid, led };
  AsyncStorage.setItem(key(uid), JSON.stringify(led)).catch(() => {});
}
