/**
 * 종목별 권장 휴식(12/23 대표 · 선웅 통화: "권장은 2분, 머신은 1분~1분 30초", "연구 찾아서").
 *
 * 종목 표(src/data/exercises.ts)의 rest 는 종목의 크기(큰 다관절 ↔ 작은 단관절)를 잘 나눠 두었지만 값이 짧았다
 * (열에 일곱이 60~75초). 표의 크기 구분은 그대로 쓰고, 값만 올린다:
 *  · 큰 프리웨이트 다관절(스쿼트 · 데드리프트 · 벤치 · 로우 · 프레스 · 풀업)  2분 30초 ~ 3분
 *  · 그 밖 프리웨이트 · 맨몸 다관절(덤벨 프레스 · 런지 · 딥스)                2분
 *  · 머신 · 케이블 · 스미스 다관절                                            1분 30초 ~ 2분
 *  · 단관절(컬 · 레이즈 · 익스텐션)                                           1분 15초 ~ 1분 30초
 *  · 가벼운 맨몸 · 밴드 · 복근                                                1분 안팎(표 값 그대로, 최소 1분)
 *
 * 근거(방향): 다관절 위주 프로그램에서 1분보다 3분 쉰 쪽이 근력 · 근육 두께가 더 늘었다(Schoenfeld 등 2016, 훈련 경험자).
 * 근비대 메타분석에서는 1분 넘게 쉬는 쪽이 조금 유리했고, 1분 30초를 넘기면 차이가 뚜렷하지 않았다(Singer 등 2024).
 * 숫자 하나하나(2분 30초냐 3분이냐)는 연구가 정해 주지 않는다 — 그 범위 안에서 고른 값이다.
 * 그래서 화면에서는 '권장'이라 하고, ±15초로 바꾼 값은 종목별로 기억한다(restPref.ts).
 *
 * 표의 rest 값 자체는 바꾸지 않는다 — '큰 다관절 종목인가'(rest >= 120) 판정에 쓰는 곳이 있다
 * (prescription 의 상급 세트 +1, data/coaching 의 rirFor). 값을 올리면 그 판정이 같이 바뀐다.
 * 순수 함수만 둔다 — npm test 로 돈다.
 */
import type { Equip, Exercise } from '../data/exercises';

/** 권장 휴식의 범위(초) */
export const REC_REST_MIN = 60;
export const REC_REST_MAX = 180;

/** 프리웨이트 */
const WEIGHTS: readonly Equip[] = ['bb', 'db', 'kb', 'plate'];
/** 무게를 싣는 기구(맨몸 · 밴드가 아닌 것) */
const LOADED: readonly Equip[] = ['bb', 'db', 'kb', 'plate', 'mc', 'cb', 'sm', 'etc'];

/**
 * 입문은 2분까지만(12/25 대표: "최적의 휴식 시간 … 개인화 되는지") — 아직 무게가 가벼워 1~2분이면 충분하고,
 * 2분 넘게 쉬는 이득은 훈련을 해 온 사람에게서 보였다(Grgic 등 2018 검토). 중급 · 상급은 종목 값 그대로.
 */
export const REC_REST_NOVICE = 120;

/** 이 종목의 권장 휴식(초) — level 을 주면 그 사람에게 맞춘 값 */
export function recRest(e: Pick<Exercise, 'rest' | 'eq' | 'part'>, level?: 1 | 2 | 3): number {
  const sec = baseRest(e);
  return level === 1 ? Math.min(REC_REST_NOVICE, sec) : sec;
}

function baseRest(e: Pick<Exercise, 'rest' | 'eq' | 'part'>): number {
  const tier = e.rest;
  // 복근 · 코어는 표 값 그대로 — 휴식 연구는 무게를 드는 종목 기준이다
  if (e.part === 'abs') return Math.min(REC_REST_MAX, Math.max(REC_REST_MIN, tier));
  // 몸풀기는 쉬는 것이 아니라 다음 자세로 넘어가는 시간
  if (e.part === 'warm') return tier;
  const weights = e.eq.some((x) => WEIGHTS.includes(x));
  // 풀업 · 딥스처럼 표가 크게 본(90초 이상) 맨몸 종목은 프리웨이트와 같이 본다
  const big = weights || e.eq.includes('bw');
  if (tier >= 150) return 180;
  if (tier >= 120) return big ? 150 : 120;
  if (tier >= 90) return big ? 120 : 90;
  if (tier >= 75) return weights ? 90 : 75;
  if (tier >= 60) return e.eq.some((x) => LOADED.includes(x)) ? 75 : 60;
  return REC_REST_MIN;
}
