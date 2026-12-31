/** 새 의견 알림의 글과 답 읽기 — 서버를 부르지 않는 부분(시험: src/utils/__tests__/feedbackPush1231.test.ts) */

const KIND: Record<string, string> = { bug: '오류', ux: '불편', idea: '제안', etc: '기타' };
const WHERE: Record<string, string> = { home: '오늘 탭', settings: '설정', coach: 'AI 코치 답', invite: '초대 코드 창' };

export const isPushToken = (v: unknown): v is string => typeof v === 'string' && /^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]{8,120}\]$/.test(v);

export interface PushMsg {
  to: string; title: string; body: string; sound: 'default'; priority: 'high'; channelId: string;
  data: { url: string; id: string };
}

/**
 * 알림에는 회원이 쓴 글을 넣지 않는다. 몸 · 건강 이야기가 섞일 수 있는 글이라 잠금 화면에 뜨거나 알림을 나르는 회사(Expo · Apple · Google)를 지나가지 않게.
 * 어떤 의견이 왔는지만 적고, 누르면 관리자 화면에서 읽는다.
 */
export function feedbackMsg(to: string, id: string, f: { kind?: unknown; where?: unknown; photos?: unknown }): PushMsg {
  const kind = KIND[String(f.kind)] ?? '기타';
  const photos = typeof f.photos === 'number' && f.photos > 0 ? `사진 ${f.photos}장` : '';
  const body = [WHERE[String(f.where)] ? `${WHERE[String(f.where)]}에서 보냄` : '', photos].filter(Boolean).join(' · ') || '눌러서 읽기';
  return {
    to, title: `새 의견이 왔어요 (${kind})`, body, sound: 'default', priority: 'high', channelId: 'reminders-v2',
    data: { url: '/profile/feedback-admin', id },
  };
}

/** 지워야 할 주소의 자리 — 앱을 지웠거나 알림을 끊은 폰 */
export function deadAt(out: unknown): number[] {
  const list = (out as { data?: unknown } | null)?.data;
  if (!Array.isArray(list)) return [];
  return list.flatMap((t: { status?: unknown; details?: { error?: unknown } } | null, i) =>
    (t?.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? [i] : []));
}
