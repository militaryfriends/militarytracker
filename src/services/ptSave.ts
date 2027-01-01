/** PT 기록 저장(utils/pt.ts). 새 기록은 다른 운동과 같은 길(persistLog — 끊겨 있으면 기기 대기열), 고치기는 같은 문서를 덮어쓴다 */
import { useAppStore } from '../stores/appStore';
import type { PtInfo, WorkoutLog } from '../types';
import { ptLog } from '../utils/pt';
import { persistLog } from './sync';
import { saveWorkoutLog } from './workoutService';

/** saved = 서버까지 · kept = 기기에 두었다(연결되면 올라간다) · failed = 고친 것을 저장하지 못했다 */
export async function savePt(o: { uid: string; date: string; info: PtInfo; exs: readonly { id: string; sets: number }[]; was?: WorkoutLog }): Promise<'saved' | 'kept' | 'failed'> {
  const log = ptLog({ userId: o.uid, date: o.date, createdAt: o.was?.createdAt ?? new Date().toISOString(), info: o.info, exs: o.exs });
  const st = useAppStore.getState();
  // 아직 서버에 안 올라간 기록이면 대기열의 것을 바꿔 넣는다 — 새로 올리는 것과 같다
  if (!o.was || o.was.id?.startsWith('local-')) return (await persistLog(o.uid, log)) ? 'saved' : 'kept';
  try {
    // 통계(운동 횟수)는 처음 저장할 때 이미 셌다. persistLog 로 다시 보내면 두 번 센다
    st.addLog(await saveWorkoutLog(log));
    return 'saved';
  } catch {
    return 'failed';
  }
}
