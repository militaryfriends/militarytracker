/** 푸시 주소('ExponentPushToken[...]')에서 문서 이름을 딴다. 모양이 다르면 null. 서버도 같은 규칙으로 읽는다(functions/src/feedbackPushPure.ts) */
export function pushDocId(token: string): string | null {
  return /^Expo(?:nent)?PushToken\[([A-Za-z0-9_-]{8,120})\]$/.exec(token)?.[1] ?? null;
}
