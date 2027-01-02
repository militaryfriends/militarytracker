/* i18n-skip-file */
/**
 * 종목 찾기 — 도감(FormLibrary)과 운동 중 종목 교체 · 추가 시트(ExercisePicker)가 같이 쓴다(12/24).
 * 12/26 다시 씀. 종목이 309개로 늘자 '맞나 아니나'로는 모자랐다: '이두'에 레그컬이 섞였고 '밴드'는 하나도 안 나왔다.
 *  · 잘 맞는 순서로 세운다. 똑같이 맞으면 받은 목록의 순서(영상 있는 종목 먼저) 그대로
 *  · 부위 · 기구 · 세부 타겟 · 흔히 부르는 자리로도 찾는다('전완', '가슴 머신', '엉덩이')
 *  · 맞춤법이 조금 달라도 찾는다(래터럴 · 푸쉬업 · 스러스트 · 스쾃). 한글을 치는 중간('슼')에도 목록이 비지 않는다
 *  · 영어 이름은 어느 언어 화면에서도 통한다
 *  · 딱 맞는 것이 없으면 뒤쪽 말이 같은 종목을 보여 준다('케틀벨 아놀드 프레스' → 아놀드 프레스). 우리말 종목 이름은 끝말이 동작이다
 */
import { ALL_EX, EQUIP_LABEL, PART_LABEL, inPart, type Exercise, type Part } from '../data/exercises';
import { EX_AKA, EX_LIKE } from '../data/exerciseAlias';
import { patternOf } from '../data/joints';
import { tr } from '../i18n';
import { EN } from '../i18n/en';

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** 귀로는 같은 소리 — 양쪽을 같은 글자로 모은다 */
const SAME: Record<string, string> = { ㅐ: 'ㅔ', ㅒ: 'ㅔ', ㅖ: 'ㅔ', ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
const fold = (s: string): string =>
  s.replace(/[ㅐㅒㅖㄲㄸㅃㅆㅉ]/g, (c) => SAME[c])
    .replace(/([ㅅㅈㅊ])([ㅑㅕㅛㅠ])/g, (_, a: string, b: string) => a + ({ ㅑ: 'ㅏ', ㅕ: 'ㅓ', ㅛ: 'ㅗ', ㅠ: 'ㅜ' } as Record<string, string>)[b])
    .replace(/ㅅㅜㅣ/g, 'ㅅㅣ');

/** 사람들이 다르게 적는 낱말 */
const SPELL: readonly [RegExp, string][] = [
  [/스쾃|스퀏|스쿼드|스퀘트|스퀴트/g, '스쿼트'], [/트러스트/g, '쓰러스트'], [/벤취/g, '벤치'], [/푸샵|푸시압/g, '푸시업'], [/프레쓰/g, '프레스'],
  [/dumb+el+s?\b/g, 'dumbbell'], [/\bdbs?\b/g, 'dumbbell'], [/\bbb\b/g, 'barbell'], [/\bkb\b/g, 'kettlebell'], [/\bfly(e|es)\b|\bflies\b/g, 'fly'],
];

/** 부위를 흔히 부르는 말 → 부위 또는 세부 타겟의 앞말 */
const PLACE_WORD: Record<string, readonly string[]> = {
  팔: ['biceps', 'triceps', 'forearms'], 다리: ['legs'], 상체: ['chest', 'back', 'shoulders', 'biceps', 'triceps'], 뱃살: ['abs'], 배: ['abs'], 팔뚝: ['forearms', 'biceps', 'triceps'],
  엉덩이: ['둔근', '중둔근'], 힙업: ['둔근', '중둔근'], 힙: ['둔근', '중둔근'], 애플힙: ['둔근', '중둔근'],
  허벅지: ['대퇴사두', '햄스트링', '내전근'], 앞벅지: ['대퇴사두'], 쿼드: ['대퇴사두'], 대퇴: ['대퇴사두'], 앞허벅지: ['대퇴사두'], '허벅지 앞': ['대퇴사두'], 뒷벅지: ['햄스트링'], 뒷허벅지: ['햄스트링'], '허벅지 뒤': ['햄스트링'],
  햄스: ['햄스트링'], 안벅지: ['내전근'], '허벅지 안쪽': ['내전근'], '안쪽 허벅지': ['내전근'],
  윗가슴: ['가슴 상부'], 아랫가슴: ['가슴 하부'], 안쪽가슴: ['가슴 내측'], 허리: ['척추기립근', '허리'], 날개뼈: ['등 중부', '회전근개'], 목: ['목 ', '목'],
  스트레칭: ['warm'], 워밍업: ['warm'], 준비운동: ['warm'], '몸 풀기': ['warm'], 쿨다운: ['warm'], stretch: ['warm'], stretching: ['warm'],
  대흉근: ['chest'], 흉근: ['chest'], 삼각근: ['shoulders'], 대둔근: ['둔근'], 비복근: ['종아리'], 가자미근: ['종아리'], 능형근: ['등 중부'], 이두박근: ['biceps'], 삼두박근: ['triceps'], 식스팩: ['abs'],
  앞어깨: ['전면'], '전면 어깨': ['전면'], 옆어깨: ['측면'], '측면 어깨': ['측면'], 뒷어깨: ['후면삼각'], '후면 어깨': ['후면삼각'],
  옆구리: ['복사근'], 아랫배: ['하복부'], 윗배: ['상복부'], 손목: ['forearms'], arms: ['biceps', 'triceps', 'forearms'], butt: ['둔근', '중둔근'], thighs: ['대퇴사두', '햄스트링', '내전근'],
};

/** 낱글자로 푼 말 — t: 낱글자 줄, at: 글자(영어는 낱말)가 시작하는 자리, word: 띄어 쓴 낱말이 시작하는 자리 */
interface Say { t: string; at: Set<number>; word: Set<number> }
function spell(raw: string, near: boolean): Say {
  let s = raw.normalize('NFC').toLowerCase();
  if (near) for (const [a, b] of SPELL) s = s.replace(a, b);
  // 영어 여럿꼴 — pull ups · dips · crunches. 양쪽 다 떼니 어긋나지 않는다
  s = s.replace(/(ch|sh|ss|x)es\b/g, '$1').replace(/([a-z]{2,}?)s\b/g, (w, a: string) => (a.endsWith('s') ? w : a));
  const f = near ? fold : (x: string) => x;
  let t = '';
  const at = new Set<number>(), begin = new Set<number>([0]);
  let inWord = false; // 영어 · 숫자 낱말 한가운데인가
  for (const c of s) {
    if (/\s/.test(c)) begin.add(t.length);
    const u = c.charCodeAt(0);
    if (u >= 0xac00 && u <= 0xd7a3) {
      const k = u - 0xac00;
      at.add(t.length);
      t += f(CHO[Math.floor(k / 588)] + JUNG[Math.floor((k % 588) / 28)] + JONG[k % 28]);
      inWord = false;
    } else if (/[a-z0-9]/.test(c)) {
      if (!inWord) at.add(t.length);
      t += c;
      inWord = true;
    } else if (/[ㄱ-ㅎㅏ-ㅣ]/.test(c)) {
      // 치는 중인 낱자('벤ㅊ')
      t += f(c);
      inWord = false;
    } else if (/[぀-ヿ㐀-鿿]/.test(c) && c !== 'ー' && c !== '・') {
      at.add(t.length);
      // 히라가나로 쳐도 가타카나 이름을 찾는다
      t += u >= 0x3041 && u <= 0x3096 ? String.fromCharCode(u + 0x60) : c;
      inWord = false;
    } else if (c !== "'" && c !== '’') {
      // 띄어쓰기 · 붙임표 · 가운뎃점 · 괄호 — 버린다(영어는 낱말이 나뉜다)
      inWord = false;
    }
  }
  return { t, at, word: begin };
}

/** 적힌 그대로(raw)와 소리로 모은 것(near). 그대로 맞는 쪽이 먼저다 — '밴드'에 사이드 벤드가 먼저 나오지 않게 */
interface Word { raw: Say; near: Say }
const word = (s: string): Word => ({ raw: spell(s, false), near: spell(s, true) });

const FAR = 20;
/** 0 = 안 맞음, 1 = 그대로, 2 = 글자가 덜 찬 채 끝남(치는 중) */
function find(a: Say, q: Say, head: boolean): 0 | 1 | 2 {
  let half: 0 | 2 = 0;
  for (let i = a.t.indexOf(q.t); i >= 0; i = a.t.indexOf(q.t, i + 1)) {
    if (a.at.has(i)) {
      const end = i + q.t.length;
      if (end === a.t.length || a.at.has(end)) return 1;
      half = 2;
    }
    if (head) break; // 맨 앞만 본다
  }
  return half;
}
/** 낱말의 첫 글자에서 시작해 맞는가 — '달리기'가 '매달리기'에 걸리지 않게 */
const starts = (a: Say, q: Say) => { for (let i = a.t.indexOf(q.t); i >= 0; i = a.t.indexOf(q.t, i + 1)) if (a.word.has(i)) return true; return false; };
const headOf = (a: Say, q: Say) => (a.t.startsWith(q.t) ? find(a, q, true) : 0);
const tailOf = (a: Say, q: Say) => a.t.endsWith(q.t) && a.at.has(a.t.length - q.t.length);

interface Row { names: Word[]; nicks: Word[]; labels: Word[] }
type Show = (s: string) => string;
const uniq = (l: (string | undefined)[]): Word[] => [...new Set(l.filter((x): x is string => !!x))].map(word);

/** 종목마다 이름 · 별명 · 꼬리표를 풀어 둔다 — 언어마다 한 번. 화면을 켤 때가 아니라 처음 찾을 때 만든다 */
const cache = new WeakMap<Show, Map<string, Map<string, Row>>>();
function table(show: Show): Map<string, Row> {
  const lang = show('가슴');
  let by = cache.get(show);
  if (!by) cache.set(show, (by = new Map()));
  let t = by.get(lang);
  if (!t) {
    const plain = (n: string) => n.replace(/\s*\([^)]*\)/g, '');
    t = new Map(ALL_EX.map((e) => [e.id, {
      names: uniq([e.n, show(e.n), EN[e.n]].flatMap((n) => (n ? [n, plain(n)] : []))),
      nicks: uniq((EX_AKA[e.id] ?? '').split(',').map((x) => x.trim())),
      labels: uniq([PART_LABEL[e.part], show(PART_LABEL[e.part]), e.g, show(e.g), EN[e.g], ...e.eq.flatMap((k) => [EQUIP_LABEL[k], show(EQUIP_LABEL[k]), EN[EQUIP_LABEL[k]]])]),
    }]));
    by.set(lang, t);
  }
  return t;
}

