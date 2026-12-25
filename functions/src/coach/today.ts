/**
 * 앱이 보낸 '오늘 상태'(12/25) — 회원이 앱의 '운동 조절' 에서 고른 아픈 곳 · 쓸 시간 · 컨디션, 하는 중인 운동, 오늘 종목의 휴식.
 * 이 값은 기기에만 있고(서버에 저장하지 않는다) 코치는 이번 답에서만 쓴다. 옛 앱은 보내지 않는다 — 없으면 이 블록도 없다.
 * 아픈 곳 · 나은 곳(건강 정보)은 앱이 지금 보내지 않는다 — 동의 글 · 방침에 넣기로 하면 앱만 고치면 되게 받을 자리는 둔다.
 * 앱이 만든 값이라 믿지 않는다: 정해 둔 부위 이름 · 범위 안 숫자 · 짧은 이름만 받고 나머지는 버린다. 순수 함수.
 */
import type { Lang } from './en';

const JOINT_KO: Record<string, string> = {
  neck: '목', shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', back: '허리', hip: '고관절', knee: '무릎', ankle: '발목',
};

/**
 * 이 질문 아래에 앱이 띄우는 '운동 조절' 버튼과, 눌렀을 때 앱이 계산한 결과(12/25) — 버튼은 덤벨로우를 90초로 맞추는데
 * 코치는 "세 종목만 1분씩" 이라고 해서 회원이 둘 중 무엇을 따라야 할지 몰랐다. 이 값이 오면 코치는 이 결과만 말한다.
 * label 은 버튼 글자 그대로(회원이 방금 한 말에서 나온 것). 저장해 둔 다른 아픈 곳은 넣지 않는다.
 */
export interface Tune {
  label: string;
  before: number | null;
  after: number | null;
  list: string[];
  swaps: { from: string; to: string }[];
  drops: string[];
  adds: string[];
  sets: { name: string; from: number; to: number }[];
  rest: { name: string; sec: number; was: number }[];
}

export interface Today {
  tune: Tune | null;
  /** 오늘 운동을 이미 끝냈다 — list 는 다음 차례 종목 */
  done: boolean;
  pain: string[];
  healed: string[];
  light: boolean;
  /** 오늘 쓸 수 있다고 고른 시간(분) */
  mins: number | null;
  /** 오늘 운동 예상 시간(분) */
  est: number | null;
  /** left = 남은 운동(분) · have = 회원이 정한 시각까지 남은 분(0 = 지났다) */
  doing: { name: string; set: number; sets: number; left: number | null; have: number | null } | null;
  /** 앱이 오늘에 맞춰 둔 종목(순서대로) · 바꾼 짝 · 오늘만 뺀 종목 */
  list: string[];
  swaps: { from: string; to: string }[];
  drops: string[];
  rest: { name: string; sec: number; mine: boolean }[];
}

