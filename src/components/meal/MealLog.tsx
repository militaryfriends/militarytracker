/**
 * 식단 기록(12/23) — 식단 탭 안에서 바로 적는다. 예전 '오늘 먹은 것'(사진으로 기록 화면이 따로)과 글로 적기를 하나로 합쳤다.
 *  · 한 칸에 글로 적거나(김치찌개, 밥 1공기) 카메라를 눌러 사진으로 — 둘 다 같은 확인 시트(MealEditor)로 이어진다.
 *    글은 서버 표로 계산하고(AI 없음 · 누구나), 사진 읽기는 맥스.
 *  · 날짜를 앞뒤로 넘겨 지난 날도 보고 채운다. 그날 기록은 아침 · 점심 · 저녁 · 간식 칸에 먹은 순서(기록 시각)대로 놓인다.
 *  · 기록 줄을 누르면 고치기 · 지우기. 끼니 옆 '+' 는 그 끼니로 바로 적기.
 *  · '내 식단'에 그 끼니가 적혀 있고 아직 기록이 없으면, 한 번 눌러 그대로 기록한다(오늘만).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE, haptic } from '../../ui';
import { showAlert } from '../../utils/alert';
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
import { barcodeCameraAvailable } from '../scan/BarcodeCamera';
import { barcodeEnabled } from '../../services/barcode';
import { matchMyFood } from '../../utils/myFoods';
import { MEAL_ITEMS_MAX } from '../../utils/mealText';
import { myFoodsNow, openMyFoods, setRecipeSeed, useMyFoods } from '../../services/myFoods';

/** 며칠 전까지 넘겨 볼 수 있나 — 기기에 들고 있는 기록 범위 안에서 */
const BACK_DAYS = 30;

export function shiftDate(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + delta));
}
const slotOf = (tt: string): string => ((MEAL_SLOTS as readonly string[]).includes(tt) ? tt : '간식');

/**
 * 시안(12/26, 이 가지에서만) — 대표가 고르기 표 9번 "기록하는 길 줄이기"를 시안부터 보기로 했다. 고르면 하나만 남기고 이 갈래는 지운다.
 *  now 지금 화면 · A 자리는 그대로 두고 글로 적는 칸만 세게 · B 끼니 고르는 버튼을 없애고 지금 끼니 칸에서 바로 적기
 */
export type DietLook = 'now' | 'A' | 'B';

