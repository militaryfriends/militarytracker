/**
 * 홈 맨 위 — 내 몸이 주인공(B3).
 *  · 프로젝트 진행 중: 지금 몸 + 목표 몸까지 % · 막대(눈금 = 이 날짜의 예상) · 체중 · 체지방(시작 대비)
 *  · 계산만 있음: 지금 몸 + 체중 · 체지방 + 목표 몸 4가지 보기
 *  · 계산 없음: 내 몸 계산하기
 * 숫자는 MY(내 몸) 카드 · 체크인과 같은 계산(useNowBody · progressPct)이다.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors, themed, useThemeMode } from '../../theme';
import { FONT, PressableScale } from '../../ui';
import { useAppStore } from '../../stores/appStore';
import { useEntitlement } from '../../hooks/useEntitlement';
import { useToday } from '../../hooks/useToday';
import { analyzeBody } from '../../utils/bodyAnalysis';
import { checkinStatus } from '../../utils/projection';
import { AvatarView } from './AvatarView';
import { useNowBody } from './nowBody';
import { arrivedTag } from '../../services/onceNote';
import { useKeepBody } from '../../stores/keepBody';
import { expectedPctNow, inKeep, movedOn, projectNow, weekGain } from './progress';
import { kg, pct1 } from './format';
import { carefulNow } from '../../services/nudgeLedger';
import { monthIn } from '../../utils/yearMonths';
import { MyYear } from '../year/MyYear';
import { t } from '../../i18n';

const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

/** 시작 대비 변화 — 숫자만 있으면 무엇과 견준 값인지 알 수 없어 말을 붙인다(11/27 배치 점검). 달라진 게 없으면 말하지 않는다(12/25) */
const fromStart = (v: number, unit: string) => (Math.abs(v) < 0.05 ? undefined : t('시작 대비 {signed}{unit}', { signed: signed(v), unit }));

/** est = 재지 않고 계산한 값이라는 표시(추정) */
function Row({ label, value, unit, note, est }: { label: string; value: string; unit: string; note?: string; est?: boolean }) {
  useThemeMode();
  return (
    <View style={s.row}>
      <View style={s.rowL}>
        <View style={s.rowKL}>
          <Text style={s.rowK}>{label}</Text>
          {est ? <Text style={s.rowEst}>추정</Text> : null}
        </View>
        {note ? <Text style={s.rowNote} numberOfLines={1}>{note}</Text> : null}
      </View>
      <View style={s.rowV}>
        <Text style={s.rowNum}>{value}</Text>
        <Text style={s.rowUnit}>{unit}</Text>
      </View>
    </View>
  );
}

