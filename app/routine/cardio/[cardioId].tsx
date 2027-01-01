/**
 * 유산소 루틴 화면 (2026-12-05) — 기구 영상 · 구간별 설정 · 구간 타이머 · 끝나면 운동 기록에 저장.
 *  · 타이머는 시작 시각 기준(백그라운드에 갔다 와도 맞다). 구간이 바뀌면 진동.
 *  · 기록: dayIdx -2(유산소), 세트 0, 시간만. 1분 안 되면 저장하지 않는다.
 *  · 칼로리는 '참고 · 계산값' 범위로만 — 하루 목표 · 예상 몸 계산에는 안 들어간다.
 *  · 가입 없이 둘러보기: 타이머는 그대로 쓰고, 기록은 가입한 뒤부터라고 처음부터 말한다('끝내기'). 끝낼 때 타이머를 날리지 않는다
 *    (예전엔 "한 만큼 기록돼요" 뒤에 "계정이 필요해요" + 일시 정지가 쌓인 시간을 버려 30:00 으로 돌아갔다, 12/22 r01pre S3-5).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../../../src/components/Text';
import { Screen, TopBar, Body, useSafeBack } from '../../../src/components/ui';
import CardioMedia, { hasClip } from '../../../src/components/CardioMedia';
import { CardioSwap } from '../../../src/components/CardioSwap';
import { colors, themed, useThemeMode } from '../../../src/theme';
import { PressableScale, haptic } from '../../../src/ui';
import { CARDIO_DAY_IDX, MACHINE_LABEL, cardioById, cardioKcalRange, cardioMinutes } from '../../../src/data/cardio';
import { useAppStore } from '../../../src/stores/appStore';
import { useAuthStore } from '../../../src/stores/authStore';
import { persistLog } from '../../../src/services/sync';
import { localDate } from '../../../src/services/workoutService';
import { showAlert } from '../../../src/utils/alert';
import { readHeld } from '../../../src/utils/cardioHold';
import { cardioRec } from '../../../src/utils/cardioRec';
import { t as tx } from '../../../src/i18n';

const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default function CardioScreen() {
  const { cardioId } = useLocalSearchParams<{ cardioId: string }>();
  // 다른 유산소로 바꾸면 타이머 · 적어 둔 시간도 그 유산소 것으로 새로 연다(1/1)
  return <Cardio key={String(cardioId ?? '')} cardioId={cardioId} />;
}

function Cardio({ cardioId }: { cardioId?: string }) {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/routine');
  const c = cardioById(String(cardioId ?? ''));
  const profile = useAppStore((s) => s.profile);
  const project = useAppStore((s) => s.project);
  const user = useAuthStore((s) => s.user);
  const pain = useAppStore((s) => s.care.pain);
  const pick = useAppStore((s) => s.cardioPick);
  const rec = cardioRec(profile, project, pain, pick);

  // 타이머: 쌓인 시간(ms) + 지금 돌고 있으면 시작 시각
  const [acc, setAcc] = useState(0);
  const [runFrom, setRunFrom] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<null | { min: number; saved: boolean }>(null);
  const started = acc > 0 || runFrom != null;

  useEffect(() => {
    if (runFrom == null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [runFrom]);

  // 걷는 동안 앱이 꺼져도 시간이 남게 적어 둔다. 다시 열면 이어서 할지 묻는다(12/30: 30분 걷고 껐다 켜니 0:00 이었다)
  const keepKey = `mt-cardio:${user?.uid ?? 'guest'}`;
  const asked = useRef(false);
  useEffect(() => {
    let on = true;
    AsyncStorage.getItem(keepKey).then((v) => {
      const held = readHeld(v, String(cardioId ?? ''), Date.now());
      if (!on || !held) { asked.current = true; return; }
      const ms = held.acc + (held.runFrom != null ? Date.now() - held.runFrom : 0);
      showAlert('하던 유산소가 있어요', tx('{name} · {mmss} 지났어요. 이어서 할까요?', { name: c ? tx(c.name) : '', mmss: mmss(Math.min(ms / 1000, total)) }), [
        { text: '처음부터', style: 'cancel', onPress: () => { asked.current = true; void AsyncStorage.removeItem(keepKey); } },
        { text: '이어서 하기', main: true, onPress: () => { asked.current = true; setNow(Date.now()); setAcc(held.acc); setRunFrom(held.runFrom); } },
      ]);
    }, () => { asked.current = true; });
    return () => { on = false; };
    // 화면을 연 때 한 번만
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!asked.current && !started) return;
    if (started && !done) void AsyncStorage.setItem(keepKey, JSON.stringify({ id: cardioId, acc, runFrom, at: Date.now() })).catch(() => {});
    else if (done) void AsyncStorage.removeItem(keepKey).catch(() => {});
  }, [started, acc, runFrom, done, keepKey, cardioId]);

  const elapsed = (acc + (runFrom != null ? now - runFrom : 0)) / 1000;
  const bounds = useMemo(() => {
    let t = 0;
    return (c?.steps ?? []).map((st) => { const a = t; t += st.min * 60; return [a, t] as const; });
  }, [c]);
  const total = bounds.length ? bounds[bounds.length - 1][1] : 0;
  const idx = Math.max(0, bounds.findIndex(([, b]) => elapsed < b));
  const finished = total > 0 && elapsed >= total;
  const segIdx = finished ? bounds.length - 1 : idx;

  // 구간이 바뀌면 진동, 다 끝나면 성공 진동 + 멈춤
  const lastSeg = useRef(0);
  useEffect(() => {
    if (!started) { lastSeg.current = 0; return; }
    if (finished && runFrom != null) {
      haptic.success();
      setAcc(total * 1000);
      setRunFrom(null);
      return;
    }
    if (segIdx !== lastSeg.current) { lastSeg.current = segIdx; haptic.warn(); }
  }, [segIdx, finished, started, runFrom, total]);

  if (!c) {
    return (
      <Screen>
        <TopBar title="유산소" onBack={goBack} />
        <Body><Text style={s.missing}>이 루틴을 찾을 수 없어요.</Text></Body>
      </Screen>
    );
  }

  const w = parseFloat(String(profile?.weight ?? ''));
  const [k1, k2] = cardioKcalRange(c, Number.isFinite(w) ? w : null);
  const seg = c.steps[segIdx];
  const segLeft = bounds[segIdx] ? bounds[segIdx][1] - elapsed : 0;

  // 멈추기 — 돌던 시간을 쌓고 멈춘다(그냥 runFrom 만 지우면 쌓인 시간이 사라진다)
  const pause = () => {
    if (runFrom == null) return;
    const t = Date.now();
    setAcc((a) => a + t - runFrom);
    setNow(t);
    setRunFrom(null);
  };
  const toggle = () => {
    if (runFrom != null) pause();
    else { const t = Date.now(); setNow(t); setRunFrom(t); }
  };

  // 가입 없이 둘러보는 중 — 기록은 남지 않는다. 한 시간은 그대로 두고(타이머 유지) 가입 · 닫기를 고른다
  const guestFinish = () => {
    pause();
    showAlert(finished ? '수고했어요' : '여기까지 할까요?', tx('{mmss} 했어요. 가입 없이 둘러보는 중이라 기록은 남지 않아요.', { mmss: mmss(Math.min(elapsed, total)) }), [
      ...(finished ? [] : [{ text: '계속하기', style: 'cancel' as const }]),
      { text: '가입하기', onPress: () => router.push('/auth/signup') },
      { text: '끝내기', style: 'destructive' as const, onPress: () => { void AsyncStorage.removeItem(keepKey); goBack(); } },
    ]);
  };

  const save = async () => {
    if (saving) return;
    // 가입 없이 둘러보는 중 — 기록은 계정이 있어야 남는다(타이머는 그대로)
    if (!user) { guestFinish(); return; }
    const sec = Math.round(Math.min(elapsed, total));
    if (sec < 60) {
      showAlert('1분이 안 됐어요', '기록하지 않고 닫을까요?', [
        { text: '계속하기', style: 'cancel' },
        { text: '닫기', style: 'destructive', onPress: () => { void AsyncStorage.removeItem(keepKey); goBack(); } },
      ]);
      return;
    }
    setAcc(sec * 1000); setRunFrom(null);
    setSaving(true);
    const start = new Date(Date.now() - sec * 1000);
    const saved = await persistLog(user.uid, {
      userId: user.uid,
      date: localDate(start),
      dayIdx: CARDIO_DAY_IDX,
      dayName: c.name.slice(0, 40),
      exercises: [{ id: c.id, sets: 1, volume: 0 }],
      totalSets: 0,
      totalVolume: 0,
      durationSec: sec,
      createdAt: new Date().toISOString(),
    });
    setSaving(false);
    haptic.success();
    setDone({ min: Math.round(sec / 60), saved });
  };

  const askFinish = () => {
    if (!user) { guestFinish(); return; }
    if (finished) { void save(); return; }
    showAlert('여기까지 할까요?', tx('{mmss} 했어요. 한 만큼 기록돼요.', { mmss: mmss(elapsed) }), [
      { text: '계속하기', style: 'cancel' },
      { text: '기록하고 끝내기', onPress: () => { void save(); } },
    ]);
  };

  return (
    <Screen>
      <TopBar title={c.name} onBack={goBack} />
      <Body>
        <CardioMedia machine={c.machine} rounded={18} style={[s.media, !hasClip(c.machine) && s.mediaIcon]} />

        <Text style={s.machine}>{tx('{MACHINE_LABEL} · {cardioMinutes}분', { MACHINE_LABEL: MACHINE_LABEL[c.machine], cardioMinutes: cardioMinutes(c) })}</Text>
        <Text style={s.desc}>{c.desc}</Text>
        {rec?.routine.id === c.id && (
          <View style={s.recBox}>
            <Text style={s.recTitle}>{tx('내 감량 계획엔 {perWeek}', { perWeek: rec.perWeek })}</Text>
            <Text style={s.recWhy}>{rec.why}</Text>
          </View>
        )}
        {/* 기구가 없거나 경사가 안 될 때 — 타이머를 켠 뒤에는 시간이 섞이지 않게 숨긴다 */}
        {rec && !started && !done ? <CardioSwap now={c.id} rec={rec} pain={pain} onPicked={(id) => { if (id !== c.id) router.replace(`/routine/cardio/${id}` as never); }} /> : null}

        {/* 타이머 */}
        <View style={s.timer}>
          {done ? (
            <>
              <Text style={s.timerBig}>{tx('{min}분 완료', { min: done.min })}</Text>
              <Text style={s.timerSub}>{done.saved ? '운동 기록에 저장했어요' : '폰에 보관했어요 · 연결되면 올라가요'}</Text>
              <PressableScale style={s.btnMain} onPress={() => router.replace('/history' as never)}
                accessibilityRole="button" accessibilityLabel={tx('운동 기록 보기')}>
                <Text style={s.btnMainTxt}>운동 기록 보기</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <Text style={s.segLabel}>
                {c.steps.length > 1 ? `${segIdx + 1}/${c.steps.length} · ${seg.label ?? ''}` : '설정'}
              </Text>
              <Text style={s.segSet}>{seg.set}</Text>
              <Text style={s.timerBig} accessibilityLabel={tx('남은 시간 {mmss}', { mmss: mmss(started ? segLeft : seg.min * 60) })}>
                {mmss(started ? segLeft : seg.min * 60)}
              </Text>
              <View style={s.bar}>
                <View style={[s.barFill, { width: `${total ? Math.min(100, (elapsed / total) * 100) : 0}%` }]} />
              </View>
              <Text style={s.timerSub}>{tx('전체 {mmss} / {mmss2}', { mmss: mmss(elapsed), mmss2: mmss(total) })}</Text>
              {!user ? <Text style={s.guest}>가입 없이 둘러보는 중이라 타이머만 돌아가요. 기록은 가입한 뒤부터 남아요.</Text> : null}
              <View style={s.btnRow}>
                {!finished && (
                  <PressableScale style={[s.btnMain, { flex: 1 }]} onPress={toggle}
                    accessibilityRole="button" accessibilityLabel={runFrom != null ? tx('일시 정지') : tx('시작')}>
                    <Text style={s.btnMainTxt}>{runFrom != null ? '일시 정지' : started ? '이어서' : '시작'}</Text>
                  </PressableScale>
                )}
                {started && (
                  <PressableScale style={[finished ? s.btnMain : s.btnGhost, { flex: 1 }]} onPress={askFinish} disabled={saving}
                    accessibilityRole="button" accessibilityLabel={user ? tx('끝내고 기록') : tx('끝내기')}>
                    <Text style={finished ? s.btnMainTxt : s.btnGhostTxt}>{saving ? '저장 중…' : user ? '끝내고 기록' : '끝내기'}</Text>
                  </PressableScale>
                )}
              </View>
            </>
          )}
        </View>

        {/* 구간 */}
        <Text style={s.secTitle}>기구에 이렇게 넣어요</Text>
        {c.steps.map((st, i) => (
          <View key={i} style={[s.step, started && !done && i === segIdx && s.stepOn]}>
            <Text style={s.stepMin}>{tx('{min}분', { min: st.min })}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.stepSet}>{st.set}</Text>
              {st.label ? <Text style={s.stepLabel}>{st.label}</Text> : null}
            </View>
          </View>
        ))}
        {c.note ? <Text style={s.note}>{c.note}</Text> : null}

        <View style={s.kcal}>
          <Text style={s.kcalNum}>{tx('약 {k1}~{k2}kcal', { k1, k2 })}</Text>
          <Text style={s.kcalSub}>{tx('참고 · 계산값. {basis}. 내 체중으로 다시 쟀고, 하루 목표 칼로리에는 넣지 않아요.', { basis: c.basis })}</Text>
        </View>
        <View style={{ height: 32 }} />
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  missing: { fontSize: 14, color: colors.muted, marginTop: 40, textAlign: 'center' },
  media: { width: '100%', aspectRatio: 1, marginTop: 6 },
  mediaIcon: { aspectRatio: 2.2 },
  machine: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 16 },
  desc: { fontSize: 14, color: colors.ink, lineHeight: 21, marginTop: 6 },
  recBox: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  recTitle: { fontSize: 13, fontWeight: '800', color: colors.ink },
  recWhy: { fontSize: 12, color: colors.mid, marginTop: 3, lineHeight: 18 },
  timer: {
    marginTop: 18, padding: 18, borderRadius: 18, backgroundColor: colors.panel,
    borderWidth: 1, borderColor: colors.line, alignItems: 'center',
  },
  segLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  segSet: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 6 },
  timerBig: { fontSize: 48, fontWeight: '800', color: colors.ink, marginTop: 6, fontVariant: ['tabular-nums'] },
  // '전체 mm:ss / mm:ss' 가 1초마다 바뀐다 — 숫자 폭 고정(12/21 7회차 A · U3)
  timerSub: { fontSize: 12, color: colors.muted, marginTop: 6, fontVariant: ['tabular-nums'] },
  guest: { fontSize: 12, lineHeight: 17, color: colors.mid, marginTop: 8, textAlign: 'center' },
  bar: { alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: colors.panel3, marginTop: 14, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  btnRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 16 },
  btnMain: {
    minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.ink, paddingHorizontal: 18, marginTop: 0,
  },
  btnMainTxt: { fontSize: 15, fontWeight: '800', color: colors.bg },
  btnGhost: {
    minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
  },
  btnGhostTxt: { fontSize: 15, fontWeight: '700', color: colors.ink },
  secTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, marginTop: 24, marginBottom: 10 },
  step: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 14,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  stepOn: { borderColor: colors.ink },
  stepMin: { fontSize: 15, fontWeight: '800', color: colors.ink, width: 44 },
  stepSet: { fontSize: 14, fontWeight: '700', color: colors.ink },
  stepLabel: { fontSize: 12, color: colors.muted, marginTop: 2 },
  note: { fontSize: 12, color: colors.mid, lineHeight: 18, marginTop: 4 },
  kcal: { marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: colors.panel2 },
  kcalNum: { fontSize: 15, fontWeight: '800', color: colors.ink },
  kcalSub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 4 },
}));
