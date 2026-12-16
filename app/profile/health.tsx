/**
 * 건강 앱 연동 — 설정 › 연결 › Apple 건강 / Health Connect (1.1.2 = nativeRev 4 빌드부터, 앱 전용).
 * 워치 · 체중계 기록을 받아오고(체중 · 오늘 걸음 · 활동 칼로리 · 운동 중 심박), 끝낸 운동을 보낸다.
 * 동작은 src/services/health — 이 화면은 켜고 끄기 · 지금 가져오기 · 권한 바꾸는 곳 안내만.
 */
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, haptic } from '../../src/ui';
import { webSwitch } from '../../src/ui/webSwitch';
import { Screen, TopBar, Body, PrimaryBtn, GhostBtn, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import {
  connectHealth, disconnectHealth, healthAvailable, healthKind, healthDays, healthToday, openHealthSettings, setHealthOpt,
  syncHealthWeights, useHealthStore, type HealthAvail, type HealthDays, type HealthToday,
} from '../../src/services/health';
import { fmtNum, plural, t } from '../../src/i18n';

const HC_STORE = 'market://details?id=com.google.android.apps.healthdata';

export default function HealthScreen() {
  useThemeMode();
  const goBack = useSafeBack('/profile/settings');
  const uid = useAuthStore((st) => st.user?.uid ?? null);
  const st = useHealthStore();
  const on = !!uid && st.on && st.uid === uid;
  const apple = healthKind === 'apple';
  const name = apple ? 'Apple 건강' : 'Health Connect'; // i18n-skip
  const [avail, setAvail] = useState<HealthAvail | null>(null);
  const [today, setToday] = useState<HealthToday | null>(null);
  const [days, setDays] = useState<HealthDays | null>(null);
  const [busy, setBusy] = useState<'connect' | 'pull' | null>(null);

  useEffect(() => {
    healthAvailable().then(setAvail).catch(() => setAvail('no'));
  }, []);
  useEffect(() => {
    if (!on) {
      setDays(null);
      return setToday(null);
    }
    let alive = true;
    healthToday(uid).then((v) => alive && setToday(v));
    healthDays(uid).then((v) => alive && setDays(v));
    return () => { alive = false; };
  }, [on, uid]);

  async function connect() {
    if (!uid || busy) return;
    setBusy('connect');
    try {
      const r = await connectHealth(uid);
      if (r === 'ok') {
        haptic.success();
        healthToday(uid).then(setToday);
        healthDays(uid).then(setDays);
      } else if (r === 'install' || r === 'update') {
        setAvail(r);
      } else if (r === 'denied') {
        showAlert('허용한 항목이 없어요', apple
          ? '아이폰 설정 › 건강 › 데이터 접근 및 기기에서 이 앱을 골라 허용해 주세요.'
          : 'Health Connect 에서 이 앱의 권한을 켜 주세요.');
      } else {
        showAlert('이 기기에서는 쓸 수 없어요', apple ? '건강 앱을 쓸 수 없는 기기예요(예: iPad).' : 'Health Connect 를 쓸 수 없는 기기예요.');
      }
    } catch {
      showAlert('연결하지 못했어요', '잠시 후 다시 해 주세요.');
    } finally {
      setBusy(null);
    }
  }

  async function pull() {
    if (!uid || busy) return;
    setBusy('pull');
    try {
      const n = await syncHealthWeights(uid);
      showAlert(n ? '체중을 가져왔어요' : '새 체중 기록이 없어요',
        n ? plural('{n}일치 체중을 기록에 넣었어요.', "Added {n} day's weight.", "Added {n} days' weights.", n) : t('{name}에 지난번 이후 잰 체중이 없어요.', { name }));
    } catch {
      showAlert('가져오지 못했어요', '연결을 확인하고 다시 해 주세요.');
    } finally {
      setBusy(null);
    }
  }

  function permissions() {
    if (openHealthSettings()) return;
    showAlert('권한 바꾸기', '아이폰 설정 › 건강 › 데이터 접근 및 기기 › 이 앱에서 항목별로 켜고 끕니다.');
  }

  function disconnect() {
    showAlert('연결 끊기', t('이 앱이 {name}에서 더 읽거나 쓰지 않아요. 이미 가져온 체중 기록은 남습니다.', { name }), [
      { text: '취소', style: 'cancel' },
      { text: '끊기', style: 'destructive', onPress: () => { disconnectHealth(); haptic.tap(); } },
    ]);
  }

  const sw = (value: boolean, onChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={onChange}
      trackColor={{ false: colors.panel3, true: colors.ink }} thumbColor={value ? colors.bg : '#FFFFFF'}
      {...webSwitch(colors.bg)} ios_backgroundColor={colors.panel3} accessibilityLabel={label} />
  );

  return (
    <Screen>
      <TopBar title={name} onBack={goBack} meta={on ? t('연결됨') : undefined} />
      <Body>
        <Text style={s.lead}>
          {apple
            ? 'Apple Watch · 체중계 · 다른 운동 앱이 건강 앱에 남긴 기록을 받아오고, 여기서 끝낸 운동을 건강 앱에 남깁니다.'
            : '갤럭시 워치 · 체중계 · 다른 운동 앱이 Health Connect 에 남긴 기록을 받아오고, 여기서 끝낸 운동을 Health Connect 에 남깁니다.'}
        </Text>

        <View style={s.card}>
          <Text style={s.cardTitle}>받아오는 것</Text>
          <Line title="체중" sub="하루에 한 번 — 그날 마지막으로 잰 값을 체중 기록에 넣어요. 처음 연결하면 지난 30일치." />
          <Line title="오늘 걸음 · 활동 칼로리" sub="이 화면에 보여 주기만 해요. 저장하지 않아요." />
          <Line title="운동 중 심박" sub="워치를 차고 운동하면 완료 화면에 평균 · 최고 심박이 나와요." />
          <Text style={[s.cardTitle, s.gapTop]}>보내는 것</Text>
          <Line title="끝낸 운동" sub="근력 · 유산소 한 번(시작 · 끝 시각과 종류). 워치의 활동 기록에 같이 잡혀요." />
        </View>

        {!on ? (
          <>
            {avail === 'install' || avail === 'update' ? (
              <>
                <Text style={s.warn}>{avail === 'install' ? 'Health Connect 앱이 필요해요.' : 'Health Connect 를 업데이트해 주세요.'}</Text>
                <PrimaryBtn label={avail === 'install' ? 'Health Connect 설치' : 'Health Connect 업데이트'}
                  onPress={() => Linking.openURL(HC_STORE).catch(() => {})} />
                <GhostBtn label="설치했어요 · 다시 확인" style={s.gapTop}
                  onPress={() => healthAvailable().then(setAvail).catch(() => {})} />
              </>
            ) : avail === 'no' ? (
              <Text style={s.warn}>{apple ? '이 기기에서는 건강 앱을 쓸 수 없어요.' : '이 기기에서는 Health Connect 를 쓸 수 없어요.'}</Text>
            ) : (
              <PrimaryBtn label={t('{name} 연결하기', { name })} loading={busy === 'connect'} disabled={!avail || !uid} onPress={connect} />
            )}
          </>
        ) : (
          <>
            {today ? (
              <View style={s.today}>
                <Stat label="오늘 걸음" value={today.steps != null ? fmtNum(today.steps) : '—'} />
                <View style={s.vr} />
                <Stat label="활동 칼로리" value={today.activeKcal != null ? fmtNum(today.activeKcal) : '—'} unit="kcal" />
              </View>
            ) : null}
            {/* 최근 30일 · 어젯밤 — 화면에만(저장 · AI 전송 안 함) */}
            {days ? (
              <View style={s.today}>
                <Stat label="30일 하루 평균 걸음" value={days.stepsAvg != null ? fmtNum(days.stepsAvg) : '—'} />
                <View style={s.vr} />
                <Stat label="어젯밤 잠" value={days.sleepMin != null ? t('{h}시간 {m}분', { h: Math.floor(days.sleepMin / 60), m: days.sleepMin % 60 }) : '—'} />
              </View>
            ) : null}

            <View style={s.card}>
              <View style={[s.row, s.rowFirst]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>체중 가져오기</Text>
                  <Text style={s.rowSub}>앱을 열 때마다 새로 잰 체중을 받아와요.</Text>
                </View>
                {sw(st.weights, (v) => setHealthOpt('weights', v), t('체중 가져오기'))}
              </View>
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>운동 기록 보내기</Text>
                  <Text style={s.rowSub}>운동을 끝내면 바로 남겨요.</Text>
                </View>
                {sw(st.workouts, (v) => setHealthOpt('workouts', v), t('운동 기록 보내기'))}
              </View>
            </View>

            <GhostBtn label="지금 체중 가져오기" loading={busy === 'pull'} disabled={!st.weights} onPress={pull} />
            <PressableScale style={s.link} onPress={permissions} accessibilityRole="button">
              <Text style={s.linkTxt}>권한 바꾸기</Text>
            </PressableScale>
            <PressableScale style={s.link} onPress={disconnect} accessibilityRole="button">
              <Text style={[s.linkTxt, s.danger]}>연결 끊기</Text>
            </PressableScale>
          </>
        )}

        <Text style={s.note}>
          {t('{name}의 기록은 이 기기에서 읽어요. 체중만 내 계정의 체중 기록으로 저장하고, 광고에 쓰거나 AI 코치에 보내지 않습니다.', { name })}
        </Text>
      </Body>
    </Screen>
  );
}

function Line({ title, sub }: { title: string; sub: string }) {
  useThemeMode();
  return (
    <View style={s.line}>
      <Text style={s.lineTitle}>{title}</Text>
      <Text style={s.lineSub}>{sub}</Text>
    </View>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  useThemeMode();
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statVal}>{value}{unit ? <Text style={s.statUnit}> {unit}</Text> : null}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 13.5, color: colors.mid, lineHeight: 21, marginTop: 4, marginBottom: 16 },
  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: colors.line, marginBottom: 14,
  },
  cardTitle: { fontSize: 11, fontWeight: '800', color: colors.muted, letterSpacing: 1, marginBottom: 4 },
  gapTop: { marginTop: 12 },
  line: { paddingVertical: 8 },
  lineTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  lineSub: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 2 },
  warn: { fontSize: 13, color: colors.ink, marginBottom: 12, lineHeight: 19 },
  today: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.panel, borderRadius: 22,
    borderWidth: 1, borderColor: colors.line, paddingVertical: 16, marginBottom: 14,
  },
  stat: { flex: 1, alignItems: 'center' },
  statLabel: { fontSize: 11.5, color: colors.muted, marginBottom: 4 },
  statVal: { fontSize: 28, color: colors.ink, fontWeight: '700' },
  statUnit: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  vr: { width: 1, alignSelf: 'stretch', backgroundColor: colors.line },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderTopWidth: 1, borderTopColor: colors.line, marginTop: 14, paddingTop: 14,
  },
  rowFirst: { borderTopWidth: 0, marginTop: 0, paddingTop: 0 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  rowSub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 2 },
  link: { paddingVertical: 14, alignItems: 'center' },
  linkTxt: { fontSize: 13.5, color: colors.mid, fontWeight: '600' },
  danger: { color: colors.wrong },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 18 },
}));
