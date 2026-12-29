/** 코치 창의 속 — 창 모양 하나에 물음만 갈아 끼운다. 언제 뜨는지는 components/CoachAsk.tsx */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import TourCoach from '../TourCoach';
import { BUST, type CoachPose } from '../../utils/tourCoach';
import { MealEditor, type MealDraft } from '../meal/MealEditor';
import { exById } from '../../data/exercises';
import { useAppStore, useRestPrefs } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { closeAsk, setDone, useCoachAsk, type AskView, type OtherView } from '../../stores/coachAskStore';
import {
  askNowCtx, kitNames, lookFoods, putAvoidNote, putKitNote, putMealNote, putMoveNote, putWeightNote, undoMealNote, undoMoveNote, undoProfileNote, undoWeightNote, type MoveWhere,
} from '../../services/coachDo';
import { applyCoachMove, liveMove, savePlanEdit, undoCoachMove } from '../../services/coachMoves';
import { alreadyThere, leftFoods, leftMove, shutAsk, type CoachNote, type MealNote, type MoveNote } from '../../utils/coachBook';
import { saidUntil } from '../../utils/coachAsk';
import { weightJump } from '../../utils/body';
import { fmtQty } from '../../utils/mealUnit';
import { swapInDay } from '../../utils/planEdit';
import { prescription } from '../../utils/prescription';
import { fitCtx } from '../../utils/todayFit';
import { tuneInfo, type TunePlan } from '../../utils/tunePlan';
import { DURATION, EASE, FONT, PressableScale, haptic } from '../../ui';
import { colors, themed, useThemeMode } from '../../theme';
import type { MealEntryItem } from '../../types';
import { t, tr } from '../../i18n';
import { todoWords } from '../CoachNext';

/** [나중에] — 다시 저절로 묻지 않는다. 바깥을 누르거나 뒤로 가면 대답을 안 한 것이다(한 번 더 물을 수 있다) */
const later = (view: AskView) => {
  useAppStore.getState().editBook((b) => shutAsk(b, 'notes' in view ? { notes: b.notes.filter((n) => view.notes.includes(n.id)) } : { other: view.other }));
  closeAsk();
};
const nameOf = (id: string) => tr(exById(id)?.n ?? '');

interface ShellProps {
  pose: CoachPose;
  title: string;
  sub?: string;
  children?: ReactNode;
  go: string;
  onGo: () => void | Promise<void>;
  no?: string;
  onNo: () => void;
  busy?: boolean;
  off?: boolean;
  /** 못 담았을 때 그 자리에서 한 줄 */
  err?: string | null;
}
function Shell({ pose, title, sub, children, go, onGo, no, onNo, busy, off, err }: ShellProps) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const reduce = !!useReducedMotion();
  const w = Math.min(width, 480);
  const [stand] = useState(() => ({ pose, h: BUST }));
  useEffect(() => {
    const sub2 = BackHandler.addEventListener('hardwareBackPress', () => { closeAsk(); return true; });
    return () => sub2.remove();
  }, []);
  return (
    <>
      <Animated.View entering={FadeIn.duration(DURATION.fast)} style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeAsk} accessible={false} />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(DURATION.base).easing(EASE.out)} style={[s.wrap, { width: w, maxHeight: height - insets.top - 8 }]} pointerEvents="box-none">
        <View style={s.stage} pointerEvents="none"><TourCoach stand={stand} right={w - 8} bottom={BUST} reduce={reduce} /></View>
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={s.title} accessibilityRole="header">{title}</Text>
          {sub ? <Text style={s.sub}>{sub}</Text> : null}
          <ScrollView style={s.scroll} contentContainerStyle={s.inner} bounces={false} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {err ? <Text style={s.err} accessibilityRole="alert">{err}</Text> : null}
          <PressableScale style={[s.btn, s.go, off && s.off]} onPress={() => { if (!busy && !off) void onGo(); }} disabled={busy || off} dimDisabled={false} accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }}>
            <Text style={[s.btnTxt, s.goTxt, busy && { opacity: 0 }]}>{go}</Text>
            {busy ? <ActivityIndicator style={StyleSheet.absoluteFill} size="small" color={colors.onRed} /> : null}
          </PressableScale>
          <PressableScale style={[s.btn, s.no]} onPress={onNo} accessibilityRole="button">
            <Text style={[s.btnTxt, s.noTxt]}>{no ?? '나중에'}</Text>
          </PressableScale>
        </View>
      </Animated.View>
    </>
  );
}

