/**
 * 코치에게 말한 대로 루틴에 반영하는 카드(2027-01-03) — 답 바로 아래에 바뀌는 것을 한 줄씩 보여 주고, 누르면 바뀐다. 누른 뒤에는 되돌리기.
 * "체스트프레스는 4세트로" → '가슴어깨 · 체스트프레스 머신 3 → 4세트' [루틴에 반영하기]
 * 무엇이 바뀌는지는 utils/coachEdit.ts, 누른 뒤의 일은 services/coachEditNow.ts.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from './Text';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { exById } from '../data/exercises';
import { useCareDay } from '../hooks/useCareDay';
import { useAppStore } from '../stores/appStore';
import { useAuthStore } from '../stores/authStore';
import { applyEdit, editDraft, editUndoable, undoEditNow } from '../services/coachEditNow';
import { runName, type EditDraft, type EditLine } from '../utils/coachEdit';
import { daySets, prescription, type Lv } from '../utils/prescription';
import { shortDay } from '../utils/restDays';
import type { CoachMessage } from '../services/aiService';
import { t, tr } from '../i18n';

const nameOf = (id: string): string => tr(exById(id)?.n ?? runName(id) ?? '');
const timed = (id: string): boolean => (exById(id)?.r ?? '').includes('초');
/** 오른쪽 글 — '3 → 4세트' · '50kg' · '추가 · 3세트' · '빼기' */
function what(l: EditLine, whole: boolean): string {
  const sets = l.sets ? (l.sets[0] && l.sets[0] !== l.sets[1] && l.op !== 'swap' ? t('{a} → {b}세트', { a: l.sets[0], b: l.sets[1] }) : t('{sets}세트', { sets: l.sets[1] })) : '';
  const load = [l.kg ? `${l.kg}kg` : '', l.reps ? (timed(l.id) ? t('{r}초', { r: l.reps }) : t('{r}회', { r: l.reps })) : ''].filter(Boolean).join(' × ');
  return [l.op === 'drop' ? t('빼기') : l.op === 'add' && !whole ? t('추가') : l.op === 'swap' ? t('바꾸기') : '', sets, load].filter(Boolean).join(' · ');
}

