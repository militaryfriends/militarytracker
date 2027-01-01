/**
 * 유산소 루틴 화면 (2026-12-05) — 기구 영상 · 구간별 설정 · 구간 타이머 · 끝나면 운동 기록에 저장.
 *  · 타이머는 시작 시각 기준(백그라운드에 갔다 와도 맞다). 구간이 바뀌면 진동.
 *  · 기록: dayIdx -2(유산소), 세트 0, 시간만. 1분 안 되면 저장하지 않는다.
 *  · 시간 · 경사 · 속도는 회원이 바꾼다(2027-01-01, components/CardioSteps.tsx). 바꾼 값은 기기에, 한 값은 기록에 남고, 감량 중인 PREMIUM 회원은 지난 기록에 맞춘 값으로 시작한다(utils/cardioFit.ts).
 *  · 칼로리는 '참고 · 계산값' 범위로만 — 하루 목표 · 예상 몸 계산에는 안 들어간다.
 *  · 가입 없이 둘러보기: 타이머는 그대로 쓰고, 기록은 가입한 뒤부터라고 처음부터 말한다('끝내기'). 끝낼 때 타이머를 날리지 않는다
 *    (예전엔 "한 만큼 기록돼요" 뒤에 "계정이 필요해요" + 일시 정지가 쌓인 시간을 버려 30:00 으로 돌아갔다, 12/22 r01pre S3-5).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, View, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../../../src/components/Text';
import { Screen, TopBar, Body, useSafeBack } from '../../../src/components/ui';
import CardioMedia, { hasClip } from '../../../src/components/CardioMedia';
import { CardioSwap } from '../../../src/components/CardioSwap';
import { CardioSteps } from '../../../src/components/CardioSteps';
import { AddToPlan } from '../../../src/components/AddToPlan';
import { colors, themed, useThemeMode } from '../../../src/theme';
import { PressableScale, Segmented, haptic } from '../../../src/ui';
import { FIELDS, MACHINE_LABEL, cardioById, cardioKcalRange, cardioKm, cardioMinutes, cardioName, cardioTitle, type CardioStep } from '../../../src/data/cardio';
import { useAppStore } from '../../../src/stores/appStore';
import { useAuthStore } from '../../../src/stores/authStore';
import { bareSteps, feelCardio, saveCardio } from '../../../src/services/cardioSave';
import { useCardioFit, useCardioRec } from '../../../src/hooks/useCardio';
import { useEntitlement } from '../../../src/hooks/useEntitlement';
import { useTodayDay } from '../../../src/hooks/useTodayDay';
import { showAlert } from '../../../src/utils/alert';
import { heldKey, readHeld } from '../../../src/utils/cardioHold';
import { PT_HARD } from '../../../src/utils/pt';
import { t as tx } from '../../../src/i18n';

const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default function CardioScreen() {
  const { cardioId, go } = useLocalSearchParams<{ cardioId: string; go?: string }>();
  // 다른 유산소로 바꾸면 타이머 · 적어 둔 시간도 그 유산소 것으로 새로 연다(1/1)
  return <Cardio key={String(cardioId ?? '')} cardioId={cardioId} go={go === '1'} />;
}

function Cardio({ cardioId, go }: { cardioId?: string; /** 오늘 탭의 '하던 유산소'로 왔다. 묻지 않고 바로 이어 간다 */ go: boolean }) {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/routine');
  const c = cardioById(String(cardioId ?? ''));
  const profile = useAppStore((s) => s.profile);
  const user = useAuthStore((s) => s.user);
  const pain = useAppStore((s) => s.care.pain);
  const rec = useCardioRec();
  const fit = useCardioFit(c, rec);
  const { can } = useEntitlement();
  const plan = useAppStore((s) => s.plan);
  const { idx: dayIdx } = useTodayDay();
  /** 오늘 날의 유산소를 회원이 직접 정해 두었다 — 그때는 '추천 바꾸기'가 아니라 루틴에 넣고 뺀다 */
  const ownDay = !!plan?.days[dayIdx]?.cardio;

  // 타이머: 쌓인 시간(ms) + 지금 돌고 있으면 시작 시각
  const [acc, setAcc] = useState(0);
  const [runFrom, setRunFrom] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<null | { min: number; saved: boolean; at: string; steps: CardioStep[]; hard: string }>(null);
  const started = acc > 0 || runFrom != null;
  // 끝낸 뒤에는 한 값 그대로 — 기록이 생기면 다음번 값으로 바뀌어 방금 한 것과 달라 보인다
  // 걷는 동안에도 시작할 때의 값 그대로(1/1) — 앱에 돌아올 때 기록을 새로 읽으며 다시 셈한 값으로 전체 시간이 바뀌지 않게
  const [kept, setKept] = useState<CardioStep[] | null>(null);
  const steps = useMemo(() => done?.steps ?? kept ?? fit?.steps ?? [], [done, kept, fit]);

  useEffect(() => {
    if (runFrom == null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [runFrom]);

  // 걷는 동안 앱이 꺼져도 시간이 남게 적어 둔다. 다시 열면 이어서 할지 묻는다(12/30: 30분 걷고 껐다 켜니 0:00 이었다)
  const keepKey = heldKey(user?.uid);
  const asked = useRef(false);
  useEffect(() => {
    let on = true;
    AsyncStorage.getItem(keepKey).then((v) => {
      const held = readHeld(v, String(cardioId ?? ''), Date.now());
      if (!on || !held) { asked.current = true; return; }
      const ms = held.acc + (held.runFrom != null ? Date.now() - held.runFrom : 0);
      const resume = () => { asked.current = true; setNow(Date.now()); setKept(held.steps ?? null); setAcc(held.acc); setRunFrom(held.runFrom); };
      if (go) { resume(); return; }
      const all = held.steps ? cardioMinutes({ steps: held.steps }) * 60 : total;
      showAlert('하던 유산소가 있어요', tx('{name} · {mmss} 지났어요. 이어서 할까요?', { name: c ? tx(c.name) : '', mmss: mmss(Math.min(ms / 1000, all)) }), [
        { text: '처음부터', style: 'cancel', onPress: () => { asked.current = true; void AsyncStorage.removeItem(keepKey); } },
        { text: '이어서 하기', main: true, onPress: resume },
      ]);
    }, () => { asked.current = true; });
    return () => { on = false; };
    // 화면을 연 때 한 번만
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!asked.current && !started) return;
    if (started && !done) void AsyncStorage.setItem(keepKey, JSON.stringify({ id: cardioId, acc, runFrom, at: Date.now(), ...(kept ? { steps: bareSteps(kept) } : {}) })).catch(() => {});
    else if (done) void AsyncStorage.removeItem(keepKey).catch(() => {});
  }, [started, acc, runFrom, done, kept, keepKey, cardioId]);

  const elapsed = (acc + (runFrom != null ? now - runFrom : 0)) / 1000;
  const bounds = useMemo(() => {
    let t = 0;
    return steps.map((st) => { const a = t; t += st.min * 60; return [a, t] as const; });
  }, [steps]);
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

  if (!c || !fit || !steps.length) {
    return (
      <Screen>
        <TopBar title="유산소" onBack={goBack} />
        <Body><Text style={s.missing}>이 루틴을 찾을 수 없어요.</Text></Body>
      </Screen>
    );
  }

  const w = parseFloat(String(profile?.weight ?? ''));
  const [k1, k2] = cardioKcalRange(c, Number.isFinite(w) ? w : null, steps);
  const km = cardioKm(c.machine, steps);
  const name = cardioName(c, steps);
  const mine = rec?.routine.id === c.id;
  const smart = !!rec && can('routine_reco');
  const setVals = useAppStore.getState().setCardioVals;
  const seg = steps[segIdx];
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
    else { const t = Date.now(); if (!started) setKept([...steps]); setNow(t); setRunFrom(t); }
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

  /** sec = 한 시간(초). 타이머 없이 적을 때는 적어 둔 시간 전부 */
  const store = async (sec: number) => {
    if (!user || saving) return;
    setSaving(true);
    const kept = steps;
    const r = await saveCardio({ uid: user.uid, c, steps: kept, sec });
    setSaving(false);
    haptic.success();
    setDone({ min: Math.round(sec / 60), saved: r.saved, at: r.at, steps: kept, hard: '' });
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
    await store(sec);
  };

  /** 이미 하고 온 사람 — 타이머를 돌리지 않고 적은 값 그대로 기록한다 */
  const logNow = () => {
    showAlert('타이머 없이 기록할까요?', [
      tx('{name} · {min}분', { name: tx(cardioTitle(c)), min: cardioMinutes({ steps }) }), steps.map((x) => tx(x.set)).filter((x, i, all) => all.indexOf(x) === i).join(' ↔ '),
    ].join('\n'), [
      { text: '취소', style: 'cancel' },
      { text: '기록하기', main: true, onPress: () => { void store(total); } },
    ]);
  };

  const feel = (v: string) => {
    if (!user || !done) return;
    setDone({ ...done, hard: v });
    void feelCardio(user.uid, done.at, Number(v) as 1 | 2 | 3);
  };

  const askFinish = () => {
    if (!user) { guestFinish(); return; }
    if (finished) { void save(); return; }
    showAlert('여기까지 할까요?', tx('{mmss} 했어요. 한 만큼 기록돼요.', { mmss: mmss(elapsed) }), [
      { text: '계속하기', style: 'cancel' },
      { text: '기록하고 끝내기', onPress: () => { void save(); } },
    ]);
  };

  // 구간 — 시간 · 경사 · 속도를 여기서 바꾼다. 구간이 하나면 타이머보다 먼저 보인다: 아래에 있으면 바꿀 수 있는 줄 모르고 시작한다
  const top = steps.length === 1 && !started && !done;
  const setup = (
    <>
      <View style={s.secRow}>
        <Text style={s.secTitle}>{done ? '이렇게 했어요' : '기구에 이렇게 넣어요'}</Text>
        {fit.from === 'mine' && !started && !done ? (
          <PressableScale style={s.reset} hitSlop={6} onPress={() => setVals(c.id, null)} accessibilityRole="button">
            <Text style={s.backTxt}>{smart && mine ? '추천 값으로' : fit.last ? '지난번 값으로' : '원래 값으로'}</Text>
          </PressableScale>
        ) : null}
      </View>
      {done ? null : <Text style={s.hint}>{HINT[FIELDS[c.machine].length === 2 ? 'run' : FIELDS[c.machine][0] === 'kmh' ? 'walk' : c.machine === 'bike' ? 'bike' : 'stair']}</Text>}
      <CardioSteps machine={c.machine} steps={steps} at={started && !done ? segIdx : null} locked={started} still={!!done} onChange={(next) => setVals(c.id, bareSteps(next))} />
      {c.note && !done ? <Text style={s.note}>{c.note}</Text> : null}
    </>
  );

  return (
    <Screen>
      <TopBar title={name} onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Body>
        <CardioMedia machine={c.machine} rounded={18} style={[s.media, !hasClip(c.machine) && s.mediaIcon]} />

        <Text style={s.machine}>{tx('{MACHINE_LABEL} · {cardioMinutes}분', { MACHINE_LABEL: MACHINE_LABEL[c.machine], cardioMinutes: cardioMinutes({ steps }) })}</Text>
        <Text style={s.desc}>{c.desc}</Text>
        {mine && !done ? (
          <View style={s.recBox}>
            <Text style={s.recTitle}>{tx('내 감량 계획엔 {perWeek}', { perWeek: rec.perWeek })}</Text>
            <Text style={s.recWhy}>{fit.why && fit.from !== 'mine' ? [tx(fit.why), fit.diff ? tx(fit.diff) : ''].filter(Boolean).join(' · ') : rec.why}</Text>
            {/* 맞춰 준 값이 마음에 안 들면 한 번에 되돌린다 */}
            {fit.last && fit.diff && fit.from !== 'mine' && !started ? (
              <PressableScale style={s.undo} onPress={() => setVals(c.id, bareSteps(fit.last!))} accessibilityRole="button"><Text style={s.backTxt}>지난번 값 그대로 하기</Text></PressableScale>
            ) : null}
            {!smart && fit.last ? (
              <PressableScale style={s.back} onPress={() => router.push('/subscribe?f=routine_reco' as never)} accessibilityRole="button">
                <Text style={s.lockTxt}>지난 기록에 맞춰 경사 · 속도를 올리고 내려 드리는 것은 PREMIUM 기능이에요 ›</Text>
              </PressableScale>
            ) : null}
          </View>
        ) : null}
        {/* 기구가 없거나 경사가 안 될 때 — 타이머를 켠 뒤에는 시간이 섞이지 않게 숨긴다 */}
        {rec && !ownDay && !started && !done ? <CardioSwap now={c.id} rec={rec} pain={pain} onPicked={(id) => { if (id !== c.id) router.replace(`/routine/cardio/${id}` as never); }} /> : null}
        {(!rec || ownDay) && !started && !done ? <AddToPlan exId={c.id} /> : null}

        {top ? setup : null}

        {/* 타이머 */}
        <View style={s.timer}>
          {done ? (
            <>
              <Text style={s.timerBig}>{tx('{min}분 완료', { min: done.min })}</Text>
              <Text style={s.timerSub}>{done.saved ? '운동 기록에 저장했어요' : '폰에 보관했어요 · 연결되면 올라가요'}</Text>
              <Text style={s.feel}>얼마나 힘들었어요?</Text>
              <View style={s.feelRow}>
                <Segmented<string> label={tx('얼마나 힘들었어요?')} value={done.hard} onChange={feel} options={PT_HARD.map((x) => ({ value: String(x.value), label: x.label }))} fit />
              </View>
              {done.hard && mine ? (smart
                ? <Text style={s.nextTxt}>{[tx('다음에는 {sets}', { sets: [...new Set(fit.steps.map((x) => tx(x.set)))].join(' ↔ ') }), fit.why ? tx(fit.why) : ''].filter(Boolean).join('\n')}</Text>
                : <PressableScale style={s.back} onPress={() => router.push('/subscribe?f=routine_reco' as never)} accessibilityRole="button"><Text style={s.lockTxt}>지난 기록에 맞춰 경사 · 속도를 올리고 내려 드리는 것은 PREMIUM 기능이에요 ›</Text></PressableScale>
              ) : null}
              <PressableScale style={[s.btnMain, { marginTop: 16, alignSelf: 'stretch' }]} onPress={() => router.replace('/history' as never)}
                accessibilityRole="button" accessibilityLabel={tx('운동 기록 보기')}>
                <Text style={s.btnMainTxt}>운동 기록 보기</Text>
              </PressableScale>
            </>
          ) : (
            <>
              <Text style={s.segLabel}>
                {steps.length > 1 ? [`${segIdx + 1}/${steps.length}`, seg.label ? tx(seg.label) : ''].filter(Boolean).join(' · ') : '설정'}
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
              {user && !started ? (
                <PressableScale style={s.back} onPress={logNow} disabled={saving} accessibilityRole="button"><Text style={s.backTxt}>{saving ? '저장 중…' : '이미 했어요 · 타이머 없이 기록하기'}</Text></PressableScale>
              ) : null}
            </>
          )}
        </View>

        {top ? null : setup}

        <View style={s.kcal}>
          <Text style={s.kcalNum}>{[tx('약 {k1}~{k2}kcal', { k1, k2 }), km ? tx('약 {km}km', { km }) : ''].filter(Boolean).join(' · ')}</Text>
          <Text style={s.kcalSub}>{tx('참고 · 계산값. {basis}. 내 체중으로 다시 쟀고, 하루 목표 칼로리에는 넣지 않아요.', { basis: c.basis })}</Text>
        </View>
        <View style={{ height: 32 }} />
      </Body>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** 무엇을 바꿀 수 있는지 한 줄 */
const HINT = {
  run: '숫자를 눌러 내 기구에 맞게 바꿔 주세요. 시간 · 경사 · 속도를 바꾸면 기록에도 그대로 남아요.',
  walk: '숫자를 눌러 바꿔 주세요. 시간 · 속도를 바꾸면 기록에도 그대로 남아요.',
  stair: '숫자를 눌러 내 기구에 맞게 바꿔 주세요. 시간 · 속도를 바꾸면 기록에도 그대로 남아요.',
  bike: '숫자를 눌러 바꿔 주세요. 시간 · 세기를 바꾸면 기록에도 그대로 남아요.',
} as const;

const s = themed(() => StyleSheet.create({
  missing: { fontSize: 14, color: colors.muted, marginTop: 40, textAlign: 'center' },
  media: { width: '100%', aspectRatio: 1.3, marginTop: 6 },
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
  secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 24, minHeight: 32 },
  secTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  reset: { minHeight: 32, justifyContent: 'center' },
  hint: { fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 2, marginBottom: 10 },
  back: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  undo: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  backTxt: { fontSize: 13, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
  lockTxt: { fontSize: 12.5, lineHeight: 18, color: colors.mid },
  feel: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 18 },
  feelRow: { alignSelf: 'stretch', marginTop: 8 },
  nextTxt: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 12, textAlign: 'center' },
  note: { fontSize: 12, color: colors.mid, lineHeight: 18, marginTop: 4 },
  kcal: { marginTop: 18, padding: 14, borderRadius: 14, backgroundColor: colors.panel2 },
  kcalNum: { fontSize: 15, fontWeight: '800', color: colors.ink },
  kcalSub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 4 },
}));
