/**
 * 다른 앱 기록 가져오기 · 지난 운동 적기(2027-01-02) — 읽은 것(importText.ts · 서버 workoutPhoto)을 우리 기록으로 바꾼다. 순수 함수(시험 importLog0102.test.ts).
 *  · 종목 이름은 우리 종목표 · 별명과 똑같을 때만 저절로 맞춘다. 비슷한 것은 '확인'으로 보여 주고, 없는 것은 회원이 고르거나 뺀다
 *  · 숫자는 적힌 그대로다. 지어내거나 채우지 않는다. 파운드만 kg 으로 바꾼다
 *  · 가져온 기록의 createdAt 은 그 운동을 한 날이다 — 달력 · '지난 기록' · 무게 제안이 그대로 이어진다
 */
import { CARDIO_DAY_IDX, cardioById, clampVal, type CardioVals } from '../data/cardio';
import { ALL_EX, exById, isNoLoad, PART_LABEL, type Part } from '../data/exercises';
import type { LoggedExercise, SetDetail, UserStats, WorkoutLog } from '../types';
import { t } from '../i18n';
import { cardioOnly, exByName, exFind, exNear } from './exSearch';
import { datesIn, type RawCardio, type RawDay, type RawEx, type RawSet, type WhenBits } from './importText';
import { loggedEx } from './logMake';
import { LOG_MAX_EX, LOG_MAX_SETS, MAX_SETS_PER_EX } from './logSplit';
import { bestSet, isTimed, nextStats, setScore } from './stats';

type NewLog = Omit<WorkoutLog, 'id'>;

// ─── 종목 이름 맞추기 ──────────────────────────────────────────────────────
/** same: 이름이 똑같다 · near: 비슷해서 확인이 필요하다 · cardio: 유산소라 아직 옮기지 않는다 · none: 모르는 종목 */
export interface ExMatch { id: string | null; how: 'same' | 'near' | 'cardio' | 'none' }