export function CoachEdit({ msg }: { msg: CoachMessage }) {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid);
  const plan = useAppStore((st) => st.plan);
  const profile = useAppStore((st) => st.profile);
  const session = useAppStore((st) => st.session);
  const [busy, setBusy] = useState(false);
  const day = useCareDay();
  const d = useMemo(() => (msg.edited ? null : editDraft(msg)), [msg, plan, profile, day]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!msg.edit || !uid) return null;
  const run = async (fn: () => Promise<unknown>) => { if (busy) return; setBusy(true); try { await fn(); } finally { setBusy(false); } };

  if (msg.edited) {
    const undo = editUndoable(msg);
    return (
      <View style={[s.card, s.done]}>
        <PressableScale haptic="select" hitSlop={10} style={s.shrink} accessibilityRole="link" onPress={() => router.navigate('/tabs/plan')}>
          <Text style={s.doneTxt}>{t('루틴에 반영했어요')} ›</Text>
        </PressableScale>
        {undo ? (
          <PressableScale hitSlop={10} disabled={busy} onPress={() => void run(() => undoEditNow(uid, msg))} accessibilityRole="button">
            <Text style={s.undo}>되돌리기</Text>
          </PressableScale>
        ) : null}
      </View>
    );
  }
  if (!d) return null;
  const missing = d.missing.length ? t('{v}: 앱에 없는 운동이라 넣지 못해요', { v: d.missing.join(', ') }) : '';
  if (!d.lines.length) {
    return <View style={s.card}><Text style={s.note}>{missing || t('지금 루틴에 이미 그렇게 되어 있어요')}</Text></View>;
  }
  return (
    <View style={s.card}>
      <Text style={s.lbl}>{title(d)}</Text>
      {d.kind === 'build' ? d.plan.days.map((x, i) => <Day key={i} d={x} lv={(profile?.level ?? 2) as Lv} first={!i} />) : groups(d.lines).map(([day, list], g) => (
        <View key={day} style={g ? s.group : null}>
          <Text noTr style={s.day}>{tr(day)}</Text>
          {list.map((l) => (
            <View key={l.key} style={s.row}>
              <View style={s.grow}>
                <Text noTr style={[s.name, l.op === 'drop' && s.gone]}>{nameOf(l.id)}</Text>
                {l.from ? <Text noTr style={s.sub}>{t('{v} 대신', { v: nameOf(l.from) })}</Text> : null}
                {l.said ? <Text noTr style={s.sub}>{t("'{v}'와 가장 비슷한 운동이에요", { v: l.said })}</Text> : null}
              </View>
              <Text noTr style={s.what}>{what(l, d.kind === 'new')}</Text>
            </View>
          ))}
        </View>
      ))}
      {missing ? <Text noTr style={s.note}>{missing}</Text> : null}
      {d.kind !== 'change' && plan ? <Text style={s.note}>{d.until ? t('{d}까지 이 루틴으로 해요. 그 뒤에 지금 루틴으로 돌아갈지 물어볼게요.', { d: shortDay(d.until) }) : t('지금 루틴 대신 이 루틴으로 바뀌어요. 되돌릴 수 있어요.')}</Text>
        : session ? <Text style={s.note}>지금 하는 운동은 그대로 두고 다음 운동부터 바뀌어요.</Text> : null}
      <PressableScale style={s.btn} disabled={busy} onPress={() => void run(() => applyEdit(uid, msg, d))} accessibilityRole="button">
        <Text style={s.btnTxt}>루틴에 반영하기</Text>
      </PressableScale>
    </View>
  );
}

const title = (d: EditDraft): string => (d.kind === 'change' ? t('루틴에서 바뀌는 것') : d.until ? t('{d}까지 할 루틴', { d: shortDay(d.until) }) : t('새 루틴 · {n}일', { n: d.plan.days.length }));
function groups(lines: readonly EditLine[]): [string, EditLine[]][] {
  const by = new Map<string, EditLine[]>();
  for (const l of lines) by.set(l.day, [...(by.get(l.day) ?? []), l]);
  return [...by];
}
function Day({ d, lv, first }: { d: EditDraft['plan']['days'][number]; lv: Lv; first: boolean }) {
  return (
    <View style={first ? null : s.group}>
      <Text noTr style={s.day}>{tr(d.name)}</Text>
      <Text noTr style={s.list}>{d.ids.map((id) => { const e = exById(id); return e ? `${tr(e.n)} ${t('{sets}세트', { sets: prescription(e, lv, daySets(d)).sets })}` : ''; }).filter(Boolean).join(' · ')}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { alignSelf: 'stretch', marginTop: 8, borderWidth: 1, borderColor: colors.line2, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  lbl: { fontSize: 12, fontWeight: '800', color: colors.mid, marginBottom: 8 },
  group: { marginTop: 12 },
  day: { fontSize: 12.5, color: colors.mid, marginBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 34 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  name: { fontSize: 15, fontWeight: '700', color: colors.ink, lineHeight: 21 },
  gone: { color: colors.muted, textDecorationLine: 'line-through' },
  sub: { fontSize: 12, color: colors.mid, lineHeight: 17 },
  what: { fontSize: 14, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'], flexShrink: 0, maxWidth: '50%', textAlign: 'right' },
  list: { fontSize: 14, color: colors.ink, lineHeight: 21 },
  note: { fontSize: 12.5, lineHeight: 18, color: colors.mid, marginTop: 8 },
  btn: { minHeight: 46, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 12 },
  btnTxt: { fontSize: 15, fontWeight: '700', color: colors.bg },
  done: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingVertical: 6 },
  doneTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, color: colors.mid },
}));
