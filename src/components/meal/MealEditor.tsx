/**
 * 먹은 것 한 건을 확인 · 고치는 시트(12/23) — 식단 탭 안에서 뜬다(예전엔 '사진으로 기록' 화면이 따로 있었다).
 *  · 글로 적은 것, 사진에서 읽은 것, 이미 기록한 것을 고칠 때 모두 이 시트를 쓴다.
 *  · 끼니(아침 · 점심 · 저녁 · 간식)를 고르고, 음식마다 이름 · 양 · 칼로리를 고친다. 이름을 고치면 서버 표로 다시 계산한다(AI 없음).
 *  · 칼로리 칸은 직접 고칠 수 있다 — 표에 없는 음식이나 집밥처럼 그램을 맞추기 어려운 음식은 어림한 칼로리만 넣어도 된다.
 *  · 단백질 · 양도 직접 적는다(12/24 테스터: "칼로리만 입력이 되잖아", "그램수도 입력해서 넣을 수 있게") — 양의 ± 는 그대로.
 * 숫자는 모두 '추정'이다.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale } from '../../ui';
import { MEAL_SLOTS, lookupTextResult, relookupItems, sumItems, withQty } from '../../services/mealService';
import { usePopup } from '../../stores/popupStore';
import { useAppStore } from '../../stores/appStore';
import { useAppLocked, useLockStore } from '../../stores/lockStore';
import type { MealEntryItem } from '../../types';
import { withoutNut } from '../../utils/mealNut';
import { isBrandEstimate } from '../../utils/eatGuide';
import { avoidOf, hasAvoid } from '../../utils/myPlan';
import { MEAL_ITEMS_MAX, mealTooBig, readNum } from '../../utils/mealText';
import { fmtQty, isMassUnit as isMass, stepped, switchUnit, unitChoices } from '../../utils/mealUnit';
import { whyText } from '../../utils/moreItem';
import { t, tr } from '../../i18n';
import { doneKey } from '../../hooks/useFieldChain';
import { showAlert } from '../../utils/alert';

export interface MealDraft {
  slot: string;
  items: MealEntryItem[];
  /** 사진에서 읽은 것이면 범위(lo ~ hi)를 같이 보인다 */
  fromPhoto?: boolean;
  /** 고치는 기록이면 '기록 시각' 한 줄 */
  when?: string;
  /** 고치는 기록이면 지우기 버튼 */
  editing?: boolean;
  /** 글로 적었는데 서버에서 값을 못 불러온 초안 — 0kcal 줄 안내가 '표에 없음'이 아니라 '못 불러옴'이 된다 */
  failed?: boolean;
}

/**
 * 화면 안에서만 쓰는 칸 — 저장할 때 뗀다(bare).
 * _k 줄 고유 번호(찾기 결과를 줄 순서가 아니라 이 번호로 꽂는다 — 찾는 사이 다른 줄을 빼면 엉뚱한 줄이 덮였다, 12/25)
 * _d 찾는 중인 새 이름 · _f 값을 못 불러온 줄('표에 없음'이 아니라 '못 불러옴')
 */
type Row = MealEntryItem & { _k: number; _d?: string; _f?: boolean };
let seq = 0;
const keyed = (xs: MealEntryItem[], failed: boolean): Row[] => xs.map((x) => ({ ...x, _k: ++seq, ...(failed ? { _f: true } : {}) }));
const bare = ({ _k: _1, _d: _2, _f: _3, ...x }: Row): MealEntryItem => x;
/**
 * 표에서 못 찾아 0kcal 로 온 줄. 새 서버는 miss 를 붙여 주고, 옛 서버는 '어림 + 0kcal'로 가린다
 * (표에 있는 진짜 0kcal 음식 — 제로콜라 — 은 approx 가 없어 여기 안 걸린다. 전에는 그것도 '식품표에 없는 음식'이라고 했다).
 */
const isMiss = (x: MealEntryItem) => !!x.n.trim() && x.kcal === 0 && (x.miss === true || (x.miss === undefined && x.approx === true));
/** 양을 기본값으로 어림한 줄 */
const isGuess = (x: MealEntryItem) => x.sure === 'low' && !x.approx && !isMiss(x);
const plain = (xs: Row[]) => JSON.stringify(xs.map(bare));