/* i18n-skip — 다른 앱이 쓰는 이름 */
const GEAR = ['바벨', '덤벨', '케이블', '머신', '스미스머신', '스미스', '케틀벨', '밴드', '맨몸', 'EZ바', 'barbell', 'dumbbell', 'cable', 'machine', 'smith machine', 'kettlebell', 'band', 'bodyweight', 'ez bar', 'ez-bar', 'assisted', 'weighted', 'plate', 'trap bar', 'lever', 'suspension']; // i18n-skip
const PLACE = '(?:가슴|등|어깨|하체|다리|팔|이두|삼두|전완|복근|코어|둔근|엉덩이|승모|전신|역도|기타|chest|back|shoulders?|legs?|arms?|biceps?|triceps?|core|abs|glutes?|full body)'; // i18n-skip
const PLACE_HEAD = new RegExp(`^${PLACE}\\s*[|｜:·•]\\s*`, 'i'), PLACE_TAIL = new RegExp(`\\s*[([]\\s*${PLACE}\\s*[)\\]]$`, 'i');
/** 이름을 적는 여러 모양 — 'Bench Press (Barbell)' 은 'Barbell Bench Press' 로도 읽는다. loose: 덧붙인 말('- Close Grip')을 떼어 낸 것이라 확인이 필요하다 */
function shapes(name: string): { exact: string[]; loose: string[] } {
  let s = name.replace(/\s+/g, ' ').replace(/^[\d.)\s]+(?=[^\d\s도])/, '').trim();
  // 기구를 뒤에 붙이는 앱 — '벤치 프레스: 바벨' · 'Bench Press · Barbell' · 'Deadlift, Barbell' 은 '(바벨)' 과 같다
  const by = /^(.+?)\s*[:：·•,|]\s*([^:：·•,|]+)$/.exec(s);
  if (by && GEAR.some((g) => g.toLowerCase() === by[2].trim().toLowerCase().replace(/s$/, ''))) s = `${by[1]} (${by[2].trim().replace(/([a-z])s$/i, '$1')})`;
  // '하체 | 바벨 백스쿼트'(번핏) · '벤치 프레스 (가슴)'(셀핏) — 부위는 이름이 아니다
  s = s.replace(PLACE_HEAD, '').replace(PLACE_TAIL, '').trim() || s;
  // '플랫 벤치프레스' = 벤치프레스 · 'Sled 45° Leg Press' = 레그프레스 · '스미스 스쿼트' = 스미스머신 스쿼트. 기구가 없는 이름에서 '플랫'만 떼면 덤벨이 바벨이 되지 않는다
  s = s.replace(/^(?:flat|플랫)\s+(?=.*(?:press|fly|flye|bench|프레스|플라이|벤치))|\bsled\s+(?=.*(?:press|squat))|\b45\s*(?:°|도|degrees?)\s*/gi, '').replace(/스미스(?!\s*머신)/g, '스미스머신').replace(/\bsmith(?! machine)\b/gi, 'Smith Machine').trim() || s; // i18n-skip
  const out = [s];
  const loose: string[] = [];
  const m = /^(.*?)\s*[([]([^)\]]+)[)\]]\s*(.*)$/.exec(s);
  const body = m ? [m[1], m[3]].filter(Boolean).join(' ').trim() : s;
  const tail = m?.[2].trim() ?? '';
  // 괄호를 떼면 다른 종목일 수 있다 — 그 기구로 하는 종목일 때만 같은 것으로 친다(withoutGear)
  const say = (b: string) => { if (tail) { out.push(`${tail} ${b}`, `${b} ${tail}`); loose.push(b); } else if (b !== s) out.push(b); };
  say(body);
  const dash = body.split(/\s+[-–]\s+/);
  if (dash.length === 2) {
    say(`${dash[1]} ${dash[0]}`);
    if (tail) out.push(`${dash[1]} ${tail} ${dash[0]}`);
    loose.push(tail ? `${tail} ${dash[0]}` : dash[0], dash[0]);
  }
  // 낱말 순서만 다른 것 — 네 낱말까지
  for (const x of [...out]) {
    const w = x.split(' ');
    if (w.length < 2 || w.length > 4) continue;
    for (let i = 0; i < w.length; i++) { const rest = [...w.slice(0, i), ...w.slice(i + 1)]; out.push([w[i], ...rest].join(' '), [...rest, w[i]].join(' ')); }
    if (w.length === 4) out.push([w[2], w[3], w[0], w[1]].join(' '));
  }
  const uniq = (l: string[]) => [...new Set(l.map((x) => x.trim()).filter(Boolean))];
  return { exact: uniq(out), loose: uniq(loose) };
}
/* i18n-skip — 적힌 기구 → 종목표의 기구 */
const KIND: readonly (readonly [RegExp, string])[] = [
  [/스미스\s?머신|스미스|smith(?: machine)?/i, 'sm'], [/바벨|barbell|ez\s?바|ez[ -]?bar/i, 'bb'], [/덤벨|dumbbell/i, 'db'], [/케이블|cable/i, 'cb'], [/머신|machine|lever/i, 'mc'], [/맨몸|bodyweight/i, 'bw'], [/밴드|\bband(?:ed)?\b/i, 'band'], [/케틀벨|kettlebell/i, 'kb'], // i18n-skip
];
const kindIn = (name: string) => KIND.find(([re]) => re.test(name));
/** 그 기구로 하는 종목에 기구 이름을 덧붙인 것 — '머신 레그 익스텐션' · '바벨 데드리프트' · '라잉 바벨 트라이셉스 익스텐션' */
function withoutGear(name: string): string | null {
  const hit = kindIn(name);
  if (!hit) return null;
  const id = exByName(name.replace(hit[0], ' ').replace(/\s+/g, ' ').trim());
  const e = id ? exById(id) : undefined;
  return e && (e.eq as string[]).includes(hit[1]) ? e.id : null;
}
/** 이름은 맨몸 종목인데 무게가 적혀 있다 — 'Squat 200lb' 는 맨몸 스쿼트가 아니다. 맨몸으로 두면 무게가 사라진다 */
const LOADED: Record<string, string> = { bwsquat: 'backsquat', pullup: 'weightedpullup', chinup: 'weightedchinup', dipschest: 'weighteddip', dipstri: 'weighteddip', plank: 'weightedplank' };

