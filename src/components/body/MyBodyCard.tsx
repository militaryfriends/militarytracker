/**
 * MY 탭 맨 위 — 내 몸 3D(대표 피드백 10/31 6절).
 *  · 프로젝트 진행 중: 지금 · 예상 나란히(12/18 선웅 님 노션 — 토글 없앰) + 프로젝트 이름 · 진행 막대 · 진행률 / 다음 체크인 'n일 뒤' / 체중 기록 버튼
 *  · 계산만 있음: 지금 내 몸 + "프로젝트 4가지 보기"
 *  · 계산 없음: 내 몸 계산하기
 * "지금" 몸은 마지막 체크인(또는 계산) 뒤의 체중 기록으로 바뀐다(홈 카드와 같은 규칙).
 */
import { useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale } from '../../ui';
import { useAppStore } from '../../stores/appStore';
import { useGuideSpots } from '../../stores/guideStore';
import { useEntitlement } from '../../hooks/useEntitlement';
import { cellWithHysteresis, updateComp, type Accuracy } from '../../utils/bodyComp';
import { lastKnownWeight, weighedThisWeek } from '../../utils/body';
import { analyzeBody } from '../../utils/bodyAnalysis';
import { expectedPoint, progressPct } from '../../utils/projection';
import { AvatarView } from './AvatarView';
import { has3D } from './avatar3d/Avatar3D';
import { coordOf } from './avatar3d/morph';
import { expectedMonthNow, projectNow } from './progress';
import { kg, pct0 } from './format';
import { NextBody, nextCardOf } from './NextBody';
import type { AvatarBadge } from './AvatarView';
import { useScreenSize } from '../../ui/screenSize';
import { t as tx } from '../../i18n';

type View3 = 'now' | 'morph' | 'both' | 'goal';

/** 변신 — 큰 몸 하나가 지금 ↔ 예상을 오간다. 나란히 놓으면 작은 차이가 안 읽혀서(2026-11-28 대표 "동기부여는 받아야") 같은 자리에서 바뀌게 보여 준다. 숫자 · 몸은 엔진 값 그대로 */
const MORPH_MS = 1100;
const HOLD_MS = 1300;
/** 0 지금 → 1 이 프로젝트 끝 → 2 다음 몸(엔진이 끝난 몸에서 다시 낸 다음 프로젝트 끝) → 다시 지금. n = 단계 수 */
function useMorphLoop(on: boolean, n: number): number {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!on || reduce) { setI(0); return; }
    const t = setInterval(() => setI((x) => (x + 1) % n), MORPH_MS + HOLD_MS);
    return () => clearInterval(t);
  }, [on, reduce, n]);
  return i % n;
}