/**
 * 적는 칸 하나 — 적는 동안에는 적던 글을 지키고(그 사이 표에서 찾은 값이 들어와도), 칸을 떠날 때 한 번 넣는다.
 * 전에는 값이 바뀌면 칸을 새로 만들어, 이름을 고치고 바로 양을 적으면 적던 숫자가 사라졌다(12/25).
 */
function Cell({ value, onCommit, onType, ...rest }: Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText' | 'onBlur'> & {
  value: string;
  onCommit: (text: string) => void;
  onType?: (text: string) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const live = useRef<string | null>(null);
  const put = (v: string | null) => { live.current = v; setText(v); };
  // 앱이 잠기면 이 시트가 통째로 숨는다(lockStore). 적다 만 글자는 그때 담아 둬서, 풀고 돌아오면 그대로 있다(12/27)
  const now = useRef({ value, onCommit });
  now.current = { value, onCommit };
  useEffect(() => () => {
    const v = live.current;
    if (useLockStore.getState().locked && v !== null && v !== now.current.value) now.current.onCommit(v);
  }, []);
  return (
    <TextInput {...rest} value={text ?? value}
      onChangeText={(v) => { put(v); onType?.(v); }}
      onBlur={() => { const v = live.current; put(null); if (v !== null && v !== value) onCommit(v); }} />
  );
}