const memo = new Map<string, ExMatch>();
/** loaded: 그 이름으로 무게가 적힌 세트가 하나라도 있다 */
export function matchEx(name: string, loaded = false): ExMatch {
  const key = `${t('가슴')}|${loaded ? 1 : 0}|${name.trim().toLowerCase()}`;
  const had = memo.get(key);
  if (had) return had;
  let got = find(name.trim());
  const e = got.id ? exById(got.id) : undefined;
  if (loaded && e && isNoLoad(e)) got = LOADED[e.id] && exById(LOADED[e.id]) ? { id: LOADED[e.id], how: 'same' } : { ...got, how: 'near' };
  if (memo.size > 3000) memo.clear();
  memo.set(key, got);
  return got;
}
/** 이름마다 무게가 적혀 있는가 — matchEx 의 loaded */
export function loadedNames(days: readonly RawDay[]): ReadonlySet<string> {
  return new Set(days.flatMap((d) => d.exs).filter((x) => x.sets.some((s) => s.w > 0) || (x.vol ?? 0) > 0).map((x) => x.name));
}
function find(name: string): ExMatch {
  if (!name) return { id: null, how: 'none' };
  const { exact, loose } = shapes(name);
  for (const s of exact) { const id = exByName(s); if (id) return { id, how: 'same' }; }
  for (const s of exact) { const id = withoutGear(s); if (id) return { id, how: 'same' }; }
  if (cardioOnly(name.replace(/[()[\]]/g, ' ')) || CARDIO.test(name)) return { id: null, how: 'cardio' };
  for (const s of loose) { const id = exByName(s); if (id) return { id, how: 'near' }; }
  // 비슷한 것 가운데 적힌 기구로 하는 것 먼저 — 덤벨 종목을 바벨 종목으로 권하지 않는다
  const kind = kindIn(name)?.[1];
  const like = [...exact.slice(0, 1).flatMap((s) => exFind(s, ALL_EX)), ...exNear(name, ALL_EX)];
  const id = (kind ? like.slice(0, 12).find((e) => (e.eq as string[]).includes(kind)) : undefined)?.id ?? like[0]?.id ?? null;
  return id ? { id, how: 'near' } : { id: null, how: 'none' };
}
/** exSearch 의 유산소 말에 없는 기구 — 우리 앱에 아직 없는 것들이다 */
const CARDIO = /^(?:elliptical|(?:실내|실외|야외)\s?(?:자전거|사이클|러닝|런닝|달리기|걷기)|row(?:ing)?(?: (?:machine|erg\w*))?$|(?:indoor |outdoor )?(?:cycling|cycle|bike)|일립티컬|로잉|사이클|싸이클|수영|등산|걷기|런닝|러닝|swimming|hiking|walking|running|spinning|스피닝|sled (?:push|pull|drag))/i; // i18n-skip
/** 글에서 숫자만 있는 줄을 읽을 때 — 무게를 싣는 종목인가 */
export const knownEx = (name: string): 'load' | 'body' | null => {
  const m = matchEx(name);
  const e = m.how === 'same' && m.id ? exById(m.id) : undefined;
  return e ? (isNoLoad(e) || e.eq.includes('bw') ? 'body' : 'load') : null;
};

// ─── 화면(녹화 · 캡처)에서 읽은 것 ────────────────────────────────────────
/** 서버가 돌려준 하루(functions/src/workoutPhoto.ts ScreenDay) — 적힌 그대로라 해 · 달이 비어 있거나 '3일 전' 같은 말(when)일 수 있다 */
export interface PhotoDay extends WhenBits { y: number | null; m: number | null; d: number | null; title?: string; min?: number; unit?: 'kg' | 'lb'; exs: RawEx[]; cardio?: RawCardio[]; bw?: number }

const sameSet = (a: RawSet, b: RawSet) => a.w === b.w && a.r === b.r && (a.s ?? 0) === (b.s ?? 0);
const keyOf = (name: string) => name.normalize('NFC').toLowerCase().replace(/[\s()·\-_/]/g, '');
/** 이어지는 화면에서 겹친 세트는 한 번만 — 앞의 끝과 뒤의 앞이 같으면 이어 붙인다 */
function joinSets(a: RawSet[], b: RawSet[]): RawSet[] {
  if (!b.length) return a;
  // 번호가 적혀 있으면 번호로 잇는다 — 똑같은 세트를 여러 번 한 날도 정확하다
  const nums = [...a, ...b].map((x) => x.no);
  if (nums.every((n) => n) && new Set(a.map((x) => x.no)).size === a.length && new Set(b.map((x) => x.no)).size === b.length) {
    const by = new Map(a.map((x) => [x.no!, x]));
    if (b.every((x) => !by.has(x.no!) || sameSet(by.get(x.no!)!, x))) {
      for (const x of b) if (!by.has(x.no!)) by.set(x.no!, x);
      return [...by.values()].sort((x, y) => x.no! - y.no!);
    }
  }
  if (holds(a, b)) return a;
  if (holds(b, a)) return b;
  for (let n = Math.min(a.length, b.length); n > 0; n--) if (b.slice(0, n).every((x, k) => sameSet(a[a.length - n + k], x))) return [...a, ...b.slice(n)];
  return [...a, ...b];
}
const holds = (big: RawSet[], small: RawSet[]) => { for (let i = 0; i + small.length <= big.length; i++) if (small.every((x, k) => sameSet(big[i + k], x))) return true; return false; };
function addEx(list: RawEx[], x: RawEx, overlap: boolean): RawEx[] {
  const i = list.findIndex((y) => keyOf(y.name) === keyOf(x.name));
  if (i < 0) return [...list, x];
  const had = list[i];
  // 플랜핏은 '6kg x 10회 x 5세트' 요약과 세트 다섯 줄이 한 화면에 같이 나온다 — 둘을 더하면 열 세트가 된다. 자세한 쪽만 남긴다
  const one = had.sets.length && x.sets.length && (had.sum || x.sum) ? (had.sum && !x.sum ? x : had) : null;
  const sets = one ? one.sets : overlap ? joinSets(had.sets, x.sets) : [...had.sets, ...x.sets];
  const count = Math.max(had.count ?? 0, x.count ?? 0), vol = Math.max(had.vol ?? 0, x.vol ?? 0), sum = one ? one.sum : had.sum ?? x.sum;
  return list.map((y, k) => (k === i ? { name: had.name, sets, ...(count ? { count } : {}), ...(vol ? { vol } : {}), ...(sum ? { sum } : {}) } : y));
}
const sameRun = (a: RawCardio, b: RawCardio) => keyOf(a.name) === keyOf(b.name) && Math.round(a.min) === Math.round(b.min) && (a.km ?? 0) === (b.km ?? 0);