export function MyBodyCard({ onWeigh }: { onWeigh: () => void }) {
  useThemeMode();
  const guideSpot = useGuideSpots();
  const router = useRouter();
  const { width } = useScreenSize();
  const analysis = useAppStore((st) => st.analysis);
  const project = useAppStore((st) => st.project);
  const checkins = useAppStore((st) => st.checkins);
  const weights = useAppStore((st) => st.weights);
  const { pro } = useEntitlement();
  const view = 'both' as View3;   // 12/18: '나란히' 하나만(지금 · 변신 · 예상 버튼 없앰). 다른 보기 코드는 다시 켤 때를 위해 둔다
  const reduce = useReducedMotion();
  const next = useMemo(() => (project ? nextCardOf(project) : null), [project]);
  const stage = useMorphLoop(view === 'morph', next ? 3 : 2);
  // 고른 카드(식단 · 코치와 같은 카드), 없으면 추천
  const chosen = useAppStore((st) => st.profile?.strategy);

  const running = !!project && (project.status === 'active' || project.status === 'paused');
  const now = useMemo(() => (running && project ? projectNow(project, checkins, weights) : null), [running, project, checkins, weights]);

  // 계산만 있을 때: 계산 뒤 체중 기록으로 지금 몸을 따라 바꾼다
  const free = useMemo(() => {
    if (!analysis) return null;
    const after = weights.filter((w) => (w.createdAt ?? w.date) > analysis.createdAt);
    const tw = lastKnownWeight(after);
    const c = tw ? updateComp(analysis.comp, analysis.input.heightCm, tw) : analysis.comp;
    const cards = analyzeBody(analysis.input).projects;
    return {
      cell: tw ? cellWithHysteresis(analysis.input.sex, c.bfPct, c.nffmi, analysis.cell) : analysis.cell,
      coord: tw ? coordOf(analysis.input.sex, c.bfPct, c.nffmi) : analysis.coord,
      kg: tw ?? analysis.input.weightKg,
      bf: c.bfPct,
      acc: c.accuracy,
      rec: cards.find((x) => x.strategy === chosen && !x.fit?.block) ?? cards.find((x) => x.recommended) ?? cards[0],
    };
  }, [analysis, weights, chosen]);

  const inner = Math.min(width, 480) - 40 - 32;

  if (project && now) {
    const sex = project.input.sex;
    const nowBody = { cell: now.nowCell, coord: coordOf(sex, now.nowComp.bfPct, now.nowComp.nffmi), own: true, bfPct: now.nowComp.bfPct };
    const goalBody = { cell: project.end.cell, coord: coordOf(sex, project.end.bfPct, project.end.nffmi), own: true, bfPct: project.end.bfPct };
    const nowKg = now.nowComp.ffmKg + now.nowComp.fmKg;
    // 진행 막대 = 몸 변화(지금 몸이 목표 몸까지 온 비율) — 체중을 기록하면 지금 몸과 함께 움직인다(10/31 피드백 8절 2).
    // 눈금 = 이 날짜의 예상 진행률(기간 기준)
    // 목표 몸에 닿았으면 100(progress.ts shownPct) — 계획대로 와도 99% 에서 멈추던 것(12/23 실사용 검수)
    const bodyPct = now.pct;
    const expPct = Math.round(progressPct(sex, project.baseline,
      expectedPoint(project.track, project.trackOffset, expectedMonthNow(now)), project.goal));
    const stopped = project.status === 'paused' || !pro;
    const totalWeeks = Math.max(1, Math.round((project.months * 30.44) / 7));
    // 이번 주(로컬 7일) 체중 기록이 없으면 한 줄 안내 — 홈 '오늘 할 일'과 같은 판정(12/21 검수 S3-1)
    const weighDue = !weighedThisWeek(weights);
    const askWeigh = weighDue && !stopped;
    const one = Math.round(Math.min(220, inner * 0.62));
    const two = Math.round(Math.min(150, (inner - 16) / 2));
    return (
      <View style={s.card}>
        <Head title="내 몸" acc={now.nowComp.accuracy} />
        <View ref={has3D(sex) ? guideSpot('my-body') : undefined} style={s.tour} collapsable={false}>
        <View style={s.stage}>
          {view === 'morph' && !reduce ? (() => {
            const steps: { badge: AvatarBadge; when: string; body: typeof nowBody; w: number; bf: number }[] = [
              { badge: '지금', when: '지금', body: nowBody, w: nowKg, bf: now.nowComp.bfPct },
              { badge: '예상', when: tx('{months}개월 뒤', { months: project.months }), body: goalBody, w: project.end.weightKg, bf: project.end.bfPct },
            ];
            if (next) steps.push({
              badge: '다음', when: tx('{v}개월 뒤', { v: project.months + next.months }),
              body: { cell: next.end.cell, coord: coordOf(sex, next.end.bfPct, next.end.nffmi), own: true, bfPct: next.end.bfPct },
              w: next.end.weightKg, bf: next.end.bfPct,
            });
            const cur = steps[stage] ?? steps[0];
            return (
              <View style={s.col}>
                <AvatarView sex={sex} {...cur.body} width={one} badge={cur.badge} live morphMs={MORPH_MS}
                  label={tx('바뀌는 몸: {join}', { join: steps.map((x) => tx('{when} {kg}kg 체지방 {pct0}%', { when: x.when, kg: kg(x.w), pct0: pct0(x.bf) })).join(', ') })} />
                <View style={s.morphRow}>
                  {steps.map((x, k) => (
                    <View key={x.when} style={[s.morphCell, k === stage && s.morphCellOn]}>
                      <Text style={[s.morphWhen, k === stage && s.morphOn]}>{x.when}</Text>
                      <Text style={[s.morphTxt, k === stage && s.morphOn]} numberOfLines={1}>{kg(x.w)}kg</Text>
                      <Text style={[s.morphSub, k === stage && s.morphOn]} numberOfLines={1}>{tx('체지방 {pct0}%', { pct0: pct0(x.bf) })}</Text>
                    </View>
                  ))}
                </View>
                {next ? <Text style={s.morphNote}>{tx('다음 몸 = 이 프로젝트 뒤 {name} {months}개월', { name: next.name, months: next.months })}</Text> : null}
              </View>
            );
          })() : view === 'both' || view === 'morph' ? (
            <View style={s.pair}>
              <View style={s.col}>
                <AvatarView sex={sex} {...nowBody} width={two} badge="지금" live yawGroup="my" />
                <Text style={s.colTxt}>{kg(nowKg)}kg · {pct0(now.nowComp.bfPct)}%</Text>
              </View>
              <View style={s.col}>
                <AvatarView sex={sex} {...goalBody} width={two} badge="예상" live yawGroup="my" />
                <Text style={s.colTxt}>{kg(project.end.weightKg)}kg · {pct0(project.end.bfPct)}%</Text>
              </View>
            </View>
          ) : (
            <View style={s.col}>
              <AvatarView sex={sex} {...(view === 'now' ? nowBody : goalBody)} width={one} badge={view === 'now' ? '지금' : '예상'} live morphMs={420} />
              <Text style={s.colTxt}>
                {view === 'now'
                  ? tx('지금 {kg}kg · 체지방 {pct0}%', { kg: kg(nowKg), pct0: pct0(now.nowComp.bfPct) })
                  : tx('{months}개월 뒤 예상 {kg}kg · 체지방 {pct0}%', { months: project.months, kg: kg(project.end.weightKg), pct0: pct0(project.end.bfPct) })}
              </Text>
            </View>
          )}
        </View>
        {has3D(sex) ? <FitLink /> : null}
        </View>

        <View style={s.proj}>
          <Text style={s.projName} numberOfLines={1}>{tx('{name} · {months}개월', { name: project.name, months: project.months })}</Text>
          <Text style={s.projSub}>{stopped ? '멈춤 · 다시 구독하면 이어서' : tx('{week}주차 / 전체 {totalWeeks}주', { week: Math.min(now.week, totalWeeks), totalWeeks })}</Text>
          <View style={s.bar} accessibilityLabel={tx('목표 몸까지 {bodyPct}%, 지금 날짜의 예상 {expPct}%', { bodyPct, expPct })}>
            <View style={[s.barFill, { width: `${Math.max(3, bodyPct)}%` }]} />
            <View style={[s.barTick, { left: `${Math.min(99, expPct)}%` }]} />
          </View>
          <Text style={[s.barTxt, now.reached && s.barDone]}>{now.reached ? '목표 몸 도착 · 100%' : tx('목표 몸까지 {bodyPct}% · 예상 {expPct}%', { bodyPct, expPct })}</Text>
          {/* 지금 · 예상 체중은 위 몸 아래에 이미 있다 — 여기는 시작보다 달라졌을 때만 한 줄(12/25 빼기 점검: 같은 74kg 이 여섯 번) */}
          {kg(project.input.weightKg) !== kg(nowKg)
            ? <Text style={s.kgLine}>{tx('시작 {a}kg → 지금 {b}kg', { a: kg(project.input.weightKg), b: kg(nowKg) })}</Text> : null}
        </View>
        {/* 체크인은 4주마다라 그 사이엔 주 1회 체중이 "지금" 몸을 움직이는 유일한 장면이다(10/31 피드백 8절 2) */}
        {askWeigh ? (
          <PressableScale onPress={onWeigh} style={s.nudge} accessibilityRole="button" accessibilityLabel={tx('이번 주 체중 적기')}>
            <View style={{ flex: 1 }}>
              <Text style={s.nudgeTitle}>이번 주 체중 적기</Text>
              <Text style={s.nudgeSub}>적으면 '지금' 몸과 진행 막대가 바로 바뀌어요</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.ink} />
          </PressableScale>
        ) : null}
        <View style={s.btnRow}>
          <Btn title="진행률 보기" sub={tx('{bodyPct}% · 그래프', { bodyPct })} onPress={() => router.push('/project/checkin')} />
          {/* 구독이 끝나 멈춘 프로젝트는 체크인이 안 된다 — '다음 체크인 27일 뒤' 대신 다시 시작하기(12/24 검수) */}
          {stopped ? (
            <Btn title="이어서 하기" sub="구독" onPress={() => router.push(pro ? '/project/checkin' : '/subscribe')} />
          ) : (
            <Btn title={now.ended ? '결과 보기' : now.dueIn <= 0 ? '체크인' : '다음 체크인'} sub={now.ended ? '기간 끝' : now.dueIn <= 0 ? '오늘 할 차례' : tx('{dueIn}일 뒤', { dueIn: now.dueIn })} onPress={() => router.push('/project/checkin')} />
          )}
          {/* 이번 주 것이 아직이면 바로 위 큰 버튼 하나만 — 같은 일을 하는 버튼을 둘 두지 않는다 */}
          {askWeigh ? null : <Btn title="체중 기록" sub={weighDue ? '이번 주 아직' : '오늘 몸무게'} onPress={onWeigh} />}
        </View>
        {/* 다음 몸 — 프로젝트가 끝나는 날이 구독이 끝나는 날이 되지 않게(11/27) */}
        {!stopped ? (
          <NextBody project={project} width={inner} ready={now.nextReady} reached={now.reached} short={now.ended && !now.reached}
            from={now.reached ? { weightKg: nowKg, bfPct: now.nowComp.bfPct } : null} />
        ) : null}
      </View>
    );
  }

  if (analysis && free) {
    const sex = analysis.input.sex;
    return (
      <View style={s.card}>
        <Head title="지금 내 몸" acc={free.acc} />
        <View ref={has3D(sex) ? guideSpot('my-body') : undefined} style={s.tour} collapsable={false}>
        <View style={s.stage}>
          <View style={s.col}>
            <AvatarView sex={sex} cell={free.cell} coord={free.coord} own bfPct={free.bf} width={Math.round(Math.min(220, inner * 0.62))} badge="지금" live />
            <Text style={s.colTxt}>{tx('{kg}kg · 체지방 약 {pct0}%', { kg: kg(free.kg), pct0: pct0(free.bf) })}</Text>
          </View>
        </View>
        {has3D(sex) ? <FitLink /> : null}
        </View>
        <PressableScale style={s.cta} onPress={() => router.push('/project')} accessibilityLabel={tx('프로젝트 4가지 보기')}>
          <Text style={s.ctaTxt}>프로젝트 4가지 보기</Text>
        </PressableScale>
        <Text style={s.ctaSub}>{tx('{v} · {name} {months}개월', { v: free.rec.recommended ? '추천' : '내가 고른 카드', name: free.rec.name, months: free.rec.months })}</Text>
      </View>
    );
  }

  return (
    <View ref={guideSpot('my-calc')} style={s.card} collapsable={false}>
      <Text style={s.label}>지금 내 몸</Text>
      <Text style={s.projName}>아직 계산하지 않았어요</Text>
      <Text style={s.projSub}>키 · 체중 · 허리로 지금 몸을 3D 로 만들고 목표 몸 4가지를 계산해요.</Text>
      <PressableScale style={s.cta} onPress={() => router.push('/project/new')} accessibilityLabel={tx('내 몸 계산하기')}>
        <Text style={s.ctaTxt}>내 몸 계산하기</Text>
      </PressableScale>
    </View>
  );
}

