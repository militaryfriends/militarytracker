// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/messSheet.ts. 고친 뒤 npm run engine:sync
/**
 * 부대 식단 — 국방부 공개 시트를 받고 읽는 부분(순수 함수). 앱 · 서버 · 맥의 받기 명령이 같은 것을 쓴다(engine-sync 로 서버에 복사).
 *
 * 국방부 사이트(opendata.mnd.go.kr)는 국내 인터넷에만 답한다. 구글 클라우드에서 도는 우리 서버는 받지 못한다(12/25 확인).
 * 그래서 관리자 폰이 앱을 켤 때 받아 Firestore messMenu/{부대} 에 올린다(services/messFeed.ts, 1/2 대표 "네가 자동 최신화해줬으면").
 * 급할 때는 맥에서 `npm run mess:update`(scripts/mess-fetch.cjs).
 */

/** [공개 시트 번호, 부대 이름] — 이용허락범위 제한 없음 · 제0유형이고 이번 달 식단이 있는 곳(12/23 확인). 제5322부대(OA-9553)는 끼니마다 한 줄만 올라와 합계가 틀려 뺐다 */
export const MESS_UNITS: [string, string][] = [
  ['OA-9552', '제5021부대'], ['OA-9580', '제5861부대'], ['OA-9556', '제6335부대'], ['OA-9579', '제6685부대'], // i18n-skip
  ['OA-9551', '제3389부대'], ['OA-9555', '제7461부대'], ['OA-9559', '제8623부대'], ['OA-9560', '제8902부대'], ['OA-9561', '제9030부대'], // i18n-skip
].sort((a, b) => a[1].localeCompare(b[1], 'ko')) as [string, string][];

/** b 아침 · l 점심 · d 저녁 · x 증식 · 특식 */
export type MessSlot = 'b' | 'l' | 'd' | 'x';
export const COLS: [MessSlot, string][] = [['b', 'brst'], ['l', 'lunc'], ['d', 'dinr'], ['x', 'adspcfd']];
/** 저장하는 모양 — 날짜 → 끼니 → [이름, 열량] */
export type MessDays = Record<string, Partial<Record<MessSlot, [string, number][]>>>;

/** 부대 하나의 식단과 받은 때 — functions/data/mess.json · Firestore messMenu/{부대}(days 를 json 글자로) */
export interface MessSaved { at: number; days: MessDays }

/** 배포에 든 것과 Firestore 에 넣어 둔 것 중 새로 받은 쪽. Firestore 값이 깨졌으면 배포에 든 것 */
export function newerMess(base: MessSaved | undefined, doc: unknown): MessSaved | null {
  const d = (doc && typeof doc === 'object' ? doc : {}) as { at?: unknown; json?: unknown };
  const at = Number(d.at);
  if (typeof d.json === 'string' && at > (base?.at ?? 0)) {
    try {
      const days = JSON.parse(d.json) as MessDays;
      if (days && typeof days === 'object' && Object.keys(days).length) return { at, days };
    } catch { /* 아래에서 배포에 든 것 */ }
  }
  return base ?? null;
}

/** 식단이 있는 마지막 날('YYYY-MM-DD'). 없으면 '' */
export const lastDay = (m?: MessSaved | null): string => Object.keys(m?.days ?? {}).sort().pop() ?? '';

/** 메뉴 이름 다듬기 — 알레르기 번호 · 조달 표기를 뗀다. '우유(백색우유(200ML,연간))(02)' → '백색우유', '가공우유(딸기맛)' → '가공우유(딸기맛)' */
export function cleanMenu(raw: unknown): string {
  let s = String(raw ?? '').normalize('NFKC').replace(/\((\d{1,2})\)/g, '').replace(/\s+/g, ' ').trim();
  const inner = /^우유\s*\((.+)\)$/.exec(s);
  if (inner) s = inner[1];
  for (let i = 0; i < 4; i++) {
    const t = s.replace(/\(([^()]*)\)/g, (m, x: string) => (/맛$/.test(x.trim()) ? `〔${x.trim()}〕` : ' '));
    if (t === s) break;
    s = t;
  }
  s = s.replace(/[()]/g, ' ').replace(/〔/g, '(').replace(/〕/g, ')').replace(/\s+/g, ' ').replace(/\s+\(/g, '(').trim();
  // '해태에이치티비,갈아만든배,238ml' — 회사 · 상품 · 용량. 상품 이름만
  const parts = s.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) s = parts.length > 2 && /\d\s*(ml|g|l|kg)$/i.test(parts[parts.length - 1]) ? parts[parts.length - 2] : parts[0];
  return /[가-힣a-zA-Z]/.test(s) ? s.slice(0, 30) : '';
}

export const DAY = /^(\d{4}-\d{2}-\d{2})/;

