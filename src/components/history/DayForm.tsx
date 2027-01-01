/**
 * 하루 운동을 적는 칸(2027-01-02) — 지난 운동 적기 · 고치기(app/history/add)와 가져온 날 고치기(app/history/import)가 같이 쓴다.
 * 날짜 · 이름 · 시간 · 종목마다 세트. 세트 더하기는 바로 앞 세트를 그대로 옮긴다.
 */
import { useState } from 'react';
import { Modal, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { Card } from '../ui';
import ExerciseMedia from '../ExerciseMedia';
import { ExercisePicker } from '../SessionPlayer';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, haptic, PressableScale } from '../../ui';
import { exById, isNoLoad } from '../../data/exercises';
import { useAppStore } from '../../stores/appStore';
import { useAppLocked } from '../../stores/lockStore';
import { usePopup } from '../../stores/popupStore';
import { doneKey } from '../../hooks/useFieldChain';
import { fmtDateKo, isTimed } from '../../utils/stats';
import { showAlert } from '../../utils/alert';
import { LOG_MAX_EX, MAX_SETS_PER_EX } from '../../utils/logSplit';
import type { DayDraft, DraftEx } from '../../utils/importLog';
import type { SetDetail } from '../../types';
import { t, tr } from '../../i18n';
import { DayPick } from './DayPick';

