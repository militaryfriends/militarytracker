/**
 * 루틴 둘러보기 검색 — 이름 · 부제 · 꼬리표 · 묶음 · 들어 있는 종목 이름에서 찾는다.
 * 띄어쓰기로 나눈 낱말이 모두 들어 있어야 한다("등 덤벨" → 덤벨로 등). 띄어쓰기 · 가운뎃점은 무시하고 비교한다.
 * 외국어 화면에서는 보이는 이름(번역)으로도 찾는다 — 검색 칸이 예로 든 '三頭筋'을 그대로 쳐도 한국어만 뒤져서 아무것도 안 나왔다(12/25).
 */
import { MACHINE_LABEL, type CardioRoutine } from '../data/cardio';
import { exById } from '../data/exercises';
import { LEVEL_LABEL, type Routine } from '../data/routines';
import { getLang, tr } from '../i18n';

/** 같은 뜻으로 찾는 말 — 검색어를 이 말로 바꿔서 찾는다 */
const SYNONYM: Record<string, string> = { 턱걸이: '풀업', 친업: '풀업', 초보: '입문', 초보자: '입문', 복근운동: '복근', 엉덩이운동: '엉덩이' };

const norm = (s: string) => s.toLowerCase().replace(/[\s·・,/()]+/g, '');
/** 외국어 글 — 붙임표를 지우고 낱말 사이에 빈칸 하나, 맨 앞에도 빈칸(영어는 낱말 앞에서부터 맞춘다: 'arm' 이 farmer 에 걸리지 않게) */
const soft = (s: string) => ` ${s.toLowerCase().replace(/[-'’]/g, '').replace(/[\s·・、,/()（）+＋]+/g, ' ').trim()}`;
const tight = (s: string) => s.replace(/ /g, '');

/** 뒤질 글 — 한국어 원문, 그리고 외국어 화면이면 보이는 글(한국어 화면이면 빈 글) */
interface Hay { ko: string; shown: string }
const hayOf = (list: string[]): Hay => ({ ko: norm(list.join(' ')), shown: getLang() === 'ko' ? '' : soft(list.map(tr).join(' ')) });

const haystack = new Map<string, Hay>();
/** deep: 요일 구성 · 종목 이름까지(부위 집중용). 얕게는 이름 · 부제 · 꼬리표만(분할용 — "삼두"에 분할이 다 걸리지 않게) */
function textOf(r: Routine, deep: boolean): Hay {
  const key = `${getLang()}|${r.id}|${deep ? 1 : 0}`;
  let t = haystack.get(key);
  if (t === undefined) {
    // 설명(desc)은 찾지 않는다 — "팔"이 '팔꿈치'에 걸리던 문제(11/28 검수)
    const base = [r.name, r.short, r.subtitle, r.group ?? '', LEVEL_LABEL[r.level], ...r.tags];
    const more = deep
      ? [...r.days.flatMap((d) => [d.name, d.focus]), ...r.days.flatMap((d) => d.exIds.map((id) => exById(id)?.n ?? ''))]
      : [];
    t = hayOf([...base, ...more]);
    haystack.set(key, t);
  }
  return t;
}

/** 보이는 글(번역)에서 찾기 — 낱말이 모두 있거나, 띄어 쓴 말이 통째로 들어 있거나('pull up' → pull-up) */
function inShown(shown: string, query: string): boolean {
  const words = query.split(/\s+/).map(soft).filter((w) => w.trim());
  if (!shown || !words.length) return false;
  if (words.length > 1 && tight(shown).includes(tight(words.join('')))) return true;
  return words.every((w) => (/^ [a-z0-9]/.test(w) ? shown.includes(w) : tight(shown).includes(tight(w))));
}

export function searchRoutines<T extends Routine>(list: readonly T[], query: string, deep = true): T[] {
  const words = query.split(/\s+/).map(norm).filter(Boolean).map((w) => SYNONYM[w] ?? w);
  if (!words.length) return [...list];
  return list.filter((r) => {
    const t = textOf(r, deep);
    return words.every((w) => t.ko.includes(w)) || inShown(t.shown, query);
  });
}

/**
 * 종목 추가에서 유산소 찾기(2027-01-01) — 이름이나 기구가 맞는 것이 있으면 그것만('러닝머신'에 계단 · 자전거가 섞이지 않게), 없으면 흔히 찾는 말로.
 * like = 그 말로 떠올린 유산소의 id(utils/exSearch.ts cardioFor) : '트레드밀'처럼 이름에 없는 말은 같은 기구의 것을 준다
 */
export function findCardio(list: readonly CardioRoutine[], query: string, like: string | null): CardioRoutine[] {
  const q = query.trim().replace(/\s+/g, '');
  const own = list.filter((c) => [c.name, MACHINE_LABEL[c.machine], ...(c.machine === 'walk' ? ['러닝머신'] : [])].some((x) => x.replace(/\s+/g, '').includes(q))); // i18n-skip
  if (own.length) return own;
  const near = list.find((c) => c.id === like)?.machine;
  // '유산소'처럼 기구를 가리키지 않는 말은 전부
  if (near && !/유산소|cardio|有酸素|有氧/i.test(query)) { // i18n-skip
    const run = (m: CardioRoutine['machine']) => (m === 'treadmill' || m === 'incline' || m === 'walk' ? 'run' : m);
    return list.filter((c) => run(c.machine) === run(near));
  }
  return searchCardio(list, query);
}

/** 유산소 — 이름 · 기구 · 흔히 찾는 말 */
export function searchCardio(list: readonly CardioRoutine[], query: string): CardioRoutine[] {
  const q = query.trim().replace(/\s+/g, '');
  if (!q) return [...list];
  return list.filter((c) => {
    const own = [c.name, MACHINE_LABEL[c.machine], ...(c.machine === 'bike' ? ['자전거 사이클 싸이클 바이크'] : [])]; // i18n-skip
    if ([...own, '유산소 체중감량 다이어트 걷기 계단 러닝머신 인터벌 천계'].some((x) => x.replace(/\s+/g, '').includes(q))) return true;
    return inShown(hayOf([...own, '체중 감량 · 유산소', '감량', '걷기', '러닝머신', '인터벌']).shown, query);
  });
}