export function MealLog({ uid, date, onDate, canPhoto, plan, canReuse, look = 'now' }: {
  uid: string;
  date: string;
  onDate: (d: string) => void;
  canPhoto: boolean;
  plan: DietPlan | null;
  /** 다시 담을 지난 기록이 있는지 — 있을 때만 '최근 먹은 것'을 보인다 */
  canReuse?: boolean;
  look?: DietLook;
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
  const [busy, setBusy] = useState<'text' | null>(null);
  const [draft, setDraft] = useState<MealDraft | null>(null);
  const [editing, setEditing] = useState<MealRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<TextInputInstance>(null);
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
    setBusy('text');
    try {
      // 만들어 둔 내 음식 이름이면 그 값으로(12/25), 나머지만 서버 음식표로 — 적은 순서를 지킨다
      const mine = names.map((n) => matchMyFood(n, myFoodsNow(uid)));
      const rest = names.filter((_, i) => !mine[i]);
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
      if (queued) { queueMealSave(record); showAlert('기록했어요', '연결이 돌아오면 서버에도 저장돼요.'); }
    } catch (e) {
      haptic.error();
      // 규칙 거절은 다시 눌러도 같다 — 연결 탓으로 안내하지 않는다
      if ((e as { code?: string })?.code === 'permission-denied') showAlert('저장하지 못했어요', '기록 내용을 저장할 수 없는 형식이에요. 음식 수와 칼로리를 확인해 주세요.');
      else showAlert('저장하지 못했어요', '연결을 확인하고 다시 눌러 주세요.');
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
            .catch(() => showAlert('지우지 못했어요', '잠시 후 다시 해 주세요.'));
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

  const editor = (
    <MealEditor draft={draft} saving={saving} onClose={dismiss} onSave={save} onDelete={editing ? askDelete : undefined}
      onRecipe={(items) => { typed.current = ''; close(); setRecipeSeed({ parts: items }); router.push('/my-food?mode=recipe' as never); }} />
  );
  if (look !== 'now') {
    const plannedOf = (sl: string) => (isToday && !bySlot(sl).length ? plan?.meals.find((m) => m.t.trim() === sl && m.m.trim()) : undefined);
    const names = (list: MealRecord[]) => list.flatMap((m) => m.items.map((i) => tr(i.n))).join(', ');
    const kcalOf = (list: MealRecord[]) => t('{n}kcal', { n: list.reduce((a, m) => a + m.kcal, 0).toLocaleString() });
    const openSlot = (sl: string, focus: boolean) => { pickSlot(sl); if (focus) setTimeout(() => input.current?.focus(), 60); };
    const dateBar = (
      <View style={q.dateRow}>
        <PressableScale style={[q.arrow, !canBack && s.arrowOff]} disabled={!canBack} onPress={() => onDate(shiftDate(date, -1))} accessibilityRole="button" accessibilityLabel={t('전날')}>
          <Ionicons name="chevron-back" size={18} color={colors.mid} />
        </PressableScale>
        <PressableScale style={q.dateMid} onPress={() => onDate(today)} disabled={isToday} dimDisabled={false} accessibilityRole="button" accessibilityLabel={t('오늘로')}>
          <Text style={q.dateTxt}>{fmtDateKo(date)}</Text>
          <Text style={q.dateSub}>{isToday ? '오늘' : date === shiftDate(today, -1) ? '어제 · 누르면 오늘로' : '누르면 오늘로'}</Text>
        </PressableScale>
        <PressableScale style={[q.arrow, isToday && s.arrowOff]} disabled={isToday} onPress={() => onDate(shiftDate(date, 1))} accessibilityRole="button" accessibilityLabel={t('다음 날')}>
          <Ionicons name="chevron-forward" size={18} color={colors.mid} />
        </PressableScale>
      </View>
    );
    const hint = bySlot(slot).length ? t('더 먹었다면 여기에') : plannedOf(slot) ? t('다르게 먹었다면 여기에') : t('예: 김치찌개, 계란 2개');
    const field = (
      <View ref={canPhoto ? guideSpot('diet-photo') : undefined} style={q.field} collapsable={false}>
        <TextInput ref={input} value={text} onChangeText={setText} placeholder={hint} placeholderTextColor={colors.muted} style={q.input}
          returnKeyType="done" onSubmitEditing={() => void submitText()} editable={!busy} accessibilityLabel={t('먹은 것 적기')} />
        {text.trim() ? (
          <PressableScale style={q.send} onPress={() => void submitText()} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t('기록하기')}>
            {busy === 'text' ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="arrow-up" size={18} color={colors.bg} />}
          </PressableScale>
        ) : (
          <PressableScale style={q.cam} onPress={() => void takePhoto()} disabled={!!busy} accessibilityRole="button" accessibilityLabel={canPhoto ? t('사진으로 기록') : t('사진으로 기록 · 맥스 요금제')}>
            <Ionicons name="camera-outline" size={20} color={colors.mid} />
            {canPhoto ? null : <Text style={q.camTxt}>맥스</Text>}
          </PressableScale>
        )}
      </View>
    );
    const way = (icon: 'search' | 'time-outline' | 'bookmark-outline' | 'barcode-outline', label: string, path: string) => (
      <PressableScale key={path} haptic="select" style={q.way} onPress={() => router.push(path as never)} accessibilityRole="button">
        <Ionicons name={icon} size={15} color={colors.mid} />
        <Text style={q.wayTxt} numberOfLines={1}>{label}</Text>
      </PressableScale>
    );
    const ways = (
      <View style={q.ways}>
        {way('search', '브랜드 · 음식 골라 담기', `/eat?${dest}`)}
        {canReuse ? way('time-outline', '최근 먹은 것', `/eat?tab=recent&${dest}`) : null}
        {mineCount ? way('bookmark-outline', '내 음식', `/eat?tab=mine&${dest}`) : null}
        {barcodeOn ? way('barcode-outline', '바코드로 담기', `/barcode?${dest}`) : null}
      </View>
    );
    const recBody = (m: MealRecord) => (
      <>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.recItems} numberOfLines={2}>{m.items.map((i) => tr(i.n)).join(', ')}</Text>
          <Text style={s.recSub}>{mealClock(m)} · {t('단백질 {p}g', { p: m.p })}{m.src === 'photo' ? t(' · 사진') : ''}</Text>
        </View>
        <Text style={s.recKcal}>{t('{n}kcal', { n: m.kcal.toLocaleString() })}</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.muted} />
      </>
    );
    const planRow = (sl: string, text0: string, label: boolean) => (
      <View style={q.plan}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {label ? <Text style={q.planK}>내 식단</Text> : null}
          <Text style={q.planM} numberOfLines={3}>{text0}</Text>
        </View>
        <PressableScale style={q.planBtn} onPress={() => void submitText(text0, sl)} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t('내 식단대로 기록: {m}', { m: text0 })}>
          <Text style={q.planBtnTxt}>이대로 먹었어요</Text>
        </PressableScale>
      </View>
    );

    if (look === 'A') {
      const planned = plannedOf(slot);
      const eaten = MEAL_SLOTS.flatMap((sl) => bySlot(sl).map((m, k) => ({ m, name: k ? '' : sl })));
      return (
        <View>
          {dateBar}
          <View ref={guideSpot('diet-log')} style={q.cardA} collapsable={false}>
            <View style={q.tabs} accessibilityRole="radiogroup">
              {MEAL_SLOTS.map((m) => (
                <PressableScale key={m} haptic="select" style={q.tab} onPress={() => pickSlot(m)} accessibilityRole="radio" accessibilityState={{ selected: slot === m }}>
                  <View style={q.tabIn}>
                    <Text style={[q.tabTxt, slot === m && q.tabOn]}>{m}</Text>
                    {bySlot(m).length ? <Ionicons name="checkmark" size={13} color={slot === m ? colors.ink : colors.mid} /> : null}
                  </View>
                  <View style={[q.tabBar, slot === m && q.tabBarOn]} />
                </PressableScale>
              ))}
            </View>
            {planned ? planRow(slot, planned.m, true) : null}
            {field}
            {ways}
          </View>
          {eaten.length ? (
            <View style={q.listA}>
              {eaten.map(({ m, name }, i) => (
                <PressableScale key={m.createdAt} scaleTo={PRESS_SCALE.card} style={[q.eaten, i > 0 && q.rowLine]} onPress={() => openEdit(m)} accessibilityRole="button" accessibilityHint={t('누르면 고치거나 지울 수 있어요')}>
                  <Text style={q.eatenName}>{name}</Text>
                  {recBody(m)}
                </PressableScale>
              ))}
            </View>
          ) : null}
          {editor}
        </View>
      );
    }

    return (
      <View>
        {dateBar}
        {MEAL_SLOTS.map((sl) => {
          const list = bySlot(sl);
          const planned = plannedOf(sl);
          if (slot !== sl) {
            return (
              <PressableScale key={sl} haptic="select" scaleTo={PRESS_SCALE.card} style={q.shut} onPress={() => openSlot(sl, !list.length && !planned)}
                accessibilityRole="button" accessibilityLabel={t('{sl}에 적기', { sl })}>
                <Text style={q.shutName}>{sl}</Text>
                <Text style={[q.shutTxt, list.length > 0 && q.shutDone]} numberOfLines={1}>{list.length ? names(list) : '기록 없음'}</Text>
                {list.length ? <Text style={q.shutKcal}>{kcalOf(list)}</Text> : null}
                <Ionicons name={list.length ? 'chevron-down' : 'add'} size={list.length ? 14 : 18} color={colors.muted} />
              </PressableScale>
            );
          }
          return (
            <View key={sl} ref={guideSpot('diet-log')} style={q.open} collapsable={false}>
              <View style={q.openHead}>
                <Text style={q.openName}>{sl}</Text>
                {planned ? <Text style={q.planK}>내 식단</Text> : null}
                {list.length > 1 ? <Text style={q.openKcal}>{kcalOf(list)}</Text> : null}
              </View>
              {list.map((m) => (
                <PressableScale key={m.createdAt} scaleTo={PRESS_SCALE.card} style={q.rec} onPress={() => openEdit(m)} accessibilityRole="button" accessibilityHint={t('누르면 고치거나 지울 수 있어요')}>
                  {recBody(m)}
                </PressableScale>
              ))}
              {planned ? planRow(sl, planned.m, false) : null}
              {field}
              {ways}
            </View>
          );
        })}
        {editor}
      </View>
    );
  }

  return (
    <View>
      {/* 날짜 — 지난 날도 넘겨 보고 채운다 */}
      <View style={s.dateRow}>
        <PressableScale style={[s.arrow, !canBack && s.arrowOff]} disabled={!canBack} hitSlop={8} onPress={() => onDate(shiftDate(date, -1))}
          accessibilityRole="button" accessibilityLabel={t('전날')}>
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
        </PressableScale>
        <PressableScale style={s.dateMid} onPress={() => onDate(today)} disabled={isToday} dimDisabled={false} accessibilityRole="button" accessibilityLabel={t('오늘로')}>
          <Text style={s.dateTxt}>{fmtDateKo(date)}</Text>
          <Text style={s.dateSub}>{isToday ? '오늘' : date === shiftDate(today, -1) ? '어제 · 누르면 오늘로' : '누르면 오늘로'}</Text>
        </PressableScale>
        <PressableScale style={[s.arrow, isToday && s.arrowOff]} disabled={isToday} hitSlop={8} onPress={() => onDate(shiftDate(date, 1))}
          accessibilityRole="button" accessibilityLabel={t('다음 날')}>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </PressableScale>
      </View>

      {/* 적는 칸 — 글 또는 사진 */}
      <View ref={guideSpot('diet-log')} style={s.composer} collapsable={false}>
        <View style={s.slotRow} accessibilityRole="radiogroup">
          {MEAL_SLOTS.map((m) => (
            <PressableScale key={m} haptic="select" style={[s.slotChip, slot === m && s.slotOn]} onPress={() => pickSlot(m)}
              accessibilityRole="radio" accessibilityState={{ selected: slot === m }}>
              <Text style={[s.slotTxt, slot === m && s.slotTxtOn]}>{m}</Text>
            </PressableScale>
          ))}
        </View>
        {/* 'diet-photo' — 사진 읽기가 되는 요금제(맥스)일 때만 단다. 둘러보기가 이 자리로 사진 글을 고른다(src/utils/tour.ts) */}
        <View ref={canPhoto ? guideSpot('diet-photo') : undefined} style={s.inputRow} collapsable={false}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            placeholder={t('예: 김치찌개, 계란 2개')}
            placeholderTextColor={colors.placeholder}
            style={s.input}
            returnKeyType="done"
            onSubmitEditing={() => void submitText()}
            editable={!busy}
            accessibilityLabel={t('먹은 것 적기')}
          />
          {text.trim() ? (
            <PressableScale style={[s.iconBtn, s.sendBtn]} onPress={() => void submitText()} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t('기록하기')}>
              {busy === 'text' ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="arrow-up" size={18} color={colors.bg} />}
            </PressableScale>
          ) : (
            <PressableScale style={s.iconBtn} onPress={() => void takePhoto()} disabled={!!busy} accessibilityRole="button"
              accessibilityLabel={canPhoto ? t('사진으로 기록') : t('사진으로 기록 · 맥스 요금제')}>
              <Ionicons name="camera-outline" size={20} color={colors.ink} />
            </PressableScale>
          )}
        </View>
        <Text style={s.hint}>
          {canPhoto ? '쉼표로 여러 개를 한 번에 적어요. 숫자는 추정값이에요.'
            : '쉼표로 여러 개를 한 번에. 카메라(사진으로 기록)는 맥스 요금제예요. 숫자는 추정값이에요.'}
        </Text>
        {/* 적기 어려울 때 — 메뉴에서 골라 담기(식사 가이드, 12/21) · 지난 기록 다시 담기. 위에서 고른 끼니 · 보고 있는 날에 담긴다 */}
        <View style={s.pickRow}>
          <PressableScale haptic="select" style={s.pickBtn} onPress={() => router.push(`/eat?${dest}` as never)} accessibilityRole="button">
            <Ionicons name="search" size={15} color={colors.ink} />
            <Text style={s.pickTxt} numberOfLines={1}>브랜드 · 음식 골라 담기</Text>
          </PressableScale>
          {canReuse ? (
            <PressableScale haptic="select" style={s.pickBtn} onPress={() => router.push(`/eat?tab=recent&${dest}` as never)} accessibilityRole="button">
              <Ionicons name="time-outline" size={15} color={colors.ink} />
              <Text style={s.pickTxt} numberOfLines={1}>최근 먹은 것</Text>
            </PressableScale>
          ) : null}
          {mineCount ? (
            <PressableScale haptic="select" style={s.pickBtn} onPress={() => router.push(`/eat?tab=mine&${dest}` as never)} accessibilityRole="button">
              <Ionicons name="bookmark-outline" size={15} color={colors.ink} />
              <Text style={s.pickTxt} numberOfLines={1}>내 음식</Text>
            </PressableScale>
          ) : null}
          {barcodeOn ? (
            <PressableScale haptic="select" style={s.pickBtn} onPress={() => router.push(`/barcode?${dest}` as never)} accessibilityRole="button">
              <Ionicons name="barcode-outline" size={15} color={colors.ink} />
              <Text style={s.pickTxt} numberOfLines={1}>바코드로 담기</Text>
            </PressableScale>
          ) : null}
        </View>
      </View>

      {/* 끼니별 기록 */}
      {MEAL_SLOTS.map((sl) => {
        const list = bySlot(sl);
        const kcal = list.reduce((a, m) => a + m.kcal, 0);
        const planned = isToday && !list.length ? plan?.meals.find((m) => m.t.trim() === sl && m.m.trim()) : undefined;
        return (
          <View key={sl} style={s.slotCard}>
            <View style={s.slotHead}>
              <Text style={s.slotName}>{sl}</Text>
              <Text style={s.slotKcal}>{list.length ? t('{n}kcal', { n: kcal.toLocaleString() }) : ''}</Text>
              <View style={{ flex: 1 }} />
              <PressableScale style={s.plus} hitSlop={8} onPress={() => { setSlot(sl); input.current?.focus(); }}
                accessibilityRole="button" accessibilityLabel={t('{sl}에 적기', { sl })}>
                <Ionicons name="add" size={18} color={colors.ink} />
              </PressableScale>
            </View>
            {list.map((m) => (
              <PressableScale key={m.createdAt} scaleTo={PRESS_SCALE.card} style={s.rec} onPress={() => openEdit(m)}
                accessibilityRole="button" accessibilityHint={t('누르면 고치거나 지울 수 있어요')}>
                <Text style={s.recTime} numberOfLines={1}>{mealClock(m)}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.recItems} numberOfLines={2}>{m.items.map((i) => tr(i.n)).join(', ')}</Text>
                  <Text style={s.recSub}>{t('단백질 {p}g', { p: m.p })}{m.src === 'photo' ? t(' · 사진') : ''}</Text>
                </View>
                <Text style={s.recKcal}>{t('{n}kcal', { n: m.kcal.toLocaleString() })}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </PressableScale>
            ))}
            {planned ? (
              <PressableScale scaleTo={PRESS_SCALE.card} style={s.planned} onPress={() => void submitText(planned.m, sl)} disabled={!!busy}
                accessibilityRole="button" accessibilityLabel={t('내 식단대로 기록: {m}', { m: planned.m })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.plannedK}>내 식단</Text>
                  <Text style={s.plannedM} numberOfLines={2}>{planned.m}</Text>
                </View>
                <View style={s.plannedBtn}><Text style={s.plannedBtnTxt}>이대로 먹었어요</Text></View>
              </PressableScale>
            ) : !list.length ? <Text style={s.none}>기록 없음</Text> : null}
          </View>
        );
      })}

      {editor}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  arrow: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.25 },
  dateMid: { flex: 1, alignItems: 'center', minHeight: 40, justifyContent: 'center' },
  dateTxt: { fontSize: 15, fontWeight: '800', color: colors.ink },
  dateSub: { fontSize: 11, color: colors.muted, marginTop: 1 },

  composer: { borderRadius: 22, padding: 12, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2, marginBottom: 10 },
  slotRow: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  slotChip: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  slotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  slotTxt: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.bg },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1, minWidth: 0, minHeight: 46, borderRadius: 16, paddingHorizontal: 14, fontSize: 15, color: colors.ink,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
  },
  iconBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2 },
  sendBtn: { backgroundColor: colors.ink, borderColor: colors.ink },
  hint: { fontSize: 11, color: colors.muted, marginTop: 8, lineHeight: 16 },
  pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  pickBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, borderColor: colors.line2 },
  pickTxt: { fontSize: 12.5, fontWeight: '700', color: colors.ink },

  slotCard: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  slotHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 },
  slotName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  slotKcal: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  plus: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  rec: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  // 폭 고정(38)이면 큰 글자에서 "23:4 / 3"으로 갈렸다(12/25 에뮬레이터 411 · 글자 1.3) — 글자만큼 늘어나게
  recTime: { fontSize: 11.5, fontWeight: '700', color: colors.muted, minWidth: 38 },
  recItems: { fontSize: 13.5, color: colors.ink, lineHeight: 19 },
  recSub: { fontSize: 11, color: colors.muted, marginTop: 1 },
  recKcal: { fontSize: 13, fontWeight: '700', color: colors.ink },
  none: { fontSize: 12, color: colors.muted, paddingBottom: 4 },
  planned: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  plannedK: { fontSize: 11, fontWeight: '800', color: colors.muted },
  plannedM: { fontSize: 13, color: colors.mid, lineHeight: 18, marginTop: 1 },
  plannedBtn: { borderWidth: 1, borderColor: colors.ink, borderRadius: 16, paddingHorizontal: 11, minHeight: 32, justifyContent: 'center' },
  plannedBtnTxt: { fontSize: 12, fontWeight: '800', color: colors.ink },
}));