export function MealEditor({ draft, saving, onClose, onSave, onDelete, onRecipe }: {
  draft: MealDraft | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (slot: string, items: MealEntryItem[]) => void;
  onDelete?: () => void;
  /** 이미 기록한 끼니를 내 레시피로 만들기(12/25) — 새로 적는 중에는 보이지 않는다(적던 것이 기록되지 않고 사라지지 않게) */
  onRecipe?: (items: MealEntryItem[]) => void;
}) {
  useThemeMode();
  usePopup(!!draft);
  const insets = useSafeAreaInsets();
  const [slot, setSlot] = useState<string>(MEAL_SLOTS[0]);
  // 못 먹는 음식으로 적어 둔 것이 들어 있으면 그 줄에 알린다 — 땅콩 알레르기 회원이 '땅콩버터 토스트' 를 적어도 아무 말이 없었다(12/31). 저장은 막지 않는다
  const avoid = avoidOf(useAppStore((x) => x.profile?.allergy));
  const [items, setItems] = useState<Row[]>([]);
  // 저장 · 찾기 결과가 늘 최신 줄을 보게 — 고칠 때 이 값을 먼저 바꾸고 화면에 그린다
  const rowsRef = useRef<Row[]>([]);
  const setRows = (fn: (xs: Row[]) => Row[]) => { rowsRef.current = fn(rowsRef.current); setItems(rowsRef.current); };
  /** 표에서 찾는 중인 줄 — 줄 번호 → 찾는 이름과 그 일 */
  const inflight = useRef(new Map<number, { name: string; p: Promise<void> }>());
  /** 이름 칸에 적어 두고 아직 칸을 떠나지 않은 글 */
  const typing = useRef(new Map<number, string>());
  /** [기록하기]를 눌러 찾기가 끝나기를 기다리는 중 */
  const [waiting, setWaiting] = useState(false);
  const locked = useAppLocked();
  const draftRef = useRef(draft);
  draftRef.current = draft;
  /** 열렸을 때의 내용 — 닫을 때 고친 것이 있는지 본다 */
  const opened = useRef('');

  // 시트가 열릴 때마다 그 내용으로 채운다
  useEffect(() => {
    if (!draft) return;
    setSlot(draft.slot);
    inflight.current.clear();
    typing.current.clear();
    setWaiting(false);
    setRows(() => keyed(draft.items, !!draft.failed));
    opened.current = JSON.stringify(draft.items);
  }, [draft]);

  const sum = sumItems(items);
  const keep = items.filter((x) => x.n.trim());
  // 새로 더한 줄에 이름을 적는 중이어도 누를 수 있게(누르면 그 이름부터 찾는다)
  const canSave = items.length > 0;
  const missCount = keep.filter(isMiss).length;
  const guessCount = keep.filter(isGuess).length;
  // 어림 안내는 줄마다 되풀이하지 않는다(12/24: 세 줄이면 세 번 나왔다) — 전부 어림이면 합계 아래 한 번, 일부만이면 그 줄에
  const allGuess = guessCount > 1 && guessCount === keep.length - missCount;

  // 적던 숫자가 빠지지 않게(12/24 에뮬레이터): 칸의 값은 칸을 떠날 때(onEndEditing) 들어가는데, 안드로이드에서
  //  · 뒤로 가기로 키보드만 내리면 칸이 포커스를 놓지 않아 숫자는 보이는데 합계에 안 들어갔고
  //  · 적은 채로 바로 [기록하기]를 눌러도 같은 이유로 그 숫자가 빠진 채 저장될 수 있었다.
  // 키보드가 내려가면 칸도 놓고, 저장은 적던 칸을 먼저 놓은 다음에 한다.
  const slotRef = useRef(slot);
  slotRef.current = slot;
  useEffect(() => {
    // 칸을 옮길 때 자판 종류가 바뀌며 키보드가 잠깐 내려갔다 올라오는 기기가 있다 — 잠깐 뒤에도 내려가 있을 때만 칸을 놓는다
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { if (!Keyboard.isVisible()) Keyboard.dismiss(); }, 150);
    });
    return () => { sub.remove(); if (timer) clearTimeout(timer); };
  }, []);
  function commitThen(run: () => void) {
    // 웹에는 currentlyFocusedInput 이 없다 — 부르면 오류가 나 [기록하기]가 아무 일도 하지 않았다(12/25). 웹은 늘 칸을 놓고 간다
    if (Platform.OS !== 'web' && !TextInput.State.currentlyFocusedInput()) { run(); return; }
    Keyboard.dismiss();
    setTimeout(run, 80);
  }

  /** 적어 두고 칸을 떠나지 않은 이름까지 표에서 찾아 두고, 돌고 있는 찾기가 끝나기를 기다린다. 그 사이 시트가 닫혔으면 false */
  async function settle(): Promise<boolean> {
    const mine = draftRef.current;
    for (const [k, v] of [...typing.current]) void rename(k, v);
    if (inflight.current.size) {
      setWaiting(true);
      while (inflight.current.size) await Promise.all([...inflight.current.values()].map((x) => x.p));
      if (draftRef.current !== mine) return false;
      setWaiting(false);
    }
    return draftRef.current === mine;
  }

  /** 닫기 — 고친 것이 있으면 한 번 묻는다(X · 바깥 누르기 · 뒤로 가기 한 번에 고치던 것이 사라졌다, 12/24) */
  function tryClose() { if (!saving) commitThen(askClose); }
  function askClose() {
    const slotMoved = !!draft?.editing && slotRef.current !== draft.slot;
    if (plain(rowsRef.current) === opened.current && !slotMoved && !inflight.current.size) { onClose(); return; }
    showAlert('고친 내용을 버릴까요?', '닫으면 여기서 고친 양 · 칼로리가 사라져요.', [
      { text: '계속 고치기', style: 'cancel' },
      { text: '버리기', style: 'destructive', onPress: onClose },
    ]);
  }

  /**
   * 기록 — 이름을 고치고 바로 눌렀으면 그 이름을 찾은 다음에 저장한다(옛 음식 값으로 저장되거나, 새로 더한 줄이 말없이 빠졌다, 12/25).
   * 0kcal 로 남은 줄이 있으면 한 번 묻는다(그대로 기록돼 하루 합계가 조용히 낮게 잡혔다, 12/24)
   */
  function trySave() {
    if (saving || waiting) return;
    commitThen(() => { void settle().then((ok) => { if (ok) checkSave(); }); });
  }
  function checkSave() {
    // 숫자만 적고 이름을 비운 줄 — 말없이 빼지 않는다
    const rows = rowsRef.current.filter((x) => x.n.trim());
    if (!rows.length || rowsRef.current.some((x) => !x.n.trim() && (x.kcal > 0 || x.p > 0))) {
      showAlert('이름을 적어 주세요', '이름이 비어 있는 음식이 있어요. 이름을 적거나 그 줄을 빼 주세요.');
      return;
    }
    if (rows.length > MEAL_ITEMS_MAX) {
      showAlert(t('한 번에 {n}개까지 기록돼요', { n: MEAL_ITEMS_MAX }), '음식을 줄이거나 두 번에 나눠 기록해 주세요.');
      return;
    }
    // 서버가 받는 한 끼 범위를 넘으면 저장이 거절된다 — 연결 탓으로 알리지 않고 이유를 말한다(12/25, 골라 담기와 같은 말)
    if (mealTooBig(rows)) {
      showAlert('한 끼로 기록하기엔 너무 커요', t('지금 담은 것은 {kcal}kcal예요. 양을 줄이거나 여러 끼로 나눠 기록해 주세요.', { kcal: sumItems(rows).kcal.toLocaleString() }));
      return;
    }
    const go = () => onSave(slotRef.current, rows.map(bare));
    const zero = rows.filter(isMiss).length;
    if (!zero) { go(); return; }
    showAlert(t('0kcal 음식이 {n}개 있어요', { n: zero }), '그대로 기록하면 그 음식은 오늘 합계에 안 잡혀요.', [
      { text: '칼로리 넣기', style: 'cancel' },
      { text: '그대로 기록', onPress: go },
    ]);
  }

  const edit = (k: number, fn: (x: Row) => Row) => setRows((xs) => xs.map((x) => (x._k === k ? fn(x) : x)));

  /** ± 한 걸음 — 최소 5g · 0.5개. 그보다 적게 직접 적어 둔 양(3g)은 줄일 때 늘어나지 않게 그대로 둔다 */
  function stepQty(k: number, d: 1 | -1) { edit(k, (x) => ({ ...x, ...withQty(x, stepped(x, d)) })); }

  /** 조각 ↔ 마리 ↔ g — 단위만 바꾸고 먹은 열량은 그대로(12/25 대표: "양에 따라서 조절 가능하도록") */
  function setUnit(k: number, u: string) { edit(k, (x) => ({ ...x, ...switchUnit(x, u) })); }

  /** 칼로리를 직접 고치면 그 값이 기준이 된다(단위 1 당 값도 다시 잡는다 — 그 뒤 양을 바꾸면 같이 움직인다). 비우면 원래 값으로 */
  function setKcal(k: number, text: string) {
    const n = readNum(text);
    if (n === undefined || Number.isNaN(n)) return;
    const v = Math.min(9999, Math.round(n));
    // 직접 적은 0 은 '표에 없음'이 아니다(물 · 제로 음료)
    edit(k, (x) => (v === x.kcal ? x : { ...withoutNut(x), kcal: v, k1: x.q > 0 ? v / x.q : 0, approx: v > 0 ? true : undefined, miss: undefined }));
  }

  /** 단백질을 직접 고친다 — 칼로리와 같은 규칙(그 값이 기준, 단위 1 당 값도 다시 잡고, 표의 나머지 성분은 뗀다) */
  function setProtein(k: number, text: string) {
    const n = readNum(text);
    if (n === undefined || Number.isNaN(n)) return;
    const v = Math.min(999, Math.round(n));
    edit(k, (x) => (v === x.p ? x : { ...withoutNut(x), p: v, p1: x.q > 0 ? v / x.q : 0, approx: true }));
  }

  /** 양을 직접 적는다 — 칼로리 · 단백질이 같이 움직인다. 비우거나 0 이면 원래 값으로 되돌린다. 1g · 0.1개까지 받는다(크레아틴 3g) */
  function setQtyText(k: number, text: string) {
    const v = readNum(text);
    if (!v || Number.isNaN(v)) return;
    edit(k, (x) => ({ ...x, ...withQty(x, Math.min(9999, Math.max(isMass(x.u) ? 1 : 0.1, Math.round(v * 10) / 10))) }));
  }

  /** 이름을 고치면 표로 다시 계산(AI 없음). 같은 줄 · 같은 이름을 이미 찾고 있으면 그것을 기다린다 */
  function rename(k: number, text: string): Promise<void> {
    typing.current.delete(k);
    const before = rowsRef.current.find((x) => x._k === k);
    const name = text.trim();
    if (!before || !name || name === before.n || name === tr(before.n)) return Promise.resolve();
    const running = inflight.current.get(k);
    if (running?.name === name) return running.p;
    // 새 줄에 숫자를 먼저 적어 두었으면 그 숫자를 지킨다 — 이름만 붙인다
    if (!before.n.trim() && (before.kcal > 0 || before.p > 0)) { edit(k, (x) => ({ ...x, n: name })); return Promise.resolve(); }
    // 새로 더한 줄이거나 이름에 숫자가 있으면('닭가슴살 200g', '계란 3개') 글로 적기와 같은 길로 — 양까지 읽는다
    // (12/24: [음식 더하기]에 '닭가슴살 200g'을 적으면 0kcal 이었다)
    const viaText = !before.n.trim() || /\d/.test(name);
    // 표의 값이던 줄은 이름이 바뀌면 그 값이 남의 것이 된다 — 새 이름을 못 찾으면 0kcal 줄로 바꿔 직접 넣게 한다
    // (김밥 1줄 391kcal 을 '샐러드'로 고치면 '샐러드 1줄 391kcal' 이 됐다, 12/24). 직접 넣었거나 사진 어림값이던 줄은 그 숫자를 둔다
    const unknown = (x: Row, failed: boolean): Row => (before.approx
      ? { ...x, n: name, _d: undefined, _f: failed }
      : { ...withoutNut(x), n: name, kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', miss: undefined, _d: undefined, _f: failed });
    /** 찾은 값 — 찾는 사이 직접 고친 양 · 단백질은 살린다 */
    const found = (x: Row, g: MealEntryItem): Row => {
      const same = g.u === x.u || (isMass(g.u) && isMass(x.u));
      const y = x.q !== before.q && same ? withQty(g, x.q) : g;
      return x.q === before.q && x.p !== before.p ? { ...withoutNut(y), p: x.p, p1: y.q > 0 ? x.p / y.q : 0, approx: true, _k: k } : { ...y, _k: k };
    };
    edit(k, (x) => ({ ...x, _d: name }));
    const job: { name: string; p: Promise<void> } = { name, p: Promise.resolve() };
    job.p = (async () => {
      let got: MealEntryItem[] = [];
      let failed = false;
      try {
        if (viaText) {
          const r = await lookupTextResult([name]);
          failed = r.failed;
          if (r.items.some((g) => !isMiss(g))) got = r.items;
        } else {
          const next = (await relookupItems([{ ...bare(before), n: name }])).items[0];
          if (next && !(next.kept && !before.approx)) got = [next];
        }
      } catch {
        failed = true;
      }
      // 기다리는 동안 다른 이름으로 또 고쳤거나 시트가 바뀌었으면 이 결과는 버린다
      if (inflight.current.get(k) !== job) return;
      inflight.current.delete(k);
      setRows((xs) => xs.flatMap((x) => (x._k !== k ? [x] : !got.length ? [unknown(x, failed)]
        : got.map((g, i) => (i === 0 ? found(x, g) : { ...g, _k: ++seq })))));
    })();
    inflight.current.set(k, job);
    return job.p;
  }

  return (
    <Modal visible={!!draft && !locked} transparent animationType="slide" statusBarTranslucent onRequestClose={tryClose}>
      <KeyboardAvoidingView style={s.dim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <PressableScale haptic={false} scaleTo={1} style={s.dimTap} onPress={tryClose} accessibilityLabel={t('닫기')} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}>
          <View style={s.head}>
            <Text style={s.title}>{draft?.editing ? '기록 고치기' : '이렇게 기록할까요?'}</Text>
            <PressableScale hitSlop={10} onPress={tryClose} accessibilityRole="button" accessibilityLabel={t('닫기')}>
              <Ionicons name="close" size={22} color={colors.mid} />
            </PressableScale>
          </View>
          {draft?.when ? <Text style={s.when}>{draft.when}</Text> : null}

          <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={s.slots} accessibilityRole="radiogroup">
              {MEAL_SLOTS.map((m) => {
                const on = slot === m;
                return (
                  <PressableScale key={m} haptic="select" onPress={() => setSlot(m)} style={[s.slot, on && s.slotOn]}
                    accessibilityRole="radio" accessibilityState={{ selected: on }}>
                    <Text style={[s.slotTxt, on && s.slotTxtOn]}>{m}</Text>
                  </PressableScale>
                );
              })}
            </View>

            {items.map((it) => (
              <View key={it._k} style={s.row}>
                <View style={s.rowTop}>
                  <Cell
                    value={it._d ?? (it.n ? tr(it.n) : '')}
                    placeholder={t('음식 이름')}
                    placeholderTextColor={colors.muted}
                    onType={(v) => typing.current.set(it._k, v)}
                    onCommit={(v) => void rename(it._k, v)}
                    style={s.name}
                    returnKeyType="done"
                    maxLength={60}
                    accessibilityLabel={t('음식 이름')}
                  />
                  <PressableScale hitSlop={10} onPress={() => { typing.current.delete(it._k); inflight.current.delete(it._k); setRows((xs) => xs.filter((x) => x._k !== it._k)); }}
                    accessibilityRole="button" accessibilityLabel={t('이 음식 빼기')}>
                    <Ionicons name="close" size={18} color={colors.muted} />
                  </PressableScale>
                </View>
                {avoid && (hasAvoid(it.n, avoid) || hasAvoid(tr(it.n), avoid)) ? <Text style={s.avoid}>못 먹는 음식이 들어 있을 수 있어요</Text> : null}
                <View style={s.rowBottom}>
                  <View style={s.stepper}>
                    <PressableScale haptic="select" hitSlop={6} style={s.stepBtn} onPress={() => stepQty(it._k, -1)}
                      accessibilityRole="button" accessibilityLabel={t('양 줄이기')}>
                      <Ionicons name="remove" size={16} color={colors.ink} />
                    </PressableScale>
                    <View style={s.qtyBox}>
                      <Cell
                        value={fmtQty(it.q)}
                        onCommit={(v) => setQtyText(it._k, v)}
                        {...doneKey()}
                        keyboardType={isMass(it.u) ? 'number-pad' : 'decimal-pad'}
                        selectTextOnFocus
                        maxLength={isMass(it.u) ? 4 : 5}
                        style={[s.qtyIn, !isMass(it.u) && s.qtyInShort]}
                        accessibilityLabel={t('양')}
                      />
                      <Text style={s.kcalUnit}>{tr(it.u)}</Text>
                    </View>
                    <PressableScale haptic="select" hitSlop={6} style={s.stepBtn} onPress={() => stepQty(it._k, 1)}
                      accessibilityRole="button" accessibilityLabel={t('양 늘리기')}>
                      <Ionicons name="add" size={16} color={colors.ink} />
                    </PressableScale>
                  </View>
                  <View style={{ flex: 1 }} />
                  {it._d !== undefined ? <ActivityIndicator size="small" color={colors.mid} /> : (
                    <View style={[s.kcalBox, isMiss(it) && s.kcalBoxMiss]}>
                      <Cell
                        value={String(it.kcal)}
                        onCommit={(v) => setKcal(it._k, v)}
                        {...doneKey()}
                        keyboardType="number-pad"
                        selectTextOnFocus
                        maxLength={4}
                        style={s.kcalIn}
                        accessibilityLabel={t('칼로리')}
                      />
                      <Text style={s.kcalUnit}>kcal</Text>
                    </View>
                  )}
                </View>
                {/* 단백질 — 칼로리 칸 아래 같은 너비로. 표에 없는 음식도 여기서 적는다(12/24) */}
                <View style={s.pRow}>
                  {/* 단위 바꾸기 — 그 음식을 셀 수 있는 말들(조각 · 마리 · g). 바꿀 것이 없으면 비어 있다 */}
                  <View style={s.units} accessibilityRole="radiogroup" accessibilityLabel={t('단위')}>
                    {unitChoices(it).map((u) => (
                      <PressableScale key={u} haptic="select" hitSlop={4} onPress={() => setUnit(it._k, u)} style={[s.unit, u === it.u && s.unitOn]}
                        accessibilityRole="radio" accessibilityState={{ selected: u === it.u }}>
                        <Text style={[s.unitTxt, u === it.u && s.unitTxtOn]}>{tr(u).trim()}</Text>
                      </PressableScale>
                    ))}
                  </View>
                  <Text style={s.pLabel}>단백질</Text>
                  <View style={s.kcalBox}>
                    <Cell
                      value={String(it.p)}
                      onCommit={(v) => setProtein(it._k, v)}
                      {...doneKey()}
                      keyboardType="number-pad"
                      selectTextOnFocus
                      maxLength={3}
                      style={s.kcalIn}
                      accessibilityLabel={t('단백질')}
                    />
                    <Text style={s.kcalUnit}>g</Text>
                  </View>
                </View>
                {isMiss(it) ? (
                  <View style={s.miss}>
                    <Ionicons name="alert-circle" size={15} color={colors.red} />
                    <Text style={s.missTxt}>
                      {it._f ? '지금은 값을 불러오지 못했어요. 칼로리와 단백질을 직접 넣어 주세요.' : '식품표에 없는 음식이에요. 칼로리와 단백질을 직접 넣어 주세요.'}
                    </Text>
                  </View>
                ) : whyText(it) ? (
                  <Text style={s.sub}><Text style={s.est}>추정치</Text>{`  ${whyText(it)}`}</Text>
                ) : isBrandEstimate(it) ? (
                  <Text style={s.sub}>브랜드가 영양성분을 공개하지 않아 추정한 값이에요.</Text>
                ) : isGuess(it) && !allGuess ? (
                  <Text style={s.sub}>양은 어림한 기본값이에요. 먹은 만큼 고쳐 주세요.</Text>
                ) : null}
              </View>
            ))}

            <PressableScale style={s.addRow} accessibilityRole="button"
              onPress={() => setRows((xs) => [...xs, { n: '', q: 100, u: 'g', kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', _k: ++seq }])}>
              <Ionicons name="add" size={16} color={colors.mid} />
              <Text style={s.addTxt}>음식 더하기</Text>
            </PressableScale>

            <View style={s.total}>
              <View style={s.totalHead}>
                <Text style={s.totalLabel}>합계</Text>
                <View style={s.badge}><Text style={s.badgeTxt}>추정</Text></View>
              </View>
              <Text style={s.totalNum}>{t('약 {n}kcal', { n: sum.kcal.toLocaleString() })}</Text>
              <Text style={s.totalSub}>
                {draft?.fromPhoto
                  ? t('사진으로 어림한 범위 {lo}~{hi}kcal · 단백질 {p}g', { lo: sum.lo.toLocaleString(), hi: sum.hi.toLocaleString(), p: sum.p })
                  : t('단백질 {p}g', { p: sum.p })}
              </Text>
              {allGuess ? <Text style={s.totalNote}>양은 어림한 기본값이에요. 먹은 만큼 고쳐 주세요.</Text> : null}
              {missCount > 0 ? (
                <View style={s.miss}>
                  <Ionicons name="alert-circle" size={15} color={colors.red} />
                  <Text style={s.missTxt}>{t('0kcal 음식 {n}개는 합계에 안 들어 있어요.', { n: missCount })}</Text>
                </View>
              ) : null}
            </View>
            {draft?.editing && onRecipe && keep.length > 1 ? (
              <PressableScale style={s.addRow} accessibilityRole="button" disabled={saving}
                onPress={() => commitThen(() => { void settle().then((ok) => { if (ok) onRecipe(rowsRef.current.filter((x) => x.n.trim()).map(bare)); }); })}>
                <Ionicons name="bookmark-outline" size={15} color={colors.mid} />
                <Text style={s.addTxt}>이 구성을 내 레시피로 저장</Text>
              </PressableScale>
            ) : null}
          </ScrollView>

          <View style={s.btns}>
            {draft?.editing && onDelete ? (
              <PressableScale style={s.del} onPress={onDelete} disabled={saving} accessibilityRole="button" accessibilityLabel={t('이 기록 지우기')}>
                <Ionicons name="trash-outline" size={18} color={colors.ink} />
              </PressableScale>
            ) : null}
            <PressableScale style={[s.save, (!canSave || saving) && s.saveOff]} disabled={!canSave || saving || waiting}
              onPress={trySave} accessibilityRole="button">
              {saving || waiting ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.saveTxt}>{draft?.editing ? '고친 내용 저장' : '기록하기'}</Text>}
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  dim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  dimTap: { flex: 1 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 18, paddingHorizontal: 18, maxHeight: '88%' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  when: { fontSize: 12, color: colors.muted, marginTop: 4 },
  scroll: { marginTop: 12 },
  slots: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  slot: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  slotOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  slotTxt: { fontSize: 13.5, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.bg },
  row: { borderRadius: 18, padding: 12, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink, paddingVertical: 4 },
  avoid: { fontSize: 12.5, fontWeight: '600', color: colors.ink, marginTop: 4, lineHeight: 17 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  // 양 — 직접 적는 칸(12/24). 320 폭에서도 ± 와 칼로리 칸이 한 줄에 들어가게 좁게
  // 칸 너비는 고정한다 — 입력 칸은 너비를 안 주면 웹에서 170px 로 벌어져 + 버튼과 칼로리 칸을 화면 밖으로 밀었다
  qtyBox: { minWidth: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, borderWidth: 1, borderColor: colors.line2, borderRadius: 12, paddingHorizontal: 6, minHeight: 36, backgroundColor: colors.panel2 },
  qtyIn: { width: 38, fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'right', paddingVertical: 4, paddingHorizontal: 0 },
  // 개 · 인분 · 공기처럼 단위 글자가 긴 것은 숫자가 짧다('1.5')
  qtyInShort: { width: 28 },
  pRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
  pLabel: { fontSize: 12, color: colors.muted },
  // 단위 — 정보가 아니라 고르는 것이라 밑줄로 고른 것을 보인다(알약 칩은 쓰지 않는다)
  units: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  unit: { minHeight: 32, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  unitOn: { borderBottomColor: colors.ink },
  unitTxt: { fontSize: 13, color: colors.muted },
  unitTxtOn: { color: colors.ink, fontWeight: '700' },
  est: { fontSize: 11.5, fontWeight: '700', color: colors.ink },
  kcalBox: { width: 112, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.line2, borderRadius: 12, paddingHorizontal: 10, minHeight: 36, backgroundColor: colors.panel2 },
  kcalIn: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '700', color: colors.ink, textAlign: 'right', paddingVertical: 4 },
  kcalUnit: { fontSize: 12, color: colors.muted },
  sub: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 16 },
  // 0kcal 로 남은 줄 — 회색 작은 글씨라 빨간 [기록하기]에 묻혔다(12/24). 칸 테두리와 안내를 눈에 띄게
  kcalBoxMiss: { borderColor: colors.red, borderWidth: 1.5 },
  miss: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 },
  missTxt: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.ink, lineHeight: 17 },
  totalNote: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 16 },
  addRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  addTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
  total: { borderRadius: 18, padding: 14, backgroundColor: colors.panel2, marginTop: 4, marginBottom: 8 },
  totalHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  totalLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  badge: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeTxt: { fontSize: 10.5, fontWeight: '700', color: colors.mid },
  totalNum: { fontFamily: FONT.num, fontSize: 26, color: colors.ink, marginTop: 2 },
  totalSub: { fontSize: 12, color: colors.mid, marginTop: 2 },
  btns: { flexDirection: 'row', gap: 10, marginTop: 10 },
  del: { width: 52, minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  save: { flex: 1, minHeight: 52, borderRadius: 16, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  saveOff: { opacity: 0.4 },
  saveTxt: { fontSize: 15.5, fontWeight: '800', color: colors.onRed },
}));