/**
 * 화면 묶음들(보낸 차례대로)에서 읽은 날을 하나로 잇는다. shot: 화면을 찍은 때('3일 전'을 셈할 때).
 *  · 날짜가 안 보이는 화면은 바로 앞 화면의 날이 이어진 것이다(기록을 아래로 내리는 중)
 *  · 종목 이름이 위로 지나간 세트(name '')는 앞 화면의 같은 자리 종목이다
 *  · 같은 날이 다시 나오면 합친다. 겹쳐 찍힌 세트는 한 번만 센다
 *  · 맨 앞부터 날짜가 없거나 사이의 화면을 못 읽었으면 null 로 두고 회원이 고른다
 */
export function joinScreens(screens: readonly (readonly PhotoDay[] | null)[], today: string, shot: number = noonOf(today)): RawDay[] {
  const out: RawDay[] = [];
  // 해는 모든 화면의 차례를 함께 봐야 안다
  const flat = screens.flatMap((x) => x ?? []);
  const dates = datesIn(flat, today, shot), usual = unitIn(screens);
  const body = (p: PhotoDay): number => ((p.unit ?? usual) === 'lb' ? toKg(p.bw!) : p.bw!);
  let last: RawDay | null = null, lastName = '', at = 0;
  for (const days of screens) {
    // 못 읽은 묶음(null)이나 기록이 없는 화면을 지나면 이어지지 않는다 — 그 뒤의 날짜 없는 세트를 앞 날에 붙이면 틀린 기록이 된다
    if (!days?.length) { last = null; lastName = ''; continue; }
    const when = dates.slice(at, (at += days.length));
    // 묶음의 첫 줄들에 날짜가 없으면 앞 화면의 날이 이어진 것이다. 다만 바로 아래에 이미 본 날이 나오면(겹쳐 찍힌 곳) 그 앞의 날이다
    const seen = when[0] === null && when[1] ? out.findIndex((d) => d.date === when[1]) : -1;
    if (seen >= 0) last = out[seen - 1] ?? null;
    days.forEach((p, i) => {
      const ok = when[i];
      // 화면의 첫 날인데 날짜가 없으면 앞 화면에서 이어진다
      const into: RawDay | null = ok ? out.find((d) => d.date === ok && (!p.title || !d.title || d.title === p.title)) ?? null : i === 0 ? last : null;
      const exs = p.exs.flatMap(({ unit, ...x }, k): RawEx[] => {
        const name = x.name || lostName(into, x, p.exs[k + 1]?.name, k === 0 ? lastName : '');
        if (!name) return [];
        lastName = name;
        return [{ ...x, name, ...((unit ?? p.unit ?? usual) === 'lb' ? { sets: x.sets.map((s) => ({ ...s, w: toKg(s.w) })), ...(x.vol ? { vol: toKg(x.vol) } : {}) } : {}) }];
      });
      if (into) {
        for (const x of exs) into.exs = addEx(into.exs, x, true);
        for (const c of p.cardio ?? []) if (!into.cardio?.some((y) => sameRun(y, c))) into.cardio = [...(into.cardio ?? []), c];
        into.title ??= p.title; into.min ??= p.min; if (p.bw) into.bw ??= body(p);
        last = into;
        return;
      }
      const day: RawDay = {
        date: ok, ...(ok && !(p.m && p.d) ? { rel: true as const } : {}), ...(p.title ? { title: p.title } : {}), ...(p.min ? { min: p.min } : {}),
        exs: exs.reduce<RawEx[]>((a, x) => addEx(a, x, false), []), ...(p.cardio?.length ? { cardio: [...p.cardio] } : {}), ...(p.bw ? { bw: body(p) } : {}),
      };
      out.push(day);
      last = day;
    });
  }
  return out.filter((d) => d.exs.length || d.cardio?.length || d.bw);
}
/** 이름이 안 보이는 세트는 어느 종목인가. next: 바로 아래에 보이는 종목, carried: 앞 화면 맨 끝의 종목 */
function lostName(into: RawDay | null, x: RawEx, next: string | undefined, carried: string): string {
  // 날짜가 새로 나왔는데 이름이 없다 = 한 종목의 날짜별 기록을 내리는 중이다
  if (!into?.exs.length) return carried;
  const j = next ? into.exs.findIndex((y) => keyOf(y.name) === keyOf(next)) : -1;
  if (j > 0) return into.exs[j - 1].name;
  if (j === 0) return '';
  return (into.exs.find((y) => holds(y.sets, x.sets)) ?? into.exs[into.exs.length - 1]).name;
}
/**
 * 무게가 적혀 있는데 단위가 어느 화면에도 없다 — 영어 앱이면 파운드일 수 있어 회원에게 묻는다.
 * 어느 화면에든 단위가 보이면 안 보이는 화면도 그 단위로 읽는다(joinScreens)
 */
