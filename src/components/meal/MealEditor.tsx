/**
 * 먹은 것 한 건을 확인 · 고치는 시트(12/23) — 식단 탭 안에서 뜬다(예전엔 '사진으로 기록' 화면이 따로 있었다).
 *  · 글로 적은 것, 사진에서 읽은 것, 이미 기록한 것을 고칠 때 모두 이 시트를 쓴다.
 *  · 끼니(아침 · 점심 · 저녁 · 간식)를 고르고, 음식마다 이름 · 양 · 칼로리를 고친다. 이름을 고치면 서버 표로 다시 계산한다(AI 없음).
 *  · 칼로리 칸은 직접 고칠 수 있다 — 표에 없는 음식이나 집밥처럼 그램을 맞추기 어려운 음식은 어림한 칼로리만 넣어도 된다.
 *  · 단백질 · 양도 직접 적는다(12/24 테스터: "칼로리만 입력이 되잖아", "그램수도 입력해서 넣을 수 있게") — 양의 ± 는 그대로.
 * 숫자는 모두 '추정'이다.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale } from '../../ui';
import { MEAL_SLOTS, lookupTextResult, relookupItems, sumItems, withQty } from '../../services/mealService';
import type { MealEntryItem } from '../../types';
import { withoutNut } from '../../utils/mealNut';
import { isBrandEstimate } from '../../utils/eatGuide';
import { t, tr } from '../../i18n';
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

type Row = MealEntryItem & { _k: number };
let seq = 0;
const keyed = (xs: MealEntryItem[]): Row[] => xs.map((x) => ({ ...x, _k: ++seq }));
const isMass = (u: string) => u === 'g' || u === 'ml';
/**
 * 표에서 못 찾아 0kcal 로 온 줄. 새 서버는 miss 를 붙여 주고, 옛 서버는 '어림 + 0kcal'로 가린다
 * (표에 있는 진짜 0kcal 음식 — 제로콜라 — 은 approx 가 없어 여기 안 걸린다. 전에는 그것도 '식품표에 없는 음식'이라고 했다).
 */
