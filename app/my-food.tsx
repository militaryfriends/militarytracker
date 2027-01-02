/**
 * 내 음식 만들기 · 고치기(12/25) — 표에 없는 음식을 한 번 적어 두면 골라 담기와 글로 적기에서 바로 나온다.
 *   /my-food                     음식 — 포장지의 영양정보를 보고 적는다
 *   /my-food?mode=recipe         레시피 — 재료를 담아 몇 인분인지로 나눈다
 *   /my-food?id=…                고치기 · 지우기
 *   &name=…                      이름을 미리 적어 둔다(찾다가 없어서 온 경우)
 * 영양성분표 사진(맥스 · 서버 스위치 serverConfig/labelPhoto): AI 는 적힌 숫자를 옮기기만 하고, 표의 % 와 맞지 않는 줄은 '확인해 주세요'로 표시한다.
 * 재료 값은 글로 적기와 같은 서버 음식표 값이다(AI 없음). 저장은 services/myFoods — 기기에 먼저, 서버에는 뒤에서.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { colors, themed, useThemeMode } from '../src/theme';
import { FONT, PressableScale, haptic } from '../src/ui';
import { Screen, TopBar, Body, EmptyState, PrimaryBtn, useSafeBack } from '../src/components/ui';
import { showAlert } from '../src/utils/alert';
import { useAuthStore } from '../src/stores/authStore';
import { askLabelConsent, labelEnabled, lookupTextResult, readLabel, splitFoods, withQty } from '../src/services/mealService';
import { QuotaExceeded, SubscriptionRequired } from '../src/services/aiService';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { doneKey, useFieldChain } from '../src/hooks/useFieldChain';
import { useLeaveGuard } from '../src/hooks/useLeaveGuard';
import { usePhotoPicker } from '../src/components/feedback/PhotoPicker';
import { pickFailText } from '../src/components/feedback/shrink';
import { MyFoodFull, myFoodsNow, openMyFoods, putMyFood, removeMyFood, takeRecipeSeed, useMyFoods } from '../src/services/myFoods';
import { barQty } from '../src/utils/barcodeItem';
import { NUT_META, sumNut, type MealNut, type NutKey } from '../src/utils/mealNut';
import {
  MY_FOOD_MAX, PARTS_MAX, cleanFood, cleanName, labelDoubts, makeRecipe, matchMyFood, newFoodId, numText, perPiece, recipePer,
  type LabelDoubt, type LabelInput, type LabelRow, type MyFood,
} from '../src/utils/myFoods';
import type { MealEntryItem } from '../src/types';
import { t, tr } from '../src/i18n';

/** 표시 순서는 포장지 영양정보와 같게 — 옮겨 적기 쉽게 */
const LABEL_KEYS: NutKey[] = ['na', 'c', 'su', 'fb', 'f', 'tf', 'sf', 'ch'];
const DOUBT: Record<LabelDoubt, string> = {
  energy: '탄수화물 · 단백질 · 지방으로 계산한 열량과 적은 열량이 많이 달라요. 표의 숫자가 맞는지 한 번 더 봐 주세요.',
  sugar: '당류가 탄수화물보다 많아요. 두 숫자가 바뀌지 않았는지 봐 주세요.',
  satfat: '포화지방이 지방보다 많아요. 두 숫자가 바뀌지 않았는지 봐 주세요.',
  huge: '성분을 더하면 무게보다 많아요. 기준량이 맞는지 봐 주세요.',
};
const isMass = (u: string) => u === 'g' || u === 'ml';
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));
const show = (v: number | undefined) => (v == null ? '' : fmt(v));

export default function MyFoodScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const uid = useAuthStore((st) => st.user?.uid);
  const foods = useMyFoods(uid);
  const [ready, setReady] = useState(false);
  useEffect(() => { void openMyFoods(uid).finally(() => setReady(true)); }, [uid]);
  // 고치기 — 기기 사본을 아직 못 읽었으면 읽을 때까지 기다린다(빈 칸으로 열렸다가 채워지지 않게)
  const editing = id ? foods.find((f) => f.id === id) : undefined;
  if (id && !editing) return <Loading gone={ready} />;
  return <Form key={editing?.id ?? 'new'} uid={uid} editing={editing} />;
}

