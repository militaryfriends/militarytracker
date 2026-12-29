/** 기록이 걸린 일이 안 됐을 때 코치 말로 알린다(12/30). 글과 '무엇이 남아 있나'는 data/sorry.ts */
import { SORRY, type SorryKey } from '../data/sorry';
import { showAlert } from './alert';

export const saySorry = (k: SorryKey): void => showAlert(SORRY[k].title, SORRY[k].body);
/** 서버가 받지 않는 값(다시 눌러도 같다)인가 */
export const sorryMeal = (e: unknown): void => saySorry((e as { code?: string })?.code === 'permission-denied' ? 'mealBad' : 'meal');
