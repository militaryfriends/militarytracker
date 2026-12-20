import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View, ScrollView, StyleSheet } from 'react-native';
import { Text } from './Text';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../theme';
import { CountUpText, DURATION, EASE, FONT, PressableScale, celebrate } from '../ui';
import { useAppStore } from '../stores/appStore';
import { exForLog, PART_LABEL } from '../data/exercises';
import { fmtVolume, fmtSetDetail } from '../utils/stats';
import { useScreenSize } from '../ui/screenSize';
import { t as tx, fmtDate } from '../i18n';
import { useAuthStore } from '../stores/authStore';
import { healthHeart, type HealthHeart } from '../services/health';
import { answerRating, shouldAskRating } from '../services/rating';

/** 큰 숫자 칸용 — '35분 12초'는 칸 폭을 넘어 두 줄로 꺾인다. 1분 넘으면 분만 */
const fmtStatTime = (sec: number): string => (sec >= 60 ? tx('{v}분', { v: Math.round(sec / 60) }) : tx('{sec}초', { sec }));

/** 운동 완료 직후 오버레이 — 그날의 결과와 기록 갱신을 보여준다 */
export default function SessionSummary() {
  const summary = useAppStore((st) => st.summary);
  // 완료 화면을 닫을 때 — 운동을 몇 번 끝냈으면 "밀프 어때요?"(별점 전 질문, 12/16)
  const [ask, setAsk] = useState(false);
  const was = useRef(summary);
  useEffect(() => {
    const prev = was.current;
    was.current = summary;
    if (!prev?.saved || summary) return;
    const n = useAppStore.getState().logs.length;
    shouldAskRating(n).then((v) => { if (v) setAsk(true); }).catch(() => {});
  }, [summary]);
  // 내용은 요약이 생길 때 새로 올라온다(등장 모션 · 숫자 올라오기 · 폭죽이 그때 한 번)
  return (
    <>
      {summary ? <SummaryBody /> : null}
      {ask ? <RateAsk onClose={() => setAsk(false)} /> : null}
    </>
  );
}

function RateAsk({ onClose }: { onClose: () => void }) {
  useThemeMode();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pick = (a: 'good' | 'meh' | 'later') => {
    answerRating(a);
    onClose();
    if (a === 'meh') router.push('/profile/feedback?from=rate' as never);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => pick('later')} statusBarTranslucent>
      <Pressable style={s.rateDim} onPress={() => pick('later')} accessibilityLabel={tx('나중에')} />
      <View style={[s.rateSheet, { paddingBottom: insets.bottom + 18 }]}>
        <Text style={s.rateTitle}>밀프, 써 보니 어때요?</Text>
        <Text style={s.rateSub}>솔직하게 알려 주시면 더 나은 앱을 만드는 데 써요.</Text>
        <View style={s.rateRow}>
          <PressableScale style={[s.rateBtn, s.rateMeh]} onPress={() => pick('meh')} accessibilityRole="button">
            <Text style={s.rateMehTxt}>아쉬워요</Text>
          </PressableScale>
          <PressableScale style={[s.rateBtn, s.rateGood]} onPress={() => pick('good')} accessibilityRole="button">
            <Text style={s.rateGoodTxt}>좋아요</Text>
          </PressableScale>
        </View>
        <PressableScale onPress={() => pick('later')} hitSlop={8} style={s.rateLater} accessibilityRole="button">
          <Text style={s.rateLaterTxt}>나중에</Text>
        </PressableScale>
      </View>
    </Modal>
  );
}

