/**
 * 관리자 폰에 '새 의견' 알림(12/31 대표: "의견 남기면 관리자 입장에서 푸시알림 오는거지?") — 이 폰의 주소를 서버에 적어 두는 쪽.
 * 보내는 것은 서버 functions/src/feedbackPush.ts(의견 문서가 생기면). 누르면 관리자 › 테스터 의견이 열린다(reminders.ts TAP_ROUTES).
 *
 *  - 주소는 adminPush/{주소에서 딴 이름} 에 폰마다 하나. 관리자만 읽고 쓴다(규칙의 맨 아래 '그 외 모든 경로').
 *  - 관리자가 앱을 켜면 알림 권한이 이미 있는 폰은 저절로 켜진다. 권한을 묻는 것은 테스터 의견 화면의 스위치를 직접 켤 때만.
 *  - 끈 것은 이 기기에 적어 둔다(저절로 다시 켜지지 않게). 로그아웃하면 주소를 지운다.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { pushToken } from './reminders';
import { withTimeout } from './workoutService';
import { pushDocId } from '../utils/pushAddress';

const KEY = 'mt-feedback-push';
/** off = 직접 껐다 · id = 서버에 적어 둔 이 폰의 문서 · uid = 누가 켰는지 */
interface Saved { off?: boolean; id?: string; uid?: string }

async function saved(): Promise<Saved> {
  try { return (JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') as Saved) ?? {}; } catch { return {}; }
}
const save = (v: Saved): Promise<void> => AsyncStorage.setItem(KEY, JSON.stringify(v)).catch(() => {});

export type FeedbackPushState = 'on' | 'off' | 'denied' | 'unsupported' | 'failed';

async function register(uid: string, ask: boolean): Promise<FeedbackPushState> {
  const got = await pushToken(ask);
  if ('why' in got) return got.why;
  const id = pushDocId(got.token);
  if (!id) return 'failed';
  try {
    await withTimeout(setDoc(doc(db, 'adminPush', id), { userId: uid, token: got.token, platform: Platform.OS, updatedAt: new Date().toISOString() }));
    const old = await saved();
    // 앱을 다시 깔아 주소가 바뀌었으면 옛 주소는 지운다
    if (old.id && old.id !== id && old.uid === uid) void deleteDoc(doc(db, 'adminPush', old.id)).catch(() => {});
    await save({ id, uid });
    return 'on';
  } catch {
    return 'failed';
  }
}

let synced: string | null = null;
/** 관리자가 앱을 켰을 때 — 권한 창은 띄우지 않는다. 한 번 켜는 동안 한 번만 */
export async function syncFeedbackPush(uid: string): Promise<void> {
  if (Platform.OS === 'web' || synced === uid) return;
  synced = uid;
  if ((await saved()).off) return;
  if (await register(uid, false) === 'failed') synced = null; // 연결이 없었다. 다음에 다시
}

/** 스위치를 처음 그릴 때 */
export async function feedbackPushState(): Promise<FeedbackPushState> {
  if (Platform.OS === 'web') return 'unsupported';
  const v = await saved();
  return !v.off && v.id && v.uid === auth.currentUser?.uid ? 'on' : 'off';
}

/** 스위치 — 켤 때만 권한을 묻는다 */
export async function setFeedbackPush(on: boolean): Promise<FeedbackPushState> {
  const uid = auth.currentUser?.uid;
  if (!uid) return 'failed';
  if (on) return register(uid, true);
  await drop();
  await save({ off: true });
  return 'off';
}

async function drop(): Promise<void> {
  const { id } = await saved();
  if (!id) return;
  try { await withTimeout(deleteDoc(doc(db, 'adminPush', id)), 3000); } catch { /* 없는 폰은 서버가 보내다가 지운다 */ }
}

/** 로그아웃하기 전 — 나간 폰에 알림이 계속 가지 않게(로그아웃 뒤에는 지울 권한이 없다). 관리자가 아니면 아무 일도 없다 */
export async function forgetFeedbackPush(): Promise<void> {
  synced = null;
  const v = await saved();
  if (!v.id) return;
  await drop();
  await save({});
}
