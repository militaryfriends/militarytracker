/**
 * PT 기록(2027-01-01) — 부위만 누르면 끝난다. 세기는 기본 '적당했어요', 한 종목 · 선생님 말씀은 선택.
 * 오늘 · 어제 것만 적고, 이미 적은 날이면 그 기록을 고친다. 저장하면 다음에 할 운동을 바로 보여 준다.
 */
import { useMemo, useState } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { Body, PrimaryBtn, Screen, TopBar, useSafeBack } from '../src/components/ui';
import { PressableScale, Segmented, haptic } from '../src/ui';
import { colors, themed, useThemeMode } from '../src/theme';
import { exById, type Exercise } from '../src/data/exercises';
import { useExerciseList } from '../src/stores/mediaStore';
import { useAppStore } from '../src/stores/appStore';
import { useAuthStore } from '../src/stores/authStore';
import { useNextPick } from '../src/hooks/useTodayDay';
import { useToday } from '../src/hooks/useToday';
import { useEntitlement } from '../src/hooks/useEntitlement';
import { exLike, exSearch } from '../src/utils/exSearch';
import { showAlert } from '../src/utils/alert';
import { plusDays } from '../src/utils/restDays';
import { PT_EX, PT_EX_MAX, PT_HARD, PT_MEMO_MAX, PT_PARTS, PT_PART_LABEL, isPt, ptOf, ptPartOf } from '../src/utils/pt';
import { savePt } from '../src/services/ptSave';
import { ptParts, ptWhy } from '../src/components/PtWords';
import type { PtPart, WorkoutLog } from '../src/types';
import { t, tr } from '../src/i18n';

const SETS = 3;
type Day = 'today' | 'yesterday';

export default function PtScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/home');
  const { day: dayParam } = useLocalSearchParams<{ day?: string }>();
  const today = useToday();
  const [day, setDay] = useState<Day>(dayParam === 'yesterday' ? 'yesterday' : 'today');
  const date = day === 'today' ? today : plusDays(today, -1);
  const was = useAppStore((s) => s.logs.find((l) => l.date === date && isPt(l)));
  const [done, setDone] = useState<PtPart[] | null>(null);
  return (
    <Screen>
      <TopBar title="PT 기록" onBack={goBack} />
      <Body>
        {done ? <Done parts={done} date={date} onClose={goBack} /> : (
          <>
            <Segmented<Day> label={t('언제 받았어요?')} value={day} onChange={setDay}
              options={[{ value: 'today', label: '오늘' }, { value: 'yesterday', label: '어제' }]} />
            {/* 날을 바꾸면 그날 기록으로 다시 연다 */}
            <Form key={`${date}:${was?.createdAt ?? ''}`} date={date} was={was} onSaved={setDone} />
          </>
        )}
      </Body>
    </Screen>
  );
}

