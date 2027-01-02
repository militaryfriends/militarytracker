/** 직접 만들던 루틴을 이 기기에 적어 두기(2027-01-01). 전화가 오거나 다른 화면에 다녀와도 이어서 한다. 서버로 보내지 않는다 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasAny, readDraft, type OwnDraft } from '../utils/ownRoutine';

const key = (uid: string) => `mt-own-routine:${uid}`;
export const loadOwnDraft = (uid: string): Promise<OwnDraft | null> => AsyncStorage.getItem(key(uid)).then(readDraft).catch(() => null);
export const saveOwnDraft = (uid: string, d: OwnDraft | null): Promise<void> =>
  (d && hasAny(d) ? AsyncStorage.setItem(key(uid), JSON.stringify(d)) : AsyncStorage.removeItem(key(uid))).catch(() => {});
