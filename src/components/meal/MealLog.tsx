/**
 * 식단 기록(12/23) — 식단 탭 안에서 바로 적는다. 예전 '오늘 먹은 것'(사진으로 기록 화면이 따로)과 글로 적기를 하나로 합쳤다.
 *  · 한 칸에 글로 적거나(김치찌개, 밥 1공기) 카메라를 눌러 사진으로 — 둘 다 같은 확인 시트(MealEditor)로 이어진다.
 *    글은 서버 표로 계산하고(AI 없음 · 누구나), 사진 읽기는 맥스.
 *  · 하루 네 끼가 한 목록이고 한 끼만 펼친다(12/27 대표가 고른 시안 B). 처음엔 지금 시각의 끼니가 펼쳐져 있다.
 *    적는 칸은 늘 펼친 끼니 안에 하나뿐이고, 적은 것은 그 아래에 쌓인다(적을 때마다 칸이 밀려 내려가지 않는다). 전에는 끼니 고르는 버튼 · 적는 칸 · 끼니 카드 넷이 따로라 첫 화면에 같은 힘의 상자가 11개였다.
 *  · 닫힌 줄은 한 줄이다. 적었으면 음식과 열량, 안 적었으면 '기록 없음'(짜 둔 식단을 여기 보이면 이미 적은 것으로 읽힌다).
 *  · 날짜를 앞뒤로 넘겨 지난 날도 보고 채운다. 펼친 끼니의 기록 줄을 누르면 고치기 · 지우기.
 *  · '내 식단'에 그 끼니가 적혀 있고 아직 기록이 없으면, 흰 버튼 한 번으로 그대로 기록한다(오늘만).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE, haptic } from '../../ui';
import { showAlert } from '../../utils/alert';
import { saySorry, sorryMeal } from '../../utils/sorry';
import { useAppStore } from '../../stores/appStore';
import { useGuideSpots } from '../../stores/guideStore';
import {
  MEAL_SLOTS, lookupTextResult, mealClock, mealOfNow, saveMeal, splitFoods, updateMeal,
} from '../../services/mealService';
import { queueMealSave, removeMealEverywhere } from '../../services/mealSync';
import { localDate } from '../../services/workoutService';
import { fmtDateKo } from '../../utils/stats';
import type { DietPlan, MealEntryItem, MealRecord } from '../../types';
import { t, tr } from '../../i18n';
import { MealEditor, type MealDraft } from './MealEditor';
import { PlanLock } from '../PlanMark';
import { barcodeCameraAvailable } from '../scan/BarcodeCamera';
import { barcodeEnabled } from '../../services/barcode';
import { matchMyFood } from '../../utils/myFoods';
import { MEAL_ITEMS_MAX } from '../../utils/mealText';
import { menuInTable } from '../../data/basicMenus';
import { myFoodsNow, openMyFoods, setRecipeSeed, useMyFoods } from '../../services/myFoods';

/** 며칠 전까지 넘겨 볼 수 있나 — 기기에 들고 있는 기록 범위 안에서 */
const BACK_DAYS = 30;

export function shiftDate(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + delta));
}
const slotOf = (tt: string): string => ((MEAL_SLOTS as readonly string[]).includes(tt) ? tt : '간식');