function SummaryBody() {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width: winW } = useScreenSize();
  const summary = useAppStore((st) => st.summary);
  const setSummary = useAppStore((st) => st.setSummary);
  // 등장: 바탕이 먼저 덮이고, 내용이 아래에서 살짝 올라온다. 저장됐으면 제목 근처에서 폭죽(+ success 진동)
  const bg = useSharedValue(0);
  const rise = useSharedValue(0);
  useEffect(() => {
    bg.value = withTiming(1, { duration: DURATION.fast });
    rise.value = withDelay(80, withTiming(1, { duration: DURATION.slow, easing: EASE.out }));
    const t = setTimeout(() => { if (summary?.saved) celebrate({ x: winW / 2, y: insets.top + 110 }); }, 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const heart = useWorkoutHeart(summary?.endedAt, summary?.durationSec);
  const bgAnim = useAnimatedStyle(() => ({ opacity: bg.value }));
  const riseAnim = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ translateY: (1 - rise.value) * 28 }] }));

  if (!summary) return null;

  const done = summary.exercises.filter((x) => x.sets > 0);
  const skipped = summary.exercises.length - done.length;

  return (
    <Animated.View style={[s.root, { paddingTop: insets.top + 24 }, bgAnim]}>
      <Animated.View style={[{ flex: 1 }, riseAnim]}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={s.topRow}>
          <Text style={s.eyebrow}>{tx('{toLocaleDateString} · 운동 완료', { toLocaleDateString: fmtDate(new Date(), { month: 'long', day: 'numeric', weekday: 'long' }) })}</Text>
          <PressableScale hitSlop={12} onPress={() => setSummary(null)} accessibilityRole="button" accessibilityLabel={tx('닫고 오늘 화면으로')}>
            <Text style={s.close}>닫기</Text>
          </PressableScale>
        </View>
        <Text style={s.title}>{tx('{dayName} 끝.', { dayName: summary.dayName })}</Text>

        {!summary.saved && (
          <View style={s.warn}>
            <Text style={s.warnTxt}>
              서버 저장에 실패해 기기에만 기록했습니다. 연결되면 다시 시도해주세요.
            </Text>
          </View>
        )}

        <View style={s.statRow}>
          <Stat value={summary.totalSets} format={String} unit="세트" />
          <Stat value={summary.totalVolume} format={fmtVolume} unit="총 볼륨" />
          <Stat value={summary.durationSec} format={fmtStatTime} unit="소요 시간" />
        </View>
        {heart ? (
          <Text style={s.heart}>{tx('운동 중 심박 평균 {avg} · 최고 {max} bpm', { avg: heart.avg, max: heart.max })}</Text>
        ) : null}

        {summary.prIds.length > 0 && (
          <View style={s.prBox}>
            <Text style={s.prTitle}>{tx('개인 최고 기록 {length}건', { length: summary.prIds.length })}</Text>
            {summary.prIds.map((id) => {
              const ex = summary.exercises.find((x) => x.id === id);
              return (
                <Text key={id} style={s.prLine}>
                  {exForLog(id)?.n ?? id}
                  {ex?.best ? <Text style={s.prVal}>  {fmtSetDetail(ex.best)}</Text> : null}
                </Text>
              );
            })}
          </View>
        )}

        <Text style={s.section}>종목별 기록</Text>
        {done.map((x, i) => {
          const e = exForLog(x.id);
          const isPr = summary.prIds.includes(x.id);
          return (
            <View key={`${x.id}-${i}`} style={s.exRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.exName}>
                  {e?.n ?? x.id}
                  {isPr ? <Text style={s.prTag}>  최고</Text> : null}
                </Text>
                <Text style={s.exMeta}>{tx('{v} · {sets}세트 {v2}', { v: e ? PART_LABEL[e.part] : '', sets: x.sets, v2: x.volume > 0 ? tx(' · 볼륨 {fmtVolume}', { fmtVolume: fmtVolume(x.volume) }) : '' })}</Text>
              </View>
              <Text style={s.exSets} numberOfLines={2}>
                {(x.detail ?? []).map(fmtSetDetail).join('  ')}
              </Text>
            </View>
          );
        })}

        {skipped > 0 && (
          <Text style={s.skipped}>{tx('건너뛴 종목 {skipped}개', { skipped })}</Text>
        )}
      </ScrollView>

      <View style={[s.foot, { paddingBottom: insets.bottom + 20 }]}>
        <PressableScale
          style={s.ghost}
          onPress={() => {
            setSummary(null);
            router.push(summary.prIds.length ? '/history/records' : '/history');
          }}
        >
          <Text style={s.ghostTxt}>{summary.prIds.length ? '개인 기록 보기' : '기록 전체 보기'}</Text>
        </PressableScale>
        <PressableScale style={s.primary} accessibilityRole="button"
          onPress={() => {
            setSummary(null);
            router.push('/tabs/diet');
          }}
        >
          <Text style={s.primaryTxt}>운동 후 식단 보기</Text>
        </PressableScale>
      </View>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * 워치를 차고 했으면 건강 앱에 그 시간의 심박이 있다(건강 앱 연동을 켠 사람만).
 * 워치 → 휴대폰 동기화가 늦을 수 있어 없으면 20초 뒤 한 번 더 본다.
 */
function useWorkoutHeart(endedAt?: string, durationSec?: number): HealthHeart | null {
  const uid = useAuthStore((st) => st.user?.uid);
  const [heart, setHeart] = useState<HealthHeart | null>(null);
  useEffect(() => {
    const end = endedAt ? new Date(endedAt) : null;
    if (!uid || !end || !Number.isFinite(end.getTime()) || !durationSec) return;
    const start = new Date(end.getTime() - durationSec * 1000);
    let alive = true;
    const look = () => healthHeart(uid, start, end).then((h) => { if (alive && h) setHeart(h); return h; });
    let retry: ReturnType<typeof setTimeout> | undefined;
    look().then((h) => { if (!h && alive) retry = setTimeout(look, 20_000); });
    return () => { alive = false; clearTimeout(retry); };
  }, [uid, endedAt, durationSec]);
  return heart;
}

function Stat({ value, format, unit }: { value: number; format: (v: number) => string; unit: string }) {
  useThemeMode();
  return (
    <View style={s.stat}>
      <CountUpText value={value} format={format} style={s.statVal} />
      <Text style={s.statUnit}>{unit}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  rateDim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  rateSheet: { backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 22 },
  rateTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  rateSub: { marginTop: 6, fontSize: 13.5, color: colors.muted, lineHeight: 19 },
  rateRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  rateBtn: { flex: 1, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  rateMeh: { borderWidth: 1, borderColor: colors.line2 },
  rateMehTxt: { fontSize: 15.5, fontWeight: '700', color: colors.mid },
  rateGood: { backgroundColor: colors.ink },
  rateGoodTxt: { fontSize: 15.5, fontWeight: '700', color: colors.bg },
  rateLater: { alignSelf: 'center', marginTop: 10, minHeight: 40, justifyContent: 'center' },
  rateLaterTxt: { fontSize: 13.5, color: colors.muted, fontWeight: '600' },
  heart: { fontSize: 12.5, color: colors.muted, marginTop: 10 },
  root: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, zIndex: 50,
  },
  scroll: { paddingHorizontal: 20, paddingBottom: 24 },
  eyebrow: { fontSize: 12, fontWeight: '600', color: colors.muted },
  title: { fontSize: 42, fontWeight: '800', color: colors.ink, letterSpacing: -1.6, lineHeight: 48, marginTop: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  close: { fontSize: 14, fontWeight: '600', color: colors.mid },

  warn: {
    backgroundColor: colors.wrongBg, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: colors.wrongLine, marginTop: 16,
  },
  warnTxt: { fontSize: 12.5, color: colors.ink, lineHeight: 19 },

  statRow: { flexDirection: 'row', gap: 8, marginTop: 22 },
  stat: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.line2,
  },
  statVal: { fontFamily: FONT.num, fontSize: 34, lineHeight: 36, color: colors.ink },
  statUnit: { fontSize: 10, color: colors.muted, marginTop: 5 },

  prBox: {
    backgroundColor: colors.panel2, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: colors.ink, marginTop: 12,
  },
  prTitle: { fontSize: 12.5, fontWeight: '800', color: colors.ink, marginBottom: 8, letterSpacing: 0.3 },
  prLine: { fontSize: 14, color: colors.ink, lineHeight: 23 },
  prVal: { color: colors.ink, fontWeight: '800' },

  section: {
    fontSize: 10, fontWeight: '800', color: colors.muted,
    letterSpacing: 2, marginTop: 26, marginBottom: 12,
  },
  exRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  exName: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  prTag: { fontSize: 10, fontWeight: '800', color: colors.mid },
  exMeta: { fontSize: 11, color: colors.muted, marginTop: 3 },
  exSets: { fontSize: 11.5, color: colors.mid, textAlign: 'right', maxWidth: 130 },
  skipped: { fontSize: 12, color: colors.muted, marginTop: 6, textAlign: 'center' },

  foot: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  ghost: {
    flex: 1, borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingVertical: 15, alignItems: 'center',
  },
  ghostTxt: { color: colors.mid, fontSize: 14, fontWeight: '600' },
  primary: {
    flex: 1, backgroundColor: colors.red, borderRadius: 26,
    paddingVertical: 15, alignItems: 'center',
  },
  primaryTxt: { color: colors.onRed, fontSize: 15, fontWeight: '700' },
}));