/**
 * 돌려 보기 안내 + 내 몸 맞추기(보고 직접 고르기 — 그림만 바뀐다).
 * 12/24 대표: "'맞추기' 버튼을 통해 바꿔보세요 하는데 맞추기 버튼이 찾기 어려워" — 회색 밑줄 글자였던 것을 테두리 있는 버튼으로.
 * 글자는 늘 '내 몸 맞추기'(사용법 말풍선 · 코치가 이 이름 그대로 가리킨다 — src/utils/__tests__/findable1224.test.ts).
 */
const FIT_SLOP = { top: 6, bottom: 6, left: 8, right: 8 };

function FitLink() {
  useThemeMode();
  const router = useRouter();
  const fitted = useAppStore((st) => Object.values(st.profile?.bodyShape ?? {}).some((v) => !!v));
  return (
    <View style={s.fitRow}>
      <Text style={s.hint}>좌우로 밀어 돌려 보세요</Text>
      <PressableScale style={s.fitBtn} hitSlop={FIT_SLOP} onPress={() => router.push('/project/fit')} accessibilityRole="button"
        accessibilityLabel={fitted ? tx('내 몸 다시 맞추기') : tx('내 몸과 다르면 맞추기')}>
        <Ionicons name="options-outline" size={16} color={colors.ink} />
        <Text style={s.fitTxt}>내 몸 맞추기</Text>
        <Ionicons name="chevron-forward" size={14} color={colors.mid} />
      </PressableScale>
    </View>
  );
}