const num = (v: string): number => { const n = Number(v.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };
const show = (n: number) => (n > 0 ? String(Math.round(n * 100) / 100) : '');

export function DayForm({ value, onChange, today, work, place }: {
  value: DayDraft; onChange: (d: DayDraft) => void; today: string; work: ReadonlySet<string>;
  /** 안 적은 이름 대신 보일 말 */
  place?: string;
}) {
  useThemeMode();
  const env = useAppStore((x) => x.profile?.env ?? 'gym');
  const locked = useAppLocked();
  const [cal, setCal] = useState(!value.date);
  const [adding, setAdding] = useState(false);
  usePopup(adding && !locked);
  const put = (i: number, x: DraftEx | null) => onChange({ ...value, exs: x ? value.exs.map((y, k) => (k === i ? x : y)) : value.exs.filter((_, k) => k !== i) });

  return (
    <>
      <Card style={s.card}>
        <PressableScale style={s.row} onPress={() => setCal((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: cal }}>
          <Text style={s.k}>날짜</Text>
          <Text noTr style={[s.v, !value.date && s.need]}>{value.date ? fmtDateKo(value.date) : t('골라 주세요')}</Text>
          <Ionicons name={cal ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </PressableScale>
        {cal ? <DayPick value={value.date} today={today} work={work} onPick={(date) => { onChange({ ...value, date, end: undefined }); setCal(false); }} /> : null}
        <View style={s.line} />
        <View style={s.row}>
          <Text style={s.k}>이름</Text>
          <TextInput value={value.title} onChangeText={(title) => onChange({ ...value, title })} style={[s.v, s.in]} maxLength={40} returnKeyType="done"
            placeholder={place || t('안 적어도 돼요')} placeholderTextColor={colors.placeholder} accessibilityLabel={t('이름')} />
        </View>
        <View style={s.line} />
        <View style={s.row}>
          <Text style={s.k}>걸린 시간</Text>
          <TextInput {...doneKey()} value={value.min ? String(value.min) : ''} onChangeText={(v) => onChange({ ...value, min: Math.min(360, Math.round(num(v))) || null })} style={[s.v, s.in]}
            keyboardType="number-pad" maxLength={3} placeholder="-" placeholderTextColor={colors.placeholder} accessibilityLabel={`${t('걸린 시간')}, ${t('분')}`} />
          <Text style={s.unit}>분</Text>
        </View>
      </Card>

      {value.exs.map((x, i) => <ExCard key={x.id} x={x} onChange={(y) => put(i, y)} />)}

      <PressableScale style={s.add} onPress={() => setAdding(true)} accessibilityRole="button">
        <Ionicons name="add" size={18} color={colors.ink} />
        <Text style={s.addTxt}>종목 추가</Text>
      </PressableScale>

      <Modal visible={adding && !locked} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setAdding(false)}>
        {adding ? (
          <ExercisePicker mode="add" currentId="" usedKey={value.exs.map((x) => x.id).join(',')} place={env}
            sub={value.exs.length ? t('{n}개 담았어요. 이어서 더 고를 수 있어요.', { n: value.exs.length }) : t('그날 한 종목을 모두 고르세요.')}
            onClose={() => setAdding(false)}
            onPick={(id) => {
              if (value.exs.length >= LOG_MAX_EX) { showAlert('종목 추가', t('한 번에 {n}종목까지 적을 수 있어요.', { n: LOG_MAX_EX })); return; }
              haptic.success();
              onChange({ ...value, exs: [...value.exs, { id, sets: [{ w: 0, r: 0 }] }] });
            }} />
        ) : null}
      </Modal>
    </>
  );
}

function ExCard({ x, onChange }: { x: DraftEx; onChange: (x: DraftEx | null) => void }) {
  useThemeMode();
  const e = exById(x.id);
  const timed = isTimed(x.id);
  const bare = timed || (!!e && isNoLoad(e));
  const set = (i: number, v: SetDetail | null) => onChange({ ...x, count: undefined, vol: undefined, sets: v ? x.sets.map((y, k) => (k === i ? v : y)) : x.sets.filter((_, k) => k !== i) });
  return (
    <Card style={s.card}>
      <View style={s.head}>
        <ExerciseMedia exId={x.id} rounded={10} style={s.thumb} dim={0.3} />
        <Text style={s.name} numberOfLines={2}>{e?.n ?? x.id}</Text>
        <PressableScale hitSlop={4} style={s.icon} onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel={t('{n} 빼기', { n: tr(e?.n ?? x.id) })}>
          <Ionicons name="close" size={20} color={colors.muted} />
        </PressableScale>
      </View>
      {!x.sets.length && x.count ? (
        <View style={s.only}>
          <Text style={s.onlyTxt}>{t('{n}세트만 적혀 있어요', { n: x.count })}</Text>
          <PressableScale onPress={() => onChange({ id: x.id, sets: Array.from({ length: x.count! }, () => ({ w: 0, r: 0 })) })} hitSlop={10} accessibilityRole="button"><Text style={s.link}>세트 적기 ›</Text></PressableScale>
        </View>
      ) : (
        <>
          {x.sets.map((v, i) => <SetRow key={i} n={i + 1} v={v} bare={bare} timed={timed} onChange={(y) => set(i, y)} onDrop={x.sets.length > 1 ? () => set(i, null) : undefined} />)}
          {x.sets.length < MAX_SETS_PER_EX ? (
            <PressableScale style={s.more} onPress={() => { haptic.tap(); onChange({ ...x, sets: [...x.sets, { ...(x.sets[x.sets.length - 1] ?? { w: 0, r: 0 }) }] }); }} accessibilityRole="button">
              <Text style={s.link}>세트 추가</Text>
            </PressableScale>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** 세트 한 줄 — 적는 동안의 글자('62.')는 여기서 들고 있고, 숫자만 위로 올린다 */
function SetRow({ n, v, bare, timed, onChange, onDrop }: { n: number; v: SetDetail; bare: boolean; timed: boolean; onChange: (v: SetDetail) => void; onDrop?: () => void }) {
  useThemeMode();
  const [w, setW] = useState(show(v.w));
  const [r, setR] = useState(show(v.r));
  // 앞 줄을 지우면 이 줄에 다른 세트가 온다
  const W = num(w) === v.w ? w : show(v.w), R = num(r) === v.r ? r : show(v.r);
  return (
    <View style={s.set}>
      <Text noTr style={s.no}>{n}</Text>
      {bare ? <View style={{ flex: 1 }} /> : (
        <>
          <TextInput {...doneKey()} value={W} onChangeText={(x) => { const c = x.replace(/[^0-9.,]/g, ''); setW(c); onChange({ ...v, w: Math.min(1000, num(c)) }); }} style={s.num} keyboardType="decimal-pad" maxLength={6}
            placeholder="0" placeholderTextColor={colors.placeholder} selectTextOnFocus accessibilityLabel={t('{n}세트 무게, kg', { n })} />
          <Text noTr style={s.unit}>kg</Text>
        </>
      )}
      <TextInput {...doneKey()} value={R} onChangeText={(x) => { const c = x.replace(/\D/g, ''); setR(c); onChange({ ...v, r: Math.min(timed ? 7200 : 1000, num(c)) }); }} style={s.num} keyboardType="number-pad" maxLength={4}
        placeholder="0" placeholderTextColor={colors.placeholder} selectTextOnFocus accessibilityLabel={timed ? t('{n}세트 시간, 초', { n }) : t('{n}세트 횟수', { n })} />
      <Text style={s.unit}>{timed ? '초' : '회'}</Text>
      {onDrop ? (
        <PressableScale style={s.icon} onPress={onDrop} accessibilityRole="button" accessibilityLabel={t('{n}세트 지우기', { n })}>
          <Ionicons name="remove-circle-outline" size={19} color={colors.mid} />
        </PressableScale>
      ) : <View style={s.icon} />}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  card: { paddingVertical: 6, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50 },
  k: { width: 74, fontSize: 13.5, fontWeight: '600', color: colors.muted },
  v: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '700', color: colors.ink },
  need: { color: colors.accent },
  in: { paddingVertical: 10 },
  line: { height: 1, backgroundColor: colors.line },
  unit: { fontSize: 13, color: colors.muted },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  thumb: { width: 40, height: 40 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  icon: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  only: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  onlyTxt: { fontSize: 13.5, color: colors.mid },
  link: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  more: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line, marginTop: 4 },
  set: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  no: { width: 20, fontFamily: FONT.num, fontSize: 15, color: colors.muted },
  num: { flex: 1, minWidth: 0, minHeight: 40, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.panel2, textAlign: 'center', fontFamily: FONT.num, fontSize: 18, color: colors.ink },
  add: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, marginTop: 2, marginBottom: 12,
    borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line2,
  },
  addTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
}));
