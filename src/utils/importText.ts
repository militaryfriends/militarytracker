/* i18n-skip-file */
/**
 * 다른 앱 기록 가져오기(2027-01-02, 회원 의견 "플랜핏 기록을 옮기고 싶어요") — 파일(CSV)과 붙여 넣은 글을 읽는다. AI 를 쓰지 않는다.
 * 국내 앱(플랜핏 · 번핏 · 플릭)은 내보내기가 없어 화면 녹화 · 캡처로 옮기고(서버 workoutPhoto), 파일이 있는 앱(Hevy · Strong · FitNotes · Fitbod)은 여기서 읽는다.
 * 여기서는 적힌 그대로만 꺼낸다. 종목 맞추기 · 단위 바꾸기 · 겹친 날 찾기는 importLog.ts.
 * 순수 함수(시험 importLog0102.test.ts).
 */
import { parseCsv } from './csvText';

export interface RawSet { w: number; r: number; /** 초 */ s?: number; /** 화면에 적힌 세트 번호 — 겹친 화면을 이을 때 쓴다 */ no?: number; /** 무게가 안 적혀 있다 — 맨몸(0)과 다르다 */ nw?: true; /** 거리 */ km?: number }
export interface RawEx { name: string; sets: RawSet[]; /** 세트마다의 숫자는 없고 몇 세트인지만 아는 경우 */ count?: number; vol?: number; /** 이 종목만 단위가 다르다 */ unit?: 'kg' | 'lb'; /** '60kg x 10회 x 3세트' 요약 한 줄을 펼친 것 — 자세한 세트가 있으면 그쪽을 쓴다 */ sum?: true }
/** 유산소 한 번 — 적힌 것만 */
export interface RawCardio { name: string; min: number; km?: number; kmh?: number; inc?: number; lv?: number; watt?: number }
export interface RawDay { /** YYYY-MM-DD, 모르면 null */ date: string | null; title?: string; min?: number; /** 끝난 시각(ISO) */ end?: string; /** 날짜가 '3일 전' 처럼 말로 적혀 있었다 */ rel?: true; exs: RawEx[]; cardio?: RawCardio[]; /** 그날 적힌 몸무게(단위는 이 묶음의 단위) */ bw?: number }
export interface RawImport { days: RawDay[]; /** 파일에 적힌 무게 단위. 안 적혀 있으면 null */ unit: 'kg' | 'lb' | null; /** 읽지 못한 줄 */ skipped: string[] }

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number): string | null => {
  const x = new Date(y, m - 1, d);
  return y >= 2000 && y <= 2100 && x.getMonth() === m - 1 && x.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
/** 해가 안 적힌 날짜 — 올해의 그날, 아직 안 왔으면 작년 */
export function nearYear(m: number, d: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  const now = ymd(y, m, d);
  return now && now <= today ? now : ymd(y - 1, m, d);
}

const MON_EN = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DAY_EN = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?';
/** 줄 앞의 영어 날짜 — 'Tuesday, January 9, 2027' · '20th March' */
const DATE_EN = new RegExp(`^(?:${DAY_EN},?\\s+)?(?:(?:${MON_EN})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MON_EN}))\\b,?(?:\\s+\\d{4})?`, 'i');
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// ─── 말로 적힌 날짜 · 안 적힌 해 ───────────────────────────────────────────
const WD: readonly RegExp[] = ['일|日|天', '월|月|一', '화|火|二', '수|水|三', '목|木|四', '금|金|五', '토|土|六']
  .map((x, i) => new RegExp(`(?:^|[\\s,.·(\\[])(?:${x})(?=$|[\\s,.·)\\]])|(?:${x})요일|(?:${x})曜|(?:周|星期|週)(?:${x})|\\b${['sun', 'mon', 'tues?', 'wed(?:nes)?', 'thu(?:rs?)?', 'fri', 'sat(?:ur)?'][i]}(?:day)?\\b`, 'i'));
/** 적힌 요일(0=일). '28일' · '229일 전' 의 '일'은 요일이 아니다 */
export function weekdayIn(raw: string): number | null {
  const s = raw.replace(/\d+\s*(?:년|월|일|주|개월|시간|분|초|年|月|日|天|時間|小时|分)(?:\s*전|前)?/g, ' ');
  const i = WD.findIndex((re) => re.test(s));
  return i < 0 ? null : i;
}
const dayOf = (at: number) => { const x = new Date(at); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const wdOf = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
/** '오늘' · '어제' · '3일 전' · '2 hours ago' · 'Monday' → 그 날짜. shot: 화면을 찍은 때. '2주 전' · '지난달' 처럼 하루로 못 정하는 말은 null */
export function relDate(raw: string, shot: number): string | null {
  const s = raw.trim().toLowerCase(), base = dayOf(shot);
  if (/^(오늘|today|今日|今天)/.test(s) || /방금|just now|たった今|刚刚/.test(s)) return base;
  if (/^(어제|yesterday|昨日|昨天)/.test(s)) return shift(base, -1);
  if (/^(그저께|그제|一昨日|前天)/.test(s)) return shift(base, -2);
  let m = /(\d+)\s*(?:일\s*전|days?\s*ago|d\s*ago|日前|天前)/.exec(s);
  if (m) return +m[1] <= 3700 ? shift(base, -Number(m[1])) : null;
  if (/^an? day ago/.test(s)) return shift(base, -1);
  m = /(\d+|an?)\s*(시간\s*전|h(?:ou)?rs?\s*ago|h\s*ago|時間前|小时前|분\s*전|min(?:ute)?s?\s*ago|m\s*ago|分前|分钟前)/.exec(s);
  if (m) return dayOf(shot - (Number(m[1]) || 1) * (/^(시|h|時|小)/.test(m[2]) ? 3_600_000 : 60_000));
  const wd = /\d|지난|last|先週|上/.test(s) ? null : weekdayIn(s);
  return wd === null ? null : shift(base, -(((wdOf(base) - wd + 7) % 7) || 7));
}

export interface WhenBits { y?: number | null; m?: number | null; d?: number | null; /** 적힌 글자 그대로 */ when?: string }
/**
 * 적힌 날짜들(위에서 아래로) → 날짜. 해가 안 적힌 앱이 많다(플랜핏 '07.31.' · StrongLifts 'Mon, Jan 21').
 *  · 요일이 적혀 있으면 그 요일이 맞는 가장 가까운 해 · '229일 전'이 같이 적혀 있으면 그것으로
 *  · 없으면 가장 가까운 지난 그날. 다만 기록이 한 방향으로 이어지는데(최근 → 옛날) 갑자기 반년쯤 앞으로 뛰면 해가 바뀐 것이다
 */
export function datesIn(list: readonly WhenBits[], today: string, shot: number): (string | null)[] {
  const soft: boolean[] = [];
  const out = list.map((x, i) => {
    const say = x.when ?? '';
    if (!x.m || !x.d) return relDate(say, shot);
    const rel = relDate(say.replace(/^.*?(?=\d+\s*(?:일\s*전|days?\s*ago))/i, ''), shot);
    const near = nearYear(x.m, x.d, today);
    // 해는 글자로 적혀 있을 때만 믿는다 — 안 적힌 해를 AI 가 채워 넣는 일이 있다
    if (x.y && (!say || say.includes(String(x.y)) || new RegExp(`(?:^|\\D)${pad(x.y % 100)}\\s*[./년-]\\s*\\d`).test(say))) return ymd(x.y < 100 ? 2000 + x.y : x.y, x.m, x.d);
    if (rel && near && rel.slice(5) === near.slice(5)) return rel;
    const wd = weekdayIn(say);
    if (wd !== null && near) for (let y = +near.slice(0, 4), k = 0; k < 8; k++, y--) { const c = ymd(y, x.m, x.d); if (c && c <= today && wdOf(c) === wd) return c; }
    soft[i] = true;
    return near;
  });
  const gap = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000;
  const seq = out.flatMap((x, i) => (x ? [i] : []));
  let down = 0, up = 0;
  seq.forEach((i, k) => { if (!k) return; const g = gap(out[i]!, out[seq[k - 1]]!); if (g < 0) down++; else if (g > 0) up++; });
  const go = down >= 3 && down >= up * 2 ? seq : up >= 3 && up >= down * 2 ? [...seq].reverse() : [];
  let last: string | null = null;
  for (const i of go) {
    while (soft[i] && last && gap(out[i]!, last) > 150) { const c: string | null = ymd(+out[i]!.slice(0, 4) - 1, +out[i]!.slice(5, 7), +out[i]!.slice(8)); if (!c) break; out[i] = c; }
    last = out[i]!;
  }
  return out.map((x) => (x && x <= today ? x : null));
}

/** 날짜(와 시각) 글자 → 날짜 · 시각(ms). 시각이 없으면 at 이 null */
export function readWhen(raw: string, today: string): { date: string; at: number | null } | null {
  const s = raw.trim();
  if (!s) return null;
  // 시간대가 적혀 있으면 그대로 읽어 이 폰의 날짜로
  if (/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const at = Date.parse(s.replace(' ', 'T').replace(/\s+/g, ''));
    if (Number.isFinite(at)) { const x = new Date(at); return { date: `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`, at }; }
  }
  let date: string | null = null;
  let m = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(s);
  if (m) date = ymd(+m[1], +m[2], +m[3]);
  if (!date && (m = /(\d{1,2})(?:st|nd|rd|th)?[ -]([A-Za-z]{3})[a-z]*\.?,?[ -](\d{4})/.exec(s))) date = ymd(+m[3], MON.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  if (!date && (m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s))) date = ymd(+m[3], MON.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  // 12/30/2026 — 앞이 12 를 넘으면 날이 먼저다
  if (!date && (m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s))) date = +m[1] > 12 ? ymd(+m[3], +m[2], +m[1]) : ymd(+m[3], +m[1], +m[2]);
  // 26.12.30
  if (!date && (m = /^(\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(s))) date = ymd(2000 + +m[1], +m[2], +m[3]);
  if (!date && (m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(s))) date = nearYear(+m[1], +m[2], today);
  // 'Tuesday, January 9' · '22nd March' — 줄 전체가 날짜일 때만('Bench Press Mar 5' 같은 줄은 아니다)
  if (!date && (m = new RegExp(`^(?:${DAY_EN},?\\s+)?(${MON_EN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])`, 'i').exec(s))) date = nearYear(MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2], today);
  if (!date && (m = new RegExp(`^(?:${DAY_EN},?\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON_EN})\\b`, 'i').exec(s))) date = nearYear(MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1], today);
  if (!date && (m = /^(\d{1,2})\s*[/.]\s*(\d{1,2})(?!\d|[/.]\s*\d)/.exec(s)) && +m[1] >= 1 && +m[1] <= 12) date = nearYear(+m[1], +m[2], today);
  if (!date) return null;
  const c = /(오전|오후|am|pm)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(s);
  if (!c) return { date, at: null };
  const half = (c[1] ?? c[5] ?? '').toLowerCase();
  let h = +c[2] % 24;
  if ((half === '오후' || half === 'pm') && h < 12) h += 12;
  if ((half === '오전' || half === 'am') && h === 12) h = 0;
  const [y, mo, d] = date.split('-').map(Number);
  return { date, at: new Date(y, mo - 1, d, h, +c[3], +(c[4] ?? 0)).getTime() };
}

const numOf = (v: string | undefined): number | null => {
  const s = (v ?? '').trim().replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && n >= 0 && /\d/.test(s) ? n : null;
};

/** '1h 2m' · '1:02:00' · '62' · '55m' → 분. 숫자만이면 초로 적는 앱이 많다(Strong 옛 파일은 머리말이 Duration (sec)) */
function minutes(v: string | undefined, sec: boolean): number | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  const c = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (c) return c[3] ? +c[1] * 60 + +c[2] : +c[1];
  const h = /(\d+)\s*(?:h|시간)/i.exec(s), m = /(\d+)\s*(?:m(?!s)|분)/i.exec(s);
  if (h || m) return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0);
  const n = numOf(s);
  return n === null ? null : Math.round(sec || n > 600 ? n / 60 : n);
}
/** '0:01:30' · '90' → 초 */
function seconds(v: string | undefined): number | null {
  const c = /^(?:(\d+):)?(\d+):(\d{2})$/.exec((v ?? '').trim());
  return c ? +(c[1] ?? 0) * 3600 + +c[2] * 60 + +c[3] : numOf(v);
}

