/** 한 번만 알리는 창 : 이 기기에 적어 두기(서버로 보내지 않는다). 언제 띄우는지는 utils/onceNote.ts */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BodyProject } from '../types';
import { normOnce, type OnceSaved } from '../utils/onceNote';

const key = (uid: string) => `mt-once-v1:${uid}`;
/** 읽지 못하면 null : 이미 알렸는지 모르니 띄우지 않는다 */
export const loadOnce = (uid: string): Promise<OnceSaved | null> =>
  AsyncStorage.getItem(key(uid)).then((raw) => normOnce(raw ? JSON.parse(raw) : null)).catch(() => null);

let line: Promise<unknown> = Promise.resolve();
/** 두 곳에서 거의 같이 적어도 서로 지우지 않게 차례로 */
export function markOnce(uid: string, add: OnceSaved): Promise<void> {
  const next = line.then(async () => {
    const cur = await loadOnce(uid);
    if (cur) await AsyncStorage.setItem(key(uid), JSON.stringify({ ...cur, ...add }));
  }).catch(() => {});
  line = next;
  return next;
}

/** 같은 카드로 다시 시작하면 문서 id 가 같다 : 시작한 때까지 붙여야 두 번째 도착도 알린다 */
export const arrivedTag = (p: Pick<BodyProject, 'id' | 'startedAt'>): string => `${p.id}|${p.startedAt}`;
