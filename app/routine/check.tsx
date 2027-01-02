/**
 * 내 루틴 점검(2027-01-01) : 지금 루틴을 일주일에 한 바퀴 다 했을 때 부위별 세트 · 밀기와 당기기 · 하루 시간.
 * 계산과 기준은 utils/planCheck.ts. 누구나: 점검 전부와 직접 고르기. 구독: 모자란 부위에 맞는 종목 추천(routine_reco) · 코치에게 물어보기(ai_coach).
 * 아픈 곳이 있는 동안에는 더 하라고 하지 않는다(12/25 규칙, WeekParts 와 같다).
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../src/components/Text';
import { Body, Card, EmptyState, GhostBtn, Notice, Screen, SectionLabel, TopBar, useSafeBack } from '../../src/components/ui';
import { PlanLock, lockLabel } from '../../src/components/PlanMark';
import { SourcesLink } from '../../src/components/SourcesLink';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { FONT, PressableScale, haptic } from '../../src/ui';
import { colors, themed, useThemeMode } from '../../src/theme';
import { exById, PART_LABEL, PART_ORDER, type Part } from '../../src/data/exercises';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useKeepBody } from '../../src/stores/keepBody';
import { putDraft } from '../../src/stores/coachDraftStore';
import { arrivedTag } from '../../src/services/onceNote';
import { commitPlan } from '../../src/services/sync';
import { volumeNow } from '../../src/services/volumeNow';
import { localDate } from '../../src/services/workoutService';
import { isOwn } from '../../src/utils/ownRoutine';
import { setMoves, tuneSets, weekTarget } from '../../src/utils/volume';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { useTodayDay } from '../../src/hooks/useTodayDay';
import { addExercise, removeExercise } from '../../src/utils/planAddons';
import { addedWords, addWords } from '../../src/utils/dayWords';
import { saySorry } from '../../src/utils/sorry';
import { checkPlan, checkWords, fmtSets, GRADE_LABEL, partsToAdd, picksFor, planAsk, reachOf, type PartCheck } from '../../src/utils/planCheck';
import { fitCtx } from '../../src/utils/todayFit';
import type { Plan } from '../../src/types';
import { getLang, t, tr } from '../../src/i18n';

/** 막대는 이 회원의 일주일 목표에서 꽉 찬다(2027-01-03, utils/volume.ts). 그 전에는 누구나 10세트가 금이었다 */
function PartRow({ r, goal, calm }: { r: PartCheck; goal: number; /** 한 부위만 하는 루틴 : 안 하는 부위를 붉게 칠하지 않는다 */ calm: boolean }) {
  useThemeMode();
  const short = !calm && (r.grade === 'none' || r.grade === 'low');
  return (
    <View style={s.row} accessible accessibilityLabel={[t(PART_LABEL[r.part]), t('{sets}세트', { sets: fmtSets(r.sets) }), t('목표 {n}세트', { n: goal }), t(GRADE_LABEL[r.grade])].join(', ')}>
      <Text style={[s.name, getLang() === 'en' && s.nameWide]} numberOfLines={1}>{PART_LABEL[r.part]}</Text>
      <View style={s.track}>
        <View style={[s.fill, { width: `${Math.min(100, (r.sets / goal) * 100)}%` }, short && s.fillLow]} />
      </View>
      <Text noTr style={s.num} numberOfLines={1} maxFontSizeMultiplier={1.2}>{fmtSets(r.sets)}<Text style={s.goal}>{` / ${goal}`}</Text></Text>
      <Text style={[s.grade, getLang() === 'en' && s.gradeWide, short && s.gradeLow]} numberOfLines={1}>{GRADE_LABEL[r.grade]}</Text>
    </View>
  );
}