/** 한 가지 읽기로 잰 점수 — 0 이면 안 맞는다. family: 찾는 말이 여러 종목의 끝말인가(로우 · 컬 · 프레스) · whole: 별명 한가운데에 걸린 것은 안 친다 */
function rate(names: Say[], nicks: Say[], labels: Say[], q: Say, words: Say[], family: boolean, whole: boolean): number {
  const best = (l: Say[], f: (n: Say) => 0 | 1 | 2) => l.reduce<number>((a, n) => { const k = f(n); return Math.max(a, k === 1 ? 3 : k ? 1 : 0); }, 0);
  if (names.some((n) => n.t === q.t)) return 90;
  if (nicks.some((n) => n.t === q.t)) return 80;
  // 끝말이 같은 것이 먼저 — '로우'를 치면 로우 케이블 플라이보다 바벨로우
  if (family && names.some((n) => tailOf(n, q))) return 72;
  let k = best(names, (n) => headOf(n, q));
  if (k) return 65 + k;
  k = best(names, (n) => find(n, q, false));
  if (k) return 58 + k;
  if (labels.some((n) => n.t === q.t)) return 57;
  k = best(labels, (n) => headOf(n, q));
  if (k && q.t.length > 2) return 52 + k;
  k = best(nicks, (n) => headOf(n, q));
  if (k) return 48 + k;
  // 낱말이 여럿이면 순서는 안 본다. 마지막 낱말만 치는 중일 수 있다
  const every = (l: Say[]) => words.every((w, i) => l.some((n) => { const f = find(n, w, false); return f === 1 || (f === 2 && i === words.length - 1); }));
  if (words.length > 1 && [...names, ...nicks].some((n) => every([n]))) return 45;
  if (q.t.length > 2 && nicks.some((n) => (whole ? starts(n, q) : find(n, q, false)))) return 40;
  if (words.length > 1 && every([...names, ...nicks, ...labels])) return 30;
  if (q.t.length > 2 && labels.some((n) => find(n, q, false))) return 20;
  return 0;
}