// ─── CSV ───────────────────────────────────────────────────────────────────
const COLS = {
  date: [/^start_time$/, /^(workout )?date$/, /^start( time)?$/, /^날짜$/, /^일자$/, /^운동\s?일(자)?$/, /^날짜/],
  end: [/^end_time$/, /^end( time)?$/],
  title: [/^title$/, /^workout name$/, /^workout$/, /^루틴/, /^운동 이름$/],
  ex: [/^exercise_title$/, /^exercise name$/, /^exercise$/, /^종목/, /^운동\s?종목/, /^운동\s?명$/, /^운동$/],
  w: [/^weight_(kg|lbs?)$/, /^weight\s*\((kgs?|lbs?)\)$/, /^weight$/, /^(무게|중량)/],
  wu: [/^weight[ _]unit$/, /^무게 단위$/],
  r: [/^reps?$/, /^repetitions?$/, /^(횟수|반복|렙|회)/],
  n: [/^set_index$/, /^set( order| number)?$/, /^sets$/, /^세트/],
  s: [/^duration_seconds$/, /^seconds$/, /^duration\s*\(s\)$/, /^time$/, /^시간\s*\(초\)$/, /^초$/],
  min: [/^duration$/, /^duration\s*\(sec\)$/, /^운동\s?시간/],
  dist: [/^distance(?![ _]unit)/, /^거리(?!\s*단위)/],
  du: [/^distance[ _]unit/, /^거리 단위/],
} as const;
type Col = keyof typeof COLS;

