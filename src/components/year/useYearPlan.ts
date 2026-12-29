/**
 * 새해 장면들이 쓰는 '지금 몸'과 '이 계획' : 진행 중인 프로젝트가 있으면 그것, 없으면 오늘 탭과 같은 카드(고른 방식, 없으면 추천).
 * 몸 이야기를 하지 않을 나이(15~17세)인지도 여기서 본다.
 */
import { useMemo } from 'react';
import { useAppStore } from '../../stores/appStore';
import { useToday } from '../../hooks/useToday';
import { localDate } from '../../services/workoutService';
import { analyzeBody } from '../../utils/bodyAnalysis';
import { youngForFastCut } from '../../utils/projection';
import type { YearPlan } from '../../utils/year2027';
import { useNowBody, type NowBody } from '../body/nowBody';

export interface YearBody {
  now: NowBody | null;
  plan: YearPlan | null;
  /** 계획이 정말 시작됐나(프로젝트). 아니면 고르기만 한 카드다 */
  running: boolean;
  young: boolean;
}

/** on = 이 값이 정말 필요한가. 카드 계산이 가볍지 않아 볼 일이 없는 회원에게는 하지 않는다 */
export function useYearBody(uid: string | undefined, on: boolean): YearBody {
  const now = useNowBody();
  const analysis = useAppStore((s) => s.analysis);
  const project = useAppStore((s) => s.project);
  const chosen = useAppStore((s) => s.profile?.strategy);
  const age = useAppStore((s) => s.profile?.age);
  // 자정을 넘겨 켜 두면 다시 셈한다
  const today = useToday();
  return useMemo(() => {
    const run = project && project.userId === uid && project.status === 'active' ? project : null;
    const a = analysis && analysis.userId === uid ? analysis : null;
    const young = youngForFastCut(Number(age ?? a?.input.age ?? run?.input.age));
    let plan: YearPlan | null = null;
    if (!on) return { now: null, plan, running: false, young };
    if (run) plan = { ...run, start: localDate(new Date(run.startedAt)) };
    else if (a) {
      try {
        const cards = analyzeBody(a.input).projects;
        const c = cards.find((x) => x.strategy === chosen && !x.fit?.block) ?? cards.find((x) => x.recommended) ?? cards[0];
        plan = {
          start: localDate(new Date(a.createdAt)), months: c.months, track: c.track, trackOffset: 0, strategy: c.strategy,
          baseline: a.comp, goal: c.goal, input: a.input, end: c.end,
        };
      } catch { /* 옛 엔진의 입력이면 몸 없이 간다 */ }
    }
    return { now: a || run ? now : null, plan: plan?.track.length ? plan : null, running: !!run, young };
  }, [now, analysis, project, chosen, age, uid, on, today]);
}
