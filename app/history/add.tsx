/**
 * 지난 운동 적기 · 고치기(2027-01-02, 회원 의견 "안 되면 직접 옮겨 적겠다") — 앱을 켜지 않고 한 운동, 다른 앱에 적어 둔 운동을 그 날짜로 적는다.
 *   /history/add?d=YYYY-MM-DD   그날로 새로 적기
 *   /history/add?at=createdAt   직접 적었거나 가져온 기록 고치기 · 지우기
 */
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../src/components/Text';
import { Body, EmptyState, PrimaryBtn, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { DayForm } from '../../src/components/history/DayForm';
import { colors, themed, useThemeMode } from '../../src/theme';
import { haptic, PressableScale } from '../../src/ui';
import { useToday } from '../../src/hooks/useToday';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { editing as held } from '../../src/services/editLog';
import { addPast, logsBetween, removeLog, replaceLog } from '../../src/services/importLogs';
import { draftFromLog, draftTitle, logsOf, ready, type DayDraft } from '../../src/utils/importLog';
import { CARDIO_DAY_IDX } from '../../src/data/cardio';
import { callText } from '../../src/utils/callError';
import { showAlert } from '../../src/utils/alert';
import { t } from '../../src/i18n';

export default function AddPastScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/history');
  const insets = useSafeAreaInsets();
  const today = useToday();
  const { d, at } = useLocalSearchParams<{ d?: string; at?: string }>();
  const uid = useAuthStore((x) => x.user?.uid);
  const logs = useAppStore((x) => x.logs);
  // 기기에는 최근 60건만 있다 — 그 앞의 기록은 내 기록 화면이 건네준 것을 쓴다
  const [old] = useState(() => (at ? logs.find((x) => x.createdAt === at) ?? held(at) : null));
  const [day, setDay] = useState<DayDraft>(() => (old ? draftFromLog(old) : { date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : null, title: '', min: null, exs: [] }));
  const [first] = useState(() => JSON.stringify(day));
  const [busy, setBusy] = useState(false);
  const work = useMemo(() => new Set(logs.map((x) => x.date)), [logs]);
  const leave = useLeaveGuard(JSON.stringify(day) !== first, { title: '저장하지 않고 나갈까요?', message: '나가면 여기에 적은 내용이 사라져요.', stay: '계속 적기' });

  if (!uid || (at && !old)) {
    return <Screen><TopBar title="지난 운동 적기" onBack={back} /><Body><EmptyState text={uid ? '지운 기록이에요.' : '로그인하면 기록을 남길 수 있어요.'} cta="돌아가기" onCta={back} /></Body></Screen>;
  }

  async function save() {
    if (!uid || busy || !day.date) return;
    setBusy(true);
    try {
      // 같은 시각에 놓인 기록을 덮지 않게 — 기기에 없는 날이면 서버에서 한 번 본다
      const near = day.date < (logs[logs.length - 1]?.date ?? '') ? await logsBetween(uid, day.date, day.date).catch(() => []) : [];
      const used = new Set([...logs, ...near].map((x) => x.createdAt).filter((x) => x !== old?.createdAt));
      if (old) {
        // 고치는 것은 그 기록 하나다 — 근력에는 종목만, 유산소에는 이름 · 시간만 바꿀 수 있게 해 두었다(DayForm add)
        const [next] = logsOf(day, { uid, src: old.src ?? 'manual', ...(old.imp ? { imp: old.imp } : {}), used });
        // 날짜를 안 바꿨으면 자리도 그대로
        await replaceLog(uid, old, day.date === old.date ? { ...next, createdAt: old.createdAt } : next);
      } else for (const x of logsOf(day, { uid, src: 'manual', used })) await addPast(uid, x);
      haptic.success();
      leave();
      router.dismissTo(`/history?d=${day.date}` as never);
    } catch (e) {
      showAlert('저장하지 못했어요', t(callText(e, '인터넷 연결을 확인한 뒤 다시 시도해 주세요.')));
    } finally { setBusy(false); }
  }
  function askDelete() {
    if (!old || !uid) return;
    showAlert('이 기록을 지울까요?', '지우면 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => {
        setBusy(true);
        removeLog(uid, old).then(() => { leave(); router.dismissTo(`/history?d=${old.date}` as never); })
          .catch(() => showAlert('지우지 못했어요', '인터넷 연결을 확인한 뒤 다시 시도해 주세요.')).finally(() => setBusy(false));
      } },
    ]);
  }

  return (
    <Screen>
      <TopBar title={old ? '운동 기록 고치기' : '지난 운동 적기'} onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          <DayForm value={day} onChange={setDay} today={today} work={work} place={draftTitle({ ...day, title: '' })} add={!old ? 'both' : old.dayIdx === CARDIO_DAY_IDX ? 'none' : 'lift'} />
          {old ? <PressableScale style={s.del} onPress={askDelete} disabled={busy} accessibilityRole="button"><Text style={s.delTxt}>이 기록 지우기</Text></PressableScale> : null}
        </Body>
        <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>
          <PrimaryBtn label={old ? '고친 대로 저장' : '저장하기'} onPress={() => { void save(); }} disabled={!ready(day, today)} loading={busy} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  foot: { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
  del: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  delTxt: { fontSize: 13.5, fontWeight: '600', color: colors.mid },
}));
