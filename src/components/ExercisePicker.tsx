/**
 * 종목 고르기 시트 — 운동 중(SessionPlayer: 교체 · 추가)과 운동 탭 그날 루틴(plan: 추가, 12/20)이 같이 쓴다.
 * 이미 들어 있는 종목(usedKey)은 빼고 보여 준다 — 같은 종목이 두 번이면 기록이 뭉개진다.
 */
import { repsText } from '../utils/prescription';
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { View, TextInput, StyleSheet, FlatList } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale, PRESS_SCALE } from '../ui';
import { exById, exFilter, Exercise, PART_LABEL } from '../data/exercises';
import ExerciseMedia from './ExerciseMedia';
import { t as tx } from '../i18n';

export function ExercisePicker({
  mode, currentId, usedKey, place, onClose, onPick,
}: {
  /** swap = 운동 중 종목 교체 · add = 운동 중 세션 끝에 추가 · plan = 운동 탭에서 그날 루틴 끝에 추가 */
  mode: 'swap' | 'add' | 'plan';
  /** 교체할 종목(swap) — 없으면 '같은 부위' 거르기도 없다 */
  currentId?: string;
  /** 세션에 있는 종목 id 를 ','로 이은 문자열 — 배열을 넘기면 매 렌더 새 참조라 메모가 무효다 */
  usedKey: string;
  place: 'gym' | 'home';
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const cur = currentId ? exById(currentId) : undefined;
  const [sameOnly, setSameOnly] = useState(mode === 'swap');
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const used = new Set(usedKey.split(',').filter(Boolean));
    // 공백을 무시하고 비교 — "벤치 프레스" 로 "벤치프레스" 를 찾는다
    const keyword = q.replace(/\s+/g, '');
    return exFilter({ place, ...(sameOnly && cur ? { part: cur.part } : {}) })
      // 이미 세션에 들어있는 종목은 제외 — 중복되면 기록이 뭉개진다
      .filter((x) => (mode === 'swap' ? x.id !== currentId : true) && !used.has(x.id))
      .filter((x) => !keyword || x.n.replace(/\s+/g, '').includes(keyword) || x.g.replace(/\s+/g, '').includes(keyword));
  }, [place, sameOnly, cur, q, usedKey, mode, currentId]);

  return (
    <View style={[p.root, { paddingTop: insets.top + 16 }]}>
      <View style={p.head}>
        <View style={{ flex: 1 }}>
          <Text style={p.title}>{mode === 'swap' ? '종목 교체' : '종목 추가'}</Text>
          <Text style={p.sub}>
            {mode === 'swap' && cur ? tx('{n} → 다른 종목으로', { n: cur.n }) : mode === 'plan' ? '이 날 루틴 맨 뒤에 들어가요 · 순서는 편집에서 바꿔요' : '세션 맨 뒤에 추가됩니다'}
          </Text>
        </View>
        <PressableScale style={p.close} onPress={onClose}>
          <Ionicons name="close" size={18} color={colors.mid} />
        </PressableScale>
      </View>

      <TextInput
        style={p.search}
        placeholder={tx('종목 검색')}
        placeholderTextColor={colors.muted}
        value={q}
        onChangeText={setQ}
        autoCorrect={false}
      />

      {cur && mode === 'swap' && (
        <View style={p.filterRow}>
          <PressableScale haptic="select" style={[p.chip, sameOnly && p.chipOn]} onPress={() => setSameOnly(true)}>
            <Text style={[p.chipTxt, sameOnly && p.chipTxtOn]}>{tx('같은 부위 ({PART_LABEL})', { PART_LABEL: PART_LABEL[cur.part] })}</Text>
          </PressableScale>
          <PressableScale haptic="select" style={[p.chip, !sameOnly && p.chipOn]} onPress={() => setSameOnly(false)}>
            <Text style={[p.chipTxt, !sameOnly && p.chipTxtOn]}>전체</Text>
          </PressableScale>
        </View>
      )}

      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        contentContainerStyle={p.listInner}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={p.empty}>조건에 맞는 종목이 없습니다.</Text>}
        renderItem={({ item }) => <PickerRow ex={item} onPick={() => onPick(item.id)} />}
      />
    </View>
  );
}

function PickerRow({ ex, onPick }: { ex: Exercise; onPick: () => void }) {
  useThemeMode();
  return (
    <PressableScale style={p.row} scaleTo={PRESS_SCALE.card} onPress={onPick}>
      <ExerciseMedia exId={ex.id} rounded={10} style={p.thumb} dim={0.3} prefetch />
      <View style={{ flex: 1 }}>
        <Text style={p.name}>{ex.n}</Text>
        <Text style={p.meta}>{PART_LABEL[ex.part]} · {ex.g} · {repsText(ex.r)}</Text>
      </View>
      <Text style={p.pick}>선택</Text>
    </PressableScale>
  );
}

const p = themed(() => StyleSheet.create({
  root: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: colors.bg, zIndex: 60,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted, marginTop: 3 },
  close: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: colors.panel2, alignItems: 'center', justifyContent: 'center',
  },
  closeTxt: { fontSize: 15, color: colors.mid },
  search: {
    marginHorizontal: 20, marginTop: 14,
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11,
    fontSize: 14, color: colors.ink,
  },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginTop: 12 },
  chip: {
    backgroundColor: colors.panel2, borderRadius: 20,
    paddingHorizontal: 14, paddingVertical: 8,
    borderWidth: 1, borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 12, fontWeight: '600', color: colors.muted },
  chipTxtOn: { color: colors.bg },
  listInner: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40 },
  empty: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 30 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 14, padding: 10,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  thumb: { width: 48, height: 48 },
  name: { fontSize: 14, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 10.5, color: colors.muted, marginTop: 2 },
  pick: { fontSize: 12, color: colors.mid, fontWeight: '700' },
}));
