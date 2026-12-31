/**
 * 2D 코치의 일상 말 한 번(12/29) — 한마디 → 회원이 눌러 답 → 코치가 받아 말하고, 쓸모가 있으면 그 자리에서 이어진다.
 * 무엇을 말할지는 services/coachTalkNow.ts, 언제 뜰지는 components/CoachAsk.tsx. 화면을 막지 않는다.
 */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { CoachSay } from './CoachSay';
import type { Act } from '../../data/coachTalk';
import { answerNow, passNow, type TalkView } from '../../services/coachTalkNow';
import { useAppStore } from '../../stores/appStore';
import { celebrate } from '../../ui';
import { todayDayNow } from '../../hooks/useTodayDay';

export function CoachTalk({ view, bottom, onClose, onTune }: { view: TalkView; bottom: number; onClose: () => void; /** 아픈 곳 고르기 — 운동 조절 시트 */ onTune: () => void }) {
  const router = useRouter();
  const [v, setV] = useState(view);
  // 빠르게 두 번 눌러도 한 번만 — 답이 두 번 적히거나 화면이 두 번 열리지 않게
  const took = useRef<TalkView | null>(null);
  const once = (fn: () => void) => { if (took.current === v) return; took.current = v; fn(); };
  // 절반 · 90% 는 색종이까지. 뜰 때 한 번
  useEffect(() => { if (view.big) celebrate(); }, [view]);
  const go = (act: Act) => {
    onClose();
    if (act === 'start') useAppStore.getState().startSession(todayDayNow().idx);
    else if (act === 'tune') onTune();
    else if (act === 'eat' || act === 'log') router.push('/eat' as never);
    else if (act === 'diet') router.navigate('/tabs/diet');
    else if (act === 'weigh') router.push('/tabs/my?weigh=1');
    else if (act === 'check') router.push('/project/checkin');
    else if (act === 'coach') router.push('/profile/coach-guide');
  };
  const picks = v.act ? [{ label: v.act.label, onPress: () => once(() => go(v.act!.do)) }]
    : v.picks.map((p) => ({ label: p.label, onPress: () => once(() => { const next = answerNow(v, p); if (next) setV(next); else onClose(); }) }));
  return (
    <CoachSay text={v.text} quote={v.quote} picks={picks} pose={v.ask ? 'finger' : 'nod'} bottom={bottom} onClose={(by) => { passNow(v, by); onClose(); }} />
  );
}
