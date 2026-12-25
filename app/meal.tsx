/**
 * 예전 '사진으로 기록' 화면 자리(12/15 ~ 12/23). 기록은 이제 식단 탭 안에서 한다(글 · 사진 한 칸, src/components/meal/MealLog) —
 * 옛 링크로 들어오면 식단 탭으로 보낸다.
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { FONT, PressableScale, haptic } from '../src/ui';
import { Screen, TopBar, PrimaryBtn, GhostBtn, useSafeBack } from '../src/components/ui';
import { ProLock } from '../src/components/ProLock';
import { showAlert } from '../src/utils/alert';
import { useAuthStore } from '../src/stores/authStore';
import { useAppStore } from '../src/stores/appStore';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { useLeaveGuard } from '../src/hooks/useLeaveGuard';
import { usePhotoPicker } from '../src/components/feedback/PhotoPicker';
import { pickFailText } from '../src/components/feedback/shrink';
import { QuotaExceeded, SubscriptionRequired } from '../src/services/aiService';
import {
  askPhotoConsent, recognizePhoto, relookupItems, saveMeal, sumItems, withQty, mealOfNow, MEAL_SLOTS,
} from '../src/services/mealService';
import { flushPendingMeals, queueMealSave } from '../src/services/mealSync';
import { PHOTO_PER_DAY, PHOTO_PER_DAY_OVER_BUDGET } from '../src/config/entitlements';
import type { MealEntryItem } from '../src/types';
import { withoutNut } from '../src/utils/mealNut';
import { t, tr } from '../src/i18n';
import { doneKey } from '../src/hooks/useFieldChain';

type Step = 'start' | 'busy' | 'confirm' | 'none';
/**
 * 화면 안에서만 쓰는 칸 — 저장 때 saveMeal 이 걸러 낸다.
 * _k 줄 고유 번호(줄을 빼도 조회 결과가 다른 줄에 꽂히지 않게, 12/21 S2-1) · _d 입력 중인 이름(아직 계산 전, S1-2)
 * _m 칼로리를 몰라 직접 넣는 줄(표에 없는 이름 · 새로 더한 음식, S3-8) · _mk 그 입력 글자
 */
type Row = MealEntryItem & { _k: number; _d?: string; _m?: boolean; _mk?: string };
let seq = 0;
const keyed = (xs: MealEntryItem[]): Row[] => xs.map((x) => ({ ...x, _k: ++seq }));

/** firestore.rules validMeal 의 items 최대 수 — 넘으면 저장이 영영 거절된다(12/21 S3-1) */
const MAX_ITEMS = 12;

const isMass = (u: string) => u === 'g' || u === 'ml';

/** 칼로리를 몰라 직접 넣게 하는 줄 — 옛 음식 값을 남기지 않는다 */
const manualRow = (x: Row, name: string): Row => ({
  ...withoutNut(x), n: name, _d: undefined, _m: true,
  ...(x._m ? {} : { _mk: '', kcal: 0, p: 0, k1: 0, p1: 0 }),
  approx: true, sure: 'low',
});

/** 이름을 고친 뒤 서버 표 결과를 지금 줄에 반영 — 기다리는 동안 바뀐 양(x.q)은 살린다 */
function fromLookup(x: Row, name: string, next: MealEntryItem | null): Row {
  // 표에 없음(서버가 옛 값으로 어림해 approx) · 오류 → 옛 음식 숫자를 남기지 말고 직접 입력
  if (!next || next.approx) return manualRow(x, name);
  if (next.u === x.u) return { ...withQty(next, x.q), _k: x._k };
  // 개 · 조각 → g 로 바뀌면 개수가 그대로 g 가 되던 서버 버그 방어(S1-1) — 같은 칼로리가 되는 무게로 환산
  if (!isMass(x.u) && isMass(next.u)) {
    if (!(next.k1 > 0) || !(x.kcal > 0)) return manualRow(x, name);
    const q = Math.min(3000, Math.max(5, Math.round(x.kcal / next.k1 / 5) * 5));
    return { ...withQty(next, q), _k: x._k };
  }
  return { ...next, _k: x._k };
}
const stepOf = (i: MealEntryItem) => (isMass(i.u) ? Math.max(5, Math.round((i.q * 0.1) / 5) * 5) : 0.5);
const fmtQ = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(1));

