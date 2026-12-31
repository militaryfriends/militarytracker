/**
 * 푸시 주소에서 문서 이름을 딴다. 아이폰은 'ExponentPushToken[...]', 안드로이드는 구글(FCM) 주소 '...:APA91b...'.
 * 모양이 다르면 null. 서버도 같은 규칙으로 읽는다(functions/src/feedbackPushPure.ts)
 */
export function pushDocId(token: string): string | null {
  const expo = /^Expo(?:nent)?PushToken\[([A-Za-z0-9_-]{8,120})\]$/.exec(token)?.[1];
  if (expo) return expo;
  // 구글 주소는 길다. 기기마다 다른 앞부분(설치 번호)만 쓴다: 주소가 새로 나와도 같은 폰이면 같은 문서를 덮어쓴다
  return /^([A-Za-z0-9_-]{16,40}):[A-Za-z0-9_-]{80,400}$/.exec(token)?.[1] ?? null;
}
