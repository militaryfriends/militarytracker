/** 운동 기록 하나의 종목별 세트(내 기록 › 그날 운동을 누르면 펼쳐진다). 종목을 누르면 그 종목 화면으로 */
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE } from '../../ui';
import { exForLog, PART_LABEL } from '../../data/exercises';
import { CARDIO_DAY_IDX, cardioById, cardioTitle } from '../../data/cardio';
import { doneSteps } from '../../utils/cardioFit';
import { PT_HARD, ptOf } from '../../utils/pt';
import { ptParts } from '../PtWords';
import { fmtSets, fmtVolume } from '../../utils/stats';
import { partsTitle } from '../../utils/importLog';
import { t, tr } from '../../i18n';
import type { WorkoutLog } from '../../types';

/** 목록 한 줄에 쓸 이름과 숫자 — 유산소는 분, PT 는 세기 */
export function logLine(log: WorkoutLog): { title: string; main: string; sub: string } {
  const pt = ptOf(log);
  const mins = Math.max(1, Math.round(log.durationSec / 60));
  const time = log.durationSec > 0 ? t('{mins}분', { mins }) : '';
  if (pt) return { title: `PT · ${ptParts(pt.parts)}`, main: tr(PT_HARD.find((x) => x.value === pt.hard)?.label ?? ''), sub: log.totalSets > 0 ? t('{totalSets}세트', { totalSets: log.totalSets }) : '' };
  if (log.dayIdx === CARDIO_DAY_IDX) return { title: log.dayName || '유산소', main: time || t('{mins}분', { mins }), sub: '' };
  return { title: log.dayName || (log.src ? partsTitle(log) : '') || '운동', main: t('{totalSets}세트', { totalSets: log.totalSets }), sub: time };
}

export function LogDetail({ log, onEdit }: { log: WorkoutLog; /** 직접 적었거나 가져온 기록만 고친다 */ onEdit?: () => void }) {
  useThemeMode();
  const router = useRouter();
  const pt = ptOf(log);
  const cardio = log.dayIdx === CARDIO_DAY_IDX;
  const done = log.exercises.filter((x) => x.sets > 0);
  return (
    <View style={s.detail}>
      {pt?.memo ? <Text style={s.memo} noTr selectable>{pt.memo}</Text> : null}
      {done.length === 0 && !pt?.memo ? <Text style={s.none}>{pt ? '부위만 적은 기록이에요.' : '기록된 세트가 없습니다.'}</Text> : null}
      {done.map((x, i) => {
        if (cardio) {
          const cr = cardioById(x.id);
          return (
            <PressableScale scaleTo={PRESS_SCALE.card} key={`${x.id}-${i}`} style={s.row} onPress={() => cr && router.push(`/routine/cardio/${x.id}`)}>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{cr ? cardioTitle(cr) : log.dayName}</Text>
                <Text style={s.part}>{[t('유산소 · {mins}분', { mins: Math.max(1, Math.round(log.durationSec / 60)) }), tr(PT_HARD.find((h) => h.value === x.cardio?.hard)?.label ?? '')].filter(Boolean).join(' · ')}</Text>
              </View>
              <Text style={s.sets} numberOfLines={2}>{cr ? doneSteps(cr, log).map((st) => t('{set} {min}분', { set: tr(st.set), min: st.min })).join('  ') : ''}</Text>
            </PressableScale>
          );
        }
        const e = exForLog(x.id);
        return (
          <PressableScale scaleTo={PRESS_SCALE.card} key={`${x.id}-${i}`} style={s.row} onPress={() => router.push(`/exercise/${x.id}`)}>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{e?.n ?? x.id}</Text>
              <Text style={s.part}>{t('{v} · {sets}세트', { v: e ? PART_LABEL[e.part] : '', sets: x.sets })}</Text>
            </View>
            <Text style={s.sets} numberOfLines={2}>{x.detail?.length ? fmtSets(x.id, x.detail) : t('{sets}세트', { sets: x.sets })}</Text>
          </PressableScale>
        );
      })}
      {!cardio && log.totalVolume > 0 ? <Text style={s.vol}>{t('볼륨 {fmtVolume}', { fmtVolume: fmtVolume(log.totalVolume) })}</Text> : null}
      {onEdit ? <PressableScale style={s.edit} onPress={onEdit} accessibilityRole="button"><Text style={s.editTxt}>{log.src === 'import' ? '가져온 기록 고치기 ›' : '고치기 ›'}</Text></PressableScale> : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  detail: { gap: 12, paddingBottom: 16 },
  none: { fontSize: 13, color: colors.muted },
  memo: { fontSize: 13.5, lineHeight: 20, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontSize: 14, fontWeight: '600', color: colors.ink },
  part: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sets: { fontSize: 12.5, color: colors.mid, textAlign: 'right', maxWidth: 150 },
  vol: { fontSize: 12, color: colors.muted },
  edit: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  editTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
}));
