/** 고칠 기록을 다음 화면에 건넨다 — 내 기록에서 서버로 이어 읽은 옛 기록은 기기 저장소에 없다 */
import type { WorkoutLog } from '../types';

let now: WorkoutLog | null = null;
export const holdForEdit = (log: WorkoutLog): void => { now = log; };
/** 지난 기록이 바뀔 때마다 오른다 — 내 기록 화면이 서버로 이어 읽어 둔 옛 기록을 다시 읽는다 */
let ver = 0;
export const touchLogs = (): void => { ver++; };
export const logsVersion = (): number => ver;

export const editing = (createdAt: string): WorkoutLog | null => (now?.createdAt === createdAt ? now : null);