const rec = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const int = (x: unknown, lo: number, hi: number): number | null => {
  const n = Math.round(Number(x));
  return typeof x === 'number' && Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const text = (x: unknown, max: number): string => (typeof x === 'string' ? x.replace(/[<>{}\n\r]/g, '').trim().slice(0, max) : '');
const name = (x: unknown): string => text(x, 30);
const joints = (x: unknown): string[] =>
  [...new Set((Array.isArray(x) ? x : []).filter((j): j is string => typeof j === 'string' && Object.prototype.hasOwnProperty.call(JOINT_KO, j)))].map((j) => JOINT_KO[j]);

const list = (x: unknown, n: number): unknown[] => (Array.isArray(x) ? x : []).slice(0, n);
function tuneOf(raw: unknown): Tune | null {
  const r = rec(raw);
  const label = text(r.label, 70);
  if (!label) return null;
  return {
    label,
    before: int(r.before, 1, 240), after: int(r.after, 0, 240),
    list: list(r.list, 10).map(name).filter(Boolean),
    swaps: list(r.swaps, 6).map(rec).map((x) => ({ from: name(x.from), to: name(x.to) })).filter((x) => x.from && x.to),
    drops: list(r.drops, 8).map(name).filter(Boolean),
    adds: list(r.adds, 4).map(name).filter(Boolean),
    sets: list(r.sets, 10).map(rec).map((x) => ({ name: name(x.name), from: int(x.from, 1, 20) ?? 0, to: int(x.to, 1, 20) ?? 0 })).filter((x) => x.name && x.from && x.to && x.from !== x.to),
    rest: list(r.rest, 10).map(rec).map((x) => ({ name: name(x.name), sec: int(x.sec, 15, 600) ?? 0, was: int(x.was, 15, 600) ?? 0 })).filter((x) => x.name && x.sec),
  };
}

export function todayOf(raw: unknown): Today | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = rec(raw);
  const d = rec(r.doing);
  const set = int(d.set, 0, 30);
  const sets = int(d.sets, 1, 30);
  const pain = joints(r.pain);
  return {
    tune: tuneOf(r.tune),
    done: r.done === true,
    pain,
    healed: joints(r.healed).filter((j) => !pain.includes(j)),
    light: r.light === true,
    mins: int(r.mins, 5, 180),
    est: int(r.est, 1, 240),
    doing: name(d.name) && set != null && sets != null ? { name: name(d.name), set: Math.min(set, sets), sets, left: int(d.left, 0, 240), have: int(d.have, 0, 300) } : null,
    list: (Array.isArray(r.list) ? r.list : []).slice(0, 10).map(name).filter(Boolean),
    swaps: (Array.isArray(r.swaps) ? r.swaps : []).slice(0, 6).map(rec).map((x) => ({ from: name(x.from), to: name(x.to) })).filter((x) => x.from && x.to),
    drops: (Array.isArray(r.drops) ? r.drops : []).slice(0, 6).map(name).filter(Boolean),
    rest: (Array.isArray(r.rest) ? r.rest : []).slice(0, 10).map(rec)
      .map((x) => ({ name: name(x.name), sec: int(x.sec, 15, 600) ?? 0, mine: x.mine === true }))
      .filter((x) => x.name && x.sec),
  };
}

/**
 * <today> 블록의 줄 — 질문 종류마다 쓰는 것만(음식 질문에 운동 상태를 주면 상관없는 말을 엮는다, 12/24).
 * adjust = 회원이 아픈 곳 · 시간 · 몸 상태를 말했나(know.adjustAsked) — 아니면 '운동 조절' 을 꺼내지 않게 한다
 */
