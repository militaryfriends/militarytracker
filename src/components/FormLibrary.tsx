import { memo, useCallback, useMemo, useState } from 'react';
import { cardioFor, cardioOnly, exLike, exSearch } from '../utils/exSearch';
import {
  View, TextInput, StyleSheet, FlatList, Keyboard,
} from 'react-native';
import { Text } from './Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar, useSafeBack } from './ui';
import { colors, themed, useThemeMode } from '../theme';
import { WorkoutSwitch } from './WorkoutSwitch';
import {
  Exercise, Part, partChips, PART_LABEL, EQUIP_LABEL, LEVEL_LABEL, ofPart,
} from '../data/exercises';
import { formByExId } from '../data/formCheck';
import { cardioById } from '../data/cardio';
import { mediaRank } from '../data/mediaAlias';
import { useExerciseList, useMediaItems, useMediaEntry } from '../stores/mediaStore';
import ExerciseMedia from './ExerciseMedia';
import { ExRow, LineRow } from './ExRow';
import { PressableScale, PRESS_SCALE } from '../ui';
import { TabFade } from './TabBar';
import { t, tr } from '../i18n';

type Filter = Part | '전체' | '영상';

const filtersOf = (list: readonly Exercise[]): { key: Filter; label: string }[] => [
  { key: '전체', label: '전체' },
  { key: '영상', label: '영상 있음' },
  ...partChips(list).map((p) => ({ key: p as Filter, label: PART_LABEL[p] })),
];

/** 목록 한 줄 — 그림 있는 종목 두 칸 · 글로 안내하는 종목 한 줄 · 그 머리말 · 유산소로 가는 줄 */
type Row = { key: string } & ({ cards: Exercise[] } | { ex: Exercise } | { head: string } | { cardio: string });

/**
 * 종목과 자세 목록 — 운동 탭의 한 갈래(/tabs/form)와 가입 없이 둘러보기(/browse/form)가 같이 쓴다.
 * guest: 운동 탭 전환(WorkoutSwitch) · 떠 있는 탭 여백 대신 뒤로가기.
 */
