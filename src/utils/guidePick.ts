/**
 * 오늘의 팁 고르기 — 그 사람이 오늘 할(끝냈으면 한) 운동에 맞는 릴스 한 편(2026-12-24 대표
 * "아주 자연스럽게 그날 사용자 개개인의 루틴에 맞게, 없으면 크레아틴 먹으면 어떻게 될까 같은 정보형으로").
 *
 * 앞에서부터 찾는다.
 *  1. 오늘 종목을 다룬 편 — '오늘 할 벤치프레스'
 *  2. 오늘 부위를 다룬 편 — '오늘 할 하체 운동'
 *  3. 정보형 — 한 부위 이야기가 아닌 편(크레아틴 · 찬물 샤워 · 머슬메모리 …)
 *
 *  · 처음 보는 편이 먼저다. 오늘 운동에 맞는 편을 다 봤으면 본 편을 되풀이하지 않고 정보형으로 넘어간다. 정보형까지 다 봤을 때만 오래전에 나온 편으로 돌아간다.
 *  · 같은 날에는 언제 열어도 같은 편이다. 다만 방금 올라온 릴스가 오늘 운동에 맞으면 그 편으로 바뀐다("내가 업로드하면 바로 바로").
 *  · 어색한 편은 안 고른다: 살 빼는 사람에게 증량 이야기(반대도), 월요일이 아닌데 '월요일 가슴날', 집에서 하는 날에 헬스장 기구 이야기.
 */
import { EX, PART_LABEL, type Exercise } from '../data/exercises';
import type { WorkoutLog } from '../types';
import type { Phase } from './projection';

export interface Tip {
  ig: string;
  title: string;
  /** 부위 */
  tags: readonly string[];
  /** 무엇에 관한 편인지(중요한 말부터) — 종목 이름과 맞춰 본다 */
  keys?: readonly string[];
  at: string;
}

/** 이 기기에서 나온 날(dayNumber) · 열어 본 편 */
export interface TipMemory {
  shown: Record<string, number>;
  opened: Record<string, true>;
}

export interface PickedTip<T> {
  guide: T;
  /** 오늘 종목 이름 — 이 종목 때문에 골랐다 */
  move?: string;
  /** 오늘 부위 — 이 부위 때문에 골랐다 */
  part?: string;
}

type TodayEx = Pick<Exercise, 'n' | 'part' | 'eq' | 'pl'>;

const DAY_MS = 86_400_000;

/** 로컬 날짜 → 일 수(달력 하루마다 1씩 는다) */
export function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** 그날 실제로 한 종목 — 기록에는 건너뛴 종목도 0세트로 남는다. 안 한 운동에 '오늘 한 …'을 붙이지 않는다 */
export const doneIds = (logs: readonly Pick<WorkoutLog, 'date' | 'exercises'>[], date: string): string[] =>
  logs.filter((l) => l.date === date).flatMap((l) => l.exercises.filter((e) => e.sets > 0).map((e) => e.id));

/** 오늘 종목 → 부위 낱말(릴스 tags 와 같은 말) */
export function partsToday(exs: readonly TodayEx[]): string[] {
  const out = [...new Set(exs.map((e) => (e.part === 'abs' ? '코어' : PART_LABEL[e.part])))];
  if (exs.length && exs.every((e) => e.eq.every((q) => q === 'bw'))) out.push('맨몸');
  if ((['chest', 'back', 'legs'] as const).every((p) => exs.some((e) => e.part === p))) out.push('전신');
  return out;
}

/** 괄호는 같은 종목을 부위로 가른 것('페이스풀 (어깨)') — 이름에서 뺀다 */
const plain = (name: string): string => name.replace(/\s*\(.*?\)/g, '');
const squash = (s: string): string => plain(s).replace(/\s/g, '');

const NAMES = EX.map((e) => squash(e.n));
/**
 * 이 편이 다룬 오늘 종목. 종목은 편마다 하나로 본다 — 맨 먼저 적힌 종목('#스미스머신 #벤치프레스' 편은 스미스머신 이야기라 바벨 벤치프레스에는 안 붙인다).
 * 오늘 종목 여럿에 맞으면 이름이 가장 가까운(짧은) 것: '스쿼트' 편이면 불가리안 스플릿 스쿼트보다 바벨 스쿼트
 */