const isMiss = (x: MealEntryItem) => !!x.n.trim() && x.kcal === 0 && (x.miss === true || (x.miss === undefined && x.approx === true));
/** 양을 기본값으로 어림한 줄 */
const isGuess = (x: MealEntryItem) => x.sure === 'low' && !x.approx && !isMiss(x);
/** 한 번에 기록되는 음식 수 — mealService cleanItems · firestore.rules 와 같은 값 */
const MAX_ITEMS = 12;
const plain = (xs: Row[]) => JSON.stringify(xs.map(({ _k: _drop, ...x }) => x));
const stepOf = (i: MealEntryItem) => (isMass(i.u) ? Math.max(5, Math.round((i.q * 0.1) / 5) * 5) : 0.5);
const fmtQ = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(1));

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
  const insets = useSafeAreaInsets();
  const [slot, setSlot] = useState<string>(MEAL_SLOTS[0]);
  const [items, setItems] = useState<Row[]>([]);
  const [looking, setLooking] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  /** 열렸을 때의 내용 — 닫을 때 고친 것이 있는지 본다 */
  const opened = useRef('');

  // 시트가 열릴 때마다 그 내용으로 채운다
  useEffect(() => {
    if (!draft) return;
    setSlot(draft.slot);
    setItems(keyed(draft.items));
    setLooking(null);
    setFailed(!!draft.failed);
    opened.current = JSON.stringify(draft.items);
  }, [draft]);

  const sum = sumItems(items);
  const keep = items.filter((x) => x.n.trim());
  const missCount = keep.filter(isMiss).length;
  const guessCount = keep.filter(isGuess).length;
  // 어림 안내는 줄마다 되풀이하지 않는다(12/24: 세 줄이면 세 번 나왔다) — 전부 어림이면 합계 아래 한 번, 일부만이면 그 줄에
  const allGuess = guessCount > 1 && guessCount === keep.length - missCount;

  // 적던 숫자가 빠지지 않게(12/24 에뮬레이터): 칸의 값은 칸을 떠날 때(onEndEditing) 들어가는데, 안드로이드에서
  //  · 뒤로 가기로 키보드만 내리면 칸이 포커스를 놓지 않아 숫자는 보이는데 합계에 안 들어갔고
  //  · 적은 채로 바로 [기록하기]를 눌러도 같은 이유로 그 숫자가 빠진 채 저장될 수 있었다.
  // 키보드가 내려가면 칸도 놓고, 저장은 적던 칸을 먼저 놓은 다음에 한다.
  const keepRef = useRef(keep);
  keepRef.current = keep;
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
    if (!TextInput.State.currentlyFocusedInput()) { run(); return; }
    Keyboard.dismiss();
    setTimeout(run, 80);
  }

  /** 닫기 — 고친 것이 있으면 한 번 묻는다(X · 바깥 누르기 · 뒤로 가기 한 번에 고치던 것이 사라졌다, 12/24) */
  function tryClose() {
    if (saving) return;
    if (plain(items) === opened.current) { onClose(); return; }
    showAlert('고친 내용을 버릴까요?', '닫으면 여기서 고친 양 · 칼로리가 사라져요.', [
      { text: '계속 고치기', style: 'cancel' },
      { text: '버리기', style: 'destructive', onPress: onClose },
    ]);
  }

  /** 기록 — 0kcal 로 남은 줄이 있으면 한 번 묻는다(그대로 기록돼 하루 합계가 조용히 낮게 잡혔다, 12/24) */
  function trySave() {
    commitThen(() => {
      const rows = keepRef.current;
      if (rows.length > MAX_ITEMS) {
        showAlert(t('한 번에 {n}개까지 기록돼요', { n: MAX_ITEMS }), '음식을 줄이거나 두 번에 나눠 기록해 주세요.');
        return;
      }
      const go = () => onSave(slotRef.current, rows.map(({ _k: _drop, ...x }) => x));
      const zero = rows.filter(isMiss).length;
      if (!zero) { go(); return; }
      showAlert(t('0kcal 음식이 {n}개 있어요', { n: zero }), '그대로 기록하면 그 음식은 오늘 합계에 안 잡혀요.', [
        { text: '칼로리 넣기', style: 'cancel' },
        { text: '그대로 기록', onPress: go },
      ]);
    });
  }

  function setQty(i: number, q: number) {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...withQty(x, Math.max(isMass(x.u) ? 5 : 0.5, Math.round(q * 10) / 10)), _k: x._k } : x)));
  }

  /** 칼로리를 직접 고치면 그 값이 기준이 된다(단위 1 당 값도 다시 잡는다 — 그 뒤 양을 바꾸면 같이 움직인다) */
  function setKcal(i: number, text: string) {
    const v = Math.max(0, Math.min(9999, Math.round(Number(text.replace(/[^\d.]/g, '')) || 0)));
    setItems((xs) => xs.map((x, j) => (j === i && v !== x.kcal ? { ...withoutNut(x), kcal: v, k1: x.q > 0 ? v / x.q : 0, approx: true } : x)));
  }

  /** 단백질을 직접 고친다 — 칼로리와 같은 규칙(그 값이 기준, 단위 1 당 값도 다시 잡고, 표의 나머지 성분은 뗀다) */
  function setProtein(i: number, text: string) {
    const v = Math.max(0, Math.min(999, Math.round(Number(text.replace(/[^\d.]/g, '')) || 0)));
    setItems((xs) => xs.map((x, j) => (j === i && v !== x.p ? { ...withoutNut(x), p: v, p1: x.q > 0 ? v / x.q : 0, approx: true } : x)));
  }

  /** 양을 직접 적는다 — 칼로리 · 단백질이 같이 움직인다(setQty). 비우거나 0 이면 원래 값으로 되돌린다 */
  function setQtyText(i: number, text: string) {
    const v = Number(text.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(v) || v <= 0) { setItems((xs) => xs.map((x, j) => (j === i ? { ...x, _k: ++seq } : x))); return; }
    setQty(i, Math.min(9999, v));
  }

  /** 이름을 고치면 표로 다시 계산(AI 없음) */
  async function rename(i: number, n: string) {
    const before = items[i];
    const name = n.trim();
    if (!before || !name || name === before.n || name === tr(before.n)) return;
    setLooking(i);
    // 새로 더한 줄이거나 이름에 숫자가 있으면('닭가슴살 200g', '계란 3개') 글로 적기와 같은 길로 — 양까지 읽는다
    // (12/24: [음식 더하기]에 '닭가슴살 200g'을 적으면 0kcal 이었다)
    const viaText = !before.n.trim() || /\d/.test(name);
    // 표의 값이던 줄은 이름이 바뀌면 그 값이 남의 것이 된다 — 새 이름을 못 찾으면 0kcal 줄로 바꿔 직접 넣게 한다
    // (김밥 1줄 391kcal 을 '샐러드'로 고치면 '샐러드 1줄 391kcal' 이 됐다, 12/24). 직접 넣었거나 사진 어림값이던 줄은 그 숫자를 둔다
    const unknown = (x: Row): Row => (before.approx
      ? { ...x, n: name }
      : { ...withoutNut(x), n: name, kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low' });
    try {
      if (viaText) {
        const got = await lookupTextResult([name]);
        if (got.failed) setFailed(true);
        const hit = got.items.some((g) => !isMiss(g));
        setItems((xs) => xs.flatMap((x, j) => (j !== i ? [x] : hit ? got.items.map((g, k) => ({ ...g, _k: k === 0 ? x._k : ++seq })) : [unknown(x)])));
      } else {
        const r = await relookupItems([{ ...before, n: name }]);
        const next = r.items[0];
        setItems((xs) => xs.map((x, j) => (j !== i ? x : !next || (next.kept && !before.approx) ? unknown(x) : { ...next, _k: x._k })));
      }
    } catch {
      setFailed(true);
      setItems((xs) => xs.map((x, j) => (j === i ? unknown(x) : x)));
    } finally {
      setLooking(null);
    }
  }

  return (
    <Modal visible={!!draft} transparent animationType="slide" statusBarTranslucent onRequestClose={tryClose}>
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

            {items.map((it, i) => (
              <View key={it._k} style={s.row}>
                <View style={s.rowTop}>
                  <TextInput
                    defaultValue={it.n ? tr(it.n) : ''}
                    placeholder={t('음식 이름')}
                    placeholderTextColor={colors.muted}
                    onEndEditing={(e) => void rename(i, e.nativeEvent.text)}
                    onBlur={(e) => { if (Platform.OS === 'web') void rename(i, (e.target as unknown as { value?: string }).value ?? ''); }}
                    style={s.name}
                    returnKeyType="done"
                    accessibilityLabel={t('음식 이름')}
                  />
                  <PressableScale hitSlop={10} onPress={() => setItems((xs) => xs.filter((_, j) => j !== i))}
                    accessibilityRole="button" accessibilityLabel={t('이 음식 빼기')}>
                    <Ionicons name="close" size={18} color={colors.muted} />
                  </PressableScale>
                </View>
                <View style={s.rowBottom}>
                  <View style={s.stepper}>
                    <PressableScale haptic="select" hitSlop={6} style={s.stepBtn} onPress={() => setQty(i, it.q - stepOf(it))}
                      accessibilityRole="button" accessibilityLabel={t('양 줄이기')}>
                      <Ionicons name="remove" size={16} color={colors.ink} />
                    </PressableScale>
                    <View style={s.qtyBox}>
                      <TextInput
                        key={`${it._k}:q:${it.q}`}
                        defaultValue={fmtQ(it.q)}
                        onEndEditing={(e) => setQtyText(i, e.nativeEvent.text)}
                        onBlur={(e) => { if (Platform.OS === 'web') setQtyText(i, (e.target as unknown as { value?: string }).value ?? ''); }}
                        keyboardType={isMass(it.u) ? 'number-pad' : 'decimal-pad'}
                        selectTextOnFocus
                        maxLength={isMass(it.u) ? 4 : 5}
                        style={[s.qtyIn, !isMass(it.u) && s.qtyInShort]}
                        accessibilityLabel={t('양')}
                      />
                      <Text style={s.kcalUnit}>{tr(it.u)}</Text>
                    </View>
                    <PressableScale haptic="select" hitSlop={6} style={s.stepBtn} onPress={() => setQty(i, it.q + stepOf(it))}
                      accessibilityRole="button" accessibilityLabel={t('양 늘리기')}>
                      <Ionicons name="add" size={16} color={colors.ink} />
                    </PressableScale>
                  </View>
                  <View style={{ flex: 1 }} />
                  {looking === i ? <ActivityIndicator size="small" color={colors.mid} /> : (
                    <View style={[s.kcalBox, isMiss(it) && s.kcalBoxMiss]}>
                      <TextInput
                        key={`${it._k}:${it.kcal}`}
                        defaultValue={String(it.kcal)}
                        onEndEditing={(e) => setKcal(i, e.nativeEvent.text)}
                        onBlur={(e) => { if (Platform.OS === 'web') setKcal(i, (e.target as unknown as { value?: string }).value ?? ''); }}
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
                  <Text style={s.pLabel}>단백질</Text>
                  <View style={s.kcalBox}>
                    <TextInput
                      key={`${it._k}:p:${it.p}`}
                      defaultValue={String(it.p)}
                      onEndEditing={(e) => setProtein(i, e.nativeEvent.text)}
                      onBlur={(e) => { if (Platform.OS === 'web') setProtein(i, (e.target as unknown as { value?: string }).value ?? ''); }}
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
                      {failed ? '지금은 값을 불러오지 못했어요. 칼로리와 단백질을 직접 넣어 주세요.' : '식품표에 없는 음식이에요. 칼로리와 단백질을 직접 넣어 주세요.'}
                    </Text>
                  </View>
                ) : isBrandEstimate(it) ? (
                  <Text style={s.sub}>브랜드가 영양성분을 공개하지 않아 추정한 값이에요.</Text>
                ) : isGuess(it) && !allGuess ? (
                  <Text style={s.sub}>양은 어림한 기본값이에요. 먹은 만큼 고쳐 주세요.</Text>
                ) : null}
              </View>
            ))}

            <PressableScale style={s.addRow} accessibilityRole="button"
              onPress={() => setItems((xs) => [...xs, { n: '', q: 100, u: 'g', kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', _k: ++seq }])}>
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
                onPress={() => commitThen(() => onRecipe(keepRef.current.map(({ _k: _drop, ...x }) => x)))}>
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
            <PressableScale style={[s.save, (!keep.length || saving) && s.saveOff]} disabled={!keep.length || saving}
              onPress={trySave} accessibilityRole="button">
              {saving ? <ActivityIndicator color={colors.onRed} /> : <Text style={s.saveTxt}>{draft?.editing ? '고친 내용 저장' : '기록하기'}</Text>}
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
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
