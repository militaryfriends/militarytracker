/**
 * 사진으로 기록(맥스, 2026-12-15) — 사진 → 서버(aiCoach 의 photo 갈래)가 음식 · 양을 어림하고 숫자는 표로 계산 → 확인 카드 → meals 저장.
 *
 * 사진은 이 요청 안에서만 쓰고 어디에도 저장하지 않는다(서버도). 기록에는 고른 음식 · 양 · 칼로리만 남는다.
 * 사진을 Anthropic 으로 보내기 전에 따로 한 번 동의를 받는다(askPhotoConsent — AI 동의 v2 와 별개라 기존 사용자에게 다시 묻지 않는다).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable, FunctionsError } from 'firebase/functions';
import { collection, deleteDoc, doc, getDocsFromServer, limit as fsLimit, orderBy, query, setDoc, where } from 'firebase/firestore';
import { auth, db, functions } from './firebase';
import { localDate, withTimeout, SaveTimeout } from './workoutService';
import { stableDocId } from '../utils/merge';
import { showAlert } from '../utils/alert';
import { t } from '../i18n';
import type { MealEntryItem, MealRecord } from '../types';
import { nutFields } from '../utils/mealNut';
import { showUnit, unitFields } from '../utils/mealUnit';
import { guideItem, saysBrand } from '../utils/guideText';
import { eatTable } from './eatTable';
import { MEAL_READ_MAX, mergeMeals, mergeMealsSince, type MealMarks } from '../utils/mealMerge';
import { cleanLabel, type LabelRead } from '../utils/myFoods';
import { askAgain, callText, callWhy } from '../utils/callError';
import { QuotaExceeded, SubscriptionRequired } from './aiService';

export interface PhotoResult {
  food: boolean;
  items: MealEntryItem[];
  kcal: number;
  p: number;
  lo: number;
  hi: number;
}

// 서버 AI 대기(55초)보다 짧으면 앱은 실패로 보이는데 서버는 한도를 깎는다 — 함수 제한(60초) 안에서 더 기다린다(12/21 S3-7)
const TIMEOUT_MS = 58_000;

// ─── 사진 전송 동의 ────────────────────────────────────────────────────────
const KEY = (uid: string) => `mt-photo-consent-v1:${uid}`;

export const photoConsentText = () =>
  t('고른 음식 사진이 외부 AI 서비스(Anthropic, 미국)로 전송되어 음식 이름과 양을 어림하는 데에만 쓰입니다.\n\n사진은 저장하지 않으며, 기록에는 확인한 음식 · 양 · 칼로리만 남습니다. 칼로리는 사진으로 어림한 추정값이에요.');

export async function askPhotoConsent(): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  if ((await AsyncStorage.getItem(KEY(uid)).catch(() => null)) === 'yes') return true;
  return new Promise<boolean>((resolve) => {
    showAlert('사진 전송 동의', photoConsentText(), [
      { text: '동의하지 않음', style: 'cancel', onPress: () => resolve(false) },
      {
        text: '동의',
        onPress: () => {
          AsyncStorage.setItem(KEY(uid), 'yes').catch(() => {});
          resolve(true);
        },
      },
    ]);
  });
}

// ─── 서버 ──────────────────────────────────────────────────────────────────
function rethrow(e: unknown): never {
  const err = e as FunctionsError;
  const d = err?.details as { reason?: string; feature?: string; limit?: number } | undefined;
  if (err?.code === 'functions/permission-denied' && d?.reason === 'subscription_required') {
    throw new SubscriptionRequired(err.message, d.feature ?? 'photo_meal');
  }
  // 서버 문구(한국어 고정)를 그대로 띄우지 않는다 — 영 · 일 화면에 한국어가 섞이고, 원가 상한으로 줄어든 장수는 limit 에만 있다(12/21)
  // 한도를 다 쓴 것은 서버가 까닭(reason)을 함께 준다. 까닭이 없으면 사람이 몰려 서버에 닿지 못한 것이다(1/1 — '오늘 다 썼어요'라고 잘못 말했다)
  if (err?.code === 'functions/resource-exhausted' && d?.reason) {
    const limit = Number(d?.limit) || 0;
    throw new QuotaExceeded(
      limit ? t('오늘 사진 기록 {n}장을 모두 썼어요. 내일 다시 쓸 수 있어요.', { n: limit }) : t('오늘 사진 기록을 모두 사용했어요.'),
      limit, 'photo',
    );
  }
  if (err?.code === 'functions/invalid-argument') throw new Error(t('사진을 읽지 못했어요. 다른 사진으로 다시 해 주세요.'));
  const why = callWhy(e);
  if (why === 'busy' || why === 'offline') throw new Error(t(callText(e, '')));
  throw new Error(t('사진을 읽지 못했어요. 잠시 후 다시 해 주세요.'));
}

function cleanResult(d: unknown): PhotoResult {
  const r = (d ?? {}) as Partial<PhotoResult>;
  // 서버는 옛 앱도 아는 단위(g · 조각)로 준다 — 먼저 보일 단위(마리 · 공기 · 인분)가 있으면 그것으로 바꿔 보인다(12/25)
  const items = Array.isArray(r.items) ? r.items.filter((i) => i && typeof i.n === 'string' && Number.isFinite(i.kcal)).map(showUnit) : [];
  return {
    food: r.food === true && items.length > 0, items,
    kcal: Number(r.kcal) || 0, p: Number(r.p) || 0, lo: Number(r.lo) || 0, hi: Number(r.hi) || 0,
  };
}

/** 사진(data URL) → 음식 · 양 · 칼로리(추정) */
export async function recognizePhoto(dataUrl: string): Promise<PhotoResult> {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error(t('사진을 읽지 못했어요. 다른 사진으로 다시 해 주세요.'));
  try {
    const call = httpsCallable(functions, 'aiCoach', { timeout: TIMEOUT_MS });
    const res = await askAgain(() => call({ photo: { type: m[1], data: m[2] } }));
    return cleanResult((res.data as { photo?: unknown })?.photo);
  } catch (e) {
    rethrow(e);
  }
}

