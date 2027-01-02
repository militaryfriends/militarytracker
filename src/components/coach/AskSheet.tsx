/** 코치 창의 속 — 창 모양 하나(CoachWindow)에 물음만 갈아 끼운다. 언제 뜨는지는 components/CoachAsk.tsx */
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { CoachWindow, type CoachWindowProps } from './CoachWindow';
import { MealEditor, type MealDraft } from '../meal/MealEditor';
import { exById } from '../../data/exercises';
import { useAppStore, useRestPrefs } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';
import { closeAsk, setDone, useCoachAsk, type AskView, type OtherView } from '../../stores/coachAskStore';
import {
  askNowCtx, kitNames, lookFoods, putAvoidNote, putKitNote, putMealNote, putMoveNote, putStyleNote, putWeightNote, undoMealNote, undoMoveNote, undoProfileNote, undoStyleNote, undoWeightNote, type MoveWhere,
} from '../../services/coachDo';
import { applyCoachMove, liveMove, savePlanEdit, undoCoachMove } from '../../services/coachMoves';
import { alreadyThere, leftFoods, leftMove, leftStyle, shutAsk, type AvoidNote, type CoachNote, type KitNote, type MealNote, type MoveNote, type StyleNote, type StyleWhere, type WeightNote } from '../../utils/coachBook';
import { STYLE_LABEL } from '../../utils/coachStyle';
import { swapLines } from '../../utils/noGear';
import { kitSwaps } from '../../utils/coachKit';
import { saySorry } from '../../utils/sorry';
import { noteFood, noteSwap, noteTried, keepsRun, pauseFor, todayBack, undoSwap } from '../../services/careNow';
import { getNudgePrefs, notifPermission } from '../../services/reminders';
import { PAUSE_ASK, PAUSED, PAUSED_OFF } from '../../data/careTalk';
import { plusDays, shortDay } from '../../utils/restDays';
import { RestPick } from './RestPick';
import { saidUntil } from '../../utils/coachAsk';
import { weightJump } from '../../utils/body';
import { fmtQty } from '../../utils/mealUnit';
import { swapInDay } from '../../utils/planEdit';
import { daySets, prescription } from '../../utils/prescription';
import { filledPlan } from '../../services/volumeNow';
import { careDay, fitCtx } from '../../utils/todayFit';
import { tuneInfo, type TunePlan } from '../../utils/tunePlan';
import { FONT, PressableScale, haptic } from '../../ui';
import { colors, themed } from '../../theme';
import type { MealEntryItem } from '../../types';
import { t, tr } from '../../i18n';
import { todoWords } from '../CoachNext';

/** [나중에] — 다시 저절로 묻지 않는다. 바깥을 누르거나 뒤로 가면 대답을 안 한 것이다(한 번 더 물을 수 있다) */
const later = (view: AskView) => {
  useAppStore.getState().editBook((b) => shutAsk(b, 'notes' in view ? { notes: b.notes.filter((n) => view.notes.includes(n.id)) } : { other: view.other }));
  closeAsk();
};
const nameOf = (id: string) => tr(exById(id)?.n ?? '');

const Shell = (p: Omit<CoachWindowProps, 'onClose' | 'hello'>) => {
  // 연 순간의 인사로 끝까지 간다
  const [hello] = useState(() => useCoachAsk.getState().cur?.hello);
  return <CoachWindow {...p} hello={hello} onClose={closeAsk} />;
};