export function todayText(t: Today | null, intent: string, adjust = true): string[] {
  // '운동 조절' 이 있는 앱에서 앱 사용법을 물으면 자리만 알려 준다(없는 옛 앱에는 꺼내지 않는다)
  if (intent === 'app' && !adjust) return [];
  if (t && intent === 'app') return ["이 앱에는 '운동 조절' 이 있다 — 오늘 탭 · 운동 탭의 오늘 할 운동 아래(운동 중에는 맨 위 종목 이름)에서 쓸 수 있는 시간 · 아픈 곳 · 컨디션을 고르고 '이대로 하기' 를 누르면 오늘 운동이 바뀐다"];
  if (!t || (intent !== 'workout' && intent !== 'motivation')) return [];
  const on = t.pain.length || t.light || t.mins != null || t.doing?.have != null || t.swaps.length || t.drops.length;
  return [
    ...(t.done ? ['오늘 운동은 이미 끝냈다 — 아래 종목은 다음 차례다'] : []),
    ...(t.pain.length ? [`아픈 곳: ${t.pain.join(' · ')} — 앱이 오늘 운동에서 이 부위에 힘이 많이 실리는 종목을 이미 다른 종목으로 바꿨다`] : []),
    ...(t.healed.length ? [`얼마 전까지 아팠다가 나은 곳: ${t.healed.join(' · ')}`] : []),
    ...(t.mins != null ? [`오늘 쓸 수 있는 시간: ${t.mins}분 — 앱이 오늘 운동을 여기에 이미 맞췄다`] : []),
    ...(t.light ? ['컨디션: 가볍게 — 앱이 오늘 세트를 이미 줄였다'] : []),
    ...(t.swaps.length ? [`회원이 '운동 조절' 에서 오늘만 바꾼 종목: ${t.swaps.map((x) => `${x.from} → ${x.to}`).join(' · ')}`] : []),
    ...(t.drops.length ? [`오늘만 뺀 종목: ${t.drops.join(' · ')}`] : []),
    ...(t.list.length ? [`${t.done ? '다음 차례' : '오늘 할'} 종목(앱이 맞춰 둔 것): ${t.list.join(' · ')}`] : []),
    ...(t.est != null ? [`${t.done ? '다음' : '오늘'} 운동 예상 시간: 약 ${t.est}분`] : []),
    ...(t.doing ? [`지금 운동 중: ${t.doing.name} ${t.doing.set}/${t.doing.sets}세트 끝냄${t.doing.left != null ? `, 남은 운동 약 ${t.doing.left}분` : ''}${t.doing.have == null ? '' : t.doing.have > 0 ? `, 회원이 쓸 수 있는 시간은 ${t.doing.have}분 남음` : ', 회원이 정한 시간은 지남'}`] : []),
    ...(t.rest.length ? [`종목별 휴식: ${t.rest.map((x) => `${x.name} ${x.sec}초${x.mine ? '(회원이 맞춘 값)' : ''}`).join(' · ')}`] : []),
    ...(on ? [] : [adjust ? "'운동 조절' 에서 아직 아무것도 고르지 않았다"
      : "회원이 아픈 곳 · 시간 · 몸 상태를 말하지 않았다 — '운동 조절' 이라는 말을 꺼내지 않고, 종목 수 · 세트 · 시간을 줄이라고 하지 않는다"]),
    ...(t.tune ? [`버튼: 이 답 바로 아래에 앱이 [${t.tune.label}] 버튼을 띄운다. 누르고 '이대로 하기' 를 하면 ${tuneText(t.tune)}`] : []),
  ];
}

const same = (x: Tune): boolean => !x.swaps.length && !x.drops.length && !x.adds.length && !x.sets.length && !x.rest.length;

/** 버튼을 눌렀을 때의 결과 한 줄 — 모델이 읽는 말 */
export function tuneText(x: Tune): string {
  if (same(x)) return '오늘 종목 · 세트 · 휴식은 바뀌지 않는다(오늘 할 종목에는 줄이거나 바꿀 것이 없다) — 오늘 운동은 그대로 하면 된다고 말한다';
  return [
    x.before != null && x.after != null && x.before !== x.after ? `걸리는 시간 약 ${x.before}분 → ${x.after}분` : '',
    x.swaps.length ? `종목 바꿈: ${x.swaps.map((s) => `${s.from} → ${s.to}`).join(' · ')}` : '',
    x.drops.length ? `오늘만 뺌: ${x.drops.join(' · ')}` : '',
    x.adds.length ? `대신 넣음: ${x.adds.join(' · ')}` : '',
    x.sets.length ? `세트: ${x.sets.map((s) => `${s.name} ${s.from}→${s.to}세트`).join(' · ')}` : '',
    x.rest.length ? `휴식: ${x.rest.map((s) => `${s.name} ${s.was ? `${s.was}→` : ''}${s.sec}초`).join(' · ')}` : '',
    x.list.length ? `바뀐 뒤 종목 ${x.list.length}개: ${x.list.join(' · ')}` : '남는 종목이 없다',
  ].filter(Boolean).join(' / ');
}

