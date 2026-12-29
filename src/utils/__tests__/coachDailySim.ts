/** 60일 흉내(12/29) — 열 사람이 하루에 앱을 2~6번 켠다고 하고 규칙을 그대로 돌린다. 시험(coachDaily.test.ts)과 보고 숫자가 같이 쓴다 */
import type { Ans, Facts, Talk } from '../../data/coachTalk';
import { answerTalk, between, holidayOf, missTalk, NO_TALK, pickTalk, seeTalk, softOf, toldPct, pctToldOf, toldTalk, yesterday, type TalkLog } from '../coachDaily';
import type { AskTab } from '../coachBook';
import { monthsToday, weekRun } from '../stageCheer';
import { justBack, lastRest, restNow, startRest, type Rest } from '../restDays';

export interface Person {
  name: string; /** 주에 몇 번 하나 */ goal: number; /** 운동하는 요일 */ on: readonly number[]; /** 그날 정말 할 확률 */ will: number;
  hours: readonly number[]; /** 운동하는 시각 */ gym: number; meals: number; weighs: number; answers: number; closes: number;
  pro?: boolean; noFood?: boolean; restSet?: boolean; away?: readonly [number, number]; pain?: readonly [number, number]; total?: number; joined?: number;
  mood?: (d: number) => Ans | null; asks?: number; pct?: number;
  /** 며칠을 돌리나(없으면 60) · 프로젝트를 시작한 지 d 일째의 진행률 */
  days?: number; pctAt?: (d: number) => number;
  /** 케어 말(12/30)까지 : 아픈 곳 · 버거운 무게 · 바꾼 종목 · 쉬어 가기. restAt = 며칠째에 닷새 쉬겠다고 하나 */
  care?: boolean; restAt?: number;
}
export const PEOPLE: readonly Person[] = [
  { name: '꾸준한 사람(주 4회, 답 잘 함)', goal: 4, on: [1, 2, 4, 6], will: 0.92, hours: [8, 12, 18, 21], gym: 19, meals: 0.8, weighs: 7, answers: 0.7, closes: 0, pro: true, total: 40, joined: 60, restSet: true, asks: 0.3 },
  { name: '들쭉날쭉(주 3회 계획, 절반만 함)', goal: 3, on: [1, 3, 5], will: 0.5, hours: [9, 13, 19], gym: 20, meals: 0.4, weighs: 14, answers: 0.4, closes: 0.1, pro: true, total: 12, joined: 20, asks: 0.2 },
  { name: '늘 피곤한 직장인(아침 7시, 밤 11시)', goal: 3, on: [2, 4, 6], will: 0.6, hours: [7, 23], gym: 21, meals: 0.2, weighs: 30, answers: 0.6, closes: 0.1, total: 5, joined: 10, mood: () => 'tired' },
  { name: '무릎이 아픈 사람(10~24일째)', goal: 3, on: [1, 3, 5], will: 0.7, hours: [8, 18], gym: 18, meals: 0.5, weighs: 10, answers: 0.8, closes: 0, pro: true, total: 25, joined: 90, pain: [10, 24] },
  { name: '무료 회원 첫 두 달', goal: 3, on: [1, 3, 6], will: 0.6, hours: [10, 15, 20], gym: 17, meals: 0.1, weighs: 20, answers: 0.5, closes: 0.1, total: 0, joined: 0 },
  { name: '3주 쉬었다 돌아온 사람', goal: 4, on: [1, 2, 4, 5], will: 0.8, hours: [12, 19], gym: 19, meals: 0.3, weighs: 14, answers: 0.5, closes: 0.1, pro: true, total: 60, joined: 200, away: [15, 37] },
  { name: '먹는 일로 힘들어한 회원', goal: 2, on: [2, 5], will: 0.7, hours: [9, 14, 20], gym: 15, meals: 0.6, weighs: 5, answers: 0.5, closes: 0, pro: true, total: 15, joined: 40, noFood: true },
  { name: '늘 무시하고 닫는 사람', goal: 3, on: [1, 3, 5], will: 0.7, hours: [8, 12, 16, 20], gym: 19, meals: 0.3, weighs: 14, answers: 0, closes: 0.7, pro: true, total: 30, joined: 45 },
  { name: '프리미엄 첫 두 달', goal: 3, on: [2, 4, 6], will: 0.75, hours: [8, 13, 21], gym: 18, meals: 0.6, weighs: 9, answers: 0.7, closes: 0, pro: true, total: 0, joined: 0, pct: 0, asks: 0.4 },
  { name: '거의 매일 하는 새벽형, 곧 1년', goal: 6, on: [1, 2, 3, 4, 5, 6], will: 0.95, hours: [5, 12, 20], gym: 6, meals: 0.7, weighs: 7, answers: 0.5, closes: 0.1, pro: true, total: 190, joined: 330, pct: 48, restSet: true },
];
export interface Shown { d: number; date: string; hour: number; tab: AskTab; talk: Talk; line: string; text: string; f: Facts; answer: Ans | null }
/** 심은 숫자로 늘 같은 값이 나오는 주사위 */
const dice = (seed: number) => { let x = seed >>> 0; return () => { x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; let y = x; y = Math.imul(y ^ (y >>> 12), 0x297a2d39) >>> 0; return ((y ^ (y >>> 15)) >>> 0) / 4294967296; }; };
const DAYS_IN = 60;
const NAMES = ['가슴 · 삼두', '등 · 이두', '하체', '어깨'];
const MOVES = [['벤치프레스', '인클라인 덤벨프레스', '케이블 플라이'], ['랫풀다운', '바벨로우', '덤벨컬'], ['스쿼트', '레그프레스', '레그컬'], ['숄더프레스', '사이드 레터럴 레이즈', '페이스풀']];
export const fill = (line: string, v: Record<string, string | number>): string => line.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`));

/** 구독 쪽에서 저절로 뜨는 것까지 같이 돌릴 때(nudgeSixty1229.test.ts). 켤 때마다 먼저 부르고, 띄웠으면 그 켬에는 일상 말이 없다 */
export interface Hook { open(o: { at: number; date: string; tab: AskTab; autos: number; hour: number; did: readonly string[]; f: Facts; rest: Rest | null }): { shown: number; hold: boolean; keep: number }; cheer(at: number, autos: number): boolean; said(at: number, talk: Talk): void }
export function live(p: Person, seed: number, from = '2026-12-28', hook?: Hook): { shown: Shown[]; opens: number; asks: number[] } {
  const r = dice(seed);
  let log: TalkLog = NO_TALK;
  const shown: Shown[] = []; const asks: number[] = [];
  let opens = 0, total = p.total ?? 0, idx = 0, weighed = 3, streak = 0;
  const did: string[] = p.total ? [new Date(Date.parse(from) - 2 * 86_400_000).toISOString().slice(0, 10)] : [];
  const best: Record<string, number> = {};
  let rests: Rest[] = [], lastAt: string | null = null, heavy: string | null = null, swap: { n: number; ex: string } | null = null, sore = false;
  for (let d = 0; d < (p.days ?? DAYS_IN); d++) {
    const date = new Date(Date.parse(`${from}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    let autos = 0; asks.push(0);
    if (p.away && d >= p.away[0] && d < p.away[1]) { streak = 0; continue; }
    weighed++;
    if (r() < 1 / p.weighs) weighed = 0;
    const slots: string[] = [];
    let kcal = 0, pr0 = 0, doneAt = -1, doneName = '', pr: string | null = null, partial = false;
    if (p.restAt === d) rests = startRest(rests, 5, date, Date.parse(date));
    const plans = p.on.includes(dow) && r() < p.will && !restNow(rests, date, lastAt);
    const pain = !!p.pain && d >= p.pain[0] && d < p.pain[1];
    if (p.care && pain) sore = true;
    if (p.pain && d === p.pain[0]) log = answerTalk(log, 'hurt', { today: date, now: Date.parse(date) });
    const hrs = [...p.hours.filter(() => r() < 0.85), ...(plans ? [p.gym + 1] : [])].sort((a, b) => a - b);
    for (const hour of hrs) {
      const at = Date.parse(`${date}T00:00:00Z`) + (hour + r() * 0.8) * 3_600_000;
      for (const [s, h] of [['아침', 8], ['점심', 13], ['저녁', 19]] as const) if (hour >= h && !slots.includes(s) && r() < p.meals) { slots.push(s); kcal += 650 + r() * 350; pr0 += 20 + r() * 25; }
      if (plans && doneAt < 0 && hour > p.gym) {
        doneAt = p.gym + 0.8; doneName = NAMES[idx % 4]; total++; did.push(date); partial = r() < 0.1;
        const ex = MOVES[idx % 4][0]; const w = (best[ex] ?? 0) + (r() < 0.35 ? 1 : 0); pr = best[ex] !== undefined && w > best[ex] ? ex : null; best[ex] = w; idx++;
        lastAt = new Date(at).toISOString();
        if (p.care) { if (r() < 0.12) heavy = ex; if (swap) swap.n++; else if (r() < 0.1) swap = { n: 0, ex }; }
      }
      const done = doneAt >= 0;
      const before = did.filter((x) => x < date);
      const monday = new Date(Date.parse(`${date}T00:00:00Z`) - ((dow + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
      streak = 0; for (let k = done ? 0 : 1; did.includes(new Date(Date.parse(`${date}T00:00:00Z`) - k * 86_400_000).toISOString().slice(0, 10)); k++) streak++;
      const rest = lastRest(rests, lastAt), off = !!restNow(rests, date, lastAt), fresh = justBack(rest, date);
      const f: Facts = {
        hour, dow, holiday: holidayOf(date, 'ko'), joined: (p.joined ?? 0) + d, day: off ? null : NAMES[idx % 4], mins: 50, moves: MOVES[idx % 4], done, doneAgo: done ? Math.max(0, hour - doneAt) : 0, doneName, partial: done && partial,
        run: weekRun(did, date, true, rests), months: monthsToday(new Date(Date.parse(`${from}T00:00:00Z`) - (p.joined ?? 0) * 86_400_000).toISOString().slice(0, 10), date),
        total, gap: before.length && !off && !fresh ? between(before[before.length - 1], date) : null, didYesterday: before.length > 0 && between(before[before.length - 1], date) === 1,
        week: did.filter((x) => x >= monday).length, weekAll: did.filter((x) => x >= monday).length, weekGoal: p.goal, streak, idle: before.length ? between(before[before.length - 1], date) : null, away: log.seen === date ? log.away : log.seen ? between(log.seen, date) : null, offDay: !!p.restSet && !p.on.includes(dow), pr, stuck: !done && idx % 7 === 3 ? MOVES[idx % 4][1] : null,
        slots: [...slots], ate: Object.fromEntries(slots.map((x, i) => [x, ['비빔밥', '닭가슴살 샐러드', '김치찌개'][(d + i) % 3]])), kcal, kcalGoal: 2300, protein: pr0, proteinGoal: 130, mealDays: 5, weighed, trend: d % 20 === 9 ? 'with' : d % 20 === 15 ? 'against' : null, checkin: p.pro ? 28 - ((d + 10) % 30) : null, pct: p.pctAt ? p.pctAt(d) : p.pro ? (p.pct ?? 20) + Math.floor(d / 2) : null,
        pctTold: pctToldOf(log, 'p', date), pctDays: p.pctAt ? d : 30 + d, pctHush: !!p.pctAt && d >= 7 && p.pctAt(d) < p.pctAt(d - 7),
        pain, soft: softOf(log, date), noFood: !!p.noFood, canChat: !!p.pro, before: yesterday(log, date), like: log.like ?? null, when: log.when ?? null,
        ...(p.care ? {
          hurtDay: sore && log.last.painOn !== date ? { j: '무릎', v: '은', off: pain } : null, heavy: heavy ? { ex: heavy, kg: 40 } : null, tried: swap && swap.n >= 2 ? swap.ex : null,
          resting: off, restBack: fresh && !(log.last.restBack >= rest!.back), fresh,
          y27: date.startsWith('2027-01-') ? { week1: date >= '2027-01-04' && date <= '2027-01-10', overLast: !!p.total && !!pr } : null,
        } : {}),
      };
      for (const tab of (['home', 'plan', 'diet'] as const).slice(0, 1 + Math.floor(r() * 3))) {
        opens++; log = seeTalk(log, date);
        const h = hook?.open({ at, date, tab, autos, hour, did, f, rest });
        if (h) { autos += h.shown; if (h.shown || h.hold) continue; }
        // 코치에게 한 말에서 나온 물음 창이 먼저다
        if (autos + (h?.keep ?? 0) < 3 && r() < (p.asks ?? 0) / 4) { autos++; asks[d]++; continue; }
        const got = pickTalk(f, log, { tab, today: date, now: at, autos: autos + (h?.keep ?? 0), cheer: hook ? hook.cheer(at, autos) : undefined });
        if (!got) continue;
        autos++;
        const { talk } = got;
        hook?.said(at, talk);
        const ask = !!talk.pickMoves || !!talk.picks;
        log = toldTalk(log, { id: talk.id, line: got.line, ask, extra: got.extra }, { today: date, now: at });
        log = toldPct(log, talk.id, 'p', f.pct, date);
        if (talk.id === 'heavyNext') heavy = null;
        if (talk.id === 'tried') swap = null;
        if (talk.id === 'hurtOff' || talk.id === 'hurtDay') log = { ...log, last: { ...log.last, painOn: date } };
        let answer: Ans | null = null;
        if (ask && r() < p.answers) {
          const mood = p.mood?.(d);
          const list = talk.picks ?? [];
          answer = talk.pickMoves ? 'like' : list.find((x) => x.a === mood)?.a ?? list[Math.floor(r() * list.length)].a;
          log = answerTalk(log, answer, { today: date, now: at }, { id: talk.id, like: f.moves[0] });
          if (p.care && answer === 'healed') sore = false;
          if (p.care && answer === 'pause') rests = startRest(rests, 3, date, at);
        } else if (ask || r() < p.closes) log = missTalk(log);
        shown.push({ d, date, hour, tab, talk, line: got.line, text: fill(got.line, { ...(talk.vars?.(f) ?? {}), ...(talk.ate ? { food: f.ate[talk.ate.slot] } : {}) }), f, answer });
      }
    }
  }
  return { shown, opens, asks };
}

/** 고르는 규칙과 따로 만든 눈 — 나온 글만 보고 그 순간의 사실과 어긋나는지 본다 */
export function wrong(x: Shown): string[] {
  const { f, text: s } = x; const out: string[] = [];
  const no = (bad: boolean, why: string) => { if (bad) out.push(why); };
  no(/\{|undefined|null|NaN/.test(s), '빈칸');
  no(/좋은 아침|아침이에요|아침이니|잘 주무셨|간밤/.test(s) && !(f.hour >= 4 && f.hour < 12), '아침이 아닌데 아침');
  no(/점심/.test(s) && !x.line.includes('{food}') && !(f.hour >= 11 && f.hour < 15), '점심때가 아닌데 점심');
  no(/오후/.test(s) && !(f.hour >= 14 && f.hour < 18), '오후 아님');
  no(/좋은 저녁|저녁이네|저녁은 드셨|저녁 맛있게/.test(s) && f.hour < 18, '저녁 아님');
  no(/늦었|늦은 시간|밤이 깊|푹 주무세요|잘 자요/.test(s) && f.hour >= 4 && f.hour < 22, '밤 아님');
  no(/월요일|새로운 한 주|한 주 시작/.test(s) && f.dow !== 1, '월요일 아님'); no(/수요일|한 주의 가운데/.test(s) && f.dow !== 3, '수요일 아님');
  no(/금요일/.test(s) && f.dow !== 5, '금요일 아님'); no(/일요일/.test(s) && f.dow !== 0, '일요일 아님'); no(/주말이네|주말이에요\. 오늘|쉬는 주말/.test(s) && f.dow !== 0 && f.dow !== 6, '주말 아님');
  no(/차례예요|해 볼까요\?|이어서 할까요|할래요|준비됐어요/.test(s) && f.done, '끝냈는데 하자고 함');
  no(/차례예요|이어서 할까요|준비됐어요/.test(s) && (f.hour >= 22 || f.hour < 4), '밤에 운동 권함');
  no(/끝내셨|해내셨|수고하셨어요\. 오늘 운동/.test(s) && !f.done, '안 했는데 했다고 함');
  no(/어제/.test(s) && !f.before.length && !f.didYesterday, '어제 한 말이 없는데 어제');
  no(/화이팅|차례예요|할까요\?|어때요\?$/.test(s) && f.soft && /화이팅|차례|\{d\}/.test(x.line), '아프다 · 힘들다고 했는데 부추김');
  no(f.noFood && /(^|[^힘])드셨|먹|체중|단백질|식단|저녁은|점심|아침은/.test(s) && !/걸 저한테|오늘 저녁은 편하게/.test(s), '먹는 이야기');
  no(/돌아오셨|다시 와 주|오랜만이|다시 봐서/.test(s) && (f.away ?? 0) < 5, '계속 켜던 회원에게 오랜만');
  no(f.pain && /해 볼까요\?|차례예요|화이팅|준비됐어요/.test(s), '아픈 곳이 있는데 운동을 권함');
  no(/오늘은 쉬는 날|쉬기로 한 날/.test(s) && !f.offDay, '쉬는 날 아님');
  no(/차례예요/.test(s) && f.offDay, '쉬는 날에 하자고 함');
  return out;
}
