/**
 * 내 운동 요일(2027-01-01) — 요일마다 개인운동 · PT · 쉬는 날. PT 는 appStore.ptWeek, 개인운동은 알림 설정의 요일별 시간(reminders.ts week)을 같이 쓴다.
 * 여기서 정한 수가 오늘 탭 '이번 주' 의 목표가 된다(루틴의 날 수 + PT).
 */
import { StyleSheet, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../src/components/Text';
import { Body, Card, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { PressableScale, Segmented } from '../../src/ui';
import { webSwitch } from '../../src/ui/webSwitch';
import { colors, themed, useThemeMode } from '../../src/theme';
import { useAppStore } from '../../src/stores/appStore';
import { canNudge, schedulePtAsk, setNudgePrefs, useNudgePrefs } from '../../src/services/reminders';
import { WEEK_HOUR_MAX, WEEK_HOUR_MIN, WEEK_LABEL, WEEK_ORDER, defaultWeek, hourLabel } from '../../src/utils/nudge';
import { PT_HOUR, fillWeek, isPt, normPtWeek, ptDays } from '../../src/utils/pt';
import { t } from '../../src/i18n';

type Kind = 'mine' | 'pt' | 'rest';
const KINDS: readonly { value: Kind; label: string }[] = [{ value: 'mine', label: '개인운동' }, { value: 'pt', label: 'PT' }, { value: 'rest', label: '쉬는 날' }];
const EMPTY: (number | null)[] = [null, null, null, null, null, null, null];

export default function WeekScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/home');
  const router = useRouter();
  const prefs = useNudgePrefs();
  const ptWeek = useAppStore((s) => s.ptWeek);
  const setPtWeek = useAppStore((s) => s.setPtWeek);
  const planDays = useAppStore((s) => s.plan?.days.length ?? s.profile?.days ?? 3);
  // 요일을 정한 적이 없으면 루틴의 날 수만큼 고르게 채워 보여 준다(바꾸기 전에는 저장하지 않는다). PT 날과 겹치면 PT 가 먼저
  const mine = prefs.week ? prefs.week.map((h, d) => (ptWeek?.[d] != null ? null : h)) : fillWeek(defaultWeek(planDays, prefs.hour), ptWeek, prefs.hour);
  const mineN = mine.filter((h) => h !== null).length;
  const ptN = ptDays(ptWeek);
  const kindOf = (d: number): Kind => (ptWeek?.[d] != null ? 'pt' : mine[d] !== null ? 'mine' : 'rest');

  const savePt = (next: (number | null)[], ask: boolean) => {
    const w = normPtWeek(next);
    setPtWeek(w);
    // 요일을 직접 골랐을 때만 알림 권한을 묻는다
    if (ask) void schedulePtAsk(w, useAppStore.getState().logs.slice(0, 20).filter(isPt).map((l) => l.date), true);
  };
  const setKind = (d: number, k: Kind) => {
    const was = kindOf(d);
    if (k === was) return;
    const hour = ptWeek?.[d] ?? mine[d] ?? prefs.hour;
    setNudgePrefs({ week: mine.map((h, i) => (i === d ? (k === 'mine' ? hour : null) : h)) });
    if (k === 'pt' || was === 'pt') savePt((ptWeek ?? EMPTY).map((h, i) => (i === d ? (k === 'pt' ? (was === 'mine' && prefs.week ? hour : PT_HOUR) : null) : h)), k === 'pt' && !ptN);
  };
  const setHour = (d: number, by: number) => {
    const clamp = (h: number) => Math.min(WEEK_HOUR_MAX, Math.max(WEEK_HOUR_MIN, h + by));
    if (kindOf(d) === 'pt') savePt((ptWeek ?? EMPTY).map((h, i) => (i === d && h !== null ? clamp(h) : h)), false);
    else setNudgePrefs({ week: mine.map((h, i) => (i === d && h !== null ? clamp(h) : h)) });
  };

  return (
    <Screen>
      <TopBar title="내 운동 요일" onBack={goBack} />
      <Body>
        <Text style={s.sum}>{ptN ? t('일주일 {n}번 · PT {a} · 개인 {b}', { n: ptN + mineN, a: ptN, b: mineN }) : t('일주일 {n}번', { n: mineN })}</Text>
        <Text style={s.sub}>PT 받는 날을 고르면 오늘 탭에서 운동한 부위만 눌러 기록하고, 이번 주 횟수에 같이 세요.</Text>
        <Card style={{ paddingVertical: 4 }}>
          {WEEK_ORDER.map((d, i) => {
            const k = kindOf(d);
            const h = k === 'pt' ? ptWeek?.[d] ?? null : mine[d];
            return (
              <View key={d} style={[s.row, i > 0 && s.line]}>
                <View style={s.top}>
                  <Text style={s.day}>{WEEK_LABEL[d]}</Text>
                  <View style={{ flex: 1 }}>
                    <Segmented<Kind> label={t('{WEEK_LABEL}요일 운동', { WEEK_LABEL: WEEK_LABEL[d] })} options={KINDS} value={k} onChange={(v) => setKind(d, v)} fit />
                  </View>
                </View>
                {h !== null ? (
                  <View style={s.hour}>
                    <PressableScale style={s.btn} disabled={h <= WEEK_HOUR_MIN} onPress={() => setHour(d, -1)} accessibilityRole="button"
                      accessibilityLabel={t('{WEEK_LABEL}요일 한 시간 앞으로', { WEEK_LABEL: WEEK_LABEL[d] })}>
                      <Text style={[s.btnTxt, h <= WEEK_HOUR_MIN && s.off]}>−</Text>
                    </PressableScale>
                    <Text style={s.hourTxt}>{hourLabel(h)}</Text>
                    <PressableScale style={s.btn} disabled={h >= WEEK_HOUR_MAX} onPress={() => setHour(d, 1)} accessibilityRole="button"
                      accessibilityLabel={t('{WEEK_LABEL}요일 한 시간 뒤로', { WEEK_LABEL: WEEK_LABEL[d] })}>
                      <Text style={[s.btnTxt, h >= WEEK_HOUR_MAX && s.off]}>+</Text>
                    </PressableScale>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
        {mineN !== planDays ? (
          <PressableScale style={s.hintRow} onPress={() => router.push('/routine')} accessibilityRole="button">
            <Text style={s.hint}>{t('지금 루틴은 {n}일짜리예요. 개인운동 날 수와 맞는 루틴 고르기 ›', { n: planDays })}</Text>
          </PressableScale>
        ) : null}
        {ptN && canNudge() ? (
          <Card style={s.ask}>
            <View style={{ flex: 1 }}>
              <Text style={s.askTitle}>PT 끝나면 물어보기</Text>
              <Text style={s.askSub}>PT 시작 1시간 뒤에 운동한 부위를 물어봐요. 이미 적었으면 부르지 않아요.</Text>
            </View>
            <Switch value={prefs.ptAsk} accessibilityLabel={t('PT 끝나면 물어보기')}
              onValueChange={(on) => { setNudgePrefs({ ptAsk: on }); if (on) savePt(ptWeek ?? EMPTY, true); }}
              trackColor={{ false: colors.panel3, true: colors.ink }} thumbColor={prefs.ptAsk ? colors.bg : '#FFFFFF'}
              {...webSwitch(colors.bg)} ios_backgroundColor={colors.panel3} />
          </Card>
        ) : null}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  sum: { fontSize: 19, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 6, marginBottom: 16 },
  row: { paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  day: { width: 26, fontSize: 15, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  hour: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { fontSize: 20, fontWeight: '600', color: colors.ink },
  off: { color: colors.panel3 },
  hourTxt: { minWidth: 84, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.ink },
  hintRow: { minHeight: 44, justifyContent: 'center', marginTop: 8 },
  hint: { fontSize: 12.5, lineHeight: 18, color: colors.mid },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  askTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  askSub: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 4 },
}));
