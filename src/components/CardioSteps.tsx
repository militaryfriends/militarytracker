/**
 * 유산소 화면의 '기구에 이렇게 넣어요'(2027-01-01 대표: "러닝머신 경사 · 속도, 천국의 계단 속도 다 입력할 수 있게").
 * 구간이 하나면 바로 고칠 수 있게 펴 두고, 여럿이면 누른 구간만 편다. 숫자를 눌러 직접 적거나 − · + 로 바꾼다.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { FONT, PressableScale, haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { FIELD, FIELDS, clampVal, withText, type CardioField, type CardioMachine, type CardioStep } from '../data/cardio';
import { MAX_STEPS } from '../utils/cardioFit';
import { doneKey } from '../hooks/useFieldChain';
import { t, tr } from '../i18n';

type Key = CardioField | 'min';

export function CardioSteps({ machine, steps, at, locked, still, onChange }: {
  machine: CardioMachine;
  steps: readonly CardioStep[];
  /** 지금 하는 구간. 안 하고 있으면 null */
  at: number | null;
  /** 타이머를 켠 뒤 — 시간 · 구간 수는 못 바꾼다(지나간 시간이 어긋난다). 경사 · 속도는 바꿀 수 있다 */
  locked: boolean;
  /** 끝난 뒤 — 보기만 */
  still: boolean;
  onChange: (next: CardioStep[]) => void;
}) {
  useThemeMode();
  const one = steps.length === 1;
  const [open, setOpen] = useState<number | null>(null);
  const keys: Key[] = [...(locked ? [] : ['min' as const]), ...FIELDS[machine]];
  const set = (i: number, k: Key, v: number) => onChange(withText(machine, steps.map((x, n) => (n === i ? { ...x, [k]: clampVal(k, v) } : x))));
  return (
    <View>
      {steps.map((st, i) => {
        const shown = !still && (one || open === i);
        return (
          <View key={i} style={[s.step, at === i && s.stepOn]}>
            <PressableScale haptic="select" scaleTo={1} disabled={still || one} dimDisabled={false} style={s.head} onPress={() => setOpen(open === i ? null : i)}
              accessibilityRole={one ? undefined : 'button'} accessibilityState={one ? undefined : { expanded: shown }}
              accessibilityLabel={[t('{min}분', { min: st.min }), tr(st.set), st.label ? tr(st.label) : ''].filter(Boolean).join(', ')}>
              <Text style={s.min}>{t('{min}분', { min: st.min })}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.set}>{st.set}</Text>
                {st.label ? <Text style={s.label}>{st.label}</Text> : null}
              </View>
              {one || still ? null : <Text style={s.edit}>{shown ? '닫기' : '고치기'}</Text>}
            </PressableScale>
            {shown ? (
              <View style={s.fields}>
                {keys.map((k) => <Field key={k} k={k} v={st[k] ?? FIELD[k].min} onSet={(v) => set(i, k, v)} />)}
                {!locked && !one ? (
                  <PressableScale style={s.drop} onPress={() => { setOpen(null); onChange(steps.filter((_, n) => n !== i)); }} accessibilityRole="button">
                    <Text style={s.dropTxt}>이 구간 빼기</Text>
                  </PressableScale>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {!locked && !still && steps.length < MAX_STEPS ? (
        <PressableScale style={s.add} accessibilityRole="button"
          onPress={() => { const { label: _l, ...end } = steps[steps.length - 1]; onChange([...steps, { ...end, min: 5 }]); setOpen(steps.length); }}>
          <Ionicons name="add" size={17} color={colors.ink} />
          <Text style={s.addTxt}>구간 추가</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** 값 하나 — 숫자를 눌러 적거나 − · + */
function Field({ k, v, onSet }: { k: Key; v: number; onSet: (v: number) => void }) {
  useThemeMode();
  const f = FIELD[k];
  const [text, setText] = useState(String(v));
  const typing = useRef(false);
  useEffect(() => { if (!typing.current) setText(String(v)); }, [v]);
  const done = () => {
    if (!typing.current) return;
    typing.current = false;
    const n = parseFloat(text.replace(',', '.'));
    const next = Number.isFinite(n) ? clampVal(k, n) : v;
    setText(String(next));
    if (next !== v) onSet(next);
  };
  const step = (by: number) => { typing.current = false; haptic.select(); onSet(v + by); };
  const label = `${tr(f.label)} ${tr(f.unit)}`;
  return (
    <View style={s.field}>
      <Text style={s.fLabel}>{f.label}</Text>
      <PressableScale style={s.btn} haptic={false} disabled={v <= f.min} onPress={() => step(-f.step)} accessibilityRole="button" accessibilityLabel={t('{name} 줄이기', { name: label })}>
        <Ionicons name="remove" size={19} color={v <= f.min ? colors.panel3 : colors.ink} />
      </PressableScale>
      <TextInput style={s.input} value={text} keyboardType="decimal-pad" selectTextOnFocus maxLength={4} {...doneKey()}
        onFocus={() => { typing.current = true; }} onChangeText={(x) => { typing.current = true; setText(x.replace(/[^\d.,]/g, '')); }}
        onBlur={done} onSubmitEditing={done} accessibilityLabel={label} maxFontSizeMultiplier={1.2} />
      <PressableScale style={s.btn} haptic={false} disabled={v >= f.max} onPress={() => step(f.step)} accessibilityRole="button" accessibilityLabel={t('{name} 늘리기', { name: label })}>
        <Ionicons name="add" size={19} color={v >= f.max ? colors.panel3 : colors.ink} />
      </PressableScale>
      <Text style={s.unit} numberOfLines={1}>{f.unit}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  step: { borderRadius: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 8, paddingHorizontal: 14 },
  stepOn: { borderColor: colors.ink },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 10 },
  min: { fontSize: 15, fontWeight: '800', color: colors.ink, minWidth: 44 },
  set: { fontSize: 14, fontWeight: '700', color: colors.ink },
  label: { fontSize: 12, color: colors.muted, marginTop: 2 },
  edit: { fontSize: 13, fontWeight: '700', color: colors.mid },
  fields: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 6 },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 54 },
  fLabel: { flex: 1, minWidth: 0, paddingRight: 8, fontSize: 14, fontWeight: '600', color: colors.mid },
  btn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2 },
  input: {
    width: 60, minWidth: 0, minHeight: 44, paddingVertical: 0, marginHorizontal: 6, textAlign: 'center', fontFamily: FONT.num, fontSize: 24, color: colors.ink,
    borderRadius: 12, borderWidth: 1, borderColor: colors.line2,
  },
  unit: { width: 36, marginLeft: 8, fontSize: 12.5, color: colors.muted },
  drop: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  dropTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  add: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, borderRadius: 14,
    borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line2, marginBottom: 8,
  },
  addTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
}));
