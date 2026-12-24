/**
 * 바코드로 담기(12/24) — 포장 상품의 바코드를 읽어 식단에 기록한다.
 *
 * 숫자는 서버 음식표 값만 쓴다(식약처 식품영양성분 DB — AI 를 부르지 않는다). 흐름:
 *  1) 바코드를 읽는다 → 서버가 상품 이름과 값을 준다 → 양을 고르고 기록.
 *  2) 표에 없는 바코드 · 값이 없는 상품이면 이름으로 찾는다(상품 이름을 미리 적어 둔다).
 *  3) 그래도 없으면 포장지의 영양정보를 보고 열량 · 단백질을 직접 적는다.
 * 카메라 모듈이 없는 빌드 · 웹에서는 2) 부터 시작한다. 끼니 · 날짜는 주소로 받는다('/barcode?slot=저녁&date=2026-12-22').
 * 서버가 꺼져 있으면(serverConfig/barcode 없음) 식단 탭에 들어오는 버튼이 없다.
 */
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { PressableScale, haptic } from '../src/ui';
import { Screen, TopBar, Body, PrimaryBtn, useSafeBack } from '../src/components/ui';
import { showAlert } from '../src/utils/alert';
import { useAuthStore } from '../src/stores/authStore';
import { useAppStore } from '../src/stores/appStore';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { useFieldChain } from '../src/hooks/useFieldChain';
import { EAT_GUIDE_LOG_FEATURE } from '../src/config/entitlements';
import { localDate } from '../src/services/workoutService';
import { saveMeal, mealOfNow, MEAL_SLOTS } from '../src/services/mealService';
import { flushPendingMeals, queueMealSave } from '../src/services/mealSync';
import { BarcodeCamera, barcodeCameraAvailable, useBarcodePermission } from '../src/components/scan/BarcodeCamera';
import { lookupBarcode, lookupFoodName } from '../src/services/barcode';
import { normGtin } from '../src/utils/barcode';
import { barMealItem, barQty, manualMealItem, type BarAnswer, type BarItem } from '../src/utils/barcodeItem';
import type { MealEntryItem } from '../src/types';
import { t, tr } from '../src/i18n';

type Slot = (typeof MEAL_SLOTS)[number];
type Stage = 'cam' | 'busy' | 'done';

const fmtQ = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(1));