function Form({ date, was, onSaved }: { date: string; was?: WorkoutLog; onSaved: (parts: PtPart[]) => void }) {
  useThemeMode();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const old = was ? ptOf(was) : undefined;
  const [parts, setParts] = useState<PtPart[]>(old?.parts ?? []);
  const [hard, setHard] = useState<1 | 2 | 3>(old?.hard ?? 2);
  const [memo, setMemo] = useState(old?.memo ?? '');
  const [exs, setExs] = useState<{ id: string; sets: number }[]>(() => (was?.exercises ?? []).filter((x) => x.id !== PT_EX).map((x) => ({ id: x.id, sets: x.sets || SETS })));
  const [more, setMore] = useState(!!(old?.memo || (was && was.exercises.length > 1)));
  const [busy, setBusy] = useState(false);

  const toggle = (p: PtPart) => setParts((v) => PT_PARTS.filter((x) => (x === p ? !v.includes(p) : v.includes(x))));
  const addEx = (e: Exercise) => {
    setExs((v) => (v.some((x) => x.id === e.id) ? v : [...v, { id: e.id, sets: SETS }].slice(0, PT_EX_MAX)));
    // 종목을 고르면 그 부위도 켜 준다 — 두 번 누르지 않게. 전신을 켜 두었으면 그대로
    setParts((v) => (v.includes('full') ? v : PT_PARTS.filter((x) => x === ptPartOf(e.part) || v.includes(x))));
  };
  const step = (id: string, by: number) => setExs((v) => v.map((x) => (x.id === id ? { ...x, sets: Math.min(20, Math.max(1, x.sets + by)) } : x)));

  const save = async () => {
    if (busy || !parts.length) return;
    if (!user) {
      showAlert('가입하면 기록할 수 있어요', '가입 없이 둘러보는 중이라 기록은 남지 않아요.', [
        { text: '닫기', style: 'cancel' }, { text: '가입하기', onPress: () => router.push('/auth/signup') },
      ]);
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    const r = await savePt({ uid: user.uid, date, was, exs, info: { parts, hard, ...(memo.trim() ? { memo: memo.trim() } : {}) } });
    setBusy(false);
    if (r === 'failed') { haptic.error(); showAlert('고치지 못했어요', '인터넷 연결을 확인하고 다시 눌러 주세요.'); return; }
    haptic.success();
    onSaved(parts);
  };

  return (
    <View>
      <Text style={s.q} accessibilityRole="header">PT에서 어디를 운동했어요?</Text>
      <View style={s.tiles}>
        {PT_PARTS.map((p) => {
          const on = parts.includes(p);
          return (
            <PressableScale key={p} haptic="select" style={[s.tile, on && s.tileOn]} onPress={() => toggle(p)}
              accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Text style={[s.tileTxt, on && s.tileTxtOn]} maxFontSizeMultiplier={1.3}>{PT_PART_LABEL[p]}</Text>
            </PressableScale>
          );
        })}
      </View>

      <Text style={s.q}>얼마나 힘들었어요?</Text>
      <Segmented<string> label={t('얼마나 힘들었어요?')} value={String(hard)} onChange={(v) => setHard(Number(v) as 1 | 2 | 3)}
        options={PT_HARD.map((x) => ({ value: String(x.value), label: x.label }))} fit />

      <PressableScale style={s.more} onPress={() => setMore((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: more }}>
        <Text style={s.moreTxt}>운동한 종목 · 선생님 말씀 적기</Text>
        <Text style={s.opt}>안 적어도 돼요</Text>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
      </PressableScale>
      {more ? (
        <View style={s.box}>
          {exs.map((x) => (
            <View key={x.id} style={s.exRow}>
              <Text style={s.exName} numberOfLines={2}>{exById(x.id)?.n ?? x.id}</Text>
              <PressableScale style={s.step} onPress={() => step(x.id, -1)} disabled={x.sets <= 1} accessibilityRole="button" accessibilityLabel={t('세트 줄이기')}>
                <Ionicons name="remove" size={18} color={x.sets <= 1 ? colors.panel3 : colors.ink} />
              </PressableScale>
              <Text style={s.sets} noTr maxFontSizeMultiplier={1.2}>{t('{n}세트', { n: x.sets })}</Text>
              <PressableScale style={s.step} onPress={() => step(x.id, 1)} accessibilityRole="button" accessibilityLabel={t('세트 늘리기')}>
                <Ionicons name="add" size={18} color={colors.ink} />
              </PressableScale>
              <PressableScale style={s.step} onPress={() => setExs((v) => v.filter((y) => y.id !== x.id))} accessibilityRole="button" accessibilityLabel={t('{name} 빼기', { name: tr(exById(x.id)?.n ?? x.id) })}>
                <Ionicons name="close" size={17} color={colors.muted} />
              </PressableScale>
            </View>
          ))}
          {exs.length < PT_EX_MAX ? <ExFind had={exs.map((x) => x.id)} onPick={addEx} /> : null}
          <TextInput style={s.memo} value={memo} onChangeText={(v) => setMemo(v.slice(0, PT_MEMO_MAX))} multiline
            placeholder={t('선생님 말씀 (예: 무릎이 안으로 모이지 않게)')} placeholderTextColor={colors.placeholder} accessibilityLabel={t('선생님 말씀')} />
        </View>
      ) : null}

      <PrimaryBtn label={!parts.length ? '부위를 하나 이상 골라 주세요' : was ? '고친 대로 저장' : '기록하기'} onPress={() => { void save(); }}
        disabled={!parts.length} loading={busy} style={{ marginTop: 20 }} />
    </View>
  );
}

/** 종목 찾기 — 이름 · 줄임말로 찾아 누르면 담긴다 */
function ExFind({ had, onPick }: { had: readonly string[]; onPick: (e: Exercise) => void }) {
  useThemeMode();
  const all = useExerciseList();
  const [q, setQ] = useState('');
  const { hits, like } = useMemo(() => {
    if (!q.trim()) return { hits: [], like: [] };
    const found = exSearch(q, [all]).list;
    const mine = found.filter((e) => !had.includes(e.id)).slice(0, 6);
    return { hits: mine, like: exLike(q, found, all).filter((e) => !had.includes(e.id)).slice(0, Math.max(3, 8 - mine.length)) };
  }, [q, all, had]);
  const row = (e: Exercise) => (
    <PressableScale key={e.id} haptic="select" style={s.hit} onPress={() => { onPick(e); setQ(''); }} accessibilityRole="button">
      <Text style={s.hitTxt} numberOfLines={1}>{e.n}</Text>
      <Ionicons name="add-circle-outline" size={20} color={colors.mid} />
    </PressableScale>
  );
  return (
    <View>
      <TextInput style={s.find} value={q} onChangeText={setQ} placeholder={t('종목 검색 (예: 벤치, 사레레, 데드)')} placeholderTextColor={colors.placeholder}
        autoCorrect={false} returnKeyType="search" accessibilityLabel={t('종목 검색')} />
      {hits.map(row)}
      {like.length ? <Text style={s.like} accessibilityRole="header">비슷한 운동</Text> : null}
      {like.map(row)}
      {q.trim() && !hits.length && !like.length ? <Text style={s.none}>검색 결과가 없습니다.</Text> : null}
    </View>
  );
}

/** 적고 나면 — 다음에 할 운동과 그 까닭. 프리미엄이 아니면 루틴 순서 그대로 보이고, 맞춰 주는 것은 구독 기능이라고 알린다 */
function Done({ parts, date, onClose }: { parts: PtPart[]; date: string; onClose: () => void }) {
  useThemeMode();
  const router = useRouter();
  const today = useToday();
  const plan = useAppStore((s) => s.plan);
  const { can } = useEntitlement();
  const smart = can('routine_reco');
  const pick = useNextPick();
  const would = useNextPick(true);
  const why = smart ? ptWhy(pick, today) : null;
  const next = plan?.days[pick.idx];
  return (
    <View style={s.done}>
      <View style={s.tick}><Ionicons name="checkmark" size={26} color={colors.bg} /></View>
      <Text style={s.doneTitle}>PT를 기록했어요</Text>
      <Text style={s.doneSub}>{[date === today ? t('오늘') : t('어제'), ptParts(parts)].join(' · ')}</Text>
      {next ? (
        <View style={s.next}>
          <Text style={s.nextK}>{pick.why === 'rest' ? '그다음 운동' : '다음 운동'}</Text>
          <Text style={s.nextV}>{next.name}</Text>
          {why ? <Text style={s.nextWhy}>{why}</Text> : null}
          {!smart && would.why ? (
            <PressableScale onPress={() => router.push('/subscribe?f=routine_reco')} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={s.nextWhy}>PT에서 운동한 부위를 피해 골라 드리는 것은 PREMIUM 기능이에요 ›</Text>
            </PressableScale>
          ) : null}
        </View>
      ) : null}
      <PrimaryBtn label="확인" onPress={onClose} style={{ alignSelf: 'stretch', marginTop: 20 }} />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  q: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 24, marginBottom: 12 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexBasis: '22%', flexGrow: 1, minHeight: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
  },
  tileOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tileTxt: { fontSize: 15, fontWeight: '700', color: colors.mid, textAlign: 'center' },
  tileTxtOn: { color: colors.bg },
  more: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginTop: 18 },
  moreTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  opt: { flex: 1, fontSize: 12, color: colors.muted },
  box: { borderRadius: 16, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 8 },
  exRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  exName: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  step: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center' },
  sets: { minWidth: 48, textAlign: 'center', fontSize: 13.5, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  find: {
    minHeight: 46, borderRadius: 12, paddingHorizontal: 14, fontSize: 15, color: colors.ink, minWidth: 0,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
  },
  hit: { flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: colors.line },
  hitTxt: { flex: 1, fontSize: 14, color: colors.ink },
  none: { fontSize: 12.5, color: colors.muted, paddingVertical: 10 },
  like: { fontSize: 12.5, fontWeight: '700', color: colors.mid, paddingTop: 14, paddingBottom: 4, paddingHorizontal: 6 },
  memo: {
    minHeight: 76, borderRadius: 12, padding: 14, fontSize: 14, lineHeight: 20, color: colors.ink, textAlignVertical: 'top', minWidth: 0,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
  },
  done: { alignItems: 'center', paddingTop: 36 },
  tick: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontSize: 21, fontWeight: '800', color: colors.ink, marginTop: 16 },
  doneSub: { fontSize: 14, color: colors.mid, marginTop: 6, textAlign: 'center' },
  next: { alignSelf: 'stretch', marginTop: 26, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, padding: 16 },
  nextK: { fontSize: 12.5, color: colors.muted },
  nextV: { fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 4 },
  nextWhy: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 6 },
}));