// ─── 영양성분표 사진 읽기(12/25) ────────────────────────────────────────────
// 음식 사진과 쓰임이 달라(숫자를 옮겨 적기) 동의를 따로 받는다. 서버 스위치(serverConfig/labelPhoto)가 꺼져 있으면 버튼이 없다
const LABEL_KEY = (uid: string) => `mt-label-consent-v1:${uid}`;
export const labelConsentText = () =>
  t('고른 영양성분표 사진이 외부 AI 서비스(Anthropic, 미국)로 전송되어 표에 적힌 숫자를 옮겨 적는 데에만 쓰입니다.\n\n사진은 저장하지 않으며, 내 음식에는 확인한 이름과 숫자만 남습니다.');

export async function askLabelConsent(): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  if ((await AsyncStorage.getItem(LABEL_KEY(uid)).catch(() => null)) === 'yes') return true;
  return new Promise<boolean>((resolve) => {
    showAlert('사진 전송 동의', labelConsentText(), [
      { text: '동의하지 않음', style: 'cancel', onPress: () => resolve(false) },
      { text: '동의', onPress: () => { AsyncStorage.setItem(LABEL_KEY(uid), 'yes').catch(() => {}); resolve(true); } },
    ]);
  });
}

let labelOn: boolean | null = null;
/** 영양성분표 읽기가 켜져 있나 — 앱을 켠 동안 한 번만 묻는다. 못 물었으면 이번에는 꺼짐 */
export async function labelEnabled(): Promise<boolean> {
  if (labelOn != null) return labelOn;
  try {
    const res = await askAgain(() => httpsCallable(functions, 'aiCoach', { timeout: 10_000 })({ label: {} }));
    labelOn = (res.data as { label?: { enabled?: unknown } })?.label?.enabled === true;
    return labelOn;
  } catch {
    return false;
  }
}

