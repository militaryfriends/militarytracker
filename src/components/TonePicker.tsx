/**
 * 코치 말투 고르기(12/16) — 2×2 칸(존댓말 · 반말 × 짧게 · 자세히) + 바로 바뀌는 예시 말풍선.
 * 코치는 '밀프 코치' 한 명 — 말투만 고른다. 채팅 온보딩 마지막 질문 · 코치 탭 '말투' 화면이 같이 쓴다.
 * 반말 · 존댓말은 한국어에만 있다 — 다른 언어면 길이만 보인다.
 */
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { getLang, t } from '../i18n';
import { TONE_SAMPLE, type CoachTone, type ToneForm, type ToneLen } from '../stores/coachTone';

const FORMS: { k: ToneForm; label: string }[] = [{ k: 'formal', label: '존댓말' }, { k: 'casual', label: '반말' }];
const LENS: { k: ToneLen; label: string }[] = [{ k: 'short', label: '짧게' }, { k: 'long', label: '자세히' }];

export function TonePicker({ value, onChange }: { value: CoachTone; onChange: (t: CoachTone) => void }) {
  useThemeMode();
  const ko = getLang() === 'ko';
  const forms = ko ? FORMS : FORMS.slice(0, 1);
  return (
    <View>
      <View style={s.grid}>
        {forms.map((f) => (
          <View key={f.k} style={s.row}>
            {LENS.map((l) => {
              const on = value.form === f.k && value.len === l.k;
              return (
                <PressableScale key={l.k} haptic="select" style={[s.cell, on && s.cellOn]} onPress={() => onChange({ form: f.k, len: l.k })}
                  accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t('{form} · {len}', { form: t(f.label), len: t(l.label) })}>
                  {ko ? <Text style={[s.form, on && s.on]}>{f.label}</Text> : null}
                  <Text style={[s.len, on && s.on]}>{l.label}</Text>
                </PressableScale>
              );
            })}
          </View>
        ))}
      </View>
      {ko ? (
        <>
          <Text style={s.ex}>예) 밤 11시에 라면을 기록하면</Text>
          <View style={s.bubble}><Text style={s.bubbleTxt} noTr>{TONE_SAMPLE[value.form][value.len]}</Text></View>
        </>
      ) : null}
      <Text style={s.hint}>코치와 대화할 때 오른쪽 위 ⋯ 에서 언제든 바꿀 수 있어요. 아프다는 말에는 말투와 상관없이 존댓말로 안내해요.</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  grid: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  cell: { flex: 1, minHeight: 62, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  cellOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  form: { fontSize: 15, fontWeight: '700', color: colors.ink },
  len: { fontSize: 13, color: colors.mid, marginTop: 2 },
  on: { color: colors.bg },
  ex: { marginTop: 16, fontSize: 12.5, color: colors.muted },
  bubble: { marginTop: 6, alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: colors.panel2, borderRadius: 18, borderTopLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11 },
  bubbleTxt: { fontSize: 14.5, lineHeight: 21, color: colors.ink },
  hint: { marginTop: 12, fontSize: 12.5, lineHeight: 18, color: colors.muted },
}));