export function CoachAskSheet({ view }: { view: AskView }) {
  const book = useAppStore((st) => st.coachBook);
  // 연 순간의 것으로 끝까지 간다 — 담는 사이 목록이 줄어들며 창이 흔들리지 않게
  const [notes] = useState<CoachNote[]>(() => ('notes' in view ? view.notes.flatMap((id) => book.notes.find((n) => n.id === id) ?? []) : []));
  if ('other' in view) return <Other view={view} o={view.other} />;
  const n = notes[0];
  if (!n) return null;
  if (n.kind === 'meal') return <Meals view={view} notes={notes.filter((x): x is MealNote => x.kind === 'meal')} />;
  if (n.kind === 'move') return <Move view={view} n={n} />;
  if (n.kind === 'kit') return <KitAsk view={view} n={n} />;
  if (n.kind === 'style') return <StyleAsk view={view} n={n} />;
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
      if (live.current) setErr((e as { code?: string })?.code === 'permission-denied' ? t('제가 저장하지 못했어요. 양이나 칼로리가 너무 크면 안 들어가요. 숫자를 한번 봐 주세요.') : t('제가 저장하지 못했어요. 죄송해요. 잠시 뒤에 다시 눌러 주세요.'));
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
  // 반영한 뒤 그 종목에 적힐 세트 수 — 새 종목은 그 부위에 남은 만큼(utils/volume.fillAuto), 바꾸는 종목은 앞 종목의 수 그대로
  const [mine] = useState(() => {
    if (!left || !ctx.plan) return undefined;
    const days = left.swap.reduce((q, [a, b]) => swapInDay(q, left.day, a, b), ctx.plan).days;
    return daySets(filledPlan({ ...ctx.plan, days: days.map((d, i) => (i === left.day ? { ...d, ids: [...d.ids, ...left.add.filter((id) => !d.ids.includes(id))] } : d)) }).days[left.day]);
  });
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
  // 고르기 전에 뜻이 보이게 — 무엇을(더하기 · 빼기 · 바꾸기) 언제까지(오늘 · 계속) 하는지 적는다(12/29: "오늘은 이것만" 과 "오늘만" 이 구별되지 않았다)
  const kind = !left.drop.length && !left.swap.length ? 'add' : !left.add.length && !left.swap.length ? 'drop' : !left.add.length && !left.drop.length ? 'swap' : 'mix';
  const words: Record<MoveWhere, string> = {
    only: t('오늘은 이 운동만 하기'),
    today: { add: t('오늘 운동에 더하기'), drop: t('오늘만 빼기'), swap: t('오늘만 바꾸기'), mix: t('오늘만 이렇게 하기') }[kind],
    now: { add: t('지금 하는 운동에 더하기'), drop: t('지금 하는 운동에서 빼기'), swap: t('지금 하는 운동에서 바꾸기'), mix: t('지금 하는 운동에 반영하기') }[kind],
    plan: { add: t('{d} 루틴에 계속 넣기', { d: day }), drop: t('{d} 루틴에서 계속 빼기', { d: day }), swap: t('앞으로 {d} 루틴에서 바꾸기', { d: day }), mix: t('앞으로 {d} 루틴도 이렇게 하기', { d: day }) }[kind],
  };
  const go = () => {
    if (!still(view)) return;
    if (!putMoveNote(n, where, keep)) { setErr(t('그사이 루틴이 바뀌어서 넣지 못했어요.')); return; }
    if (where === 'plan') noteTried(left.swap.filter(([, b]) => keep.has(b)).map(([a, b]) => [left.day, a, b]));
    haptic.success();
    closeAsk();
    setDone({ text: where === 'plan' ? t('{d} 루틴에 반영했어요', { d: day }) : where === 'now' ? t('지금 하는 운동에 반영했어요') : t('오늘 운동에 반영했어요'), undo: () => undoMoveNote(n.id) });
  };
  // 짜 준 루틴은 목록이 길다 — 작은 폰에서 고르는 줄이 접힌 곳 아래로 내려가지 않게 먼저 둔다. 고른 것에 따라 아래 목록도 달라진다
  const first = left.where.includes('only');
  const ways = (
    <View style={[s.ways, first && s.waysTop]} accessibilityRole="radiogroup">
      {left.where.map((w) => (
        <PressableScale key={w} haptic="select" style={[s.way, where === w && s.wayOn]} onPress={() => setWhere(w)} disabled={left.where.length < 2} dimDisabled={false}
          accessibilityRole="radio" accessibilityState={{ checked: where === w }}>
          <Ionicons name={where === w ? 'radio-button-on' : 'radio-button-off'} size={20} color={where === w ? colors.ink : colors.muted} />
          <Text noTr style={[s.wayTxt, where === w && s.wayTxtOn]}>{words[w]}</Text>
        </PressableScale>
      ))}
    </View>
  );
  return (
    <Shell pose="finger" title={n.coach ? t('제가 알려 드린 운동, 루틴에 반영할까요?') : t('제게 말씀하신 운동, 루틴에 반영할까요?')} go={t('반영하기')} onGo={go} off={!keep.size} err={err} onNo={() => later(view)}>
      {first ? ways : null}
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
            <Text noTr style={[s.mark, !on && s.dim]}>{[mark, x.kind !== 'drop' && e ? t('{sets}세트', { sets: prescription(e, lv, mine).sets }) : ''].filter(Boolean).join(' · ')}</Text>
          </PressableScale>
        );
      })}
      {first ? null : ways}
    </Shell>
  );
}