export function unitIn(screens: readonly (readonly PhotoDay[] | null)[]): 'kg' | 'lb' | null {
  const days = screens.flatMap((x) => x ?? []);
  const said = days.flatMap((d) => [d.unit, ...d.exs.map((x) => x.unit)]).filter(Boolean);
  if (said.length) return said.filter((x) => x === 'lb').length * 2 > said.length ? 'lb' : 'kg';
  return days.some((d) => d.bw || d.exs.some((x) => x.sets.some((s) => s.w > 0) || x.vol)) ? null : 'kg';
}
const noonOf = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
/** 파운드 → kg, 소수 한 자리 */
export const toKg = (lb: number): number => Math.round(lb * 0.45359237 * 10) / 10;

// ─── 우리 기록으로 ─────────────────────────────────────────────────────────
export interface DraftEx { id: string; sets: SetDetail[]; /** 세트마다의 숫자를 모를 때 */ count?: number; vol?: number }
/** 유산소 한 번 — 적힌 시간 · 거리만. 기구에 넣은 값(vals)은 우리 기구와 값이 다 맞을 때만 */
export interface DraftCardio { name: string; min: number; km?: number; id?: string; vals?: CardioVals }
export interface DayDraft { date: string | null; title: string; min: number | null; /** 끝난 시각(ISO) — 파일에 적혀 있을 때 */ end?: string; exs: DraftEx[]; cardio?: DraftCardio[] }

const MAX_W = 1000, MAX_R = 1000, MAX_S = 7200;
/** 세트 하나 — 버티는 종목은 초를, 맨몸 종목은 무게 없이. 아무 숫자도 없으면 null */
function setOf(id: string, s: RawSet, lb: boolean): SetDetail | null {
  const e = exById(id);
  const timed = isTimed(id);
  const w = e && isNoLoad(e) ? 0 : Math.min(MAX_W, lb ? toKg(s.w) : Math.round(s.w * 100) / 100);
  // 횟수 종목인데 초만 적혀 있으면(로잉 10분) 횟수로 지어내지 않는다
  const r = timed ? Math.min(MAX_S, Math.round(s.s ?? s.r)) : Math.min(MAX_R, Math.round(s.r));
  return r > 0 ? { w: Math.max(0, w), r } : null;
}