export default function BarcodeLog() {
  const router = useRouter();
  const goBack = useSafeBack('/tabs/diet');
  const user = useAuthStore((st) => st.user);
  const addMeal = useAppStore((st) => st.addMeal);
  const { can } = useEntitlement();
  useThemeMode();
  const chain = useFieldChain();
  const perm = useBarcodePermission();
  const { slot: slotParam, date: dateParam } = useLocalSearchParams<{ slot?: string; date?: string }>();
  const [slot, setSlot] = useState<Slot>(() => ((MEAL_SLOTS as readonly string[]).includes(slotParam ?? '') ? slotParam : mealOfNow()) as Slot);
  const today = localDate();
  const logDate = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) && dateParam <= today ? dateParam : today;

  // 카메라가 없는 빌드 · 웹은 이름으로 찾기부터
  const [stage, setStage] = useState<Stage>(barcodeCameraAvailable ? 'cam' : 'done');
  const [code, setCode] = useState('');
  const [ans, setAns] = useState<BarAnswer | null>(null);
  const [item, setItem] = useState<BarItem | null>(null);
  const [near, setNear] = useState(false);
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [finding, setFinding] = useState(false);
  const [miss, setMiss] = useState(false);
  const [kcalTxt, setKcalTxt] = useState('');
  const [pTxt, setPTxt] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  const show = (it: BarItem | null, isNear = false) => {
    setItem(it); setNear(isNear);
    if (it) setQty(it.q);
  };

  const onCode = useCallback((raw: string) => {
    if (lock.current) return;
    const norm = normGtin(raw);
    if (!norm) return; // 검증 숫자가 틀린 읽기는 버린다 — 카메라가 곧 다시 읽는다
    lock.current = true;
    haptic.select();
    setCode(norm); setStage('busy'); setMiss(false);
    lookupBarcode(norm).then((a) => {
      setAns(a);
      show(a?.item ?? null);
      setName(a?.name ?? '');
      setStage('done');
    }).catch(() => {
      showAlert('찾지 못했어요', '연결을 확인하고 다시 비춰 주세요.');
      lock.current = false;
      setStage('cam');
    });
  }, []);

  const again = () => {
    lock.current = false;
    setAns(null); setCode(''); show(null); setName(''); setMiss(false); setKcalTxt(''); setPTxt('');
    setStage(barcodeCameraAvailable ? 'cam' : 'done');
  };

  async function findByName() {
    const q = name.trim();
    if (!q || finding) return;
    setFinding(true); setMiss(false);
    try {
      const a = await lookupFoodName(q);
      if (a?.item) show(a.item, a.exact === false);
      else setMiss(true);
    } catch {
      showAlert('찾지 못했어요', '연결을 확인하고 다시 해 주세요.');
    } finally {
      setFinding(false);
    }
  }

  async function record(one: MealEntryItem | null) {
    if (!user || saving) return;
    if (!one) {
      showAlert('숫자를 확인해 주세요', '이름과 열량을 적어야 기록할 수 있어요.');
      return;
    }
    if (EAT_GUIDE_LOG_FEATURE && !can(EAT_GUIDE_LOG_FEATURE)) {
      router.push(`/subscribe?f=${EAT_GUIDE_LOG_FEATURE}` as never);
      return;
    }
    setSaving(true);
    try {
      const { record: rec, queued } = await saveMeal(user.uid, slot, [one], 'manual', logDate);
      addMeal(rec);
      haptic.success();
      if (queued) {
        queueMealSave(rec);
        showAlert('기록했어요', '이 기기에 먼저 기록했어요. 연결된 상태로 식단 탭을 열면 서버에도 올려요.');
      } else {
        void flushPendingMeals(user.uid).catch(() => {});
      }
      goBack();
    } catch {
      haptic.error();
      showAlert('기록하지 못했어요', '잠시 뒤 다시 해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  const meal = item ? barMealItem(item, qty) : null;
  const recLabel = t('{m}으로 기록', { m: tr(slot) });

  return (
    <Screen>
      <TopBar title="바코드로 담기" onBack={goBack} />
      <Body>
        <View style={s.slots}>
          {MEAL_SLOTS.map((m) => (
            <PressableScale key={m} haptic="select" onPress={() => setSlot(m)} style={[s.slot, slot === m && s.slotOn]}
              accessibilityRole="button" accessibilityState={{ selected: slot === m }}>
              <Text style={[s.slotTxt, slot === m && s.slotTxtOn]}>{m}</Text>
            </PressableScale>
          ))}
        </View>

        {stage !== 'done' ? (
          !perm.granted ? (
            <View style={s.block}>
              <Text style={s.lead}>상품 바코드를 읽으려면 카메라를 허용해 주세요. 사진은 저장되거나 전송되지 않아요.</Text>
              {perm.canAsk
                ? <PrimaryBtn label="카메라 허용하기" onPress={() => { void perm.ask(); }} />
                : <PrimaryBtn label="설정에서 카메라 켜기" onPress={() => { void Linking.openSettings(); }} />}
              <PressableScale style={s.linkBtn} onPress={() => setStage('done')} accessibilityRole="button">
                <Text style={s.linkTxt}>카메라 없이 이름으로 찾기</Text>
              </PressableScale>
            </View>
          ) : (
            <View style={s.block}>
              <View style={s.cam}>
                <BarcodeCamera onCode={onCode} paused={stage === 'busy'} />
                <View style={s.frame} pointerEvents="none" />
                {stage === 'busy' ? <View style={s.busy}><ActivityIndicator color="#fff" /></View> : null}
              </View>
              <Text style={s.lead}>포장지의 바코드를 네모 안에 비추세요.</Text>
              <PressableScale style={s.linkBtn} onPress={() => { lock.current = true; setStage('done'); }} accessibilityRole="button">
                <Text style={s.linkTxt}>바코드가 없어요 — 이름으로 찾기</Text>
              </PressableScale>
            </View>
          )
        ) : (
          <View style={s.block}>
            {code ? (
              <View style={s.head}>
                <Text style={s.title}>{ans?.found ? (ans.name ?? '') : t('표에 없는 바코드예요')}</Text>
                <Text style={s.meta}>{ans?.found && ans.maker ? `${ans.maker} · ${code}` : code}</Text>
              </View>
            ) : null}

            {item && meal ? (
              <View style={s.card}>
                {item.n !== (ans?.name ?? '') || !code ? <Text style={s.cardName}>{item.n}</Text> : null}
                <Text style={s.big}>{t('{kcal}kcal · 단백질 {p}g', { kcal: meal.kcal, p: meal.p })}</Text>
                <Text style={s.meta}>
                  {item.g1
                    ? t('1{u} {g}{w} 기준 · 식약처 식품영양성분 DB', { u: tr(item.u), g: Math.round(item.g1), w: item.ml ? 'ml' : 'g' })
                    : t('100{u} 당 값으로 계산 · 식약처 식품영양성분 DB', { u: item.u })}
                </Text>
                {near ? <Text style={s.warn}>이름이 꼭 같은 상품은 없어 비슷한 음식의 값이에요. 포장지 숫자와 다르면 아래에 직접 적어 주세요.</Text> : null}
                <View style={s.qtyRow}>
                  <PressableScale style={s.qtyBtn} haptic="select" onPress={() => setQty((q) => barQty(item.u, q, -1))} accessibilityRole="button" accessibilityLabel={t('양 줄이기')}>
                    <Text style={s.qtyBtnTxt}>−</Text>
                  </PressableScale>
                  <Text style={s.qty}>{fmtQ(qty)}{tr(item.u)}</Text>
                  <PressableScale style={s.qtyBtn} haptic="select" onPress={() => setQty((q) => barQty(item.u, q, 1))} accessibilityRole="button" accessibilityLabel={t('양 늘리기')}>
                    <Text style={s.qtyBtnTxt}>+</Text>
                  </PressableScale>
                </View>
                <PrimaryBtn label={recLabel} onPress={() => { void record(meal); }} loading={saving} />
              </View>
            ) : (
              <>
                <Text style={s.lead}>
                  {code && ans?.found ? '이 상품의 영양 값은 아직 표에 없어요. 이름으로 다시 찾아볼 수 있어요.'
                    : code ? '이름으로 찾아보거나, 포장지의 영양정보를 보고 직접 적어 주세요.'
                      : '상품이나 음식 이름으로 찾아요.'}
                </Text>
                <View style={s.findRow}>
                  <TextInput value={name} onChangeText={(v) => { setName(v); setMiss(false); }} placeholder={t('상품 이름 — 신라면, 바나나맛우유')}
                    placeholderTextColor={colors.placeholder} style={s.input} returnKeyType="search" onSubmitEditing={() => { void findByName(); }} maxLength={40} />
                  <PressableScale style={s.findBtn} onPress={() => { void findByName(); }} disabled={finding || !name.trim()} accessibilityRole="button">
                    {finding ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={s.findTxt}>찾기</Text>}
                  </PressableScale>
                </View>
                {miss ? <Text style={s.warn}>이 이름으로는 찾지 못했어요. 이름을 줄여 보거나 아래에 직접 적어 주세요.</Text> : null}

                <Text style={s.sub}>포장지의 영양정보를 보고 직접 적기</Text>
                <View style={s.findRow}>
                  <TextInput {...chain(0)} value={kcalTxt} onChangeText={setKcalTxt} placeholder={t('열량 kcal')} placeholderTextColor={colors.placeholder}
                    style={s.input} keyboardType="decimal-pad" maxLength={6} />
                  <TextInput {...chain(1, true)} value={pTxt} onChangeText={setPTxt} placeholder={t('단백질 g')} placeholderTextColor={colors.placeholder}
                    style={s.input} keyboardType="decimal-pad" maxLength={5} />
                </View>
                <Text style={s.meta}>먹은 만큼의 숫자를 적어요. 이름은 위 칸에 적은 것으로 기록해요.</Text>
                <PressableScale style={s.linkBtn} onPress={() => router.push(`/my-food?name=${encodeURIComponent(name.trim().slice(0, 40))}` as never)} accessibilityRole="button">
                  <Text style={s.linkTxt}>자주 먹는 제품이면 내 음식으로 만들어 두기</Text>
                </PressableScale>
                <PrimaryBtn label={recLabel} onPress={() => { void record(manualMealItem(name, kcalTxt, pTxt)); }} loading={saving}
                  disabled={!name.trim() || !kcalTxt.trim()} style={s.gap} />
              </>
            )}

            {barcodeCameraAvailable ? (
              <PressableScale style={s.linkBtn} onPress={again} accessibilityRole="button">
                <Text style={s.linkTxt}>{code ? '다른 바코드 읽기' : '바코드 읽기'}</Text>
              </PressableScale>
            ) : null}
            {item ? (
              <PressableScale style={s.linkBtn} onPress={() => show(null)} accessibilityRole="button">
                <Text style={s.linkTxt}>값이 다르면 이름으로 다시 찾기 · 직접 적기</Text>
              </PressableScale>
            ) : null}
          </View>
        )}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  slots: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  slotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  slotTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  slotTxtOn: { color: colors.onAccent },
  block: { gap: 12 },
  lead: { fontSize: 14, lineHeight: 20, color: colors.mid },
  cam: { height: 260, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { position: 'absolute', width: '78%', height: 120, borderRadius: 12, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  head: { gap: 2 },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink },
  meta: { fontSize: 12, lineHeight: 17, color: colors.muted },
  card: { gap: 10, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  cardName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  big: { fontSize: 22, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  warn: { fontSize: 12.5, lineHeight: 18, color: colors.mid },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginVertical: 4 },
  qtyBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  qtyBtnTxt: { fontSize: 22, fontWeight: '700', color: colors.ink },
  qty: { minWidth: 84, textAlign: 'center', fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  findRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.line2, color: colors.ink, fontSize: 15 },
  findBtn: { minWidth: 64, minHeight: 46, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  findTxt: { fontSize: 14, fontWeight: '800', color: colors.onAccent },
  sub: { fontSize: 14, fontWeight: '800', color: colors.ink, marginTop: 10 },
  gap: { marginTop: 4 },
  linkBtn: { minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  linkTxt: { fontSize: 13, fontWeight: '700', color: colors.mid, textDecorationLine: 'underline' },
}));