export function CoachAskSheet({ view }: { view: AskView }) {
  const book = useAppStore((st) => st.coachBook);
  // 연 순간의 것으로 끝까지 간다 — 담는 사이 목록이 줄어들며 창이 흔들리지 않게
  const [notes] = useState<CoachNote[]>(() => ('notes' in view ? view.notes.flatMap((id) => book.notes.find((n) => n.id === id) ?? []) : []));
  if ('other' in view) return <Other view={view} o={view.other} />;
  const n = notes[0];
  if (!n) return null;
  if (n.kind === 'meal') return <Meals view={view} notes={notes.filter((x): x is MealNote => x.kind === 'meal')} />;
  if (n.kind === 'move') return <Move view={view} n={n} />;
  return <One view={view} n={n} />;
}

/** 한 번 누르면 도는 일 — 두 번 눌러도 한 번 */
function useRun(): { busy: boolean; err: string | null; run: (fn: () => Promise<void>) => Promise<void> } {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lock = useRef(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErr(null);
    try { await fn(); } catch (e) {
      haptic.error();
      if (live.current) setErr((e as { code?: string })?.code === 'permission-denied' ? t('저장할 수 없는 내용이에요. 양과 칼로리를 확인해 주세요.') : t('저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.'));
    } finally { lock.current = false; if (live.current) setBusy(false); }
  };
  return { busy, err, run };
}

// ─── 식단 ──────────────────────────────────────────────────────────────────

