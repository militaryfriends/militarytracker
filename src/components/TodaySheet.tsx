/**
 * 운동 조절(12/25 대표: "운동을 하러 가서 아픈 부위가 있다거나 … 운동 시간이 40분밖에 없다고 가정했을 때").
 * 시간 · 아픈 곳 · 컨디션을 고르면 오늘 운동이 어떻게 바뀌는지 그 자리에서 보여 주고, [이대로 하기]를 눌러야 바뀐다.
 * 저장된 루틴은 건드리지 않는다 — 계산은 utils/todayFit.ts, 저장은 appStore.applyToday(기기에만).
 *
 * 들어오는 곳은 셋(오늘 · 운동 탭 · 운동 중 화면), 시트는 하나다.
 *  · TodayTune  = 지금 걸린 것 한 줄 + '운동 조절' 글자 버튼(시트까지 품는다)
 *  · TodaySheet = 시트만(운동 중 화면은 머리줄이 버튼이라 시트만 쓴다)
 */
import { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PrimaryBtn } from './ui';
import { PressableScale, Segmented, haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { exById } from '../data/exercises';
import { JOINTS, jointName, jointWords, type Joint } from '../data/joints';
import { useAppStore, useRestPrefs, type SessionState } from '../stores/appStore';
import { useCareDay } from '../hooks/useCareDay';
import { prescription, roundMinutes, type Lv } from '../utils/prescription';
import { restFor } from '../utils/restPref';
import {
  MINUTES, baseItems, baseOf, betterDay, careDay, doneCounts, fitCtx, fitToday, isOn, lateMin, leftSecOf, minsFor, nowFit, staysOn, timeLeft, todayOf, type FitItem, type FitResult, type Today,
} from '../utils/todayFit';
import { t, tr } from '../i18n';

/** 운동 중에는 '지금부터' 남은 시간이라 10분도 고를 수 있다 */
const MINUTES_LEFT: readonly number[] = [10, ...MINUTES.filter((m) => m <= 40)];

/** 지금 걸린 것 한 줄 — '40분 안에 · 무릎 피해서 · 가볍게'. 없으면 ''. 세 곳부터는 몇 곳인지만(이름을 다 적으면 뒤가 잘린다). short = 좁은 머리줄용, 두 곳부터 */
export const todayWords = (x: Today, short = false): string => [
  x.mins != null ? t('{n}분 안에', { n: x.mins }) : '',
  x.pain.length > (short ? 1 : 2) ? t('{n}곳 피해서', { n: x.pain.length }) : x.pain.length ? t('{j} 피해서', { j: jointWords(x.pain) }) : '',
  x.light ? t('가볍게') : '',
].filter(Boolean).join(' · ');

/** 오늘 고른 것을 얹은 이 날의 운동 — 오늘 · 운동 탭이 종목 수 · 세트 · 분을 같은 값으로 보이게 */
export function useTodayFit(ids: readonly string[]): FitResult & { today: Today; on: boolean; sets: number; minutes: number } {
  const care = useAppStore((s) => s.care);
  const profile = useAppStore((s) => s.profile);
  const prefs = useRestPrefs();
  const day = useCareDay();
  const key = ids.join(',');
  return useMemo(() => {
    const today = todayOf(care, day);
    const ctx = fitCtx(profile, prefs);
    const list = key.split(',').filter(Boolean);
    const mins = minsFor(list, today.mins);
    const r = fitToday(baseItems(list, ctx.level), ctx, { pain: today.pain, light: today.light, leftSec: mins != null ? mins * 60 : null });
    return { ...r, today, on: isOn(today), sets: r.items.reduce((a, x) => a + x.sets, 0), minutes: roundMinutes(r.sec) };
  }, [care, profile, prefs, day, key]);
}

interface Source {
  /** 운동 전 — 이 날의 종목 · 전체 날 · 몇 번째 날. 운동 중이면 안 넘긴다(진행 중인 운동을 바꾼다) */
  ids?: readonly string[];
  days?: readonly { name: string; ids: readonly string[] }[];
  dayIdx?: number;
  /** 아픈 곳이 거의 안 걸리는 다른 날로 바꾸기 */
  onOtherDay?: (idx: number) => void;
  /** 이 값을 골라 둔 채로 연다(코치에게 "무릎 아파요" 라고 한 뒤) — 눌러야 바뀌는 것은 같다 */
  preset?: Today;
  /** [이대로 하기]로 정말 바꿨을 때 */
  onApplied?: () => void;
}

/** 지금 걸린 것 한 줄 + '운동 조절'. quiet = 걸린 것이 있을 때만 보인다 */
export function TodayTune({ quiet, ...src }: Source & { quiet?: boolean }) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const care = useAppStore((s) => s.care);
  const now = todayOf(care, useCareDay());
  const on = isOn(now);
  if (quiet && !on && !open) return null;
  const words = on ? todayWords(now) : t('운동 조절');
  return (
    <>
      <PressableScale haptic="select" hitSlop={8} style={s.tune} onPress={() => setOpen(true)}
        accessibilityRole="button" accessibilityLabel={[t('운동 조절'), on ? words : t('시간 · 아픈 곳 · 컨디션')].join(' · ')}>
        <Ionicons name="options-outline" size={14} color={colors.ink} />
        <Text noTr loose style={s.tuneTxt} numberOfLines={3} maxFontSizeMultiplier={1.3}>{words}</Text>
      </PressableScale>
      {open ? <TodaySheet {...src} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function TodaySheet({ onClose, ...src }: Source & { onClose: () => void }) {
  const session = useAppStore((s) => s.session);
  // 운동 중 화면에서 열었는데 그 사이 운동이 끝났으면 닫힌 것으로 본다
  if (!src.ids && !session) return null;
  return <Sheet {...src} session={src.ids ? null : session} onClose={onClose} />;
}

function Sheet({ ids, days, dayIdx, onOtherDay, preset, onApplied, session, onClose }: Source & { session: SessionState | null; onClose: () => void }) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const profile = useAppStore((s) => s.profile);
  const care = useAppStore((s) => s.care);
  const applyToday = useAppStore((s) => s.applyToday);
  const prefs = useRestPrefs();
  const lv = (profile?.level ?? 2) as Lv;
  // 여는 순간의 값에서 시작한다 — 닫으면 버린다
  const [was] = useState<Today>(() => (session
    ? { pain: session.fit?.pain ?? [], light: session.fit?.light ?? false, mins: session.fit?.mins ?? null }
    : todayOf(care, careDay())));
  const [pain, setPain] = useState<Joint[]>(preset?.pain ?? was.pain);
  const [light, setLight] = useState(preset?.light ?? was.light);
  /** undefined = 시간은 안 건드렸다(운동 중이면 처음 정한 끝 시각을 그대로 지킨다) */
  const [picked, setPicked] = useState<number | null | undefined>(preset && preset.mins !== was.mins ? preset.mins : undefined);
  const [openedAt] = useState(() => Date.now());
  // 운동 중에 다시 열면 '40분'이 아니라 지금 실제로 남은 시간을 보여 준다(다 썼으면 '그대로')
  const leftNow = timeLeft(session?.fit, openedAt);
  const startMin = session ? (leftNow != null ? Math.round(leftNow / 60) : null) : was.mins;
  const chosen = picked === undefined ? startMin : picked;
  // '짧게 20분' 같은 루틴은 아무것도 안 골라도 그 시간에 맞춰 시작한다
  const mins = ids ? minsFor(ids, chosen) : chosen;

  const base = useMemo<FitItem[]>(
    () => (session ? baseOf(session) : baseItems(ids ?? [], lv)),
    [session, ids, lv],
  );
  const ctx = useMemo(() => ({ ...fitCtx(profile, prefs), ...(session ? { done: doneCounts(session.data) } : {}) }), [profile, prefs, session]);
  const leftSec = session && picked === undefined ? leftSecOf(session, ctx, session.fit?.until ?? null, openedAt) : mins != null ? mins * 60 : null;
  const calc = useMemo(() => fitToday(base, ctx, { pain, light, leftSec }), [base, ctx, pain, light, leftSec]);
  // 하는 중이면 열기만 했을 때는 지금 목록 그대로. 정한 시간보다 늦어지고 있으면 남은 시간에 맞춘 목록을 먼저 보여 준다
  const cur = useMemo(() => (session ? nowFit(session, ctx) : null), [session, ctx]);
  const late = !!session && lateMin(session, ctx, openedAt) > 0;
  const changed = late || pain.join() !== was.pain.join() || light !== was.light || (picked !== undefined && (!!session || picked !== was.mins));
  const r = cur && !changed ? cur : calc;

  // 원래 걸리는 시간보다 짧은 것만 고를 수 있게 — 45분짜리 운동에 '50분'은 아무 일도 안 한다
  const cap = ids ? minsFor(ids, null) : null;
  const plain = useMemo(() => fitToday(base, ctx, { pain, light, leftSec: cap != null ? cap * 60 : null }), [base, ctx, pain, light, cap]);
  // 코치에게 "45분밖에 없어요" 라고 한 값 · 지금 남은 시간도 고를 수 있게 넣는다. 거기에 붙은 값(39분 옆의 40분)은 뺀다
  const extra = [startMin, preset?.mins].filter((m): m is number => m != null);
  const opts = [...new Set([...(session ? MINUTES_LEFT : MINUTES).filter((m) => !session || !extra.some((x) => x !== m && Math.abs(x - m) <= 3)), ...extra])]
    .filter((m) => m * 60 < plain.sec || m === chosen).sort((a, b) => b - a);

  const restOf = (id: string) => {
    const e = exById(id);
    return r.rest[id] ?? (e ? restFor(prefs, id, prescription(e, lv).rest) : 0);
  };
  const rows = r.items.map((x) => {
    const done = ctx.done?.[x.id] ?? 0;
    const orig = base.find((b) => b.id === x.id);
    return {
      id: x.id, left: x.sets - done, rest: restOf(x.id), from: x.from, fresh: !x.from && !orig,
      setsCut: !!orig && orig.sets !== x.sets, restCut: x.id in r.rest,
    };
  }).filter((x) => x.left > 0);

  const heavy = pain.length > 0 && base.length > 0 && r.hit / base.length >= 0.6;
  const other = !session && days && dayIdx !== undefined ? betterDay(days, dayIdx, pain) : -1;

  const toggle = (j: Joint) => { setPain((p) => JOINTS.filter((x) => (x === j ? !p.includes(j) : p.includes(x)))); };
  const apply = () => {
    if (changed) {
      applyToday({ pain, light, ...(picked !== undefined ? { mins: picked } : {}) });
      haptic.success();
      onApplied?.();
    }
    onClose();
  };

  // 하는 중에는 10분 아래도 그대로 말한다(전체 운동 시간은 5분 단위 · 10분부터)
  const minutes = (sec: number) => (session && sec < 600 ? Math.max(1, Math.round(sec / 60)) : roundMinutes(sec));
  const before = minutes(cur ? cur.sec : r.beforeSec);
  const after = minutes(r.sec);
  // 남는 종목이 없는데 '약 10분'이라고 하면 거짓말이다(어깨 · 팔꿈치가 다 아픈 가슴날)
  const none = rows.length === 0 && base.length > 0;
  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.dim}>
        <PressableScale haptic={false} scaleTo={1} style={s.dimTap} onPress={onClose} accessibilityLabel={t('닫기')} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}>
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title} accessibilityRole="header">운동 조절</Text>
              <Text style={s.sub}>{session ? '남은 운동만 바뀌고, 끝낸 세트는 그대로예요.' : '오늘 할 운동만 바뀌고, 루틴은 그대로예요.'}</Text>
            </View>
            <PressableScale hitSlop={10} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('닫기')}>
              <Ionicons name="close" size={22} color={colors.mid} />
            </PressableScale>
          </View>

          <ScrollView style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false}>
            {opts.length ? (
              <>
                <Text style={s.label}>{session ? '남은 시간' : '쓸 수 있는 시간'}</Text>
                <Segmented label={session ? t('남은 시간') : t('쓸 수 있는 시간')} value={String(chosen ?? 0)}
                  options={[{ value: '0', label: t('그대로') }, ...opts.map((m) => ({ value: String(m), label: t('{n}분', { n: m }) }))]}
                  onChange={(v) => setPicked(v === '0' ? null : Number(v))} />
                {!session && staysOn(care, chosen, careDay()) ? <Text style={s.note}>끌 때까지 이 시간에 맞춰요.</Text> : null}
              </>
            ) : null}

            <Text style={s.label}>아픈 곳</Text>
            <View style={s.grid}>
              {JOINTS.map((j) => {
                const on = pain.includes(j);
                return (
                  <PressableScale key={j} haptic="select" style={[s.cell, on && s.cellOn]} onPress={() => toggle(j)}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={jointName(j)}>
                    <Text noTr style={[s.cellTxt, on && s.cellTxtOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3}>{jointName(j)}</Text>
                  </PressableScale>
                );
              })}
            </View>
            {pain.length ? <Text style={s.note}>끌 때까지 계속 피해요. 하다가 아프면 멈추고, 오래가면 진료부터 받으세요.</Text> : null}

            <Text style={s.label}>컨디션</Text>
            <Segmented label={t('컨디션')} value={light ? 'light' : 'usual'} onChange={(v) => setLight(v === 'light')}
              options={[{ value: 'usual', label: t('평소대로') }, { value: 'light', label: t('가볍게') }]} />

            <View style={s.out}>
              <Text style={s.outHead}>
                {none ? t('남은 운동이 없어요') : session
                  ? (before === after ? t('남은 운동 약 {a}분', { a: after }) : t('남은 운동 약 {b}분 → 약 {a}분', { b: before, a: after }))
                  : (before === after ? t('약 {a}분', { a: after }) : t('약 {b}분 → 약 {a}분', { b: before, a: after }))}
              </Text>
              {heavy || (none && pain.length > 0) ? (
                <View style={s.other}>
                  <Text noTr style={s.otherTxt}>
                    {none
                      ? [t('남은 종목이 모두 {j}에 힘이 실려요.', { j: jointWords(pain) }), session ? t('여기까지 하고 끝내도 괜찮아요.') : t('쉬어 가도 괜찮아요.')].join(' ')
                      : [t('오늘은 대부분 {j}에 힘이 실리는 종목이에요.', { j: jointWords(pain) }), other < 0 ? t('쉬어 가도 괜찮아요.') : ''].join(' ').trim()}
                  </Text>
                  {other >= 0 && days && onOtherDay ? (
                    <PressableScale haptic="select" style={s.otherBtn} onPress={() => { applyToday({ pain, light, ...(picked !== undefined ? { mins: picked } : {}) }); onOtherDay(other); onClose(); }}
                      accessibilityRole="button">
                      <Text style={s.otherBtnTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t('{name}부터 하기', { name: tr(days[other].name) })}</Text>
                    </PressableScale>
                  ) : null}
                </View>
              ) : null}
              {rows.map((x) => (
                <View key={x.id} style={s.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.rowName, (x.from || x.fresh) && s.rowNew]} numberOfLines={2}>{exById(x.id)?.n ?? ''}</Text>
                    {x.from ? <Text noTr style={s.rowFrom} numberOfLines={1}>← {tr(exById(x.from)?.n ?? '')}</Text>
                      : x.fresh ? <Text style={s.rowFrom}>새로 넣었어요</Text> : null}
                  </View>
                  <Text style={[s.rowNum, (x.setsCut || !!x.from) && s.rowNew]}>{t('{sets}세트', { sets: x.left })}</Text>
                  <Text style={[s.rowRest, x.restCut && s.rowNew]}>{t('휴식 {v}초', { v: x.rest })}</Text>
                </View>
              ))}
              {r.dropped.length ? (
                <Text style={s.drop}>{t('오늘은 빼요 · {names}', { names: r.dropped.map((d) => tr(exById(d.id)?.n ?? '')).join(', ') })}</Text>
              ) : null}
            </View>
          </ScrollView>
          <PrimaryBtn label={changed ? '이대로 하기' : '닫기'} onPress={apply} style={s.btn} />
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  tune: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, flexShrink: 1 },
  tuneTxt: { fontSize: 12.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },

  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  dimTap: { flex: 1, minHeight: 40 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 18, paddingHorizontal: 18, maxHeight: '92%' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 3 },
  scroll: { flexGrow: 0, marginTop: 4 },
  scrollInner: { paddingBottom: 14 },
  label: { fontSize: 13, fontWeight: '700', color: colors.mid, marginTop: 14, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    flexBasis: '22%', flexGrow: 1, minHeight: 44, borderRadius: 12, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
  },
  cellOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  cellTxt: { fontSize: 13.5, fontWeight: '600', color: colors.mid },
  cellTxtOn: { color: colors.bg, fontWeight: '700' },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 8 },
  out: { marginTop: 18, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 9 },
  outHead: { fontSize: 15, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  other: { gap: 8 },
  otherTxt: { fontSize: 13, lineHeight: 19, color: colors.mid },
  otherBtn: { alignSelf: 'flex-start', minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line2, paddingHorizontal: 14, justifyContent: 'center' },
  otherBtnTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  rowName: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  rowFrom: { fontSize: 11.5, color: colors.muted, marginTop: 1 },
  rowNum: { fontSize: 12.5, color: colors.muted, fontVariant: ['tabular-nums'] },
  rowRest: { fontSize: 12.5, color: colors.muted, minWidth: 72, textAlign: 'right', fontVariant: ['tabular-nums'] },
  rowNew: { color: colors.ink, fontWeight: '700' },
  drop: { fontSize: 12.5, lineHeight: 18, color: colors.muted },
  btn: { marginTop: 4 },
}));
