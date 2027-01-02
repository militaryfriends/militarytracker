/**
 * 루틴에 무게 · 횟수를 미리 정해 두기(2027-01-03 대표): [60] kg × [10] 회
 * 정해 두면 운동을 시작할 때 칸에 들어가 있다. 비워 두면 지난번에 한 그대로 나온다(utils/aim.ts).
 * 운동 탭 편집 · 종목 화면이 같이 쓴다. 칸을 떠날 때 저장한다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { FONT } from '../ui';
import { isNoLoad, type Exercise } from '../data/exercises';
import { doneKey } from '../hooks/useFieldChain';
import { repTarget } from '../utils/progression';
import type { SetAim } from '../types';
import { t, tr } from '../i18n';

const show = (n?: number): string => (n ? String(n) : '');
const num = (v: string): number | undefined => { const n = parseFloat(v.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : undefined; };

export function AimFields({ e, aim, last, reps, onChange }: {
  e: Exercise; aim?: SetAim;
  /** 비어 있을 때 흐리게 보일 지난 무게 · 횟수 */
  last?: { w: number; r: number } | null;
  /** 지난 기록이 없을 때 흐리게 보일 계획 횟수 */
  reps: string;
  onChange: (v: { w?: number; r?: number }) => void;
}) {
  useThemeMode();
  const [w, setW] = useState(show(aim?.w));
  const [r, setR] = useState(show(aim?.r));
  useEffect(() => { setW(show(aim?.w)); setR(show(aim?.r)); }, [aim?.w, aim?.r]);
  const load = !isNoLoad(e) || !!aim?.w || !!last?.w;
  const timed = !!repTarget(reps)?.timed;
  const name = tr(e.n);
  const save = () => { if (num(w) !== aim?.w || num(r) !== aim?.r) onChange({ w: num(w), r: num(r) }); };
  return (
    <View style={s.row}>
      {load ? (
        <>
          <TextInput {...doneKey()} style={s.in} value={w} onChangeText={setW} onEndEditing={save} onBlur={save} keyboardType="decimal-pad" maxLength={6} selectTextOnFocus
            placeholder={last?.w ? show(last.w) : '-'} placeholderTextColor={colors.placeholder} accessibilityLabel={`${name}, ${t('무게')}, kg`} />
          <Text noTr style={s.unit}>kg</Text>
          <Text noTr style={s.x}>×</Text>
        </>
      ) : null}
      <TextInput {...doneKey()} style={s.in} value={r} onChangeText={setR} onEndEditing={save} onBlur={save} keyboardType="number-pad" maxLength={3} selectTextOnFocus
        placeholder={last?.r ? show(last.r) : reps.replace(/[^\d-]/g, '')} placeholderTextColor={colors.placeholder} accessibilityLabel={`${name}, ${t(timed ? '시간(초)' : '횟수')}`} />
      <Text style={s.unit}>{timed ? '초' : '회'}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5 },
  in: {
    width: 54, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2, paddingHorizontal: 4, paddingVertical: 0,
    textAlign: 'center', fontFamily: FONT.num, fontSize: 16, color: colors.ink,
  },
  unit: { fontSize: 12.5, color: colors.mid },
  x: { fontSize: 13, color: colors.muted, marginHorizontal: 1 },
}));