export function HomeHero({ avatarW }: { avatarW: number }) {
  useThemeMode();
  const router = useRouter();
  const now = useNowBody();
  const analysis = useAppStore((st) => st.analysis);
  const project = useAppStore((st) => st.project);
  const checkins = useAppStore((st) => st.checkins);
  const weights = useAppStore((st) => st.weights);
  const chosen = useAppStore((st) => st.profile?.strategy);
  // 주차 · 예상 % · 체크인 D-n 은 날짜로 센다 — 켜 둔 채 자정이 지나면 다시 셈한다
  const today = useToday();
  const { pro } = useEntitlement();
  const keeping = useKeepBody(project ? arrivedTag(project) : null);

  const running = !!project && (project.status === 'active' || project.status === 'paused')
    && !movedOn(project, projectNow(project, checkins, weights).ended, analysis);
  const prog = useMemo(() => {
    if (!running || !project) return null;
    const n = projectNow(project, checkins, weights);
    // 목표 몸에 닿았으면 100(progress.ts shownPct) — 계획대로 와도 99% 에서 멈추던 것(12/23 실사용 검수)
    const body = n.pct;
    const exp = expectedPctNow(project, n);
    const totalWeeks = Math.max(1, Math.round((project.months * 30.44) / 7));
    return {
      body, exp, week: Math.min(n.week, totalWeeks), totalWeeks, dueIn: n.dueIn, ended: n.ended,
      reached: n.reached, nextReady: n.nextReady, away: n.away,
      // 뺀 체중을 지키는 달에는 % 가 몇 달 그대로다. 멈춘 것이 아니라고 말해 준다(12/29)
      keep: inKeep(project, n.month),
      // 지난주보다 오른 만큼. 그대로거나 내려갔으면 아무것도 붙이지 않는다(12/29 대표)
      up: n.reached || carefulNow() ? 0 : weekGain(project, checkins, weights),
    };
  }, [running, project, checkins, weights, today]);

  const rec = useMemo(() => {
    if (!analysis || running) return null;
    const cards = analyzeBody(analysis.input).projects;
    return cards.find((c) => c.strategy === chosen && !c.fit?.block) ?? cards.find((c) => c.recommended) ?? cards[0];
  }, [analysis, running, chosen]);

  if (!now) {
    return (
      <View style={s.blank}>
        <Text style={s.blankTitle}>내 몸을 3D 로 만들어 보세요</Text>
        <Text style={s.blankSub}>키 · 체중 · 허리로 지금 몸을 만들고, 목표 몸 4가지와 걸리는 기간을 계산해요.</Text>
        <PressableScale style={s.cta} onPress={() => router.push('/project/new')} accessibilityLabel={t('내 몸 계산하기')}>
          <Text style={s.ctaTxt}>내 몸 계산하기</Text>
        </PressableScale>
      </View>
    );
  }

  const avatar = (
    <PressableScale onPress={() => router.push('/tabs/my')} accessibilityLabel={t('내 몸 자세히 보기')}>
      <AvatarView sex={now.sex} cell={now.cell} coord={now.coord} own bfPct={now.bfPct} width={avatarW}
        label={t('지금 내 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(now.weightKg), pct1: pct1(now.bfPct) })} />
    </PressableScale>
  );

  const january = monthIn(today) === 1;
  if (project && prog) {
    // 기간을 다 채운 프로젝트는 멈춘 것이 아니라 끝난 것 — 구독이 끝났어도 '멈춤 · 이어서'가 아니라 다음 몸으로 보낸다(12/29)
    const stopped = !prog.ended && (project.status === 'paused' || !pro);
    // 리포트가 '계획대로'라고 하는 폭(±10%p) 안이면 앞 · 뒤를 말하지 않는다 — 홈과 리포트가 같은 말을 하게
    const diff = checkinStatus(prog.body, prog.exp) === 'on' ? 0 : prog.body - prog.exp;
    const startBf = project.baseline.bfPct;
    const weeks = t('{week}주차 / {totalWeeks}주', { week: prog.week, totalWeeks: prog.totalWeeks });
    // 맨 아래 한 줄 = 다음에 할 일 하나. 체크인할 때면 그것이 먼저.
    // 기간이 끝났거나 목표 몸에 닿아 넘어갈 때면(남은 고정 구간 없음) 다음 몸으로 — 못 닿고 끝났으면 지금 몸으로 다시 계산
    // 구독이 끝나 멈춘 프로젝트는 체크인이 안 된다 — 맨 아래 줄도 '다시 시작하기'(12/24: 위는 '멈춤'인데 아래는 '체크인 D-27'이었다)
    const due = !stopped && prog.dueIn <= 0 && !prog.ended;
    const goNext = !stopped && !due && (prog.ended || (prog.reached && prog.nextReady));
    const keepNow = keeping && goNext && prog.reached;
    const linkTxt = keepNow ? '지금 몸 지키는 중' : stopped ? '이어서 하기' : due ? '체크인할 때예요'
      : goNext ? (prog.reached ? '다음 몸 보기' : '지금 몸으로 다시 계산')
        : t('진행률 · 체크인 D-{dueIn}', { dueIn: prog.dueIn });
    // 1월에는 진행률이 있던 자리에 나의 2027(12/29 대표 승인). 멈췄거나 끝났거나 도착한 사람은 그 이야기가 먼저다
    if (january && !stopped && !prog.ended && !prog.reached) {
      return <MyYear avatar={avatar} pct={{ n: Math.max(0, prog.body), up: prog.up }} link={{ text: t(linkTxt), due, label: due ? t('체크인하기') : t('진행률 보기, 다음 체크인 {dueIn}일 뒤', { dueIn: prog.dueIn }), onPress: () => router.push('/project/checkin') }} />;
    }
    return (
      <View style={s.wrap}>
        {avatar}
        <View style={s.info}>
          <Text style={[s.kicker, prog.reached && s.kickerDone]}>{prog.reached ? '목표 몸 도착' : '목표 몸까지'}</Text>
          {/* 아직 0% 면 작게 — 처음 온 사람의 첫 화면에서 제일 큰 글자가 '0'이 되지 않게(12/25). 움직이기 시작하면 크게 */}
          <View style={s.pctRow}>
            <Text style={[s.pct, prog.body < 1 && s.pct0]}>{Math.max(0, prog.body)}</Text>
            <Text style={[s.pctUnit, prog.body < 1 && s.pctUnit0]}>%</Text>
            {prog.up > 0 && !stopped ? <Text noTr style={s.pctUp} accessibilityLabel={t('지난주보다 {n}% 올랐어요', { n: prog.up })}>+{prog.up}%</Text> : null}
          </View>
          <View style={s.bar} accessibilityLabel={t('목표 몸까지 {body}%, 지금 날짜의 예상 {exp}%', { body: prog.body, exp: prog.exp })}>
            <View style={[s.barFill, { width: `${Math.min(100, Math.max(3, prog.body))}%` }]} />
            <View style={[s.barTick, { left: `${Math.min(99, Math.max(0, prog.exp))}%` }]} />
          </View>
          <Text style={s.note}>
            {stopped ? '멈춤 · 다시 구독하면 이어서'
              : prog.ended ? (prog.reached ? t('{totalWeeks}주 프로젝트 완료', { totalWeeks: prog.totalWeeks }) : t('{totalWeeks}주 프로젝트 기간 끝', { totalWeeks: prog.totalWeeks }))
                : prog.reached ? (prog.nextReady ? weeks : t('{weeks} · 이제 이 몸을 지켜요', { weeks }))
                  : prog.away && diff < 0 ? '오랜만이에요. 체크인하고 이어서 가요'
                  : prog.keep && diff === 0 ? t('{weeks} · 뺀 체중을 지키는 기간', { weeks })
                  : t('{week}주차 / {totalWeeks}주{v}', { week: prog.week, totalWeeks: prog.totalWeeks, v: diff === 0 ? '' : t(' · 예상보다 {diff}%p {v}', { diff: Math.abs(diff), v: diff > 0 ? '앞' : '뒤' }) })}
          </Text>
          <View style={s.rows}>
            <Row label="체중" value={kg(now.weightKg)} unit="kg" note={fromStart(now.weightKg - project.input.weightKg, 'kg')} />
            <Row label="체지방" value={pct1(now.bfPct)} unit="%" note={fromStart(now.bfPct - startBf, '%p')} est />
          </View>
          {goNext || stopped ? (
            // 기간이 끝났거나 멈췄으면 다음에 누를 것이 이것 하나다 — 얇은 글자 줄이라 묻혔다(12/24 검수). 빨간 버튼은 운동 '시작' 하나 그대로
            <PressableScale style={s.ghost} onPress={() => router.push(keepNow ? '/project/keep' : stopped && !pro ? '/subscribe' : '/project/checkin')} accessibilityRole="button" accessibilityLabel={linkTxt}>
              <Text style={s.ghostTxt}>{linkTxt}</Text>
            </PressableScale>
          ) : (
          <PressableScale style={s.link} onPress={() => router.push(stopped && !pro ? '/subscribe' : '/project/checkin')}
            accessibilityLabel={stopped ? linkTxt : due ? '체크인하기' : goNext ? linkTxt : t('진행률 보기, 다음 체크인 {dueIn}일 뒤', { dueIn: prog.dueIn })}>
            {/* 기간이 끝나면 체크인 안내 대신 다음 몸으로(12/21 검수 S1-2 · S3-7 → 12/23: '끝났어요'만 있고 다음 할 일이 없었다) */}
            <Text style={[s.linkTxt, (goNext || stopped) && s.linkGo]}>{linkTxt}</Text>
            <Ionicons name="chevron-forward" size={15} color={colors.muted} />
          </PressableScale>
          )}
        </View>
      </View>
    );
  }

  if (january && rec) return <MyYear avatar={avatar} link={{ text: t('목표 몸 4가지 보기'), onPress: () => router.push('/project') }} />;
  return (
    <View style={s.wrap}>
      {avatar}
      <View style={s.info}>
        <Text style={s.kicker}>지금 내 몸</Text>
        <View style={[s.rows, { marginTop: 8 }]}>
          <Row label="체중" value={kg(now.weightKg)} unit="kg" />
          <Row label="체지방" value={pct1(now.bfPct)} unit="%" est />
        </View>
        {rec ? (
          <>
            <Text style={[s.note, { marginTop: 12 }]}>{t('{v} · {name} {months}개월\n예상 {kg}kg · 체지방 {pct1}%', { v: rec.recommended ? '추천' : '내가 고른 카드', name: rec.name, months: rec.months, kg: kg(rec.end.weightKg), pct1: pct1(rec.end.bfPct) })}</Text>
            <PressableScale style={s.ghost} onPress={() => router.push('/project')} accessibilityLabel={t('목표 몸 4가지 보기')}>
              <Text style={s.ghostTxt}>목표 몸 4가지 보기</Text>
            </PressableScale>
          </>
        ) : null}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 4, marginBottom: 14 },
  info: { flex: 1, minWidth: 0, paddingTop: 4 },
  kicker: { fontSize: 13, fontWeight: '600', color: colors.mid },
  kickerDone: { color: colors.redText, fontWeight: '800' },
  pctRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  pct: { fontFamily: FONT.num, fontSize: 80, lineHeight: 82, color: colors.ink, letterSpacing: -1 },
  pctUnit: { fontFamily: FONT.num, fontSize: 30, lineHeight: 50, color: colors.mid },
  pctUp: { fontFamily: FONT.num, fontSize: 18, lineHeight: 44, color: colors.ink, marginLeft: 6 },
  pct0: { fontSize: 44, lineHeight: 48, letterSpacing: 0 },
  pctUnit0: { fontSize: 22, lineHeight: 36 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 6 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  barTick: { position: 'absolute', top: -3, width: 2, height: 12, borderRadius: 1, marginLeft: -1, backgroundColor: colors.ink },
  note: { fontSize: 12, lineHeight: 18, color: colors.mid, marginTop: 9 },
  rows: { marginTop: 10 },
  row: {
    minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  rowKL: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 5 },
  rowK: { fontSize: 12, fontWeight: '600', color: colors.muted },
  rowEst: { fontSize: 11, color: colors.muted },
  rowV: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  rowNum: { fontFamily: FONT.num, fontSize: 24, color: colors.ink, fontVariant: ['tabular-nums'] },
  rowUnit: { fontSize: 12, color: colors.mid },
  rowL: { flexShrink: 1, minWidth: 0, paddingRight: 6 },
  rowNote: { fontSize: 11, color: colors.muted, marginTop: 2, fontVariant: ['tabular-nums'] },
  link: {
    minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  linkTxt: { fontSize: 13, fontWeight: '600', color: colors.ink },
  linkGo: { color: colors.redText, fontWeight: '800' },
  ghost: {
    marginTop: 12, minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center',
  },
  ghostTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  blank: {
    backgroundColor: colors.panel, borderRadius: 24, padding: 20, borderWidth: 1, borderColor: colors.line, marginBottom: 14,
  },
  blankTitle: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  blankSub: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 6 },
  cta: { marginTop: 16, minHeight: 52, borderRadius: 26, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  ctaTxt: { fontSize: 15.5, fontWeight: '700', color: colors.onRed },
}));
