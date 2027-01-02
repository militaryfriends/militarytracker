/**
 * 회원의 기록 한 벌(2027-01-03 대표: "식단, 루틴과 기록 모두와 유기적으로 연결되면서 답해야 한다 · 기록도 한 달 넘게 읽게") — 모델에 주는 <record>.
 *
 * 전에는 질문 종류마다 그 몫만 잘라 주었다. 식단을 물으면 루틴과 운동 기록을, 운동을 물으면 체중과 먹은 양을 아예 몰랐고,
 * 루틴은 종목 이름만 알아서 회원이 4세트로 정해 둔 종목을 "3세트" 라고 말했다(1/3 의견).
 * 이제 무엇을 묻든 같은 한 벌을 준다: 지금 루틴(세트 · 횟수 · 정해 둔 무게) · 부위별 일주일 세트 · 8주 운동일지 · 주마다 체중 · 날마다 먹은 양.
 * 판정은 그대로 <status> 가 한다(코드가 계산). 여기에는 사실만 적는다.
 *
 * 넣지 않는 것: 먹은 음식 이름(앱 안내 · 방침 3절), 건강 앱에서 온 체중(Apple 5.1.3 · Health Connect — 부르는 쪽이 뺀다), 메모 · 이름 · 사는 곳.
 * 길이는 RECORD_MAX 글자까지 — 넘치면 오래된 날부터 종목별 최고 세트로 줄인다. 순수 함수.
 */
import { EX_META } from './catalog';
import type { SigLog, SigWeight } from './signals';
import { fullDay, type SigMeal } from './diet';
import { CARDIO_DAY_IDX } from '../engine/cardio';

export interface RecDay {
  name: string;
  ids: string[];
  /** 회원이 정한 세트 수 · 앱이 이 회원에게 맞춘 세트 수(앱 PlanDay.sets · auto) */
  sets: Record<string, number>;
  auto: Record<string, number>;
  /** 정해 둔 무게 · 횟수(앱 PlanDay.aim) */
  aim: Record<string, { w?: number; r?: number }>;
}
export interface RecIn {
  /** 회원이 있는 곳의 오늘 */
  today: string;
  level: 1 | 2 | 3;
  plan: RecDay[];
  /** 직접 만든 루틴인가 */
  own: boolean;
  logs: SigLog[];
  weights: SigWeight[];
  /** 먹은 것 기록 — 보기를 켜지 않았으면 null */
  meals: SigMeal[] | null;
  /** 먹은 것을 며칠까지 보나(회원이 허락한 만큼) */
  mealDays: number;
  dayKcal?: number | null;
  exNames: Record<string, string>;
  /** 이번 질문이 짚은 종목 — 이것만 8주보다 앞의 기록까지 찾아 적는다(talk.askedExercises) */
  deep?: string[];
  /** 오래된 변화를 물었다(talk.LONG_Q) — 8주보다 앞은 달마다 한 줄 */
  long?: boolean;
}
/** 앱이 계산해 보낸 부위별 일주일 세트 — 루틴대로 했을 때 / 이 회원의 목표(앱 utils/volume.weekVolume) */
export interface RecVolume { part: string; sets: number; goal: number }

/** <record> 글자 수 상한 */
export const RECORD_MAX = 9_000;
/** 운동일지: 세트까지 적는 날 수 · 그 앞으로 종목별 최고만 적는 날 수 */
export const RECORD_FULL_DAYS = 31;
export const RECORD_DAYS = 56;

const DAY = 86_400_000;
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const n = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dow = (d: string) => WEEK[new Date(`${d}T00:00:00Z`).getUTCDay()];
const ago = (k: number) => (k === 0 ? '오늘' : k === 1 ? '어제' : `${k}일 전`);
const fix = (x: number) => String(Math.round(x * 100) / 100);
const timed = (id: string) => (EX_META[id]?.[2] ?? '').includes('초');

/** 이 회원이 이 종목을 하는 세트 수 — 앱 utils/prescription.ts 와 같은 차례: 회원이 정한 수 → 앱이 맞춘 수 → 종목 표(경력으로 더하고 뺀 수) */
export function setsFor(id: string, day: Pick<RecDay, 'sets' | 'auto'> | null | undefined, level: 1 | 2 | 3): number | null {
  const own = day?.sets[id] ?? day?.auto[id];
  if (own && own >= 1) return Math.min(10, Math.round(own));
  const m = EX_META[id];
  if (!m) return null;
  return level === 1 ? Math.max(2, m[1] - 1) : level === 3 && m[3] ? m[1] + 1 : m[1];
}

const reps = (r: string) => r.replace(/회$/, '').replace('-', '~');