export function FormLibrary({ guest = false }: { guest?: boolean }) {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/browse');
  const [filter, setFilter] = useState<Filter>('전체');
  const [q, setQ] = useState('');
  // 영상 목록은 버킷 매니페스트에서 온다 — 앱 실행 중에 갱신될 수 있다
  const media = useMediaItems();
  const all = useExerciseList();
  const filters = useMemo(() => filtersOf(all), [all]);

  // 이름 · 줄임말 · 영어 별명 · 오타까지 — 고른 칸에 없으면 전체에서, 그래도 없으면 가까운 종목(src/utils/exSearch.ts)
  const { rows, note } = useMemo(() => {
    const here = filter === '전체' ? all : filter === '영상' ? all.filter((e) => mediaRank(media, e.id) === 0) : ofPart(all, filter);
    const found = exSearch(q, filter === '전체' ? [all] : [here, all]);
    const cards = found.list.filter((e) => mediaRank(media, e.id) < 2);
    const words = found.list.filter((e) => mediaRank(media, e.id) === 2);
    const a: Row[] = [];
    for (let i = 0; i < cards.length; i += 2) a.push({ key: cards[i].id, cards: cards.slice(i, i + 2) });
    const b: Row[] = words.map((ex) => ({ key: ex.id, ex }));
    if (a.length && b.length) b.unshift({ key: 'head', head: '글로 안내하는 종목' });
    // 찾는 중에 가장 잘 맞는 것이 글로 안내하는 종목이면 그쪽이 먼저
    const wordsFirst = !!q.trim() && !!found.list[0] && mediaRank(media, found.list[0].id) === 2;
    const out = wordsFirst ? [...b, ...a] : [...a, ...b];
    // 러닝머신 · 천국의 계단은 종목이 아니라 유산소 루틴에 있다 — '달리기' · '걷기'처럼 유산소를 찾는 말이면 맨 위에 그 길을 한 줄.
    // 가까운 종목으로 어림잡은 것은 빼고, 그대로 맞은 종목은 아래에 둔다('계단 카프레이즈'처럼 종목을 찾는 말이면 이 줄이 없다)
    const only = cardioOnly(q);
    const cardio = q.trim() && !guest && (only || !found.list.length) ? cardioFor(q) : null;
    if (cardio) out.splice(0, found.near ? out.length : 0, { key: cardio, cardio });
    // 찾은 것 아래에 비슷한 운동(1/2) — '바벨컬'을 치면 덤벨컬 · 해머컬도. 고른 칸과 상관없이 전체에서
    const like = only ? [] : exLike(q, found.list, all);
    const drawn = like.filter((e) => mediaRank(media, e.id) < 2);
    if (like.length) out.push({ key: 'like', head: '비슷한 운동' });
    for (let i = 0; i < drawn.length; i += 2) out.push({ key: `like-${drawn[i].id}`, cards: drawn.slice(i, i + 2) });
    for (const ex of like) if (!drawn.includes(ex)) out.push({ key: `like-${ex.id}`, ex });
    const label = filter === '영상' ? '영상 있는 종목' : filter === '전체' ? '' : PART_LABEL[filter];
    return {
      rows: out,
      note: cardio && found.near ? '' : found.near ? t('같은 이름은 없어서 가까운 종목을 찾았어요')
        : found.at > 0 && found.list.length ? t('{part}에는 없어서 전체에서 찾았어요', { part: label }) : '',
    };
  }, [filter, q, media, all, guest]);

  // 키보드를 닫고 연다 — 아이폰은 뒤로 오면 검색칸이 다시 잡혀 키보드가 결과 절반을 가렸다(12/25 아이폰 시뮬레이터)
  const open = useCallback((id: string) => { Keyboard.dismiss(); router.push(`/exercise/${id}`); }, [router]);

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      {guest ? (
        <TopBar title="종목과 자세" onBack={goBack} />
      ) : (
        <>
          <View style={s.topbar}>
            <Text style={s.title} accessibilityRole="header">운동</Text>
          </View>
          <WorkoutSwitch value="form" />
        </>
      )}

      <View style={s.searchWrap}>
        <TextInput
          style={s.search}
          placeholder={t('종목 검색 (예: 벤치, 사레레, 데드)')}
          placeholderTextColor={colors.placeholder}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={t('종목 검색')}
        />
        {q.length > 0 && (
          <PressableScale style={s.clear} onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('검색어 지우기')}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </PressableScale>
        )}
      </View>

      <View style={s.pillWrap}>
        {filters.map((f) => (
          <PressableScale
            key={String(f.key)}
            style={[s.pill, filter === f.key && s.pillActive]}
            onPress={() => setFilter(f.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: filter === f.key }}
            accessibilityLabel={tr(f.label)}
          >
            <Text style={[s.pillTxt, filter === f.key && s.pillTxtActive]}>{f.label}</Text>
          </PressableScale>
        ))}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={[s.listInner, guest && { paddingBottom: 40 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={7}
        // 찾는 중에는 결과가 바로 보이게 소개 한 줄을 뺀다. 넓혀서 찾았으면 그 말만
        ListHeaderComponent={note ? <Text style={s.descTxt}>{note}</Text>
          : q.trim() ? undefined : <Text style={s.descTxt}>전 종목에 자주 하는 실수와 교정 포인트가 있습니다.</Text>}
        ListEmptyComponent={<Text style={s.empty}>검색 결과가 없습니다.</Text>}
        renderItem={({ item }) => ('cards' in item ? (
          <View style={s.row}>{item.cards.map((e) => <Card key={e.id} ex={e} onPress={open} />)}</View>
        ) : 'ex' in item ? <ExRow ex={item.ex} onPress={open} />
          : 'cardio' in item ? (
            <LineRow name={cardioById(item.cardio)?.name ?? '유산소'} meta={tr('유산소')}
              onPress={() => { Keyboard.dismiss(); router.push(`/routine/cardio/${item.cardio}`); }} />
          ) : <Text style={s.head} accessibilityRole="header">{item.head}</Text>)}
      />
      {guest ? null : <TabFade />}
    </SafeAreaView>
  );
}

const Card = memo(function Card({ ex, onPress }: { ex: Exercise; onPress: (id: string) => void }) {
  useThemeMode();
  const form = formByExId(ex.id);
  const video = !!useMediaEntry(ex.id)?.video;

  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.card} onPress={() => onPress(ex.id)}>
      {/* 그리드에서는 포스터만 — 영상 플레이어를 180개 만들지 않는다 */}
      <ExerciseMedia exId={ex.id} rounded={16} style={s.thumb} dim={0.4} />

      <View style={s.badgeRow}>
        {/* 회색 한 톤 글자 한 줄(검수 3 — 컬러 칩 · 기호를 뺐다) */}
        {video || form ? (
          <Text style={s.metaLine} numberOfLines={1}>
            {[video ? '영상' : null, form ? t('실수 {length} · 포인트 {length2}', { length: form.w.length, length2: form.c.length }) : null].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>

      <Text style={s.name} numberOfLines={1}>{ex.n}</Text>
      <Text style={s.sub} numberOfLines={1}>{PART_LABEL[ex.part]} · {ex.g}</Text>
      <Text style={s.meta2} numberOfLines={1}>
        {ex.eq.map((q) => EQUIP_LABEL[q]).join('/')} · {LEVEL_LABEL[ex.lv]}
      </Text>
    </PressableScale>
  );
});

const s = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  metaLine: { fontSize: 11, color: colors.muted },

  searchWrap: { paddingHorizontal: 16, paddingBottom: 10, justifyContent: 'center' },
  search: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
    fontSize: 14, color: colors.ink,
  },
  // 아래 여백(searchWrap 10)까지 넣고 가운데를 잡아 X 가 5 처져 있었다 — 입력칸 높이에만 맞춘다
  clear: { position: 'absolute', right: 16, top: 0, bottom: 10, width: 44, alignItems: 'center', justifyContent: 'center' },

  // 칩은 가로 스크롤 대신 줄바꿈으로 전부 노출한다.
  // 스크롤바를 전역 CSS 로 숨겨 둔 웹에서는 더 넘어가는지 알 방법이 없고,
  // ScrollView 기본값(flexShrink:1) 탓에 아래 리스트에 눌려 잘리기도 했다
  // 전완 · 전신이 늘어 열한 칸(12/26) — 390 폭에서 두 줄에 들어가게 칸 여백을 15 → 12, 사이를 8 → 6 으로
  pillWrap: {
    flexDirection: 'row', flexWrap: 'wrap', flexShrink: 0,
    paddingHorizontal: 16, paddingBottom: 12, gap: 6,
  },
  pill: {
    backgroundColor: colors.panel2, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 8, minHeight: 40, justifyContent: 'center',
    borderWidth: 1, borderColor: colors.line,
  },
  pillActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  pillTxt: { fontSize: 12.5, fontWeight: '600', color: colors.muted },
  pillTxtActive: { color: colors.bg },

  listInner: { paddingHorizontal: 16, paddingBottom: 132 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  head: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 10, marginBottom: 12 },
  descTxt: { fontSize: 12.5, color: colors.muted, lineHeight: 19, marginBottom: 14 },
  empty: { color: colors.muted, fontSize: 14, textAlign: 'center', marginTop: 40 },

  // 홀수 개일 때 마지막 카드가 전체 폭으로 늘어나지 않게
  card: { flex: 1, maxWidth: '48.5%' },
  thumb: { width: '100%', aspectRatio: 1 },
  badgeRow: { flexDirection: 'row', gap: 4, marginTop: 8, flexWrap: 'wrap' },
  vBadge: {
    backgroundColor: colors.inkSoft, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 0.5, borderColor: colors.inkLine,
  },
  vBadgeTxt: { fontSize: 10, color: colors.ink, fontWeight: '700' },
  okBadge: {
    backgroundColor: colors.goodBg, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 0.5, borderColor: colors.goodLine,
  },
  okBadgeTxt: { fontSize: 10, color: colors.good, fontWeight: '700' },
  errBadge: {
    backgroundColor: colors.wrongBg, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 0.5, borderColor: colors.wrongLine,
  },
  errBadgeTxt: { fontSize: 10, color: colors.wrong, fontWeight: '700' },
  name: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 7 },
  sub: { fontSize: 11, color: colors.mid, marginTop: 2 },
  meta2: { fontSize: 11, color: colors.muted, marginTop: 2 },
}));