/** 영양성분표 사진 → 옮겨 적은 숫자. 표가 안 보이면 found: false */
export async function readLabel(dataUrl: string): Promise<LabelRead> {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error(t('사진을 읽지 못했어요. 다른 사진으로 다시 해 주세요.'));
  try {
    const res = await askAgain(() => httpsCallable(functions, 'aiCoach', { timeout: TIMEOUT_MS })({ label: { type: m[1], data: m[2] } }));
    return cleanLabel((res.data as { label?: unknown })?.label);
  } catch (e) {
    rethrow(e);
  }
}

/** 이름 · 양을 고친 항목을 표로 다시 계산(AI 없음 · 한도 안 씀) */
export async function relookupItems(items: MealEntryItem[]): Promise<PhotoResult> {
  try {
    const call = httpsCallable(functions, 'aiCoach', { timeout: 15_000 });
    const res = await askAgain(() => call({ mealLookup: items.map(({ n, q, u, k1, p1, sure }) => ({ n, q, u, k1, p1, sure })) }));
    return cleanResult((res.data as { photo?: unknown })?.photo);
  } catch (e) {
    rethrow(e);
  }
}

/**
 * 글로 기록(12/23) — 음식 이름 줄들('김치찌개', '계란 2개')을 서버 표로 계산한다(AI 없음 · 한도 없음 · 맥스가 아니어도 됨).
 * 서버에 닿지 않거나(오프라인 · 옛 서버) 표에 없는 이름은 0kcal 줄로 돌려준다 — 확인 카드에서 칼로리를 직접 넣는다.
 */
export async function lookupText(names: string[]): Promise<MealEntryItem[]> {
  return (await lookupTextResult(names)).items;
}

/** 서버 음식표에 없는 줄을 골라 담기의 브랜드 표에서 찾는다 — 표가 커서(2MB 안팎) 못 찾은 줄이 있을 때만 읽는다 */
function fromGuide(items: MealEntryItem[], lines: string[]): MealEntryItem[] {
  const missed = (x: MealEntryItem) => x.kcal === 0 && (x.miss === true || (x.miss === undefined && x.approx === true));
  const same = items.length === lines.length;
  if (!items.some(missed) && !(same && lines.some(saysBrand))) return items;
  const data = eatTable();
  return items.map((x, i) => {
    const line = same ? lines[i] : lines.find((l) => l.includes(x.n)) ?? x.n;
    if (!missed(x)) return same && saysBrand(line) ? guideItem(data, line) ?? x : x;
    return guideItem(data, line) ?? guideItem(data, x.n) ?? x;
  });
}

/**
 * lookupText 와 같되 서버에서 값을 못 불러왔는지(failed)를 같이 알려 준다(12/24) — 확인 카드가
 * '식품표에 없는 음식'과 '지금은 못 불러옴'을 가려 안내한다(전에는 연결이 끊겨도 '식품표에 없는 음식이에요'였다).
 */