export default function PlanCheckScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/tabs/plan');
  const uid = useAuthStore((x) => x.user?.uid);
  const plan = useAppStore((x) => x.plan);
  const profile = useAppStore((x) => x.profile);
  const project = useAppStore((x) => x.project);
  const pain = useAppStore((x) => x.care.pain);
  const prefs = useRestPrefs();
  const { idx: today } = useTodayDay();
  const { can } = useEntitlement();
  const keeping = useKeepBody(project ? arrivedTag(project) : null);
  const reco = can('routine_reco');
  /** 여기서 방금 넣은 종목. 되돌릴 수 있게 그 자리에 남긴다 */
  const [put, setPut] = useState<{ id: string; day: number }[]>([]);
  const ctx = useMemo(() => fitCtx(profile, prefs), [profile, prefs]);
  const reach = useMemo(() => reachOf(ctx), [ctx]);
  const logs = useAppStore((x) => x.logs);
  const going = useAppStore((x) => !!x.session);
  // 이 회원의 일주일 목표 — 경력 · 목표 · 나이 · 더 키우고 싶은 부위로 정한다
  const vol = useMemo(() => volumeNow(), [profile, project, prefs]); // eslint-disable-line react-hooks/exhaustive-deps
  const goals = useMemo(() => Object.fromEntries(PART_ORDER.map((p) => [p, weekTarget(p, vol)])) as Record<Part, number>, [vol]);
  const c = useMemo(() => (plan?.days.length ? checkPlan(plan, ctx.level, prefs, reach, goals) : null), [plan, ctx.level, prefs, reach, goals]);
  /** 직접 만든 루틴은 회원이 정한 세트 그대로 둔다. 누를 때만 목표에 맞춘다(되돌릴 수 있다) */
  const [was, setWas] = useState<Plan | null>(null);
  const fitted = useMemo(() => (plan && isOwn(plan) && !going && !pain.length ? tuneSets(plan, vol, logs, localDate()) : null), [plan, vol, logs, going, pain]);
  const moves = plan && fitted ? setMoves(plan, fitted, ctx.level) : [];
  const parts = c ? partsToAdd(c) : [];
  const picks = useMemo(
    () => (plan && reco && !pain.length ? parts.map((part) => ({ part, list: picksFor(plan, part, ctx, pain, today) })).filter((x) => x.list.length) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, reco, pain, ctx, today, parts.join(',')],
  );

  if (!plan || !c) {
    return (
      <Screen>
        <TopBar title="내 루틴 점검" onBack={back} />
        <Body><EmptyState text="아직 루틴이 없어요. 루틴을 고르면 여기서 점검해 드려요." cta="루틴 둘러보기" onCta={() => router.push('/routine')} /></Body>
      </Screen>
    );
  }

  const save = (fn: (p: Plan) => Plan) => {
    if (!uid) return;
    void commitPlan(uid, fn).then((r) => { if (r === 'rejected') saySorry('plan'); });
  };
  const add = (id: string, day: number) => {
    save((p) => addExercise(p, day, id));
    haptic.success();
    setPut((x) => [...x.filter((y) => y.id !== id), { id, day }]);
  };
  const undo = (id: string, day: number) => {
    save((p) => removeExercise(p, day, p.days[day]?.ids.indexOf(id) ?? -1));
    setPut((x) => x.filter((y) => y.id !== id));
  };
  // 그 사이 운동 탭에서 뺀 것은 여기서도 사라진다
  const mine = put.filter((x) => plan.days[x.day]?.ids.includes(x.id));
  const words = checkWords(c);
  const both = c.push + c.pull;
  const short = c.word === 'few' || c.word === 'low';

  return (
    <Screen>
      <TopBar title="내 루틴 점검" onBack={back} />
      <Body>
        <Text noTr style={s.title} accessibilityRole="header">{words.title}</Text>
        {/* 아픈 동안에는 '하나 더해 보세요'도 하지 않는다 */}
        {pain.length && parts.length ? null : <Text noTr style={s.sub}>{words.sub}</Text>}
        {keeping && short ? <Text style={s.sub}>지금 몸을 지키는 동안에는 이 정도로도 괜찮아요.</Text> : null}

        <SectionLabel>일주일 세트</SectionLabel>
        <Card>
          {c.parts.map((r) => <PartRow key={r.part} r={r} goal={goals[r.part]} calm={c.word === 'focus'} />)}
          <Text style={s.note}>{t('오른쪽 숫자는 내 일주일 목표예요. 경력 · 목표 · 나이와 더 키우고 싶은 부위로 정해요. 루틴 {n}일을 일주일에 다 했을 때이고, 가슴 프레스에서 삼두를 쓰는 것처럼 함께 쓰는 근육은 절반으로 셌어요.', { n: c.days.length })}</Text>
        </Card>
        {was ? (
          <Card style={s.fitCard}>
            <Text style={s.pickName}>세트 수를 내 목표에 맞췄어요</Text>
            <PressableScale style={s.fitUndo} onPress={() => { const old = was; setWas(null); save((p) => ({ ...p, days: p.days.map((d, i) => { const { auto: _a, ...rest } = d; const a = old.days[i]?.auto; return { ...rest, ...(a ? { auto: a } : {}) }; }) })); }} accessibilityRole="button">
              <Text style={s.undo}>되돌리기</Text>
            </PressableScale>
          </Card>
        ) : moves.length ? (
          <Card style={s.fitCard}>
            <Text style={s.pickName}>내 목표에 맞춰 세트를 바꿔 볼까요?</Text>
            {moves.slice(0, 6).map((m) => (
              <View key={`${m.day}:${m.id}`} style={s.day}>
                <Text style={s.dayName} numberOfLines={1}>{exById(m.id)?.n ?? ''}</Text>
                <Text style={s.dayMin}>{t('{a}세트 → {b}세트', { a: m.from, b: m.to })}</Text>
              </View>
            ))}
            {moves.length > 6 ? <Text style={s.note}>{t('그 밖에 {n}종목', { n: moves.length - 6 })}</Text> : null}
            <GhostBtn label="이렇게 맞추기" style={{ marginTop: 12 }} onPress={() => { const next = fitted!; setWas(plan); save((p) => (p.days.length === next.days.length && p.days.every((d, i) => d.ids.join() === next.days[i].ids.join()) ? { ...p, days: p.days.map((d, i) => ({ ...d, ...(next.days[i].auto ? { auto: next.days[i].auto } : {}) })) } : p)); haptic.success(); }} />
          </Card>
        ) : null}

        {both > 0 && c.word !== 'focus' ? (
          <>
            <SectionLabel>밀기와 당기기</SectionLabel>
            <Card>
              <View style={s.sideRow}>
                <Text style={s.side}>{t('밀기 {n}세트', { n: c.push })}</Text>
                <Text style={s.side}>{t('당기기 {n}세트', { n: c.pull })}</Text>
              </View>
              <View style={s.sideBar}>
                <View style={[s.sidePush, { flex: Math.max(c.push, 0.01) }]} />
                <View style={[s.sidePull, { flex: Math.max(c.pull, 0.01) }]} />
              </View>
              <Text style={s.note}>{c.side === 'push' ? '가슴 · 어깨 프레스가 로우 · 풀다운보다 많아요.'
                : c.side === 'pull' ? '로우 · 풀다운이 가슴 · 어깨 프레스보다 많아요.' : '한쪽으로 치우치지 않았어요.'}</Text>
            </Card>
          </>
        ) : null}

        <SectionLabel>하루에 걸리는 시간</SectionLabel>
        <Card>
          {c.days.map((d) => (
            <View key={d.idx} style={s.day}>
              <Text style={s.dayName} numberOfLines={1}>{d.name}</Text>
              <Text style={s.daySets}>{t('{sets}세트', { sets: d.sets })}</Text>
              <Text style={[s.dayMin, d.long && s.gradeLow]}>{t('약 {n}분', { n: d.minutes })}</Text>
            </View>
          ))}
          <Text style={s.note}>세트 사이 휴식까지 센 시간이에요. 유산소는 빠져 있어요.</Text>
        </Card>

        {mine.length || parts.length ? <SectionLabel>넣으면 좋은 종목</SectionLabel> : null}
        {mine.length ? (
          <Card>
            {mine.map((x) => (
              <View key={x.id} style={s.pick}>
                <View style={{ flex: 1 }}>
                  <Text style={s.pickName}>{exById(x.id)?.n ?? ''}</Text>
                  <Text noTr style={s.pickSub}>{addedWords(plan.days[x.day].name)}</Text>
                </View>
                <PressableScale hitSlop={10} onPress={() => undo(x.id, x.day)} accessibilityRole="button" accessibilityLabel={t('{n} 되돌리기', { n: tr(exById(x.id)?.n ?? '') })}>
                  <Text style={s.undo}>되돌리기</Text>
                </PressableScale>
              </View>
            ))}
          </Card>
        ) : null}
        {parts.length ? (
          pain.length ? (
            <Card><Text style={s.plain}>아픈 곳이 있는 동안에는 더하기보다 쉬는 쪽이 먼저예요. 나으면 여기서 골라 드려요.</Text></Card>
          ) : (
            <Card>
              {reco ? picks.map(({ part, list }) => list.map((x) => {
                const e = exById(x.id);
                if (!e) return null;
                return (
                  <View key={x.id} style={s.pick}>
                    <PressableScale style={s.pickMain} onPress={() => router.push(`/exercise/${x.id}`)} accessibilityRole="button" accessibilityLabel={tr(e.n)}>
                      <ExerciseMedia exId={x.id} rounded={12} style={s.thumb} dim={0.3} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.pickName}>{e.n}</Text>
                        <Text noTr style={s.pickSub}>{[t(PART_LABEL[part]), t('+{n}세트', { n: x.sets })].join(' ')}</Text>
                      </View>
                    </PressableScale>
                    <PressableScale style={s.put} onPress={() => add(x.id, x.day)} accessibilityRole="button" accessibilityLabel={[tr(e.n), addWords(plan.days[x.day].name)].join(', ')}>
                      <Text noTr style={s.putTxt} numberOfLines={1}>{addWords(plan.days[x.day].name)}</Text>
                    </PressableScale>
                  </View>
                );
              })) : parts.some(reach) ? (
                <PressableScale style={s.lock} onPress={() => router.push('/subscribe?f=routine_reco')} accessibilityRole="button">
                  <View style={{ flex: 1 }}>
                    <Text style={s.pickName}>내 기구와 레벨에 맞는 종목 추천</Text>
                    <PlanLock style={{ marginTop: 6 }} />
                  </View>
                  <Text style={s.chev}>›</Text>
                </PressableScale>
              ) : null}
              {c.word === 'gear' ? (
                <PressableScale style={s.lock} onPress={() => router.push('/profile/edit?at=equip')} accessibilityRole="button">
                  <Text style={[s.pickName, { flex: 1 }]}>내 정보에서 기구 고르기</Text>
                  <Text style={s.chev}>›</Text>
                </PressableScale>
              ) : null}
              <View style={s.self}>
                <Text style={s.selfLabel}>직접 고르기</Text>
                {parts.map((p) => (
                  <PressableScale key={p} style={s.selfBtn} onPress={() => router.navigate(`/tabs/plan?add=${p}`)} accessibilityRole="button" accessibilityLabel={t('{part} 종목 고르기', { part: t(PART_LABEL[p]) })}>
                    <Text style={s.selfTxt}>{PART_LABEL[p]}</Text>
                  </PressableScale>
                ))}
              </View>
            </Card>
          )
        ) : null}

        <GhostBtn label="코치에게 더 물어보기" mark={can('ai_coach') ? undefined : <PlanLock />} markLabel={can('ai_coach') ? undefined : lockLabel()} style={{ marginTop: 18 }}
          onPress={() => {
            if (!can('ai_coach')) { router.push('/subscribe?f=ai_coach'); return; }
            if (uid) putDraft(uid, planAsk(c));
            router.navigate('/tabs/coach');
          }} />
        <SourcesLink style={{ marginTop: 14 }} />
        <Notice>일반적인 운동 가이드입니다. 통증이나 질환이 있다면 전문가와 상담하세요.</Notice>
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  title: { fontSize: 23, fontWeight: '800', color: colors.ink, letterSpacing: -0.5, lineHeight: 31, marginTop: 6 },
  sub: { fontSize: 14, color: colors.mid, lineHeight: 21, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 },
  name: { width: 58, fontSize: 14, fontWeight: '600', color: colors.ink },
  nameWide: { width: 74 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.panel3, justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4, backgroundColor: colors.ink },
  fillLow: { backgroundColor: colors.red },
  goal: { fontSize: 12.5, color: colors.muted },
  num: { width: 62, textAlign: 'right', fontFamily: FONT.num, fontSize: 17, color: colors.ink },
  grade: { width: 40, textAlign: 'right', fontSize: 12.5, color: colors.muted },
  gradeWide: { width: 54 },
  gradeLow: { color: colors.red, fontWeight: '700' },
  note: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 10 },
  fitCard: { marginTop: 12 },
  fitUndo: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  plain: { fontSize: 13.5, color: colors.mid, lineHeight: 20 },

  sideRow: { flexDirection: 'row', justifyContent: 'space-between' },
  side: { fontSize: 14, fontWeight: '600', color: colors.ink },
  sideBar: { flexDirection: 'row', gap: 3, marginTop: 10 },
  sidePush: { height: 8, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, backgroundColor: colors.ink },
  sidePull: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: colors.mid },

  day: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 },
  dayName: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  daySets: { fontSize: 13, color: colors.muted },
  dayMin: { minWidth: 62, textAlign: 'right', fontSize: 14, color: colors.ink },

  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64 },
  pickMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 44, height: 44 },
  pickName: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  pickSub: { fontSize: 12.5, color: colors.mid, marginTop: 2 },
  put: { minHeight: 44, maxWidth: 150, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line2 },
  putTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },
  undo: { fontSize: 13, fontWeight: '700', color: colors.mid, textDecorationLine: 'underline' },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60 },
  chev: { fontSize: 20, color: colors.muted },
  self: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 18, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 8, paddingTop: 6 },
  selfLabel: { fontSize: 13, color: colors.muted },
  selfBtn: { minHeight: 44, justifyContent: 'center' },
  selfTxt: { fontSize: 14, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
}));