function moveOf(g: Tip, exs: readonly TodayEx[]): string | undefined {
  const key = g.keys?.find((k) => NAMES.some((n) => n.includes(k)));
  if (!key) return undefined;
  return exs.map((e) => plain(e.n)).filter((n) => squash(n).includes(key)).sort((a, b) => a.length - b.length)[0];
}

const BODY = ['가슴', '등', '하체', '어깨', '이두', '삼두', '코어', '전신'];
const isInfo = (g: Tip): boolean => !g.tags.some((t) => BODY.includes(t));

const GAIN = /멸치|벌크업|증량|마른 사람/;
const CUT = /다이어트|체지방|지방 빼|지방연소|뱃살|살 빼|감량|마른 ?비만/;
/** 헬스장에만 있는 것 */
const GYM = /머신|케이블|스미스|로프|바벨|원판|벤치프레스|레그프레스|랫풀|펙덱/;
/** Date.getDay() 순서 */
const DOW = [/일요일/, /월요일/, /화요일/, /수요일/, /목요일/, /금요일/, /토요일/];
const textOf = (g: Tip): string => `${g.title} ${(g.keys ?? []).join(' ')}`;
/** 이 사람 · 오늘에 어울리는 편인가 */
function suits(g: Tip, phase: Phase | undefined, now: Date): boolean {
  const text = textOf(g);
  if (phase === 'cut' && GAIN.test(text) && !CUT.test(text)) return false;
  if (phase === 'gain' && CUT.test(text) && !GAIN.test(text)) return false;
  // 제목에 요일이 있으면('월요일 가슴날') 그 요일에만
  return !DOW.some((d) => d.test(g.title)) || DOW[now.getDay()].test(g.title);
}

/** list 는 최신 먼저 */
export function pickTip<T extends Tip>(
  list: readonly T[], exs: readonly TodayEx[], phase: Phase | undefined, { shown, opened }: TipMemory, now: Date = new Date(),
): PickedTip<T> | null {
  const today = dayNumber(now);
  const parts = partsToday(exs);
  const fit = list.filter((g) => suits(g, phase, now));
  // 오늘 종목이 모두 집에서 되는 것이면 기구 이야기는 그 종목을 하는 사람에게만
  const atHome = exs.length > 0 && exs.every((e) => e.pl.includes('home'));
  const near = atHome ? fit.filter((g) => !GYM.test(textOf(g))) : fit;
  const steps: PickedTip<T>[][] = [
    fit.map((guide) => ({ guide, move: moveOf(guide, exs) })).filter((p) => p.move),
    near.filter((g) => !isInfo(g)).map((guide) => ({ guide, part: parts.find((p) => guide.tags.includes(p)) })).filter((p) => p.part),
    near.filter(isInfo).map((guide) => ({ guide })),
  ];

  for (const step of steps) {
    const unseen = step.find((p) => shown[p.guide.ig] === undefined);
    // 오늘 보여 주던 편을 지킨다 — 방금(하루 안에) 올라온 편만 앞지른다
    if (unseen && now.getTime() - Date.parse(unseen.guide.at) < DAY_MS) return unseen;
    const hit = step.find((p) => shown[p.guide.ig] === today) ?? unseen;
    if (hit) return hit;
  }
  // 처음 보는 편이 다 떨어졌다 — 안 열어 본 편부터, 나온 지 가장 오래된 것
  const some = steps.flat();
  const all: PickedTip<T>[] = some.length ? some : list.map((guide) => ({ guide }));
  const oldest = (a: PickedTip<T>[]): PickedTip<T> | undefined => [...a].sort((x, y) => (shown[x.guide.ig] ?? 0) - (shown[y.guide.ig] ?? 0))[0];
  return oldest(all.filter((p) => !opened[p.guide.ig])) ?? oldest(all) ?? null;
}
