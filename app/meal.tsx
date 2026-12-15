/**
 * 사진으로 기록(맥스, 2026-12-15) — 식단 탭 '사진으로 기록'에서 들어온다.
 * 사진 고르기(앱은 웹뷰 안 사진 고르기 — nativeRev 3 빌드부터, 웹은 파일 창) → 서버가 음식 · 양을 어림하고 숫자는 표로 계산
 * → "이렇게 기록할까요?" 확인 카드(끼니 · 이름 · 양 고치기, 음식 빼기 · 더하기) → meals 에 저장.
 * 숫자는 모두 '추정' — 사진으로 양을 어림한 범위(lo ~ hi)를 같이 보인다. 사진은 저장하지 않는다.
 */
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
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
import { usePhotoPicker } from '../src/components/feedback/PhotoPicker';
import { QuotaExceeded, SubscriptionRequired } from '../src/services/aiService';
import {
  askPhotoConsent, recognizePhoto, relookupItems, saveMeal, sumItems, withQty, mealOfNow, MEAL_SLOTS,
} from '../src/services/mealService';
import { PHOTO_PER_DAY } from '../src/config/entitlements';
import type { MealEntryItem } from '../src/types';
import { t, tr } from '../src/i18n';

type Step = 'start' | 'busy' | 'confirm' | 'none';
/** 화면 안에서만 쓰는 줄 번호(_k) — 줄을 빼도 이름 칸이 다른 줄 글자를 들고 있지 않게 */
type Row = MealEntryItem & { _k: number };
let seq = 0;
const keyed = (xs: MealEntryItem[]): Row[] => xs.map((x) => ({ ...x, _k: ++seq }));

const isMass = (u: string) => u === 'g' || u === 'ml';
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
  const [slot, setSlot] = useState<string>(mealOfNow());
  const [saving, setSaving] = useState(false);
  const [looking, setLooking] = useState<number | null>(null);

  const sum = sumItems(items);

  async function pick() {
    if (!(await askPhotoConsent())) return;
    const got = await picker.pick(1, {
      label: t('사진 찍기 · 고르기'),
      hint: t('음식이 다 보이게, 위에서 찍은 사진이 가장 잘 맞아요.'),
    });
    if (!got.length) return;
    setPhoto(got[0]);
    setStep('busy');
    try {
      const r = await recognizePhoto(got[0]);
      if (!r.food) {
        haptic.warn();
        setStep('none');
        return;
      }
      haptic.success();
      setItems(keyed(r.items));
      setStep('confirm');
    } catch (e) {
      haptic.error();
      setStep('start');
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=photo_meal');
      else if (e instanceof QuotaExceeded) showAlert('오늘 사진 기록을 다 썼어요', e.message);
      else showAlert('사진을 읽지 못했어요', e instanceof Error ? e.message : t('잠시 후 다시 해 주세요.'));
    }
  }

  function setQty(i: number, q: number) {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...withQty(x, Math.max(isMass(x.u) ? 5 : 0.5, Math.round(q * 10) / 10)), _k: x._k } : x)));
  }

  /** 이름을 고치면 표로 다시 계산(AI 없음) */
  async function rename(i: number, n: string) {
    const before = items[i];
    const name = n.trim();
    if (!before || !name || name === before.n || name === tr(before.n)) return;
    setLooking(i);
    try {
      const r = await relookupItems([{ ...before, n: name }]);
      const next = r.items[0];
      setItems((xs) => xs.map((x, j) => (j === i ? (next ? { ...next, _k: x._k } : { ...x, n: name }) : x)));
    } catch {
      setItems((xs) => xs.map((x, j) => (j === i ? { ...x, n: name } : x)));
    } finally {
      setLooking(null);
    }
  }

  function addItem() {
    setItems((xs) => [...xs, { n: '', q: 100, u: 'g', kcal: 0, p: 0, k1: 0, p1: 0, approx: true, sure: 'low', _k: ++seq }]);
  }

  async function save() {
    if (!user || saving) return;
    const keep = items.filter((x) => x.n.trim());
    if (!keep.length) return;
    setSaving(true);
    try {
      const { record, queued } = await saveMeal(user.uid, slot, keep);
      addMeal(record);
      haptic.success();
      if (queued) showAlert('기록했어요', '연결이 돌아오면 서버에도 저장돼요.');
      goBack();
    } catch {
      haptic.error();
      showAlert('저장하지 못했어요', '연결을 확인하고 다시 눌러 주세요.');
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
              {picker.available ? (
                <PrimaryBtn label="사진 찍기 · 고르기" onPress={pick} style={s.cta} />
              ) : (
                <Text style={s.note}>{t('이 버전의 앱에서는 사진을 고를 수 없어요. 앱을 최신 버전으로 업데이트해 주세요.')}</Text>
              )}
              <Text style={s.note}>{t('맥스 요금제 — 하루 {n}장까지. 음식이 안 보인 사진은 세지 않아요.', { n: PHOTO_PER_DAY })}</Text>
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
                      <Text style={s.qty}>{fmtQ(it.q)}{tr(it.u)}</Text>
                      <PressableScale haptic="select" hitSlop={6} style={s.stepBtn} onPress={() => setQty(i, it.q + stepOf(it))}
                        accessibilityRole="button" accessibilityLabel={t('양 늘리기')}>
                        <Ionicons name="add" size={16} color={colors.ink} />
                      </PressableScale>
                    </View>
                    <View style={{ flex: 1 }} />
                    {looking === i ? <ActivityIndicator size="small" color={colors.mid} /> : (
                      <Text style={s.kcal}>
                        {it.approx && it.kcal === 0 && it.n ? t('표에 없는 음식') : t('{kcal}kcal · 단백질 {p}g', { kcal: it.kcal, p: it.p })}
                      </Text>
                    )}
                  </View>
                  {it.approx && it.kcal > 0 ? <Text style={s.approx}>{t('식품표에 없어 AI 어림값으로 계산했어요')}</Text> : null}
                </View>
              ))}

              <PressableScale style={s.addRow} onPress={addItem} accessibilityRole="button">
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
                  {t('사진으로 어림한 범위 {lo}~{hi}kcal · 단백질 {p}g', { lo: sum.lo.toLocaleString(), hi: sum.hi.toLocaleString(), p: sum.p })}
                </Text>
              </View>
              <Text style={s.note}>{t('사진만으로는 기름 · 소스 양을 알 수 없어 실제와 다를 수 있어요. 양을 맞게 고칠수록 정확해져요.')}</Text>

              <PrimaryBtn label="기록하기" loading={saving} disabled={!items.some((x) => x.n.trim())} onPress={save} style={s.cta} />
              <GhostBtn label="다른 사진으로" onPress={pick} style={{ marginTop: 10 }} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {picker.element}
    </Screen>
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
