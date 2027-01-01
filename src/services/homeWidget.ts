/**
 * 홈 화면 · 잠금 화면 위젯에 내용을 맡긴다(12/31). 무엇을 보일지는 utils/widgetFrames.ts, 그리는 쪽은 부품이다.
 *   아이폰   modules/home-widget(앱 → 앱 묶음 저장소) + modules/workout-live/widget/HomeWidget.swift(그리기)
 *   안드로이드 modules/home-widget
 * 부품은 1.1.5 (28) 빌드부터 들어 있다. 없는 빌드 · 웹에서는 아무 일도 하지 않는다.
 */
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { useLangStore } from '../i18n';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { prefsOf } from '../utils/restPref';
import { widgetData, type WidgetInput } from '../utils/widgetFrames';

type Mod = { set(json: string): void; clear(): void };
let mod: Mod | null | undefined;
function native(): Mod | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === 'web') return mod;
  try { mod = requireOptionalNativeModule<Mod>('MtHomeWidget'); } catch { mod = null; }
  return mod;
}

/** 이 앱에 위젯이 들어 있나(1.1.5 부터) — 넣는 방법 안내(app/profile/widget.tsx)는 이때만 보인다 */
export const hasHomeWidget = (): boolean => !!native();

/** 바뀔 때마다 바로 보내지 않고 잠깐 모은다 — 세트를 하나씩 기록하는 동안 위젯을 그때마다 다시 그리지 않게 */
const WAIT_MS = 1500;
let sent = '';
let timer: ReturnType<typeof setTimeout> | undefined;

function input(): WidgetInput {
  const s = useAppStore.getState();
  return {
    uid: useAuthStore.getState().user?.uid, plan: s.plan, logs: s.logs, meals: s.meals, weights: s.weights, profile: s.profile, project: s.project,
    pickedDay: s.pickedDay, todayOnly: s.todayOnly, care: s.care, ptWeek: s.ptWeek, ptSmart: s.ptSmart, restPrefs: prefsOf(s.restByUser, s.ownerUid), rests: s.careLog?.rests, coachBook: s.coachBook,
  };
}

function push(): void {
  clearTimeout(timer);
  timer = undefined;
  const m = native();
  if (!m || !useAuthStore.getState().user?.onboardingDone) return;
  try {
    const data = widgetData(input());
    // 시각(at)만 다른 것은 보내지 않는다
    const key = JSON.stringify({ ...data, frames: data.frames.map((f, i) => (i ? f : { ...f, at: 0 })) });
    if (key === sent) return;
    m.set(JSON.stringify(data));
    sent = key;
  } catch (e) {
    if (__DEV__) console.warn('[widget]', e);
  }
}
const later = (): void => { if (!timer) timer = setTimeout(push, WAIT_MS); };

/** 탭 화면이 떠 있는 동안 — 기록 · 루틴 · 식단 · 언어가 바뀌면 위젯도 따라간다. 돌려준 함수로 끊는다 */
export function startHomeWidget(): () => void {
  if (!native()) return () => {};
  later();
  const offs = [
    useAppStore.subscribe(later),
    useAuthStore.subscribe(later),
    useLangStore.subscribe(later),
  ];
  // 앱을 나가는 순간에는 기다리지 않는다 — 위젯을 보게 되는 것이 바로 그다음이다
  const app = AppState.addEventListener('change', () => push());
  return () => { offs.forEach((f) => f()); app.remove(); clearTimeout(timer); timer = undefined; };
}

/** 로그아웃 · 계정 삭제 — 나간 사람의 운동 · 식단이 홈 화면에 남지 않게 */
export function clearHomeWidget(): void {
  clearTimeout(timer);
  timer = undefined;
  sent = '';
  try { native()?.clear(); } catch { /* 옛 빌드 */ }
}