/** '자유중량 위주로 바꿔줘'(1/2) — 바뀌는 종목을 다 보여 주고, 빼고 싶은 것은 끌 수 있다. 같은 움직임이 없는 종목은 그대로 둔다 */
function StyleAsk({ view, n }: { view: AskView; n: StyleNote }) {
  const [ctx] = useState(askNowCtx);
  const [left] = useState(() => leftStyle(n, ctx));
  const [where, setWhere] = useState<StyleWhere>(left?.where[0] ?? 'plan');
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  if (!left || !ctx.plan) return null;
  const all = left.swaps[where] ?? [];
  const keyOf = (x: { from: string; to: string | null }) => `${x.from}>${x.to}`;
  const lines = swapLines(all.filter((x) => x.to));
  const none = [...new Set(all.filter((x) => !x.to).map((x) => nameOf(x.from)))];
  const on = lines.filter((x) => !off.has(keyOf(x)));
  const style = t(STYLE_LABEL[n.style]);
  const words: Record<StyleWhere, string> = { plan: t('앞으로 루틴 전체에서 바꾸기'), today: t('오늘만 바꾸기'), now: t('지금 하는 운동에서 바꾸기') };
  const go = () => {
    if (!still(view)) return;
    if (!putStyleNote(n, where, (x) => !off.has(keyOf(x)))) { setErr(t('그사이 루틴이 바뀌어서 넣지 못했어요.')); return; }
    haptic.success();
    closeAsk();
    setDone({ text: where === 'plan' ? t('루틴에 반영했어요') : where === 'now' ? t('지금 하는 운동에 반영했어요') : t('오늘 운동에 반영했어요'), undo: () => undoStyleNote(n.id) });
  };
  return (
    <Shell pose="finger" title={t('{v} 운동으로 바꿀까요?', { v: style })} sub={t('같은 부위, 같은 움직임의 운동으로 골랐어요. 빼고 싶은 것은 눌러서 꺼 주세요.')}
      go={t('{n}개 바꾸기', { n: on.length })} onGo={go} off={!on.length} err={err} onNo={() => later(view)}>
      <View style={[s.ways, s.waysTop]} accessibilityRole="radiogroup">
        {left.where.map((w) => (
          <PressableScale key={w} haptic="select" style={[s.way, where === w && s.wayOn]} onPress={() => { setWhere(w); setOff(new Set()); }} disabled={left.where.length < 2} dimDisabled={false}
            accessibilityRole="radio" accessibilityState={{ checked: where === w }}>
            <Ionicons name={where === w ? 'radio-button-on' : 'radio-button-off'} size={20} color={where === w ? colors.ink : colors.muted} />
            <Text noTr style={[s.wayTxt, where === w && s.wayTxtOn]}>{words[w]}</Text>
          </PressableScale>
        ))}
      </View>
      {lines.map((x, i) => {
        const k = keyOf(x);
        const yes = !off.has(k);
        const days = [...new Set(all.filter((y) => keyOf(y) === k).map((y) => tr(ctx.plan!.days[y.day].name)))].join(', ');
        return (
          <PressableScale key={k} haptic="select" style={[s.row, i > 0 && s.line]} onPress={() => setOff((o) => { const q = new Set(o); if (!q.delete(k)) q.add(k); return q; })}
            accessibilityRole="checkbox" accessibilityState={{ checked: yes }}>
            <Ionicons name={yes ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={yes ? colors.ink : colors.muted} />
            <View style={[s.grow, !yes && s.dim]}>
              <Text noTr style={s.val}>{nameOf(x.to!)}</Text>
              <Text noTr style={s.key}>← {nameOf(x.from)}{where === 'plan' ? ` · ${days}` : ''}</Text>
            </View>
          </PressableScale>
        );
      })}
      {none.length ? <Text style={s.hint}>{t('대신할 종목을 못 찾아서 그대로 둬요: {v}', { v: none.join(', ') })}</Text> : null}
    </Shell>
  );
}

// ─── 체중 · 못 먹는 음식 · 기구 ───────────────────────────────────────────────

function One({ view, n }: { view: AskView; n: WeightNote | AvoidNote }) {
  const { busy, err, run } = useRun();
  const [jump] = useState(() => (n.kind === 'weight' ? weightJump(n.kg, useAppStore.getState().weights) : null));
  const say = n.kind === 'weight'
    ? { title: t('말씀하신 체중, 오늘 기록으로 적을까요?'), sub: jump ? t('직전 기록({date})은 {kg}kg이에요.', { date: jump.lastDate.slice(5).replace('-', '/'), kg: jump.lastKg }) : undefined, big: `${n.kg}`, unit: 'kg', go: t('체중 적기'), done: t('오늘 체중에 적었어요') }
    : { title: t('못 먹는 음식에 넣어 둘까요?'), sub: t('넣어 두면 식단을 짤 때 빼 드려요.'), big: n.words.map(tr).join(', '), unit: '', go: t('넣어 두기'), done: t('못 먹는 음식에 넣었어요') };
  const go = () => run(async () => {
    const ok = n.kind === 'weight' ? await putWeightNote(n) : await putAvoidNote(n);
    if (!ok) throw new Error('not saved');
    if (n.kind === 'avoid') noteFood(n);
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

/** 기구 — 없는 기구를 적을 때 루틴에 그 기구로 하는 종목이 있으면 이 창에서 같이 바꾼다(utils/coachKit.ts). 고르지 않은 종목은 루틴에 그대로 둔다 */
function KitAsk({ view, n }: { view: AskView; n: KitNote }) {
  const { busy, err, run } = useRun();
  const [{ plan, list }] = useState(() => {
    const st = useAppStore.getState();
    return { plan: st.plan, list: st.profile ? kitSwaps(st.plan, st.profile, n, askNowCtx().pain) : [] };
  });
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const swaps = list.filter((x) => x.to);
  const none = [...new Set(list.filter((x) => !x.to).map((x) => nameOf(x.from)))];
  const picked = swaps.filter((_, i) => !off.has(i));
  const have = n.add.length > 0;
  const go = () => run(async () => {
    const days = await putKitNote(n, picked);
    if (days === null) throw new Error('not saved');
    if (days) noteSwap({ kind: 'kit', pairs: picked.map((x) => [x.day, x.from, x.to!]), word: kitNames(n.drop), note: n.id });
    haptic.success();
    closeAsk();
    setDone({
      text: days ? t('기구를 적고 루틴도 바꿨어요') : t('가진 기구를 고쳤어요'),
      undo: async () => {
        try {
          const kept = await undoProfileNote(n.id);
          if (kept.length) setDone({ text: t('그 뒤에 고친 날은 그대로 뒀어요: {v}', { v: [...new Set(kept)].map(tr).join(', ') }) });
        } catch { saySorry('undo'); }
      },
    });
  });
  return (
    <Shell pose="finger" title={swaps.length ? t('없는 기구로 적고, 루틴도 바꿀까요?') : have ? t('가진 기구에 넣어 둘까요?') : t('없는 기구로 적어 둘까요?')}
      sub={swaps.length ? undefined : have ? t('운동을 바꿔 드릴 때 이 기구도 써요.') : t('운동을 바꿔 드릴 때 이 기구는 빼요.')}
      go={picked.length ? t('적고 루틴 바꾸기') : have ? t('넣어 두기') : t('적어 두기')} onGo={go} busy={busy} err={err} onNo={() => later(view)}>
      <Text noTr style={s.words} maxFontSizeMultiplier={1.2}>{kitNames(have ? n.add : n.drop)}</Text>
      {swaps.map((x, i) => {
        const on = !off.has(i);
        return (
          <PressableScale key={`${x.day}-${x.from}`} haptic="select" style={[s.row, s.line]} onPress={() => setOff((o) => { const q = new Set(o); if (!q.delete(i)) q.add(i); return q; })}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.ink : colors.muted} />
            <View style={[s.grow, !on && s.dim]}>
              <Text noTr style={s.key}>{tr(plan!.days[x.day].name)}</Text>
              <Text noTr style={s.val}>{nameOf(x.from)} → {nameOf(x.to!)}</Text>
            </View>
          </PressableScale>
        );
      })}
      {none.length ? <Text style={s.hint}>{t('대신할 종목을 못 찾아서 그대로 둬요: {v}', { v: none.join(', ') })}</Text> : null}
    </Shell>
  );
}

// ─── 코치의 답 · 오늘 한 말 · 기록 ────────────────────────────────────────────

function Other({ view, o }: { view: AskView; o: OtherView }) {
  if (o.kind === 'next') return <Next view={view} at={o.at} words={o.words} />;
  if (o.kind === 'skip') return <Skip view={view} o={o} />;
  if (o.kind === 'pause') return <Pause view={view} />;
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
    const undo = todayBack();
    st.applyToday(o.plan.next, o.kind === 'back' ? { cut: 'back', days: o.days } : { cut: o.why });
    st.editBook((b) => shutAsk(b, { other: o }));
    haptic.success();
    closeAsk();
    setDone({ text: t('오늘 운동에 반영했어요'), undo });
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

/** 며칠 쉬어 간다(12/30) */
function Pause({ view }: { view: AskView }) {
  const [days, setDays] = useState(3);
  // 알림이 막혀 있거나 결석 알림을 꺼 두었으면 그날 부르겠다고 말하지 않는다
  const [calls, setCalls] = useState(false);
  useEffect(() => { notifPermission().then((p) => setCalls(p === 'granted' && getNudgePrefs().level !== 'off')).catch(() => {}); }, []);
  const go = () => {
    if (!still(view)) return;
    const undo = pauseFor(days);
    haptic.success();
    closeAsk();
    setDone({ text: t(calls ? PAUSED : PAUSED_OFF, { d: shortDay(plusDays(careDay(), days)) }), undo });
  };
  return (
    <Shell pose="nod" title={t(PAUSE_ASK.title)} sub={t(keepsRun(days) ? PAUSE_ASK.run : PAUSE_ASK.plain)} go={t(PAUSE_ASK.go)} no={t('취소')} onGo={go} onNo={closeAsk}>
      <RestPick days={days} onDays={setDays} />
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
    if (ids) noteSwap({ kind: o.meh ? 'meh' : 'skip', pairs: [[o.day, o.out, o.in]], was, ids });
    useAppStore.getState().editBook((b) => shutAsk(b, { other: o }));
    haptic.success();
    closeAsk();
    setDone({
      text: t('{d} 루틴에 반영했어요', { d: tr(day.name) }),
      undo: () => { undoSwap(); },
    });
  };
  return (
    <Shell pose="finger" title={o.meh ? t('{n} 대신 다른 종목으로 바꿀까요?', { n: nameOf(o.out) }) : t('지난 세 번 모두 {n} 기록이 없어요. 다른 종목으로 바꿀까요?', { n: nameOf(o.out) })} sub={t('앞으로 {d} 루틴에서 계속 바뀌어요.', { d: tr(day.name) })}
      go={t('바꾸기')} no={t('그대로 두기')} onGo={go} onNo={() => shut(view)}>
      <Text noTr style={s.words}>{nameOf(o.out)} → {nameOf(o.in)}</Text>
    </Shell>
  );
}

const s = themed(() => StyleSheet.create({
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
  waysTop: { marginTop: 4, marginBottom: 8 },
  way: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  wayOn: { borderColor: colors.ink },
  wayTxt: { flexShrink: 1, fontSize: 15, lineHeight: 21, color: colors.mid },
  wayTxtOn: { fontWeight: '700', color: colors.ink },
}));
