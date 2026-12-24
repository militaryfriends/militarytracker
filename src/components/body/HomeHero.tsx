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
import { analyzeBody } from '../../utils/bodyAnalysis';
import { checkinStatus, expectedPoint, progressPct } from '../../utils/projection';
import type { Accuracy } from '../../utils/bodyComp';
import { AvatarView } from './AvatarView';
import { useNowBody } from './nowBody';
import { expectedMonthNow, projectNow } from './progress';
import { kg, pct1 } from './format';
import { t } from '../../i18n';

const ACC: Record<Accuracy, string> = { high: '높음', good: '좋음', basic: '기본' };
const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

/** 시작 대비 변화 — 숫자만 있으면 무엇과 견준 값인지 알 수 없어 말을 붙인다(11/27 배치 점검) */
const fromStart = (v: number, unit: string) => (Math.abs(v) < 0.05 ? '시작과 같음' : t('시작 대비 {signed}{unit}', { signed: signed(v), unit }));

function Row({ label, value, unit, note }: { label: string; value: string; unit: string; note?: string }) {
  useThemeMode();
  return (
    <View style={s.row}>
      <View style={s.rowL}>
        <Text style={s.rowK}>{label}</Text>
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
  const { pro } = useEntitlement();

  const running = !!project && (project.status === 'active' || project.status === 'paused');
  const prog = useMemo(() => {
    if (!running || !project) return null;
    const n = projectNow(project, checkins, weights);
    const sex = project.input.sex;
    // 목표 몸에 닿았으면 100(progress.ts shownPct) — 계획대로 와도 99% 에서 멈추던 것(12/23 실사용 검수)
    const body = n.pct;
    const exp = Math.round(progressPct(sex, project.baseline,
      expectedPoint(project.track, project.trackOffset, expectedMonthNow(n)), project.goal));
    const totalWeeks = Math.max(1, Math.round((project.months * 30.44) / 7));
    return {
      body, exp, week: Math.min(n.week, totalWeeks), totalWeeks, dueIn: n.dueIn, ended: n.ended,
      reached: n.reached, nextReady: n.nextReady,
    };
  }, [running, project, checkins, weights]);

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
    <PressableScale onPress={() => router.push('/tabs/my')} accessibilityLabel={t('내 몸 자세히 보기')} style={s.avatar}>
      <AvatarView sex={now.sex} cell={now.cell} coord={now.coord} own bfPct={now.bfPct} width={avatarW}
        label={t('지금 내 몸, {kg}kg, 체지방 {pct1}%', { kg: kg(now.weightKg), pct1: pct1(now.bfPct) })} />
      <View style={s.chipRow} pointerEvents="none">
        <View style={s.chip}>
          <Text style={s.chipOn} numberOfLines={1} maxFontSizeMultiplier={1.2}>지금</Text>
          <Text style={s.chipTxt} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('추정 · 정확도 {ACC}', { ACC: ACC[now.accuracy] })}</Text>
        </View>
      </View>
    </PressableScale>
  );

  if (project && prog) {
    const stopped = project.status === 'paused' || !pro;
    // 리포트가 '계획대로'라고 하는 폭(±10%p) 안이면 앞 · 뒤를 말하지 않는다 — 홈과 리포트가 같은 말을 하게
    const diff = checkinStatus(prog.body, prog.exp) === 'on' ? 0 : prog.body - prog.exp;
    const startBf = project.baseline.bfPct;
    const weeks = t('{week}주차 / {totalWeeks}주', { week: prog.week, totalWeeks: prog.totalWeeks });
    // 맨 아래 한 줄 = 다음에 할 일 하나. 체크인할 때면 그것이 먼저.
    // 기간이 끝났거나 목표 몸에 닿아 넘어갈 때면(남은 고정 구간 없음) 다음 몸으로 — 못 닿고 끝났으면 지금 몸으로 다시 계산
    // 구독이 끝나 멈춘 프로젝트는 체크인이 안 된다 — 맨 아래 줄도 '다시 시작하기'(12/24: 위는 '멈춤'인데 아래는 '체크인 D-27'이었다)
    const due = !stopped && prog.dueIn <= 0 && !prog.ended;
    const goNext = !stopped && !due && (prog.ended || (prog.reached && prog.nextReady));
    const linkTxt = stopped ? '이어서 하기' : due ? '체크인할 때예요'
      : goNext ? (prog.reached ? '다음 몸 보기' : '지금 몸으로 다시 계산')
        : t('진행률 · 체크인 D-{dueIn}', { dueIn: prog.dueIn });
    return (
      <View style={s.wrap}>
        {avatar}
        <View style={s.info}>
          <Text style={[s.kicker, prog.reached && s.kickerDone]}>{prog.reached ? '목표 몸 도착' : '목표 몸까지'}</Text>
          <View style={s.pctRow}>
            <Text style={s.pct}>{Math.max(0, prog.body)}</Text>
            <Text style={s.pctUnit}>%</Text>
          </View>
          <View style={s.bar} accessibilityLabel={t('목표 몸까지 {body}%, 지금 날짜의 예상 {exp}%', { body: prog.body, exp: prog.exp })}>
            <View style={[s.barFill, { width: `${Math.min(100, Math.max(3, prog.body))}%` }]} />
            <View style={[s.barTick, { left: `${Math.min(99, Math.max(0, prog.exp))}%` }]} />
          </View>
          <Text style={s.note}>
            {stopped ? '멈춤 · 다시 구독하면 이어서'
              : prog.ended ? (prog.reached ? t('{totalWeeks}주 프로젝트 완료', { totalWeeks: prog.totalWeeks }) : t('{totalWeeks}주 프로젝트 기간 끝', { totalWeeks: prog.totalWeeks }))
                : prog.reached ? (prog.nextReady ? weeks : t('{weeks} · 이제 이 몸을 지켜요', { weeks }))
                  : t('{week}주차 / {totalWeeks}주{v}', { week: prog.week, totalWeeks: prog.totalWeeks, v: diff === 0 ? '' : t(' · 예상보다 {diff}%p {v}', { diff: Math.abs(diff), v: diff > 0 ? '앞' : '뒤' }) })}
          </Text>
          <View style={s.rows}>
            <Row label="체중" value={kg(now.weightKg)} unit="kg" note={fromStart(now.weightKg - project.input.weightKg, 'kg')} />
            <Row label="체지방" value={pct1(now.bfPct)} unit="%" note={fromStart(now.bfPct - startBf, '%p')} />
          </View>
          {goNext || stopped ? (
            // 기간이 끝났거나 멈췄으면 다음에 누를 것이 이것 하나다 — 얇은 글자 줄이라 묻혔다(12/24 검수). 빨간 버튼은 운동 '시작' 하나 그대로
            <PressableScale style={s.ghost} onPress={() => router.push(stopped && !pro ? '/subscribe' : '/project/checkin')} accessibilityRole="button" accessibilityLabel={linkTxt}>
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

  return (
    <View style={s.wrap}>
      {avatar}
      <View style={s.info}>
        <Text style={s.kicker}>지금 내 몸</Text>
        <View style={[s.rows, { marginTop: 8 }]}>
          <Row label="체중" value={kg(now.weightKg)} unit="kg" />
          <Row label="체지방" value={pct1(now.bfPct)} unit="%" />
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
  avatar: { paddingTop: 34 },
  // 칩이 아바타 폭에 갇혀, 좁은 폰 · 큰 글자에서 글자가 테두리 밖으로 나갔다(12/24) — 넓은 줄에 얹어 글자만큼 늘어나게
  chipRow: { position: 'absolute', left: 0, top: 0, width: 260, flexDirection: 'row' },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 10,
    borderRadius: 13, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
  },
  chipOn: { fontSize: 12, fontWeight: '700', color: colors.ink },
  chipTxt: { fontSize: 12, fontWeight: '600', color: colors.mid },
  info: { flex: 1, minWidth: 0, paddingTop: 38 },
  kicker: { fontSize: 13, fontWeight: '600', color: colors.mid },
  kickerDone: { color: colors.redText, fontWeight: '800' },
  pctRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  pct: { fontFamily: FONT.num, fontSize: 80, lineHeight: 82, color: colors.ink, letterSpacing: -1 },
  pctUnit: { fontFamily: FONT.num, fontSize: 30, lineHeight: 50, color: colors.mid },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.track, marginTop: 6 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  barTick: { position: 'absolute', top: -3, width: 2, height: 12, borderRadius: 1, marginLeft: -1, backgroundColor: colors.ink },
  note: { fontSize: 12, lineHeight: 18, color: colors.mid, marginTop: 9 },
  rows: { marginTop: 10 },
  row: {
    minHeight: 48, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  rowK: { fontSize: 12, fontWeight: '600', color: colors.muted },
  rowV: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  rowNum: { fontFamily: FONT.num, fontSize: 24, color: colors.ink },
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