/** "벤치프레스 4세트 × 6~10회, 60kg 8회로 정해 둠" */
function exLine(id: string, day: RecDay, level: 1 | 2 | 3, nameOf: (id: string) => string | undefined): string | null {
  const name = nameOf(id);
  if (!name) return null;
  const s = setsFor(id, day, level);
  const r = EX_META[id]?.[2];
  const aim = day.aim[id];
  const own = day.sets[id] !== undefined;
  return [
    `${name}${s ? ` ${s}세트` : ''}${r ? ` × ${timed(id) ? reps(r) : `${reps(r)}회`}` : ''}`,
    ...(own ? ['세트 수는 회원이 정함'] : []),
    ...(aim?.w || aim?.r ? [`${[aim.w ? `${fix(aim.w)}kg` : '', aim.r ? `${aim.r}${timed(id) ? '초' : '회'}` : ''].filter(Boolean).join(' × ')}로 정해 둠`] : []),
  ].join(', ');
}

type Ex = SigLog['exercises'][number];
const setsOf = (x: Ex) => (x.sets?.length ? x.sets : x.best ? [x.best] : []).filter((s) => Number.isFinite(s.w) && s.r > 0 && s.w >= 0).slice(0, 10);
const e1 = (s: { w: number; r: number }) => (s.w > 0 ? s.w * (1 + s.r / 30) : s.r / 1000);
/** "60kg 10·9·8" — 무게가 바뀌면 / 로 나눈다 */
function setText(x: Ex): string {
  const g: { w: number; r: number[] }[] = [];
  for (const s of setsOf(x)) { const t = g[g.length - 1]; if (t && t.w === s.w) t.r.push(s.r); else g.push({ w: s.w, r: [s.r] }); }
  const u = timed(x.id) ? '초' : '회';
  return g.map((t) => (t.w > 0 ? `${fix(t.w)}kg ${t.r.join('·')}` : `${t.r.join('·')}${u}`)).join(' / ');
}

/** 앱이 보낸 부위별 세트 — 정해 둔 부위 이름 · 범위 안 숫자만 */
const PART_KO: Record<string, string> = { chest: '가슴', back: '등', legs: '하체', shoulders: '어깨', biceps: '이두', triceps: '삼두', abs: '복근' };
export function volumeOf(raw: unknown): RecVolume[] {
  if (!Array.isArray(raw)) return [];
  const ok = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 99;
  return raw.slice(0, 7).flatMap((x: { part?: unknown; sets?: unknown; goal?: unknown } | null) => {
    const part = typeof x?.part === 'string' && Object.prototype.hasOwnProperty.call(PART_KO, x.part) ? PART_KO[x.part] : '';
    return part && ok(x?.sets) && ok(x?.goal) ? [{ part, sets: Math.round((x.sets as number) * 2) / 2, goal: Math.round(x.goal as number) }] : [];
  });
}

/** 저장된 루틴 → 코치가 읽을 날들(모양이 다르면 그 칸만 버린다) */
export function planDaysOf(raw: unknown): RecDay[] {
  const nums = (x: unknown): Record<string, number> => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x as Record<string, unknown> : {})
    .filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] >= 1 && e[1] <= 10));
  return (Array.isArray(raw) ? raw : []).slice(0, 7).map((d: Record<string, unknown> | null, i) => ({
    name: (typeof d?.name === 'string' ? d.name.replace(/[<>{}\n\r]/g, '').trim().slice(0, 20) : '') || `${i + 1}일차`,
    ids: (Array.isArray(d?.ids) ? d.ids : []).filter((x): x is string => typeof x === 'string').slice(0, 20),
    sets: nums(d?.sets), auto: nums(d?.auto),
    aim: Object.fromEntries(Object.entries(d?.aim && typeof d.aim === 'object' ? d.aim as Record<string, { w?: unknown; r?: unknown } | null> : {}).flatMap(([id, v]) => {
      const w = Number(v?.w), r = Number(v?.r);
      const one = { ...(w > 0 && w < 1000 ? { w } : {}), ...(r >= 1 && r < 1000 ? { r: Math.round(r) } : {}) };
      return Object.keys(one).length ? [[id, one]] : [];
    })),
  }));
}

/**
 * <record> 의 글. hush = 임신 · 위기 · 섭식 이야기 중 — 체중과 먹은 양은 주지 않는다.
 * 비어 있으면 빈 글(루틴도 기록도 없는 회원).
 */
