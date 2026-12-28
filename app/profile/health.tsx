/**
 * 건강 앱 연동 — 설정 › 연결 › Apple 건강 / Health Connect (1.1.2 = nativeRev 4 빌드부터, 앱 전용).
 * 워치 · 체중계 기록을 받아오고(체중 · 오늘 걸음 · 활동 칼로리 · 운동 중 심박), 끝낸 운동을 보낸다.
 * 동작은 src/services/health — 이 화면은 켜고 끄기 · 지금 가져오기 · 권한 바꾸는 곳 안내만.
 * 순서: 연결 그림 → 오늘 → 워치 운동 → 설정(12/25). 그림 · 숫자 · 목록은 src/components/health.
 */
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, haptic } from '../../src/ui';
import { webSwitch } from '../../src/ui/webSwitch';
import { Screen, TopBar, Body, PrimaryBtn, GhostBtn, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import {
  canReadWorkouts, connectHealth, disconnectHealth, healthAvailable, healthHeart, healthKind, healthDays, healthToday, healthWorkouts,
  openHealthSettings, setHealthOpt, syncHealthWeights, useHealthStore, type ExternalWorkout, type HealthAvail, type HealthDays, type HealthToday,
} from '../../src/services/health';
import { plural, t } from '../../src/i18n';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { LinkHero } from '../../src/components/health/LinkHero';
import { Rise } from '../../src/components/health/Rise';
import { TodayStats } from '../../src/components/health/TodayStats';
import { WatchSection } from '../../src/components/health/WatchSection';
import { WATCH_MAX } from '../../src/utils/watchWorkouts';

const HC_STORE = 'market://details?id=com.google.android.apps.healthdata';

export default function HealthScreen() {
  useThemeMode();
  const goBack = useSafeBack('/profile/settings');
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid ?? null);
  const st = useHealthStore();
  // 연동은 프리미엄부터(12/25) — 무료면 잠긴 화면, 구독이 끝난 사람은 연결 설정은 남고 읽기만 멈춘다
  const allowed = useEntitlement().can('health_sync');
  const on = allowed && !!uid && st.on && st.uid === uid;
  const apple = healthKind === 'apple';
  // 영어 · 일본어 · 중국어 화면에 'Apple 건강'이 한글로 남았다(12/25 미리보기)
  const name = apple ? t('Apple 건강') : 'Health Connect';
  const [avail, setAvail] = useState<HealthAvail | null>(null);
  // undefined = 아직 읽는 중, null = 읽힌 값 없음
  const [today, setToday] = useState<HealthToday | null | undefined>(undefined);
  const [days, setDays] = useState<HealthDays | null>(null);
  const [busy, setBusy] = useState<'connect' | 'pull' | null>(null);
  // null = 아직 읽는 중(빈 안내를 먼저 번쩍이지 않게)
  const [watch, setWatch] = useState<ExternalWorkout[] | null>(null);
  const [hearts, setHearts] = useState<Record<string, number>>({});
  const watchSeq = useRef(0);

  const loadWatch = useCallback(async (): Promise<number> => {
    const seq = ++watchSeq.current;
    const rows = await healthWorkouts(uid);
    if (seq !== watchSeq.current) return rows.length; // 더 늦게 부른 것이 있으면 그쪽을 따른다
    setWatch(rows);
    // 심박은 목록에 보이는 것만 읽는다(그 뒤 것은 7일 합계용)
    const shown = rows.slice(0, WATCH_MAX);
    const avg = await Promise.all(shown.map((w) => healthHeart(uid, new Date(w.start), new Date(w.end))));
    const next: Record<string, number> = {};
    avg.forEach((h, i) => { if (h) next[shown[i].id] = h.avg; });
    if (seq === watchSeq.current) setHearts(next);
    return rows.length;
  }, [uid]);

  useEffect(() => {
    healthAvailable().then(setAvail).catch(() => setAvail('no'));
  }, []);
  useEffect(() => {
    if (!on) {
      setDays(null);
      return setToday(undefined);
    }
    let alive = true;
    healthToday(uid).then((v) => alive && setToday(v));
    healthDays(uid).then((v) => alive && setDays(v));
    return () => { alive = false; };
  }, [on, uid]);
  // 워치 운동 — 화면을 열 때와 앱으로 돌아올 때
  useEffect(() => {
    if (!on || !canReadWorkouts()) return setWatch(null);
    void loadWatch();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void loadWatch(); });
    return () => {
      sub.remove();
      watchSeq.current++;
    };
  }, [on, loadWatch]);

  async function connect(): Promise<boolean> {
    if (!uid || busy) return false;
    setBusy('connect');
    try {
      const r = await connectHealth(uid);
      if (r === 'ok') {
        haptic.success();
        healthToday(uid).then(setToday);
        healthDays(uid).then(setDays);
        return true;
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
    return false;
  }

  /** 이미 연결한 사람은 운동 읽기 권한이 없다 — 다시 연결하면 늘어난 권한만 묻는 창이 뜬다 */
  async function importWatch() {
    if (!(await connect())) return;
    if (!(await loadWatch())) showAlert('가져올 운동이 없어요', '최근 14일 운동이 없거나, 운동 읽기 권한이 꺼져 있어요.');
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

  // 운동 읽기가 없는 옛 빌드에서는 러닝 · 걷기를 가져온다고 말하지 않는다
  const reads = canReadWorkouts();
  const hero = (
    <LinkHero
      state={busy === 'connect' ? 'linking' : on ? 'on' : 'off'}
      connected={on}
      title={on ? t('{name} 연결됨', { name }) : '워치가 잰 것까지 한곳에'}
      sub={on ? undefined : reads
        ? t('러닝 · 걷기 · 체중 · 심박을 {name}에서 가져와요', { name })
        : t('체중 · 걸음 · 심박을 {name}에서 가져와요', { name })}
    />
  );

  return (
    <Screen>
      <TopBar title={name} onBack={goBack} />
      <Body style={s.body}>
        <Rise order={0}>{hero}</Rise>

        {!allowed ? (
          <Rise key="locked" order={1}>
            <View style={s.gains}>
              {reads ? <Gain icon="walk-outline" text="워치로 한 러닝 · 걷기 · 자전거 기록" /> : null}
              <Gain icon="scale-outline" text="체중계로 잰 체중이 하루 한 번" />
              <Gain icon="heart-outline" text="운동을 끝내면 평균 · 최고 심박" />
            </View>
            <PrimaryBtn label="PREMIUM으로 연결하기" onPress={() => router.push('/subscribe?f=health_sync')} />
          </Rise>
        ) : !on ? (
          <>
            <Rise key="what" order={1}>
              <Text style={s.group}>받아오는 것</Text>
              {reads ? <Line first title="워치 운동" sub="러닝 · 걷기 · 자전거 등 최근 14일 기록을 이 화면에 보여 줘요. 저장하지 않아요." /> : null}
              <Line first={!reads} title="체중" sub="하루에 한 번, 그날 마지막으로 잰 값을 체중 기록에 넣어요. 처음 연결하면 지난 30일치." />
              <Line title="오늘 걸음 · 활동 칼로리" sub="이 화면에 보여 주기만 해요. 저장하지 않아요." />
              <Line title="운동 중 심박" sub="워치를 차고 운동하면 완료 화면에 평균 · 최고 심박이 나와요." />
              <Text style={[s.group, s.groupNext]}>보내는 것</Text>
              <Line first title="끝낸 운동" sub="근력 · 유산소 한 번(시작 · 끝 시각과 종류). 워치의 활동 기록에 같이 잡혀요." />
            </Rise>
            <Rise key="connect" order={2} style={s.connect}>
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
            </Rise>
          </>
        ) : (
          <>
            {/* 오늘 · 최근 30일 · 어젯밤 — 화면에만(저장 · AI 전송 안 함) */}
            {today !== null || days ? (
              <Rise key="today" order={1} style={s.section}><TodayStats today={today} days={days} /></Rise>
            ) : null}

            {reads ? (
              <Rise key="watch" order={2} style={s.section}>
                <WatchSection rows={watch} hearts={hearts} busy={busy === 'connect'} onImport={importWatch} />
              </Rise>
            ) : null}

            <Rise key="options" order={3}>
              <View style={s.row}>
                <View style={s.rowTxt}>
                  <Text style={s.rowTitle}>체중 가져오기</Text>
                  <Text style={s.rowSub}>앱을 열 때마다 새로 잰 체중을 받아와요.</Text>
                </View>
                {sw(st.weights, (v) => setHealthOpt('weights', v), t('체중 가져오기'))}
              </View>
              <View style={s.row}>
                <View style={s.rowTxt}>
                  <Text style={s.rowTitle}>운동 기록 보내기</Text>
                  <Text style={s.rowSub}>운동을 끝내면 바로 남겨요.</Text>
                </View>
                {sw(st.workouts, (v) => setHealthOpt('workouts', v), t('운동 기록 보내기'))}
              </View>
              <View style={s.links}>
                <QuietLink label="지금 체중 가져오기" busy={busy === 'pull'} disabled={!st.weights} onPress={pull} />
                <QuietLink label="권한 바꾸기" onPress={permissions} />
                <QuietLink label="연결 끊기" danger onPress={disconnect} />
              </View>
            </Rise>
          </>
        )}

        <Text style={s.note}>
          {t('{name}의 기록은 이 기기에서 읽어요. 체중만 내 계정의 체중 기록으로 저장하고, 광고에 쓰거나 AI 코치에 보내지 않습니다.', { name })}
        </Text>
      </Body>
    </Screen>
  );
}

function Gain({ icon, text }: { icon: ComponentProps<typeof Ionicons>['name']; text: string }) {
  useThemeMode();
  return (
    <View style={s.gain}>
      <Ionicons name={icon} size={18} color={colors.mid} />
      <Text style={s.gainTxt}>{text}</Text>
    </View>
  );
}

function Line({ title, sub, first }: { title: string; sub: string; first?: boolean }) {
  useThemeMode();
  return (
    <View style={[s.line, first && s.lineFirst]}>
      <Text style={s.lineTitle}>{title}</Text>
      <Text style={s.lineSub}>{sub}</Text>
    </View>
  );
}

/** 자주 안 쓰는 일 — 조용한 글자 줄 */
function QuietLink({ label, onPress, busy, disabled, danger }: {
  label: string; onPress: () => void; busy?: boolean; disabled?: boolean; danger?: boolean;
}) {
  useThemeMode();
  return (
    <PressableScale style={s.link} onPress={onPress} disabled={disabled || busy} accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}>
      <Text style={[s.linkTxt, danger && s.danger]}>{label}</Text>
      {busy ? <ActivityIndicator size="small" color={colors.mid} /> : null}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20 },
  section: { marginBottom: 36 },
  gapTop: { marginTop: 12 },

  gains: { gap: 16, marginBottom: 32, alignSelf: 'center' },
  gain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  gainTxt: { fontSize: 14.5, lineHeight: 21, color: colors.ink, flexShrink: 1 },

  group: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.muted },
  groupNext: { marginTop: 18 },
  line: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 11 },
  lineFirst: { borderTopWidth: 0, paddingTop: 8 },
  lineTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: colors.ink },
  lineSub: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 1 },
  connect: { marginTop: 16 },
  warn: { fontSize: 13, color: colors.ink, marginBottom: 12, lineHeight: 19 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 15,
  },
  rowTxt: { flex: 1 },
  rowTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '700', color: colors.ink },
  rowSub: { fontSize: 12, color: colors.muted, lineHeight: 17, marginTop: 1 },

  links: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10 },
  linkTxt: { fontSize: 13.5, color: colors.mid, fontWeight: '600' },
  danger: { color: colors.wrong },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 20 },
}));