// ─── 유산소 ────────────────────────────────────────────────────────────────
/** 우리 앱에 그 기구가 없거나 기구에 넣은 값이 안 적힌 유산소 — 이름과 시간만 남는다(LogDetail 이 이름을 그대로 보여 준다) */
export const CARDIO_OTHER = 'cardio_other';
const round1 = (v: number) => Math.round(v * 10) / 10;
export function cardioOf(c: RawCardio): DraftCardio | null {
  // 글로 적은 것 — '런닝머신 경사5 속도 4.0'
  const pull = (re: RegExp) => { const m = re.exec(c.name); return m ? Number(m[1]) : undefined; };
  const inc = c.inc ?? pull(/(?:경사|인클라인|incline)\s*(\d+(?:\.\d+)?)/i), kmh = c.kmh ?? pull(/(?:속도|시속|speed)\s*(\d+(?:\.\d+)?)/i), km = c.km ?? pull(/(\d+(?:\.\d+)?)\s*(?:km|킬로)(?!\s*\/?\s*h)/i);
  const name = c.name.replace(/(?:경사도?|인클라인(?=\s*\d)|incline(?=\s*\d)|속도|시속|speed)\s*\d+(?:\.\d+)?\s*(?:%|km\/?h)?|\d+(?:\.\d+)?\s*(?:km|킬로)/gi, ' ').replace(/\s+/g, ' ').replace(/[\s,·:-]+$/, '').trim().slice(0, 30);
  const min = Math.min(600, Math.round(c.min));
  if (!(min > 0)) return null;
  const mill = /러닝\s?머신|런닝\s?머신|트레드밀|treadmill/i.test(name); // i18n-skip
  const v: [string, CardioVals] | null = mill && kmh ? ['cardio_treadmill_free', { min, ...(inc !== undefined ? { inc: clampVal('inc', inc) } : {}), kmh: clampVal('kmh', kmh) }]
    : /천국|계단|스텝\s?밀|스테어|stair|step\s?mill/i.test(name) && c.lv ? ['cardio_stair30', { min, lv: clampVal('lv', c.lv) }] // i18n-skip
      : /자전거|사이클|싸이클|바이크|bike|cycl/i.test(name) && c.watt ? ['cardio_bike30', { min, watt: clampVal('watt', c.watt) }] : null; // i18n-skip
  return { name: name || t('유산소'), min, ...(km ? { km: round1(km) } : {}), ...(v && min <= 180 && cardioById(v[0]) ? { id: v[0], vals: v[1] } : {}) };
}
/** 목록 한 줄 — '러닝 5.2km' */
export const cardioLine = (c: DraftCardio): string => [c.name, c.km ? `${c.km}km` : ''].filter(Boolean).join(' ');

/** 읽은 하루 → 고칠 수 있는 하루. pick: 이름 → 종목 id(회원이 고른 것 포함), null 이면 뺀다 */
export function draftOf(day: RawDay, pick: (name: string) => string | null, lb = false): DayDraft {
  const exs: DraftEx[] = [];
  const cardio = (day.cardio ?? []).flatMap((c) => cardioOf(c) ?? []);
  for (const x of day.exs) {
    const id = pick(x.name);
    if (!id) {
      const sec = x.sets.reduce((a, s) => a + (s.s ?? 0), 0), km = x.sets.reduce((a, s) => a + (s.km ?? 0), 0);
      const c = sec && matchEx(x.name).how === 'cardio' ? cardioOf({ name: x.name, min: sec / 60, ...(km ? { km } : {}) }) : null;
      if (c) cardio.push(c);
      continue;
    }
    const pound = x.unit ? x.unit === 'lb' : lb, e = exById(id);
    let sets = x.sets.flatMap((s) => setOf(id, s, pound) ?? []);
    let many = x.count ?? 0;
    // 무게를 싣는 종목인데 무게가 하나도 안 보인다('4 x 8 Barbell Squat') — 0kg 으로 적지 않고 몇 세트인지만 남긴다
    if (sets.length && e && !isNoLoad(e) && !e.eq.includes('bw') && x.sets.every((s) => s.nw)) { many = sets.length; sets = []; }
    const count = sets.length ? 0 : Math.min(MAX_SETS_PER_EX, many);
    if (!sets.length && !count) continue;
    const had = exs.find((y) => y.id === id);
    if (had) { had.sets.push(...sets); if (count && !had.sets.length) had.count = (had.count ?? 0) + count; continue; }
    exs.push({ id, sets, ...(count ? { count, ...(x.vol ? { vol: Math.round(pound ? toKg(x.vol) : x.vol) } : {}) } : {}) });
  }
  return { date: day.date, title: (day.title ?? '').slice(0, 40), min: day.min ?? null, ...(day.end ? { end: day.end } : {}), exs, ...(cardio.length ? { cardio } : {}) };
}

/** 횟수를 아직 안 적은 줄은 세트가 아니다 */
const doneSets = (x: DraftEx): SetDetail[] => x.sets.filter((s) => s.r > 0);
const exOf = (x: DraftEx): LoggedExercise => (x.sets.length
  ? loggedEx(x.id, doneSets(x).slice(0, MAX_SETS_PER_EX))
  : { id: x.id, sets: x.count ?? 0, volume: x.vol ?? 0 });
export const setsIn = (d: DayDraft): number => d.exs.reduce((a, x) => a + (x.sets.length ? doneSets(x).length : x.count ?? 0), 0);

const runs = (d: DayDraft): DraftCardio[] => (d.cardio ?? []).filter((c) => c.min > 0);
/** 저장할 수 있는가 — 날짜가 있고 세트나 유산소가 하나라도 있다 */
export const ready = (d: DayDraft, today: string): boolean => !!d.date && d.date <= today && (setsIn(d) > 0 || runs(d).length > 0);

