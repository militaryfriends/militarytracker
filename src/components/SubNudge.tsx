/**
 * 구독 안내 창(12/26 대표) : 무료로 쓰는 사람이 막힌 그 순간에, 그것을 풀어 주는 기능 하나만 보여 준다.
 * 언제 띄우는지는 utils/subNudge.ts, 저장 · 상태 · 신호는 services/subNudge.ts.
 *  · 보던 것을 끊지 않는다. 자세 화면에서 나온 뒤, 완료 화면을 닫은 뒤, 저녁을 적은 뒤에만 뜬다.
 *  · 닫기는 '프리미엄 시작하기'와 같은 크기 · 같은 굵기로 둔다. 흐리게 하거나 숨기지 않는다.
 *  · 값과 무료 기간은 스토어가 준 것만 쓴다. 제때 못 받으면 그 순간은 그냥 지나간다.
 *  · Modal 이 아니라 뿌리에 얹는 화면이다(app/_layout.tsx). 아이폰은 창 둘을 겹쳐 띄우지 못해서, 다른 창이 뜨면 물러난다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Text } from './Text';
import { CancelPeek } from './CancelPeek';
import ExerciseMedia from './ExerciseMedia';
import { exById, PART_LABEL } from '../data/exercises';
import { mediaRank } from '../data/mediaAlias';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { useMediaItems } from '../stores/mediaStore';
import { useCover, useOtherPopup, usePopup } from '../stores/popupStore';
import { getNudgePrice } from '../services/billingService';
import { loadLedger, wroteNow } from '../services/nudgeLedger';
import { nudgeJoinedDays, nudgeStopNow, onNudgeSignal, patchNudge, type NudgeSignal } from '../services/subNudge';
import { localDate } from '../services/workoutService';
import { calcBodyStats } from '../utils/body';
import { withDeadline } from '../utils/deadline';
import { fmtBest } from '../utils/stats';
import {
  addView, JOINED_DAYS, NUDGE_FEATURE, pickingPart, proteinShort, stuckOn, VIEW_MIN_MS, wonText, type NudgePrice,
} from '../utils/subNudge';
import { DURATION, EASE, FONT, PressableScale, splitNum } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { getLang, t } from '../i18n';

/** 화면이 다 넘어간 뒤에 뜨게 기다리는 시간. 새 코드로 다시 켜질 때(OtaUpdater)도 이 사이에 끝난다 */
const SETTLE_MS = 900;
/** 저녁을 적은 뒤에는 조금 더. 음식을 하나씩 적는 사람은 이 사이에 다음 것을 쓰기 시작한다(자판이 뜨면 물러난다) */
const SETTLE_MEAL_MS = 3_000;
const PRICE_WAIT_MS = 2_500;
const SAVE_WAIT_MS = 1_000;
const SAVE_TRIES = 3;

const exerciseOn = (path: string): string | null => /^\/exercise\/([^/]+)$/.exec(path)?.[1] ?? null;
const partOf = (id: string) => exById(id)?.part;

function shortNow(uid: string): number | null {
  const st = useAppStore.getState();
  const target = calcBodyStats(st.profile, st.weights, st.project)?.protein ?? 0;
  return proteinShort(st.meals, { uid, target, today: localDate(), hour: new Date().getHours() });
}

interface Shown { sig: NudgeSignal; big: string | null; title: string; body: string; price: NudgePrice }

/** 창에 쓰는 말. 물을 것이 사라졌으면(그새 단백질을 채웠다) null */
function words(sig: NudgeSignal, uid: string): Omit<Shown, 'sig' | 'price'> | null {
  if (sig.kind === 'protein') {
    const short = shortNow(uid);
    return short === null ? null
      : { big: `${short}g`, title: t('오늘 기록으로는 단백질이 이만큼 모자라요.'), body: t('목표에 맞춘 하루 식단을 짜 드려요.') };
  }
  const name = t(exById(sig.exId)?.n ?? '');
  if (!name) return null;
  if (sig.kind === 'pick') {
    const part = t(PART_LABEL[sig.part]);
    return {
      big: null, body: t('내 조건에 맞는 루틴을 골라 드려요.'),
      title: t('{part} 운동, 뭘 할지 고르는 중이세요?', { part: getLang() === 'en' ? part.toLowerCase() : part }),
    };
  }
  if (sig.kind === 'stuck') {
    return { big: null, title: t('{name}, 어디가 어려우세요?', { name }), body: t('코치에게 바로 물어보세요.') };
  }
  return { big: fmtBest(sig.exId, sig.best), title: t('{name} 최고 기록이에요.', { name }), body: t('목표 몸까지 맞춤 루틴으로 이어 가요.') };
}