export function MealLog({ uid, date, onDate, canPhoto, plan, canReuse, onWrite }: {
  uid: string;
  date: string;
  onDate: (d: string) => void;
  canPhoto: boolean;
  plan: DietPlan | null;
  /** 다시 담을 지난 기록이 있는지 — 있을 때만 '최근 먹은 것'을 보인다 */
  canReuse?: boolean;
  /** 적는 칸에 키보드가 떴다 — 펼친 끼니 칸이 이 목록 맨 위에서 얼마나 내려와 있는지 알린다(화면이 그만큼 올린다) */
  onWrite?: (y: number) => void;
}) {
  useThemeMode();
  const guideSpot = useGuideSpots();
  const router = useRouter();
  const meals = useAppStore((s) => s.meals);
  const addMeal = useAppStore((s) => s.addMeal);
  const today = localDate();
  const isToday = date === today;
  const [slot, setSlot] = useState<string>(() => mealOfNow());
  const [text, setText] = useState('');
  /** 음식값을 찾는 중 — 적은 글이면 보내기 버튼, 내 식단이면 '이대로 먹었어요'가 돈다 */
  const [busy, setBusy] = useState<'text' | 'plan' | null>(null);
  const [draft, setDraft] = useState<MealDraft | null>(null);
  const [editing, setEditing] = useState<MealRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<TextInputInstance>(null);
  /** 폭 320 폰에서는 카메라 옆 '맥스'를 빼고 큰 글자도 조금만 키운다 — 안내 글이 끝까지 안 들어갔다. 카메라를 누르면 구독 안내가 말해 준다 */
  const narrow = useWindowDimensions().width < 350;
  /** 확인 시트를 연 날 — 자정 앞에 연 시트를 자정 뒤에 눌러도 그날 기록으로(12/25) */
  const day = useRef(date);
  /** 저장 중 — 버튼이 흐려지기 전에 두 번 눌려도 한 번만 저장한다 */
  const lock = useRef(false);

  // 끼니는 '지금 시각'의 것으로 — 아침에 탭을 열어 둔 채 저녁에 적으면 '아침'에 들어갔다(12/24).
  // 직접 고른 끼니는 30분 동안 그대로 두고, 그 뒤 이 화면에 돌아오면 지금 끼니로 다시 맞춘다
  const pickedAt = useRef(0);
  const pickSlot = (m: string) => { pickedAt.current = Date.now(); setSlot(m); };
  const syncSlot = useCallback(() => { if (Date.now() - pickedAt.current > 30 * 60_000) setSlot(mealOfNow()); }, []);
  useFocusEffect(syncSlot);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') syncSlot(); });
    return () => sub.remove();
  }, [syncSlot]);
  /** 초안으로 넘어간 글 — 기록하지 않고 닫으면 입력 칸에 되돌린다 */
  const typed = useRef('');

  const dayMeals = useMemo(
    () => meals.filter((m) => m.date === date && m.userId === uid).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)),
    [meals, date, uid],
  );
  const bySlot = (sl: string) => dayMeals.filter((m) => slotOf(m.t) === sl);

  const close = () => { setDraft(null); setEditing(null); };
  /** 기록하지 않고 닫기 — 적었던 글을 입력 칸에 되돌린다(X 한 번에 적은 것이 사라졌다, 12/24) */
  const dismiss = () => { if (typed.current && !text.trim()) setText(typed.current); typed.current = ''; close(); };

  // 사진 기록 · 식사 가이드 화면에 넘기는 자리 — 여기서 고른 끼니와 보고 있는 날에 담긴다
  const dest = `slot=${encodeURIComponent(slot)}&date=${date}`;
  const mineCount = useMyFoods(uid).length;
  useEffect(() => { void openMyFoods(uid); }, [uid]);
  // 바코드로 담기(12/24) — 카메라 모듈이 든 빌드이고 서버가 켜져 있을 때만 버튼이 보인다(serverConfig/barcode)
  const [barcodeOn, setBarcodeOn] = useState(false);
  useEffect(() => {
    if (!barcodeCameraAvailable) return;
    let live = true;
    void barcodeEnabled().then((on) => { if (live) setBarcodeOn(on); });
    return () => { live = false; };
  }, []);

  async function submitText(src?: string, toSlot?: string) {
    const names = splitFoods(src ?? text);
    if (!names.length || busy) return;
    // 한 끼에 담기는 수를 넘으면 먼저 알린다 — 전에는 13번째부터 말없이 빠졌다(12/25). 적은 글은 칸에 그대로 둔다
    if (names.length > MEAL_ITEMS_MAX) {
      haptic.warn();
      showAlert(t('한 번에 {n}개까지 기록돼요', { n: MEAL_ITEMS_MAX }), '음식을 줄이거나 두 번에 나눠 기록해 주세요.');
      return;
    }
    day.current = date;
    setBusy(src ? 'plan' : 'text');
    try {
      // 만들어 둔 내 음식 이름이면 그 값으로(12/25), 나머지만 서버 음식표로 — 적은 순서를 지킨다
      const mine = names.map((n) => matchMyFood(n, myFoodsNow(uid)));
      // 전에 권한 식단에는 음식표에 없는 이름이 남아 있다 — 표에 있는 이름으로 찾는다(12/27)
      const rest = names.filter((_, i) => !mine[i]).map((n) => (src ? menuInTable(n) : n));
      const { items: looked, failed } = rest.length ? await lookupTextResult(rest) : { items: [], failed: false };
      // 서버가 한 줄을 두 음식으로 나누면 줄 수가 달라진다 — 그때는 내 음식을 앞에 모은다
      const items = looked.length === rest.length ? mine.map((x) => x ?? looked.shift()!) : [...mine.filter((x): x is MealEntryItem => !!x), ...looked];
      haptic.select();
      setEditing(null);
      typed.current = src ? '' : text;
      setDraft({ slot: toSlot ?? slot, items, ...(failed ? { failed: true } : {}) });
      if (!src) setText('');
    } finally {
      setBusy(null);
    }
  }

  /** 사진으로 기록 — 찍기 · 확인 · 한도 안내는 사진 기록 화면(app/meal.tsx)이 맡는다. 맥스가 아니면 구독 안내로 */
  function takePhoto() {
    if (busy) return;
    router.push((canPhoto ? `/meal?${dest}` : '/subscribe?f=photo_meal') as never);
  }

  async function save(sl: string, items: MealEntryItem[]) {
    if (saving || lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      const { record, queued } = editing
        ? await updateMeal(editing, sl, items)
        : await saveMeal(uid, sl, items, draft?.fromPhoto ? 'photo' : 'manual', day.current);
      addMeal(record);
      haptic.success();
      typed.current = '';
      close();
      // 서버에 못 올렸으면 기기 대기열에 넣는다 — 식단 탭을 열 때 · 연결이 돌아오면 다시 올린다(services/mealSync)
      if (queued) { queueMealSave(record); saySorry('mealHold'); }
    } catch (e) {
      haptic.error();
      // 규칙 거절은 다시 눌러도 같다 — 연결 탓으로 안내하지 않는다
      sorryMeal(e);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  function askDelete() {
    const m = editing;
    if (!m) return;
    showAlert('이 기록을 지울까요?', t('{t} · {n}kcal', { t: m.t, n: m.kcal }), [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기', style: 'destructive',
        onPress: () => {
          close();
          removeMealEverywhere(m)
            .then((r) => { if (r === 'queued') showAlert('지웠어요', '연결이 돌아오면 서버에서도 지워요.'); })
            .catch(() => saySorry('mealDel'));
        },
      },
    ]);
  }

  function openEdit(m: MealRecord) {
    haptic.select();
    setEditing(m);
    setDraft({ slot: slotOf(m.t), items: m.items, editing: true, fromPhoto: m.src === 'photo', when: t('{d} {c} 기록', { d: fmtDateKo(m.date), c: mealClock(m) }) });
  }

  const canBack = date > shiftDate(today, -BACK_DAYS);
  /** 그 끼니에 짜 둔 식단 — 오늘이고 아직 기록이 없을 때만 권한다 */
  const plannedOf = (sl: string) => (isToday && !bySlot(sl).length ? plan?.meals.find((m) => m.t.trim() === sl && m.m.trim())?.m : undefined);
  // 부대 급식은 메뉴가 아니라 '얼마나 받나'가 계획이다(1/2, utils/messPlan.ts) — 그 줄도 같이 보인다
  const howOf = (sl: string) => (plan?.food === 'mess' ? plan.meals.find((m) => m.t.trim() === sl)?.k : undefined);
  const kcalOf = (list: MealRecord[]) => t('{n}kcal', { n: list.reduce((a, m) => a + m.kcal, 0).toLocaleString() });

  /** 닫힌 끼니를 누르면 그 끼니를 펼친다. 적을 일만 남은 끼니(기록도 짜 둔 식단도 없음)면 바로 적게 키보드를 띄운다 */
  function openSlot(sl: string) {
    pickSlot(sl);
    if (!bySlot(sl).length && !plannedOf(sl)) setTimeout(() => input.current?.focus(), 60);
  }

  // 적는 칸은 펼친 끼니를 따라 아래로 내려간다(저녁 · 간식) — 키보드가 뜨면 그 끼니 칸이 가리지 않게 화면에 알린다
  const openY = useRef(0);
  useEffect(() => {
    let tm: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(tm);
      tm = setTimeout(() => { if (input.current?.isFocused()) onWrite?.(openY.current); }, 60);
    });
    return () => { clearTimeout(tm); sub.remove(); };
  }, [onWrite]);

  const way = (icon: 'search' | 'time-outline' | 'bookmark-outline' | 'barcode-outline', label: string, path: string) => (
    <PressableScale key={path} haptic="select" style={s.way} onPress={() => router.push(path as never)} accessibilityRole="button">
      <Ionicons name={icon} size={15} color={colors.mid} />
      <Text style={s.wayTxt} numberOfLines={1}>{label}</Text>
    </PressableScale>
  );

  return (
    <View>
      {/* 날짜 — 지난 날도 넘겨 보고 채운다 */}
      <View style={s.dateRow}>
        <PressableScale style={[s.arrow, !canBack && s.arrowOff]} disabled={!canBack} onPress={() => onDate(shiftDate(date, -1))}
          accessibilityRole="button" accessibilityLabel={t('전날')}>
          <Ionicons name="chevron-back" size={18} color={colors.mid} />
        </PressableScale>
        <PressableScale style={s.dateMid} onPress={() => onDate(today)} disabled={isToday} dimDisabled={false} accessibilityRole="button" accessibilityLabel={t('오늘로')}>
          <Text style={s.dateTxt}>{fmtDateKo(date)}</Text>
          <Text style={s.dateSub}>{isToday ? '오늘' : date === shiftDate(today, -1) ? '어제 · 누르면 오늘로' : '누르면 오늘로'}</Text>
        </PressableScale>
        <PressableScale style={[s.arrow, isToday && s.arrowOff]} disabled={isToday} onPress={() => onDate(shiftDate(date, 1))}
          accessibilityRole="button" accessibilityLabel={t('다음 날')}>
          <Ionicons name="chevron-forward" size={18} color={colors.mid} />
        </PressableScale>
      </View>

      {MEAL_SLOTS.map((sl) => {
        const list = bySlot(sl);
        if (sl !== slot) {
          return (
            <PressableScale key={sl} haptic="select" scaleTo={PRESS_SCALE.card} style={s.shut} onPress={() => openSlot(sl)}
              accessibilityRole="button" accessibilityState={{ expanded: false }} accessibilityLabel={list.length ? undefined : t('{sl}에 적기', { sl })}>
              <Text style={s.shutName}>{sl}</Text>
              <Text style={[s.shutTxt, list.length > 0 && s.shutDone]} numberOfLines={1}>{list.length ? list.flatMap((m) => m.items.map((i) => tr(i.n))).join(', ') : '기록 없음'}</Text>
              {list.length ? <Text style={s.kcal}>{kcalOf(list)}</Text> : null}
              <Ionicons name={list.length ? 'chevron-down' : 'add'} size={list.length ? 14 : 18} color={colors.muted} />
            </PressableScale>
          );
        }
        const planned = plannedOf(sl);
        return (
          <View key={sl} ref={guideSpot('diet-log')} style={s.open} collapsable={false} onLayout={(e) => { openY.current = e.nativeEvent.layout.y; }}>
            <View style={s.openHead}>
              <Text style={s.openName} accessibilityRole="header">{sl}</Text>
              {planned ? <Text style={s.planK}>내 식단</Text> : null}
              {list.length > 1 ? <Text style={s.openKcal}>{kcalOf(list)}</Text> : null}
            </View>
            {planned ? (
              <View style={s.plan}>
                <Text style={[s.planM, tr(planned).length > 20 && s.planLong]} numberOfLines={6}>{planned}{howOf(sl) ? <Text style={s.planHow}>{`\n${howOf(sl)}`}</Text> : null}</Text>
                <PressableScale style={s.planBtn} onPress={() => void submitText(planned, sl)} disabled={!!busy}
                  accessibilityRole="button" accessibilityLabel={t('내 식단대로 기록: {m}', { m: planned })}>
                  <Text style={[s.planBtnTxt, busy === 'plan' && { opacity: 0 }]}>이대로 먹었어요</Text>
                  {busy === 'plan' ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.bg} /> : null}
                </PressableScale>
              </View>
            ) : null}
            {/* 적는 칸 — 글 또는 사진. 빈 칸이 고치는 곳으로 보이지 않게, 이미 적은 끼니에서는 '더 먹었다면'으로 말한다
                'diet-photo' — 사진 읽기가 되는 요금제(MAX)일 때만 단다. 둘러보기가 이 자리로 사진 글을 고른다(src/utils/tour.ts) */}
            <View ref={canPhoto ? guideSpot('diet-photo') : undefined} style={s.field} collapsable={false}>
              <TextInput
                ref={input}
                value={text}
                onChangeText={setText}
                placeholder={list.length ? t('더 먹었다면 여기에') : planned ? t('다르게 먹었다면 여기에') : t('예: 김치찌개, 계란 2개')}
                placeholderTextColor={colors.muted}
                style={s.input}
                maxFontSizeMultiplier={narrow ? 1.1 : undefined}
                returnKeyType="done"
                onSubmitEditing={() => void submitText()}
                editable={!busy}
                accessibilityLabel={t('먹은 것 적기')}
              />
              {text.trim() ? (
                <PressableScale style={s.send} onPress={() => void submitText()} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t('기록하기')}>
                  {busy === 'text' ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="arrow-up" size={18} color={colors.bg} />}
                </PressableScale>
              ) : (
                <PressableScale style={s.cam} onPress={() => void takePhoto()} disabled={!!busy} accessibilityRole="button"
                  accessibilityLabel={canPhoto ? t('사진으로 기록') : t('사진으로 기록 · MAX 전용')}>
                  <Ionicons name="camera-outline" size={20} color={colors.mid} />
                  {canPhoto ? null : <PlanLock max short />}
                </PressableScale>
              )}
            </View>
            {/* 적은 것 — 적는 칸 아래에 쌓인다. 위에 두면 밤에 간식을 두 번 적은 날 적는 칸이 첫 화면 밖으로 밀렸다(360×780) */}
            {list.map((m) => (
              <PressableScale key={m.createdAt} scaleTo={PRESS_SCALE.card} style={s.rec} onPress={() => openEdit(m)}
                accessibilityRole="button" accessibilityHint={t('누르면 고치거나 지울 수 있어요')}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.recItems} numberOfLines={2}>{m.items.map((i) => tr(i.n)).join(', ')}</Text>
                  <Text style={s.recSub}>{mealClock(m)} · {t('단백질 {p}g', { p: m.p })}{m.src === 'photo' ? t(' · 사진') : ''}</Text>
                </View>
                <Text style={s.kcal}>{kcalOf([m])}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </PressableScale>
            ))}
            {/* 적기 어려울 때 — 메뉴에서 골라 담기(식사 가이드, 12/21) · 지난 기록 다시 담기. 펼친 끼니 · 보고 있는 날에 담긴다 */}
            <View style={s.ways}>
              {way('search', '브랜드 · 음식 골라 담기', `/eat?${dest}`)}
              {canReuse ? way('time-outline', '최근 먹은 것', `/eat?tab=recent&${dest}`) : null}
              {mineCount ? way('bookmark-outline', '내 음식', `/eat?tab=mine&${dest}`) : null}
              {barcodeOn ? way('barcode-outline', '바코드로 담기', `/barcode?${dest}`) : null}
            </View>
          </View>
        );
      })}

      <MealEditor draft={draft} saving={saving} onClose={dismiss} onSave={save} onDelete={editing ? askDelete : undefined}
        onRecipe={(items) => { typed.current = ''; close(); setRecipeSeed({ parts: items }); router.push('/my-food?mode=recipe' as never); }} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 4 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.25 },
  // 좁은 폰 · 큰 글자에서는 날짜와 '어제 · 누르면 오늘로'가 두 줄로 나뉜다
  dateMid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'center', columnGap: 6, minHeight: 44 },
  dateTxt: { fontSize: 15, fontWeight: '700', color: colors.ink },
  dateSub: { fontSize: 12, color: colors.muted },

  // 닫힌 끼니 — 칸 없이 한 줄. 왼쪽 글이 펼친 칸 안쪽 글과 나란하다(칸 여백 14 + 테두리 1)
  shut: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 15 },
  shutName: { fontSize: 14, fontWeight: '700', color: colors.mid, minWidth: 28 },
  shutTxt: { flex: 1, minWidth: 0, fontSize: 13, color: colors.muted },
  shutDone: { color: colors.ink },
  kcal: { fontSize: 13, fontWeight: '700', color: colors.ink },

  // 펼친 끼니
  open: { borderRadius: 22, padding: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2, marginVertical: 4 },
  openHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 8 },
  openName: { fontSize: 18, fontWeight: '800', color: colors.ink },
  openKcal: { marginLeft: 'auto', fontSize: 14, fontWeight: '700', color: colors.ink },
  rec: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginTop: 8 },
  recItems: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  recSub: { fontSize: 11, color: colors.muted, marginTop: 1 },

  // 짜 둔 식단 — 큰 글자 · 좁은 폰에서 글이 눌리면 버튼이 아랫줄로 내려간다. 긴 식단은 더 일찍 내려서 끝까지 보인다(버튼은 안 보이는 것까지 기록하니까)
  planK: { fontSize: 12, fontWeight: '600', color: colors.muted },
  plan: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 10, marginBottom: 12 },
  planHow: { fontSize: 12.5, color: colors.mid, lineHeight: 18 },
  planM: { flexGrow: 1, flexShrink: 1, flexBasis: 120, fontSize: 14, color: colors.ink, lineHeight: 20 },
  planLong: { flexBasis: 150 },
  planBtn: { minHeight: 42, borderRadius: 21, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.ink },
  planBtnTxt: { fontSize: 13, fontWeight: '800', color: colors.bg },

  field: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderRadius: 18, paddingLeft: 16, paddingRight: 8, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line2 },
  input: { flex: 1, minWidth: 0, minHeight: 52, fontSize: 16, color: colors.ink, padding: 0 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  cam: { minWidth: 44, height: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, marginTop: 4, marginBottom: -6 },
  way: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  wayTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
}));
