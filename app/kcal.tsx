/**
 * 하루 목표 칼로리 직접 정하기(2027-01-01 의견 "3300칼로리 먹고 싶은데 원하는 칼로리로 … 그런 게 없네요").
 * 식단 탭 목표 카드와 내 정보에서 들어온다. 정하면 식단 탭 · 오늘 탭 · 위젯 · AI 식단 · 코치가 모두 이 숫자를 쓴다(utils/ownKcal.ts).
 *  · 고르는 동안 한 달에 몇 kg 달라지는지와 탄수화물 · 지방이 바로 바뀐다. 단백질은 체중에서 나온 값이라 그대로다.
 *  · 너무 적은 숫자는 정할 수 없고, 많이 올리면 늘어나는 무게의 얼마가 체지방인지 같이 말한다. 막지는 않는다.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { Body, EmptyState, GhostBtn, Notice, PrimaryBtn, Screen, TopBar, useSafeBack } from '../src/components/ui';
import { doneKey } from '../src/hooks/useFieldChain';
import { saveProfile } from '../src/services/authService';
import { useAppStore } from '../src/stores/appStore';
import { useAuthStore } from '../src/stores/authStore';
import { colors, themed, useThemeMode } from '../src/theme';
import { FONT, PressableScale } from '../src/ui';
import { showAlert } from '../src/utils/alert';
import { calcBodyStats } from '../src/utils/body';
import { monthlyChange } from '../src/utils/ownKcal';
import type { UserProfile } from '../src/types';
import { t } from '../src/i18n';

const STEP = 50;
const fmt = (x: number) => x.toLocaleString('ko-KR');

export default function KcalScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/tabs/diet');
  const user = useAuthStore((x) => x.user);
  const patchUser = useAuthStore((x) => x.patchUser);
  const profile = useAppStore((x) => x.profile);
  const setProfile = useAppStore((x) => x.setProfile);
  const weights = useAppStore((x) => x.weights);
  const project = useAppStore((x) => x.project);
  const diet = useAppStore((x) => x.diet);
  const st = useMemo(() => calcBodyStats(profile, weights, project), [profile, weights, project]);
  const [text, setText] = useState(() => (st ? String(st.kcal) : ''));
  const [saving, setSaving] = useState(false);

  if (!st || !profile || !user) {
    return (
      <Screen>
        <TopBar title="하루 목표 칼로리" onBack={back} />
        <EmptyState text="키와 체중을 넣으면 하루 칼로리를 계산해 드려요." cta="내 정보 입력" onCta={() => router.replace('/profile/edit')} />
      </Screen>
    );
  }

  const set = st.kcalSet;
  const n = Math.round((Number(text) || 0) / 10) * 10;
  const ok = n >= set.min && n <= set.max;
  const month = monthlyChange(set.ctx, st.tdee, ok ? n : st.kcal);
  const show = ok ? n : st.kcal;
  const diff = show - st.tdee;
  const fat = Math.round((show * 0.25) / 9);
  const carb = Math.max(0, Math.round((show - st.protein * 4 - fat * 9) / 4));
  const flat = Math.abs(month.kg) < 0.15;
  const fatPct = month.kg > 0 ? Math.round((month.fatKg / month.kg) * 100) : 0;

  const step = (d: 1 | -1) => {
    const from = n > 0 ? n : st.kcal;
    const next = d > 0 ? Math.floor(from / STEP) * STEP + STEP : Math.ceil(from / STEP) * STEP - STEP;
    setText(String(Math.min(set.max, Math.max(set.min, next))));
  };

  async function save(kcal: number) {
    if (!user || !profile || saving) return;
    const { ownKcal: _old, ...rest } = profile;
    const next: UserProfile = kcal === set.auto ? rest : { ...rest, ownKcal: { n: kcal, at: set.at } };
    setSaving(true);
    try {
      await saveProfile(user.uid, next);
      setProfile(next);
      patchUser({ profile: next });
      back();
    } catch {
      showAlert('저장하지 못했어요', '연결을 확인하고 다시 해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  const notes: string[] = [];
  if (set.phase === 'gain' && diff < -100) notes.push(t('지금 목표는 늘리는 쪽인데, 이 칼로리로는 체중이 줄어요.'));
  if (set.phase === 'cut' && diff > 100) notes.push(t('지금 목표는 빼는 쪽인데, 이 칼로리로는 체중이 늘어요.'));
  if (show > set.auto && fatPct >= 60) notes.push(t('근육이 한 달에 붙는 양에는 한도가 있어요. 이만큼 드시면 늘어나는 무게의 약 {p}%는 체지방이에요.', { p: fatPct }));
  if (project?.status === 'active' && show !== set.auto) notes.push(t('목표 몸과 기간은 앱 계산 칼로리로 잡은 거예요. 4주마다 하는 체크인에서 실제 체중으로 다시 맞춰요.'));
  if (diet?.src === 'AI' && show !== st.kcal) notes.push(t('짜 둔 내 식단은 그대로예요. 식단 탭에서 AI로 다시 채우면 새 목표로 짜요.'));

  return (
    <Screen>
      <TopBar title="하루 목표 칼로리" onBack={back} />
      <Body>
        <View style={s.pick}>
          <PressableScale haptic="select" hitSlop={6} style={s.btn} onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel={t('{n}kcal 줄이기', { n: STEP })}>
            <Ionicons name="remove" size={22} color={colors.ink} />
          </PressableScale>
          <View style={s.numBox}>
            <TextInput style={s.num} value={text} onChangeText={(v) => setText(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" selectTextOnFocus maxLength={4} maxFontSizeMultiplier={1.2}
              {...doneKey()} accessibilityLabel={t('하루 목표 칼로리')} />
            <Text style={s.unit} maxFontSizeMultiplier={1.3}>kcal</Text>
          </View>
          <PressableScale haptic="select" hitSlop={6} style={s.btn} onPress={() => step(1)} accessibilityRole="button" accessibilityLabel={t('{n}kcal 늘리기', { n: STEP })}>
            <Ionicons name="add" size={22} color={colors.ink} />
          </PressableScale>
        </View>
        {ok ? (
          <Text style={s.hint}>{n === set.auto ? t('앱이 계산한 숫자예요') : t('앱 계산은 {n}kcal예요', { n: fmt(set.auto) })}</Text>
        ) : (
          <Text style={[s.hint, s.bad]} accessibilityLiveRegion="polite">
            {t('하루 {a}~{b}kcal 사이로 정할 수 있어요.', { a: fmt(set.min), b: fmt(set.max) })}
            {n > 0 && n < set.min ? ' ' : ''}
            {n > 0 && n < set.min ? (set.careful ? t('지금 몸에서는 이보다 적게 드시는 걸 권하지 않아요.') : t('이보다 적으면 근육까지 같이 줄기 쉬워요.')) : ''}
          </Text>
        )}

        <View style={[s.card, !ok && s.dim]}>
          <Line k="예상 체중" v={flat ? t('거의 그대로') : month.kg > 0 ? t('한 달에 약 +{kg}kg', { kg: month.kg.toFixed(1) }) : t('한 달에 약 −{kg}kg', { kg: Math.abs(month.kg).toFixed(1) })}
            sub={Math.abs(diff) < 50 ? t('유지 칼로리와 비슷해요') : diff > 0 ? t('유지 칼로리 {a}kcal보다 하루 {b}kcal 많아요', { a: fmt(st.tdee), b: fmt(diff) }) : t('유지 칼로리 {a}kcal보다 하루 {b}kcal 적어요', { a: fmt(st.tdee), b: fmt(-diff) })} />
          <Line k="탄수화물" v={`${carb}g`} />
          <Line k="단백질" v={`${st.protein}g`} sub={t('체중에 맞춘 양이라 그대로예요')} />
          <Line k="지방" v={`${fat}g`} last />
        </View>

        {ok ? notes.map((x) => (
          <View key={x} style={s.note}>
            <Ionicons name="information-circle-outline" size={16} color={colors.mid} />
            <Text noTr style={s.noteTxt}>{x}</Text>
          </View>
        )) : null}

        <PrimaryBtn label="이 칼로리로 정하기" onPress={() => void save(n)} loading={saving} disabled={!ok || n === st.kcal} style={{ marginTop: 18 }} />
        {set.own ? <GhostBtn label={t('앱 계산 {n}kcal로 되돌리기', { n: fmt(set.auto) })} onPress={() => void save(set.auto)} disabled={saving} style={{ marginTop: 10 }} /> : null}
        <View style={{ marginTop: 12 }}><Notice>숫자는 어림한 값이에요. 실제 변화는 사람마다 달라요.</Notice></View>
      </Body>
    </Screen>
  );
}

function Line({ k, v, sub, last }: { k: string; v: string; sub?: string; last?: boolean }) {
  return (
    <View style={[s.line, last && s.lineLast]}>
      <View style={s.head}><Text style={s.k}>{k}</Text><Text noTr style={s.v}>{v}</Text></View>
      {sub ? <Text noTr style={s.sub}>{sub}</Text> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 14 },
  btn: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  numBox: { flex: 1, minWidth: 0, alignItems: 'center' },
  num: { fontFamily: FONT.num, fontSize: 56, lineHeight: 62, color: colors.ink, textAlign: 'center', alignSelf: 'stretch', paddingVertical: 0, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, fontWeight: '600', color: colors.mid, marginTop: 2 },
  hint: { fontSize: 13.5, lineHeight: 20, color: colors.mid, textAlign: 'center', marginTop: 12 },
  bad: { color: colors.red, fontWeight: '700' },
  card: { backgroundColor: colors.panel, borderRadius: 20, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 18, marginTop: 18 },
  dim: { opacity: 0.45 },
  line: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  lineLast: { borderBottomWidth: 0 },
  head: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 12 },
  k: { fontSize: 14, fontWeight: '700', color: colors.mid },
  v: { fontSize: 18, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  sub: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 4 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 12, paddingHorizontal: 4 },
  noteTxt: { flex: 1, fontSize: 13, lineHeight: 19, color: colors.mid },
}));