export function SubNudge() {
  const path = usePathname();
  const uid = useAuthStore((s) => s.user?.uid);
  const router = useRouter();
  const [cur, setCur] = useState<Shown | null>(null);
  const pathRef = useRef(path);
  pathRef.current = path;

  // 신호가 겹치면 나중 것만. 기다리는 동안 하나라도 걸리면 조용히 지나간다
  const turn = useRef(0);
  const offer = useCallback(async (sig: NudgeSignal) => {
    const me = useAuthStore.getState().user?.uid;
    if (!me) return;
    const mine = ++turn.current;
    const stop = () => nudgeStopNow(me, sig.kind, () => pathRef.current);
    const ready = async () => !(await stop()) && mine === turn.current;
    await new Promise((r) => setTimeout(r, sig.kind === 'protein' ? SETTLE_MEAL_MS : SETTLE_MS));
    // 방금 끝낸 운동이 아직 올라가는 중이면 조금 기다린다. 느린 망에서는 최고 기록 창이 다섯 번에 한 번 그냥 지나갔다(12/29)
    for (let i = 0; i < SAVE_TRIES && mine === turn.current && (await stop()) === 'trouble'; i++) await new Promise((r) => setTimeout(r, SAVE_WAIT_MS));
    // 기기에서 아는 것부터 본다. 여기서 걸리면 스토어에 묻지도 않는다
    if (!words(sig, me) || !(await ready())) return;
    const got = await withDeadline(getNudgePrice(), PRICE_WAIT_MS);
    const say = words(sig, me);
    if (!got.ok || !got.value || !say || !(await ready())) return;
    void patchNudge(me, (s) => ({ ...s, last: Date.now() }));
    wroteNow('offer');
    setCur({ sig, ...say, price: got.value });
  }, []);

  useEffect(() => { if (uid) void loadLedger(uid); }, [uid]);
  useEffect(() => onNudgeSignal((s) => void offer(s)), [offer]);

  // 자세 화면에서 나올 때 '본 것'으로 적는다. 다른 종목으로 넘어간 것은 아직 보는 중이다
  const seeing = useRef<{ id: string; since: number } | null>(null);
  useEffect(() => {
    const was = seeing.current;
    const id = exerciseOn(path);
    if (was?.id === id) return;
    const now = Date.now();
    seeing.current = id ? { id, since: now } : null;
    if (!uid || !was || now - was.since < VIEW_MIN_MS) return;
    void patchNudge(uid, (s) => ({ ...s, views: addView(s.views, was.id, now) })).then(({ views }) => {
      if (id) return;
      const part = pickingPart(views, partOf, now);
      if (stuckOn(views, was.id, now)) void offer({ kind: 'stuck', exId: was.id });
      else if (part) void offer({ kind: 'pick', exId: was.id, part });
    });
  }, [path, uid, offer]);

  // 구독 화면을 본 때. 가입 첫날 것은 온보딩 끝에 저절로 뜬 것이라 세지 않는다
  useEffect(() => {
    if (uid && path === '/subscribe' && nudgeJoinedDays() >= JOINED_DAYS) void patchNudge(uid, (s) => ({ ...s, paywall: Date.now() }));
  }, [path, uid]);

  // 오늘 먹은 것을 방금 직접 적었다. 서버에서 받아 온 기록은 적은 지 오래됐다
  useEffect(() => useAppStore.subscribe((s, before) => {
    if (s.meals === before.meals) return;
    const had = new Set(before.meals.map((m) => m.createdAt));
    const me = useAuthStore.getState().user?.uid;
    if (s.meals.some((m) => m.userId === me && m.src === 'manual' && m.date === localDate()
      && !had.has(m.createdAt) && Date.now() - Date.parse(m.createdAt) < 60_000)) void offer({ kind: 'protein' });
  }), [offer]);

  // 다른 창이 뜨거나 화면 · 계정이 바뀌거나 앱을 내려 두면 거둔다. 닫은 것으로 치지 않는다
  usePopup(!!cur);
  useCover(!!cur);
  const other = useOtherPopup(!!cur);
  useEffect(() => { if (other) setCur(null); }, [other]);
  useEffect(() => { setCur(null); }, [path, uid]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'background') return;
      // 기다리던 것도 버린다. 앱을 내리면 시계가 멈춰서, 저녁에 다시 켰을 때 아까 일로 뜰 수 있다
      turn.current += 1;
      setCur(null);
    });
    return () => sub.remove();
  }, []);

  if (!cur || !uid) return null;
  return (
    <Sheet
      key={cur.sig.kind}
      {...cur}
      onGo={() => { setCur(null); router.push(`/subscribe?f=${NUDGE_FEATURE[cur.sig.kind]}`); }}
      onClose={() => { setCur(null); void patchNudge(uid, (s) => ({ ...s, last: Date.now(), closes: s.closes + 1 })); }}
    />
  );
}

