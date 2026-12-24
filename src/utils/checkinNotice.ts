/**
 * 4주 체크인 날 알림(12/24) — 예전엔 체크인 날이 돼도 알림이 하나도 없어, 앱을 열어 홈의 'D-0'을 봐야만 알았다
 * (12/24 처음 보는 유저 검수: "체크인 날 알림 없음"). 체크인은 프로젝트의 판정 · 다시 계산의 기준이라 놓치면 계획이 멈춘다.
 *
 *  · 체크인 날, 운동하기로 한 시간에 한 번.
 *  · 사흘이 지나도 안 했으면 한 번 더. 그 뒤로는 보내지 않는다(조르지 않는다).
 * 지난 시각은 예약하지 않는다. 순수 함수만 — 예약은 services/reminders.ts 가 한다.
 */
export interface CheckinNotice {
  at: Date;
  title: string;
  body: string;
}

/** 체크인 날이 지나고 한 번 더 알리는 날 */
export const CHECKIN_LATE_DAYS = 3;

/**
 * dueIn = 다음 체크인까지 남은 날(checkinSchedule — 0 이하면 지금 할 때), hour = 알림 설정의 '운동하기로 한 시간'(0~23).
 * week = 요일별 운동 시간(일~토 7칸, 시 또는 null=쉬는 날). 그 요일에 정해 둔 시간이 있으면 그 시간, 쉬는 날이면 hour.
 * active = 프로젝트가 진행 중이고(멈춤 · 기간 끝이 아님) 체크인을 받을 수 있다.
 */
export function checkinNotices(
  dueIn: number, active: boolean, hour: number, now = new Date(), week?: readonly (number | null)[] | null,
): CheckinNotice[] {
  if (!active || !Number.isFinite(dueIn) || !Number.isFinite(hour)) return [];
  const clamp = (v: number) => Math.min(23, Math.max(0, Math.round(v)));
  const at = (days: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 0, 0, 0, 0);
    const wh = week?.[d.getDay()];
    d.setHours(clamp(typeof wh === 'number' && Number.isFinite(wh) ? wh : hour));
    return d;
  };
  const out: CheckinNotice[] = [];
  const due = at(dueIn);
  if (due.getTime() > now.getTime()) {
    out.push({
      at: due,
      title: '오늘은 4주 체크인 날이에요',
      body: '체중을 적으면 계획대로 가고 있는지 알려 드려요.',
    });
  }
  const late = at(dueIn + CHECKIN_LATE_DAYS);
  if (late.getTime() > now.getTime()) {
    out.push({
      at: late,
      title: '4주 체크인이 아직이에요',
      body: '체중만 적으면 돼요. 계획대로 가고 있는지 바로 알려 드려요.',
    });
  }
  return out;
}