interface MealRow { n: MealNote; slot: string; items: MealEntryItem[] | null; on: boolean; /** 양을 모르는 말 · 칼로리를 못 찾은 음식 — 회원이 한 번 보고 고쳐야 담는다 */ look: boolean }
const missed = (x: MealEntryItem) => x.kcal === 0 && (x.miss === true || (x.miss === undefined && x.approx === true));
const dayWord = (date: string, today: string): string => (date === today ? t('오늘') : Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`) === 86_400_000 ? t('어제') : date.slice(5).replace('-', '/'));

function Meals({ view, notes }: { view: AskView; notes: MealNote[] }) {
  const [ctx] = useState(askNowCtx);
  const [rows, setRows] = useState<MealRow[]>(() => notes.map((n) => ({ n, slot: n.slot, items: null, on: true, look: false })));
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [edit, setEdit] = useState<{ i: number; draft: MealDraft } | null>(null);
  const { busy, err, run } = useRun();

  useEffect(() => {
    let live = true;
    setFailed(false);
    void Promise.all(notes.map(async (n) => {
      const foods = leftFoods(n, ctx);
      const r = await lookFoods(foods.map((f) => f.n));
      return { ...r, look: foods.some((f) => f.vague) || r.items.some(missed) };
    })).then((got) => {
      if (!live) return;
      setFailed(got.some((g) => g.failed));
      setRows((xs) => xs.map((x, i) => ({ ...x, items: got[i].items, look: got[i].look })));
    });
    return () => { live = false; };
  }, [notes, ctx, round]);

  const loading = rows.some((x) => !x.items);
  const on = rows.filter((x) => x.on && x.items?.length);
  const first = rows.findIndex((x) => x.on && x.look);
  const open = (i: number) => {
    const x = rows[i];
    if (x.items) setEdit({ i, draft: { slot: x.slot, items: x.items, ...(failed ? { failed: true } : {}) } });
  };
  const save = () => run(async () => {
    const put: { id: string; slot: string }[] = [];
    const undo = () => Promise.all(put.map((x) => undoMealNote(x.id)));
    const words = () => t('{sl}에 담았어요', { sl: [...new Set(put.map((x) => tr(x.slot)))].join(', ') });
    for (const x of on) {
      if (put.some((p) => p.id === x.n.id)) continue;
      const at = await putMealNote(x.n, x.slot, x.items!);
      if (at) put.push({ id: x.n.id, slot: x.slot });
      setRows((xs) => xs.filter((y) => y.n.id !== x.n.id));
    }
    haptic.success();
    closeAsk();
    if (put.length) setDone({ text: words(), undo });
  });

  const one = rows.length === 1;
  return (
    <>
      <Shell pose="finger" title={t('제게 말씀하신 식사, 식단에 담을까요?')} err={err} busy={busy || loading} off={!loading && !on.length}
        go={failed ? t('다시 불러오기') : first >= 0 ? t('양 확인하기') : t('식단에 담기')}
        onGo={() => { if (failed) { setRows((xs) => xs.map((x) => ({ ...x, items: null }))); setRound((r) => r + 1); } else if (first >= 0) open(first); else return save(); }}
        onNo={() => later(view)}>
        {rows.map((x, i) => {
          const had = alreadyThere(x.n, ctx);
          const kcal = x.items?.reduce((a, y) => a + y.kcal, 0) ?? 0;
          return (
            <View key={x.n.id} style={[s.row, i > 0 && s.line]}>
              {one ? null : (
                <PressableScale haptic="select" hitSlop={10} onPress={() => setRows((xs) => xs.map((y, k) => (k === i ? { ...y, on: !y.on } : y)))}
                  accessibilityRole="checkbox" accessibilityState={{ checked: x.on }} accessibilityLabel={`${dayWord(x.n.date, ctx.date)} ${tr(x.slot)}`}>
                  <Ionicons name={x.on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={x.on ? colors.ink : colors.muted} />
                </PressableScale>
              )}
              <PressableScale style={[s.meal, !x.on && s.dim]} onPress={() => open(i)} disabled={!x.items} dimDisabled={false} accessibilityRole="button" accessibilityHint={t('누르면 양과 칼로리를 고칠 수 있어요')}>
                <View style={s.grow}>
                  <Text noTr style={s.key}>{dayWord(x.n.date, ctx.date)} {tr(x.slot)}</Text>
                  <Text noTr style={s.val}>{x.items ? x.items.map((y) => `${tr(y.n)} ${missed(y) ? '' : `${fmtQty(y.q)}${tr(y.u)}`}`.trim()).join(', ') : x.n.foods.map((f) => f.n).join(', ')}</Text>
                  {had.length ? <Text style={s.hint}>{t('이미 적은 것: {v}', { v: had.map(tr).join(', ') })}</Text> : null}
                  {x.items && x.look && !failed ? <Text style={s.hint}>{x.items.some(missed) ? t('칼로리를 모르는 음식이 있어요') : t('얼마나 드셨는지 알려 주세요')}</Text> : null}
                </View>
                {x.items ? <Text noTr style={s.num}>{kcal ? kcal.toLocaleString() : ''}<Text noTr style={s.unit}>{kcal ? 'kcal' : ''}</Text></Text> : null}
                {x.items ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
              </PressableScale>
            </View>
          );
        })}
        {failed ? <Text style={s.hint}>지금은 칼로리를 불러오지 못했어요. 말씀하신 것은 그대로 있어요.</Text> : null}
      </Shell>
      <MealEditor draft={edit?.draft ?? null} onClose={() => setEdit(null)}
        onSave={(slot, items) => { setRows((xs) => xs.map((x, i) => (i === edit!.i ? { ...x, slot, items: items.map(({ miss: _, ...y }) => (y.kcal === 0 ? { ...y, miss: false } : y)), look: false, on: true } : x))); setFailed(false); setEdit(null); }} />
    </>
  );
}

// ─── 루틴 ──────────────────────────────────────────────────────────────────

function Move({ view, n }: { view: AskView; n: MoveNote }) {
  const [ctx] = useState(askNowCtx);
  const [left] = useState(() => leftMove(n, ctx));
  const lv = (useAppStore((st) => st.profile)?.level ?? 2) as 1 | 2 | 3;
  const [where, setWhere] = useState<MoveWhere>(left?.where[0] ?? 'plan');
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  if (!left || !ctx.plan) return null;
  const day = tr(ctx.plan.days[left.day].name);
  const list = where === 'only'
    ? n.add.filter((id) => ctx.ids.includes(id) || left.add.includes(id)).map((id) => ({ id, kind: 'stay' as const, from: '' }))
    : [
      ...left.swap.map(([a, b]) => ({ id: b, kind: 'swap' as const, from: a })),
      ...left.add.map((id) => ({ id, kind: 'add' as const, from: '' })),
      ...left.drop.map((id) => ({ id, kind: 'drop' as const, from: '' })),
    ];
  const keep = new Set(list.filter((x) => !off.has(x.id)).map((x) => x.id));
  const words: Record<MoveWhere, string> = { only: t('오늘은 이것만'), today: t('오늘만'), now: t('지금 하는 운동에'), plan: t('{d} 루틴에 계속', { d: day }) };
  const go = () => {
    if (!still(view)) return;
    if (!putMoveNote(n, where, keep)) { setErr(t('그사이 루틴이 바뀌어서 넣지 못했어요.')); return; }
    haptic.success();
    closeAsk();
    setDone({ text: where === 'plan' ? t('{d} 루틴에 반영했어요', { d: day }) : where === 'now' ? t('지금 하는 운동에 반영했어요') : t('오늘 운동에 반영했어요'), undo: () => undoMoveNote(n.id) });
  };
  return (
    <Shell pose="finger" title={n.coach ? t('제가 알려 드린 운동, 루틴에 반영할까요?') : t('제게 말씀하신 운동, 루틴에 반영할까요?')} go={t('반영하기')} onGo={go} off={!keep.size} err={err} onNo={() => later(view)}>
      {list.map((x, i) => {
        const e = exById(x.id);
        const on = !off.has(x.id);
        const mark = x.kind === 'drop' ? t('빼기') : x.kind === 'swap' ? t('바꾸기') : x.kind === 'add' ? t('추가') : '';
        return (
          <PressableScale key={x.id} haptic="select" style={[s.row, i > 0 && s.line]} disabled={list.length < 2} dimDisabled={false}
            onPress={() => setOff((o) => { const q = new Set(o); if (!q.delete(x.id)) q.add(x.id); return q; })}
            accessibilityRole={list.length < 2 ? undefined : 'checkbox'} accessibilityState={list.length < 2 ? undefined : { checked: on }}>
            {list.length < 2 ? null : <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.ink : colors.muted} />}
            <View style={[s.grow, !on && s.dim]}>
              <Text noTr style={s.val}>{nameOf(x.id)}</Text>
              {x.from ? <Text noTr style={s.key}>← {nameOf(x.from)}</Text> : null}
            </View>
            <Text noTr style={[s.mark, !on && s.dim]}>{[mark, x.kind !== 'drop' && e ? t('{sets}세트', { sets: prescription(e, lv).sets }) : ''].filter(Boolean).join(' · ')}</Text>
          </PressableScale>
        );
      })}
      <View style={s.ways} accessibilityRole="radiogroup">
        {left.where.map((w) => (
          <PressableScale key={w} haptic="select" style={[s.way, where === w && s.wayOn]} onPress={() => setWhere(w)} disabled={left.where.length < 2} dimDisabled={false}
            accessibilityRole="radio" accessibilityState={{ checked: where === w }}>
            <Ionicons name={where === w ? 'radio-button-on' : 'radio-button-off'} size={20} color={where === w ? colors.ink : colors.muted} />
            <Text noTr style={[s.wayTxt, where === w && s.wayTxtOn]}>{words[w]}</Text>
          </PressableScale>
        ))}
      </View>
    </Shell>
  );
}

// ─── 체중 · 못 먹는 음식 · 기구 ───────────────────────────────────────────────

function One({ view, n }: { view: AskView; n: Exclude<CoachNote, MealNote | MoveNote> }) {
  const { busy, err, run } = useRun();
  const [jump] = useState(() => (n.kind === 'weight' ? weightJump(n.kg, useAppStore.getState().weights) : null));
  const kit = n.kind === 'kit' ? n : null;
  const say = n.kind === 'weight'
    ? { title: t('말씀하신 체중, 오늘 기록으로 적을까요?'), sub: jump ? t('직전 기록({date})은 {kg}kg이에요.', { date: jump.lastDate.slice(5).replace('-', '/'), kg: jump.lastKg }) : undefined, big: `${n.kg}`, unit: 'kg', go: t('체중 적기'), done: t('오늘 체중에 적었어요') }
    : n.kind === 'avoid'
      ? { title: t('못 먹는 음식에 넣어 둘까요?'), sub: t('넣어 두면 식단을 짤 때 빼 드려요.'), big: n.words.map(tr).join(', '), unit: '', go: t('넣어 두기'), done: t('못 먹는 음식에 넣었어요') }
      : { title: kit!.add.length ? t('가진 기구에 넣어 둘까요?') : t('없는 기구로 적어 둘까요?'), sub: kit!.add.length ? t('운동을 바꿔 드릴 때 이 기구도 써요.') : t('운동을 바꿔 드릴 때 이 기구는 빼요.'), big: kitNames(kit!.add.length ? kit!.add : kit!.drop), unit: '', go: kit!.add.length ? t('넣어 두기') : t('적어 두기'), done: t('가진 기구를 고쳤어요') };
  const go = () => run(async () => {
    const ok = n.kind === 'weight' ? await putWeightNote(n) : n.kind === 'avoid' ? await putAvoidNote(n) : await putKitNote(n);
    if (!ok) throw new Error('not saved');
    haptic.success();
    closeAsk();
    setDone({ text: say.done, undo: () => (n.kind === 'weight' ? undoWeightNote(n.id) : undoProfileNote(n.id)) });
  });
  return (
    <Shell pose="finger" title={say.title} sub={say.sub} go={say.go} onGo={go} busy={busy} err={err} onNo={() => later(view)}>
      <Text noTr style={n.kind === 'weight' ? s.kg : s.words} maxFontSizeMultiplier={1.2}>{say.big}{say.unit ? <Text noTr style={s.kgUnit}>{say.unit}</Text> : null}</Text>
    </Shell>
  );
}

// ─── 코치의 답 · 오늘 한 말 · 기록 ────────────────────────────────────────────

function Other({ view, o }: { view: AskView; o: OtherView }) {
  if (o.kind === 'next') return <Next view={view} at={o.at} words={o.words} />;
  if (o.kind === 'skip') return <Skip view={view} o={o} />;
  return <Tune view={view} o={o} />;
}
const shut = (view: AskView) => later(view);
/** 이 창이 아직 떠 있는가 — 빠르게 두 번 누르면 둘째는 이미 바뀐 값을 '원래 값'으로 적어 되돌리기가 안 먹었다(12/29 눌러 보기) */
const still = (view: AskView): boolean => useCoachAsk.getState().cur === view;

function Next({ view, at, words }: { view: AskView; at: number; words: string }) {
  const chat = useAppStore((st) => st.chat);
  const uid = useAuthStore((st) => st.user?.uid);
  const [{ msg, move }] = useState(() => {
    const list = [...chat].reverse();
    const i = list.findIndex((m) => m.role === 'assistant' && m.at === at);
    return { msg: list[i], move: i >= 0 ? liveMove(list[i], saidUntil(list, i)) : null };
  });
  const plan = useAppStore((st) => st.plan);
  if (!msg || !move || !uid || !plan) return null;
  const go = () => {
    if (!still(view) || !applyCoachMove(uid, msg, move)) return;
    closeAsk();
    setDone({ text: t('코치 말대로 바꿨어요'), undo: () => { const m = useAppStore.getState().chat.find((x) => x.role === 'assistant' && x.at === at); if (m) undoCoachMove(uid, m); } });
  };
  return (
    <Shell pose="finger" title={t('아까 권해 드린 것, 반영할까요?')} go={todoWords(move, plan.days[move.day].name)} onGo={go} onNo={() => shut(view)}>
      <Text style={s.words}>{words}</Text>
    </Shell>
  );
}

function changes(p: TunePlan, ctx: ReturnType<typeof fitCtx>): { left: string; right: string }[] {
  const x = tuneInfo(p, { ctx, name: nameOf });
  return [
    ...x.swaps.map((y) => ({ left: `${y.from} → ${y.to}`, right: t('바꾸기') })),
    ...x.drops.map((y) => ({ left: y, right: t('빼기') })),
    ...x.adds.map((y) => ({ left: y, right: t('추가') })),
    ...x.sets.map((y) => ({ left: y.name, right: t('{a} → {b}세트', { a: y.from, b: y.to }) })),
  ];
}
function Tune({ view, o }: { view: AskView; o: Extract<OtherView, { kind: 'tune' | 'back' }> }) {
  const profile = useAppStore((st) => st.profile);
  const prefs = useRestPrefs();
  const list = useMemo(() => changes(o.plan, fitCtx(profile, prefs)), [o.plan, profile, prefs]);
  const go = () => {
    if (!still(view)) return;
    const st = useAppStore.getState();
    const was = st.care;
    st.applyToday(o.plan.next);
    st.editBook((b) => shutAsk(b, { other: o }));
    haptic.success();
    closeAsk();
    setDone({ text: t('오늘 운동에 반영했어요'), undo: () => useAppStore.setState({ care: was }) });
  };
  const back = o.kind === 'back';
  return (
    <Shell pose={back ? 'nod' : 'finger'} title={back ? t('{n}일 만이네요. 오늘은 가볍게 시작할까요?', { n: o.days }) : t('말씀하신 대로 오늘 운동을 바꿀까요?')}
      sub={t('오늘 할 운동만 바뀌고, 루틴은 그대로예요.')} go={back ? t('가볍게 시작하기') : t('반영하기')} no={back ? t('평소대로 할게요') : undefined} onGo={go} onNo={() => shut(view)}>
      {back ? null : <Text noTr style={s.words}>{o.plan.label}</Text>}
      {list.slice(0, 6).map((x, i) => (
        <View key={`${x.left}-${i}`} style={[s.row, i > 0 && s.line]}>
          <Text noTr style={[s.val, s.grow]}>{x.left}</Text>
          <Text noTr style={s.mark}>{x.right}</Text>
        </View>
      ))}
      {list.length > 6 ? <Text style={s.hint}>{t('그 밖에 {n}개', { n: list.length - 6 })}</Text> : null}
    </Shell>
  );
}

function Skip({ view, o }: { view: AskView; o: Extract<OtherView, { kind: 'skip' }> }) {
  const uid = useAuthStore((st) => st.user?.uid);
  const plan = useAppStore((st) => st.plan);
  const day = plan?.days[o.day];
  if (!uid || !day) return null;
  const go = () => {
    if (!still(view)) return;
    const was = day;
    savePlanEdit(uid, (p) => swapInDay(p, o.day, o.out, o.in));
    const ids = useAppStore.getState().plan?.days[o.day]?.ids.join();
    useAppStore.getState().editBook((b) => shutAsk(b, { other: o }));
    haptic.success();
    closeAsk();
    setDone({
      text: t('{d} 루틴에 반영했어요', { d: tr(day.name) }),
      undo: () => { if (useAppStore.getState().plan?.days[o.day]?.ids.join() === ids) savePlanEdit(uid, (p) => ({ ...p, days: p.days.map((d, i) => (i === o.day ? was : d)) })); },
    });
  };
  return (
    <Shell pose="finger" title={t('지난 세 번 모두 {n} 기록이 없어요. 다른 종목으로 바꿀까요?', { n: nameOf(o.out) })} sub={t('{d} 루틴에 계속', { d: tr(day.name) })}
      go={t('바꾸기')} no={t('그대로 두기')} onGo={go} onNo={() => shut(view)}>
      <Text noTr style={s.words}>{nameOf(o.out)} → {nameOf(o.in)}</Text>
    </Shell>
  );
}

const s = themed(() => StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  wrap: { alignSelf: 'center' },
  stage: { height: BUST },
  sheet: { flexShrink: 1, backgroundColor: colors.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 24 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 14, lineHeight: 20, color: colors.mid, marginTop: 6 },
  scroll: { flexGrow: 0, flexShrink: 1, marginTop: 10 },
  inner: { paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  meal: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  grow: { flex: 1, minWidth: 0 },
  dim: { opacity: 0.4 },
  key: { fontSize: 13, lineHeight: 18, color: colors.mid },
  val: { fontSize: 16, lineHeight: 23, fontWeight: '700', color: colors.ink },
  hint: { fontSize: 13, lineHeight: 19, color: colors.mid, marginTop: 2 },
  num: { fontFamily: FONT.num, fontSize: 24, lineHeight: 28, color: colors.ink },
  unit: { fontSize: 12, color: colors.mid },
  mark: { fontSize: 13, lineHeight: 18, color: colors.mid, flexShrink: 0 },
  words: { fontSize: 19, lineHeight: 27, fontWeight: '800', color: colors.ink, paddingVertical: 8 },
  kg: { fontFamily: FONT.num, fontSize: 64, lineHeight: 70, color: colors.ink },
  kgUnit: { fontSize: 20, color: colors.mid },
  ways: { marginTop: 10, gap: 8 },
  way: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  wayOn: { borderColor: colors.ink },
  wayTxt: { flexShrink: 1, fontSize: 15, lineHeight: 21, color: colors.mid },
  wayTxtOn: { fontWeight: '700', color: colors.ink },
  err: { fontSize: 13, lineHeight: 19, color: colors.ink, marginTop: 10 },
  btn: { minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 12 },
  btnTxt: { fontSize: 15.5, fontWeight: '800', textAlign: 'center' },
  go: { marginTop: 16, backgroundColor: colors.red },
  off: { opacity: 0.4 },
  goTxt: { color: colors.onRed },
  no: { marginTop: 8, backgroundColor: colors.line2 },
  noTxt: { color: colors.ink },
}));