export async function lookupTextResult(names: string[]): Promise<{ items: MealEntryItem[]; failed: boolean }> {
  const list = names.map((n) => n.trim()).filter(Boolean).slice(0, 12);
  if (!list.length) return { items: [], failed: false };
  const blank = (n: string): MealEntryItem => ({ n: n.slice(0, 40), q: 100, u: 'g', kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low' });
  try {
    const call = httpsCallable(functions, 'aiCoach', { timeout: 15_000 });
    const res = await askAgain(() => call({ mealText: list }));
    const items = cleanResult((res.data as { photo?: unknown })?.photo).items;
    return { items: fromGuide(items.length ? items : list.map(blank), list), failed: false };
  } catch {
    return { items: list.map(blank), failed: true };
  }
}

/** 적은 글을 음식 이름 줄들로 — utils/mealText.ts(화면들이 여기서 가져다 쓴다) */
export { splitFoods } from '../utils/mealText';

/** 기록 시각 'HH:MM'(기기 시각) */
export function mealClock(m: Pick<MealRecord, 'createdAt'>): string {
  const d = new Date(m.createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ─── 계산(양만 바꿀 때는 서버 없이) ────────────────────────────────────────
const SPREAD = { high: 0.15, mid: 0.25, low: 0.35 } as const;

export function withQty(i: MealEntryItem, q: number): MealEntryItem {
  return { ...i, q, kcal: Math.round(q * i.k1), p: Math.round(q * i.p1) };
}

export function sumItems(items: MealEntryItem[]): Pick<PhotoResult, 'kcal' | 'p' | 'lo' | 'hi'> {
  const kcal = items.reduce((a, b) => a + b.kcal, 0);
  const p = items.reduce((a, b) => a + b.p, 0);
  const w = items.reduce((a, b) => a + b.kcal * SPREAD[b.sure ?? 'mid'] * (b.approx ? 1.3 : 1), 0);
  return { kcal, p, lo: Math.max(0, Math.round((kcal - w) / 10) * 10), hi: Math.round((kcal + w) / 10) * 10 };
}

/** 지금 시각으로 끼니 이름 */
export function mealOfNow(d = new Date()): string {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 10.5) return '아침';
  if (h >= 10.5 && h < 15) return '점심';
  if (h >= 17 && h < 21) return '저녁';
  return '간식';
}

export const MEAL_SLOTS = ['아침', '점심', '저녁', '간식'] as const;

// ─── 저장 ──────────────────────────────────────────────────────────────────
const cleanItems = (items: MealEntryItem[]) => items.slice(0, 12).map(({ n, q, u, kcal, p, k1, p1, approx, sure, x, xe, us }) => ({
  n: n.trim().slice(0, 40), q, u, kcal: Math.max(0, Math.round(kcal)), p: Math.max(0, Math.round(p)), k1, p1,
  ...(approx ? { approx: true } : {}), ...(sure ? { sure } : {}), ...nutFields({ x, xe }), ...unitFields({ us, u }),
}));

/**
 * 새 기록. date 를 주면 그 날짜의 기록으로(지난 날 채우기, 12/23) — 시각은 지금 시각을 그 날짜에 붙인다.
 */
export async function saveMeal(
  userId: string, t0: string, items: MealEntryItem[], src: MealRecord['src'] = 'photo', date?: string,
): Promise<{ record: MealRecord; queued: boolean }> {
  const now = new Date();
  const today = localDate();
  let createdAt = now.toISOString();
  if (date && date !== today && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, mo, d] = date.split('-').map(Number);
    createdAt = new Date(y, mo - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds()).toISOString();
  }
  const sum = sumItems(items);
  const clean = cleanItems(items);
  const record: MealRecord = { userId, date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today, createdAt, t: t0, items: clean, ...sum, src };
  const id = stableDocId(userId, createdAt);
  try {
    await writeMeal(record);
    return { record: { id, ...record }, queued: false };
  } catch (e) {
    // queued 면 부른 쪽이 mealSync.queueMealSave 로 기기 대기열에 넣는다(12/21 — SDK 큐는 메모리라 앱을 닫으면 사라졌다)
    if (e instanceof SaveTimeout) return { record: { id, ...record }, queued: true };
    throw e;
  }
}

/** 기록 고치기(12/23) — 끼니 · 음식 · 양. 같은 문서를 덮어쓴다(기록 시각 · 날짜는 그대로) */
export async function updateMeal(
  m: MealRecord, t0: string, items: MealEntryItem[],
): Promise<{ record: MealRecord; queued: boolean }> {
  const id = m.id ?? stableDocId(m.userId, m.createdAt);
  const record: MealRecord = { userId: m.userId, date: m.date, createdAt: m.createdAt, t: t0, items: cleanItems(items), ...sumItems(items), src: m.src };
  try {
    await withTimeout(setDoc(doc(db, 'meals', id), record));
    return { record: { id, ...record }, queued: false };
  } catch (e) {
    if (e instanceof SaveTimeout) return { record: { id, ...record }, queued: true };
    throw e;
  }
}

/** 한 끼 문서 쓰기 — 같은 createdAt 이면 같은 문서라 다시 올려도 중복이 없다. 실패 · 타임아웃(SaveTimeout)은 던진다 */
export async function writeMeal(m: MealRecord): Promise<void> {
  const { id, ...body } = m;
  await withTimeout(setDoc(doc(db, 'meals', id ?? stableDocId(m.userId, m.createdAt)), body));
}

export async function deleteMeal(m: MealRecord): Promise<void> {
  await withTimeout(deleteDoc(doc(db, 'meals', m.id ?? stableDocId(m.userId, m.createdAt))));
}

/**
 * 최근 기록(서버) — 식단 탭을 열 때 기기 기록과 맞춘다. 서버 답으로 기기 값을 덮으므로 getDocsFromServer
 * (오프라인에서 getDocs 는 빈 결과를 줘 기기 기록이 지워진다). 못 올린 저장 · 지우기와 읽는 사이 한 일은 살린다(utils/mealMerge.ts mergeMeals).
 * local() 은 부를 때마다 '지금'의 기기 기록과 대기 표시를 준다 — 읽기 시작할 때와 답이 왔을 때 두 번 본다(12/25).
 */
export async function syncMeals(
  userId: string, local: () => { meals: MealRecord[]; marks: MealMarks }, limitCount = MEAL_READ_MAX,
): Promise<MealRecord[] | null> {
  try {
    const before = local();
    const q = query(collection(db, 'meals'), where('userId', '==', userId), orderBy('createdAt', 'desc'), fsLimit(limitCount));
    const snap = await getDocsFromServer(q);
    const fresh = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealRecord, 'id'>) }));
    const now = local();
    return mergeMeals(userId, fresh, before.meals, now.meals, {
      saves: new Map([...before.marks.saves, ...now.marks.saves]),
      dels: new Set([...before.marks.dels, ...now.marks.dels]),
    });
  } catch {
    return null;
  }
}

