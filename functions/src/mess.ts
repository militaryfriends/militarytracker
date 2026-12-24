/**
 * 군 급식 한 번에 담기 콜러블(2026-12-25) — 골라 담기의 '부대 식단'.
 *
 * 기본은 꺼짐 — Firestore serverConfig/mess { enabled: true } 문서가 있어야 켜진다(없으면 { enabled: false }, 앱은 칸을 보이지 않는다).
 *
 * 자료: 국방부 공개 식단(opendata.mnd.go.kr, 열쇠 없음). 부대마다 이용 조건이 다르다 — '제한 없음 · 자유이용(제0유형)' 부대만 넣었다(MESS_UNITS).
 *  '출처표시 · 변경금지(제3유형)' 부대는 이름을 다듬고 성분을 붙이는 것이 '변경'일 수 있어 넣지 않는다. 조건은 공공데이터포털에서 12/23 에 확인.
 * 값: 메뉴별 열량은 식단표에 적힌 그대로. 단백질 · 탄수화물 · 지방 · 나트륨 …은 식단표에 없어, 같은 이름 음식(foodDb)의 열량 대비 비율로 추정한다(xe).
 * 받는 법: 물어볼 때 받아 하루 동안 Firestore messMenu/{부대} 에 둔다. 못 받으면 전에 받아 둔 것을 준다.
 * 누가 어느 부대를 골랐는지는 저장하지도, 로그에 적지도 않는다.
 */
import { onCall, CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { db, requireAuth } from './entitlement';
import { COLS, DAY, MESS_UNITS, messItem, parseMess, type MessDays, type MessItem, type MessSlot } from './messPure';

const opts = { region: 'asia-northeast3', maxInstances: 5, timeoutSeconds: 40, memory: '512MiB' as const };

const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
const BASE = 'https://opendata.mnd.go.kr/openinf';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; MilitaryTracker)' };

/** 공개 시트의 화면을 열어 숨은 칸을 읽고, 화면의 JSON 버튼과 같은 주소로 받는다 */
async function fetchUnit(id: string): Promise<unknown> {
  const page = `${BASE}/sheetview2.jsp?infId=${id}`;
  const html = await (await fetch(page, { headers: UA, signal: AbortSignal.timeout(10_000) })).text();
  const form = new URLSearchParams();
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) {
    if (!form.has(m[1])) form.set(m[1], m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  }
  if (form.get('infId') !== id) throw new Error('form');
  const res = await fetch(`${BASE}/opencom/down2json.jsp`, { method: 'POST', body: form, headers: { ...UA, Referer: page }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`http ${res.status}`);
  return JSON.parse(await res.text());
}

const FRESH_MS = 24 * 3600_000;
/** 못 받았으면 이만큼은 다시 시도하지 않는다 — 사이트가 멈췄을 때 부를 때마다 기다리지 않게 */
const RETRY_MS = 15 * 60_000;
interface Saved { at: number; tried?: number; days: MessDays }
const mem = new Map<string, Saved>();

async function unitDays(id: string): Promise<Saved | null> {
  const now = Date.now();
  let cur = mem.get(id) ?? null;
  const ref = db.collection('messMenu').doc(id);
  if (!cur || now - cur.at > FRESH_MS) {
    const d = (await ref.get()).data() as { at?: number; tried?: number; json?: string } | undefined;
    if (d?.json && (!cur || (d.at ?? 0) > cur.at)) cur = { at: d.at ?? 0, tried: d.tried, days: JSON.parse(d.json) as MessDays };
  }
  if (cur && now - cur.at <= FRESH_MS) { mem.set(id, cur); return cur; }
  if (cur?.tried && now - cur.tried < RETRY_MS) return cur;
  try {
    const days = parseMess(await fetchUnit(id), ymd(now - 8 * 86400_000), ymd(now + 40 * 86400_000));
    if (!Object.keys(days).length && cur && Object.keys(cur.days).length) throw new Error('empty');
    cur = { at: now, days };
    mem.set(id, cur);
    await ref.set({ at: now, json: JSON.stringify(days) });
  } catch (e) {
    logger.warn('mess fetch', { unit: id, err: String((e as Error)?.message ?? e).slice(0, 80) });
    if (cur) { cur = { ...cur, tried: now }; mem.set(id, cur); }
  }
  return cur;
}

export interface MessAnswer {
  enabled: boolean;
  units?: [string, string][];
  /** 고른 부대의 그날 식단. 그날 자료가 없으면 빈 묶음 */
  day?: Partial<Record<MessSlot, MessItem[]>>;
  /** 이 부대 식단이 있는 마지막 날 */
  until?: string;
}

export const messMenu = onCall(opts, async (req: CallableRequest<{ unit?: string; date?: string }>): Promise<MessAnswer> => {
  requireAuth(req);
  const cfg = (await db.collection('serverConfig').doc('mess').get()).data();
  if (cfg?.enabled !== true) return { enabled: false };
  const unit = String(req.data?.unit ?? '');
  if (!unit) return { enabled: true, units: MESS_UNITS };
  if (!MESS_UNITS.some(([id]) => id === unit)) throw new HttpsError('invalid-argument', '공개된 부대가 아닙니다.');
  const date = DAY.exec(String(req.data?.date ?? ''))?.[1] ?? ymd(Date.now());
  const saved = await unitDays(unit);
  if (!saved) throw new HttpsError('unavailable', '식단을 받지 못했습니다.');
  const src = saved.days[date] ?? {};
  const day: MessAnswer['day'] = {};
  for (const [slot] of COLS) if (src[slot]?.length) day[slot] = src[slot]!.map(messItem);
  const all = Object.keys(saved.days).sort();
  return { enabled: true, units: MESS_UNITS, day, ...(all.length ? { until: all[all.length - 1] } : {}) };
});
