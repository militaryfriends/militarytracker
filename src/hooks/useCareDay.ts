import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { careDay } from '../utils/todayFit';

/** 날짜(자정)와 운동 조절의 오늘(새벽 4시) — 둘 중 하나라도 바뀌면 다른 값 */
const stamp = () => `${new Date().toDateString()} ${careDay()}`;

/**
 * 운동 조절의 오늘 — 날이 바뀌면 이 화면을 다시 그린다(12/25).
 * 앱을 켜 둔 채 자고 다음 날 지하 헬스장(오프라인)에서 열면, 어제 날짜와 어제 고른 '40분 안에'가 그대로 남아 있었다.
 * 인터넷이 되면 기록을 다시 읽으면서 저절로 그려져 드러나지 않던 것이다.
 */
export function useCareDay(): string {
  const [, setStamp] = useState(stamp);
  useEffect(() => {
    const check = () => setStamp(stamp());
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    const iv = setInterval(check, 60_000);
    return () => {
      sub.remove();
      clearInterval(iv);
    };
  }, []);
  return careDay();
}