/** 세미콜론으로 나눈 파일(Strong 옛 파일 · 유럽 엑셀)도 읽는다 */
function table(text: string): string[][] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const semi = (first.match(/;/g) ?? []).length > (first.match(/[,\t]/g) ?? []).length;
  return parseCsv(text, semi ? ';' : undefined);
}

/** 운동 기록 표가 아니면 null */
export function readCsv(text: string, today: string): RawImport | null {
  const rows = table(text.replace(/^\uFEFF/, '').trim());
  // 위에 제목 줄이 있는 파일도 있다 — 앞 다섯 줄에서 칸 이름을 찾는다
  const names = (r: string[]) => r.map((h) => h.trim().toLowerCase());
  const find = (h: string[], c: Col) => { for (const re of COLS[c]) { const i = h.findIndex((x) => re.test(x)); if (i >= 0) return i; } return -1; };
  const at = rows.slice(0, 5).findIndex((r) => { const h = names(r); return find(h, 'date') >= 0 && find(h, 'ex') >= 0 && (find(h, 'r') >= 0 || find(h, 'n') >= 0 || find(h, 's') >= 0); });
  if (at < 0) return bodyCsv(rows, today);
  const head = names(rows[at]);
  const col = Object.fromEntries((Object.keys(COLS) as Col[]).map((c) => [c, find(head, c)])) as Record<Col, number>;
  const unitCol = head[col.w] ?? '';
  let unit: RawImport['unit'] = /kg|킬로/.test(unitCol) ? 'kg' : /lb|파운드/.test(unitCol) ? 'lb' : null;
  const days = new Map<string, RawDay & { raw: Map<string, { i: number | null; set: RawSet }[]> }>();
  const skipped: string[] = [];
  for (const r of rows.slice(at + 1)) {
    const cell = (c: Col) => (col[c] >= 0 ? r[col[c]]?.trim() : undefined);
    const name = cell('ex');
    const when = readWhen(cell('date') ?? '', today);
    if (!name || !when) { if (r.some((x) => x.trim())) skipped.push(r.filter(Boolean).join(' ').slice(0, 80)); continue; }
    const order = cell('n') ?? '';
    // Strong 은 쉬는 시간 · 메모도 한 줄로 적는다
    if (/rest|note/i.test(order)) continue;
    const wu = (cell('wu') ?? '').toLowerCase();
    if (!unit && wu) unit = wu.startsWith('lb') ? 'lb' : wu.startsWith('kg') ? 'kg' : null;
    const title = cell('title');
    const key = `${cell('date')}|${title ?? ''}`;
    let day = days.get(key);
    if (!day) {
      const end = readWhen(cell('end') ?? '', today)?.at ?? null;
      const min = end && when.at && end > when.at ? Math.round((end - when.at) / 60_000) : minutes(cell('min'), /sec/.test(head[col.min] ?? ''));
      const stop = end ?? (when.at && min ? when.at + min * 60_000 : when.at);
      day = { date: when.date, ...(title ? { title } : {}), ...(min ? { min } : {}), ...(stop ? { end: new Date(stop).toISOString() } : {}), exs: [], raw: new Map() };
      days.set(key, day);
    }
    const w = numOf(cell('w')) ?? 0, rep = numOf(cell('r')) ?? 0, s = seconds(cell('s')) ?? 0;
    const far = numOf(cell('dist')) ?? 0, by = `${head[col.dist] ?? ''} ${cell('du') ?? ''}`.toLowerCase();
    const km = !far ? 0 : /mi/.test(by) ? far * 1.609344 : /km|킬로/.test(by) ? far : /\(m\)|meter|_m\b| m$/.test(by) ? far / 1000 : 0;
    const list = day.raw.get(name) ?? [];
    day.raw.set(name, [...list, { i: numOf(order), set: { w, r: rep, ...(s > 0 ? { s } : {}), ...(km > 0 ? { km: Math.round(km * 100) / 100 } : {}) } }]);
  }
  const plural = /^sets$|세트\s?수/.test(head[col.n] ?? '');
  return {
    unit, skipped,
    days: [...days.values()].map(({ raw, ...d }) => ({
      ...d,
      exs: [...raw.entries()].map(([name, list]) => {
        // '세트' 칸이 번호(1 · 2 · 3)인지 몇 세트인지(3) — 한 줄뿐인데 2 이상이거나 칸 이름이 '세트 수'면 몇 세트다
        const many = plural || (list.length === 1 && (list[0].i ?? 0) >= 2 && /세트/.test(head[col.n] ?? ''));
        return { name, sets: list.flatMap(({ i, set }) => Array.from({ length: many ? Math.min(30, Math.max(1, i ?? 1)) : 1 }, () => ({ ...set }))) };
      }),
    })),
  };
}

