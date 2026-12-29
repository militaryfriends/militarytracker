/** 한 번만 알리는 창 : 이 기기에 적어 두기(서버로 보내지 않는다). 언제 띄우는지는 utils/onceNote.ts */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BodyProject } from '../types';
import { normOnce, type OnceSaved } from '../utils/onceNote';

const key = (uid: string) => `mt-once-v1:${uid}`;
/** 읽지 못하면 null : 이미 알렸는지 모르니 띄우지 않는다 */
export const loadOnce = (uid: string): Promise<OnceSaved | null> =>
  AsyncStorage.getItem(key(uid)).then((raw) => { const v = normOnce(raw ? JSON.parse(raw) : null); last = { uid, v }; return v; }).catch(() => null);
let last: { uid: string; v: OnceSaved } | null = null;
/** 방금 읽거나 적은 것. 기다릴 수 없는 자리(넛지 장부)에서 본다. 아직 못 읽었으면 null */
export const onceNow = (uid: string): OnceSaved | null => (last?.uid === uid ? last.v : null);

let line: Promise<unknown> = Promise.resolve();
/** 두 곳에서 거의 같이 적어도 서로 지우지 않게 차례로 */
export function markOnce(uid: string, add: OnceSaved): Promise<void> {
  const next = line.then(async () => {
    const cur = await loadOnce(uid);
    if (!cur) return;
    last = { uid, v: { ...cur, ...add } };
    await AsyncStorage.setItem(key(uid), JSON.stringify(last.v));
  }).catch(() => {});
  line = next;
  return next;
}

/** 같은 카드로 다시 시작하면 문서 id 가 같다 : 시작한 때까지 붙여야 두 번째 도착도 알린다 */
export const arrivedTag = (p: Pick<BodyProject, 'id' | 'startedAt'>): string => `${p.id}|${p.startedAt}`;
