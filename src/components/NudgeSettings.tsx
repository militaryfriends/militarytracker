/**
 * 운동 시간 · 결석 알림 설정 — 내 몸 › 설정. 운동하기로 한 시간(매일 같은 시간 또는 요일별)과
 * 결석 알림 세기(끔 · 순한맛 · 매운맛)를 고르고, 어떤 말이 오는지 미리 본다.
 * 문구 · 단계는 utils/nudge.ts, 예약은 services/reminders.ts. 알림은 앱(iOS · Android)에서만 울린다.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, Segmented } from '../ui';
import { askExactAlarm, canNudge, exactAlarmState, notifPermission, nudgePreview, previewNotice, scheduleCheckinNotices, scheduleSubNotices, scheduleWorkoutTimes, setNudgePrefs, useNudgePrefs, type ExactAlarm } from '../services/reminders';
import { checkinDueIn } from './body/progress';
import { RestSetting } from './RestSetting';
import { useAppStore } from '../stores/appStore';
import { useEntitlement } from '../hooks/useEntitlement';
import { webSwitch } from '../ui/webSwitch';
import {
  NUDGE_HOURS, NUDGE_HOUR_LABEL, NUDGE_LEVEL_LABEL, WEEK_HOUR_MAX, WEEK_HOUR_MIN, WEEK_LABEL, WEEK_ORDER,
  defaultWeek, hourLabel, weekSummary, type NudgeHour, type NudgeLevel,
} from '../utils/nudge';
import { t } from '../i18n';

const LEVELS: readonly { value: NudgeLevel; label: string }[] = (['off', 'mild', 'hot'] as const)
  .map((v) => ({ value: v, label: NUDGE_LEVEL_LABEL[v] }));
const HOURS: readonly { value: string; label: string }[] = NUDGE_HOURS
  .map((h) => ({ value: String(h), label: NUDGE_HOUR_LABEL[h] }));
type TimeMode = 'same' | 'week';
const MODES: readonly { value: TimeMode; label: string }[] = [
  { value: 'same', label: '매일 같은 시간' }, { value: 'week', label: '요일별로' },
];

export function NudgeSettings() {
  useThemeMode();
  const router = useRouter();
  const prefs = useNudgePrefs();
  const ptOn = useAppStore((st) => !!st.ptWeek);
  const [open, setOpen] = useState(false);
  // 실제로 나갈 말과 같은 길로 고른다 — 아픈 곳을 켜 두었거나 집에서 운동하면 그에 맞게(12/26)
  const hurt = useAppStore((st) => st.care.pain.length > 0);
  const home = useAppStore((st) => st.profile?.env === 'home');
  const plan = open ? nudgePreview(prefs.level, hurt, home) : [];
  const { sub, pro } = useEntitlement();
  const project = useAppStore((st) => st.project);
  const checkins = useAppStore((st) => st.checkins);
  const daysPerWeek = useAppStore((st) => st.profile?.days ?? 3);
  const lastDay = useAppStore((st) => (st.logs[0] ? `${st.logs[0].date}T12:00:00` : null));
  const week = prefs.week;
  const setMode = (m: TimeMode) => {
    if (m === 'week') setNudgePrefs({ week: week ?? defaultWeek(daysPerWeek, prefs.hour) });
    else setNudgePrefs({ week: null });
  };
  // 요일 한 칸 바꾸기 — hour null = 쉬는 날
  const setDay = (d: number, hour: number | null) => {
    if (!week) return;
    setNudgePrefs({ week: week.map((h, i) => (i === d ? hour : h)) });
  };
  // 폰 알림 권한 — 꺼져 있으면 맨 위에 안내 + 폰 설정 열기(앱에서 다시 켤 수 없을 때가 많다)
  const [perm, setPerm] = useState<'granted' | 'denied' | 'unsupported'>('unsupported');
  // 안드로이드 — 휴식 알림이 늦을 수 있는 폰이면 켜는 길을 보인다(reminders.ts '제시간에')
  const [exact, setExact] = useState<ExactAlarm>('na');
  const refreshPerm = useCallback(() => { void notifPermission().then(setPerm); void exactAlarmState().then(setExact); }, []);
  useEffect(() => {
    refreshPerm();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refreshPerm(); });
    return () => sub.remove();
  }, [refreshPerm]);
  const toggleRemind = (on: boolean) => {
    setNudgePrefs({ remind: on });
    // 직접 켰을 때만 알림 권한을 묻는다
    if (on) void scheduleWorkoutTimes(lastDay, undefined, true).then(refreshPerm);
  };
  // 알림 미리 보기 — 5초 뒤 한 번
  const [preview, setPreview] = useState<'idle' | 'ok' | 'denied'>('idle');
  const tryPreview = async () => {
    const r = await previewNotice();
    setPreview(r === 'ok' ? 'ok' : r === 'denied' ? 'denied' : 'idle');
    refreshPerm();
  };
  const toggleSub = (on: boolean) => {
    setNudgePrefs({ sub: on });
    // 직접 켰을 때만 알림 권한을 묻는다
    if (on) void scheduleSubNotices(sub, true).then(refreshPerm);
  };
  const toggleCheckin = (on: boolean) => {
    setNudgePrefs({ checkin: on });
    if (on) void scheduleCheckinNotices(checkinDueIn(project, checkins, pro), true).then(refreshPerm);
  };

  return (
    <View style={s.card}>
      {perm === 'denied' && (
        <View style={s.permBox}>
          <Text style={s.permTitle}>폰에서 알림이 꺼져 있어요</Text>
          <Text style={s.subHint}>여기서 켜도 알림이 오지 않아요. 폰 설정에서 밀리터리트래커 알림을 허용해 주세요.</Text>
          <PressableScale onPress={() => void Linking.openSettings()} style={s.permBtn}
            accessibilityRole="button" accessibilityLabel={t('폰 알림 설정 열기')}>
            <Text style={s.permBtnTxt}>알림 설정 열기</Text>
          </PressableScale>
        </View>
      )}
      {perm === 'granted' && (exact === 'ask' || exact === 'battery') && (
        <View style={s.permBox}>
          <Text style={s.permTitle}>휴식 알림이 늦게 올 수 있어요</Text>
          <Text style={s.subHint}>
            {t(exact === 'ask' ? "폰 설정에서 '알람 및 리마인더'를 켜면 제시간에 울려요." : "폰 설정에서 '배터리'를 누르고 '제한 없음'을 고르면 제시간에 울려요.")}
          </Text>
          <PressableScale onPress={() => void askExactAlarm().then(refreshPerm)} style={s.permBtn} accessibilityRole="button">
            <Text style={s.permBtnTxt}>켜러 가기</Text>
          </PressableScale>
        </View>
      )}
      <Text style={s.title}>운동하기로 한 시간</Text>
      <Text style={s.sub}>
        {week ? weekSummary(week) : t('매일 {NUDGE_HOUR_LABEL}', { NUDGE_HOUR_LABEL: NUDGE_HOUR_LABEL[prefs.hour] })}
      </Text>
      <Segmented<TimeMode> label="운동 시간 정하는 방식" options={MODES} value={week ? 'week' : 'same'} onChange={setMode} />
      {week ? (
        <>
          <View style={s.week}>
            {WEEK_ORDER.map((d) => {
              const h = week[d];
              const on = h !== null;
              return (
                <View key={d} style={s.wRow}>
                  <PressableScale style={[s.wDay, on && s.wDayOn]} onPress={() => setDay(d, on ? null : prefs.hour)}
                    accessibilityRole="switch" accessibilityState={{ checked: on }}
                    accessibilityLabel={t('{WEEK_LABEL}요일 운동', { WEEK_LABEL: WEEK_LABEL[d] })}>
                    <Text style={[s.wDayTxt, on && s.wDayTxtOn]}>{WEEK_LABEL[d]}</Text>
                  </PressableScale>
                  {on ? (
                    <View style={s.wStep}>
                      <PressableScale style={s.wBtn} disabled={h <= WEEK_HOUR_MIN} onPress={() => setDay(d, h - 1)}
                        accessibilityRole="button" accessibilityLabel={t('{WEEK_LABEL}요일 한 시간 앞으로', { WEEK_LABEL: WEEK_LABEL[d] })}>
                        <Text style={[s.wBtnTxt, h <= WEEK_HOUR_MIN && s.wOff]}>−</Text>
                      </PressableScale>
                      <Text style={s.wHour}>{hourLabel(h)}</Text>
                      <PressableScale style={s.wBtn} disabled={h >= WEEK_HOUR_MAX} onPress={() => setDay(d, h + 1)}
                        accessibilityRole="button" accessibilityLabel={t('{WEEK_LABEL}요일 한 시간 뒤로', { WEEK_LABEL: WEEK_LABEL[d] })}>
                        <Text style={[s.wBtnTxt, h >= WEEK_HOUR_MAX && s.wOff]}>+</Text>
                      </PressableScale>
                    </View>
                  ) : (
                    <Text style={s.wRest}>쉬는 날</Text>
                  )}
                </View>
              );
            })}
          </View>
          <View style={s.remindRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.remindTitle}>운동 시간 알림</Text>
              <Text style={s.subHint}>정해 둔 요일과 시간에 알려 드려요. 그날 이미 운동했으면 부르지 않아요.</Text>
            </View>
            <Switch value={prefs.remind} onValueChange={toggleRemind} accessibilityLabel={t('운동 시간 알림')}
              trackColor={{ false: colors.panel3, true: colors.ink }}
              thumbColor={prefs.remind ? colors.bg : '#FFFFFF'}
              {...webSwitch(colors.bg)}
              ios_backgroundColor={colors.panel3} />
          </View>
        </>
      ) : (
        <View style={{ marginTop: 10 }}>
          <Segmented<string> label="운동하기로 한 시간" options={HOURS} value={String(prefs.hour)}
            onChange={(h) => setNudgePrefs({ hour: Number(h) as NudgeHour })} />
        </View>
      )}

      {/* PT 받는 날까지 한 화면에서(1/1) */}
      <PressableScale style={s.more} onPress={() => router.push('/profile/week' as never)} accessibilityRole="button">
        <Text style={s.moreTxt}>{ptOn ? '운동 요일 바꾸기 ›' : '운동 요일 · PT 정하기 ›'}</Text>
      </PressableScale>

      <View style={s.section}>
        <Text style={s.title}>결석 알림</Text>
        <Text style={s.sub}>3일 넘게 쉬면 정해 둔 시간에 불러요.</Text>
      </View>
      <Segmented<NudgeLevel> label="알림 세기" options={LEVELS} value={prefs.level}
        onChange={(level) => setNudgePrefs({ level })} />

      {prefs.level !== 'off' ? (
        <>
          <PressableScale style={s.more} onPress={() => setOpen((v) => !v)} accessibilityRole="button"
            accessibilityState={{ expanded: open }}>
            <Text style={s.moreTxt}>{open ? '미리 보기 접기' : '어떤 알림이 오는지 미리 보기 ›'}</Text>
          </PressableScale>
          {open ? (
            <View style={s.list}>
              {plan.map((n) => (
                <View key={n.days} style={s.row}>
                  <Text style={s.day}>{t('{days}일째', { days: n.days })}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{n.title}</Text>
                    <Text style={s.rowBody}>{n.body}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={s.hint}>꺼 두면 쉬어도 부르지 않아요.</Text>
      )}
      <RestSetting />
      <View style={s.subRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>구독 알림</Text>
          <Text style={s.subHint}>무료 체험이나 구독이 끝나기 전에 알려 드려요.</Text>
        </View>
        <Switch value={prefs.sub} onValueChange={toggleSub} accessibilityLabel={t('구독 알림')}
          trackColor={{ false: colors.panel3, true: colors.ink }}
          thumbColor={prefs.sub ? colors.bg : '#FFFFFF'}
          {...webSwitch(colors.bg)}
          ios_backgroundColor={colors.panel3} />
      </View>
      {/* 4주 체크인 날 알림(12/24) — 체크인 날을 놓치면 계획 판정이 밀린다. 규칙은 utils/checkinNotice.ts */}
      <View style={s.subRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>체크인 알림</Text>
          <Text style={s.subHint}>4주마다 체크인 날에 알려 드려요.</Text>
        </View>
        <Switch value={prefs.checkin} onValueChange={toggleCheckin} accessibilityLabel={t('체크인 알림')}
          trackColor={{ false: colors.panel3, true: colors.ink }}
          thumbColor={prefs.checkin ? colors.bg : '#FFFFFF'}
          {...webSwitch(colors.bg)}
          ios_backgroundColor={colors.panel3} />
      </View>
      {/* 알림이 오는지 바로 보는 길(12/3 대표) — 어느 알림을 켰든 한 곳. 결석 문구 목록 안에 두면 다른 문구가 와서 헷갈렸다(12/25 검수) */}
      {canNudge() ? (
        <View style={s.section}>
          <PressableScale onPress={() => void tryPreview()} style={s.tryBtn} accessibilityRole="button">
            <Text style={s.moreTxt}>알림이 잘 오는지 5초 뒤에 받아 보기 ›</Text>
          </PressableScale>
          {preview !== 'idle' ? (
            <Text style={s.subHint}>
              {preview === 'ok' ? '5초 뒤에 알림이 와요. 홈 화면으로 나가서 기다려 보세요.'
                : '알림이 꺼져 있어요. 폰 설정 › 알림에서 밀리터리트래커를 켜 주세요.'}
            </Text>
          ) : null}
        </View>
      ) : <Text style={s.hint}>알림은 앱에서만 울려요. 여기서는 설정과 미리 보기만 됩니다.</Text>}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    backgroundColor: colors.panel, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.line,
  },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 4, marginBottom: 12 },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  hint: { fontSize: 11.5, color: colors.muted, marginTop: 10, lineHeight: 17 },
  subRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  subHint: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 4 },
  section: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  week: { marginTop: 10 },
  wRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 12 },
  wDay: {
    width: 44, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
  },
  wDayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  wDayTxt: { fontSize: 14, fontWeight: '700', color: colors.muted },
  wDayTxtOn: { color: colors.bg },
  wStep: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  wBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  wBtnTxt: { fontSize: 20, fontWeight: '600', color: colors.ink },
  wOff: { color: colors.panel3 },
  wHour: { minWidth: 84, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.ink },
  wRest: { flex: 1, textAlign: 'right', fontSize: 13, color: colors.muted, paddingRight: 12 },
  remindRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
  remindTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  permBox: { padding: 14, borderRadius: 14, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line, marginBottom: 16 },
  permTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  permBtn: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 12, marginTop: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  permBtnTxt: { fontSize: 13, fontWeight: '800', color: colors.bg },
  tryBtn: { minHeight: 44, justifyContent: 'center' },
  more: { minHeight: 44, justifyContent: 'center', marginTop: 6 },
  moreTxt: { fontSize: 12.5, color: colors.mid, fontWeight: '700' },
  list: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 2 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  day: { width: 44, fontSize: 12, fontWeight: '800', color: colors.mid, marginTop: 1 },
  rowTitle: { fontSize: 13.5, fontWeight: '800', color: colors.ink },
  rowBody: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 3 },
}));