/** 몸무게 표 — Hevy 몸 기록 · 체중계 앱 · FitNotes 의 Body(잰 것 · 값 · 단위가 따로인 표) */
function bodyCsv(rows: readonly string[][], today: string): RawImport | null {
  const low = (r: readonly string[]) => r.map((h) => h.trim().toLowerCase());
  const DATE = /^(?:date|날짜|일자|측정\s?일|start_time|create_time|time of measurement|time|timestamp)|(?:^|\.)(?:create|start)_time$|^date/, KG = /^(?:body ?)?weight(?:$|[ _(])|(?:^|\.)weight$|^(?:체중|몸무게)/;
  const at = rows.slice(0, 5).findIndex((r) => { const h = low(r); return h.some((x) => DATE.test(x)) && (h.some((x) => KG.test(x)) || (h.includes('measurement') && h.includes('value'))); });
  if (at < 0) return null;
  const h = low(rows[at]), d = h.findIndex((x) => DATE.test(x)), kind = h.indexOf('measurement');
  const w = kind >= 0 ? h.indexOf('value') : h.findIndex((x) => KG.test(x)), u = h.findIndex((x) => /^(?:weight[ _])?unit/.test(x));
  let unit: RawImport['unit'] = /kg/.test(h[w]) ? 'kg' : /lb/.test(h[w]) ? 'lb' : null;
  const by = new Map<string, number>();
  for (const r of rows.slice(at + 1)) {
    if (kind >= 0 && !/^(?:body ?)?weight$|체중|몸무게/i.test(r[kind]?.trim() ?? '')) continue;
    const when = readWhen(r[d] ?? '', today), v = numOf(r[w]);
    if (!when || when.date > today || !v || v < 20 || v > 600) continue;
    if (u >= 0 && !unit) unit = /^lb|^pound/i.test(r[u]?.trim() ?? '') ? 'lb' : /^k/i.test(r[u]?.trim() ?? '') ? 'kg' : null;
    by.set(when.date, v);
  }
  return by.size ? { unit, skipped: [], days: [...by.entries()].map(([date, bw]) => ({ date, exs: [], bw })) } : null;
}

// ─── 글 ────────────────────────────────────────────────────────────────────
const N = '(\\d+(?:[.,]\\d+)?)';
const KG = '(?:kgs?|키로|킬로(?:그램)?|㎏)';
const LB = '(?:lbs?|파운드)';
const REP = '(?:회|개|번|reps?)';
const SET = '(?:세트|셋트|셋|sets?)';
const SEC = '(?:초|secs?|s(?![a-z]))';
const X = '\\s*[x×*✕X]\\s*';
/** 세트 한 덩이 — 앞에 있는 것부터 맞춘다 */
const TOKENS: readonly [RegExp, (m: RegExpExecArray) => { w: number; r: number; s?: number; n: number; lb?: boolean; more?: number[] }][] = [
  // 5x5 100kg · 3 x 10 @ 60kg — 세트 × 횟수, 그 뒤에 무게
  [new RegExp(`^${N}${X}${N}(?:\\s*${REP})?(?:\\s*(?:@|at)\\s*|\\s+|(?<=[회개번s])\\s*)${N}\\s*(${KG}|${LB})(?!\\s*[x×*]?\\s*\\d)`, 'i'), (m) => ({ w: f(m[3]), lb: isLb(m[4]), r: f(m[2]), n: f(m[1]) })],
  // 10 x 135 lbs · 10 reps @ 110 lb · 15회 40kg — 횟수가 앞에 온다
  [new RegExp(`^${N}\\s*(?:${REP}\\s*(?:@|at|[x×*])?|[x×*✕X])\\s*${N}\\s*(${KG}|${LB})(?:\\s*[x×*,/·]?\\s*${N}\\s*${SET})?(?!\\s*[x×*]?\\s*\\d)`, 'i'), (m) => ({ w: f(m[2]), lb: isLb(m[3]), r: f(m[1]), n: f(m[4] ?? '1') })],
  // 100kg - 12, 9, 7 · 60kg 10/8/6 · 60kg 12 10 8 — 무게 하나에 횟수가 이어진다
  [new RegExp(`^${N}\\s*(${KG}|${LB})\\s*[-\\u2013:,x×]?\\s*(\\d+(?:\\s*${REP})?(?:\\s*[,/·-]\\s*\\d+(?![\\d.]|\\s*(?:${KG}|${LB}|${SET}|[x×*]))(?:\\s*${REP})?)+|\\d+(?:\\s+\\d+(?![\\d.]|\\s*(?:${KG}|${LB}|${SET}|[x×*]))){2,})`, 'i'),
    (m) => { const l = (m[3].match(/\d+/g) ?? []).map(Number); return { w: f(m[1]), lb: isLb(m[2]), r: l[0], n: 1, more: l.slice(1) }; }],
  // 60kg 5x5 · 60kg 10x3 · 60kg 3x10 — 횟수와 세트 가운데 큰 쪽이 횟수
  [new RegExp(`^${N}\\s*(${KG}|${LB})\\s+${N}${X}${N}(?!\\s*(?:${SET}|${REP}|${KG}|${LB}|[x×*\\d]))`, 'i'), (m) => ({ w: f(m[1]), lb: isLb(m[2]), r: Math.max(f(m[3]), f(m[4])), n: Math.min(f(m[3]), f(m[4])) })],
  // 60kg x 10회 x 3세트 · 60kg 10회 3세트 · 60x10x3 · 60x10
  [new RegExp(`^${N}\\s*(${KG}|${LB})?${X}${N}\\s*${REP}?(?:${X}${N}\\s*${SET}?|\\s*${N}\\s*${SET})?`, 'i'), (m) => ({ w: f(m[1]), lb: isLb(m[2]), r: f(m[3]), n: f(m[4] ?? m[5] ?? '1') })],
  [new RegExp(`^${N}\\s*(${KG}|${LB})\\s*[,/·]?\\s*${N}\\s*${SEC}(?:\\s*[x×*,/·]?\\s*${N}\\s*${SET})?`, 'i'), (m) => ({ w: f(m[1]), lb: isLb(m[2]), r: 0, s: f(m[3]), n: f(m[4] ?? '1') })],
  [new RegExp(`^${N}\\s*(${KG}|${LB})\\s*[,/·]?\\s*${N}\\s*${REP}?(?:\\s*[x×*,/·]?\\s*${N}\\s*${SET})?`, 'i'), (m) => ({ w: f(m[1]), lb: isLb(m[2]), r: f(m[3]), n: f(m[4] ?? '1') })],
  [new RegExp(`^${N}\\s*${REP}\\s*[x×*,/·]?\\s*${N}\\s*${SET}`, 'i'), (m) => ({ w: 0, r: f(m[1]), n: f(m[2]) })],
  [new RegExp(`^${N}\\s*${SEC}(?:\\s*[x×*,/·]?\\s*${N}\\s*${SET})?`, 'i'), (m) => ({ w: 0, r: 0, s: f(m[1]), n: f(m[2] ?? '1') })],
  [new RegExp(`^${N}\\s*분(?:\\s*[x×*,/·]?\\s*${N}\\s*${SET})?`, 'i'), (m) => ({ w: 0, r: 0, s: f(m[1]) * 60, n: f(m[2] ?? '1') })],
  [new RegExp(`^${N}\\s*${REP}`, 'i'), (m) => ({ w: 0, r: f(m[1]), n: 1 })],
];
const f = (v: string) => Number(v.replace(',', '.'));
const isLb = (v: string | undefined) => !!v && new RegExp(`^${LB}$`, 'i').test(v);
/** 줄 앞의 번호 — '1세트' · '1.' · '#1' · '1)' · 'SET 1' */
const LEAD = new RegExp(`^(?:#\\s*\\d+|\\d+\\s*${SET}\\s*[:.)]?|set\\s*\\d+\\s*[:.)]?|\\d+\\s*[.)]\\s+(?=\\d)|[-•·✓✔☑■▪*]+)\\s*`, 'i');

/** '체중 72.5kg' · '몸무게: 72.5' — 줄 전체일 때만('체중 스쿼트 20회'는 종목이다) */
const BODY = new RegExp(`^(?:체중|몸무게|공복\\s?(?:체중|몸무게)?|(?:body ?)?weight)\\s*[:：=]?\\s*(\\d{2,3}(?:[.,]\\d+)?)\\s*(${KG}|${LB})?\\.?$`, 'i');
/** 날짜 뒤에 무게 하나만 — 체중을 적어 온 메모 */
const ONLY_KG = new RegExp(`^(\\d{2,3}(?:[.,]\\d+)?)\\s*(${KG})$`, 'i');

interface Got { sets: RawSet[]; lb: boolean; rest: string }
/** 글 앞에서부터 세트를 읽는다. 남은 글이 있으면 rest */
function readSets(text: string): Got {
  let s = text.trim(), lb = false;
  const sets: RawSet[] = [];
  for (;;) {
    s = s.replace(/^[\s,/|·;:~()[\]]+/, '');
    // '60kg' 뒤에 10 · 8 · 6 처럼 횟수만 이어지면 무게는 그대로
    const hit = TOKENS.map(([re, make]) => { const m = re.exec(s); return m ? { m, v: make(m) } : null; }).find(Boolean);
    if (!hit) break;
    const { w, r, s: sec, n, lb: l, more } = hit.v;
    lb ||= !!l;
    for (let i = 0; i < Math.min(30, Math.max(1, Math.round(n))); i++) sets.push({ w, r, ...(sec ? { s: sec } : {}) });
    for (const x of more ?? []) sets.push({ w, r: x });
    s = s.slice(hit.m[0].length);
  }
  return { sets, lb, rest: s.trim() };
}
const FIRST_SET = TOKENS.map(([re]) => new RegExp(re.source.slice(1), 'i'));
/** 세트가 시작하는 자리 — 종목 이름 안의 숫자('45도 레그프레스')는 세트가 아니다 */
function setAt(s: string): number {
  let at = -1;
  for (const re of FIRST_SET) { const m = re.exec(s); if (m && (at < 0 || m.index < at)) at = m.index; }
  return at;
}

/** 메모장 · 카톡에 적어 둔 운동. known: 이 이름이 종목인가(숫자만 있는 줄을 읽을 때 쓴다) */
export function readText(text: string, today: string, known: (name: string) => 'load' | 'body' | null = () => null): RawImport {
  const days: RawDay[] = [];
  const skipped: string[] = [];
  const whens: WhenBits[] = [];
  let day: RawDay | null = null, ex: RawEx | null = null, lb = false, kg = false;
  const start = (date: string | null, title?: string) => { day = { date, ...(title ? { title } : {}), exs: [] }; days.push(day); whens.push({}); ex = null; };
  const named = (name: string): RawEx => { if (!day) start(null); ex = { name, sets: [] }; day!.exs.push(ex); return ex; };
  for (const line of text.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    // 날짜 줄
    const word = /^(오늘|어제|그저께|그제)(?=\s|$|[,:(])/.exec(raw)?.[1];
    const ago = word === '오늘' ? 0 : word === '어제' ? 1 : word ? 2 : -1;
    const when = ago >= 0 ? { date: shift(today, -ago) } : setAt(raw) === 0 && !/^\d{1,4}\s*[-./년월]\s*\d/.test(raw) ? null : readWhen(raw, today);
    if (when && when.date <= today) {
      const rest = raw.replace(/^(오늘|어제|그저께|그제)/, '').replace(DATE_EN, '').replace(/^\[?\s*(\d{2,4}\s*[-./년]\s*)?\d{1,2}\s*[-./월]\s*\d{1,2}\s*일?\.?/, '').replace(/(오전|오후)?\s*\d{1,2}:\d{2}(:\d{2})?/, '')
        .replace(/[([]?\s*(월|화|수|목|금|토|일)(요일)?\s*[)\]]|^\s*(월|화|수|목|금|토|일)요일/, '').replace(/^[\s\])\-:,·|]+|[\s\-:,·|]+$/g, '');
      const alone = ONLY_KG.exec(rest);
      const body = setAt(rest) >= 0 || !!alone || BODY.test(rest);
      start(when.date, !body && rest && rest.length <= 40 ? rest : undefined);
      const [y, m, d] = when.date.split('-').map(Number);
      // 다른 해에 읽어도 같은 날이면 해가 적힌 것이다
      whens[whens.length - 1] = ago >= 0 || readWhen(raw, shift(today, -800))?.date === when.date ? { y, m, d } : { m, d, when: raw.slice(0, 24) };
      if (!body) continue;
      if (!take(alone ? `체중 ${rest}` : rest)) skipped.push(raw);
      continue;
    }
    if (!take(raw)) skipped.push(raw);
  }
  const [ty, tm, td] = today.split('-').map(Number);
  datesIn(whens, today, new Date(ty, tm - 1, td, 12).getTime()).forEach((x, i) => { if (x) days[i].date = x; });
  return { days: days.filter((d) => d.bw || d.exs.some((e) => e.sets.length || e.count)), unit: kg ? 'kg' : lb ? 'lb' : null, skipped };

  function take(raw: string): boolean {
    // '운동 종목이 아닌 머리말' — 총 볼륨 · 운동 시간
    const min = /^(?:총\s*)?(?:운동\s*)?시간\s*[:\s]\s*(.+)$/.exec(raw);
    if (min && day) { const v = minutes(min[1], false); if (v) { day.min = v; return true; } }
    if (/^(총|합계|볼륨|칼로리|메모|휴식)/.test(raw)) return true;
    const body = BODY.exec(raw);
    if (body) { if (!day) start(null); day!.bw = f(body[1]); if (isLb(body[2])) lb = true; else if (body[2]) kg = true; return true; }
    const s = raw.replace(LEAD, '')
      // '2kg 오른팔 20개' — 어느 쪽인지는 적을 자리가 없다
      .replace(new RegExp(`(\\d\\s*(?:${KG}|${LB}))\\s*(?:오른|왼|양|한)\\s*(?:팔|손|다리|발|쪽)\\s*(?=\\d)`, 'gi'), '$1 ')
      .replace(/^(?:빈\s*(?:봉|바)|맨몸|무중량)\s*(?=\d+\s*(?:회|개|번))/, '');
    const at = setAt(s);
    const unit = (t: string, l: boolean) => { const k = new RegExp(`\\d\\s*${KG}`, 'i').test(t); lb ||= l; kg ||= k; if (ex && (l || k)) ex.unit = l ? 'lb' : 'kg'; };
    if (at === 0) {
      const g = readSets(s);
      if (!ex || (g.rest && !/^[()\d\s,.~/-]*$/.test(g.rest))) {
        // '10회 푸시업' · '60kg 10회 벤치프레스'
        if (!g.rest || /^\d/.test(g.rest)) return false;
        named(g.rest.replace(/[:\-–]+$/, '').trim()).sets.push(...g.sets);
      } else ex.sets.push(...g.sets);
      unit(s, g.lb);
      return true;
    }
    if (at > 0) {
      const name = s.slice(0, at).replace(/[\s:：\-–,·|(]+$/, '').replace(/^\d+\s*[.)]\s*/, '').trim();
      if (!name || !/[A-Za-z가-힣]/.test(name)) return false;
      const g = readSets(s.slice(at));
      // '벤치프레스 3세트 60kg 10회' — 앞의 몇 세트는 뒤의 세트를 되풀이한 것
      const n = new RegExp(`^(.*?)\\s*${N}\\s*${SET}$`, 'i').exec(name);
      const sets = n && g.sets.length === 1 ? Array.from({ length: Math.min(30, f(n[2])) }, () => ({ ...g.sets[0] })) : g.sets;
      named(n ? n[1].trim() : name).sets.push(...sets);
      unit(s, g.lb);
      return true;
    }
    // 이름 뒤에 숫자만 — '풀업 10 8 6' · '벤치프레스 60 10'
    const bare = /^(.*?[A-Za-z가-힣)])\s*(?:\s|[-–:]\s*(?=\d))((?:\d+(?:\.\d+)?[\s,/]*)+)$/.exec(s);
    if (bare) {
      const kind = known(bare[1]);
      const nums = bare[2].split(/[\s,/]+/).filter(Boolean).map(Number);
      if (kind === 'body') { named(bare[1]).sets.push(...nums.map((r) => ({ w: 0, r }))); return true; }
      if (kind === 'load' && nums.length % 2 === 0) { named(bare[1]).sets.push(...nums.flatMap((w, i) => (i % 2 ? [] : [{ w, r: nums[i + 1] }]))); return true; }
      return false;
    }
    // 이름만 있는 줄 — 아래 줄에 세트가 이어진다
    const name = s.replace(/[:：]$/, '').trim();
    if (/^[A-Za-z가-힣0-9()\s/·&'’.-]{2,40}$/.test(name) && /[A-Za-z가-힣]/.test(name)) {
      if (known(name)) { named(name); return true; }
      if (day && !day.exs.length && !day.title) { day.title = name; return true; }
      named(name);
      return true;
    }
    return false;
  }
}

/** 날짜에서 n 일 */
export function shift(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