function Sheet({ sig, big, title, body, price, onGo, onClose }: Shown & { onGo: () => void; onClose: () => void }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const media = useMediaItems();
  // 뒤로 가기(안드로이드)는 닫기와 같다
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { shut.current(); return true; });
    return () => sub.remove();
  }, []);
  const side = Math.min(200, Math.round(height * 0.24));
  const clip = !big && 'exId' in sig && mediaRank(media, sig.exId) < 2 ? sig.exId : null;
  const month = getLang() === 'ko' ? wonText(price.price) : price.price;
  const [, num, unit] = splitNum(big ?? '');
  return (
    <View style={s.root} accessibilityViewIsModal>
      <Animated.View entering={FadeIn.duration(DURATION.fast)} style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.duration(DURATION.base).easing(EASE.out)}
        style={[s.sheet, { maxHeight: height - insets.top - 16, paddingBottom: insets.bottom + 16 }]}
      >
        <ScrollView style={s.scroll} contentContainerStyle={s.words} bounces={false}>
          {/* 이미 큰 숫자라 폰의 큰 글자 설정에 더 키우지 않는다. 작은 폰에서 그만큼 아래 글이 밀려난다 */}
          {big ? <Text style={s.num} maxFontSizeMultiplier={1}>{num}<Text style={s.unit}>{unit}</Text></Text> : null}
          {/* 사진만 있는 종목은 사진만. '영상 준비 중'은 권하는 자리에 붙이지 않는다 */}
          {clip ? <ExerciseMedia exId={clip} autoPlay={mediaRank(media, clip) === 0} rounded={24} dim={0} style={{ width: side, height: side }} /> : null}
          <Text style={[s.title, (big || clip) && s.under]} accessibilityRole="header">{title}</Text>
          <Text style={s.body}>{body}</Text>
          <Text style={s.price}>
            {price.trial ? t('PREMIUM {trial} 무료, 그 뒤 월 {price}', { trial: price.trial, price: month }) : t('PREMIUM 월 {price}', { price: month })}
          </Text>
          {price.trial ? <Text style={s.ease}>오늘은 0원이고 바로 취소하실 수 있어요.</Text> : null}
        </ScrollView>
        <CancelPeek kind={price.trial ? 'free' : 'paid'} nested />
        <PressableScale style={[s.btn, s.go]} onPress={onGo} accessibilityRole="button">
          <Text style={[s.btnTxt, s.goTxt]}>PREMIUM 시작하기</Text>
        </PressableScale>
        <PressableScale style={[s.btn, s.no]} onPress={onClose} accessibilityRole="button">
          <Text style={[s.btnTxt, s.noTxt]}>7일 동안 안 보기</Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.panel,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 26,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  words: { alignItems: 'center' },
  num: { fontFamily: FONT.num, fontSize: 84, lineHeight: 88, color: colors.ink, marginBottom: -12 },
  unit: { fontSize: 24, fontWeight: '700', color: colors.mid },
  under: { marginTop: 18 },
  title: { fontSize: 20, lineHeight: 27, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: colors.mid, textAlign: 'center', marginTop: 6 },
  price: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink, textAlign: 'center', marginTop: 20 },
  ease: { fontSize: 13, lineHeight: 19, color: colors.mid, textAlign: 'center', marginTop: 3 },
  btn: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 12 },
  btnTxt: { fontSize: 15.5, fontWeight: '800', textAlign: 'center' },
  go: { marginTop: 4, backgroundColor: colors.red },
  goTxt: { color: colors.onRed },
  no: { marginTop: 8, backgroundColor: colors.line2 },
  noTxt: { color: colors.ink },
}));