const PARTS = Object.keys(PART_LABEL) as Part[];
/** 찾는 말이 통째로 부위(또는 부위를 부르는 말)인가 — 맞으면 종목마다 점수를 주는 함수 */
function byPlace(kw: Word, show: Show): ((e: Exercise) => number) | null {
  const isWord = (s: string | undefined) => !!s && word(s).raw.t === kw.raw.t;
  const part = PARTS.filter((p) => [PART_LABEL[p], show(PART_LABEL[p]), EN[PART_LABEL[p]]].some(isWord));
  // 그 부위 종목이 먼저, 같이 쓰는 종목(전완 → 해머컬)은 그다음
  if (part.length) return (e) => (part.includes(e.part) ? 100 : part.some((p) => inPart(e, p)) ? 95 : 0);
  const key = Object.keys(PLACE_WORD).find(isWord);
  if (!key) return null;
  return (e) => {
    const to = PLACE_WORD[key];
    if (to.some((x) => e.part === x)) return 85;
    // 몸풀기는 그 부위의 운동 뒤에 — '엉덩이'를 찾는 사람이 늘리기부터 보지 않게
    if (e.part === 'warm') return to.some((x) => e.g.startsWith(x)) ? 56 : 0;
    return to.includes(e.g) ? 86 : to.some((x) => e.g.startsWith(x)) ? 85 : to.some((x) => e.g.includes(x)) ? 57 : 0;
  };
}

