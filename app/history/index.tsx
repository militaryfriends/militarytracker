import { useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, StyleSheet, SectionList, LayoutAnimation } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, EmptyState, GhostBtn, StatFigure, useSafeBack } from '../../src/components/ui';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { exForLog, PART_LABEL } from '../../src/data/exercises';
import { CARDIO_DAY_IDX, cardioById, cardioTitle } from '../../src/data/cardio';
import { doneSteps } from '../../src/utils/cardioFit';
import { PT_HARD, ptOf } from '../../src/utils/pt';
import { ptParts } from '../../src/components/PtWords';
import { WorkoutLog } from '../../src/types';
import { LOGS_KEEP } from '../../src/services/session';
import { getWorkoutLogsBefore } from '../../src/services/workoutService';
import {
  fmtDateKo, fmtDuration, fmtVolume, fmtSets, totalVolume,
} from '../../src/utils/stats';
import { PressableScale, PRESS_SCALE, TYPE } from '../../src/ui';
import { fmtDate, t, tr } from '../../src/i18n';
import { isHeld } from '../../src/utils/pendingHold';
import { mergeByCreatedAt } from '../../src/utils/merge';

export default function HistoryScreen() {
  const mode = useThemeMode();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const goBack = useSafeBack();
  const logs = useAppStore((s) => s.logs);
  // 서버가 여러 번 거절해 보류된 기록(12/21 통9) — '동기화 대기'가 아니라 '올리지 못함'(설정에서 다시 시도 · 지우기)
  const rejects = useAppStore((s) => s.pendingRejects);
  const stats = useAuthStore((s) => s.user?.stats);
  const uid = useAuthStore((s) => s.user?.uid);
  const [openId, setOpenId] = useState<string | null>(null);
  // 기기에는 최근 60건만 있다 — 그 앞은 누를 때 서버에서 이어 읽는다(12/25). 예전엔 60번째에서 목록이 말없이 끝나 옛 기록이 사라진 것 같았다
  const [older, setOlder] = useState<WorkoutLog[]>([]);
  const [more, setMore] = useState<'idle' | 'busy' | 'fail' | 'end'>('idle');
  const canMore = !!uid && more !== 'end' && logs.length >= LOGS_KEEP;
  const all = useMemo(() => (older.length ? mergeByCreatedAt(logs, older, Infinity) : logs), [logs, older]);

  async function loadMore() {
    const last = all[all.length - 1];
    if (!uid || !last || more === 'busy') return;
    setMore('busy');
    try {
      const r = await getWorkoutLogsBefore(uid, last.createdAt);
      // 지금 보이는 것도 같이 든다 — 새 기록이 들어와 기기 60건이 밀려도 가운데가 비지 않게
      setOlder([...all, ...r.logs]);
      setMore(r.end ? 'end' : 'idle');
    } catch {
      setMore('fail');
    }
  }

  // 월별 그룹
  const sections = useMemo(() => {
    const map = new Map<string, WorkoutLog[]>();
    all.forEach((l) => {
      const key = l.date.slice(0, 7); // YYYY-MM
      map.set(key, [...(map.get(key) ?? []), l]);
    });
    const thisYear = String(new Date().getFullYear());
    return [...map.entries()].map(([key, data]) => {
      const m = Number(key.slice(5, 7));
      return {
        // 올해가 아니면 연도까지 — 1월에 보면 작년 12월도 그냥 '12월'이었다
        title: key.startsWith(thisYear) ? t('{n}월', { n: m }) : fmtDate(new Date(Number(key.slice(0, 4)), m - 1, 1), { year: 'numeric', month: 'long' }),
        key,
        data,
      };
    });
  }, [all]);

  if (!logs.length) {
    return (
      <Screen>
        <TopBar title="운동 기록" onBack={goBack} />
        <EmptyState
          text={'아직 완료한 운동이 없습니다.\n첫 운동을 마치면 여기에 쌓입니다.'}
          cta="오늘 운동 시작하기"
          onCta={() => router.replace('/tabs/home')}
        />
      </Screen>
    );
  }

  // 누적치는 서버 요약이 있으면 그쪽 — 앱은 최근 60건만 들고 있다. '총 세트'는 요약에 없어 최근 60건 것만 셌다 → 뺐다(12/25)
  const allLogs = Math.max(stats?.totalLogs ?? 0, logs.length);
  const allVolume = Math.max(stats?.totalVolume ?? 0, totalVolume(logs));

  return (
    <Screen>
      <TopBar
        title="운동 기록"
        onBack={goBack}
        right={
          <PressableScale onPress={() => router.push('/history/records')} hitSlop={14}>
            <Text style={s.prLink}>개인 기록 ›</Text>
          </PressableScale>
        }
      />

      <View style={s.summaryRow}>
        <Summary value={`${allLogs}`} label="총 운동" />
        <Summary value={fmtVolume(allVolume)} label="누적 볼륨" />
      </View>

      <SectionList
        sections={sections}
        // 모드가 바뀌면 줄도 다시 그린다 (renderItem 안에서 색을 읽는다)
        extraData={`${mode}:${openId}:${Object.keys(rejects ?? {}).length}`}
        keyExtractor={(l, i) => l.id ?? `${l.date}-${i}`}
        contentContainerStyle={[s.listInner, { paddingBottom: 40 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        ListFooterComponent={canMore ? (
          <GhostBtn label={more === 'fail' ? '불러오지 못했어요 · 다시 누르기' : '이전 기록 더 보기'}
            loading={more === 'busy'} onPress={() => { void loadMore(); }} style={s.more} />
        ) : undefined}
        renderSectionHeader={({ section }) => (
          <Text style={s.monthLabel}>{section.title}</Text>
        )}
        renderItem={({ item }) => {
          const id = item.id ?? `${item.date}-${item.createdAt}`;
          const open = openId === id;
          const done = item.exercises.filter((x) => x.sets > 0);
          // 유산소(2026-12-05)는 세트 대신 분
          const cardio = item.dayIdx === CARDIO_DAY_IDX;
          const mins = Math.max(1, Math.round(item.durationSec / 60));
          // PT(1/1) — 세트 대신 한 부위와 세기
          const pt = ptOf(item);
          const title = pt ? `PT · ${ptParts(pt.parts)}` : item.dayName || '운동';
          const hard = pt ? PT_HARD.find((x) => x.value === pt.hard)?.label ?? '' : '';
          return (
            <PressableScale scaleTo={PRESS_SCALE.card}
              style={[s.card, open && s.cardOpen]}
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setOpenId(open ? null : id);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={pt ? `${fmtDateKo(item.date)} ${title}` : cardio
                ? t('{fmtDateKo} {v} 유산소 {mins}분', { fmtDateKo: fmtDateKo(item.date), v: item.dayName || '운동', mins })
                : t('{fmtDateKo} {v} {totalSets}세트', { fmtDateKo: fmtDateKo(item.date), v: item.dayName || '운동', totalSets: item.totalSets })}
            >
              <View style={s.cardHead}>
                <View style={{ flex: 1 }}>
                  <Text style={s.date}>
                    {fmtDateKo(item.date)}
                    {item.id?.startsWith('local-')
                      ? <Text style={s.pendingTag}>{'  '}{isHeld(rejects, item.createdAt) ? t('· 올리지 못함') : t('· 동기화 대기')}</Text>
                      : null}
                  </Text>
                  <Text style={s.dayName}>{title}</Text>
                </View>
                <View style={s.cardStats}>
                  <Text style={s.statMain}>{pt ? hard : cardio ? t('{mins}분', { mins }) : t('{totalSets}세트', { totalSets: item.totalSets })}</Text>
                  <Text style={s.statSub}>
                    {pt ? (item.totalSets > 0 ? t('{totalSets}세트', { totalSets: item.totalSets }) : 'PT') : cardio ? '유산소' : item.totalVolume > 0 ? t('볼륨 {fmtVolume}', { fmtVolume: fmtVolume(item.totalVolume) }) : '-'}
                    {!cardio && item.durationSec > 0 ? ` · ${fmtDuration(item.durationSec)}` : ''}
                  </Text>
                </View>
                <Text style={[s.chev, open && s.chevOpen]}>›</Text>
              </View>

              {open && (
                <View style={s.detail}>
                  {pt?.memo ? <Text style={s.ptMemo} noTr selectable>{pt.memo}</Text> : null}
                  {done.length === 0 && !pt?.memo ? <Text style={s.noDetail}>{pt ? '부위만 적은 기록이에요.' : '기록된 세트가 없습니다.'}</Text> : null}
                  {done.map((x, i) => {
                    const cr = cardio ? cardioById(x.id) : undefined;
                    if (cardio) {
                      return (
                        <PressableScale scaleTo={PRESS_SCALE.card} key={`${x.id}-${i}`} style={s.exRow}
                          onPress={() => cr && router.push(`/routine/cardio/${x.id}`)}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.exName}>{cr ? cardioTitle(cr) : item.dayName}</Text>
                            <Text style={s.exPart}>{[t('유산소 · {mins}분', { mins }), tr(PT_HARD.find((h) => h.value === x.cardio?.hard)?.label ?? '')].filter(Boolean).join(' · ')}</Text>
                          </View>
                          <Text style={s.exSets} numberOfLines={2}>{cr ? doneSteps(cr, item).map((st) => t('{set} {min}분', { set: tr(st.set), min: st.min })).join('  ') : ''}</Text>
                        </PressableScale>
                      );
                    }
                    const e = exForLog(x.id);
                    return (
                      <PressableScale scaleTo={PRESS_SCALE.card}
                        key={`${x.id}-${i}`}
                        style={s.exRow}
                        onPress={() => router.push(`/exercise/${x.id}`)}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={s.exName}>{e?.n ?? x.id}</Text>
                          <Text style={s.exPart}>{t('{v} · {sets}세트', { v: e ? PART_LABEL[e.part] : '', sets: x.sets })}</Text>
                        </View>
                        <Text style={s.exSets} numberOfLines={2}>
                          {x.detail?.length
                            ? fmtSets(x.id, x.detail)
                            : t('{sets}세트', { sets: x.sets })}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              )}
            </PressableScale>
          );
        }}
      />
    </Screen>
  );
}

function Summary({ value, label }: { value: string; label: string }) {
  useThemeMode();
  return (
    <View style={s.summary}>
      <StatFigure value={value} />
      <Text style={s.summaryLabel}>{label}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  pendingTag: { color: colors.muted, fontSize: 11, fontWeight: '400' },
  prLink: { fontSize: 12, color: colors.mid, fontWeight: '600' },
  summaryRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  summary: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  summaryLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },

  listInner: { paddingHorizontal: 16, paddingBottom: 40, paddingTop: 10 },
  more: { marginTop: 12 },
  monthLabel: { ...TYPE.label, color: colors.muted, marginTop: 14, marginBottom: 10 },
  card: {
    backgroundColor: colors.panel, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: colors.line, marginBottom: 8,
  },
  cardOpen: { borderColor: colors.line2, backgroundColor: colors.panel2 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  date: { fontSize: 11, color: colors.muted },
  dayName: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 3 },
  cardStats: { alignItems: 'flex-end' },
  statMain: { fontSize: 14, fontWeight: '700', color: colors.ink },
  statSub: { fontSize: 11, color: colors.muted, marginTop: 3 },
  chev: { fontSize: 20, color: colors.muted, marginLeft: 2 },
  chevOpen: { color: colors.ink },

  detail: { marginTop: 14, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, gap: 8 },
  noDetail: { fontSize: 12, color: colors.muted },
  ptMemo: { fontSize: 13.5, lineHeight: 20, color: colors.ink, paddingVertical: 10 },
  exRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  exName: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
  exPart: { fontSize: 11, color: colors.muted, marginTop: 2 },
  exSets: { fontSize: 11, color: colors.mid, textAlign: 'right', maxWidth: 140 },
}));