/** 공개 시트 JSON → 날짜별 메뉴. from ~ to 사이만, 이름 · 열량이 있는 줄만, 같은 끼니의 같은 줄은 하나로 */
export function parseMess(body: unknown, from: string, to: string): MessDays {
  const rows = Array.isArray(body) ? body : (body && typeof body === 'object' ? (body as { DATA?: unknown }).DATA : null);
  const out: MessDays = {};
  if (!Array.isArray(rows)) return out;
  for (const r of rows as Record<string, unknown>[]) {
    const day = DAY.exec(String(r?.dates ?? ''))?.[1];
    if (!day || day < from || day > to) continue;
    for (const [slot, col] of COLS) {
      const n = cleanMenu(r[col]);
      const kcal = Math.round(parseFloat(String(r[`${col}_cal`] ?? '').replace(/,/g, '')));
      if (!n || !(kcal > 0) || kcal > 3000) continue;
      const list = ((out[day] ??= {})[slot] ??= []);
      if (!list.some((x) => x[0] === n && x[1] === kcal)) list.push([n, kcal]);
    }
  }
  return out;
}

const DAY_MS = 86400_000;
/** 한국 날짜 'YYYY-MM-DD' */
export const kstDay = (ms: number): string => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

const BASE = 'https://opendata.mnd.go.kr/openinf';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; MilitaryTracker)' };
const plain = (v: string): string => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 공개 시트 화면의 숨은 칸 → 보낼 글. 다른 화면(점검 안내 등)이면 null */
export function sheetForm(html: string, id: string): string | null {
  const form = new Map<string, string>();
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) if (!form.has(m[1])) form.set(m[1], plain(m[2]));
  if (form.get('infId') !== id) return null;
  return [...form].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

/** 앱 · Node 의 fetch 를 시간 제한과 함께 감싼 것 */
export type SheetGet = (url: string, init: { method?: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

/** 부대 하나의 식단 — 화면을 열어 숨은 칸을 읽고, 화면의 JSON 버튼과 같은 주소로 받는다. 지난 여드레 ~ 앞으로 70일 */
export async function fetchSheet(id: string, now: number, get: SheetGet): Promise<MessDays> {
  const page = `${BASE}/sheetview2.jsp?infId=${id}`;
  const view = await get(page, { headers: HEADERS });
  const body = view.ok ? sheetForm(await view.text(), id) : null;
  if (!body) throw new Error(`공개 시트 화면을 읽지 못함(${view.status})`); // i18n-skip
  const res = await get(`${BASE}/opencom/down2json.jsp`, { method: 'POST', headers: { ...HEADERS, Referer: page, 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body });
  if (!res.ok) throw new Error(`http ${res.status}`); // i18n-skip
  const days = parseMess(JSON.parse(await res.text()), kstDay(now - 8 * DAY_MS), kstDay(now + 70 * DAY_MS));
  if (!Object.keys(days).length) throw new Error('식단이 비어 있음'); // i18n-skip
  return days;
}

/** Firestore messMenu/{부대} 문서 → 받아 둔 것 */
export const savedMess = (doc: unknown): MessSaved | null => newerMess(undefined, doc);

/** 지금 새로 받을까 — 없으면 받는다. 하루에 한 번까지, 이레가 지났거나 식단이 이레 안에 끝나면(다음 달 것은 월말 ~ 월초에 올라온다) */
export function needMess(s: MessSaved | null, now: number): boolean {
  if (!s) return true;
  const age = now - s.at;
  return age >= 20 * 3600_000 && (age >= 7 * DAY_MS || lastDay(s) < kstDay(now + 7 * DAY_MS));
}

/**
 * 받은 것을 저장할 모양으로. 오늘 뒤의 식단이 없으면 저장하지 않는다(null).
 * 같은 날은 새로 받은 것으로, 새로 받은 데 없는 날은 전에 받은 것을 남긴다 — 국방부가 잠깐 일부만 내보내도 있던 날이 사라지지 않게.
 */
export function mergeMess(old: MessSaved | null, got: MessDays, now: number): MessSaved | null {
  const from = kstDay(now - 8 * DAY_MS);
  const days = Object.fromEntries(Object.entries({ ...(old?.days ?? {}), ...got }).filter(([d]) => d >= from).sort(([a], [b]) => (a < b ? -1 : 1)));
  const next: MessSaved = { at: now, days };
  return lastDay(next) >= kstDay(now) ? next : null;
}

/** 관리자 탭에 보일 것 — 오늘 식단이 있는 부대 수 · 가장 멀리 있는 날 · 마지막으로 받은 때 */
export function messState(all: readonly (MessSaved | null)[], now: number): { units: number; until: string; at: number } {
  const live = all.filter((s): s is MessSaved => !!s && lastDay(s) >= kstDay(now));
  return { units: live.length, until: live.map(lastDay).sort().pop() ?? '', at: Math.max(0, ...all.map((s) => s?.at ?? 0)) };
}