export default function MealPhotoScreen() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/diet');
  const user = useAuthStore((s) => s.user);
  const addMeal = useAppStore((s) => s.addMeal);
  const { can } = useEntitlement();
  const picker = usePhotoPicker();

  const [step, setStep] = useState<Step>('start');
  const [photo, setPhoto] = useState<string | null>(null);
  const [items, setItems] = useState<Row[]>([]);
  // 저장 · 조회 결과가 늘 최신 줄을 보게(클로저의 옛 items 로 저장하던 것, 12/21 S1-2)
  const itemsRef = useRef<Row[]>([]);
  const setRows = (fn: (xs: Row[]) => Row[]) => {
    itemsRef.current = fn(itemsRef.current);
    setItems(itemsRef.current);
  };
  // 식단 탭 기록 칸에서 고른 끼니 · 보고 있는 날을 받는다(12/23, '/meal?slot=저녁&date=2026-12-22') — 없으면 지금 끼니 · 오늘
  const { slot: slotParam, date: dateParam } = useLocalSearchParams<{ slot?: string; date?: string }>();
  const [slot, setSlot] = useState<string>((MEAL_SLOTS as readonly string[]).includes(slotParam ?? '') ? (slotParam as string) : mealOfNow());
  const [saving, setSaving] = useState(false);
  /** 고른 사진을 못 읽었을 때 화면에 보일 한 줄(12/21) — 다시 고르면 지운다 */
  const [pickErr, setPickErr] = useState<string | null>(null);
  /** 이름을 표로 다시 계산 중인 줄(_k) */
  const [looking, setLooking] = useState<number[]>([]);
  const inflight = useRef(new Map<number, { name: string; p: Promise<void> }>());

  const sum = sumItems(items);
  // 읽은 사진을 확인하던 중에 뒤로 가면 한 번 묻는다(12/25) — 하루 장수를 쓴 결과가 밀어서 뒤로 한 번에 사라졌다
  const leave = useLeaveGuard(step === 'confirm' && items.length > 0, {
    title: '저장하지 않고 나갈까요?', message: '나가면 여기에 적은 내용이 사라져요.', stay: '계속 고치기',
  });

  async function pick() {
    if (!(await askPhotoConsent())) return;
    // '다른 사진으로'가 실패해도 고쳐 둔 확인 카드는 그대로 둔다(12/21 S3-3)
    const back = step === 'confirm';
    const prevPhoto = photo;
    setPickErr(null);
    const { photos: got, failed } = await picker.pickReport(1, {
      label: t('사진 찍기 · 고르기'),
      hint: t('음식이 다 보이게, 위에서 찍은 사진이 가장 잘 맞아요.'),
    });
    if (!got.length) {
      // 고르긴 했는데 사진을 줄이지 · 열지 못했다 — 예전엔 아무 반응 없이 끝났다(윈도우 웹에서 아이폰 HEIC 파일 등).
      // 고르지 않고 닫은 것(failed 없음)은 그대로 조용히 둔다. 보던 화면 · 고쳐 둔 확인 카드는 그대로다
      if (failed.length) {
        haptic.warn();
        setPickErr(pickFailText(failed[0]));
      }
      return;
    }
    setPhoto(got[0]);
    setStep('busy');
    try {
      const r = await recognizePhoto(got[0]);
      if (!r.food) {
        haptic.warn();
        if (back) {
          setPhoto(prevPhoto);
          setStep('confirm');
          showAlert('음식을 찾지 못했어요', '사진에서 음식을 찾지 못했어요. 음식이 잘 보이게 다시 찍어 주세요.');
        } else setStep('none');
        return;
      }
      haptic.success();
      setRows(() => keyed(r.items.slice(0, MAX_ITEMS)));
      setStep('confirm');
    } catch (e) {
      haptic.error();
      if (back) setPhoto(prevPhoto);
      setStep(back ? 'confirm' : 'start');
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=photo_meal');
      else if (e instanceof QuotaExceeded) showAlert('오늘 사진 기록을 다 썼어요', e.message);
      else showAlert('사진을 읽지 못했어요', e instanceof Error ? e.message : t('잠시 후 다시 해 주세요.'));
    }
  }

  function setQty(k: number, q: number) {
    setRows((xs) => xs.map((x) => {
      if (x._k !== k) return x;
      const next: Row = { ...x, ...withQty(x, Math.max(isMass(x.u) ? 5 : 0.5, Math.round(q * 10) / 10)) };
      return x._m && x._mk ? { ...next, _mk: String(next.kcal) } : next;
    }));
  }

  /** 직접 넣는 칼로리 — 단위 1 당 값(k1)도 맞춰 양을 바꾸면 같이 움직인다 */
  function setManualKcal(k: number, v: string) {
    const digits = v.replace(/[^0-9]/g, '').slice(0, 5);
    setRows((xs) => xs.map((x) => {
      if (x._k !== k) return x;
      const kcal = Number(digits) || 0;
      return { ...withoutNut(x), _mk: digits, kcal, k1: x.q > 0 ? kcal / x.q : 0, p: 0, p1: 0 };
    }));
  }

  /**
   * 이름을 고치면 표로 다시 계산(AI 없음). 줄 번호가 아니라 _k 로 찾아 꽂는다 — 기다리는 동안 다른 줄을 빼도 엉뚱한 줄을 덮지 않는다(S2-1).
   * 같은 줄 · 같은 이름 조회가 이미 돌고 있으면 그걸 기다린다(입력 끝 + 기록하기가 겹칠 때).
   */
  function rename(k: number, n: string): Promise<void> {
    const before = itemsRef.current.find((x) => x._k === k);
    const name = n.trim();
    if (!before) return Promise.resolve();
    if (!name || name === before.n || name === tr(before.n)) {
      if (before._d !== undefined) setRows((xs) => xs.map((x) => (x._k === k ? { ...x, _d: undefined } : x)));
      return Promise.resolve();
    }
    const running = inflight.current.get(k);
    if (running && running.name === name) return running.p;
    setLooking((ls) => (ls.includes(k) ? ls : [...ls, k]));
    const job: { name: string; p: Promise<void> } = { name, p: Promise.resolve() };
    job.p = (async () => {
      let next: MealEntryItem | null = null;
      try {
        next = (await relookupItems([{ ...before, n: name }])).items[0] ?? null;
      } catch {
        next = null;
      }
      // 기다리는 동안 다른 이름으로 또 고쳤으면 이 결과는 버린다
      if (inflight.current.get(k) !== job) return;
      inflight.current.delete(k);
      setLooking((ls) => ls.filter((x) => x !== k));
      setRows((xs) => xs.map((x) => {
        if (x._k !== k) return x;
        const out = fromLookup(x, name, next);
        // 결과를 기다리는 사이 이름을 또 고치고 있으면 그 입력은 살린다
        return x._d !== undefined && x._d.trim() !== name ? { ...out, _d: x._d } : out;
      }));
    })();
    inflight.current.set(k, job);
    return job.p;
  }

  function addItem() {
    if (itemsRef.current.length >= MAX_ITEMS) return;
    // 새로 더한 음식은 표에서 찾기 전까지 칼로리를 모른다 — 0kcal 로 조용히 저장되지 않게 직접 입력 줄로 시작(S3-8)
    setRows((xs) => [...xs, { n: '', q: 100, u: 'g', kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', _k: ++seq, _m: true, _mk: '' }]);
  }

  async function save() {
    if (!user || saving) return;
    Keyboard.dismiss();
    setSaving(true);
    try {
      // 입력 중이던 이름 · 돌고 있는 조회를 먼저 끝내고 저장(S1-2 — 고친 이름이 원래 값으로 저장되던 것)
      await Promise.all(itemsRef.current.filter((x) => x._d !== undefined).map((x) => rename(x._k, x._d ?? '')));
      await Promise.all([...inflight.current.values()].map((v) => v.p));
      const keep = itemsRef.current.filter((x) => x.n.trim());
      if (!keep.length) return;
      if (keep.length > MAX_ITEMS) {
        haptic.warn();
        showAlert('음식이 너무 많아요', t('한 번에 {n}개까지 기록할 수 있어요. 몇 개를 빼 주세요.', { n: MAX_ITEMS }));
        return;
      }
      if (keep.some((x) => x._m && !(x.kcal > 0))) {
        haptic.warn();
        showAlert('칼로리를 모르는 음식이 있어요', '칼로리를 넣거나 그 음식을 빼 주세요.');
        return;
      }
      const { record, queued } = await saveMeal(user.uid, slot, keep, 'photo', dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined);
      addMeal(record);
      haptic.success();
      if (queued) {
        // 기기 대기열에 남겨 앱을 닫아도 사라지지 않게(S1-3) — 식단 탭을 열 때 다시 올린다
        queueMealSave(record);
        showAlert('기록했어요', '이 기기에 먼저 기록했어요. 연결된 상태로 식단 탭을 열면 서버에도 올려요.');
      } else {
        void flushPendingMeals(user.uid).catch(() => {});
      }
      leave();
      goBack();
    } catch (e) {
      haptic.error();
      // 규칙 거절은 다시 눌러도 같다 — 연결 탓으로 안내하지 않는다(S3-1)
      if ((e as { code?: string })?.code === 'permission-denied') showAlert('저장하지 못했어요', '기록 내용을 저장할 수 없는 형식이에요. 음식 수와 칼로리를 확인해 주세요.');
      else showAlert('저장하지 못했어요', '연결을 확인하고 다시 눌러 주세요.');
    } finally {
      setSaving(false);
    }
  }

  if (!can('photo_meal')) {
    return (
      <Screen>
        <TopBar title="사진으로 기록" onBack={goBack} />
        <ScrollView contentContainerStyle={s.body}>
          <ProLock feature="photo_meal" desc={t('먹은 음식을 찍으면 음식 · 양을 어림하고 칼로리 · 단백질을 추정해요.')} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar title="사진으로 기록" onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {photo ? <Image source={{ uri: photo }} style={s.photo} resizeMode="cover" /> : null}

          {step === 'start' && (
            <>
              <Text style={s.lead}>
                {t('먹을 음식을 찍으면 음식과 양을 어림해 칼로리 · 단백질을 추정해요. 기록하기 전에 메뉴와 양을 고칠 수 있어요.')}
              </Text>
              <View style={s.tips}>
                <Tip icon="sunny-outline" text={t('밝은 곳에서, 위에서 내려다보게')} />
                <Tip icon="restaurant-outline" text={t('수저나 손이 같이 보이면 양을 더 잘 맞춰요')} />
                <Tip icon="layers-outline" text={t('여러 접시면 한 장에 다 나오게')} />
              </View>
              {pickErr ? <PickNotice text={pickErr} /> : null}
              {picker.available ? (
                <PrimaryBtn label="사진 찍기 · 고르기" onPress={pick} style={s.cta} />
              ) : (
                <Text style={s.note}>{t('이 버전의 앱에서는 사진을 고를 수 없어요. 앱을 최신 버전으로 업데이트해 주세요.')}</Text>
              )}
              <Text style={s.note}>{t('맥스 요금제 — 하루 {n}장까지예요. 이번 달 AI 사용량이 많으면 남은 날은 하루 {low}장으로 줄어요. 음식이 안 보인 사진은 세지 않아요.', { n: PHOTO_PER_DAY, low: PHOTO_PER_DAY_OVER_BUDGET })}</Text>
            </>
          )}

          {step === 'busy' && (
            <View style={s.busy}>
              <ActivityIndicator color={colors.mid} />
              <Text style={s.busyTxt}>{t('음식과 양을 어림하는 중…')}</Text>
            </View>
          )}

          {step === 'none' && (
            <>
              <Text style={s.lead}>{t('사진에서 음식을 찾지 못했어요. 음식이 잘 보이게 다시 찍어 주세요.')}</Text>
              {pickErr ? <PickNotice text={pickErr} /> : null}
              <PrimaryBtn label="다시 고르기" onPress={pick} style={s.cta} />
            </>
          )}

          {step === 'confirm' && (
            <>
              <Text style={s.h}>이렇게 기록할까요?</Text>

              <View style={s.slots}>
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
                    <TextInput
                      value={it._d ?? (it.n ? tr(it.n) : '')}
                      onChangeText={(v) => setRows((xs) => xs.map((x) => (x._k === it._k ? { ...x, _d: v } : x)))}
                      placeholder={t('음식 이름')}
                      placeholderTextColor={colors.muted}
                      onEndEditing={(e) => void rename(it._k, e.nativeEvent.text)}
                      onBlur={(e) => { if (Platform.OS === 'web') void rename(it._k, (e.target as unknown as { value?: string }).value ?? ''); }}
                      style={s.name}
                      returnKeyType="done"
                      accessibilityLabel={t('음식 이름')}
                    />
                    <PressableScale hitSlop={10} onPress={() => setRows((xs) => xs.filter((x) => x._k !== it._k))}
                      accessibilityRole="button" accessibilityLabel={t('이 음식 빼기')}>
                      <Ionicons name="close" size={18} color={colors.muted} />
                    </PressableScale>
                  </View>
                  <View style={s.rowBottom}>
                    <View style={s.stepper}>
                      <PressableScale haptic="select" hitSlop={8} style={s.stepBtn} onPress={() => setQty(it._k, it.q - stepOf(it))}
                        accessibilityRole="button" accessibilityLabel={t('양 줄이기')}>
                        <Ionicons name="remove" size={16} color={colors.ink} />
                      </PressableScale>
                      <Text style={s.qty}>{fmtQ(it.q)}{tr(it.u)}</Text>
                      <PressableScale haptic="select" hitSlop={8} style={s.stepBtn} onPress={() => setQty(it._k, it.q + stepOf(it))}
                        accessibilityRole="button" accessibilityLabel={t('양 늘리기')}>
                        <Ionicons name="add" size={16} color={colors.ink} />
                      </PressableScale>
                    </View>
                    <View style={{ flex: 1 }} />
                    {looking.includes(it._k) ? <ActivityIndicator size="small" color={colors.mid} /> : it._m ? (
                      <View style={s.manual}>
                        <TextInput
                          value={it._mk ?? ''}
                          onChangeText={(v) => setManualKcal(it._k, v)}
                          placeholder="0"
                          placeholderTextColor={colors.muted}
                          {...doneKey()}
                          keyboardType="number-pad"
                          style={s.manualInput}
                          accessibilityLabel={t('칼로리 직접 입력')}
                        />
                        <Text style={s.kcal}>kcal</Text>
                      </View>
                    ) : (
                      <Text style={s.kcal}>{t('{kcal}kcal · 단백질 {p}g', { kcal: it.kcal, p: it.p })}</Text>
                    )}
                  </View>
                  {it._m
                    ? <Text style={s.approx}>{t('식품표에 없어 칼로리를 알 수 없어요 — 직접 넣어 주세요')}</Text>
                    : it.approx && it.kcal > 0 ? <Text style={s.approx}>{t('식품표에 없어 AI 어림값으로 계산했어요')}</Text> : null}
                </View>
              ))}

              {items.length < MAX_ITEMS ? (
                <PressableScale style={s.addRow} onPress={addItem} accessibilityRole="button">
                  <Ionicons name="add" size={16} color={colors.mid} />
                  <Text style={s.addTxt}>음식 더하기</Text>
                </PressableScale>
              ) : (
                <Text style={s.note}>{t('한 번에 {n}개까지 기록할 수 있어요.', { n: MAX_ITEMS })}</Text>
              )}

              <View style={s.total}>
                <View style={s.totalHead}>
                  <Text style={s.totalLabel}>합계</Text>
                  <View style={s.badge}><Text style={s.badgeTxt}>추정</Text></View>
                </View>
                <Text style={s.totalNum}>{t('약 {n}kcal', { n: sum.kcal.toLocaleString() })}</Text>
                <Text style={s.totalSub}>
                  {t('사진으로 어림한 범위 {lo}~{hi}kcal · 단백질 {p}g', { lo: sum.lo.toLocaleString(), hi: sum.hi.toLocaleString(), p: sum.p })}
                </Text>
              </View>
              <Text style={s.note}>{t('사진만으로는 기름 · 소스 양을 알 수 없어 실제와 다를 수 있어요. 양을 맞게 고칠수록 정확해져요.')}</Text>

              {/* 이름 계산 중엔 누를 수 없게 — 눌러도 save 가 조회를 기다리지만, 바뀌는 숫자를 보고 누르게(S1-2) */}
              <PrimaryBtn label={looking.length ? '계산 중…' : '기록하기'} loading={saving}
                disabled={looking.length > 0 || !items.some((x) => (x._d ?? x.n).trim())} onPress={save} style={s.cta} />
              {pickErr ? <PickNotice text={pickErr} /> : null}
              <GhostBtn label="다른 사진으로" onPress={pick} style={{ marginTop: 10 }} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {picker.element}
    </Screen>
  );
}

/** 고른 사진을 못 읽었다 — 무엇이 안 됐고 어떻게 하면 되는지 한 줄. 바로 아래 버튼으로 다시 고른다 */
function PickNotice({ text }: { text: string }) {
  useThemeMode();
  return (
    <View style={s.pickErr} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Ionicons name="alert-circle-outline" size={18} color={colors.ink} />
      <Text style={s.pickErrTxt}>{text}</Text>
    </View>
  );
}

function Tip({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  useThemeMode();
  return (
    <View style={s.tip}>
      <Ionicons name={icon} size={16} color={colors.mid} />
      <Text style={s.tipTxt}>{text}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 48 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 22, backgroundColor: colors.panel2, marginTop: 4, marginBottom: 16 },
  lead: { fontSize: 14, color: colors.mid, lineHeight: 22, marginTop: 4 },
  tips: { marginTop: 18, gap: 10 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipTxt: { fontSize: 13, color: colors.ink },
  cta: { marginTop: 24 },
  pickErr: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 16, padding: 12, borderRadius: 14,
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
  },
  pickErrTxt: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 20 },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 12 },
  busy: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  busyTxt: { fontSize: 13, color: colors.mid },
  h: { fontSize: 20, fontWeight: '800', color: colors.ink, letterSpacing: -0.4, marginBottom: 12 },
  slots: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  slotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.onAccent },
  row: { borderRadius: 18, padding: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink, paddingVertical: 2 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  qty: { fontFamily: FONT.num, fontSize: 18, color: colors.ink, minWidth: 58, textAlign: 'center' },
  kcal: { fontSize: 12.5, color: colors.mid },
  approx: { fontSize: 11, color: colors.muted, marginTop: 6 },
  manual: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  manualInput: {
    minWidth: 64, fontFamily: FONT.num, fontSize: 16, color: colors.ink, textAlign: 'right',
    paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.line,
  },
  addRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line },
  addTxt: { fontSize: 13, color: colors.mid, fontWeight: '600' },
  total: { marginTop: 16, borderRadius: 22, padding: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  totalHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  totalLabel: { fontSize: 12, fontWeight: '700', color: colors.muted },
  badge: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeTxt: { fontSize: 10.5, fontWeight: '700', color: colors.mid },
  totalNum: { fontFamily: FONT.num, fontSize: 34, color: colors.ink, marginTop: 6 },
  totalSub: { fontSize: 12, color: colors.mid, marginTop: 2 },
}));