/** 말끝의 '운동'은 뜻이 없다 — '가슴 운동' · '엉덩이운동' · 'back workout' · '胸の筋トレ' · '背部训练' */
const TAIL = /(?:\s*운동|\s+(?:exercise|workout)s?|の?(?:種目|筋トレ|トレーニング|トレ)|部(?:训练|动作|锻炼)?|(?:训练|动作|锻炼))\s*$/i;

/** 맞는 것만, 잘 맞는 순서로. 빈 말이면 받은 목록 그대로 */
export function exFind(text: string, list: readonly Exercise[], show: Show = tr): Exercise[] {
  const q = text.replace(TAIL, '').trim() || text;
  const kw = word(q);
  if (!kw.raw.t) return [...list];
  const whole = cardioOnly(q);
  const words = q.split(/\s+/).map(word).filter((w) => w.raw.t);
  const rows = table(show);
  const place = byPlace(kw, show);
  const tails = (k: 'raw' | 'near') => { let n = 0; for (const r of rows.values()) if (r.names.some((x) => tailOf(x[k], kw[k])) && ++n >= 3) return true; return false; };
  const family = { raw: tails('raw'), near: tails('near') };
  const out: [Exercise, number][] = [];
  for (const e of list) {
    const r = rows.get(e.id);
    if (!r) continue;
    const of = (k: 'raw' | 'near') => rate(r.names.map((n) => n[k]), r.nicks.map((n) => n[k]), r.labels.map((n) => n[k]), kw[k], words.map((w) => w[k]), family[k], whole);
    let n = Math.max(place?.(e) ?? 0, of('raw'), of('near') - FAR);
    // 몸풀기는 이름을 그대로 쳤거나 스트레칭을 찾을 때만 앞에 — '종아리'에 '종아리 늘리기'가 카프레이즈보다 먼저 나오지 않게(2027-01-01)
    if (e.part === 'warm' && n > 1 && n < 80 && !/스트레칭|늘리기|풀기|폼\s?롤러|stretch|foam/i.test(q)) n = 1; // i18n-skip
    if (n > 0) out.push([e, n]);
  }
  // 점수가 같으면 받은 순서 — 정렬은 순서를 지킨다
  const hit = out.sort((a, b) => b[1] - a[1]).map(([e]) => e);
  // '중량 풀업'을 그대로 치면 중량 풀업이 맨 위, 전에 나오던 풀업(영상 있음)은 그 아래에
  const old = hit[0] && EX_LIKE[hit[0].id] && exSame(q, hit[0], show) ? list.find((e) => e.id === EX_LIKE[hit[0].id]) : undefined;
  return old && !hit.includes(old) ? [...hit, old] : hit;
}

