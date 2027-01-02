/* i18n-skip-file */
/**
 * 녹화 · 캡처를 찍은 때(2027-01-02) — '3일 전' · 'Monday' 처럼 날짜를 말로 적는 앱(Hevy · Progression …)의 기록을 셈할 때 쓴다.
 * 파일 이름에 적힌 때를 먼저 믿는다: 아이폰 화면 녹화 RPReplay_Final1767312345.MP4(초), 안드로이드 Screen_Recording_20270102_071500 · Screenshot_2027-01-02-07-15-00.
 * 이름에 없으면 파일이 바뀐 때, 그것도 이상하면 지금. 파일이 여럿이면 가장 나중 것. 순수 함수(시험 importLog0102.test.ts)
 */
export interface PickedFile { name: string; /** 파일이 바뀐 때(ms) */ mod: number }

export function shotAt(files: readonly PickedFile[] | undefined, now: number): number {
  const fair = (at: number) => Number.isFinite(at) && at <= now + 60_000 && at > now - 3 * 366 * 86_400_000;
  const each = (files ?? []).flatMap(({ name, mod }) => {
    const ios = /RPReplay_Final(\d{10})(?!\d)/i.exec(name);
    if (ios && fair(+ios[1] * 1000)) return [+ios[1] * 1000];
    const m = /(20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_. T]+([01]\d|2[0-3])[-_.:]?([0-5]\d))?/.exec(name);
    if (m) { const at = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0).getTime(); if (fair(Math.min(at, now)) && at < now + 86_400_000) return [Math.min(at, now)]; }
    return fair(mod) ? [mod] : [];
  });
  return each.length ? Math.max(...each) : now;
}