export function recordText(i: RecIn, o: { hush?: boolean; volume?: readonly RecVolume[] } = {}): string {
  const names: Record<string, string> = i.exNames;
  const nameOf = (id: string): string | undefined => EX_META[id]?.[0] ?? names[id];
  const today = n(i.today);
  const head = [`오늘: ${i.today} (${dow(i.today)}요일)`];
  const plan = i.plan.filter((d) => d.ids.length).map((d) => `- ${d.name}: ${d.ids.map((id) => exLine(id, d, i.level, nameOf)).filter(Boolean).join(' / ')}`);
  if (plan.length) head.push(`지금 루틴(${i.own ? '회원이 직접 만든 것, ' : ''}한 바퀴 ${plan.length}일) — 종목마다 이 회원이 실제로 하는 세트 수 × 한 세트에 채울 횟수`, ...plan);
  if (o.volume?.length) {
    // 견주는 것은 코드가 한다 — 8/18 을 두고 '목표에 가깝다'고 한 적이 있다(1/3 실제 AI 점검)
    const r = (v: RecVolume) => v.sets / Math.max(1, v.goal);
    const say = (list: RecVolume[]) => list.map((v) => `${v.part} ${fix(v.sets)}세트(목표 ${v.goal})`).join(' · ');
    const low = o.volume.filter((v) => r(v) < 0.75).sort((a, b) => r(a) - r(b)), high = o.volume.filter((v) => r(v) > 1.35).sort((a, b) => r(b) - r(a));
    const ok = o.volume.filter((v) => !low.includes(v) && !high.includes(v));
    head.push(`부위별 일주일 세트(루틴을 한 바퀴 돌 때, 이 회원에게 맞는 목표와 견줘): ${[low.length ? `모자람 ${say(low)}` : '', ok.length ? `알맞음 ${say(ok)}` : '', high.length ? `많음 ${say(high)}` : ''].filter(Boolean).join(' / ')}`);
    // 무엇부터 늘릴지도 코드가 고른다 — 가장 많이 모자란 부위(작은 부위가 비율로 앞서지 않게 세트 수의 차이로)
    const first = [...low].sort((a, b) => (b.goal - b.sets) - (a.goal - a.sets))[0];
    if (first) head.push(`먼저 늘릴 부위 하나: ${first.part}(${fix(first.goal - first.sets)}세트 모자람)`);
  }

  const logs = [...i.logs].filter((l) => isDay(l.date) && today - n(l.date) >= 0 && today - n(l.date) <= RECORD_DAYS)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const row = (l: SigLog): string => {
    const at = `- ${md(l.date)} ${dow(l.date)}(${ago(today - n(l.date))})`;
    const min = l.durationSec ? Math.round(l.durationSec / 60) : 0;
    if (l.dayIdx === CARDIO_DAY_IDX) return `${at} 유산소: ${nameOf(l.exercises[0]?.id ?? '') ?? '유산소'}${min ? ` ${min}분` : ''}`;
    const ex = l.exercises.flatMap((x) => { const nm = nameOf(x.id), s = setText(x); return nm && s ? [`${nm} ${x.sets?.length ? '' : '최고 '}${s}`] : []; });
    return `${at}${l.dayName ? ` ${l.dayName}` : ''}${min >= 5 ? ` ${min}분` : ''}: ${ex.length ? ex.join(', ') : `${l.totalSets}세트`}`;
  };
  /** 앞쪽 k 번은 세트까지, 나머지는 종목별 최고 세트 */
  const diary = (k: number): string[] => {
    if (!logs.length) return ['운동 기록(최근 8주): 없음'];
    const old = logs.slice(k);
    const best = new Map<string, { s: { w: number; r: number }; date: string; n: number }>();
    for (const l of old) for (const x of l.exercises) {
      const s = setsOf(x).sort((a, b) => e1(b) - e1(a))[0];
      if (!s || !nameOf(x.id)) continue;
      const had = best.get(x.id);
      if (!had || e1(s) > e1(had.s)) best.set(x.id, { s, date: l.date, n: (had?.n ?? 0) + 1 }); else had.n++;
    }
    return [
      `운동 기록(최근 8주 ${logs.length}번, 가까운 날부터) — 무게와 세트별 횟수`,
      ...logs.slice(0, k).map(row),
      ...(old.length ? [`그보다 앞(${md(old[old.length - 1].date)}~${md(old[0].date)}, ${old.length}번) 종목별 최고 세트: ${[...best].sort((a, b) => b[1].n - a[1].n).slice(0, 16)
        .map(([id, b]) => `${nameOf(id)} ${b.s.w > 0 ? `${fix(b.s.w)}kg × ` : ''}${b.s.r}${timed(id) ? '초' : '회'}(${md(b.date)})`).join(' · ') || '세트 기록 없음'}`] : []),
    ];
  };

  const tail: string[] = [];
  if (!o.hush) {
    const ws = [...i.weights].filter((w) => isDay(w.date) && Number.isFinite(w.kg) && today - n(w.date) >= 0 && today - n(w.date) <= RECORD_DAYS).sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')));
    // 한 주에 하나(그 주 마지막) — 같은 날을 여러 번 쟀으면 마지막
    const byWeek = new Map<number, SigWeight>();
    for (const w of ws) byWeek.set(Math.floor((today - n(w.date)) / 7), w);
    if (byWeek.size) tail.push(`체중(주마다 마지막으로 잰 것): ${[...byWeek.values()].map((w) => `${md(w.date)} ${fix(w.kg)}kg`).join(' → ')}`);
    if (i.meals) {
      const days = new Map<string, SigMeal[]>();
      for (const m of i.meals) if (isDay(m.date) && today - n(m.date) >= 0 && today - n(m.date) <= i.mealDays) days.set(m.date, [...(days.get(m.date) ?? []), m]);
      if (days.size) tail.push(`먹은 것 기록(최근 ${i.mealDays}일, 날마다 칼로리 · 단백질 합계. 끼니를 다 적지 않은 날은 합계 대신 적은 끼니만 — 적게 먹은 날이 아니라 덜 적은 날이다): ${[...days].sort((a, b) => b[0].localeCompare(a[0])).map(([d, m]) => {
        const sum = (f: (x: SigMeal) => number) => Math.round(m.reduce((a, x) => a + (f(x) || 0), 0));
        const slots = new Set(m.map((x) => x.t));
        if (d !== i.today && !fullDay(slots, sum((x) => x.kcal), i.dayKcal ?? Infinity)) return `${md(d)} ${[...slots].join(' · ')}만 적음`;
        return `${md(d)} ${sum((x) => x.kcal)}kcal · ${sum((x) => x.p)}g${d === i.today ? '(오늘, 지금까지)' : ''}`;
      }).join(', ')}`);
      else tail.push(`먹은 것 기록(최근 ${i.mealDays}일): 없음`);
    }
  }

  // 이번 질문에 맞춰 더 깊게 — 짚은 종목은 있는 기록을 다, 오래된 변화를 물었으면 달마다
  const past = [...i.logs].filter((l) => isDay(l.date) && n(l.date) <= today).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  const more: string[] = [];
  for (const id of i.deep ?? []) {
    const hist = past.flatMap((l) => { const s = l.exercises.filter((x) => x.id === id).flatMap(setsOf).sort((a, b) => e1(b) - e1(a))[0]; return s ? [{ date: l.date, s }] : []; });
    if (!nameOf(id) || hist.length < 2) continue;
    // 길면 앞쪽은 달마다 가장 좋은 날 하나로
    const near = hist.slice(-12);
    const far = new Map<string, (typeof hist)[number]>();
    for (const h of hist.slice(0, -12)) { const m = h.date.slice(0, 7); const had = far.get(m); if (!had || e1(h.s) > e1(had.s)) far.set(m, h); }
    more.push(`${nameOf(id)} 전체 기록(${hist.length}번, 날마다 가장 좋은 세트. 오래된 것부터): ${[...far.values(), ...near].map((h, k, a) => `${h.date.slice(0, 4) === (a[k - 1]?.date ?? i.today).slice(0, 4) ? '' : `${h.date.slice(0, 4)}년 `}${md(h.date)} ${h.s.w > 0 ? `${fix(h.s.w)}kg × ` : ''}${h.s.r}${timed(id) ? '초' : '회'}`).join(' → ')}`);
  }
  if (i.long) {
    const months = new Map<string, number>();
    for (const l of past) months.set(l.date.slice(0, 7), (months.get(l.date.slice(0, 7)) ?? 0) + 1);
    if (months.size > 2) more.push(`달마다 운동한 횟수: ${[...months].slice(-12).map(([m, c]) => `${m} ${c}번`).join(' · ')}`);
    const kg = new Map<string, number>();
    if (!o.hush) for (const w of [...i.weights].filter((x) => isDay(x.date) && Number.isFinite(x.kg)).sort((a, b) => a.date.localeCompare(b.date))) kg.set(w.date.slice(0, 7), w.kg);
    if (kg.size > 2) more.push(`달마다 마지막 체중: ${[...kg].slice(-12).map(([m, v]) => `${m} ${fix(v)}kg`).join(' → ')}`);
  }

  let k = logs.filter((l) => today - n(l.date) <= RECORD_FULL_DAYS).length;
  const all = () => [...head, ...diary(k), ...more, ...tail].join('\n');
  let out = all();
  while (out.length > RECORD_MAX && k > 3) { k--; out = all(); }
  return plan.length || logs.length || tail.length ? out.slice(0, RECORD_MAX) : '';
}
