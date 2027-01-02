/**
 * 군 급식 한 번에 담기 콜러블(2026-12-25) — 골라 담기의 '부대 식단'.
 *
 * 기본은 꺼짐 — Firestore serverConfig/mess { enabled: true } 문서가 있어야 켜진다(없으면 { enabled: false }, 앱은 칸을 보이지 않는다).
 *
 * 자료: 국방부 공개 식단(opendata.mnd.go.kr, 열쇠 없음). 부대마다 이용 조건이 다르다 — '제한 없음 · 자유이용(제0유형)' 부대만 넣었다(MESS_UNITS).
 *  '출처표시 · 변경금지(제3유형)' 부대는 이름을 다듬고 성분을 붙이는 것이 '변경'일 수 있어 넣지 않는다. 조건은 공공데이터포털에서 12/23 에 확인.
 * 값: 메뉴별 열량은 식단표에 적힌 그대로. 단백질 · 탄수화물 · 지방 · 나트륨 …은 식단표에 없어, 같은 이름 음식(foodDb)의 열량 대비 비율로 추정한다(xe).
 * 받는 법: 국방부 사이트는 구글 클라우드에서 오는 접속에 답하지 않는다(12/25 운영에서 확인 — 10초 뒤 끊김, 맥에서는 0.3초).
 *  그래서 서버는 사이트를 부르지 않는다. 관리자 폰이 앱을 켤 때 받아 Firestore messMenu/{부대} { at, json } 에 올린다(앱 services/messFeed.ts, 2027-01-02).
 *  배포에 같이 든 functions/data/mess.json(국내 PC 에서 `npm run mess:update`)은 그것이 없을 때의 밑천이다 — 둘 중 새로 받은 쪽(at)을 쓴다.
 *  오늘 이후 식단이 없는 부대는 목록에서 뺀다. 모두 없으면 앱에 칸이 나오지 않는다.
 * 누가 어느 부대를 골랐는지는 저장하지도, 로그에 적지도 않는다.
 */
import { onCall, CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { readFileSync } from 'fs';
import { join } from 'path';
import { db, requireAuth } from './entitlement';
import { COLS, DAY, MESS_UNITS, lastDay, messItem, newerMess, type MessItem, type MessSaved, type MessSlot } from './messPure';

const opts = { region: 'asia-northeast3', maxInstances: 5, timeoutSeconds: 20, memory: '512MiB' as const };

const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/** 배포에 같이 들어 있는 식단 — 만드는 곳 scripts/mess-fetch.cjs */
let bundled: Record<string, MessSaved> | null = null;
const bundle = (): Record<string, MessSaved> => (bundled ??= JSON.parse(readFileSync(join(__dirname, '..', 'data', 'mess.json'), 'utf8')) as Record<string, MessSaved>);

/** Firestore 에 더 새로 넣어 둔 것이 있는지는 한 시간에 한 번만 본다 */
const LOOK_MS = 3600_000;
let looked: { at: number; units: Record<string, MessSaved> } | null = null;

async function allUnits(): Promise<Record<string, MessSaved>> {
  const now = Date.now();
  if (looked && now - looked.at < LOOK_MS) return looked.units;
  const base = bundle();
  const snaps = await db.getAll(...MESS_UNITS.map(([id]) => db.collection('messMenu').doc(id)));
  const units: Record<string, MessSaved> = {};
  for (const s of snaps) {
    const best = newerMess(base[s.id], s.data());
    if (best) units[s.id] = best;
  }
  looked = { at: now, units };
  return units;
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
  const all = await allUnits();
  const today = ymd(Date.now());
  const units = MESS_UNITS.filter(([id]) => lastDay(all[id]) >= today);
  const unit = String(req.data?.unit ?? '');
  if (!unit) return { enabled: true, units };
  if (!MESS_UNITS.some(([id]) => id === unit)) throw new HttpsError('invalid-argument', '공개된 부대가 아닙니다.');
  const date = DAY.exec(String(req.data?.date ?? ''))?.[1] ?? today;
  const src = all[unit]?.days[date] ?? {};
  const day: MessAnswer['day'] = {};
  for (const [slot] of COLS) if (src[slot]?.length) day[slot] = src[slot]!.map(messItem);
  const until = lastDay(all[unit]);
  return { enabled: true, units, day, ...(until ? { until } : {}) };
});