/** 시안 A · B 의 모양 */
const q = themed(() => StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 4 },
  arrow: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  dateMid: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6, minHeight: 40, paddingTop: 9 },
  dateTxt: { fontSize: 15, fontWeight: '700', color: colors.ink },
  dateSub: { fontSize: 12, color: colors.muted },

  field: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderRadius: 18, paddingLeft: 16, paddingRight: 8, backgroundColor: colors.panel3, borderWidth: 1, borderColor: colors.line2 },
  input: { flex: 1, minWidth: 0, minHeight: 52, fontSize: 16, color: colors.ink, padding: 0 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  cam: { minWidth: 44, height: 44, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  camTxt: { fontSize: 11, fontWeight: '600', color: colors.muted },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, marginTop: 4, marginBottom: -6 },
  way: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  wayTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },

  rec: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },

  // A — 위 칸은 고른 끼니 하나, 아래는 먹은 것만
  cardA: { borderRadius: 22, paddingHorizontal: 14, paddingBottom: 12, paddingTop: 4, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2, marginBottom: 10 },
  tabs: { flexDirection: 'row', marginBottom: 10 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  tabIn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tabTxt: { fontSize: 14, fontWeight: '600', color: colors.muted },
  tabOn: { fontWeight: '800', color: colors.ink },
  tabBar: { position: 'absolute', bottom: 3, width: 22, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  tabBarOn: { backgroundColor: colors.ink },
  listA: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4, backgroundColor: colors.panel },
  eaten: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10 },
  eatenName: { fontSize: 13, fontWeight: '700', color: colors.mid, minWidth: 26 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },

  // B — 닫힌 끼니는 한 줄(칸 없음), 지금 끼니만 칸으로 연다
  shut: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 15 },
  shutName: { fontSize: 14, fontWeight: '700', color: colors.mid, minWidth: 28 },
  shutTxt: { flex: 1, minWidth: 0, fontSize: 13, color: colors.muted },
  shutDone: { color: colors.ink },
  shutKcal: { fontSize: 13, fontWeight: '700', color: colors.ink },
  open: { borderRadius: 22, padding: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2, marginVertical: 4 },
  openHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 8 },
  openName: { fontSize: 18, fontWeight: '800', color: colors.ink },
  openKcal: { marginLeft: 'auto', fontSize: 14, fontWeight: '700', color: colors.ink },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  planK: { fontSize: 12, fontWeight: '600', color: colors.muted, marginBottom: 2 },
  planM: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  planBtn: { minHeight: 42, borderRadius: 21, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.ink },
  planBtnTxt: { fontSize: 13, fontWeight: '800', color: colors.bg },
}));