function Loading({ gone }: { gone: boolean }) {
  const goBack = useSafeBack('/tabs/diet');
  return (
    <Screen>
      <TopBar title="내 음식" onBack={goBack} />
      {gone ? <EmptyState text="지운 음식이에요." cta="돌아가기" onCta={goBack} /> : <ActivityIndicator color={colors.mid} style={{ marginTop: 40 }} />}
    </Screen>
  );
}

function Form({ uid, editing }: { uid: string | undefined; editing?: MyFood }) {
  useThemeMode();
  const chain = useFieldChain();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/diet');
  const params = useLocalSearchParams<{ mode?: string; name?: string }>();
  const [seed] = useState(() => (editing ? null : takeRecipeSeed()));
  const recipe = editing ? editing.src === 'recipe' : params.mode === 'recipe' || !!seed;
  const [name, setName] = useState(editing?.n ?? seed?.name ?? cleanName(params.name));
  const [saving, setSaving] = useState(false);

  // ── 음식 ──
  const [whole, setWhole] = useState(!editing?.g);
  const [basis, setBasis] = useState(show(editing?.g));
  const [unitG, setUnitG] = useState(show(editing?.g));
  const [ml, setMl] = useState(!!editing?.ml);
  const [kcal, setKcal] = useState(show(editing?.kcal));
  const [p, setP] = useState(show(editing?.p));
  const [nut, setNut] = useState<Partial<Record<NutKey, string>>>(() => Object.fromEntries(LABEL_KEYS.map((k) => [k, show(editing?.x?.[k])])));

  // ── 영양성분표 사진(12/25) ── 숫자를 옮겨 적어 칸을 채운다. 저장은 회원이 확인한 다음
  const { can } = useEntitlement();
  const picker = usePhotoPicker();
  const [labelOn, setLabelOn] = useState(false);
  const [reading, setReading] = useState(false);
  const [fromLabel, setFromLabel] = useState(editing?.src === 'label');
  const [check, setCheck] = useState<LabelRow[]>([]);
  useEffect(() => {
    if (recipe) return;
    let live = true;
    void labelEnabled().then((on) => { if (live) setLabelOn(on); });
    return () => { live = false; };
  }, [recipe]);
  async function shoot() {
    if (reading) return;
    if (!can('photo_meal')) { router.push('/subscribe?f=photo_meal' as never); return; }
    if (!(await askLabelConsent())) return;
    const { photos, failed } = await picker.pickReport(1, { label: t('영양성분표 찍기 · 고르기'), hint: t('표 전체가 반듯하고 또렷하게 나오게 가까이서 찍어 주세요.') });
    if (!photos.length) {
      if (failed.length) showAlert('사진을 읽지 못했어요', pickFailText(failed[0]));
      return;
    }
    setReading(true);
    try {
      const r = await readLabel(photos[0]);
      if (!r.found) { haptic.warn(); showAlert('영양정보 표를 찾지 못했어요', '표가 화면에 꽉 차게, 글자가 또렷하게 다시 찍어 주세요.'); return; }
      haptic.success();
      if (r.name && !name.trim()) setName(r.name);
      const byG = !!(r.basis || r.unitG);
      setWhole(!byG); setBasis(show(r.basis ?? r.unitG)); setUnitG(show(r.unitG)); setMl(r.ml);
      setKcal(show(r.kcal)); setP(show(r.v.p));
      setNut(Object.fromEntries(LABEL_KEYS.map((k) => [k, show(r.v[k as LabelRow])])));
      setCheck(r.check); setFromLabel(true);
    } catch (e) {
      haptic.error();
      if (e instanceof SubscriptionRequired) router.push('/subscribe?f=photo_meal' as never);
      else if (e instanceof QuotaExceeded) showAlert('오늘 사진 기록을 다 썼어요', e.message);
      else showAlert('사진을 읽지 못했어요', e instanceof Error ? e.message : t('잠시 후 다시 해 주세요.'));
    } finally {
      setReading(false);
    }
  }

  const input = useMemo<LabelInput | null>(() => {
    const k = numText(kcal), pr = numText(p);
    if (k == null || Number.isNaN(k) || Number.isNaN(pr)) return null;
    const x: MealNut = {};
    for (const key of LABEL_KEYS) {
      const v = numText(nut[key] ?? '');
      if (v == null) continue;
      if (Number.isNaN(v)) return null;
      x[key] = v;
    }
    const b = whole ? undefined : numText(basis), g = whole ? undefined : numText(unitG);
    if (Number.isNaN(b) || Number.isNaN(g)) return null;
    return { kcal: k, p: pr ?? 0, x, ...(b ? { basis: b } : {}), ...(g ? { unitG: g } : {}), ml };
  }, [kcal, p, nut, whole, basis, unitG, ml]);
  const per = input ? perPiece(input) : null;
  const doubts = input ? labelDoubts(input) : [];
  const scaled = !!input?.basis && !!input.unitG && input.basis !== input.unitG;

  // ── 레시피 ──
  const [parts, setParts] = useState<MealEntryItem[]>(editing?.parts ?? seed?.parts?.slice(0, PARTS_MAX) ?? []);
  const [serv, setServ] = useState(editing?.serv ?? 1);
  const [text, setText] = useState('');
  const [looking, setLooking] = useState(false);
  const rp = useMemo(() => recipePer(parts, serv), [parts, serv]);
  const missing = parts.filter((i) => i.kcal === 0 && (i.miss || i.approx));
  // 적던 것이 있는데 뒤로 가면 한 번 묻는다(12/25 — 재료를 다 적고 밀어서 뒤로 가면 통째로 사라졌다). 처음 열렸을 때의 내용과 견준다
  const now = JSON.stringify([name.trim(), recipe ? [parts, serv, text.trim()] : [kcal, p, nut, whole ? '' : [basis, unitG, ml]]]);
  const [first] = useState(now);
  const leave = useLeaveGuard(now !== first, {
    title: '저장하지 않고 나갈까요?', message: '나가면 여기에 적은 내용이 사라져요.', stay: '계속 고치기',
  });

  async function addParts() {
    const names = splitFoods(text);
    if (!names.length || looking) return;
    if (parts.length + names.length > PARTS_MAX) {
      showAlert(t('재료는 {n}가지까지 넣어요', { n: PARTS_MAX }), '양이 적은 양념은 빼도 돼요.');
      return;
    }
    setLooking(true);
    try {
      // 내 음식으로 적어 둔 것은 그 값으로, 나머지는 서버 음식표로
      const mine = names.map((n) => matchMyFood(n, myFoodsNow(uid).filter((f) => f.id !== editing?.id)));
      const rest = names.filter((_, i) => !mine[i]);
      const { items, failed } = rest.length ? await lookupTextResult(rest) : { items: [], failed: false };
      const found = mine.filter((x): x is MealEntryItem => !!x);
      if (failed) { showAlert('값을 불러오지 못했어요', '연결을 확인하고 다시 해 주세요.'); return; }
      setParts((cur) => [...cur, ...found, ...items].slice(0, PARTS_MAX));
      setText('');
      haptic.select();
    } finally {
      setLooking(false);
    }
  }
  const bump = (i: number, d: 1 | -1) => setParts((xs) => xs.map((x, j) => (j === i ? withQty(x, barQty(x.u, x.q, d)) : x)));
  const typeQty = (i: number, s: string) => { const v = numText(s); if (v && v > 0) setParts((xs) => xs.map((x, j) => (j === i ? withQty(x, Math.min(v, isMass(x.u) ? 5000 : 100)) : x))); };
  const typeKcal = (i: number, s: string) => {
    const v = numText(s);
    if (v == null || Number.isNaN(v)) return;
    setParts((xs) => xs.map((x, j) => (j === i ? { n: x.n, q: x.q, u: x.u, kcal: Math.round(v), p: x.p, k1: v / x.q, p1: x.p1 } : x)));
  };

  async function save() {
    if (!uid || saving) return;
    const n = cleanName(name);
    if (!n) { showAlert('이름을 적어 주세요', '골라 담기와 글로 적기에서 이 이름으로 찾아요.'); return; }
    const at = new Date().toISOString();
    const id = editing?.id ?? newFoodId();
    let food: MyFood | null;
    if (recipe) {
      // 재료 칸에 적어 두고 [넣기]를 안 눌렀다 — 말없이 빼지 않는다(12/25)
      if (text.trim()) { showAlert('아직 넣지 않은 재료가 있어요', "'넣기'를 눌러 재료에 더한 다음 저장해 주세요."); return; }
      food = makeRecipe(n, parts, serv, id, at);
      if (!food) { showAlert('재료를 넣어 주세요', '재료를 적으면 1인분 칼로리를 계산해요.'); return; }
      if (missing.length) {
        const ok = await new Promise<boolean>((res) => showAlert(t('0kcal 재료가 {n}개 있어요', { n: missing.length }), '표에 없는 재료예요. 칼로리를 적지 않으면 합계에 안 잡혀요.', [
          { text: '칼로리 넣기', style: 'cancel', onPress: () => res(false) }, { text: '그대로 저장', onPress: () => res(true) },
        ]));
        if (!ok) return;
      }
    } else {
      if (!input || !per) { showAlert('숫자를 확인해 주세요', '열량은 꼭 적고, 나머지는 아는 것만 적어요.'); return; }
      food = cleanFood({ id, n, u: '개', ...per, src: fromLabel ? 'label' : 'manual', at });
      if (!food) { showAlert('숫자를 확인해 주세요', '열량은 꼭 적고, 나머지는 아는 것만 적어요.'); return; }
    }
    setSaving(true);
    try {
      await putMyFood(uid, food);
      haptic.success();
      leave();
      goBack();
    } catch (e) {
      if (e instanceof MyFoodFull) showAlert(t('내 음식은 {n}개까지 둘 수 있어요', { n: MY_FOOD_MAX }), '안 쓰는 음식을 지우고 다시 저장해 주세요.');
      else showAlert('저장하지 못했어요', '잠시 후 다시 해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  function askDelete() {
    if (!uid || !editing) return;
    showAlert('이 음식을 지울까요?', '이미 기록한 식단은 그대로 남아요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => { leave(); void removeMyFood(uid, editing.id).then(goBack); } },
    ]);
  }

  // 숫자 칸은 그려지는 차례대로 이어진다 — 포장지를 보며 아홉 칸을 적는데 칸마다 키보드가 닫혔다(12/25)
  let at = 0;
  /** look = 사진에서 옮긴 숫자가 표의 % 와 맞지 않는 줄 — 고치면 표시가 사라진다 · last = 마지막 칸 */
  const field = (label: string, unit: string, value: string, onChange: (v: string) => void, must = false, look = false, last = false) => (
    <View key={label} style={s.row}>
      <Text style={s.rowK}>{label}{must ? <Text style={s.must}>{' '}{tr('필수')}</Text> : null}{look ? <Text style={s.look}>{' '}{tr('확인해 주세요')}</Text> : null}</Text>
      <TextInput {...chain(at++, last)} value={value} onChangeText={(v) => onChange(v.replace(/[^0-9.,]/g, ''))} style={s.rowIn} keyboardType="decimal-pad" maxLength={7}
        placeholder="-" placeholderTextColor={colors.placeholder} accessibilityLabel={`${tr(label)} ${unit}`} selectTextOnFocus />
      <Text style={s.rowU}>{unit}</Text>
    </View>
  );
  const seen = (k: LabelRow) => setCheck((c) => (c.includes(k) ? c.filter((x) => x !== k) : c));
  const recipeNut = recipe ? sumNut([{ q: 1, x: rp.x, xe: rp.xe }]).t : null;

  return (
    <Screen>
      <TopBar title={editing ? (recipe ? '레시피 고치기' : '내 음식 고치기') : recipe ? '레시피 만들기' : '음식 만들기'} onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          <Text style={s.label}>이름</Text>
          <TextInput value={name} onChangeText={setName} style={s.name} maxLength={40} placeholder={recipe ? t('예: 엄마 김치찌개') : t('예: 회사 앞 단백질바')}
            placeholderTextColor={colors.placeholder} accessibilityLabel={t('이름')} returnKeyType="done" />

          {recipe ? (
            <>
              <Text style={s.label}>재료</Text>
              <View style={s.addRow}>
                <TextInput value={text} onChangeText={setText} style={[s.name, s.addIn]} placeholder={t('예: 김치 200g, 돼지고기 150g, 두부 반 모')}
                  placeholderTextColor={colors.placeholder} onSubmitEditing={() => { void addParts(); }} returnKeyType="done" editable={!looking} accessibilityLabel={t('재료')} />
                <PressableScale style={s.addBtn} onPress={() => { void addParts(); }} disabled={looking || !text.trim()} accessibilityRole="button">
                  {looking ? <ActivityIndicator size="small" color={colors.ink} /> : <Text style={s.addTxt}>넣기</Text>}
                </PressableScale>
              </View>
              <Text style={s.note}>쉼표로 여러 개를 한 번에. 한 냄비 · 한 판에 들어간 전체 양을 적어요.</Text>
              {parts.map((x, i) => (
                <PartRow key={`${x.n}#${i}`} x={x} onBump={(d) => bump(i, d)} onQty={(v) => typeQty(i, v)} onKcal={(v) => typeKcal(i, v)}
                  onDrop={() => setParts((xs) => xs.filter((_, j) => j !== i))} />
              ))}
              <View style={s.servRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.servK}>몇 인분인가요?</Text>
                  <Text style={s.noteFlat}>재료 전체를 이만큼으로 나눠 1인분을 계산해요.</Text>
                </View>
                <PressableScale style={s.step} haptic="select" onPress={() => setServ((v) => Math.max(1, v - 1))} accessibilityRole="button" accessibilityLabel={t('줄이기')}>
                  <Ionicons name="remove" size={16} color={colors.ink} />
                </PressableScale>
                <Text style={s.serv}>{serv}</Text>
                <PressableScale style={s.step} haptic="select" onPress={() => setServ((v) => Math.min(50, v + 1))} accessibilityRole="button" accessibilityLabel={t('늘리기')}>
                  <Ionicons name="add" size={16} color={colors.ink} />
                </PressableScale>
              </View>
              <View style={s.sum}>
                <Text style={s.sumK}>1인분</Text>
                <Text style={s.sumV}>{t('{kcal}kcal · 단백질 {p}g', { kcal: Math.round(rp.kcal).toLocaleString(), p: fmt(rp.p) })}</Text>
                {recipeNut ? (
                  <Text style={s.sumX}>
                    {(['c', 'f', 'na'] as NutKey[]).filter((k) => recipeNut[k]).map((k) => `${tr(NUT_META[k].name)} ${Math.round(recipeNut[k]!.v).toLocaleString()}${NUT_META[k].unit}`).join(' · ')
                      || (parts.length ? t('탄수화물 · 지방 · 나트륨은 모든 재료의 값이 있을 때만 나와요.') : '')}
                  </Text>
                ) : null}
              </View>
            </>
          ) : (
            <>
              {labelOn ? (
                <>
                  <PressableScale style={s.shoot} onPress={() => { void shoot(); }} disabled={reading} accessibilityRole="button">
                    {reading ? <ActivityIndicator color={colors.ink} /> : <Ionicons name="camera-outline" size={20} color={colors.ink} />}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.shootT}>{reading ? '표를 옮겨 적는 중이에요' : '영양성분표 찍어서 채우기'}</Text>
                      <Text style={s.noteFlat}>{can('photo_meal') ? '포장지의 영양정보 표를 찍으면 아래 칸을 채워 드려요.' : 'PREMIUM에서 쓸 수 있어요. 아래에 직접 적는 것은 누구나 돼요.'}</Text>
                    </View>
                  </PressableScale>
                  {fromLabel && !editing ? <Text style={s.doubt}>사진에서 옮겨 적은 숫자예요. 포장지와 견줘 보고 저장해 주세요.</Text> : null}
                </>
              ) : null}
              <Text style={s.label}>숫자의 기준</Text>
              <View style={s.seg}>
                {([[true, '1개 통째'], [false, '무게당']] as [boolean, string][]).map(([v, label]) => (
                  <PressableScale key={label} haptic="select" onPress={() => { setWhole(v); if (!v && !basis) setBasis('100'); }} style={[s.segBtn, whole === v && s.segOn]}
                    accessibilityRole="button" accessibilityState={{ selected: whole === v }}>
                    <Text style={[s.segTxt, whole === v && s.segTxtOn]}>{label}</Text>
                  </PressableScale>
                ))}
              </View>
              {whole ? <Text style={s.note}>한 봉지 · 한 개를 다 먹었을 때의 숫자를 적어요. 표가 100g당이면 '무게당'을 골라 주세요.</Text> : (
                <>
                  {field('표의 기준량', ml ? 'ml' : 'g', basis, setBasis)}
                  {field('1개(한 번에 먹는 양)의 무게', ml ? 'ml' : 'g', unitG, setUnitG)}
                  <PressableScale haptic="select" style={s.mlBtn} onPress={() => setMl((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: ml }}>
                    <Ionicons name={ml ? 'checkbox' : 'square-outline'} size={18} color={ml ? colors.ink : colors.muted} />
                    <Text style={s.mlTxt}>마실 것이에요(ml)</Text>
                  </PressableScale>
                  <Text style={s.note}>'100g당 250kcal, 총 내용량 300g'이면 기준량 100, 무게 300을 적어요.</Text>
                </>
              )}
              <Text style={s.label}>영양정보</Text>
              {field('열량', 'kcal', kcal, setKcal, true)}
              {LABEL_KEYS.map((k) => field(NUT_META[k].name, NUT_META[k].unit, nut[k] ?? '', (v) => { setNut((cur) => ({ ...cur, [k]: v })); seen(k as LabelRow); }, false, check.includes(k as LabelRow)))}
              {field('단백질', 'g', p, (v) => { setP(v); seen('p'); }, false, check.includes('p'), true)}
              <Text style={s.note}>포장지에 적힌 순서예요. 없는 줄은 비워 두면 '정보 없음'으로 둬요.</Text>
              {doubts.map((d) => <Text key={d} style={s.doubt}>{DOUBT[d]}</Text>)}
              {per && scaled ? (
                <View style={s.sum}>
                  <Text style={s.sumK}>{t('1개 {g}{u}', { g: fmt(per.g ?? 0), u: ml ? 'ml' : 'g' })}</Text>
                  <Text style={s.sumV}>{t('{kcal}kcal · 단백질 {p}g', { kcal: Math.round(per.kcal).toLocaleString(), p: fmt(per.p) })}</Text>
                </View>
              ) : null}
            </>
          )}

          <PrimaryBtn label={editing ? '고친 대로 저장' : '내 음식에 저장'} onPress={() => { void save(); }} loading={saving} style={s.save} />
          {!editing ? (
            <PressableScale style={s.link} onPress={() => router.replace((recipe ? '/my-food' : '/my-food?mode=recipe') as never)} accessibilityRole="button">
              <Text style={s.linkTxt}>{recipe ? '포장지 영양정보를 보고 적을래요' : '재료를 넣어 레시피로 만들래요'}</Text>
            </PressableScale>
          ) : (
            <PressableScale style={s.link} onPress={askDelete} accessibilityRole="button"><Text style={s.linkTxt}>이 음식 지우기</Text></PressableScale>
          )}
        </Body>
      </KeyboardAvoidingView>
      {picker.element}
    </Screen>
  );
}

/** 재료 한 줄 — 양을 누르면 숫자로 적는다. 표에 없어 0kcal 로 온 재료는 칼로리를 직접 적는다 */
function PartRow({ x, onBump, onQty, onKcal, onDrop }: {
  x: MealEntryItem; onBump: (d: 1 | -1) => void; onQty: (v: string) => void; onKcal: (v: string) => void; onDrop: () => void;
}) {
  useThemeMode();
  const [edit, setEdit] = useState<string | null>(null);
  const zero = useRef(x.kcal === 0 && (x.miss === true || x.approx === true)).current;
  return (
    <View style={s.part}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.partN} numberOfLines={2}>{tr(x.n)}</Text>
        {zero ? (
          <View style={s.zero}>
            <TextInput {...doneKey()} style={s.zeroIn} keyboardType="decimal-pad" maxLength={5} placeholder="kcal" placeholderTextColor={colors.placeholder} onChangeText={onKcal}
              accessibilityLabel={t('{n} 칼로리', { n: x.n })} />
            <Text style={s.partS}>표에 없는 재료예요</Text>
          </View>
        ) : <Text style={s.partS}>{t('{kcal}kcal · 단백질 {p}g', { kcal: x.kcal.toLocaleString(), p: x.p })}</Text>}
      </View>
      <PressableScale style={s.step} haptic="select" onPress={() => { setEdit(null); onBump(-1); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('줄이기')}>
        <Ionicons name="remove" size={16} color={colors.ink} />
      </PressableScale>
      {edit === null ? (
        <PressableScale style={s.qty} onPress={() => setEdit(fmt(x.q))} accessibilityRole="button" accessibilityLabel={t('양 직접 적기')}>
          <Text style={s.qtyTxt}>{fmt(x.q)}{tr(x.u)}</Text>
        </PressableScale>
      ) : (
        <TextInput {...doneKey()} value={edit} autoFocus selectTextOnFocus style={s.qtyIn} keyboardType="decimal-pad" maxLength={5} accessibilityLabel={t('양 직접 적기')}
          onChangeText={(v) => { setEdit(v); onQty(v); }} onBlur={() => setEdit(null)} onSubmitEditing={() => setEdit(null)} />
      )}
      <PressableScale style={s.step} haptic="select" onPress={() => { setEdit(null); onBump(1); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('늘리기')}>
        <Ionicons name="add" size={16} color={colors.ink} />
      </PressableScale>
      <PressableScale onPress={onDrop} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('{n} 빼기', { n: x.n })}>
        <Ionicons name="close" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: colors.mid, marginTop: 16, marginBottom: 8 },
  name: { fontSize: 16, color: colors.ink, paddingVertical: 13, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel },
  addRow: { flexDirection: 'row', gap: 8 },
  addIn: { flex: 1, minWidth: 0, fontSize: 15 },
  addBtn: { minWidth: 62, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  addTxt: { fontSize: 14, fontWeight: '800', color: colors.ink },
  note: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 8 },
  noteFlat: { fontSize: 12, color: colors.muted, lineHeight: 18 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  partN: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  partS: { fontSize: 12, color: colors.mid, marginTop: 2 },
  zero: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  zeroIn: { width: 66, minHeight: 34, paddingVertical: 4, paddingHorizontal: 8, fontSize: 14, color: colors.ink, borderRadius: 10, borderWidth: 1, borderColor: colors.accent },
  step: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line2 },
  qty: { minWidth: 50, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  qtyTxt: { fontFamily: FONT.num, fontSize: 13.5, color: colors.ink, textDecorationLine: 'underline', textDecorationColor: colors.muted },
  qtyIn: { width: 58, minHeight: 36, paddingVertical: 4, paddingHorizontal: 6, textAlign: 'center', fontSize: 15, color: colors.ink, borderRadius: 10, borderWidth: 1, borderColor: colors.accent },
  servRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18 },
  servK: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  serv: { minWidth: 26, textAlign: 'center', fontFamily: FONT.numSemi, fontSize: 18, color: colors.ink },
  sum: { marginTop: 16, padding: 16, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  sumK: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  sumV: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 3, fontVariant: ['tabular-nums'] },
  sumX: { fontSize: 12.5, color: colors.mid, marginTop: 5, lineHeight: 19 },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: { flex: 1, minHeight: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  segTxt: { fontSize: 13.5, fontWeight: '700', color: colors.mid },
  segTxtOn: { color: colors.onAccent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowK: { flex: 1, fontSize: 14.5, color: colors.ink },
  look: { fontSize: 11.5, fontWeight: '800', color: colors.redText },
  shoot: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel },
  shootT: { fontSize: 14.5, fontWeight: '800', color: colors.ink },
  must: { fontSize: 11.5, fontWeight: '700', color: colors.muted },
  rowIn: { width: 92, minHeight: 40, paddingVertical: 6, paddingHorizontal: 10, textAlign: 'right', fontSize: 16, color: colors.ink, borderRadius: 10, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel },
  rowU: { width: 34, fontSize: 13, color: colors.mid },
  mlBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  mlTxt: { fontSize: 13.5, color: colors.ink },
  doubt: { fontSize: 12.5, lineHeight: 19, color: colors.ink, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: colors.panel2 },
  save: { marginTop: 24 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  linkTxt: { fontSize: 13, fontWeight: '700', color: colors.mid, textDecorationLine: 'underline' },
}));
