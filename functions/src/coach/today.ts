/**
 * 앱이 보낸 '오늘 상태'(12/25) — 회원이 앱의 '운동 조절' 에서 고른 아픈 곳 · 쓸 시간 · 컨디션, 하는 중인 운동, 오늘 종목의 휴식.
 * 이 값은 기기에만 있고(서버에 저장하지 않는다) 코치는 이번 답에서만 쓴다. 옛 앱은 보내지 않는다 — 없으면 이 블록도 없다.
 * 아픈 곳 · 나은 곳(건강 정보)은 앱이 지금 보내지 않는다 — 동의 글 · 방침에 넣기로 하면 앱만 고치면 되게 받을 자리는 둔다.
 * 앱이 만든 값이라 믿지 않는다: 정해 둔 부위 이름 · 범위 안 숫자 · 짧은 이름만 받고 나머지는 버린다. 순수 함수.
 */
const JOINT_KO: Record<string, string> = {
  neck: '목', shoulder: '어깨', elbow: '팔꿈치', wrist: '손목', back: '허리', hip: '고관절', knee: '무릎', ankle: '발목',
};

export interface Today {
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
const name = (x: unknown): string => (typeof x === 'string' ? x.replace(/[<>{}\n\r]/g, '').trim().slice(0, 30) : '');
const joints = (x: unknown): string[] =>
  [...new Set((Array.isArray(x) ? x : []).filter((j): j is string => typeof j === 'string' && Object.prototype.hasOwnProperty.call(JOINT_KO, j)))].map((j) => JOINT_KO[j]);

export function todayOf(raw: unknown): Today | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = rec(raw);
  const d = rec(r.doing);
  const set = int(d.set, 0, 30);
  const sets = int(d.sets, 1, 30);
  const pain = joints(r.pain);
  return {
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

/** <today> 블록의 줄 — 질문 종류마다 쓰는 것만(음식 질문에 운동 상태를 주면 상관없는 말을 엮는다, 12/24) */
export function todayText(t: Today | null, intent: string): string[] {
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
    ...(on ? [] : ["'운동 조절' 에서 아직 아무것도 고르지 않았다"]),
  ];
}