/** 이 종목의 이름이나 별명을 그대로 쳤는가 */
export function exSame(q: string, e: Exercise, show: Show = tr): boolean {
  const kw = word(q), r = table(show).get(e.id);
  return !!r && !!kw.raw.t && [...r.names, ...r.nicks].some((n) => n.raw.t === kw.raw.t || n.near.t === kw.near.t);
}

const exact = new WeakMap<Show, Map<string, Map<string, string>>>();
/**
 * 이름이나 별명이 똑같은 종목의 id — 다른 앱 기록을 가져올 때(utils/importLog.ts). 낱말 순서만 다른 것('덤벨 인클라인 프레스')은 부르는 쪽이 바꿔 가며 묻는다.
 * 한 번에 수백 개를 물으므로 표를 만들어 둔다. 적힌 그대로가 소리로 모은 것보다 먼저다.
 */
export function exByName(q: string, show: Show = tr): string | null {
  const lang = show('가슴');
  let by = exact.get(show);
  if (!by) exact.set(show, (by = new Map()));
  let map = by.get(lang);
  if (!map) {
    map = new Map();
    for (const near of [false, true]) for (const k of ['names', 'nicks'] as const) for (const [id, r] of table(show)) for (const n of r[k]) {
      const key = near ? `~${n.near.t}` : n.raw.t;
      if (key.length > 1 && !map.has(key)) map.set(key, id);
    }
    by.set(lang, map);
  }
  const kw = word(q);
  return kw.raw.t ? map.get(kw.raw.t) ?? map.get(`~${kw.near.t}`) ?? null : null;
}

/** 두 말이 몇 글자 다른가 — max 를 넘으면 그만 센다 */
function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** 뜻이 없는 낱말 */
const EMPTY = new Set(['with', 'of', 'to', 'a', 'an', 'the', 'on', 'in', 'for', 'and', 'from', 'by', 'at', 'grip', 'style', 'exercise', '운동', '동작', '자세', '하는', '하기', '그립', '으로', '로']);

/**
 * 딱 맞는 것이 없을 때 가장 가까운 종목 — 세 가지를 차례로 본다. 억지로 늘어놓지 않는다(없으면 빈 배열).
 *  1. 한두 글자 잘못 친 이름('렛플다운')
 *  2. 낱말이 여럿이면 동작 낱말(기구가 아닌 끝 낱말)이 같은 종목 가운데, 드문 낱말을 무겁게 쳐서 가장 많이 겹치는 것('케틀벨 아놀드 프레스' → 아놀드 프레스)
 *  3. 붙여 쓴 말은 앞에서부터 한 글자씩 떼어 남은 말이 종목 이름과 같을 때('케틀벨아놀드프레스')
 */