/** 이름을 안 적은 기록 — 많이 한 부위 둘('가슴 · 삼두') */
export function partsTitle(log: Pick<WorkoutLog, 'exercises'>): string {
  const by = new Map<Part, number>();
  for (const x of log.exercises) { const p = exById(x.id)?.part; if (p && p !== 'warm') by.set(p, (by.get(p) ?? 0) + x.sets); }
  return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p]) => t(PART_LABEL[p])).join(' · ');
}

/** 아직 저장 전인 하루의 이름 */
export const draftTitle = (d: DayDraft): string => d.title.trim() || partsTitle({ exercises: d.exs.map((x) => { const e = exOf(x); return e.sets ? e : { ...e, sets: 1 }; }) })
  || runs(d).map(cardioLine).join(' · ');

/**
 * 하루 → 저장할 기록. used: 이미 쓰인 createdAt(같은 시각이면 문서가 덮인다).
 * 시각을 모르면 그날 낮 12시로 둔다. 오늘 것이면 지금보다 앞으로 — 기록이 앞날에 놓이면 다음에 한 운동보다 나중 것으로 보인다.
 */
export function logOf(d: DayDraft, o: { uid: string; src: 'import' | 'manual'; imp?: string; used: Set<string>; now?: number }): NewLog {
  const now = o.now ?? Date.now();
  const [y, m, day] = d.date!.split('-').map(Number);
  const noon = new Date(y, m - 1, day, 12).getTime();
  const end = d.end ? Date.parse(d.end) : NaN;
  let at = Math.min(Number.isFinite(end) ? end : noon, now - 60_000);
  // 1초씩 — 밀리초 차이는 '나눠 담은 기록'(logSplit.isSplitPart)으로 읽힌다
  while (o.used.has(new Date(at).toISOString())) at -= 1_000;
  const createdAt = new Date(at).toISOString();
  o.used.add(createdAt);
  let left = LOG_MAX_SETS;
  const exercises = d.exs.slice(0, LOG_MAX_EX).map(exOf).filter((x) => { const ok = x.sets > 0 && x.sets <= left; if (ok) left -= x.sets; return ok; });
  return {
    userId: o.uid, date: d.date!, dayIdx: -1, dayName: d.title.trim().slice(0, 40), exercises,
    totalSets: exercises.reduce((a, x) => a + x.sets, 0), totalVolume: exercises.reduce((a, x) => a + x.volume, 0),
    durationSec: Math.max(0, Math.min(6 * 3600, Math.round((d.min ?? 0) * 60))), createdAt,
    src: o.src, ...(o.imp ? { imp: o.imp } : {}),
  };
}
/**
 * 하루 → 저장할 기록들. 유산소는 앱에서 하듯 따로 한 건씩이다(services/cardioSave.ts 와 같은 모양).
 * 근력을 먼저 놓는다 — 유산소가 앞에 놓이면 '마지막 운동'을 찾는 곳이 헷갈릴 일은 없지만, 달력의 첫 줄은 근력이 맞다
 */
export function logsOf(d: DayDraft, o: Parameters<typeof logOf>[1]): NewLog[] {
  const main = setsIn(d) > 0 ? [logOf(d, o)] : [];
  return [...main, ...runs(d).map((c): NewLog => ({
    ...logOf({ date: d.date, title: cardioLine(c), min: c.min, ...(d.end ? { end: d.end } : {}), exs: [] }, o),
    dayIdx: CARDIO_DAY_IDX,
    exercises: [{ id: c.id ?? CARDIO_OTHER, sets: 1, volume: 0, ...(c.vals ? { cardio: { steps: [{ ...c.vals, min: c.min }] } } : {}) }],
  }))];
}
/** 옮겨 올 몸무게 — 하루에 하나(나중 것), 사람 몸무게로 볼 수 있는 것만. had: 이미 적힌 날은 뺀다 */
export function bodiesOf(days: readonly RawDay[], o: { lb?: boolean; today: string; had: ReadonlySet<string> }): { list: { date: string; kg: number }[]; skipped: number } {
  const by = new Map<string, number>();
  for (const d of days) {
    if (!d.date || !d.bw || d.date > o.today) continue;
    const kg = Math.round((o.lb ? toKg(d.bw) : d.bw) * 10) / 10;
    if (kg >= 30 && kg <= 250) by.set(d.date, kg);
  }
  const all = [...by.entries()].map(([date, kg]) => ({ date, kg })).sort((a, b) => (a.date < b.date ? 1 : -1));
  const list = all.filter((x) => !o.had.has(x.date));
  return { list, skipped: all.length - list.length };
}

