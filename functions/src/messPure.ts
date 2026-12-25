/**
 * 부대 식단 — 이름 다듬기 · 읽기 · 성분 붙이기(순수 함수, npm test 로 돈다). 받기 · 저장 · 콜러블은 mess.ts. (2026-12-25)
 */
import { findFood } from './foodDb';
import { foodNut, nutPerUnit, NUT_KEYS, NutKey, NutVals } from './foodNut';

/** [공개 시트 번호, 부대 이름] — 이용허락범위 제한 없음 · 제0유형이고 이번 달 식단이 있는 곳(12/23 확인). 제5322부대(OA-9553)는 끼니마다 한 줄만 올라와 합계가 틀려 뺐다 */
export const MESS_UNITS: [string, string][] = [
  ['OA-9552', '제5021부대'], ['OA-9580', '제5861부대'], ['OA-9556', '제6335부대'], ['OA-9579', '제6685부대'],
  ['OA-9551', '제3389부대'], ['OA-9555', '제7461부대'], ['OA-9559', '제8623부대'], ['OA-9560', '제8902부대'], ['OA-9561', '제9030부대'],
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

export interface MessItem { n: string; kcal: number; /** 추정 단백질(g) — 같은 이름 음식을 못 찾으면 없다 */ p?: number; x?: NutVals; xe?: NutKey[] }

/**
 * 급식에만 쓰는 이름 → 같은 음식. 이름 그대로 맞는 음식이 없을 때만 본다 —
 * '우삼겹버섯볶음'이 이름 끝의 '버섯볶음' 값(단백질 적음)이 되거나, '돈육마늘간장볶음'이 아예 비지 않게.
 */
const SAME: [RegExp, string][] = [
  [/(소시지|비엔나|프랑크).*(볶음|조림|구이)/, '소시지볶음'],
  [/스크램블|오믈렛/, '스크램블드에그'],
  [/(우삼겹|쇠고기|소고기|우육|차돌).*볶음/, '소고기볶음'],
  [/(돈육|돼지고기|제육|대패).*(볶음|불고기|조림)/, '제육볶음'],
  [/(닭|치킨).*(볶음|조림)|닭꼬치/, '닭갈비'],
  [/떡갈비/, '떡갈비'], [/너비아니/, '너비아니'], [/랑땡/, '동그랑땡'], [/미트볼/, '미트볼'], [/(오징어|주꾸미|쭈꾸미|낙지).*볶음/, '오징어볶음'],
  [/어묵.*(볶음|조림)/, '어묵볶음'], [/연두부/, '연두부'], [/두부.*(양념|구이|부침)/, '두부'], [/콘치즈/, '콘치즈'], [/청포묵/, '청포묵무침'], [/도토리묵/, '도토리묵'],
  [/^맛김/, '조미김'], [/[사샤]인머스[켓캣]/, '샤인머스캣'], [/참다래/, '키위'], [/시리얼/, '시리얼'], [/^(청량음료|탄산음료|코카콜라음료)/, '탄산음료'], [/(국물|장국)$/, '장국'],
];
function sameFood(n: string) {
  const d = findFood(n);
  if (d?.exact) return d;
  const to = SAME.find(([re]) => re.test(n))?.[1];
  return (to ? findFood(to) : undefined) ?? d;
}

/** 한 사람 몫으로 보는 가장 큰 무게(g) — 국 · 탕 한 그릇 */
const MAX_SERVING_G = 700;

/** 메뉴 하나에 성분을 붙인다 — 열량은 식단표 값 그대로, 나머지는 같은 음식의 '열량 대비' 비율 */
export function messItem([n, kcal]: [string, number]): MessItem {
  const d = sameFood(n);
  if (!d || !(d.kcal > 0)) return { n, kcal };
  // 기름진 고기가 든 국은 열량만으로 되짚으면 꼬리곰탕 한 그릇이 2kg(단백질 91g)이 된다 — 한 그릇은 700g 까지만
  const grams = Math.min((kcal / d.kcal) * 100, MAX_SERVING_G);
  const x = nutPerUnit(foodNut(d), grams);
  return {
    n, kcal, p: Number(((d.p * grams) / 100).toFixed(1)),
    ...(x && Object.keys(x).length ? { x, xe: NUT_KEYS.filter((k) => x[k] != null) } : {}),
  };
}