export function exNear(q: string, list: readonly Exercise[], show: Show = tr): Exercise[] {
  const all = table(show);
  const rows = list.map((e) => ({ e, r: all.get(e.id) })).filter((x): x is { e: Exercise; r: Row } => !!x.r);
  const says = (r: Row) => [...r.names, ...r.nicks].map((n) => n.near);
  const kw = word(q).near;

  const max = Math.min(2, Math.floor(kw.t.length / 6));
  if (max > 0) {
    const hit = rows.map(({ e, r }) => ({ e, d: Math.min(...says(r).map((n) => apart(n.t, kw.t, max))) })).filter((x) => x.d <= max).sort((a, b) => a.d - b.d);
    if (hit.length) return hit.slice(0, 6).map((x) => x.e);
  }

  // 'Crunch - Legs On Exercise Ball' · 'Squat (To A Bench)' — 뒤에 붙은 풀이는 떼고 본다
  const main = q.split(/\s-\s|[(,]|\s(?:with|to a|to|on|from|against|using)\s/i)[0].trim();
  if (main && main !== q.trim()) {
    const hit = exFind(main, list, show);
    if (hit.length) return hit.slice(0, 6);
  }
  const text = (main || q).split(/[\s\-·/]+/).filter((w) => w && !EMPTY.has(w.toLowerCase()));
  const words = text.map((w) => word(w).near).filter((w) => w.t);
  if (words.length > 1) {
    // 기구와 부위 이름은 동작이 아니다. 앱이 모르는 낱말도 건너뛴다('Good Morning off Pins' → morning)
    const gear = [...Object.values(EQUIP_LABEL), ...Object.values(PART_LABEL)].flatMap((x) => [x, show(x), EN[x] ?? '']).map((x) => word(x).near.t);
    const has = (n: Say, w: Say) => find(n, w, false) === 1;
    const rowsAll = [...all.values()];
    const known = words.map((w) => rowsAll.filter((r) => says(r).some((n) => has(n, w))).length);
    const move = words.filter((w, i) => known[i] > 0 && !gear.includes(w.t)).pop();
    // 한 글자 동작('컬')은 이름의 끝말일 때만 — '등'이 '손등 컬'에 걸리지 않게
    const same = (n: Say) => !!move && (move.at.size < 2 && !/[a-z]/.test(move.t) ? tailOf(n, move) : has(n, move));
    // 여러 종목에 나오는 낱말(바벨 · 프레스)은 가볍게, 드문 낱말(아놀드)은 무겁게. 앱이 모르는 낱말은 중간
    const weight = known.map((c) => (c ? Math.log(rowsAll.length / c) + 0.3 : 2));
    const sum = weight.reduce((a, b) => a + b, 0);
    const hit = rows.map(({ e, r }) => {
      const label = words.map((w) => r.labels.some((n) => has(n.near, w)));
      let best = 0, left = 0;
      for (const n of says(r)) {
        if (!same(n)) continue;
        const got = words.reduce((a, w, i) => a + (has(n, w) ? weight[i] : label[i] ? weight[i] * 0.7 : 0), 0) / sum;
        const rest = Math.max(0, n.t.length - words.reduce((a, w) => a + (has(n, w) ? w.t.length : 0), 0));
        if (got > best || (got === best && rest < left)) { best = got; left = rest; }
      }
      return { e, best, left };
    }).filter((x) => x.best >= 0.25).sort((a, b) => b.best - a.best || a.left - b.left);
    if (hit.length) return hit.filter((x) => x.best >= hit[0].best * 0.9).slice(0, 6).map((x) => x.e);
  }

  if (/[a-z]/i.test(q)) return [];
  const one = [...q.replace(/\s+/g, '')];
  for (let i = 1; i <= one.length - 3; i++) {
    const k = word(one.slice(i).join('')).near;
    const hit = rows.filter(({ r }) => says(r).some((n) => n.t === k.t));
    if (hit.length) return hit.slice(0, 6).map((x) => x.e);
  }
  return [];
}

/** 찾은 것 + 어디까지 넓혀서 찾았나(at: 0 = 고른 범위 그대로, 1 · 2 = 그다음 범위) · near: 같은 이름이 없어 가까운 것 */
export interface Found { list: Exercise[]; at: number; near: boolean }

/** 고른 범위부터 찾고, 없으면 다음 범위로 — 있는 종목인데 '없습니다'가 나오지 않게. 끝까지 없으면 가장 가까운 종목 */
export function exSearch(q: string, scopes: readonly (readonly Exercise[])[], show: Show = tr): Found {
  // '광배근' · '이두근' · '대퇴사두근' — 앱은 '광배' · '이두'라고 적는다
  const muscle = q.trim().replace(/([가-힣]{2,})근$/, '$1');
  for (const say of new Set([q, muscle])) {
    for (let at = 0; at < scopes.length; at++) {
      const list = exFind(say, scopes[at], show);
      if (list.length || !q.trim()) return { list, at, near: false };
    }
  }
  const list = exNear(q, scopes[scopes.length - 1], show);
  return { list, at: 0, near: list.length > 0 };
}

/** 비슷한 운동을 이만큼까지 · 찾은 것이 이보다 많으면 넓게 찾은 것이라 붙이지 않는다('이두' · '바벨'). 종목 이름을 그대로 쳤으면 많아도 붙인다 */
const LIKE_MAX = 12;
const LIKE_MIN = 5;
/** 부위가 넓어 '같은 부위'만으로는 비슷하다고 할 수 없다(카프레이즈 옆의 스쿼트) */
const WIDE: ReadonlySet<Part> = new Set(['legs', 'abs', 'full', 'warm']);
/**
 * 찾은 종목과 비슷한 운동(2027-01-02 밀프 쪽 의견 "바벨컬 치면 덤벨컬도 뜨게. 비슷하거나 같은 부위 연관으로").
 * 맨 위 결과를 보고 고른다: 같은 움직임(같은 부위 먼저) → 같은 세부 부위 → 같은 부위. 종목마다 따로 적어 두지 않아 새 종목도 저절로 묶인다.
 * 받은 목록의 차례를 지킨다(부르는 쪽이 영상 · 아픈 곳 · 기구 순서로 세운다). ref = 이미 루틴에 있어 결과에서 빠진 바로 그 종목
 */
export function exLike(q: string, hits: readonly Exercise[], list: readonly Exercise[], show: Show = tr, ref: Exercise | undefined = hits[0]): Exercise[] {
  if (!ref || !q.trim() || (hits.length > LIKE_MAX && !exSame(q, ref, show))) return [];
  const seen = new Set([ref.id, ...hits.map((e) => e.id)]);
  const move = patternOf(ref.id);
  const rest = list.filter((e) => !seen.has(e.id) && (e.part === 'warm') === (ref.part === 'warm'));
  const same = (e: Exercise) => e.part === ref.part;
  const moves = ref.part === 'warm' || !move ? [] : rest.filter((e) => patternOf(e.id) === move);
  const like = [...moves.filter(same), ...moves.filter((e) => !same(e))].slice(0, LIKE_MAX);
  // 같은 움직임이 몇 개 없을 때만 채운다
  const fill = (ok: (e: Exercise) => boolean) => { for (const e of rest) if (like.length < LIKE_MIN && same(e) && ok(e) && !like.includes(e)) like.push(e); };
  fill((e) => e.g === ref.g);
  if (!WIDE.has(ref.part)) fill(() => true);
  return like;
}

/** 유산소를 찾는 말 → 앱의 유산소 루틴. 종목이 아니라 따로 있는 화면이라 길을 알려 준다 */
const CARDIO_WORD: readonly (readonly [RegExp, string])[] = [
  [/천국|천계|계단|스텝\s?밀|스테어|stair|step\s?mill|階段|楼梯|爬楼/i, 'cardio_stair30'],
  [/평지\s?걷|빠르게\s?걷|flat walk|brisk walk/i, 'cardio_walk30'],
  [/경사\s?걷|인클라인\s?(?:걷|워)|^\s*걷기|^\s*워킹\s*$|incline walk|^\s*walk(?:ing)?\s*$|ウォーキング|走路/i, 'cardio_incline30'],
  [/자전거|사이클|바이크|싸이클|stationary bike|^\s*(?:bike|cycling)\s*$|エアロバイク|自転車|动感单车|单车/i, 'cardio_bike30'],
  // '매달리기'는 달리기가 아니다
  [/러닝|런닝|트레드밀|(?:^|[^매])달리기|조깅|유산소|treadmill|running|^\s*run\s*$|jog|cardio|ランニング|ジョギング|有酸素|跑步|有氧/i, 'cardio_treadmill_interval'],
];
export const cardioFor = (q: string): string | null => CARDIO_WORD.find(([re]) => re.test(q))?.[1] ?? null;

/** 유산소 말과 군말만 있는가 — '러닝머신 30분' · '걷기 운동'은 그렇고, '계단 카프레이즈' · '철봉에 매달리기'는 종목을 찾는 말이다 */
const CARDIO_ALL = /자전거|사이클|싸이클|바이크|bike|cycling|エアロバイク|自転車|动感单车|单车|평지|천국의?|천계|계단|스텝\s?밀|스테어|stairs?|step\s?mill|階段|楼梯|爬楼|경사|인클라인|incline|걷기|워킹|walk(?:ing)?|ウォーキング|走路|러닝|런닝|트레드밀|달리기|조깅|유산소|treadmill|run(?:ning)?|jog(?:ging)?|cardio|ランニング|ジョギング|有酸素|跑步|有氧/gi;
const CARDIO_REST = /실내|고정식|stationary|indoor|flat|brisk|머신|기계|기구|운동|루틴|인터벌|하기|오르기|타기|빠르게|천천히|\d+|분|machine|climb(?:er|ing)?|master|interval|workout|exercise|min(?:ute)?s?|マシン|運動|昇降|分|机|器|运动|训练/gi;
export const cardioOnly = (q: string): boolean => !!cardioFor(q) && !q.replace(CARDIO_ALL, ' ').replace(CARDIO_REST, ' ').replace(/[\s·\-()]/g, '');