/** 지난달 식단(내 기록 달력) — 보기만 한다. 한 달은 많아야 300건. 못 읽으면 던진다 */
export async function getMealsBetween(userId: string, from: string, to: string): Promise<MealRecord[]> {
  const snap = await withTimeout(getDocsFromServer(query(collection(db, 'meals'), where('userId', '==', userId), where('createdAt', '>=', from), where('createdAt', '<', to), orderBy('createdAt', 'desc'), fsLimit(400))));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealRecord, 'id'>) }));
}

/** 하루에 이보다 많이 적지는 않는다 — 오늘 것만 읽을 때의 상한 */
const DAY_READ_MAX = 40;

/**
 * 오늘 적은 것만 서버와 맞춘다(12/28) — 다른 기기에서 적은 끼니가 식단 탭을 열기 전에는 오늘 · 코치 탭의 '먹은 양'에 없었다.
 * 운동 기록 · 체중과 같은 때(켤 때 · 30분 넘게 뒤 돌아올 때, session.refreshData)에 읽는다. 오늘 몇 건만 읽어 싸다.
 * 지난 날들은 그대로 식단 탭이 맞춘다. 읽지 못하면 null.
 */
export async function syncMealsToday(
  userId: string, local: () => { meals: MealRecord[]; marks: MealMarks }, at = new Date(),
): Promise<MealRecord[] | null> {
  try {
    const from = new Date(at.getFullYear(), at.getMonth(), at.getDate()).toISOString();
    const before = local();
    const q = query(collection(db, 'meals'), where('userId', '==', userId), where('createdAt', '>=', from), orderBy('createdAt', 'desc'), fsLimit(DAY_READ_MAX));
    const snap = await getDocsFromServer(q);
    // 다 읽지 못했으면 그만둔다 — 빠진 끼니를 다른 기기에서 지운 것으로 볼 수 있다
    if (snap.docs.length >= DAY_READ_MAX) return null;
    const fresh = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealRecord, 'id'>) }));
    const now = local();
    return mergeMealsSince(userId, from, fresh, before.meals, now.meals, {
      saves: new Map([...before.marks.saves, ...now.marks.saves]),
      dels: new Set([...before.marks.dels, ...now.marks.dels]),
    });
  } catch {
    return null;
  }
}
