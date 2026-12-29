/** 열두 칸을 지금 기록에서 센다. 화면과 적어 두기(YearOpen)가 같은 값을 본다. 규칙은 utils/yearMonths.ts */
import { useMemo } from 'react';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { useToday } from '../../hooks/useToday';
import { LOGS_KEEP } from '../../services/session';
import { localDate } from '../../services/workoutService';
import { useYear } from '../../services/year';
import { yearMonths, type YearMonths } from '../../utils/yearMonths';

export function useMonths(uid: string | undefined): YearMonths {
  const createdAt = useAuthStore((s) => s.user?.createdAt);
  const logs = useAppStore((s) => s.logs);
  // 오늘 탭의 '이번 주 n / m' 과 같은 셈 : 루틴의 날 수
  const days = useAppStore((s) => s.plan?.days.length ?? s.profile?.days ?? 3);
  const saved = useYear(uid)?.months;
  const known = useAppStore((s) => s.syncMarks.logsFullAt > 0);
  const today = useToday();
  return useMemo(() => (uid ? yearMonths({ today, joined: localDate(new Date(createdAt ?? 0)), days, logs, uid, keep: LOGS_KEEP, saved: saved ?? {}, known }) : {}),
    [uid, today, createdAt, days, logs, saved, known]);
}