/** 부상 고정 안내(AI 없음) 뒤에 붙이는 한 줄 — 아래 버튼을 누르면 오늘 운동이 어떻게 되는지. 버튼이 없는 앱이면 null */
export function tuneLine(t: Today | null, lang: Lang): string | null {
  const x = t?.tune;
  if (!x) return null;
  const mins = x.before != null && x.after != null && Math.abs(x.before - x.after) >= 5 ? [x.before, x.after] : null;
  // 줄어든 것만 말한다 — 40분에 맞춘 사람이 "목이 아파요" 라고 하면 한 종목이 빠지고 나머지 세트는 도로 늘어난다
  const lessRest = x.rest.some((r) => r.sec < r.was);
  const lessSets = x.sets.some((r) => r.to < r.from);
  const cut = (rest: string, sets: string, both: string): string[] => (lessRest && lessSets ? [both] : lessRest ? [rest] : lessSets ? [sets] : []);
  if (lang === 'en') {
    if (same(x)) return `Nothing on today's list loads that area much, so you can do it as planned. Tap "${x.label}" below and your other days will steer clear of it too.`;
    const p = [...x.swaps.map((s) => `${s.to} instead of ${s.from}`), ...(x.drops.length ? [`${x.drops.join(', ')} out`] : []), ...(x.adds.length ? [`${x.adds.join(', ')} added`] : []), ...cut('shorter rests', 'fewer sets', 'shorter rests and fewer sets'), ...(mins ? [`about ${mins[0]} → ${mins[1]} min`] : [])];
    return p.length ? `Tap "${x.label}" below and today's workout changes to match: ${p.join(' · ')}.` : `Tap "${x.label}" below and today's workout adjusts to match.`;
  }
  if (lang === 'ja') {
    if (same(x)) return `今日の種目にはその部位に大きな負荷がかかるものがないので、そのまま行って大丈夫です。下の「${x.label}」を押しておくと、ほかの日のメニューからも外れます。`;
    const p = [...x.swaps.map((s) => `${s.from}→${s.to}`), ...(x.drops.length ? [`${x.drops.join('、')}は外す`] : []), ...(x.adds.length ? [`${x.adds.join('、')}を追加`] : []), ...cut('休憩を短縮', 'セットを減らす', '休憩とセットを減らす'), ...(mins ? [`約${mins[0]}分→${mins[1]}分`] : [])];
    return p.length ? `下の「${x.label}」を押すと、今日のメニューがこう変わります：${p.join('・')}。` : `下の「${x.label}」を押すと、今日のメニューがそれに合わせて変わります。`;
  }
  if (lang === 'zh') {
    if (same(x)) return `今天的动作里没有会给那个部位带来较大负担的，可以照常做。点下面的“${x.label}”，其他训练日也会避开它。`;
    const p = [...x.swaps.map((s) => `${s.from}→${s.to}`), ...(x.drops.length ? [`去掉${x.drops.join('、')}`] : []), ...(x.adds.length ? [`加入${x.adds.join('、')}`] : []), ...cut('缩短休息', '减少组数', '缩短休息并减少组数'), ...(mins ? [`约${mins[0]}→${mins[1]}分钟`] : [])];
    return p.length ? `点下面的“${x.label}”，今天的训练会变成：${p.join(' · ')}。` : `点下面的“${x.label}”，今天的训练会按这个调整。`;
  }
  if (same(x)) return `오늘 할 종목에는 그 부위에 힘이 많이 실리는 것이 없어 그대로 하셔도 됩니다. 아래 '${x.label}' 버튼을 눌러 두면 다른 날 운동에서도 피해 갑니다.`;
  const p = [...x.swaps.map((s) => `${s.from} 대신 ${s.to}`), ...(x.drops.length ? [`${x.drops.join(', ')} 빼기`] : []), ...(x.adds.length ? [`${x.adds.join(', ')} 넣기`] : []), ...cut('쉬는 시간 줄이기', '세트 줄이기', '쉬는 시간과 세트 줄이기'), ...(mins ? [`약 ${mins[0]}분 → ${mins[1]}분`] : [])];
  return p.length ? `아래 '${x.label}' 버튼을 누르면 오늘 운동이 이렇게 바뀝니다: ${p.join(' · ')}.` : `아래 '${x.label}' 버튼을 누르면 오늘 운동이 거기에 맞춰집니다.`;
}