/** 저장된 기록 → 다시 고칠 수 있는 하루 */
export const draftFromLog = (l: WorkoutLog): DayDraft => (l.dayIdx === CARDIO_DAY_IDX ? {
  date: l.date, title: '', min: null, exs: [],
  cardio: [{ name: l.dayName, min: Math.max(1, Math.round(l.durationSec / 60)), ...(l.exercises[0]?.cardio?.steps[0] ? { id: l.exercises[0].id, vals: l.exercises[0].cardio.steps[0] } : {}) }],
} : {
  date: l.date, title: l.dayName, min: l.durationSec > 0 ? Math.round(l.durationSec / 60) : null,
  exs: l.exercises.map((x) => ({ id: x.id, sets: (x.detail ?? []).map((s) => ({ ...s })), ...(x.detail?.length ? {} : { count: x.sets, vol: x.volume }) })),
});

// ─── 이미 있는 날 ──────────────────────────────────────────────────────────
const sign = (exs: readonly { id: string; sets: number; detail?: readonly SetDetail[] }[]): string =>
  exs.map((x) => `${x.id}:${x.detail?.length ? x.detail.map((s) => `${s.w}x${s.r}`).join(',') : x.sets}`).sort().join('|');
/** same: 똑같은 기록이 이미 있다(같은 파일을 또 넣음) · near: 그날 같은 종목을 절반 넘게 이미 적었다(두 앱에 함께 적음) */
export function already(d: DayDraft, logs: readonly WorkoutLog[]): 'same' | 'near' | null {
  const day = logs.filter((l) => l.date === d.date);
  if (!day.length) return null;
  const ran = (c: DraftCardio) => day.some((l) => l.dayIdx === CARDIO_DAY_IDX && Math.abs(Math.round(l.durationSec / 60) - c.min) <= 1);
  if (!d.exs.length) return runs(d).length && runs(d).every(ran) ? 'same' : null;
  const mine = sign(d.exs.map(exOf));
  if (day.some((l) => sign(l.exercises) === mine)) return 'same';
  const ids = new Set(day.flatMap((l) => l.exercises.filter((x) => x.sets > 0).map((x) => x.id)));
  return d.exs.filter((x) => ids.has(x.id)).length * 2 >= d.exs.length ? 'near' : null;
}

// ─── 누적 · 개인 기록 ──────────────────────────────────────────────────────
/** 더한 만큼 — 오래된 것부터. 운동 횟수 · 총 볼륨 · 개인 기록(더 잘한 날이면 그 날짜로) */
export const statsAdd = (prev: UserStats | null | undefined, added: readonly WorkoutLog[], device: readonly WorkoutLog[]): UserStats => {
  const mine = new Set(added.map((l) => l.createdAt));
  const past = device.filter((l) => !mine.has(l.createdAt));
  let st = prev ?? null;
  for (const l of [...added].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) st = nextStats(st, l, past);
  return st ?? { pr: {}, totalLogs: 0, totalVolume: 0 };
};
/** 이 기록들을 빼면 다시 셈해야 하는 종목 — 지금의 개인 기록이 그 기록에서 나왔을 때만 */
export const prLost = (prev: UserStats | null | undefined, gone: readonly WorkoutLog[]): string[] =>
  Object.entries(prev?.pr ?? {}).filter(([id, p]) => gone.some((l) => l.date === p.date && l.exercises.some((x) => x.id === id && x.best && x.best.w === p.w && x.best.r === p.r))).map(([id]) => id);
/** 뺀 만큼. rest: 남은 기록 전부(prLost 가 있을 때만 필요하다) */
export function statsDrop(prev: UserStats | null | undefined, gone: readonly WorkoutLog[], rest: readonly WorkoutLog[]): UserStats {
  const pr = { ...(prev?.pr ?? {}) };
  for (const id of prLost(prev, gone)) {
    const timed = isTimed(id);
    let top: { s: SetDetail; date: string } | null = null;
    for (const l of rest) for (const x of l.exercises) {
      const b = x.id === id ? bestSet(x.best ? [x.best] : x.detail ?? [], timed) : undefined;
      if (b && (!top || setScore(b, timed) > setScore(top.s, timed))) top = { s: b, date: l.date };
    }
    if (top) pr[id] = { w: top.s.w, r: top.s.r, date: top.date }; else delete pr[id];
  }
  return {
    pr,
    totalLogs: Math.max(0, (prev?.totalLogs ?? 0) - gone.length),
    totalVolume: Math.max(0, (prev?.totalVolume ?? 0) - gone.reduce((a, l) => a + l.totalVolume, 0)),
  };
}