/** 카드 이름 줄 — 오른쪽에 '추정'이라는 것과 얼마나 맞는지. 오늘 탭의 칩을 여기로 옮겼다(12/25): 보고 고칠 수 있는 곳 */
const ACC: Record<Accuracy, string> = { high: '높음', good: '좋음', basic: '기본' };
function Head({ title, acc }: { title: string; acc: Accuracy }) {
  useThemeMode();
  return (
    <View style={s.head}>
      <Text style={s.label}>{title}</Text>
      <Text style={s.acc} numberOfLines={1}>{tx('추정 · 정확도 {ACC}', { ACC: ACC[acc] })}</Text>
    </View>
  );
}

function Btn({ title, sub, onPress }: { title: string; sub: string; onPress: () => void }) {
  useThemeMode();
  return (
    <PressableScale style={s.btn} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${sub}`}>
      <Text style={s.btnTitle}>{title}</Text>
      <Text style={s.btnSub}>{sub}</Text>
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 16, marginBottom: 14,
    borderWidth: 1, borderColor: colors.line,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 2 },
  acc: { flexShrink: 1, fontSize: 11.5, fontWeight: '600', color: colors.muted },
  // 둘러보기가 밝히는 자리(몸 + '내 몸 맞추기') — 테두리가 몸에 붙지 않게 카드 안쪽 여백만큼 넓힌다
  tour: { marginHorizontal: -8, paddingHorizontal: 8, paddingBottom: 10, marginBottom: -10 },
  stage: { alignItems: 'center', marginTop: 10 },
  pair: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  col: { alignItems: 'center' },
  morphRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 8, alignSelf: 'stretch' },
  morphCell: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: 'transparent' },
  morphCellOn: { borderColor: colors.line2, backgroundColor: colors.panel2 },
  morphWhen: { fontSize: 11, color: colors.muted, fontWeight: '700' },
  morphTxt: { fontSize: 12, color: colors.muted, fontWeight: '700', marginTop: 2 },
  morphSub: { fontSize: 11, color: colors.muted, fontWeight: '600', marginTop: 1 },
  morphOn: { color: colors.ink },
  morphNote: { fontSize: 11, color: colors.muted, marginTop: 6, textAlign: 'center' },
  colTxt: { fontSize: 12.5, color: colors.mid, marginTop: 6, fontWeight: '700', textAlign: 'center' },
  hint: { fontSize: 11, color: colors.muted, textAlign: 'center', marginTop: 4 },
  fitRow: { alignItems: 'center' },
  fitBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, minHeight: 40, paddingHorizontal: 16,
    borderRadius: 20, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel2,
  },
  fitTxt: { fontSize: 13.5, color: colors.ink, fontWeight: '800' },
  proj: { marginTop: 16 },
  projName: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 6 },
  projSub: { fontSize: 12.5, color: colors.mid, marginTop: 4, lineHeight: 18 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.panel3, marginTop: 10, overflow: 'hidden' },
  barTick: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: colors.mid },
  barTxt: { fontSize: 11.5, color: colors.muted, marginTop: 5, fontWeight: '600' },
  barDone: { color: colors.redText, fontWeight: '800' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  kgLine: { fontSize: 13.5, color: colors.ink, fontWeight: '700', marginTop: 8 },
  nudge: {
    marginTop: 14, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.panel2, borderRadius: 14,
    paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.ink,
  },
  nudgeTitle: { fontSize: 14.5, color: colors.ink, fontWeight: '800' },
  nudgeSub: { fontSize: 12, color: colors.mid, lineHeight: 17, marginTop: 2 },
  btn: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 6, alignItems: 'center',
    borderWidth: 1, borderColor: colors.line,
  },
  btnTitle: { fontSize: 12.5, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  btnSub: { fontSize: 11.5, color: colors.muted, marginTop: 2, textAlign: 'center' },
  cta: { backgroundColor: colors.red, borderRadius: 26, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  ctaTxt: { color: colors.onRed, fontSize: 14.5, fontWeight: '800' },
  ctaSub: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 },
}));
